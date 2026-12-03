import type { Metadata } from "next";
import Link from "next/link";
import { RETENTION_OPTIONS } from "@/domain/retention";

export const metadata: Metadata = {
  title: "Aide et accessibilité",
  description: "Navigation au clavier, lecteurs d'écran, cycle de vie de la demande et données personnelles.",
};

export default function AidePage() {
  const retention = Object.values(RETENTION_OPTIONS);
  return (
    <div className="page">
      <div className="container page-top" style={{ maxWidth: 820 }}>
        <header className="page-head">
          <p className="eyebrow">Aide</p>
          <h1>Aide et accessibilité</h1>
          <p className="lede">Comment utiliser le portail au clavier ou avec un lecteur d&rsquo;écran, comment avance votre demande et ce que nous faisons de vos données.</p>
          <nav aria-label="Sur cette page" style={{ marginTop: "1rem" }}>
            <ul className="row">
              <li><a className="link" href="#clavier">Clavier</a></li>
              <li><a className="link" href="#lecteurs">Lecteurs d&rsquo;écran</a></li>
              <li><a className="link" href="#affichage">Affichage</a></li>
              <li><a className="link" href="#cycle">Cycle de la demande</a></li>
              <li><a className="link" href="#donnees">Données personnelles</a></li>
            </ul>
          </nav>
        </header>

        <div className="stack-lg">
          <section id="clavier" aria-labelledby="clavier-t" className="stack">
            <h2 id="clavier-t" className="section" style={{ marginTop: 0 }}>Navigation au clavier</h2>
            <ul className="stack muted">
              <li>Un lien d&rsquo;évitement « Aller au contenu » apparaît dès la première pression sur <span className="kbd">Tab</span> et mène directement au contenu principal.</li>
              <li>L&rsquo;ordre de tabulation suit l&rsquo;ordre visuel ; l&rsquo;élément qui a le focus est entouré d&rsquo;un contour visible.</li>
              <li><span className="kbd">Échap</span> ferme les fenêtres de dialogue ; le focus revient alors sur le bouton qui les avait ouvertes.</li>
              <li>Dans les formulaires, un envoi invalide place le focus sur le premier champ à corriger.</li>
            </ul>
          </section>

          <section id="lecteurs" aria-labelledby="lecteurs-t" className="stack">
            <h2 id="lecteurs-t" className="section" style={{ marginTop: 0 }}>Lecteurs d&rsquo;écran</h2>
            <ul className="stack muted">
              <li>Les changements d&rsquo;état importants sont annoncés dans des régions vocales : nouveau statut de votre demande, nouvelle notification, réponse envoyée.</li>
              <li>L&rsquo;état d&rsquo;une demande est toujours écrit en toutes lettres, jamais exprimé par la seule couleur.</li>
              <li>Les erreurs de formulaire sont liées à leur champ et signalées comme invalides.</li>
              <li>La frise d&rsquo;avancement et l&rsquo;historique sont des listes ordonnées.</li>
            </ul>
          </section>

          <section id="affichage" aria-labelledby="affichage-t" className="stack">
            <h2 id="affichage-t" className="section" style={{ marginTop: 0 }}>Contraste et animations</h2>
            <ul className="stack muted">
              <li>L&rsquo;interface utilise un thème sombre à texte clair et ne repose jamais sur la couleur seule pour transmettre une information.</li>
              <li>Si votre système demande de réduire les animations, l&rsquo;indication visuelle qui accompagne un changement de statut est désactivée.</li>
            </ul>
            <p className="small muted">Ce portail n&rsquo;a pas fait l&rsquo;objet d&rsquo;un audit d&rsquo;accessibilité complet. Si vous rencontrez un obstacle, signalez-le aux administrateurs.</p>
          </section>

          <section id="cycle" aria-labelledby="cycle-t" className="stack">
            <h2 id="cycle-t" className="section" style={{ marginTop: 0 }}>Cycle de vie de la demande</h2>
            <ol className="stack muted">
              <li><strong>Envoyée</strong> : votre demande est enregistrée et attend la prise en charge d&rsquo;un administrateur.</li>
              <li><strong>En cours</strong> : un administrateur examine votre dossier. Il peut vous poser une question ; l&rsquo;examen est alors <strong>en pause</strong> jusqu&rsquo;à votre réponse.</li>
              <li><strong>Validée</strong> : votre espace Gardien est créé automatiquement. Si l&rsquo;activation rencontre un incident, elle est relancée sans action de votre part.</li>
              <li><strong>Refusée</strong> : le motif vous est communiqué et vous pouvez déposer une nouvelle demande.</li>
            </ol>
            <p><Link className="link" href="/demande/suivi">Suivre ma demande</Link></p>
          </section>

          <section id="donnees" aria-labelledby="donnees-t" className="panel panel--quiet stack">
            <h2 id="donnees-t">Données personnelles</h2>
            <h3 className="sub">Ce que nous collectons</h3>
            <ul className="stack muted">
              <li>Votre adresse e-mail et un identifiant de compte (authentification).</li>
              <li>Le nom d&rsquo;affichage, la collection, le domaine et la motivation de votre demande.</li>
              <li>L&rsquo;historique des décisions de votre demande et vos notifications.</li>
              <li>Vos propositions de contributions, signées d&rsquo;un alias.</li>
            </ul>
            <p className="muted">Le musée public et le passeport temporel n&rsquo;en collectent aucune : le passeport reste dans votre navigateur.</p>
            <h3 className="sub">Conservation après la fin de mission</h3>
            <p className="muted">À la clôture de votre adhésion, vous choisissez la durée pendant laquelle vos données personnelles sont encore conservées. Ces durées sont des choix de conception de ce produit, pas des obligations légales.</p>
            <ul className="stack">
              {retention.map((r) => (
                <li key={r.key}><strong>{r.label}</strong> <span className="muted">: {r.purpose}</span></li>
              ))}
            </ul>
            <h3 className="sub">Demander l&rsquo;effacement</h3>
            <p className="muted">Depuis votre espace, « Terminer ma mission » programme la clôture et l&rsquo;effacement selon la durée choisie ; l&rsquo;effacement immédiat est possible.</p>
            <p className="small muted">Ce résumé n&rsquo;a pas valeur d&rsquo;avis juridique et ne prétend pas attester une conformité réglementaire complète.</p>
          </section>
        </div>
      </div>
    </div>
  );
}
