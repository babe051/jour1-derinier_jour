import type { Metadata } from "next";
import Link from "next/link";
import { MUSEUM_HOME_URL } from "@/lib/config";

export const metadata: Metadata = {
  title: "Accueil",
  description: "Devenez Gardien du Futur : contribuez au musée des réussites de l'Humanité (2006–2046).",
};

const STEPS = [
  { title: "Demande", text: "Vous présentez votre motivation, la collection qui vous attire et votre domaine de contribution." },
  { title: "Examen", text: "Un administrateur prend votre dossier en charge. Il peut vous poser une question ou mettre l'examen en pause, toujours avec un motif." },
  { title: "Activation", text: "Une fois la demande validée, votre espace Gardien est créé et votre passeport vous est remis." },
  { title: "Parcours", text: "Un parcours d'accueil en quelques étapes vous prépare à proposer vos premières réussites au musée." },
];

export default function HomePage() {
  return (
    <div className="page">
      <section className="container hero page-top" aria-labelledby="hero-title">
        <p className="eyebrow">Musée des réussites de l&rsquo;Humanité · 2006–2046</p>
        <hr className="rule" />
        <h1 id="hero-title">Préserver les réussites de l&rsquo;Humanité. Inspirer les générations futures.</h1>
        <p className="lede">
          Les Gardiens du Futur sont les contributeurs accrédités du musée : ils documentent les réussites passées et imaginent, en les signalant comme telles, celles qui restent à accomplir.
        </p>
        <div className="row" style={{ marginTop: "1.8rem" }}>
          <Link className="btn btn--primary" href="/devenir-gardien">Devenir Gardien du Futur</Link>
          <a className="btn btn--ghost" href={MUSEUM_HOME_URL}>Visiter le musée</a>
        </div>
      </section>

      <div className="container stack-lg">
        <section aria-labelledby="public-title" className="grid-2">
          <div>
            <h2 id="public-title" className="section" style={{ marginTop: 0 }}>Le musée reste ouvert à toutes et tous</h2>
            <p className="muted">
              La visite du musée est gratuite et ne demande aucun compte. Ce portail ne s&rsquo;adresse qu&rsquo;aux personnes qui souhaitent contribuer aux collections.
            </p>
            <p style={{ marginTop: "1rem" }}>
              <a className="link" href={MUSEUM_HOME_URL}>Entrer dans le musée public</a>
            </p>
          </div>
          <div className="panel panel--quiet">
            <h2 className="sub" style={{ marginTop: 0 }}>Le programme Gardien du Futur</h2>
            <ul className="stack muted">
              <li>Proposer une réussite, une découverte ou une innovation, avec ses sources.</li>
              <li>Décrire des scénarios imaginés, clairement distingués des faits documentés.</li>
              <li>Faire examiner chaque proposition par les administrateurs avant publication.</li>
              <li>Suivre l&rsquo;état de vos demandes et propositions en temps réel.</li>
            </ul>
          </div>
        </section>

        <section aria-labelledby="how-title">
          <h2 id="how-title" className="section">Comment cela fonctionne</h2>
          <ol className="steps">
            {STEPS.map((s) => (
              <li key={s.title}>
                <h3>{s.title}</h3>
                <p className="muted">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="cta-title" className="panel">
          <h2 id="cta-title">Prêt à rejoindre les Gardiens ?</h2>
          <p className="muted">Vous pouvez d&rsquo;abord lire les conditions, puis créer un compte pour déposer votre demande.</p>
          <div className="row" style={{ marginTop: "1rem" }}>
            <Link className="btn btn--primary" href="/devenir-gardien">Découvrir le rôle de Gardien</Link>
            <Link className="btn btn--ghost" href="/aide">Aide et accessibilité</Link>
          </div>
        </section>
      </div>
    </div>
  );
}
