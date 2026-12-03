import { describe, expect, it } from "vitest";
import {
  TRANSITIONS,
  buildTimeline,
  checkTransition,
  nextStatuses,
  publicStage,
  REQUEST_STATUSES,
} from "@/domain/accreditation";
import { checkContributionTransition, isAuthorEditable } from "@/domain/contribution";
import { notificationId } from "@/domain/notifications";
import { ONBOARDING_STEPS, onboardingProgress } from "@/domain/onboarding";
import {
  DAY_MS,
  DEFAULT_CLOSURE_WINDOW,
  dueReminders,
  retentionDeadline,
  validateClosureDate,
} from "@/domain/retention";
import { hasPermission, isCurator, type Principal } from "@/domain/roles";
import { contributionDraftSchema, contributionSubmitIssues, submitRequestSchema } from "@/domain/validation";
import { accreditationIdFrom } from "@/domain/ids";

describe("machine à états de la demande", () => {
  it("autorise le chemin nominal", () => {
    expect(checkTransition("submitted", "under_review", "curator").ok).toBe(true);
    expect(checkTransition("under_review", "approved", "curator").ok).toBe(true);
    expect(checkTransition("approved", "provisioning", "system").ok).toBe(true);
    expect(checkTransition("provisioning", "active", "system").ok).toBe(true);
  });
  it("interdit les sauts d'état", () => {
    expect(checkTransition("submitted", "approved", "curator").ok).toBe(false);
    expect(checkTransition("submitted", "active", "system").ok).toBe(false);
    expect(checkTransition("rejected", "approved", "curator").ok).toBe(false);
    expect(checkTransition("active", "paused", "curator").ok).toBe(false);
  });
  it("interdit au candidat de décider et au curateur de provisionner", () => {
    expect(checkTransition("under_review", "approved", "applicant").ok).toBe(false);
    expect(checkTransition("approved", "provisioning", "curator").ok).toBe(false);
    expect(checkTransition("provisioning", "active", "applicant").ok).toBe(false);
  });
  it("exige un motif pour pause et refus", () => {
    expect(checkTransition("under_review", "paused", "curator").ok).toBe(false);
    expect(checkTransition("under_review", "paused", "curator", "Pièce manquante").ok).toBe(true);
    expect(checkTransition("under_review", "rejected", "curator", " ").ok).toBe(false);
  });
  it("chaque état non terminal a une sortie, les terminaux n'en ont pas pour un curateur", () => {
    for (const s of REQUEST_STATUSES) {
      if (s === "rejected" || s === "active") expect(nextStatuses(s, "curator")).toEqual([]);
    }
    expect(TRANSITIONS.every((t) => REQUEST_STATUSES.includes(t.from) && REQUEST_STATUSES.includes(t.to))).toBe(true);
  });
  it("projette les 4 statuts officiels", () => {
    expect(publicStage("submitted")).toBe("sent");
    expect(publicStage("under_review")).toBe("in_progress");
    expect(publicStage("pending_decision")).toBe("in_progress");
    expect(publicStage("paused")).toBe("paused");
    expect(publicStage("active")).toBe("validated");
    expect(publicStage("rejected")).toBe("rejected");
  });
  it("construit une frise avec états distincts (pas seulement la couleur)", () => {
    expect(buildTimeline("submitted").map((s) => s.state)).toEqual(["current", "upcoming", "upcoming"]);
    expect(buildTimeline("under_review").map((s) => s.state)).toEqual(["completed", "current", "upcoming"]);
    expect(buildTimeline("paused").map((s) => s.state)).toEqual(["completed", "paused", "upcoming"]);
    expect(buildTimeline("rejected").map((s) => s.state)).toEqual(["completed", "rejected", "upcoming"]);
    expect(buildTimeline("active").map((s) => s.state)).toEqual(["completed", "completed", "completed"]);
  });
});

describe("contributions", () => {
  it("applique son propre cycle de vie", () => {
    expect(checkContributionTransition("draft", "submitted", "author").ok).toBe(true);
    expect(checkContributionTransition("draft", "approved", "curator").ok).toBe(false);
    expect(checkContributionTransition("submitted", "under_review", "author").ok).toBe(false);
    expect(checkContributionTransition("under_review", "rejected", "curator").ok).toBe(false);
    expect(checkContributionTransition("under_review", "rejected", "curator", "Hors sujet").ok).toBe(true);
    expect(isAuthorEditable("under_review")).toBe(false);
    expect(isAuthorEditable("changes_requested")).toBe(true);
  });
  it("sépare faits historiques et scénarios imaginés", () => {
    const base = { title: "Titre", description: "x".repeat(30), collection: "energie", category: "science" as const, year: 2019 };
    expect(contributionSubmitIssues({ ...base, kind: "historical", sources: [] }).length).toBe(1);
    expect(contributionSubmitIssues({ ...base, kind: "historical", sources: ["https://x"] })).toEqual([]);
    expect(contributionSubmitIssues({ ...base, kind: "historical", year: 2040, sources: ["s"] }).length).toBe(1);
    expect(contributionSubmitIssues({ ...base, kind: "speculative", year: 2040, sources: [] })).toEqual([]);
  });
  it("valide et nettoie les entrées", () => {
    const ok = contributionDraftSchema.safeParse({ title: "  Hello  ", description: "d".repeat(25), collection: "energie", category: "science", year: 2030, kind: "speculative" });
    expect(ok.success && ok.data.title).toBe("Hello");
    expect(contributionDraftSchema.safeParse({ title: "A", description: "short", collection: "BAD SLUG", category: "x", year: 1999, kind: "y" }).success).toBe(false);
    expect(submitRequestSchema.safeParse({ displayName: "Nora", collection: "sante", area: "science", motivation: "court" }).success).toBe(false);
  });
});

