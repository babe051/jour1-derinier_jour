import Link from "next/link";
import { MUSEUM_HOME_URL } from "@/lib/config";

export function SiteFooter() {
  return (
    <footer className="gf">
      <div className="gf__inner">
        <p className="gf__years" aria-hidden="true">2006<i>→</i>2046</p>
        <p>
          <strong>Les Gardiens du Futur</strong> · portail des contributeurs du musée des réussites de l&rsquo;Humanité (2006–2046). Le musée reste{" "}
          <strong>ouvert à toutes et tous, sans compte</strong>.
        </p>
        <nav aria-label="Pied de page">
          <ul>
            <li><a className="link" href={MUSEUM_HOME_URL}>Musée public</a></li>
            <li><Link className="link" href="/aide">Aide &amp; accessibilité</Link></li>
            <li><Link className="link" href="/aide#donnees">Données personnelles</Link></li>
          </ul>
        </nav>
        <p className="small faint">Nuit de l&rsquo;Info 2026 · défi FläktGroup « Jour 1 → Dernier jour ». Les récits postérieurs à 2026 sont imaginés.</p>
      </div>
    </footer>
  );
}
