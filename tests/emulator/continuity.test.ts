import type { Auth } from "firebase-admin/auth";
import { beforeEach, describe, expect, it } from "vitest";
import { OVERDUE } from "@/domain/continuity";
import { P } from "@/domain/paths";
import { DAY_MS } from "@/domain/retention";
import { createContribution, reviewContribution, submitContribution } from "@/server/contributions";
import { eligibleSuccessors, inventory, simulateDeparture, transferResponsibility, watchOverdue, continuityOf } from "@/server/continuity";
import { cancelDeparture, scheduleOwnDeparture } from "@/server/departure";
import { decideRequest, respondToClarification, submitRequest } from "@/server/requests";
import { runWorkerTick } from "@/server/worker";
import type { ContributionDoc, DepartureDoc, MembershipDoc, RecoveryItemDoc, RequestDoc, TransferDoc } from "@/server/types";
import { REQ_INPUT, addCurator, allNotifs, arr, as, makeDeps, resetAll, val } from "./helpers";

/** Faux annuaire Firebase Auth : ces tests visent la logique de continuité, pas l'émulateur Auth. */
function fakeAuth(users: Record<string, string>): Auth {
  const byEmail = Object.fromEntries(Object.entries(users).map(([u, e]) => [e, u]));
  return {
    getUser: async (uid: string) => {
      if (!users[uid]) throw new Error("auth/user-not-found");
      return { uid, email: users[uid] };
    },
    getUserByEmail: async (email: string) => {
      const uid = byEmail[email];
      if (!uid) throw new Error("auth/user-not-found");
      return { uid, email };
    },
    updateUser: async () => ({}),
    revokeRefreshTokens: async () => undefined,
    deleteUser: async () => undefined,
  } as unknown as Auth;
}

const USERS: Record<string, string> = {
  cur1: "cur1@gardiens-test.dev",
  cur2: "cur2@gardiens-test.dev",
  "uid-ana-x1": "ana@gardiens-test.dev",
  "uid-ben-x2": "ben@gardiens-test.dev",
  "uid-dan-x3": "dan@gardiens-test.dev",
  resp1: "responsable@gardiens-test.dev",
  resp2: "resp2@gardiens-test.dev",
};
const ANA = "uid-ana-x1";
const BEN = "uid-ben-x2";
const DAN = "uid-dan-x3";

const deps = makeDeps({ auth: fakeAuth(USERS) });
const DRAFT = (title: string) => ({
  title,
  description: "Une réussite documentée, décrite avec assez de détails pour passer la validation.",
  collection: "energie",
  category: "science" as const,
  year: 2019,
  kind: "historical" as const,
  sources: ["https://exemple.org/rapport"],
});

async function activate(uid: string, name: string, managerEmail = USERS.resp1!) {
  const cur = await as(deps, "cur1");
  const { id } = await submitRequest(deps, await as(deps, uid), { ...REQ_INPUT, displayName: name, managerEmail });
  await decideRequest(deps, cur, id, { action: "start_review" });
  await decideRequest(deps, cur, id, { action: "approve" });
  return { id, principal: await as(deps, uid), accreditationId: (await val<MembershipDoc>(deps, P.membership(uid)))!.accreditationId };
}

const gdf = async () => (await val<Record<string, unknown>>(deps, "gdf")) ?? {};
const auditEntries = async () => Object.values((await val<Record<string, { type: string; detail: string }>>(deps, P.auditAll)) ?? {});

beforeEach(async () => {
  await resetAll(deps);
  deps.clock.t = Date.now();
  await addCurator(deps, "cur1", "Conservatrice Un");
  await addCurator(deps, "cur2", "Conservateur Deux");
});

