# Les Gardiens du Futur

Portail des contributeurs du musée « Mémoires de 2046 », réalisé pour la **Nuit de l'Info 2026**.

- **Sujet national** : « Le musée des réussites de l'Humanité ». Le musée (projet principal, dépôt séparé) reste ouvert à toutes et tous, sans compte.
- **Défi secondaire (FläktGroup)** : « Jour 1 → Dernier jour », catégorie Ergonomie / Accessibilité. Nous adaptons le cycle de vie complet d'un compte (arrivée en plusieurs étapes, suivi en temps réel, récapitulatif d'activation, départ maîtrisé, parcours accessible, documentation) aux **contributeurs du musée** : les « Gardiens du Futur ».

Le portail est un module **indépendant et intégrable** : il fonctionne seul et se branche ensuite sur le musée (voir `docs/INTEGRATION.md`).

## Les trois rôles

| Rôle | Dans le code | Ce qu'il fait |
|---|---|---|
| **Demandeur** (puis Gardien) | utilisateur permanent, adhésion `gdf/memberships/{uid}` | Dépose une demande, la suit en direct, répond aux demandes d'informations, reçoit son récapitulatif, suit le parcours d'accueil, contribue, programme son départ, exporte ses données. |
| **Administrateur / validateur** | identifiant interne `curator`, route `/conservateur`, enregistré dans `gdf/staff/{uid}` | Prend en charge, laisse en attente, met en pause (motif) ou demande des informations, reprend, approuve, refuse (motif obligatoire), modère les contributions, gère les départs, pilote le temps simulé. |
| **Responsable** (manager) | nommé par e-mail sur chaque demande (`managerEmail`, puis `managerUid`), index serveur `gdf/managerIndex`, route `/responsable` | Lecture seule : voit la demande, l'équipe et le départ des personnes qui l'ont désigné ; reçoit le récapitulatif d'activation, l'avis de départ, les rappels à 7 jours et 24 heures et l'avis de clôture. Ne décide jamais. |

## Correspondance avec les 6 exigences officielles

| # | Exigence | Où c'est réalisé |
|---|---|---|
| 1 | Arrivée en plusieurs étapes, validée par un autre rôle (accepté, refusé, en attente, en pause) | `src/domain/accreditation.ts` (machine à états), `src/server/requests.ts`, pages `/demande`, `/demande/suivi`, `/conservateur/demandes/[id]` |
| 2 | Suivi en temps réel (Envoyée, En cours, En pause, Validée) | Abonnements Realtime Database (`src/hooks/useLive.ts`), page `/demande/suivi`, annonces `aria-live` (`src/features/shared/Announcer.tsx`) |
| 3 | Récapitulatif à l'activation, puis guidage | `provisionMembership` (`src/server/requests.ts`), pages `/espace/activation`, `/espace/passeport` (passeport de Gardien), `/espace/parcours` (7 étapes), e-mails dans `/messagerie` |
| 4 | Départ maîtrisé : clôture planifiée, conservation, rappels, vie privée | `src/server/departure.ts`, `src/server/worker.ts`, `src/domain/retention.ts`, page `/espace/depart`, export `GET /api/me/export` |
| 5 | Parcours accessible | Composants `src/components/ui/*`, `src/styles/*.css`, page `/aide` ; décisions et tests : `docs/ACCESSIBILITY.md` et `docs/ACCESSIBILITY-TESTS.md` |
| 6 | Documentation des choix | `docs/CHOIX-CONCEPTION.md` et ce dépôt de documents |

Correspondance détaillée avec le statut honnête de chaque point : `docs/CHALLENGE-REQUIREMENTS.md`.

## Ce que nous innovons : la continuité du travail

> Notre système ferme les comptes, mais ne ferme jamais la continuité du travail.

Quand un Gardien part, ses droits sont révoqués à l'heure prévue, sans délai. Ce qu'il portait encore (propositions en cours, équipe rattachée, demandes à instruire) ne disparaît pas avec lui : c'est transféré à un successeur, escaladé à un administrateur ou placé en file de reprise.

