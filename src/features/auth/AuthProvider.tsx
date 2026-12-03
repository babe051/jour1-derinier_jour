"use client";

import {
  EmailAuthProvider,
  linkWithCredential,
  onIdTokenChanged,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  createUserWithEmailAndPassword,
  type User,
} from "firebase/auth";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { firebaseAuth } from "@/lib/firebase-client";
import { P } from "@/domain/paths";
import { useLiveDoc } from "@/hooks/useLive";

export interface MembershipView {
  uid: string;
  accreditationId: string;
  requestId: string;
  displayName: string;
  permissions: string[];
  collection: string;
  status: "active" | "closed";
  activatedAt: unknown;
  closedAt: unknown;
  onboarding: { done: string[] };
}

interface AuthCtx {
  ready: boolean;
  user: User | null;
  isAnonymous: boolean;
  /** Rôles lus en temps réel depuis des documents serveur (non modifiables par le client). */
  rolesReady: boolean;
  isStaff: boolean;
  /** Vrai si au moins une demande nomme cet utilisateur comme responsable (index tenu par le serveur, lecture seule). */
  isManager: boolean;
  membership: MembershipView | null;
  ensureAnonymous: () => Promise<void>;
  register: (p: { email: string; password: string; displayName: string }) => Promise<{ linked: boolean }>;
  signIn: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const Ctx = createContext<AuthCtx | null>(null);

export function useAuth(): AuthCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAuth hors AuthProvider");
  return c;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [, setTick] = useState(0);

  useEffect(() => {
    // onIdTokenChanged : se redéclenche aussi après linkWithCredential (même objet User muté, isAnonymous passe à false).
    const unsub = onIdTokenChanged(firebaseAuth(), (u) => {
      setUser(u);
      setTick((t) => t + 1);
      setReady(true);
    });
    return unsub;
  }, []);

  const permanentUid = user && !user.isAnonymous ? user.uid : null;
  const staff = useLiveDoc<Record<string, unknown>>(permanentUid ? P.staff(permanentUid) : null);
  const mem = useLiveDoc<MembershipView>(permanentUid ? P.membership(permanentUid) : null);
  const mgr = useLiveDoc<Record<string, unknown>>(permanentUid ? P.managerIndexOf(permanentUid) : null);
  const rolesReady = ready && (!permanentUid || (staff.status !== "loading" && mem.status !== "loading" && mgr.status !== "loading"));

  const ensureAnonymous = useCallback(async () => {
    const auth = firebaseAuth();
    await auth.authStateReady();
    if (!auth.currentUser) await signInAnonymously(auth);
  }, []);

  const register = useCallback(async ({ email, password, displayName }: { email: string; password: string; displayName: string }) => {
    const auth = firebaseAuth();
    await auth.authStateReady();
    const cur = auth.currentUser;
    if (cur?.isAnonymous) {
      // Conserve l'identité (uid) du visiteur anonyme et la rattache à un identifiant permanent.
      await linkWithCredential(cur, EmailAuthProvider.credential(email, password));
      await updateProfile(cur, { displayName });
      await cur.getIdToken(true);
      setUser(auth.currentUser);
      setTick((t) => t + 1);
      return { linked: true };
    }
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(cred.user, { displayName });
    return { linked: false };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(firebaseAuth(), email, password);
  }, []);
  const logout = useCallback(async () => {
    await signOut(firebaseAuth());
  }, []);

  const value: AuthCtx = {
    ready,
    user,
    isAnonymous: !!user?.isAnonymous,
    rolesReady,
    isStaff: !!staff.data,
    isManager: Object.keys(mgr.data ?? {}).some((k) => k !== "id"),
    membership: mem.data,
    ensureAnonymous,
    register,
    signIn,
    logout,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Message d'erreur Firebase Auth lisible (FR). */
export function authErrorMessage(code: string): string {
  switch (code) {
    case "auth/email-already-in-use":
    case "auth/credential-already-in-use":
      return "Cette adresse e-mail possède déjà un compte. Connectez-vous avec ce compte : votre session de visiteur anonyme ne contient aucune donnée du portail et sera simplement abandonnée.";
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
    case "auth/invalid-login-credentials":
      return "Adresse ou mot de passe incorrect.";
    case "auth/weak-password":
      return "Mot de passe trop faible : 8 caractères minimum.";
    case "auth/invalid-email":
      return "Adresse e-mail invalide.";
    case "auth/too-many-requests":
      return "Trop de tentatives. Patientez quelques minutes avant de réessayer.";
    case "auth/network-request-failed":
      return "Réseau indisponible. Vérifiez votre connexion.";
    case "auth/operation-not-allowed":
      return "Ce mode de connexion n'est pas activé dans Firebase (voir la documentation).";
    default:
      return "Une erreur d'authentification est survenue.";
  }
}
