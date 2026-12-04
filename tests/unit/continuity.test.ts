import { describe, expect, it } from "vitest";
import {
  OVERDUE,
  classifyRequest,
  continuityScore,
  countByKind,
  isActiveReview,
  isContributionOverdue,
  isOpenContribution,
  isTeamMemberOpen,
  pickBackup,
  responsibilityKey,
  transferDetail,
} from "@/domain/continuity";
import { DAY_MS } from "@/domain/retention";
import { transferSchema } from "@/domain/validation";

const NOW = 1_800_000_000_000;

describe("score de continuité", () => {
  it("mesure les responsabilités réaffectées parmi celles qui ont été identifiées", () => {
    expect(continuityScore(3, 1)).toMatchObject({ total: 4, percent: 75, empty: false });
    expect(continuityScore(0, 2).percent).toBe(0);
    expect(continuityScore(5, 0).percent).toBe(100);
  });
  it("vaut 100 mais le signale quand rien n'était à transférer", () => {
    expect(continuityScore(0, 0)).toMatchObject({ percent: 100, empty: true });
  });
  it("ignore les valeurs négatives ou fractionnaires", () => {
    expect(continuityScore(-3, 2.9)).toMatchObject({ reassigned: 0, unresolved: 2, percent: 0 });
  });
  it("compte par type", () => {
    const items = [
      { key: responsibilityKey("contribution", "a"), kind: "contribution" as const, refId: "a", label: "A" },
      { key: responsibilityKey("contribution", "b"), kind: "contribution" as const, refId: "b", label: "B" },
      { key: responsibilityKey("team_member", "r"), kind: "team_member" as const, refId: "r", label: "R" },
    ];
    expect(countByKind(items)).toEqual({ contribution: 2, team_member: 1, review_assignment: 0 });
  });
});

describe("responsabilités ouvertes", () => {
  it("une proposition publiée ou refusée n'est plus une responsabilité", () => {
    for (const s of ["draft", "changes_requested", "submitted", "under_review"] as const) expect(isOpenContribution(s)).toBe(true);
    for (const s of ["approved", "rejected"] as const) expect(isOpenContribution(s)).toBe(false);
  });
  it("seules les demandes en cours d'instruction engagent le référent", () => {
    for (const s of ["under_review", "pending_decision", "paused"] as const) expect(isActiveReview(s)).toBe(true);
    for (const s of ["submitted", "approved", "active", "rejected"] as const) expect(isActiveReview(s)).toBe(false);
  });
  it("un rattachement d'équipe s'éteint avec le refus ou la clôture de la personne", () => {
    expect(isTeamMemberOpen("active", "active")).toBe(true);
    expect(isTeamMemberOpen("under_review", null)).toBe(true);
    expect(isTeamMemberOpen("rejected", null)).toBe(false);
    expect(isTeamMemberOpen("active", "closed")).toBe(false);
  });
});

