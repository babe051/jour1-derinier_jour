# Guide de test pour le jury

Objectif : parcourir l'essentiel du portail en une dizaine de minutes, sans lire le code. Les captures ci-dessous viennent de la version finale, jouée sur un jeu de données de démonstration.

## Liens

- **Application déployée** : aucune version publique n'est déployée à ce jour. Le portail se lance en local (voir ci-dessous).
- **Dépôt GitHub** : <https://github.com/babe051/jour1-derinier_jour>

## Prérequis

- Node.js 22 et npm
- Java (utilisé par l'émulateur de base de données Firebase)
- Firebase CLI (`firebase`)

Le mode ci-dessous utilise les **émulateurs Firebase** : aucune clé, aucun compte Firebase et aucune donnée réelle ne sont nécessaires. Les comptes de démonstration sont jetables et disparaissent à l'arrêt des émulateurs.

## Lancer le portail (3 terminaux, environ 2 minutes)

```bash
npm install
```

**Terminal 1 : émulateurs**

```bash
npm run emulators
```

Une fois « All emulators ready » affiché, chargez les règles de sécurité sur l'espace de noms utilisé par l'application (sans cette commande, l'aperçu de départ du parcours de test, étape 9, répond « Erreur interne » : l'émulateur n'applique pas les index sur cet espace de noms) :

```bash
curl -X PUT "http://127.0.0.1:9000/.settings/rules.json?ns=demo-gardiens" \
  -H "Authorization: Bearer owner" --data-binary @database.rules.json
```

**Terminal 2 : portail** (adresse : <http://localhost:3100>)

```bash
FIREBASE_DATABASE_EMULATOR_HOST=127.0.0.1:9000 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
FIREBASE_PROJECT_ID=demo-gardiens GDF_DEMO_MODE=true NEXT_PUBLIC_GDF_DEMO_MODE=true \
npm run dev:emulated
```

**Terminal 3 : compte administrateur et demandes d'exemple**

```bash
FIREBASE_DATABASE_EMULATOR_HOST=127.0.0.1:9000 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
FIREBASE_PROJECT_ID=demo-gardiens GDF_DEMO_MODE=true NEXT_PUBLIC_USE_EMULATORS=true \
DEMO_CURATOR_PASSWORD='Demo-Curator-1234' npm run seed -- --with-sample
```

## Comptes

| Rôle | Accès |
|---|---|
| Visiteur | aucun compte : l'accueil, l'aide et le passeport temporel sont libres |
| Demandeur | à créer par vous : <http://localhost:3100/connexion?mode=creer> (nom, e-mail, mot de passe de 8 caractères minimum) |
| Administrateur | `curator.demo@gardiens.test` / `Demo-Curator-1234` (créé par le terminal 3, émulateurs seulement) |
| Responsable | à créer par vous, avec **la même adresse e-mail** que celle saisie dans le champ « responsable » de la demande |

Utilisez **deux fenêtres de navigateur indépendantes** (ou une fenêtre privée) : une pour le demandeur, une pour l'administrateur.

## Parcours de test

| # | Qui | Action | Résultat attendu |
|---|---|---|---|
| 1 | Visiteur | Ouvrir <http://localhost:3100>. Déplacer la souris sur la frise (ou la parcourir avec les flèches du clavier). | L'année affichée en grand change. Avant 2026 : « Réussite documentée ». Après : « Futur imaginé ». Aucun compte demandé. |
| 2 | Demandeur | « Devenir Gardien du Futur », puis « Créer un compte et déposer ma demande ». Remplir le formulaire, saisir une adresse e-mail de responsable, « Envoyer ma demande ». | Page de suivi, statut **Envoyée**. |
| 3 | Administrateur | Se connecter avec le compte administrateur. Ouvrir la demande (« Ouvrir »), « Commencer l'examen ». | Côté demandeur, le statut passe à **En cours** sans recharger la page. |
| 4 | Administrateur | « Demander des informations », saisir une question, « Envoyer la question ». | Le demandeur voit **En pause**, la question et la prochaine action, en direct. |
| 5 | Demandeur | Répondre à la question. | L'administrateur voit la réponse. |
| 6 | Administrateur | « Reprendre », puis « Approuver », puis « Approuver et activer ». | Le demandeur voit **Validée** ; un message d'activation arrive dans `/messagerie`. |
| 7 | Demandeur | Ouvrir « Récapitulatif d'activation », puis « Passeport ». | Identifiant `GDF-2046-XXXXXX`, rôle, permissions, prochaines étapes, **aucun mot de passe**. Passeport et cycle de vie (LifePass) à jour. |
| 8 | Demandeur | « Mes contributions », « Nouvelle proposition », créer un brouillon. | La proposition apparaît dans la liste. Un fait documenté exige une source ; un scénario imaginé est signalé comme tel. |
| 9 | Demandeur | « Fin de mission », puis « Prévisualiser le départ ». | Aperçu **en lecture seule** : responsabilités sans titulaire, droits révoqués, données concernées, calendrier, garanties. Rien n'est écrit. |
| 10 | Demandeur | Choisir une date de clôture (au moins 1 jour à l'avance, 1 minute en mode démonstration), une conservation (immédiate, 30 ou 90 jours), cocher la confirmation, « Vérifier et programmer », puis « Programmer ma fin de mission ». | Départ programmé, avec rappels à 7 jours et 24 heures et possibilité d'annuler. |
| 11 | Administrateur | « Membres & départs », panneau « Temps de démonstration (simulé) » : « +7 jours », puis « Lancer le worker maintenant ». | Rapport du worker ; le temps est **simulé**. Cliquer « Réinitialiser » à la fin. |
| 12 | Tous | Naviguer au clavier seul (Tab, Maj+Tab, Entrée, Échap) ; réduire la fenêtre à 390 px de large. | Focus visible partout, menu replié accessible au clavier, aucune perte de fonction. |

## Captures de référence

**Étape 1 : accueil et frise**

![Accueil](screenshots/01-accueil-hero.png)

**Étape 4 : le demandeur voit la pause en direct**

![Suivi en pause](screenshots/04-suivi-en-pause.png)

**Étapes 3 et 4 : la demande côté administrateur**

![Demande côté administrateur](screenshots/06-conservateur-demande.png)

**Étape 7 : récapitulatif d'activation**

![Récapitulatif d'activation](screenshots/07-activation.png)

**Étape 9 : aperçu de départ en lecture seule**

![Aperçu de départ](screenshots/12-depart-apercu-continuite.png)

## En cas de problème

- « Erreur interne » à l'étape 9 : la commande `curl` des règles n'a pas été exécutée (ou les émulateurs ont été redémarrés depuis). Relancez-la.
- Un port est occupé (9000, 9099, 3100) : arrêtez le processus qui l'utilise, ou l'ancien émulateur.
- Pour repartir de zéro : arrêtez les émulateurs (les données disparaissent) et recommencez les trois terminaux.
- Le temps simulé est global : toujours « Réinitialiser » après la démonstration (voir `docs/JURY-DEMO.md` pour le déroulé chronométré).