| Innovation | En une phrase | Où |
|---|---|---|
| Aperçu du départ (Shadow Mode) | Voir l'impact d'un départ sans rien modifier | `/espace/depart`, `/conservateur/membres` |
| Tableau d'impact | Responsabilités, droits révoqués, données, rappels, garanties | mêmes pages |
| Zéro orphelin et transfert de responsabilité | Confier une responsabilité à un successeur ; seule une référence métier change, jamais un mot de passe, un jeton ou un droit | `/espace/depart` |
| Score de continuité | Part des responsabilités réaffectées, en pourcentage | mêmes pages |
| File de reprise | Ce qui n'a pas été transféré est repris par les administrateurs après la clôture | `/conservateur/continuite` |
| Anti-oubli et escalade automatique | Rappels de retard, puis réaffectation à l'administrateur disponible le moins chargé ; règles déterministes, sans IA | worker |
| LifePass | Cycle de vie complet du compte sur une frise de 9 étapes | `/espace/passeport` |
| Journal d'audit | Ajout seul, pseudonyme (numéro d'accréditation, jamais nom ni e-mail) | `/conservateur/continuite` |

La clôture n'est **jamais retardée** par cette couche. Audit détaillé, statuts et preuves : `docs/INNOVATION-AUDIT.md`.

## Rôle de l'IA dans le projet

Une IA a servi d'assistant pour développer nos idées : analyser les idées, signaler les points faibles et aider à les améliorer. Le portail n'embarque aucune IA ; toutes ses règles sont déterministes.