describe("anti-oubli et escalade", () => {
  const base = { status: "under_review" as const, assigneeUid: "cur1", updatedAt: NOW };
  it("ne signale rien tant que les délais ne sont pas dépassés", () => {
    expect(classifyRequest(base, NOW + DAY_MS, true).level).toBe("none");
    expect(classifyRequest({ status: "submitted", updatedAt: NOW }, NOW + DAY_MS, true).level).toBe("none");
  });
  it("rappelle le référent après 3 jours, puis escalade après 7", () => {
    expect(classifyRequest(base, NOW + OVERDUE.assignedReminderMs, true)).toMatchObject({ level: "reminder", target: "assignee" });
    expect(classifyRequest(base, NOW + OVERDUE.assignedEscalateMs, true)).toMatchObject({ level: "escalate", target: "assignee" });
  });
  it("rappelle tous les administrateurs pour une demande jamais prise en charge", () => {
    const r = { status: "submitted" as const, updatedAt: NOW };
    expect(classifyRequest(r, NOW + OVERDUE.unassignedReminderMs, true)).toMatchObject({ level: "reminder", target: "curators" });
    expect(classifyRequest(r, NOW + OVERDUE.unassignedEscalateMs, true)).toMatchObject({ level: "escalate", target: "curators" });
  });
  it("escalade tout de suite si le référent n'est plus disponible, même sans retard", () => {
    expect(classifyRequest(base, NOW + 1000, false)).toMatchObject({ level: "escalate", target: "assignee" });
  });
  it("même avec une question en attente, un référent parti est escaladé", () => {
    const r = { ...base, status: "paused" as const, clarification: { askedAt: NOW } };
    expect(classifyRequest(r, NOW + 1000, false).level).toBe("escalate");
  });
  it("relance le demandeur (jamais d'escalade contre lui) quand sa réponse tarde", () => {
    const r = { ...base, status: "paused" as const, clarification: { askedAt: NOW } };
    expect(classifyRequest(r, NOW + OVERDUE.clarificationReminderMs, true)).toMatchObject({ level: "reminder", target: "applicant" });
    expect(classifyRequest(r, NOW + 30 * DAY_MS, true).level).toBe("reminder");
  });
  it("repart de la réponse du demandeur une fois la question traitée", () => {
    const r = { ...base, status: "paused" as const, updatedAt: NOW, clarification: { askedAt: NOW, response: "ok", respondedAt: NOW + 10 * DAY_MS } };
    expect(classifyRequest(r, NOW + 11 * DAY_MS, true).level).toBe("none");
    expect(classifyRequest(r, NOW + 10 * DAY_MS + OVERDUE.assignedReminderMs, true).level).toBe("reminder");
  });
  it("ignore les demandes terminées ou en cours d'activation", () => {
    for (const s of ["approved", "rejected", "provisioning", "active"] as const) expect(classifyRequest({ status: s, updatedAt: NOW }, NOW + 60 * DAY_MS, true).level).toBe("none");
  });
  it("détecte une proposition soumise sans examen", () => {
    expect(isContributionOverdue("submitted", NOW, NOW + OVERDUE.contributionReminderMs)).toBe(true);
    expect(isContributionOverdue("submitted", NOW, NOW + DAY_MS)).toBe(false);
    expect(isContributionOverdue("draft", NOW, NOW + 30 * DAY_MS)).toBe(false);
  });
});

describe("suppléant d'escalade", () => {
  it("choisit l'administrateur le moins chargé, hors référent défaillant", () => {
    expect(pickBackup([{ uid: "a", load: 3 }, { uid: "b", load: 1 }, { uid: "c", load: 2 }], "x")).toBe("b");
    expect(pickBackup([{ uid: "a", load: 0 }, { uid: "b", load: 5 }], "a")).toBe("b");
  });
  it("départage à charge égale par identifiant (déterministe)", () => {
    expect(pickBackup([{ uid: "z", load: 1 }, { uid: "m", load: 1 }], undefined)).toBe("m");
  });
  it("renvoie null sans suppléant", () => {
    expect(pickBackup([], undefined)).toBeNull();
    expect(pickBackup([{ uid: "a", load: 0 }], "a")).toBeNull();
  });
});

describe("transfert : contrat et journal", () => {
  it("exige une confirmation explicite et une référence valide", () => {
    expect(transferSchema.safeParse({ kind: "contribution", refId: "abc123", to: "GDF-2046-AAAAAA", confirm: true }).success).toBe(true);
    expect(transferSchema.safeParse({ kind: "contribution", refId: "abc123", to: "GDF-2046-AAAAAA", confirm: false }).success).toBe(false);
    expect(transferSchema.safeParse({ kind: "contribution", refId: "abc123", to: "GDF-2046-AAAAAA" }).success).toBe(false);
    expect(transferSchema.safeParse({ kind: "password", refId: "abc123", to: "x@y.fr", confirm: true }).success).toBe(false);
    expect(transferSchema.safeParse({ kind: "team_member", refId: "../x", to: "x@y.fr", confirm: true }).success).toBe(false);
  });
  it("le texte d'audit dit qu'aucun droit n'est transféré et ne cite aucun nom", () => {
    const t = transferDetail("contribution", "GDF-2046-AAAAAA", "GDF-2046-BBBBBB", "member");
    expect(t).toMatch(/Aucun droit d'accès/);
    expect(t).toContain("GDF-2046-AAAAAA");
  });
});
