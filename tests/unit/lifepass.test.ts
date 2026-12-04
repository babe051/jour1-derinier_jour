import { describe, expect, it } from "vitest";
import { buildLifePass, type LifePassInput } from "@/domain/lifepass";

const base: LifePassInput = { request: null, membership: null, departure: null };
const states = (i: LifePassInput) => Object.fromEntries(buildLifePass(i).steps.map((s) => [s.key, s.state]));

describe("LifePass", () => {
  it("couvre le cycle de vie complet en 9 étapes", () => {
    expect(buildLifePass(base).steps.map((s) => s.key)).toEqual(["request", "review", "decision", "activation", "onboarding", "mission", "departure", "closure", "erasure"]);
  });
  it("avant toute demande : la demande est l'étape en cours", () => {
    const p = buildLifePass(base);
    expect(p.steps[p.currentIndex]!.key).toBe("request");
    expect(p.next[0]).toMatch(/Déposer votre demande/);
  });
  it("demande envoyée : l'examen est en cours", () => {
    const i: LifePassInput = { ...base, request: { status: "submitted", createdAt: 1, updatedAt: 1 } };
    expect(states(i)).toMatchObject({ request: "done", review: "current", decision: "upcoming" });
  });
  it("en pause : le motif est visible et l'examen reste l'étape en cours", () => {
    const i: LifePassInput = { ...base, request: { status: "paused", createdAt: 1, updatedAt: 2, pauseReason: "Il manque une source" } };
    const p = buildLifePass(i);
    expect(p.steps.find((s) => s.key === "review")!.detail).toContain("Il manque une source");
  });
  it("refus : les étapes suivantes sont interrompues, jamais « à venir »", () => {
    const s = states({ ...base, request: { status: "rejected", createdAt: 1, updatedAt: 2, decisionReason: "Hors sujet" } });
    expect(s).toMatchObject({ decision: "stopped", activation: "stopped", mission: "stopped", closure: "stopped" });
  });
  it("membre actif : la mission est en cours, le départ est optionnel", () => {
    const s = states({
      request: { status: "active", createdAt: 1, updatedAt: 2 },
      membership: { status: "active", activatedAt: 3, onboardingDone: 7, onboardingTotal: 7 },
      departure: null,
    });
    expect(s).toMatchObject({ activation: "done", onboarding: "done", mission: "current", departure: "upcoming", closure: "upcoming" });
  });
  it("accueil non terminé : l'étape reste en cours sans bloquer la mission", () => {
    const s = states({ request: { status: "active", createdAt: 1, updatedAt: 2 }, membership: { status: "active", activatedAt: 3, onboardingDone: 2, onboardingTotal: 7 }, departure: null });
    expect(s.onboarding).toBe("current");
  });
  it("départ programmé : étape en cours + action « transférer vos responsabilités »", () => {
    const p = buildLifePass({
      request: { status: "active", createdAt: 1, updatedAt: 2 },
      membership: { status: "active", activatedAt: 3, onboardingDone: 7, onboardingTotal: 7 },
      departure: { status: "scheduled", closureAt: 99, retention: "standard" },
    });
    expect(p.steps[p.currentIndex]!.key).toBe("departure");
    expect(p.next.join(" ")).toMatch(/Transférer vos responsabilités/);
  });
  it("clôturé : tout est terminé sauf l'effacement, avec son échéance", () => {
    const p = buildLifePass({
      request: { status: "active", createdAt: 1, updatedAt: 2 },
      membership: { status: "closed", activatedAt: 3, closedAt: 50, onboardingDone: 7, onboardingTotal: 7 },
      departure: { status: "executed", closureAt: 50, executedAt: 50, retention: "extended", retentionUntil: 5000 },
    });
    const st = Object.fromEntries(p.steps.map((s) => [s.key, s]));
    expect(st.closure!.state).toBe("done");
    expect(st.erasure!.state).toBe("upcoming");
    expect(st.erasure!.at).toBe(5000);
    expect(st.erasure!.atKind).toBe("planned");
    expect(st.closure!.atKind ?? "past").toBe("past");
  });
  it("un départ annulé n'avance pas le cycle", () => {
    const s = states({
      request: { status: "active", createdAt: 1, updatedAt: 2 },
      membership: { status: "active", activatedAt: 3, onboardingDone: 7, onboardingTotal: 7 },
      departure: { status: "canceled", closureAt: 9, retention: "standard" },
    });
    expect(s).toMatchObject({ mission: "current", departure: "upcoming", closure: "upcoming" });
  });
});
