import type { Metadata } from "next";
import Link from "next/link";
import { Frise } from "@/features/frise/Frise";
import { MUSEUM_HOME_URL } from "@/lib/config";

export const metadata: Metadata = {
  title: "Accueil",
  description: "Devenez Gardien du Futur : contribuez au musée des réussites de l'Humanité (2006–2046).",
};

/** Le cycle de vie d'un Gardien, du premier au dernier jour : chaque étape existe dans le portail. */
const STATIONS = [
  { title: "Demande", text: "Vous présentez votre motivation, votre collection et votre responsable." },
  { title: "Examen", text: "Un administrateur prend le dossier en charge. Toute pause porte un motif." },
  { title: "Activation", text: "Votre espace est créé. Identifiant, droits et prochaines étapes vous sont remis." },
  { title: "Parcours", text: "Sept étapes d'accueil vous préparent à proposer vos premières réussites." },
  { title: "Contributions", text: "Vous documentez des faits ou imaginez des futurs, signalés comme tels." },
  { title: "Départ", text: "Vous choisissez la date de clôture et la durée de conservation de vos données." },
];

export default function HomePage() {
  return (
    <div className="page">
      <section className="container hero" aria-labelledby="hero-title">
        <Frise>
          <p className="eyebrow">Musée des réussites de l&rsquo;Humanité</p>
          <h1 id="hero-title">Préserver les réussites de l&rsquo;Humanité. Inspirer les générations futures.</h1>
          <p className="lede">
            Les Gardiens du Futur sont les contributeurs accrédités du musée. Ils documentent les réussites passées et imaginent, en les signalant comme telles, celles qui restent à accomplir.
          </p>
          <div className="row hero__cta">
            <Link className="btn btn--primary" href="/devenir-gardien">Devenir Gardien du Futur</Link>
            <a className="btn btn--ghost" href={MUSEUM_HOME_URL}>Visiter le musée</a>
          </div>
        </Frise>
      </section>

      <div className="container">
        <section aria-labelledby="public-title" className="manifest">
          <div>
            <h2 id="public-title">Le musée reste ouvert à toutes et tous.</h2>
            <p className="lede" style={{ marginTop: "1.2rem" }}>
              Visiter ne demande ni compte ni validation. Seul le rôle de contributeur, qui engage la fiabilité des collections, demande une accréditation.
            </p>
            <p style={{ marginTop: "1.4rem" }}>
              <a className="link" href={MUSEUM_HOME_URL}>Entrer dans le musée public</a>
            </p>
          </div>
          <ul className="marks">
            <li>Proposer une réussite, une découverte ou une innovation, avec ses sources.</li>
            <li>Décrire des scénarios imaginés, distingués des faits documentés.</li>
            <li>Faire examiner chaque proposition par les administrateurs avant publication.</li>
            <li>Suivre l&rsquo;état de vos demandes et de vos propositions en temps réel.</li>
          </ul>
        </section>

        <section aria-labelledby="how-title" style={{ marginTop: "clamp(3rem, 7vw, 5.5rem)" }}>
          <h2 id="how-title" className="section" style={{ margin: 0 }}>Du premier au dernier jour</h2>
          <p className="lede" style={{ marginTop: "0.8rem" }}>Un compte de Gardien a un début, une vie et une fin. Chaque étape est visible et suivie en direct.</p>
          <ol className="stations" style={{ ["--now" as string]: "0%" }}>
            {STATIONS.map((s, i) => (
              <li key={s.title}>
                <span className="st-n" aria-hidden="true">{i === 0 ? "Jour 1" : i === STATIONS.length - 1 ? "Dernier jour" : `Étape ${i + 1}`}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="cta-title" className="panel panel--paper invite on-paper">
          <div>
            <h2 id="cta-title">Prêt à rejoindre les Gardiens&nbsp;?</h2>
            <p>Lisez d&rsquo;abord les conditions, puis créez un compte pour déposer votre demande.</p>
          </div>
          <div className="row">
            <Link className="btn btn--primary" href="/devenir-gardien">Découvrir le rôle de Gardien</Link>
            <Link className="btn btn--on-paper" href="/aide">Aide et accessibilité</Link>
          </div>
        </section>
      </div>
    </div>
  );
}
