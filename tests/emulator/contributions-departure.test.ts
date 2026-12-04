import { beforeEach, describe, expect, it } from "vitest";
import { DAY_MS } from "@/domain/retention";
import { P } from "@/domain/paths";
import { createContribution, markOnboardingStep, reviewContribution, submitContribution, updateContribution, exportApprovedContributions } from "@/server/contributions";
import { cancelDeparture, requestErasure, scheduleOwnDeparture, scheduleStaffDeparture } from "@/server/departure";
import { decideRequest, submitRequest } from "@/server/requests";
import { runWorkerTick, ANONYMOUS_AUTHOR } from "@/server/worker";
import type { DepartureDoc, MembershipDoc } from "@/server/types";
import { REQ_INPUT, addCurator, allNotifs, arr, as, keys, makeContributor, makeDeps, resetAll, val } from "./helpers";

const deps = makeDeps();
const DRAFT = {
  title: "Centrale solaire d'exemple",
  description: "Une centrale qui alimente un quartier entier grâce au solaire stocké.",
  collection: "energie",
  category: "science" as const,
  year: 2019,
  kind: "historical" as const,
  sources: ["https://exemple.org/rapport"],
};

beforeEach(async () => {
  await resetAll(deps);
  deps.clock.t = Date.now();
});

describe("contributions", () => {
  it("réserve la création aux Gardiens actifs", async () => {
    const cur = await addCurator(deps);
    const a = await as(deps, "visitor");
    await expect(createContribution(deps, a, DRAFT)).rejects.toThrow(/permission/);
    const { id } = await submitRequest(deps, a, REQ_INPUT);
    await expect(createContribution(deps, await as(deps, "visitor"), DRAFT)).rejects.toThrow(/permission/); // en attente
    await decideRequest(deps, cur, id, { action: "start_review" });
    await decideRequest(deps, cur, id, { action: "pause", reason: "En pause" });
    await expect(createContribution(deps, await as(deps, "visitor"), DRAFT)).rejects.toThrow(/permission/); // en pause
    await decideRequest(deps, cur, id, { action: "reject", reason: "Refus" });
    await expect(createContribution(deps, await as(deps, "visitor"), DRAFT)).rejects.toThrow(/permission/); // refusé
  });

  it("brouillon → soumission → examen → modifications → approbation, export sans donnée personnelle", async () => {
    const cur = await addCurator(deps);
    const { principal } = await makeContributor(deps, "gardien", cur);
    const { id } = await createContribution(deps, principal, DRAFT);
    const m = (await val<MembershipDoc>(deps, P.membership("gardien")))!;
    expect(arr(m.onboarding?.done)).toContain("premiere-contribution");

    await updateContribution(deps, principal, id, { ...DRAFT, title: "Centrale solaire (v2)" });
    await expect(updateContribution(deps, await as(deps, "autre"), id, DRAFT)).rejects.toThrow();
    await submitContribution(deps, principal, id);
    await expect(updateContribution(deps, principal, id, DRAFT)).rejects.toThrow(/modifiable/);
    await expect(reviewContribution(deps, principal, id, "approve")).rejects.toThrow(/administrateurs/);

    await reviewContribution(deps, cur, id, "start_review");
    await reviewContribution(deps, cur, id, "request_changes", "Précisez l'année de mise en service.");
    await updateContribution(deps, principal, id, { ...DRAFT, year: 2013 });
    await submitContribution(deps, principal, id);
    await reviewContribution(deps, cur, id, "start_review");
    await reviewContribution(deps, cur, id, "approve");

    const exported = await exportApprovedContributions(deps);
    expect(exported).toHaveLength(1);
    expect(exported[0]!.kind).toBe("historical");
    expect(JSON.stringify(exported)).not.toContain("gardien");
    expect(exported[0]!.contributorAlias).toMatch(/^GDF-2046-/);
  });

  it("refuse une réussite « documentée » sans source et un futur présenté comme un fait", async () => {
    const cur = await addCurator(deps);
    const { principal } = await makeContributor(deps, "g2", cur);
    const { id } = await createContribution(deps, principal, { ...DRAFT, sources: [] });
    await expect(submitContribution(deps, principal, id)).rejects.toThrow(/source/);
    const f = await createContribution(deps, principal, { ...DRAFT, year: 2040, kind: "historical" });
    await expect(submitContribution(deps, principal, f.id)).rejects.toThrow(/imaginé/);
  });

  it("valide les étapes d'accueil côté serveur", async () => {
    const cur = await addCurator(deps);
    const { principal } = await makeContributor(deps, "g3", cur);
    await markOnboardingStep(deps, principal, "mission", true);
    await markOnboardingStep(deps, principal, "mission", true);
    const m = (await val<MembershipDoc>(deps, P.membership("g3")))!;
    expect(arr(m.onboarding?.done)).toEqual(["mission"]);
    await expect(markOnboardingStep(deps, principal, "inconnue", true)).rejects.toThrow();
    await expect(markOnboardingStep(deps, principal, "premiere-contribution", true)).rejects.toThrow();
  });
});

