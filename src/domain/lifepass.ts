/**
 * LifePass : le cycle de vie COMPLET d'un compte sur une seule frise (arrivée, activation, mission, départ,
 * clôture, effacement) : étapes terminées, étape en cours, actions à venir.
 *
 * Fonction pure, alimentée par les données réelles du portail (demande, adhésion, départ) : aucun état local,
 * aucune donnée inventée. L'état est écrit en toutes lettres (jamais la couleur seule : voir Timeline).
 */
import type { RequestStatus } from "./accreditation";
import { RETENTION_OPTIONS, type RetentionKey } from "./retention";

export type LifeState = "done" | "current" | "upcoming" | "stopped";
export const LIFE_STATE_LABEL: Record<LifeState, string> = {
  done: "terminée",
  current: "étape en cours",
  upcoming: "à venir",
  stopped: "interrompue",
};

export interface LifeStep {
  key: "request" | "review" | "decision" | "activation" | "onboarding" | "mission" | "departure" | "closure" | "erasure";
  label: string;
  state: LifeState;
  /** Date de l'étape lorsqu'elle est connue. */
  at?: number;
  /** `past` : date à laquelle l'étape a eu lieu ; `planned` : échéance prévue. */
  atKind?: "past" | "planned";
  /** Ce que la personne doit comprendre ou faire à cette étape. */
  detail: string;
}

export interface LifePassInput {
  request: { status: RequestStatus; createdAt: number; updatedAt: number; pauseReason?: string; decisionReason?: string } | null;
  membership: { status: "active" | "closed"; activatedAt?: number; closedAt?: number; onboardingDone: number; onboardingTotal: number } | null;
  departure: { status: "scheduled" | "canceled" | "executed"; closureAt?: number; executedAt?: number; retention: RetentionKey; retentionUntil?: number } | null;
}

export interface LifePass {
  steps: LifeStep[];
  /** Index de l'étape en cours (ou de la dernière étape atteinte si tout est terminé). */
  currentIndex: number;
  /** Prochaines actions concrètes, en une phrase chacune. */
  next: string[];
}

const POST_REVIEW: readonly RequestStatus[] = ["approved", "provisioning", "provisioning_failed", "active"];

