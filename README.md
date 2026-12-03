# Les Gardiens du Futur

Portail des contributeurs du musée « Mémoires de 2046 », réalisé pour la **Nuit de l'Info 2026**.

- **Sujet national** : « Le musée des réussites de l'Humanité ». Le musée (projet principal, `defie-principal`) reste ouvert à toutes et tous, sans compte.
- **Défi secondaire (FläktGroup)** : « Jour 1 → Dernier jour », catégorie Ergonomie / Accessibilité. Nous adaptons le cycle de vie complet d'un compte (arrivée en plusieurs étapes, suivi en temps réel, récapitulatif d'activation, départ maîtrisé, parcours accessible, documentation) aux **contributeurs du musée** : les « Gardiens du Futur ».

Le portail est un module **indépendant et intégrable** : il fonctionne seul (démonstration autonome) et se branche ensuite sur le musée (voir `docs/INTEGRATION.md`).

## Ce que fait le portail

1. Un visiteur devient candidat : il crée ou lie un compte permanent et dépose une demande d'accréditation.
2. Un conservateur examine la demande (en cours, en attente de décision, en pause avec demande d'informations, approuvée ou refusée avec motif).
3. Le candidat suit sa demande en temps réel (Envoyée, En cours, En pause, Validée).
4. À l'approbation, le serveur active l'adhésion et envoie un récapitulatif (identifiant, permissions, prochaines étapes) au Gardien et au conservateur.
5. Le Gardien suit un parcours d'accueil de 7 étapes et propose des contributions que les conservateurs modèrent.
6. Le Gardien programme la fin de sa mission (date de clôture, durée de conservation), reçoit des rappels, puis ses droits sont révoqués et ses données traitées selon le choix de conservation.

Détails : `docs/CHALLENGE-REQUIREMENTS.md` (correspondance exigence par exigence), `docs/ARCHITECTURE.md`.

## Pile technique

Next.js 16 (App Router), React 19, TypeScript, Firebase (Authentication, Firestore, Cloud Functions) côté client avec le SDK `firebase` et côté serveur avec `firebase-admin`, validation `zod`, tests `vitest` + `@firebase/rules-unit-testing`, `@playwright/test` + `@axe-core/playwright` pour les tests de bout en bout. Styles : CSS global tiré du musée (`src/styles/museum.css`) et `src/styles/portal.css`, polices Spectral et Source Sans 3 auto-hébergées.

## Prérequis

- Node.js 22 (version utilisée par les Cloud Functions, `functions/package.json`), npm.
- Java (nécessaire à l'émulateur Firestore) et Firebase CLI (`npm i -g firebase-tools` ou `npx firebase`).

## Installation

```bash
npm install
cp .env.example .env.local
```

Le fichier `.env.example` est préconfiguré pour le **mode émulateurs** (valeur par défaut) : aucun secret, aucun compte Firebase requis.

## Configuration de l'environnement

| Variable | Portée | Rôle |
|---|---|---|
| `NEXT_PUBLIC_FIREBASE_*` | navigateur | Configuration web Firebase du projet `jour1-derinier-jour` (publique par conception, voir ci-dessous). |
| `NEXT_PUBLIC_USE_EMULATORS` | navigateur | `true` : le client se connecte aux émulateurs Auth et Firestore. |
| `NEXT_PUBLIC_EMULATOR_PROJECT_ID` | navigateur | Identifiant de projet des émulateurs (`demo-gardiens`). |
| `NEXT_PUBLIC_GDF_DEMO_MODE` | navigateur | `true` : affiche les contrôles de démonstration accélérée (délai de clôture minimal d'1 minute, panneau d'horloge côté conservateur). Sans effet côté serveur hors émulateur. |
| `NEXT_PUBLIC_BASE_PATH` | build | Vide en autonome ; `/guardians` en mode intégré. |
| `NEXT_PUBLIC_MUSEUM_HOME_URL` | navigateur | URL du musée pour le lien « Retour au musée ». |
| `FIREBASE_PROJECT_ID` | serveur | Projet utilisé par le SDK Admin. |
| `FIRESTORE_EMULATOR_HOST`, `FIREBASE_AUTH_EMULATOR_HOST` | serveur | Redirigent le SDK Admin vers les émulateurs. |
| `GDF_ACCOUNT_OWNERSHIP` | serveur | `shared` (défaut) ou `exclusive` : voir `docs/SECURITY-PRIVACY.md`. |
| `GDF_DEMO_MODE` | serveur | `true` : autorise l'horloge de démonstration, **uniquement** si l'émulateur Firestore est détecté. |
| `WORKER_SECRET` | serveur | Secret de `POST /api/worker/tick`. Vide : l'endpoint refuse tout. Générer avec `openssl rand -hex 32`. |
| `GOOGLE_APPLICATION_CREDENTIALS` ou `FIREBASE_SERVICE_ACCOUNT_JSON` | serveur | Compte de service (projet réel uniquement). |

Ne jamais préfixer un secret par `NEXT_PUBLIC_` ni committer une valeur réelle. Les fichiers `.env`, `.env.local` et `firebase_env.txt` sont ignorés par Git.

## Configuration Firebase

La configuration web (clé d'API, domaine d'authentification, identifiant d'application) du projet `jour1-derinier-jour` figure dans `.env.example`. Ces valeurs identifient l'application côté navigateur et ne donnent aucun accès : la sécurité repose sur les règles Firestore et sur le serveur.

**Mode émulateurs (par défaut)** : `NEXT_PUBLIC_USE_EMULATORS=true`. Le client n'utilise pas la configuration réelle (clé fictive, projet `demo-gardiens`).

**Projet réel** (`NEXT_PUBLIC_USE_EMULATORS=false`), à faire dans la console Firebase :

1. Authentication : activer le fournisseur **Anonyme** et le fournisseur **E-mail / Mot de passe**.
2. Créer la base **Firestore** (mode production).
3. Déployer règles, index et fonctions :
   ```bash
   npm run build:functions
   npx firebase deploy --only firestore:rules,firestore:indexes,functions --project jour1-derinier-jour
   ```
4. Créer un **compte de service** (Paramètres du projet, Comptes de service) et le fournir au serveur uniquement : `GOOGLE_APPLICATION_CREDENTIALS` (chemin) ou `FIREBASE_SERVICE_ACCOUNT_JSON`. Ne jamais le committer.
5. Définir `WORKER_SECRET` et planifier un appel périodique de `POST /api/worker/tick` (ou s'appuyer sur la fonction planifiée, voir `docs/ARCHITECTURE.md`).
6. Désigner le premier conservateur : le compte doit d'abord s'être connecté une fois, puis `npm run bootstrap:curator -- adresse@exemple.fr --confirm-production` (avec `FIREBASE_PROJECT_ID` et le compte de service définis).

La démonstration accélérée (`/api/demo/advance`) est refusée hors émulateur, même si `GDF_DEMO_MODE=true`.

## Commandes

| Commande | Effet |
|---|---|
| `npm run dev` | Serveur de développement Next.js sur le port 3100. |
| `npm run emulators` | Émulateurs Firebase Auth (9099) et Firestore (8080), projet `demo-gardiens`. |
| `npm run dev:emulated` | `dev` avec `NEXT_PUBLIC_USE_EMULATORS=true`. |
| `npm run seed [-- --with-sample]` | `scripts/seed-demo.ts` : crée le conservateur de démonstration `curator.demo@gardiens.test` (mot de passe aléatoire affiché une seule fois, ou `DEMO_CURATOR_PASSWORD`) ; `--with-sample` ajoute trois candidats synthétiques (demande envoyée, en examen, en pause). Refuse de s'exécuter hors émulateurs. |
| `npm run bootstrap:curator -- <email> [--confirm-production]` | `scripts/bootstrap-curator.ts` : promeut un compte Firebase Auth existant en conservateur (document `gdf_staff`). Hors émulateurs : exige `FIREBASE_PROJECT_ID`, des identifiants explicites et `--confirm-production`. |
| `npm run worker:tick` | `scripts/worker-tick.ts` : exécute un passage du worker et affiche le rapport JSON. |
| `npm test` | Tests unitaires du domaine (vitest, sans Firebase). |
| `npm run test:emulator` | Tests d'intégration sous émulateurs Auth et Firestore (cycle de vie, contributions, départ, règles). |
| `npm run test:e2e` | Tests Playwright sous émulateurs. |
| `npm run test:all` | `typecheck`, `lint`, tests unitaires, tests émulateurs. |
| `npm run typecheck` | `tsc --noEmit`. |
| `npm run lint` | ESLint. |
| `npm run build` / `npm start` | Build de production et serveur (port 3100). |
| `npm run build:functions` | Construit la Cloud Function (`functions/build.mjs`). |

## Démonstration

Procédure complète : `docs/JURY-DEMO.md`. En résumé, dans trois terminaux :

```bash
npm run emulators
npm run seed
npm run dev:emulated
```

Les scripts `tsx` (`seed`, `bootstrap:curator`, `worker:tick`) ne lisent pas `.env.local` : exporter d'abord les variables serveur, par exemple `set -a; source .env.local; set +a`. Les émulateurs démarrent sans persistance : relancer `seed` après chaque redémarrage.

Puis ouvrir deux sessions de navigateur indépendantes (deux profils ou une fenêtre privée) : session A (candidat) et session B (conservateur). Aucun identifiant privilégié permanent n'est publié : le compte conservateur de démonstration est créé localement par le script de seed ou par `bootstrap:curator`, uniquement dans les émulateurs.

## Déploiement

- **Autonome** : héberger l'application Next.js (Node.js) avec les variables serveur ci-dessus, déployer règles, index et fonctions Firebase, planifier le worker.
- **Intégré au musée** : deux options (déploiement indépendant derrière un rewrite `/guardians`, ou montage dans l'application du musée), avec recommandation, dans `docs/INTEGRATION.md`.

L'application utilise des routes API serveur (`firebase-admin`) : elle ne peut pas être exportée comme site statique.

## Documentation

- `docs/CHALLENGE-REQUIREMENTS.md` : exigences officielles, fonctionnalités, tests.
- `docs/ARCHITECTURE.md` : architecture, données, machine à états, traitement planifié, notifications.
- `docs/INTEGRATION.md` : intégration dans le musée.
- `docs/ACCESSIBILITY.md` : décisions et résultats de tests d'accessibilité.
- `docs/SECURITY-PRIVACY.md` : autorisation, données personnelles, conservation, limites connues.
- `docs/JURY-DEMO.md` : procédure de démonstration.
- `docs/CHOIX-CONCEPTION.md` : explication courte des choix de conception.
