"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/features/auth/AuthProvider";
import { useNotifications } from "@/features/shared/useNotifications";
import { MUSEUM_HOME_URL } from "@/lib/config";
import { IconBell } from "./ui/Icons";

export function SiteHeader() {
  const path = usePathname();
  const { user, isAnonymous, isStaff, membership, logout, ready } = useAuth();
  const { unread } = useNotifications(true);
  const permanent = !!user && !isAnonymous;
  const cur = (h: string) => (path === h || (h !== "/" && path.startsWith(h)) ? ("page" as const) : undefined);

  return (
    <header className="gh">
      <a className="skip-link" href="#contenu">Aller au contenu</a>
      <div className="gh__bar">
        <Link href="/" className="gh__brand" aria-label="Les Gardiens du Futur — accueil du portail">
          <span className="gh__mono" aria-hidden="true">M<i>/</i>46</span>
          <span className="gh__name">Les Gardiens du Futur</span>
        </Link>
        <nav className="gh__nav" aria-label="Navigation principale">
          <ul>
            <li><a className="gh__link" href={MUSEUM_HOME_URL}>Retour au musée public</a></li>
            {!permanent && <li><Link className="gh__link" href="/devenir-gardien" aria-current={cur("/devenir-gardien")}>Devenir Gardien</Link></li>}
            {permanent && !membership && !isStaff && <li><Link className="gh__link" href="/demande/suivi" aria-current={cur("/demande")}>Ma demande</Link></li>}
            {membership && <li><Link className="gh__link" href="/espace" aria-current={cur("/espace")}>Mon espace</Link></li>}
            {isStaff && <li><Link className="gh__link" href="/conservateur" aria-current={cur("/conservateur")}>Conservateur</Link></li>}
            <li><Link className="gh__link" href="/passeport-temporel" aria-current={cur("/passeport-temporel")}>Passeport temporel</Link></li>
            <li><Link className="gh__link" href="/aide" aria-current={cur("/aide")}>Aide &amp; accessibilité</Link></li>
            {permanent && (
              <li>
                <Link className="gh__link" href="/notifications" aria-current={cur("/notifications")}>
                  <IconBell width={18} height={18} /> Notifications
                  {unread > 0 && <span className="badge" aria-label={`${unread} non lue${unread > 1 ? "s" : ""}`}>{unread}</span>}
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