export function buildLifePass(input: LifePassInput): LifePass {
  const { request: r, membership: m, departure: d } = input;
  const closed = m?.status === "closed" || d?.status === "executed";
  const rejected = r?.status === "rejected";
  const activated = !!m && m.activatedAt !== undefined;
  const reviewStarted = !!r && r.status !== "submitted";
  const decided = !!r && (rejected || POST_REVIEW.includes(r.status));
  const scheduled = d?.status === "scheduled";
  const onboardingDone = !!m && m.onboardingTotal > 0 && m.onboardingDone >= m.onboardingTotal;

  const steps: LifeStep[] = [
    { key: "request", label: "Demande envoyée", state: r ? "done" : "current", at: r?.createdAt, detail: r ? "Votre demande a été déposée." : "Déposez votre demande pour devenir Gardien." },
    {
      key: "review",
      label: "Examen par un administrateur",
      state: !r ? "upcoming" : reviewStarted ? "done" : "current",
      at: reviewStarted ? r!.updatedAt : undefined,
      detail:
        r?.status === "paused"
          ? `En pause${r.pauseReason ? ` : ${r.pauseReason}` : ""}. Un administrateur reprendra l'examen.`
          : reviewStarted
            ? "Un administrateur a pris votre dossier en charge."
            : "Un administrateur doit prendre votre dossier en charge.",
    },
    {
      key: "decision",
      label: rejected ? "Décision : demande refusée" : "Décision de l'administrateur",
      state: !r ? "upcoming" : rejected ? "stopped" : decided ? "done" : "upcoming",
      at: decided ? r!.updatedAt : undefined,
      detail: rejected ? `Votre demande a été refusée${r?.decisionReason ? ` : ${r.decisionReason}` : "."}` : decided ? "Votre demande est approuvée." : "Seul un administrateur peut décider, jamais vous-même.",
    },
    {
      key: "activation",
      label: "Activation de votre espace Gardien",
      state: rejected ? "stopped" : activated ? "done" : decided ? "current" : "upcoming",
      at: m?.activatedAt,
      detail: activated ? "Récapitulatif d'activation remis : identifiant, accès, prochaines étapes." : "Le serveur crée votre accréditation et vous remet un récapitulatif sans mot de passe.",
    },
    {
      key: "onboarding",
      label: "Parcours d'accueil",
      state: rejected ? "stopped" : !activated ? "upcoming" : onboardingDone ? "done" : "current",
      detail: !activated ? "Disponible après l'activation." : `${m!.onboardingDone} étape(s) sur ${m!.onboardingTotal} terminée(s). Rien n'est forcé : reprenez quand vous voulez.`,
    },
    {
      key: "mission",
      label: "Mission de Gardien",
      state: rejected ? "stopped" : !activated ? "upcoming" : closed || scheduled ? "done" : "current",
      at: m?.activatedAt,
      detail: closed ? "Votre mission est terminée." : scheduled ? "Votre mission se poursuit jusqu'à la clôture programmée." : activated ? "Vous pouvez proposer des contributions et programmer votre départ à tout moment." : "Commence à l'activation.",
    },
    {
      key: "departure",
      label: "Départ programmé",
      state: rejected ? "stopped" : closed ? "done" : scheduled ? "current" : "upcoming",
      at: d?.status === "scheduled" || d?.status === "executed" ? d.closureAt : undefined,
      atKind: d?.status === "scheduled" ? "planned" : "past",
      detail: scheduled
        ? "Vérifiez vos responsabilités : ce qui n'est pas transféré passera en file de reprise."
        : closed
          ? "Le départ a été exécuté."
          : "Optionnel : vous choisissez la date et la conservation, et vous pouvez annuler jusqu'à la clôture.",
    },
    {
      key: "closure",
      label: "Clôture du compte",
      state: rejected ? "stopped" : closed ? "done" : "upcoming",
      at: d?.executedAt ?? m?.closedAt,
      detail: closed ? "Vos droits de contribution sont révoqués." : "À la date prévue, vos droits sont révoqués, quoi qu'il arrive.",
    },
    {
      key: "erasure",
      label: "Effacement des données personnelles",
      state: rejected ? "stopped" : "upcoming",
      at: closed ? d?.retentionUntil : undefined,
      atKind: "planned",
      detail: d ? `Conservation choisie : ${RETENTION_OPTIONS[d.retention]?.label ?? d.retention}.` : "Selon l'option de conservation que vous choisirez.",
    },
  ];

  const cur = steps.findIndex((s) => s.state === "current");
  const lastDone = steps.map((s) => s.state).lastIndexOf("done");
  const currentIndex = cur >= 0 ? cur : Math.max(0, lastDone);

  const next: string[] = [];
  if (!r) next.push("Déposer votre demande d'accréditation.");
  else if (rejected) next.push("Votre demande est close ; vous pouvez consulter le motif.");
  else if (!decided) next.push(r.status === "paused" ? "Répondre si une information vous est demandée, puis attendre la reprise." : "Attendre la décision d'un administrateur ; le suivi est en direct.");
  else if (!activated) next.push("Patienter quelques instants : votre espace est en cours d'activation.");
  else if (closed) next.push(d && d.retentionUntil ? "Vos données seront supprimées à l'échéance de conservation." : "Rien à faire : le musée public reste ouvert à toutes et tous.");
  else {
    if (!onboardingDone) next.push("Poursuivre le parcours d'accueil.");
    if (scheduled) next.push("Transférer vos responsabilités avant la clôture, ou annuler le départ.");
    else next.push("Proposer une contribution, ou prévisualiser votre départ sans rien modifier.");
  }
  return { steps, currentIndex, next };
}
