/**
 * Point d'entrée public du portail « Gardiens du Futur » pour une intégration dans le musée national.
 * Les composants React clients portent leur propre directive "use client" ; les modules de domaine sont purs
 * (sans React ni Firebase) et utilisables côté serveur.
 */

// Composants réutilisables
export { RequestTimeline } from "./components/ui/Timeline";
export { RequestChip, Chip } from "./components/ui/Status";
export { Dialog } from "./components/ui/Dialog";
export { Field, LiveBadge } from "./components/ui/Field";
export { Guard } from "./components/Guard";
export { AuthProvider, useAuth, authErrorMessage } from "./features/auth/AuthProvider";
export { AnnouncerProvider, useAnnounce } from "./features/shared/Announcer";

// Passeport temporel (local)
export * from "./features/museum-passport/events";
export { usePassport } from "./features/museum-passport/usePassport";

// Domaine (pur)
export * from "./domain/accreditation";
export * from "./domain/collections";
export * from "./domain/contribution";
export * from "./domain/notifications";
export * from "./domain/retention";
export * from "./domain/roles";

// Contrats d'intégration et adaptateurs autonomes
export * from "./integration";