describe("Zero Orphan : inventaire des responsabilités réelles", () => {
  it("détecte propositions en cours, équipe rattachée et demandes à instruire", async () => {
    const ana = await activate(ANA, "Ana Test");
    await activate(BEN, "Ben Test", USERS[ANA]!); // Ana devient la responsable de Ben
    const c1 = await createContribution(deps, ana.principal, DRAFT("Brouillon un"));
    await createContribution(deps, ana.principal, DRAFT("Brouillon deux"));
    await submitContribution(deps, ana.principal, c1.id);
    const items = await inventory(deps, ANA);
    expect(items.filter((i) => i.kind === "contribution")).toHaveLength(2);
    expect(items.filter((i) => i.kind === "team_member")).toHaveLength(1);

    // Côté administrateur : une demande en cours d'examen engage son référent.
    const { id } = await submitRequest(deps, await as(deps, DAN), { ...REQ_INPUT, displayName: "Dan Test" });
    await decideRequest(deps, await as(deps, "cur1"), id, { action: "start_review" });
    expect((await inventory(deps, "cur1")).map((i) => i.kind)).toEqual(["review_assignment"]);
  });

  it("n'inclut pas ce qui est terminé : proposition publiée, personne dont la mission est close", async () => {
    const cur = await as(deps, "cur1");
    const ana = await activate(ANA, "Ana Test");
    const { id } = await createContribution(deps, ana.principal, DRAFT("À publier"));
    await submitContribution(deps, ana.principal, id);
    await reviewContribution(deps, cur, id, "start_review");
    await reviewContribution(deps, cur, id, "approve");
    expect(await inventory(deps, ANA)).toHaveLength(0);
  });
});

describe("Shadow Mode : l'aperçu ne modifie rien", () => {
  it("laisse la base strictement identique, pour le Gardien comme pour l'administrateur", async () => {
    const ana = await activate(ANA, "Ana Test");
    await activate(BEN, "Ben Test", USERS[ANA]!);
    await createContribution(deps, ana.principal, DRAFT("Brouillon"));
    const before = JSON.stringify(await gdf());
    const self = await simulateDeparture(deps, ana.principal, undefined, { closureAt: deps.now() + 8 * DAY_MS, retention: "extended" });
    const staff = await simulateDeparture(deps, await as(deps, "cur1"), ANA, {});
    expect(JSON.stringify(await gdf())).toBe(before);
    expect(self.readOnly).toBe(true);
    expect(self.subject.displayName).toBeNull(); // le Gardien ne voit pas de nom, il se connaît ; l'administrateur oui
    expect(staff.subject.displayName).toBe("Ana Test");
  });

  it("chiffre l'impact : responsabilités, droits révoqués, données, rappels, garanties", async () => {
    const ana = await activate(ANA, "Ana Test");
    await activate(BEN, "Ben Test", USERS[ANA]!);
    await createContribution(deps, ana.principal, DRAFT("Brouillon"));
    const imp = await simulateDeparture(deps, ana.principal, undefined, { closureAt: deps.now() + 8 * DAY_MS, retention: "extended" });
    expect(imp.responsibilities.byKind).toMatchObject({ contribution: 1, team_member: 1, review_assignment: 0 });
    expect(imp.continuity).toMatchObject({ total: 2, reassigned: 0, unresolved: 2, percent: 0 });
    expect(imp.access.revoked.length).toBe(6);
    expect(imp.data.contributionsToDelete).toBe(1);
    expect(imp.closure.valid).toBe(true);
    expect(imp.closure.retentionLabel).toMatch(/90 jours/);
    expect(imp.closure.reminders.map((r) => r.key)).toEqual(["d7", "d1"]);
    expect(imp.guarantees.join(" ")).toMatch(/même si des responsabilités restent/);
    const item = imp.responsibilities.items.find((i) => i.kind === "contribution")!;
    expect(item.successors).toBe(1); // Ben est disponible
  });

  it("signale une date invalide sans rien refuser ni écrire", async () => {
    const ana = await activate(ANA, "Ana Test");
    const imp = await simulateDeparture(deps, ana.principal, undefined, { closureAt: deps.now() + 1000 });
    expect(imp.closure.valid).toBe(false);
    expect(imp.closure.error).toMatch(/au moins/);
  });

  it("refuse l'aperçu d'un autre membre à un non-administrateur", async () => {
    const ana = await activate(ANA, "Ana Test");
    const ben = await activate(BEN, "Ben Test");
    await expect(simulateDeparture(deps, ben.principal, ANA)).rejects.toThrow(/administrateurs/);
    await expect(simulateDeparture(deps, await as(deps, "visiteur"), undefined)).rejects.toThrow();
    void ana;
  });
});

