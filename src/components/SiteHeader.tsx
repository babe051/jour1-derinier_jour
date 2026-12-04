"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/features/auth/AuthProvider";
import { useMailbox } from "@/features/shared/useMailbox";
import { useNotifications } from "@/features/shared/useNotifications";
import { MUSEUM_HOME_URL } from "@/lib/config";
import { IconBell } from "./ui/Icons";

export function SiteHeader() {
  const path = usePathname();
  const { user, isAnonymous, isStaff, isManager, membership, logout, ready } = useAuth();
  const { unread } = useNotifications(true);
  const { unread: unreadMail } = useMailbox(true);
  const permanent = !!user && !isAnonymous;
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const open = menuFor === path;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuFor(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);
  const cur = (h: string) => (path === h || (h !== "/" && path.startsWith(h)) ? ("page" as const) : undefined);

  return (
    <header className="gh">
      <a className="skip-link" href="#contenu">Aller au contenu</a>
      <div className="gh__bar">
        <Link href="/" className="gh__brand">
          <span className="gh__mono" aria-hidden="true">M<i>/</i>46</span>
          <span className="gh__name">Les Gardiens du Futur<span className="sr-only"> : accueil du portail</span></span>
        </Link>
        <button type="button" className="gh__toggle" aria-expanded={open} aria-controls="nav-principale" onClick={() => setMenuFor(open ? null : path)}>
          <span className="gh__burger" aria-hidden="true"><i /></span>
          Menu
        </button>
        <nav id="nav-principale" className="gh__nav" aria-label="Navigation principale" data-open={open ? "true" : "false"}>
          <ul>
            <li><a className="gh__link" href={MUSEUM_HOME_URL}>Retour au musée public</a></li>
            {!permanent && <li><Link className="gh__link" href="/devenir-gardien" aria-current={cur("/devenir-gardien")}>Devenir Gardien</Link></li>}
            {permanent && !membership && !isStaff && <li><Link className="gh__link" href="/demande/suivi" aria-current={cur("/demande")}>Ma demande</Link></li>}
            {membership && <li><Link className="gh__link" href="/espace" aria-current={cur("/espace")}>Mon espace</Link></li>}
            {isStaff && <li><Link className="gh__link" href="/conservateur" aria-current={cur("/conservateur")}>Administrateur</Link></li>}
            {isManager && <li><Link className="gh__link" href="/responsable" aria-current={cur("/responsable")}>Mon équipe</Link></li>}
            <li><Link className="gh__link" href="/passeport-temporel" aria-current={cur("/passeport-temporel")}>Passeport temporel</Link></li>
            <li><Link className="gh__link" href="/aide" aria-current={cur("/aide")}>Aide &amp; accessibilité</Link></li>
            {permanent && (
              <li>
                <Link className="gh__link" href="/notifications" aria-current={cur("/notifications")}>
                  <IconBell width={18} height={18} /> Notifications
                  {unread > 0 && <><span className="badge" aria-hidden="true">{unread}</span><span className="sr-only">{` ${unread} non lue${unread > 1 ? "s" : ""}`}</span></>}
                </Link>
              </li>
            )}
            {permanent && (
              <li>
                <Link className="gh__link" href="/messagerie" aria-current={cur("/messagerie")}>
                  Messagerie
                  {unreadMail > 0 && <><span className="badge" aria-hidden="true">{unreadMail}</span><span className="sr-only">{` ${unreadMail} e-mail${unreadMail > 1 ? "s" : ""} non lu${unreadMail > 1 ? "s" : ""}`}</span></>}
                </Link>
              </li>
            )}
            {ready && permanent && <li><button type="button" className="gh__link" onClick={() => void logout()}>Déconnexion</button></li>}
            {ready && !permanent && <li><Link className="gh__link" href="/connexion" aria-current={cur("/connexion")}>Connexion</Link></li>}
          </ul>
        </nav>
      </div>
    </header>
  );
}
