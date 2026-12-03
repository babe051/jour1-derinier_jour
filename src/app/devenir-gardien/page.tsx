"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/features/auth/AuthProvider";

export default function DevenirGardienPage() {
  const { ready, user, isAnonymous, ensureAnonymous } = useAuth();
  const [anonError, setAnonError] = useState(false);

  useEffect(() => {
    if (!ready || user) return;
    ensureAnonymous().catch(() => setAnonError(true));
  }, [ready, user, ensureAnonymous]);

  const permanent = !!user && !isAnonymous;

  return (
    <div className="page">
      <div className="container page-top">
        <header className="page-head">
          <p className="eyebrow">Programme de contribution</p>
          <h1>Devenir Gardien du Futur</h1>
          <p className="lede">
            Un Gardien enrichit les collections du musée avec des réussites documentées ou des scénarios imaginés, sous le regard bienveillant des administrateurs.
          </p>
          {isAnonymous && <p className="small muted" role="status">Vous explorez en visiteur anonyme : aucune donnée personnelle n&rsquo;est enregistrée tant que vous ne créez pas de compte.</p>}
          {anonError && <p className="small muted">La session visiteur n&rsquo;a pas pu être ouverte ; vous pouvez tout de même lire cette page et créer un compte.</p>}
        </header>

        <div className="grid-2">
          <section aria-labelledby="role-title" className="stack">
            <h2 id="role-title" className="section" style={{ marginTop: 0 }}>Votre rôle</h2>
            <ul className="stack muted">
              <li>Proposer des contributions (réussite, découverte, innovation, description d&rsquo;exposition) rattachées à une salle.</li>
              <li>Citer vos sources pour tout fait historique ; marquer comme « scénario imaginé » tout récit postérieur à 2026.</li>
              <li>Répondre aux demandes de précisions des administrateurs.</li>
              <li>Mettre fin à votre mission quand vous le souhaitez, en choisissant la durée de conservation de vos données.</li>
            </ul>
          </section>
          <section aria-labelledby="req-title" className="stack">
            <h2 id="req-title" className="section" style={{ marginTop: 0 }}>Conditions</h2>
            <ul className="stack muted">
              <li>Disposer d&rsquo;une adresse e-mail et d&rsquo;un mot de passe d&rsquo;au moins 8 caractères.</li>
              <li>Rédiger une motivation de 30 à 1 500 caractères.</li>
              <li>Accepter que les administrateurs examinent chaque proposition avant sa publication.</li>
              <li>Une seule demande à la fois peut être en cours.</li>
            </ul>
          </section>
        </div>

        <section aria-labelledby="priv-title" className="panel panel--quiet" style={{ marginTop: "2rem" }}>
          <h2 id="priv-title">Vos données en bref</h2>
          <p className="muted">
            Nous collectons uniquement votre adresse e-mail, le nom d&rsquo;affichage choisi et le contenu de votre demande. Vous pouvez demander leur effacement. Les durées de conservation sont détaillées dans la section{" "}
            <Link className="link" href="/aide#donnees">Données personnelles</Link>.
          </p>
        </section>

        <div className="row" style={{ marginTop: "2rem" }}>
          {permanent ? (
            <Link className="btn btn--primary" href="/demande">Déposer ma demande</Link>
          ) : (
            <Link className="btn btn--primary" href="/connexion?mode=creer&next=/demande">Créer un compte et déposer ma demande</Link>
          )}
          {!permanent && <Link className="btn btn--ghost" href="/connexion?next=/demande">J&rsquo;ai déjà un compte</Link>}
        </div>
      </div>
    </div>
  );
}