describe("Responsibility Transfer : sécurisé, confirmé, tracé", () => {
  it("transfère une proposition sans toucher aux droits du successeur, et trace tout", async () => {
    const ana = await activate(ANA, "Ana Test");
    const ben = await activate(BEN, "Ben Test");
    const { id } = await createContribution(deps, ana.principal, DRAFT("Brouillon d'Ana"));
    const benBefore = JSON.stringify(await val(deps, P.membership(BEN)));

    const { transferId } = await transferResponsibility(deps, ana.principal, { kind: "contribution", refId: id, to: ben.accreditationId, confirm: true });

    expect(await val(deps, P.contribution(ANA, id))).toBeNull();
    const moved = (await val<ContributionDoc>(deps, P.contribution(BEN, id)))!;
    expect(moved).toMatchObject({ authorUid: BEN, authorAlias: ben.accreditationId, status: "draft" });
    expect(await val<string>(deps, P.contributionIndex(id))).toBe(BEN);
    expect(JSON.stringify(await val(deps, P.membership(BEN)))).toBe(benBefore); // aucun droit transféré ni modifié
    expect((await val<TransferDoc>(deps, P.transfer(transferId)))).toMatchObject({ kind: "contribution", fromUid: ANA, toUid: BEN, by: "member", fromRef: ana.accreditationId, toRef: ben.accreditationId });
    expect((await allNotifs(deps, { recipient: BEN, type: "responsibility_received" })).length).toBe(1);
    // Audit pseudonyme : aucun nom, aucune adresse.
    const trail = JSON.stringify(await auditEntries());
    expect(trail).toContain("responsibility_transferred");
    expect(trail).not.toContain("Ana Test");
    expect(trail).not.toContain("gardiens-test.dev");
    // Score : 1 transférée, 0 restante.
    expect((await continuityOf(deps, ANA)).score).toMatchObject({ reassigned: 1, unresolved: 0, percent: 100 });
  });

  it("refuse sans confirmation, vers soi-même, vers un inconnu, vers un partant, par un tiers", async () => {
    const ana = await activate(ANA, "Ana Test");
    const ben = await activate(BEN, "Ben Test");
    const dan = await activate(DAN, "Dan Test");
    const { id } = await createContribution(deps, ana.principal, DRAFT("Brouillon d'Ana"));
    const base = { kind: "contribution", refId: id, to: ben.accreditationId, confirm: true };
    await expect(transferResponsibility(deps, ana.principal, { ...base, confirm: false })).rejects.toThrow(/Confirmez/);
    await expect(transferResponsibility(deps, ana.principal, { ...base, to: ana.accreditationId })).rejects.toThrow(/autre personne/);
    await expect(transferResponsibility(deps, ana.principal, { ...base, to: "GDF-2046-ZZZZZZ" })).rejects.toThrow(/Aucun Gardien/);
    await expect(transferResponsibility(deps, ben.principal, base)).rejects.toThrow(/ne vous appartient pas/); // un tiers ne peut rien déplacer
    await expect(transferResponsibility(deps, await as(deps, "visiteur"), base)).rejects.toThrow();
    await expect(transferResponsibility(deps, ana.principal, { ...base, kind: "password" })).rejects.toThrow(/inconnu/);
    // Un successeur qui part lui-même n'est pas un successeur : la responsabilité redeviendrait orpheline.
    await scheduleOwnDeparture(deps, dan.principal, deps.now() + 8 * DAY_MS, "standard");
    await expect(transferResponsibility(deps, ana.principal, { ...base, to: dan.accreditationId })).rejects.toThrow(/pas disponible/);
    expect(await val(deps, P.contribution(ANA, id))).not.toBeNull(); // rien n'a bougé
  });

  it("ne transfère pas une proposition déjà publiée", async () => {
    const cur = await as(deps, "cur1");
    const ana = await activate(ANA, "Ana Test");
    const ben = await activate(BEN, "Ben Test");
    const { id } = await createContribution(deps, ana.principal, DRAFT("À publier"));
    await submitContribution(deps, ana.principal, id);
    await reviewContribution(deps, cur, id, "start_review");
    await reviewContribution(deps, cur, id, "approve");
    await expect(transferResponsibility(deps, ana.principal, { kind: "contribution", refId: id, to: ben.accreditationId, confirm: true })).rejects.toThrow(/n'est plus en cours/);
  });

  it("transfère le rattachement d'équipe vers un compte existant, jamais vers la personne elle-même", async () => {
    const ana = await activate(ANA, "Ana Test");
    const ben = await activate(BEN, "Ben Test", USERS[ANA]!);
    const reqId = ben.id;
    expect((await val<RequestDoc>(deps, P.request(reqId)))!.managerUid).toBe(ANA);
    await expect(transferResponsibility(deps, ana.principal, { kind: "team_member", refId: reqId, to: USERS[BEN]!, confirm: true })).rejects.toThrow(/propre responsable/);
    await expect(transferResponsibility(deps, ana.principal, { kind: "team_member", refId: reqId, to: "inconnu@gardiens-test.dev", confirm: true })).rejects.toThrow(/Aucun compte/);

    await transferResponsibility(deps, ana.principal, { kind: "team_member", refId: reqId, to: " RESP2@gardiens-test.dev ", confirm: true });
    const r = (await val<RequestDoc>(deps, P.request(reqId)))!;
    expect(r).toMatchObject({ managerUid: "resp2", managerEmail: USERS.resp2 });
    expect(await val(deps, P.managerIndexEntry(ANA, reqId))).toBeNull();
    expect(await val(deps, P.managerIndexEntry("resp2", reqId))).not.toBeNull();
    expect((await allNotifs(deps, { recipient: "resp2", type: "responsibility_received" })).length).toBe(1);
    expect((await allNotifs(deps, { recipient: BEN, type: "responsibility_transferred" })).length).toBe(1);
    expect(await inventory(deps, ANA)).toHaveLength(0);
  });

  it("réaffecte une demande à un autre administrateur, réservé aux administrateurs", async () => {
    const cur1 = await as(deps, "cur1");
    const { id } = await submitRequest(deps, await as(deps, DAN), { ...REQ_INPUT, displayName: "Dan Test" });
    await decideRequest(deps, cur1, id, { action: "start_review" });
    const ana = await activate(ANA, "Ana Test");
    await expect(transferResponsibility(deps, ana.principal, { kind: "review_assignment", refId: id, to: "cur2", confirm: true })).rejects.toThrow(/Réservé|ne vous appartient/);
    await expect(transferResponsibility(deps, cur1, { kind: "review_assignment", refId: id, to: "uid-ana-x1", confirm: true })).rejects.toThrow(/pas disponible/); // pas un administrateur
    await transferResponsibility(deps, cur1, { kind: "review_assignment", refId: id, to: "cur2", confirm: true });
    expect((await val<RequestDoc>(deps, P.request(id)))!.assigneeUid).toBe("cur2");
    const staffEvents = Object.values((await val<Record<string, { note?: string }>>(deps, P.requestStaffEvents(id))) ?? {});
    expect(staffEvents.some((e) => e.note === "Référent changé")).toBe(true);
    // Réaffecter vers le titulaire actuel n'a pas de sens : refusé.
    await expect(transferResponsibility(deps, cur1, { kind: "review_assignment", refId: id, to: "cur2", confirm: true })).rejects.toThrow(/autre personne/);
  });

  it("liste les successeurs sans exposer de nom aux Gardiens", async () => {
    const ana = await activate(ANA, "Ana Test");
    const ben = await activate(BEN, "Ben Test");
    const opts = await eligibleSuccessors(deps, "contribution", ANA);
    expect(opts).toEqual([{ ref: ben.accreditationId, label: ben.accreditationId }]);
    expect(JSON.stringify(opts)).not.toContain("Ben Test");
    void ana;
  });
});

describe("Smart Closure + Recovery Queue : la clôture n'attend jamais", () => {
  it("clôt à l'heure même avec des responsabilités non transférées, puis les place en file de reprise", async () => {
    const ana = await activate(ANA, "Ana Test");
    const ben = await activate(BEN, "Ben Test", USERS[ANA]!);
    const c = await createContribution(deps, ana.principal, DRAFT("Brouillon orphelin"));
    await scheduleOwnDeparture(deps, ana.principal, deps.now() + 3 * DAY_MS, "standard");

    deps.clock.t += 4 * DAY_MS;
    const report = await runWorkerTick(deps);

    expect(report.closures).toBe(1);
    expect(report.recoveryQueued).toBe(2);
    expect(report.errors).toEqual([]);
    const m = (await val<MembershipDoc>(deps, P.membership(ANA)))!;
    expect(m.status).toBe("closed");
    expect(m.permissions).toBeUndefined(); // droits révoqués malgré les responsabilités ouvertes
    const dep = (await val<DepartureDoc>(deps, P.departure(ANA)))!;
    expect(dep.status).toBe("executed");
    expect(dep.continuity).toMatchObject({ total: 2, reassigned: 0, unresolved: 2, percent: 0 });

    const queue = Object.values((await val<Record<string, RecoveryItemDoc>>(deps, P.recoveryAll)) ?? {});
    expect(queue.map((q) => q.kind).sort()).toEqual(["contribution", "team_member"]);
    expect(queue.every((q) => q.status === "open" && q.ownerRef === ana.accreditationId)).toBe(true);
    expect((await allNotifs(deps, { recipient: "cur1", type: "recovery_queued" })).length).toBe(1);

    // Un administrateur réaffecte : la file se vide, les droits du successeur ne changent pas.
    await transferResponsibility(deps, await as(deps, "cur1"), { kind: "contribution", refId: c.id, to: ben.accreditationId, confirm: true });
    await transferResponsibility(deps, await as(deps, "cur1"), { kind: "team_member", refId: ben.id, to: USERS.resp2!, confirm: true });
    const after = Object.values((await val<Record<string, RecoveryItemDoc>>(deps, P.recoveryAll)) ?? {});
    expect(after.every((q) => q.status === "resolved" && q.ownerUid === undefined && q.label === undefined)).toBe(true);
    expect((await val<ContributionDoc>(deps, P.contribution(BEN, c.id)))!.authorUid).toBe(BEN);
    expect(await inventory(deps, ANA)).toHaveLength(0);
    const types = (await auditEntries()).map((e) => e.type);
    expect(types).toEqual(expect.arrayContaining(["closure_executed", "recovery_queued", "recovery_resolved", "responsibility_transferred", "departure_scheduled", "request_decision"]));
  });

  it("clôt sans file de reprise quand tout a été transféré (score 100 %)", async () => {
    const ana = await activate(ANA, "Ana Test");
    const ben = await activate(BEN, "Ben Test");
    const c = await createContribution(deps, ana.principal, DRAFT("Brouillon"));
    await transferResponsibility(deps, ana.principal, { kind: "contribution", refId: c.id, to: ben.accreditationId, confirm: true });
    await scheduleOwnDeparture(deps, ana.principal, deps.now() + 3 * DAY_MS, "standard");
    deps.clock.t += 4 * DAY_MS;
    const report = await runWorkerTick(deps);
    expect(report.closures).toBe(1);
    expect(report.recoveryQueued).toBe(0);
    expect((await val<DepartureDoc>(deps, P.departure(ANA)))!.continuity).toMatchObject({ reassigned: 1, unresolved: 0, percent: 100 });
  });

  it("clôt même sans aucun successeur disponible", async () => {
    const ana = await activate(ANA, "Ana Test");
    await createContribution(deps, ana.principal, DRAFT("Brouillon"));
    await scheduleOwnDeparture(deps, ana.principal, deps.now() + 2 * DAY_MS, "standard");
    deps.clock.t += 3 * DAY_MS;
    expect((await runWorkerTick(deps)).closures).toBe(1);
    expect((await val<MembershipDoc>(deps, P.membership(ANA)))!.status).toBe("closed");
    expect(Object.keys((await val(deps, P.recoveryAll)) ?? {})).toHaveLength(1);
  });

  it("un départ annulé ne crée aucune file de reprise", async () => {
    const ana = await activate(ANA, "Ana Test");
    await createContribution(deps, ana.principal, DRAFT("Brouillon"));
    await scheduleOwnDeparture(deps, ana.principal, deps.now() + 3 * DAY_MS, "standard");
    await cancelDeparture(deps, ana.principal);
    deps.clock.t += 4 * DAY_MS;
    const report = await runWorkerTick(deps);
    expect(report.closures).toBe(0);
    expect(await val(deps, P.recoveryAll)).toBeNull();
  });

  it("le rappel de départ dit ce qui reste à transférer", async () => {
    const ana = await activate(ANA, "Ana Test");
    await createContribution(deps, ana.principal, DRAFT("Brouillon"));
    await scheduleOwnDeparture(deps, ana.principal, deps.now() + 8 * DAY_MS, "standard");
    deps.clock.t += 1 * DAY_MS + 1000; // J-7
    await runWorkerTick(deps);
    const n = (await allNotifs(deps, { recipient: ANA, type: "departure_reminder" }))[0] as { body: string };
    expect(n.body).toMatch(/1 responsabilité\(s\) à transférer/);
  });
});

describe("Effacement : plus aucune donnée opérationnelle sur la personne", () => {
  it("supprime transferts et données de la file de reprise, garde un journal pseudonyme", async () => {
    const ana = await activate(ANA, "Ana Test");
    const ben = await activate(BEN, "Ben Test");
    const kept = await createContribution(deps, ana.principal, DRAFT("Confiée à Ben"));
    await createContribution(deps, ana.principal, DRAFT("Restée sans titulaire"));
    await transferResponsibility(deps, ana.principal, { kind: "contribution", refId: kept.id, to: ben.accreditationId, confirm: true });
    await scheduleOwnDeparture(deps, ana.principal, deps.now() + 3 * DAY_MS, "immediate");
    deps.clock.t += 4 * DAY_MS;
    const r = await runWorkerTick(deps); // clôture puis, la conservation étant immédiate, effacement dans le même passage
    expect(r.closures).toBe(1);
    expect(r.cleanups).toBe(1);

    const transfers = (await val<Record<string, TransferDoc>>(deps, P.transfersAll)) ?? {};
    expect(Object.values(transfers).some((t) => t.fromUid === ANA || t.toUid === ANA)).toBe(false);
    const queue = Object.values((await val<Record<string, RecoveryItemDoc>>(deps, P.recoveryAll)) ?? {});
    expect(queue.every((q) => q.status !== "open" && q.ownerUid === undefined && q.label === undefined)).toBe(true);
    expect(queue.some((q) => q.status === "expired")).toBe(true);
    const log = Object.values((await val<Record<string, { counts: Record<string, number> }>>(deps, P.retentionLog)) ?? {})[0]!;
    expect(log.counts).toMatchObject({ responsibilitiesReassigned: 1, responsibilitiesExpired: 1 });
    // Aucune trace de l'identifiant ni du nom de la personne dans les données de continuité.
    const dump = JSON.stringify({ t: transfers, q: queue, a: await auditEntries() });
    expect(dump).not.toContain(ANA);
    expect(dump).not.toContain("Ana Test");
    // La proposition confiée à Ben, elle, survit : c'est exactement la continuité du travail.
    expect(await val(deps, P.contribution(BEN, kept.id))).not.toBeNull();
    expect((await auditEntries()).map((e) => e.type)).toContain("erasure_completed");
  });
});

describe("Smart Anti-Forget et escalade automatique", () => {
  it("rappelle les administrateurs pour une demande jamais prise en charge, sans doublon", async () => {
    await submitRequest(deps, await as(deps, DAN), { ...REQ_INPUT, displayName: "Dan Test" });
    deps.clock.t += OVERDUE.unassignedReminderMs + 1000;
    const a = await runWorkerTick(deps);
    const b = await runWorkerTick(deps);
    expect(a.overdueReminders).toBe(2); // cur1 et cur2
    expect(b.overdueReminders).toBe(0); // idempotent
    expect((await allNotifs(deps, { type: "continuity_overdue" })).length).toBe(2);
  });

  it("escalade une demande restée sans prise en charge au second seuil", async () => {
    await submitRequest(deps, await as(deps, DAN), { ...REQ_INPUT, displayName: "Dan Test" });
    deps.clock.t += OVERDUE.unassignedEscalateMs + 1000;
    const r = await runWorkerTick(deps);
    expect(r.escalations).toBe(1);
    expect((await allNotifs(deps, { type: "continuity_escalated" })).length).toBe(2);
    expect((await auditEntries()).some((e) => e.type === "escalation")).toBe(true);
  });

  it("rappelle le référent puis confie la demande à l'administrateur le moins chargé", async () => {
    const cur1 = await as(deps, "cur1");
    const { id } = await submitRequest(deps, await as(deps, DAN), { ...REQ_INPUT, displayName: "Dan Test" });
    await decideRequest(deps, cur1, id, { action: "start_review" });

    deps.clock.t += OVERDUE.assignedReminderMs + 1000;
    const rem = await runWorkerTick(deps);
    expect(rem.overdueReminders).toBe(1);
    expect((await allNotifs(deps, { recipient: "cur1", type: "continuity_overdue" })).length).toBe(1);
    expect((await allNotifs(deps, { recipient: "cur2", type: "continuity_overdue" })).length).toBe(0); // seul le référent est prévenu

    deps.clock.t += OVERDUE.assignedEscalateMs;
    const esc = await runWorkerTick(deps);
    expect(esc.escalations).toBe(1);
    const r = (await val<RequestDoc>(deps, P.request(id)))!;
    expect(r).toMatchObject({ assigneeUid: "cur2", escalatedFrom: "cur1" });
    expect((await allNotifs(deps, { recipient: "cur2", type: "continuity_escalated" })).length).toBe(1);
    expect(Object.values((await val<Record<string, { note?: string }>>(deps, P.requestStaffEvents(id))) ?? {}).some((e) => /Escalade automatique/.test(e.note ?? ""))).toBe(true);
    expect((await runWorkerTick(deps)).escalations).toBe(0); // rejoué : aucune seconde escalade
  });

  it("escalade immédiatement quand le référent n'est plus disponible", async () => {
    const cur1 = await as(deps, "cur1");
    const { id } = await submitRequest(deps, await as(deps, DAN), { ...REQ_INPUT, displayName: "Dan Test" });
    await decideRequest(deps, cur1, id, { action: "start_review" });
    await deps.db.ref(P.staff("cur1")).remove(); // le référent n'est plus administrateur
    const r = await runWorkerTick(deps);
    expect(r.escalations).toBe(1);
    expect((await val<RequestDoc>(deps, P.request(id)))!.assigneeUid).toBe("cur2");
  });

  it("sans suppléant, alerte tous les administrateurs disponibles sans réaffecter", async () => {
    await deps.db.ref(P.staff("cur2")).remove();
    const cur1 = await as(deps, "cur1");
    const { id } = await submitRequest(deps, await as(deps, DAN), { ...REQ_INPUT, displayName: "Dan Test" });
    await decideRequest(deps, cur1, id, { action: "start_review" });
    deps.clock.t += OVERDUE.assignedEscalateMs + 1000;
    const r = await runWorkerTick(deps);
    expect(r.escalations).toBe(1);
    expect((await val<RequestDoc>(deps, P.request(id)))!.assigneeUid).toBe("cur1");
    expect((await allNotifs(deps, { recipient: "cur1", type: "continuity_escalated" })).length).toBe(1);
  });

  it("relance le demandeur qui n'a pas répondu, sans jamais escalader contre lui", async () => {
    const cur1 = await as(deps, "cur1");
    const { id } = await submitRequest(deps, await as(deps, DAN), { ...REQ_INPUT, displayName: "Dan Test" });
    await decideRequest(deps, cur1, id, { action: "start_review" });
    await decideRequest(deps, cur1, id, { action: "request_info", question: "Pouvez-vous préciser votre domaine ?" });
    deps.clock.t += OVERDUE.clarificationReminderMs + 1000;
    const r = await runWorkerTick(deps);
    expect(r.escalations).toBe(0);
    expect((await allNotifs(deps, { recipient: DAN, type: "continuity_overdue" })).length).toBe(1);
  });

  it("rappelle les administrateurs pour une proposition soumise jamais examinée", async () => {
    const ana = await activate(ANA, "Ana Test");
    const c = await createContribution(deps, ana.principal, DRAFT("À examiner"));
    await submitContribution(deps, ana.principal, c.id);
    deps.clock.t += OVERDUE.contributionReminderMs + 1000;
    const r = await watchOverdue(deps);
    expect(r.reminders).toBe(2);
    expect((await watchOverdue(deps)).reminders).toBe(0);
  });

  it("réachemine la réponse du demandeur vers un administrateur disponible quand le référent est parti", async () => {
    const cur1 = await as(deps, "cur1");
    const { id } = await submitRequest(deps, await as(deps, DAN), { ...REQ_INPUT, displayName: "Dan Test" });
    await decideRequest(deps, cur1, id, { action: "start_review" });
    await decideRequest(deps, cur1, id, { action: "request_info", question: "Une précision, s'il vous plaît ?" });
    await deps.db.ref(P.staff("cur1")).remove();
    await respondToClarification(deps, await as(deps, DAN), id, "Voici ma précision détaillée.");
    expect((await allNotifs(deps, { recipient: "cur1", type: "info_response_received" })).length).toBe(0);
    expect((await allNotifs(deps, { recipient: "cur2", type: "info_response_received" })).length).toBe(1);
  });

  it("résout automatiquement la file de reprise quand l'escalade confie la demande à un suppléant", async () => {
    // cur1 est aussi Gardien : sa clôture laisse une demande à instruire sans référent.
    const cur1Member = await activate("cur1", "Conservatrice Un");
    const { id } = await submitRequest(deps, await as(deps, DAN), { ...REQ_INPUT, displayName: "Dan Test" });
    await decideRequest(deps, await as(deps, "cur1"), id, { action: "start_review" });
    await scheduleOwnDeparture(deps, cur1Member.principal, deps.now() + 3 * DAY_MS, "standard");
    deps.clock.t += 4 * DAY_MS;
    const r = await runWorkerTick(deps);
    expect(r.closures).toBe(1);
    expect(r.recoveryQueued).toBeGreaterThanOrEqual(1);
    expect(r.escalations).toBe(1); // même passage : la demande est confiée à cur2
    expect((await val<RequestDoc>(deps, P.request(id)))!.assigneeUid).toBe("cur2");
    const queue = Object.values((await val<Record<string, RecoveryItemDoc>>(deps, P.recoveryAll)) ?? {});
    expect(queue.find((q) => q.kind === "review_assignment")?.status).toBe("resolved");
    void arr;
  });
});
