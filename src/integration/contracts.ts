/**
 * Contrats d'intégration entre le portail « Gardiens du Futur » et le musée national.
 *
 * Le portail ne dépend d'aucune implémentation du musée : il consomme ces interfaces. Pour l'intégrer,
 * le musée fournit ses propres adaptateurs (authentification partagée, catalogue des salles, URL, événements
 * de visite, réception des contributions approuvées) à la place des adaptateurs autonomes de `./standalone`.
 * Ce fichier ne contient que des types : il peut être importé côté serveur comme côté client.
 */
import type { ContributionCategory, ContributionKind } from "@/domain/contribution";
import type { MuseumCollection } from "@/domain/collections";
import type { MuseumEvent } from "@/features/museum-passport/events";

export type Unsubscribe = () => void;

export interface AuthenticatedUser {
  uid: string;
  displayName: string | null;
  email: string | null;
  isAnonymous: boolean;
}

/** Identité : le musée peut fournir sa propre session ; le portail n'a besoin que de ces informations. */
export interface AuthenticationAdapter {
  currentUser(): AuthenticatedUser | null;
  onAuthChange(handler: (user: AuthenticatedUser | null) => void): Unsubscribe;
  /** Jeton d'identité à transmettre à l'API du portail (en-tête Authorization, jamais dans l'URL). */
  getIdToken(): Promise<string | null>;
  signOut(): Promise<void>;
}

/** Catalogue des salles auxquelles un Gardien peut contribuer. */
export interface CollectionsAdapter {
  list(): Promise<readonly MuseumCollection[]>;
}

/** Liens vers le musée public. */
export interface MuseumNavigationAdapter {
  museumHomeUrl(): string;
  roomUrl(slug: string): string;
}

/** Événements de visite (salle entrée, œuvre vue, visite guidée terminée) pour le passeport temporel. */
export interface MuseumEventsAdapter {
  subscribe(handler: (event: MuseumEvent) => void): Unsubscribe;
}

/** Contribution approuvée telle qu'exportée vers le musée : aucune donnée personnelle (alias seulement). */
export interface ApprovedContribution {
  id: string;
  title: string;
  description: string;
  collection: string;
  category: ContributionCategory;
  year: number;
  /** « historical » = histoire documentée ; « speculative » = scénario imaginé (à signaler comme tel). */
  kind: ContributionKind;
  sources: string[];
  contributorAlias: string;
  approvedAt: string | null;
}

export interface ApprovedContributionsExport {
  version: number;
  generatedAt: string;
  items: ApprovedContribution[];
}

/** Récupération des contributions approuvées (réservée aux administrateurs côté serveur). */
export interface ContributionAdapter {
  exportApproved(): Promise<ApprovedContributionsExport>;
}

export interface PortalAdapters {
  auth: AuthenticationAdapter;
  collections: CollectionsAdapter;
  navigation: MuseumNavigationAdapter;
  events: MuseumEventsAdapter;
  contributions: ContributionAdapter;
}
