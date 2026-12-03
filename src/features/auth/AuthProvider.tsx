"use client";

import {
  EmailAuthProvider,
  linkWithCredential,
  onAuthStateChanged,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  createUserWithEmailAndPassword,
  type User,
} from "firebase/auth";
import { doc } from "firebase/firestore";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { firebaseAuth, firestore } from "@/lib/firebase-client";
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

  useEffect(() => {
    const unsub = onAuthStateChanged(firebaseAuth(), (u) => {
      setUser(u);
      setReady(true);
    });
    return unsub;
  }, []);

  const permanentUid = user && !user.isAnonymous ? user.uid : null;
  const staffRef = useMemo(() => (permanentUid ? doc(firestore(), "gdf_staff", permanentUid) : null), [permanentUid]);
  const memRef = useMemo(() => (permanentUid ? doc(firestore(), "gdf_memberships", permanentUid) : null), [permanentUid]);
  const staff = useLiveDoc<Record<string, unknown>>(staffRef);
  const mem = useLiveDoc<MembershipView>(memRef);
  const rolesReady = ready && (!permanentUid || (staff.status !== "loading" && mem.status !== "loading"));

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
    isStaff: !!staff.data || (staff.status === "live" && staff.data !== null),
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