describe("rôles", () => {
  const base: Principal = { uid: "u", isAnonymous: false, staffRole: null, membership: null };
  it("une identité Firebase seule n'accorde aucun droit", () => {
    expect(isCurator(base)).toBe(false);
    expect(hasPermission(base, "contribution:create")).toBe(false);
  });
  it("une session anonyme n'a jamais de droit, même avec un rôle", () => {
    const p: Principal = { ...base, isAnonymous: true, staffRole: "curator", membership: { status: "active", permissions: ["contribution:create"] } };
    expect(isCurator(p)).toBe(false);
    expect(hasPermission(p, "contribution:create")).toBe(false);
  });
  it("une adhésion clôturée n'a plus de permission", () => {
    const p: Principal = { ...base, membership: { status: "closed", permissions: ["contribution:create"] } };
    expect(hasPermission(p, "contribution:create")).toBe(false);
    expect(hasPermission({ ...p, membership: { status: "active", permissions: ["contribution:create"] } }, "contribution:create")).toBe(true);
  });
});

describe("conservation et rappels", () => {
  it("calcule l'échéance de suppression", () => {
    expect(retentionDeadline(0, "standard")).toBe(30 * DAY_MS);
    expect(retentionDeadline(0, "extended")).toBe(90 * DAY_MS);
    expect(retentionDeadline(1000, "immediate")).toBe(1000);
  });
  it("valide la date de clôture", () => {
    const now = 1_000_000_000_000;
    expect(validateClosureDate(now + 3600_000, now, DEFAULT_CLOSURE_WINDOW).ok).toBe(false);
    expect(validateClosureDate(now + 2 * DAY_MS, now, DEFAULT_CLOSURE_WINDOW).ok).toBe(true);
    expect(validateClosureDate(now + 400 * DAY_MS, now, DEFAULT_CLOSURE_WINDOW).ok).toBe(false);
    expect(validateClosureDate(NaN, now).ok).toBe(false);
  });
  it("calcule les rappels dus", () => {
    const close = 100 * DAY_MS;
    expect(dueReminders(close, 10 * DAY_MS)).toEqual([]);
    expect(dueReminders(close, 94 * DAY_MS)).toEqual(["d7"]);
    expect(dueReminders(close, 99.5 * DAY_MS)).toEqual(["d7", "d1"]);
    expect(dueReminders(close, close)).toEqual([]);
  });
});

describe("notifications, parcours, identifiants", () => {
  it("déduplique par identifiant déterministe", () => {
    expect(notificationId("u1", "request_approved:abc")).toBe(notificationId("u1", "request_approved:abc"));
    expect(notificationId("u1", "a")).not.toBe(notificationId("u2", "a"));
    expect(notificationId("u1", "a/b c")).toBe("u1__a_b_c");
  });
  it("suit la progression d'accueil", () => {
    expect(onboardingProgress([]).complete).toBe(false);
    const all = ONBOARDING_STEPS.map((s) => s.key);
    expect(onboardingProgress([...all, ...all, "inconnu"]).complete).toBe(true);
    expect(onboardingProgress(["mission", "mission"]).count).toBe(1);
  });
  it("génère un identifiant d'accréditation lisible", () => {
    expect(accreditationIdFrom(new Uint8Array([1, 2, 3, 4, 5, 6]))).toMatch(/^GDF-2046-[A-Z2-9]{6}$/);
  });
});

import { advanceOffset, MAX_ADVANCE_MS, MAX_CLOCK_OFFSET_MS, sanitizeOffset, virtualNow } from "@/domain/clock";

describe("horloge virtuelle de démonstration", () => {
  it("assainit les décalages douteux", () => {
    expect(sanitizeOffset(undefined)).toBe(0);
    expect(sanitizeOffset(-5)).toBe(0);
    expect(sanitizeOffset("abc")).toBe(0);
    expect(sanitizeOffset(NaN)).toBe(0);
    expect(sanitizeOffset(10 * MAX_CLOCK_OFFSET_MS)).toBe(MAX_CLOCK_OFFSET_MS);
  });
  it("ajoute le décalage à l'heure réelle et plafonne les avances", () => {
    expect(virtualNow(1000, 500)).toBe(1500);
    expect(advanceOffset(0, 7 * DAY_MS)).toBe(7 * DAY_MS);
    expect(advanceOffset(7 * DAY_MS, 30 * DAY_MS)).toBe(37 * DAY_MS);
    expect(advanceOffset(5, -1)).toBe(5);
    expect(advanceOffset(0, 10 * MAX_ADVANCE_MS)).toBe(MAX_ADVANCE_MS);
  });
  it("calcule les rappels dus selon l'horloge simulée", () => {
    const closure = 100 * DAY_MS;
    expect(dueReminders(closure, closure - 8 * DAY_MS)).toEqual([]);
    expect(dueReminders(closure, closure - 6 * DAY_MS)).toEqual(["d7"]);
    expect(dueReminders(closure, closure - 12 * 3_600_000)).toEqual(["d7", "d1"]);
    expect(dueReminders(closure, closure)).toEqual([]);
  });
});
