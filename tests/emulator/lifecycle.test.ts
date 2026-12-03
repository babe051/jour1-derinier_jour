import { beforeEach, describe, expect, it } from "vitest";
import { C } from "@/server/collections";
import { decideRequest, provisionMembership, respondToClarification, submitRequest } from "@/server/requests";
import { runWorkerTick } from "@/server/worker";
import type { MembershipDoc, RequestDoc } from "@/server/types";
import { REQ_INPUT, addCurator, as, count, makeDeps, resetAll } from "./helpers";

const deps = makeDeps();
beforeEach(async () => {
  await resetAll();
  deps.clock.t = Date.now();
});

describe("cycle d'accréditation multi-acteurs", () => {
  it("parcourt soumission → examen → pause/clarification → reprise → approbation → activation", async () => {
    const cur = await addCurator(deps);
    const applicant = await as(deps, "alice");
    const { id } = await submitRequest(deps, applicant, REQ_INPUT);

    // Le conservateur reçoit la demande (notification persistée, destinataire isolé)
    expect(await count(deps, C.notifications, ["recipientUid", "==", "cur1"])).toBe(1);
    expect(await count(deps, C.notifications, ["recipientUid", "==", "alice"])).toBe(1);

    await decideRequest(deps, cur, id, { action: "start_review" });
    await decideRequest(deps, cur, id, { action: "request_info", question: "Pouvez-vous citer une source ?" });
    let r = (await deps.db.collection(C.requests).doc(id).get()).data() as RequestDoc;
    expect(r.status).toBe("paused");
    expect(r.pause?.kind).toBe("clarification");

    await respondToClarification(deps, applicant, id, "Voir le rapport IRENA 2024.");
    r = (await deps.db.collection(C.requests).doc(id).get()).data() as RequestDoc;
    expect(r.status).toBe("paused");
    expect(r.clarification?.response).toContain("IRENA");

    await decideRequest(deps, cur, id, { action: "resume" });
    const res = await decideRequest(deps, cur, id, { action: "approve", reason: "Dossier solide" });
    expect(res.status).toBe("active");

    const m = (await deps.db.collection(C.memberships).doc("alice").get()).data() as MembershipDoc;
    expect(m.status).toBe("active");
    expect(m.accreditationId).toMatch(/^GDF-2046-/);
    expect(m.permissions).toContain("contribution:create");

    // Récapitulatif d'activation livré au contributeur ET au conservateur
    const summary = (await deps.db.collection(C.summaries).doc(id).get()).data()!;
    expect(summary.deliveredTo).toEqual(expect.arrayContaining(["alice", "cur1"]));
    expect(summary.accreditationId).toBe(m.accreditationId);
    expect(JSON.stringify(summary)).not.toMatch(/password|motdepasse/i);
    const notifTypes = (await deps.db.collection(C.notifications).where("recipientUid", "==", "alice").get()).docs.map((d) => d.data().type);
    expect(notifTypes).toEqual(expect.arrayContaining(["request_submitted", "info_requested", "request_resumed", "request_approved", "contributor_activated", "activation_summary"]));
    const curTypes = (await deps.db.collection(C.notifications).where("recipientUid", "==", "cur1").get()).docs.map((d) => d.data().type);
    expect(curTypes).toEqual(expect.arrayContaining(["request_received", "info_response_received", "activation_summary"]));

    // Historique : transitions horodatées côté serveur avec acteur
    const events = await deps.db.collection(C.requests).doc(id).collection("events").orderBy("at").get();
    expect(events.size).toBeGreaterThanOrEqual(8);
    expect(events.docs.every((e) => e.data().at && "actor" in e.data())).toBe(true);
  });

  it("refus : motif obligatoire, dossier clôturé, nouvelle demande possible", async () => {
    const cur = await addCurator(deps);
    const a = await as(deps, "bob");
    const { id } = await submitRequest(deps, a, REQ_INPUT);
    await decideRequest(deps, cur, id, { action: "start_review" });
    await expect(decideRequest(deps, cur, id, { action: "reject" })).rejects.toThrow(/motif/i);
    await decideRequest(deps, cur, id, { action: "reject", reason: "Motivation insuffisante" });
    expect(await count(deps, C.memberships)).toBe(0);
    const again = await submitRequest(deps, a, REQ_INPUT);
    expect(again.id).not.toBe(id);
  });

  it("en attente de décision puis pause (sans clarification)", async () => {
    const cur = await addCurator(deps);
    const { id } = await submitRequest(deps, await as(deps, "carl"), REQ_INPUT);
    await decideRequest(deps, cur, id, { action: "start_review" });
    await decideRequest(deps, cur, id, { action: "set_pending" });
    await decideRequest(deps, cur, id, { action: "pause", reason: "Vérification en attente" });
    const r = (await deps.db.collection(C.requests).doc(id).get()).data() as RequestDoc;
    expect(r.status).toBe("paused");
    expect(r.pause?.kind).toBe("hold");
  });

  it("empêche le doublon de demande et l'anonyme de postuler", async () => {
    await addCurator(deps);
    const a = await as(deps, "dina");
    await submitRequest(deps, a, REQ_INPUT);
    await expect(submitRequest(deps, a, REQ_INPUT)).rejects.toThrow(/déjà une demande/);
    await expect(submitRequest(deps, await as(deps, "anon1", true), REQ_INPUT)).rejects.toThrow(/permanent/i);
    const parallel = await Promise.allSettled([submitRequest(deps, await as(deps, "eve"), REQ_INPUT), submitRequest(deps, await as(deps, "eve"), REQ_INPUT)]);
    expect(parallel.filter((p) => p.status === "fulfilled").length).toBe(1);
    expect(await count(deps, C.requests, ["applicantUid", "==", "eve"])).toBe(1);
  });

  it("deux approbations simultanées : une seule adhésion, pas d'état contradictoire", async () => {
    const cur = await addCurator(deps);
    const cur2 = await addCurator(deps, "cur2", "Second");
    const { id } = await submitRequest(deps, await as(deps, "fay"), REQ_INPUT);
    await decideRequest(deps, cur, id, { action: "start_review" });
    const results = await Promise.allSettled([
      decideRequest(deps, cur, id, { action: "approve" }),
      decideRequest(deps, cur2, id, { action: "approve" }),
      decideRequest(deps, cur2, id, { action: "reject", reason: "Contradictoire" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled").length).toBe(1);
    expect(await count(deps, C.memberships)).toBe(1);
    expect(await count(deps, C.notifications, ["type", "==", "contributor_activated"])).toBe(1);
  });

  it("l'activation est idempotente", async () => {
    const cur = await addCurator(deps);
    const { id } = await submitRequest(deps, await as(deps, "gus"), REQ_INPUT);
    await decideRequest(deps, cur, id, { action: "start_review" });
    await decideRequest(deps, cur, id, { action: "approve" });
    const notifs = await count(deps, C.notifications);
    expect(await provisionMembership(deps, id)).toBe("skipped");
    await runWorkerTick(deps);
    expect(await count(deps, C.memberships)).toBe(1);
    expect(await count(deps, C.notifications)).toBe(notifs);
  });

  it("récupère un échec d'activation via le worker", async () => {
    const cur = await addCurator(deps);
    let fail = true;
    const flaky = { ...deps, faults: { provisioning: () => { if (fail) throw new Error("panne simulée"); } } };
    const { id } = await submitRequest(flaky, await as(deps, "hal"), REQ_INPUT);
    await decideRequest(flaky, cur, id, { action: "start_review" });
    const res = await decideRequest(flaky, cur, id, { action: "approve" });
    expect(res.status).toBe("provisioning_failed");
    expect(await count(deps, C.memberships)).toBe(0);
    fail = false;
    const report = await runWorkerTick(flaky);
    expect(report.provisioned).toBe(1);
    const r = (await deps.db.collection(C.requests).doc(id).get()).data() as RequestDoc;
    expect(r.status).toBe("active");
    expect(await count(deps, C.memberships)).toBe(1);
  });

  it("un candidat ne peut pas décider ni répondre à la place d'un autre", async () => {
    const cur = await addCurator(deps);
    const a = await as(deps, "ivy");
    const { id } = await submitRequest(deps, a, REQ_INPUT);
    await expect(decideRequest(deps, a, id, { action: "approve" })).rejects.toThrow(/conservateurs/);
    await expect(respondToClarification(deps, await as(deps, "mallory"), id, "Je réponds")).rejects.toThrow();
    await decideRequest(deps, cur, id, { action: "start_review" });
    await decideRequest(deps, cur, id, { action: "request_info", question: "Une précision ?" });
    await expect(respondToClarification(deps, await as(deps, "mallory"), id, "Intrus")).rejects.toThrow(/ne vous appartient pas/);
    await expect(decideRequest(deps, cur, id, { action: "approve" })).rejects.toThrow(/interdite/);
  });
});