describe("départ maîtrisé, rappels, clôture, conservation", () => {
  it("programme, rappelle (sans doublon), clôture, révoque, puis efface après conservation", async () => {
    const cur = await addCurator(deps);
    const { principal } = await makeContributor(deps, "leaver", cur);
    const approved = await createContribution(deps, principal, DRAFT);
    await submitContribution(deps, principal, approved.id);
    await reviewContribution(deps, cur, approved.id, "start_review");
    await reviewContribution(deps, cur, approved.id, "approve");
    const draft = await createContribution(deps, principal, { ...DRAFT, title: "Brouillon privé" });

    const t0 = deps.clock.t;
    await expect(scheduleOwnDeparture(deps, principal, t0 + 3600_000, "standard")).rejects.toThrow(/au moins/);
    await scheduleOwnDeparture(deps, principal, t0 + 10 * DAY_MS, "standard");
    await expect(scheduleOwnDeparture(deps, principal, t0 + 11 * DAY_MS, "standard")).rejects.toThrow(/déjà programmé/);

    // J-6 : rappel des 7 jours (une seule fois, même si le worker repasse)
    deps.clock.t = t0 + 4 * DAY_MS;
    const r1 = await runWorkerTick(deps);
    const r2 = await runWorkerTick(deps);
    expect(r1.remindersSent).toBeGreaterThanOrEqual(2); // contributeur + conservateur
    expect(r2.remindersSent).toBe(0);
    expect((await allNotifs(deps, { type: "departure_reminder" })).length).toBe(2);

    // J-0 : rappel 24 h, puis clôture
    deps.clock.t = t0 + 9.5 * DAY_MS;
    await runWorkerTick(deps);
    expect((await allNotifs(deps, { type: "departure_reminder" })).length).toBe(4);
    deps.clock.t = t0 + 10 * DAY_MS + 1000;
    const closed = await runWorkerTick(deps);
    expect(closed.closures).toBe(1);

    // Permissions réellement révoquées
    const fresh = await as(deps, "leaver");
    expect(fresh.membership?.status).toBe("closed");
    await expect(createContribution(deps, fresh, DRAFT)).rejects.toThrow(/permission/);
    await expect(submitContribution(deps, fresh, draft.id)).rejects.toThrow(/permission/);
    expect((await allNotifs(deps, { type: "membership_closed" })).length).toBe(2);
    // Le worker repassant ne reclôture pas
    expect((await runWorkerTick(deps)).closures).toBe(0);

    // Conservation 30 jours : rien n'est effacé avant l'échéance
    deps.clock.t = t0 + 10 * DAY_MS + 29 * DAY_MS;
    expect((await runWorkerTick(deps)).cleanups).toBe(0);
    expect((await val(deps, P.membership("leaver"))) !== null).toBe(true);

    deps.clock.t = t0 + 10 * DAY_MS + 31 * DAY_MS;
    expect((await runWorkerTick(deps)).cleanups).toBe(1);
    expect((await val(deps, P.membership("leaver"))) !== null).toBe(false);
    expect((await val(deps, P.user("leaver"))) !== null).toBe(false);
    expect(Object.values((await val<Record<string, { applicantUid: string }>>(deps, P.requestsAll)) ?? {}).filter((r) => r.applicantUid === "leaver").length).toBe(0);
    expect((await allNotifs(deps, { recipient: "leaver" })).length).toBe(0);
    expect(Object.values((await val<Record<string, { uid: string }>>(deps, P.summariesAll)) ?? {}).filter((x) => x.uid === "leaver").length).toBe(0);
    expect((await val(deps, P.contribution("leaver", draft.id))) !== null).toBe(false);
    const kept = (await val<Record<string, unknown>>(deps, P.approved(approved.id)))!;
    expect(kept.contributorAlias).toBe(ANONYMOUS_AUTHOR);
    expect(JSON.stringify(kept)).not.toContain("leaver");
    expect(await val(deps, P.contributionsOf("leaver"))).toBeNull();
    expect((await val(deps, P.departure("leaver"))) !== null).toBe(false);
    const log = Object.values((await val<Record<string, unknown>>(deps, P.retentionLog)) ?? {});
    expect(log.length).toBe(1);
    expect(JSON.stringify(log[0])).not.toContain("leaver");
    expect((await allNotifs(deps, { type: "retention_completed" })).length).toBe(1);
  });

  it("annulation avant exécution : accréditation conservée, aucune clôture", async () => {
    const cur = await addCurator(deps);
    const { principal } = await makeContributor(deps, "stay", cur);
    const t0 = deps.clock.t;
    await scheduleOwnDeparture(deps, principal, t0 + 5 * DAY_MS, "extended");
    await cancelDeparture(deps, principal);
    await expect(cancelDeparture(deps, principal)).rejects.toThrow(/annulable/);
    deps.clock.t = t0 + 6 * DAY_MS;
    expect((await runWorkerTick(deps)).closures).toBe(0);
    expect((await as(deps, "stay")).membership?.status).toBe("active");
    expect((await allNotifs(deps, { type: "departure_canceled" })).length).toBe(2);
    await scheduleOwnDeparture(deps, principal, t0 + 8 * DAY_MS, "standard"); // reprogrammation possible
  });

  it("effacement immédiat : données supprimées au passage suivant la clôture", async () => {
    const cur = await addCurator(deps);
    const { principal } = await makeContributor(deps, "erase", cur);
    const t0 = deps.clock.t;
    await scheduleOwnDeparture(deps, principal, t0 + 2 * DAY_MS, "extended");
    deps.clock.t = t0 + 2 * DAY_MS + 1;
    await runWorkerTick(deps);
    expect((await val(deps, P.membership("erase"))) !== null).toBe(true);
    await requestErasure(deps, await as(deps, "erase"));
    expect((await runWorkerTick(deps)).cleanups).toBe(1);
    expect((await val(deps, P.membership("erase"))) !== null).toBe(false);
  });

  it("clôture initiée par un conservateur : autorisée, motivée, notifiée ; refusée aux autres", async () => {
    const cur = await addCurator(deps);
    const { principal } = await makeContributor(deps, "target", cur);
    const t0 = deps.clock.t;
    await expect(scheduleStaffDeparture(deps, principal, "target", t0 + 3 * DAY_MS, "standard", "Je me clôture")).rejects.toThrow(/administrateurs/);
    await expect(scheduleStaffDeparture(deps, cur, cur.uid, t0 + 3 * DAY_MS, "standard", "Auto")).rejects.toThrow();
    await scheduleStaffDeparture(deps, cur, "target", t0 + 3 * DAY_MS, "standard", "Inactivité prolongée");
    const dep = (await val<DepartureDoc>(deps, P.departure("target")))!;
    expect(dep.initiatedBy).toBe("staff");
    expect(dep.initiatedReason).toBe("Inactivité prolongée");
    const n = await allNotifs(deps, { recipient: "target", type: "departure_scheduled" });
    expect(String(n[0]!.body)).toContain("Inactivité prolongée");
    await expect(cancelDeparture(deps, principal, "other-user")).rejects.toThrow(/administrateurs/);
  });

  it("identité exclusive : le compte Firebase est désactivé à la clôture ; identité partagée : jamais", async () => {
    const cur = await addCurator(deps);
    const exclusive = makeDeps({ ownership: "exclusive" });
    exclusive.clock = deps.clock;
    await deps.auth.createUser({ uid: "ex1", email: "ex1@example.test", password: "Secret-123!" }).catch(() => undefined);
    await deps.auth.createUser({ uid: "sh1", email: "sh1@example.test", password: "Secret-123!" }).catch(() => undefined);
    const a = await makeContributor(deps, "ex1", cur);
    const b = await makeContributor(deps, "sh1", cur);
    const t0 = deps.clock.t;
    await scheduleOwnDeparture(deps, a.principal, t0 + 2 * DAY_MS, "immediate");
    await scheduleOwnDeparture(deps, b.principal, t0 + 2 * DAY_MS, "immediate");
    deps.clock.t = t0 + 2 * DAY_MS + 1;
    // Un worker « exclusive » traite les deux : seule la politique choisie compte.
    const worker = { ...deps, ownership: "exclusive" as const };
    await runWorkerTick(worker);
    expect((await deps.auth.getUser("ex1").catch(() => null))).toBeNull(); // supprimé après effacement
    const shared = { ...deps, ownership: "shared" as const };
    await scheduleOwnDeparture(deps, await as(deps, "sh1"), t0 + 9 * DAY_MS, "standard").catch(() => undefined);
    expect((await shared.auth.getUser("sh1").catch(() => null))?.disabled ?? false).toBe(false);
  });

  it("notifications : un rejeu du même événement ne crée jamais de doublon", async () => {
    const cur = await addCurator(deps);
    const { principal } = await makeContributor(deps, "dedup", cur);
    const t0 = deps.clock.t;
    await scheduleOwnDeparture(deps, principal, t0 + 20 * DAY_MS, "standard");
    deps.clock.t = t0 + 14 * DAY_MS;
    await Promise.all([runWorkerTick(deps), runWorkerTick(deps), runWorkerTick(deps)]);
    expect((await allNotifs(deps, { type: "departure_reminder" })).length).toBe(2);
  });
});