**Compléments hors des six points du défi** (extras, à ne pas confondre avec les exigences) : lecteur vocal (Web Speech API, à activer par l'utilisateur), contributions soumises à relecture par les administrateurs, passeport temporel (exploration du musée, état local au navigateur), responsable en lecture seule et boîte de réception intégrée (précisions utiles au défi, mais au-delà de sa liste officielle).

## Pile technique

Next.js 16 (App Router), React 19, TypeScript. **Firebase Realtime Database comme seule base de données** (client `firebase/database`, serveur `firebase-admin/database`) et Firebase Authentication. Pas de Firestore. Validation `zod`, envoi SMTP optionnel `nodemailer`, tests `vitest`, `@firebase/rules-unit-testing`, `@playwright/test` et `@axe-core/playwright`. Polices Spectral et Source Sans 3 auto-hébergées.

Principe : **le client lit, le serveur écrit.** Les règles (`database.rules.json`) n'autorisent aucune écriture depuis le navigateur, sauf l'état de lecture des notifications (`read`, `readAt`) et des e-mails intégrés (`readAt`). Détails : `docs/ARCHITECTURE.md`, `docs/SECURITY-PRIVACY.md`.

## Prérequis

- Node.js 22 et npm.
- Firebase CLI (`npx firebase`) pour déployer les règles.
- Un compte de service du projet Firebase (voir ci-dessous).

## Lancer en local contre le vrai Firebase

Le portail est conçu pour tourner directement contre le projet réel `jour1-derinier-jour` : aucun émulateur n'est nécessaire pour l'utiliser.

1. **Installer et configurer**

   ```bash
   npm install
   cp .env.example .env.local
   ```

   `.env.example` contient la configuration web publique du projet (`NEXT_PUBLIC_FIREBASE_*`) et ses valeurs par défaut sont celles du projet réel : `NEXT_PUBLIC_USE_EMULATORS=false`.

2. **Console Firebase** (une seule fois) : Authentication, activer les fournisseurs **Anonyme** et **E-mail / Mot de passe** ; créer la Realtime Database.

3. **Compte de service** (serveur uniquement). Créer une clé dans la console (Paramètres du projet, Comptes de service), la stocker **hors du dépôt**, puis dans `.env.local` :

   ```bash
   GOOGLE_APPLICATION_CREDENTIALS=/chemin/absolu/hors/depot/serviceAccount.json
   # ou, à la place : FIREBASE_SERVICE_ACCOUNT_JSON='{...contenu du JSON...}' (secret d'hébergement)
   FIREBASE_PROJECT_ID=jour1-derinier-jour
   FIREBASE_DATABASE_URL=https://jour1-derinier-jour-default-rtdb.firebaseio.com
   ```

   Ne jamais committer ce fichier ni le préfixer par `NEXT_PUBLIC_`. Le `.gitignore` exclut `.env`, `.env.local`, `*-service-account*.json`, `serviceAccount*.json` et `gardiens-sa.json`.

4. **Déployer les règles de sécurité** (le client est en lecture seule grâce à elles) :

   ```bash
   npx firebase deploy --only database --project jour1-derinier-jour
   ```

5. **Désigner le premier administrateur** : le compte doit d'abord avoir été créé (page `/connexion`, « Créer un compte »), puis :

   ```bash
   set -a; source .env.local; set +a        # les scripts tsx ne lisent pas .env.local
   npm run bootstrap:curator -- adresse@exemple.fr --confirm-production
   ```

   Le script écrit `gdf/staff/{uid}`. Hors émulateurs, il exige `FIREBASE_PROJECT_ID`, des identifiants explicites et `--confirm-production`.

6. **Démarrer** : `npm run dev` puis ouvrir `http://localhost:3100`.

7. **(Facultatif) Worker planifié** : voir « Traitement planifié » ci-dessous. Pour une démonstration, le panneau « Temps de démonstration (simulé) » suffit à déclencher le worker.

### Variables d'environnement

| Variable | Portée | Rôle |
|---|---|---|
| `NEXT_PUBLIC_FIREBASE_*` (API key, auth domain, project id, storage bucket, sender id, app id) | navigateur | Configuration web Firebase, publique par conception. |
| `NEXT_PUBLIC_FIREBASE_DATABASE_URL` | navigateur | URL de la Realtime Database. |
| `NEXT_PUBLIC_BASE_PATH` | build | Vide en autonome ; `/guardians` en mode intégré. |
| `NEXT_PUBLIC_MUSEUM_HOME_URL` | navigateur | Cible du lien « Retour au musée ». |
| `FIREBASE_PROJECT_ID`, `FIREBASE_DATABASE_URL` | serveur | Projet et base utilisés par le SDK Admin. |
| `GOOGLE_APPLICATION_CREDENTIALS` ou `FIREBASE_SERVICE_ACCOUNT_JSON` | serveur, **secret** | Compte de service. Chemin hors dépôt, ou JSON fourni par l'hébergeur. |
| `GDF_ACCOUNT_OWNERSHIP` | serveur | `shared` (défaut) ou `exclusive` : voir `docs/SECURITY-PRIVACY.md`. En `exclusive`, la clôture désactive le compte Firebase Auth et révoque ses jetons, et l'effacement le supprime. |
| `WORKER_SECRET` | serveur, **secret** | Secret de `POST /api/worker/tick` (en-tête `x-worker-secret`). Vide : l'endpoint refuse tout. |
| `SMTP_URL`, `MAIL_FROM`, `PORTAL_PUBLIC_URL` | serveur, **secret** pour `SMTP_URL` | E-mail externe optionnel. **Sans `SMTP_URL`, aucun e-mail externe n'est envoyé** : les e-mails restent dans la boîte intégrée `/messagerie`. |
| `NEXT_PUBLIC_USE_EMULATORS`, `NEXT_PUBLIC_EMULATOR_PROJECT_ID`, `FIREBASE_DATABASE_EMULATOR_HOST`, `FIREBASE_AUTH_EMULATOR_HOST` | tests | Bascule vers les émulateurs Firebase (voir « Tests »). Laisser à `false` / vides pour le vrai projet. |
| `GDF_DEMO_MODE`, `NEXT_PUBLIC_GDF_DEMO_MODE` | tests | Fenêtre de clôture ramenée à 1 minute, **uniquement avec les émulateurs**. Sans effet sur le vrai projet. Ce n'est pas l'horloge simulée (voir ci-dessous). |

Les fichiers `.env`, `.env.local` et `firebase_env.txt` sont ignorés par Git. Ne jamais committer de valeur réelle de secret.

## Traitement planifié (worker)

`runWorkerTick` (`src/server/worker.ts`) reprend les activations en échec, envoie les rappels, exécute les clôtures échues (puis remplit la file de reprise), surveille les retards (rappels, escalade) et efface les données dont la conservation est écoulée. Un seul code, plusieurs déclencheurs :

- **Cloud Function `gardiensWorker`** (`functions/`, toutes les 5 minutes, région `europe-west1`) : code présent et empaqueté par `npm run build:functions`. **Son déploiement (`npx firebase deploy --only functions:gardiens`) n'est pas confirmé** : ne pas supposer qu'elle tourne.
- **`POST /api/worker/tick`** avec l'en-tête `x-worker-secret` (Cloud Scheduler ou cron).
- **`npm run worker:loop`** (planificateur local, un passage toutes les 5 minutes, `-- 1` pour chaque minute) : utilise le compte de service et `SMTP_URL` de la machine, rien n'est copié vers Secret Manager. À laisser tourner pendant la démonstration pour que rappels et clôtures partent à l'heure.
- **`npm run worker:tick`** (script, un seul passage).
- Le bouton « Lancer le worker maintenant » du panneau de temps simulé (administrateur).

## Temps simulé (démonstration)

L'horloge de démonstration est **simulée** : un décalage en millisecondes stocké dans `gdf/system/clockOffsetMs` est ajouté à l'heure réelle par le serveur (`getDeps().now()`). Rien ne modifie l'horloge du système.

- Réservé aux administrateurs : `POST /api/admin/time` (actions `advance`, `reset`, `tick`, `status`), rôle résolu côté serveur.
- Interface : panneau « Temps de démonstration (simulé) » sur `/conservateur/membres` (boutons +1, +7, +30, +91 jours, « Lancer le worker maintenant », « Réinitialiser »).
- Chaque avance ou remise à zéro est consignée dans `gdf/system/clockAudit` (identifiant de l'administrateur, date réelle, action, décalage).
- **Limites à connaître** : le décalage est **global** à toute la base (toutes les requêtes serveur, y compris le worker planifié, l'utilisent tant qu'il n'est pas remis à zéro) ; le bouton « Lancer le worker » traite **tous** les départs programmés, pas seulement celui de la démonstration ; le formulaire de départ choisit la date de clôture avec l'heure réelle du navigateur, donc **programmer la clôture avant d'avancer le temps**. Toujours **Réinitialiser** après une démonstration.

## E-mail

Les notifications de cycle de vie listées dans `src/domain/mail.ts` (`MAIL_TYPES` : demande envoyée, examen, pause, informations demandées, approbation, refus, récapitulatif d'activation, départ programmé, annulé, rappel, clôture, effacement) qui s'adressent à un demandeur, un Gardien ou un responsable produisent aussi un e-mail dans la **boîte intégrée** (`gdf/mailbox/{uid}`, page `/messagerie`) avec l'adresse réelle du destinataire, sans mot de passe ni jeton. Si `SMTP_URL` est défini, l'e-mail est en plus envoyé par SMTP (`src/server/mailer.ts`) ; un échec d'envoi ne bloque jamais l'opération. **Le chemin SMTP a été exercé avec un compte Gmail ; aucun fournisseur n'est configuré par défaut** : sans `SMTP_URL`, aucun e-mail n'est envoyé hors du portail. Les administrateurs reçoivent leurs notifications dans l'application seulement.

## Export des données

`GET /api/me/export` (jeton en en-tête `Authorization`) renvoie les données de l'utilisateur authentifié (profil, demandes avec historique visible, adhésion, contributions, notifications, e-mails intégrés, départ), sans jeton ni historique interne des administrateurs. Bouton « Exporter mes données » sur `/espace/depart`.

## Commandes

| Commande | Effet |
|---|---|
| `npm run dev` | Serveur de développement Next.js, port 3100. |
| `npm run build` / `npm start` | Build de production et serveur (port 3100). |
| `npm run typecheck` | `tsc --noEmit`. |
| `npm run lint` | ESLint. |
| `npm test` | Tests unitaires (vitest, sans Firebase). |
| `npm run bootstrap:curator -- <email> --confirm-production` | Promeut un compte Firebase Auth existant en administrateur. |
| `npm run worker:tick` | Un passage du worker, rapport JSON. |
| `npm run worker:loop` | Planificateur local : un passage toutes les 5 minutes. |
| `npm run build:functions` | Empaquette la Cloud Function (`functions/build.mjs`). |
| `npm run emulators`, `npm run test:emulator`, `npm run test:e2e`, `npm run dev:emulated`, `npm run test:all` | Pour les tests sous émulateurs Firebase (voir « Tests »). |
| `npm run seed [-- --with-sample]` | Données de démonstration, **émulateurs uniquement** (le script refuse de s'exécuter sans eux). |

## Tests : état honnête

| Quoi | Commande | État |
|---|---|---|
| Tests unitaires (domaine, e-mails, responsable, lecteur vocal, continuité, LifePass) : 6 fichiers, 69 cas | `npm test` | **Exécutés, passent** (dernière exécution à la rédaction de ce document). |
| Typage | `npm run typecheck` | **Exécuté, sans erreur.** |
| Lint | `npm run lint` | **Exécuté : 0 erreur, 1 avertissement** (`react-hooks/exhaustive-deps` dans `VoiceReader.tsx`). |
| Tests d'intégration et de règles sous émulateurs (4 fichiers dans `tests/emulator/` : cycle de vie, contributions et départ, règles, continuité) | `npm run test:emulator` | **Exécutés, 55 cas passent** avec les règles `database.rules.json` chargées. Ils exigent Java et l'émulateur Realtime Database. |
| Parcours Playwright `tests/e2e/continuity.spec.ts` (aperçu, transfert, audit, axe sur 7 états) | `npm run test:e2e` | **Exécuté, passe.** |
| Parcours Playwright `tests/e2e/lifecycle.spec.ts` (3 scénarios) | `npm run test:e2e` | **Non rejoué** après les changements de continuité. |
| Accessibilité : axe, clavier scripté, Lighthouse, zoom 200 % | Réussi | axe : 0 violation (35 combinaisons page/rôle, 8 dialogues, plus 3 dialogues et 2 états d'erreur testés ensuite) ; Lighthouse accessibilité 100 sur 6 pages publiques et sur 10 pages connectées (demandeur, membre, responsable, conservateur) ; clavier seul sur `/demande` vérifié ; détail et limites dans `docs/ACCESSIBILITY-TESTS.md` |
| Lecteurs d'écran réels (NVDA, VoiceOver, Orca) | Non testé | Seul l'arbre d'accessibilité Playwright a servi d'approximation |
| SMTP | n/a | Exercé avec un compte Gmail (envoi côté serveur) ; réception dans la boîte Gmail non vérifiée, un envoi a échoué une fois sans analyse de cause. |

**Vérifié manuellement sur le projet réel** (Realtime Database et Authentication de production) :

- demandeur : demande, puis côté administrateur prise en charge, pause, demande d'informations, reprise, approbation ; membre actif ; récapitulatif d'activation, passeport, parcours d'accueil, notifications ; contribution (création, soumission, approbation) ; programmation du départ ;
- rôle responsable : parcours complet ;
- boîte de réception `/messagerie` et export des données ;
- worker sur comptes jetables : rappels, clôture, effacement après conservation, annulation du départ.

## Tester l'application, pas à pas

1. **Préparer** : lancer le portail (voir plus haut) et ouvrir trois sessions de navigateur : demandeur, administrateur, responsable (voir « Comptes de test »).
2. **Arrivée** (demandeur) : `/demande`, envoyer la demande, puis `/demande/suivi`. L'administrateur prend en charge, met en pause avec un motif, reprend, approuve : le suivi change en direct, sans recharger.
3. **Activation** : `/espace/activation` (identifiant, permissions, prochaines étapes, aucun mot de passe), `/espace/parcours`, `/messagerie`.
4. **LifePass** : `/espace/passeport` affiche les 9 étapes du cycle de vie et les prochaines actions.
5. **Contribuer** : `/espace/contributions/nouvelle` crée une proposition (brouillon). Créer un second Gardien pour la suite.
6. **Aperçu du départ** : `/espace/depart`, « Prévisualiser le départ ». Rien n'est modifié : le tableau montre responsabilités, droits révoqués, données et rappels.
7. **Transférer** : « Transférer » sur une responsabilité, choisir le successeur, cocher la confirmation. Le score de continuité passe à 100 % et le successeur est notifié.
8. **Programmer le départ**, puis côté administrateur `/conservateur/membres` : panneau « Temps de démonstration (simulé) », avancer le temps, « Lancer le worker maintenant ». Rappels, clôture, puis, pour une responsabilité non transférée, entrée dans la file de reprise (`/conservateur/continuite`).
9. **Remettre l'horloge à zéro** (« Réinitialiser »).
10. **Au clavier seul** : Tab, Maj+Tab, Entrée, Espace, Échap ; le premier arrêt est le lien « Aller au contenu ».

Tests automatiques : `npm test` (unitaires) ; `npm run test:emulator` et `npm run test:e2e` (émulateurs Firebase, Java requis).

## Comptes de test (les trois rôles)

Aucun identifiant n'est publié dans ce dépôt. Pour tester :

1. **Demandeur** : créer un compte via `/connexion` (« Créer un compte ») ou `/devenir-gardien`, puis déposer une demande sur `/demande`. Le formulaire exige l'adresse e-mail du responsable.
2. **Administrateur** : créer un compte, puis le promouvoir avec `npm run bootstrap:curator` (voir plus haut), puis se connecter ; l'entrée « Administrateur » apparaît dans l'en-tête.
3. **Responsable** : créer un compte avec **la même adresse e-mail** que celle indiquée dans le champ « responsable » de la demande (avant ou après le dépôt : le serveur retrouve le compte à l'activation, à la programmation du départ et dans le worker). L'entrée « Mon équipe » (`/responsable`) apparaît ; il ne peut pas être son propre responsable.

Utiliser trois sessions de navigateur indépendantes (profils distincts ou fenêtres privées). La démonstration chronométrée est décrite dans `docs/JURY-DEMO.md`.

## Déploiement

- **Autonome** : héberger l'application Next.js (Node.js, routes API avec `firebase-admin` : pas d'export statique), fournir les variables serveur, déployer les règles (`firebase deploy --only database`), planifier le worker.
- **Intégré au musée** : déploiement indépendant derrière une réécriture `/guardians` (recommandé), ou montage dans l'application du musée. Voir `docs/INTEGRATION.md`.

## Documentation

- `docs/CHALLENGE-REQUIREMENTS.md` : les six exigences, point par point, avec statut.
- `docs/CHOIX-CONCEPTION.md` : note courte des choix de conception (exigence 6).
- `docs/ARCHITECTURE.md` : architecture, données, machine à états, traitement planifié, temps simulé, e-mail.
- `docs/INTEGRATION.md` : intégration dans le musée.
- `docs/SECURITY-PRIVACY.md` : autorisation, règles, données personnelles, conservation, limites.
- `docs/ACCESSIBILITY.md` : décisions d'accessibilité ; `docs/ACCESSIBILITY-TESTS.md` : résultats de tests d'accessibilité.
- `docs/INNOVATION-AUDIT.md` : les innovations de continuité, statut et preuves.
- `docs/JURY-DEMO.md` : démonstration de moins de 3 minutes et scénario de continuité.
