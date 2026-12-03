import { DEMO_COLLECTIONS } from "@/domain/collections";
import { Chip, type Tone } from "@/components/ui/Status";
import { fmtDate, ms } from "@/hooks/useLive";
import type { MembershipView } from "@/features/auth/AuthProvider";
import type { DepartureView } from "@/features/espace/live";

export interface PassStatus {
  tone: Tone;
  label: string;
}

/** Statut du passeport dérivé de l'adhésion et du document de départ (jamais d'un état local). */
export function derivePassStatus(membership: Pick<MembershipView, "status">, departure: Pick<DepartureView, "status" | "closureAt"> | null): PassStatus {
  if (membership.status === "closed" || departure?.status === "executed") return { tone: "idle", label: "Clôturé" };
  if (departure?.status === "scheduled") return { tone: "wip", label: `Départ programmé le ${fmtDate(departure.closureAt, { dateStyle: "long" })}` };
  return { tone: "ok", label: "Actif" };
}

export function collectionTitle(slug: string): string {
  return DEMO_COLLECTIONS.find((c) => c.slug === slug)?.title ?? slug;
}

export function GuardianPass({
  displayName,
  accreditationId,
  collection,
  activatedAt,
  status,
}: {
  displayName: string;
  accreditationId: string;
  collection: string;
  activatedAt: unknown;
  status: PassStatus;
}) {
  const activated = ms(activatedAt);
  return (
    <article className="pass" aria-labelledby="pass-title">
      <div className="pass__top">
        <div>
          <p className="pass__eyebrow">Musée des Réussites de l’Humanité 2046</p>
          <h2 id="pass-title">Passeport du Gardien</h2>
        </div>
        <Chip tone={status.tone}>{status.label}</Chip>
      </div>
      <p className="pass__name">{displayName}</p>
      <dl>
        <dt>Accréditation</dt>
        <dd className="pass__id">{accreditationId}</dd>
        <dt>Fonction</dt>
        <dd>Gardien du Futur</dd>
        <dt>Collection</dt>
        <dd>{collectionTitle(collection)}</dd>
        <dt>Activé le</dt>
        <dd>{activated === null ? "—" : fmtDate(activated, { dateStyle: "long" })}</dd>
      </dl>
      <p className="pass__years">De 2006 à 2046 : quarante ans de réussites à préserver.</p>
    </article>
  );
}
