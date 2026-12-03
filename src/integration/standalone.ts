"use client";

/**
 * Adaptateurs autonomes (démonstration) : le portail fonctionne seul, sans le musée national.
 * Pour l'intégrer, le musée remplace tout ou partie de `standaloneAdapters` par ses propres implémentations
 * des interfaces de `./contracts` (par exemple une `CollectionsAdapter` lisant son catalogue réel).
 */
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { DEMO_COLLECTIONS } from "@/domain/collections";
import { MUSEUM_EVENT_NAME, isMuseumEvent } from "@/features/museum-passport/events";
import { api } from "@/lib/api";
import { MUSEUM_HOME_URL } from "@/lib/config";
import { firebaseAuth } from "@/lib/firebase-client";
import type {
  ApprovedContributionsExport,
  AuthenticatedUser,
  AuthenticationAdapter,
  CollectionsAdapter,
  ContributionAdapter,
  MuseumEventsAdapter,
  MuseumNavigationAdapter,
  PortalAdapters,
} from "./contracts";

const view = (u: User | null): AuthenticatedUser | null => (u ? { uid: u.uid, displayName: u.displayName, email: u.email, isAnonymous: u.isAnonymous } : null);

export const standaloneAuth: AuthenticationAdapter = {
  currentUser: () => view(firebaseAuth().currentUser),
  onAuthChange: (handler) => onAuthStateChanged(firebaseAuth(), (u) => handler(view(u))),
  getIdToken: async () => (await firebaseAuth().currentUser?.getIdToken()) ?? null,
  signOut: () => signOut(firebaseAuth()),
};

export const standaloneCollections: CollectionsAdapter = {
  list: async () => DEMO_COLLECTIONS,
};

export const standaloneNavigation: MuseumNavigationAdapter = {
  museumHomeUrl: () => MUSEUM_HOME_URL,
  roomUrl: (slug) => `${MUSEUM_HOME_URL.replace(/\/$/, "")}/salle/${encodeURIComponent(slug)}`,
};

/** Écoute l'événement navigateur « museum:event » que le musée national émet (voir features/museum-passport/events.ts). */
export const standaloneEvents: MuseumEventsAdapter = {
  subscribe(handler) {
    if (typeof window === "undefined") return () => undefined;
    const listener = (e: Event) => {
      const detail = (e as CustomEvent<unknown>).detail;
      if (isMuseumEvent(detail)) handler(detail);
    };
    window.addEventListener(MUSEUM_EVENT_NAME, listener);
    return () => window.removeEventListener(MUSEUM_EVENT_NAME, listener);
  },
};

export const standaloneContributions: ContributionAdapter = {
  exportApproved: () => api<ApprovedContributionsExport>("/export/contributions", { method: "GET" }),
};

export const standaloneAdapters: PortalAdapters = {
  auth: standaloneAuth,
  collections: standaloneCollections,
  navigation: standaloneNavigation,
  events: standaloneEvents,
  contributions: standaloneContributions,
};
