# Architecture

## Vue d'ensemble

Une seule base de données : **Firebase Realtime Database** (RTDB). Authentification : **Firebase Authentication**. Pas de Firestore.

```
 Navigateur (React 19, SDK firebase)                    Serveur Next.js (Node)                Firebase (projet jour1-derinier-jour)
 ───────────────────────────────────                    ──────────────────────                ────────────────────────────────────
 AuthProvider ── Auth (anonyme → e-mail lié) ─────────────────────────────────────────────▶ Authentication
 useLiveDoc / useLiveQuery ── onValue (LECTURE seule, règles) ────────────────────────────▶ Realtime Database (gdf/*)
 api() ── POST/PATCH/DELETE/GET + Authorization: Bearer <jeton> ──▶ src/app/api/**/route.ts
                                                                  │ route() : jeton → principal → limite de débit
                                                                  ▼
                                                      src/server/*  (Admin SDK : firebase-admin/database) ───▶ Realtime Database
                                                                  ▲
                         Cloud Function gardiensWorker ─┐         │
                         POST /api/worker/tick ─────────┼──▶ runWorkerTick() (un seul code)
                         scripts/worker-tick.ts ────────┤
                         POST /api/admin/time {tick} ───┘
```

Principe directeur : **le client lit, le serveur écrit.** Les règles (`database.rules.json`) autorisent la lecture ciblée (pour le temps réel) et interdisent toute écriture client, sauf l'état de lecture : `read` et `readAt` d'une notification, `readAt` d'un e-mail de la boîte intégrée. Toute transition de cycle de vie passe par le serveur (Admin SDK), qui vérifie l'acteur, l'état et la validité, écrit l'historique et les notifications.

Le serveur a besoin d'un **compte de service** (`GOOGLE_APPLICATION_CREDENTIALS`, chemin hors dépôt, ou `FIREBASE_SERVICE_ACCOUNT_JSON`) : voir `src/server/admin.ts`. Les règles se déploient avec `npx firebase deploy --only database`. Les émulateurs Firebase (Auth et Database) restent configurés (`firebase.json`, scripts `npm run emulators`, `test:emulator`, `test:e2e`, `seed`) uniquement pour les tests et les données synthétiques ; l'usage normal vise le projet réel.

## Frontières de modules

| Dossier | Contenu | Dépendances autorisées |
|---|---|---|
| `src/domain/` | Logique pure : machine à états (`accreditation.ts`), contributions (`contribution.ts`), rôles (`roles.ts`), responsable (`manager.ts`), conservation et rappels (`retention.ts`), horloge virtuelle (`clock.ts`), notifications (`notifications.ts`), e-mails (`mail.ts`), parcours d'accueil (`onboarding.ts`), validation `zod` (`validation.ts`), arborescence RTDB (`paths.ts`), identifiants (`ids.ts`), collections de démonstration (`collections.ts`) | Aucune : ni Firebase, ni React |
| `src/server/` | Cas d'usage (`requests.ts`, `contributions.ts`, `departure.ts`, `worker.ts`, `export.ts`), notifications et e-mails (`notify.ts`, `mailer.ts`, `recipients.ts`), authentification et rôles (`auth.ts`), injection d'horloge, base et auth (`deps.ts`), accès RTDB (`rt.ts`), enveloppe HTTP (`http.ts`), initialisation Admin (`admin.ts`) | `domain`, `firebase-admin`, `nodemailer` |
| `src/app/api/` | Routes fines : valident l'entrée avec `zod`, appellent `src/server` | `server`, `domain` |
| `src/lib/` | Configuration publique (`config.ts`), initialisation client unique (`firebase-client.ts`, application nommée `gardiens`), appel d'API authentifié (`api.ts`) | `firebase` (client) |
| `src/hooks/`, `src/features/`, `src/components/` | Abonnements temps réel, fournisseur d'authentification, annonceur lecteur d'écran, notifications et boîte de réception, passeport, lecteur vocal, composants d'interface | `domain`, `lib` |
| `src/styles/` | `museum.css` (tokens et base du musée), `portal.css` (compléments) | n/a |
| `src/app/` | Pages et routes API (Next.js App Router) | tout ce qui précède |

Règles : `domain` n'importe jamais `server` ni `features` ; `server` n'importe jamais le SDK client ; le navigateur n'importe jamais `src/server`. La logique du cycle de vie existe **une seule fois** : le serveur, le worker, les tests et l'interface consomment la même machine à états (`TRANSITIONS`).

## Modèle d'authentification

Firebase Authentication prouve l'**identité**, rien d'autre. Fournisseurs à activer : Anonyme et E-mail / Mot de passe.

1. **Visiteur** : peut explorer le musée sans compte. Une session **anonyme** Firebase peut être créée pour préparer une demande.
2. **Liaison** : pour déposer une demande, la session anonyme est **liée** à une identité permanente e-mail/mot de passe (`linkWithCredential`). L'`uid` est conservé. Si l'adresse possède déjà un compte, l'utilisateur se connecte avec ce compte ; la session anonyme ne contient aucune donnée du portail et est simplement abandonnée.
3. **Jeton** : le client envoie le jeton d'identité dans l'en-tête `Authorization: Bearer`, jamais dans l'URL. Le serveur le vérifie (`verifyIdToken`) et détecte le caractère anonyme (`sign_in_provider === "anonymous"`).

## Modèle d'autorisation

Les rôles ne viennent **jamais** du navigateur ni des revendications (claims) du jeton : ils sont lus dans des nœuds que seul le serveur écrit.

- `gdf/staff/{uid}` existe : l'utilisateur est **administrateur / validateur** (identifiant interne `curator`, route `/conservateur`). Premier administrateur : `npm run bootstrap:curator -- <email> --confirm-production`.
- `gdf/memberships/{uid}` avec `status: "active"` et `permissions` : l'utilisateur est **Gardien actif**.
- **Responsable** : nommé par e-mail sur la demande (`managerEmail`). Le serveur retrouve son compte (`getUserByEmail`) et tient à jour l'index `gdf/managerIndex/{managerUid}/{requestId}` ; les règles de lecture s'appuient sur cet index. Il n'a **aucune** permission d'écriture ni de décision ; il lit la demande, l'adhésion et le départ des personnes qui l'ont désigné (page `/responsable`). Il ne peut pas être son propre responsable.
- Une session anonyme n'a **jamais** de droit, même si un nœud existait pour son `uid` (`src/domain/roles.ts`, règles : `sign_in_provider !== 'anonymous'`).
- Permissions d'un Gardien : `contribution:create`, `contribution:edit_own`, `contribution:submit_own`, `contribution:view_own`, `membership:schedule_departure`, `passport:view`. À la clôture, `permissions` est supprimé et `status` passe à `closed`.
- Les mêmes contrôles existent en deux couches : fonctions `require*` du serveur (`src/server/auth.ts`) et règles RTDB (`database.rules.json`).

## Modèle de données (RTDB)

Tout est sous `gdf/` (aucune collision avec le musée). Horodatages en millisecondes ; tableaux vides et `null` n'existent pas dans RTDB (lecture par `arr()`). Contrat de chemins : `src/domain/paths.ts`.

| Nœud | Contenu principal | Lecture (règles) |
|---|---|---|
| `gdf/staff/{uid}` | `role` (`curator`), `displayName` | soi-même |
| `gdf/users/{uid}` | `activeRequestId`, `lastRequestId`, `updatedAt` | soi-même |
| `gdf/requests/{id}` | `applicantUid`, `displayName`, `collection`, `area`, `motivation`, `managerEmail`, `managerUid`, `status`, `assigneeUid`, `pause`, `clarification`, `decisionReason`, `accreditationId`, `provisioningError`, `version`, `createdAt`, `updatedAt` | candidat, administrateurs, responsable (via `managerIndex`) |
| `gdf/requestEvents/{id}` | historique visible du candidat | candidat, administrateurs |
| `gdf/requestStaffEvents/{id}` | historique interne | administrateurs |
| `gdf/managerIndex/{managerUid}/{requestId}` | `applicantUid`, `at` (écrit par le serveur) | le responsable |
| `gdf/memberships/{uid}` | `accreditationId` (`GDF-2046-XXXXXX`), `requestId`, `displayName`, `permissions`, `collection`, `status`, `activatedAt`, `closedAt`, `onboarding` | propriétaire, administrateurs, responsable |
| `gdf/contributions/{authorUid}/{id}` | propositions (voir ci-dessous) | auteur actif, administrateurs |
| `gdf/contributionIndex/{id}` | id → `authorUid` | administrateurs |
| `gdf/approved/{id}` | copie **sans donnée personnelle** des propositions approuvées (`contributorAlias`) | administrateurs |
| `gdf/notifications/{uid}/{id}` | notifications dans l'application ; `read`, `readAt` modifiables par le destinataire | destinataire |
| `gdf/mailbox/{uid}/{id}` | e-mails intégrés : `to`, `from`, `subject`, `textBody`, `deliveredVia` (`inbox` ou `smtp`), `readAt` | destinataire |
| `gdf/departures/{uid}` | `status` (`scheduled`, `canceled`, `executed`), `initiatedBy`, `closureAt`, `retention`, `retentionUntil`, `remindersSent`, `history` | propriétaire, administrateurs, responsable |
| `gdf/summaries/{requestId}` | récapitulatif d'activation : identifiant, rôle, permissions, collection, étapes suivantes, `deliveredTo` ; **aucun mot de passe ni jeton** | propriétaire, administrateurs |
| `gdf/retentionLog/{id}` | `at`, `retention`, `ownership`, `counts` : journal minimal, sans uid ni nom | administrateurs |
| `gdf/audit/{id}` | journal d'audit en ajout seul : `at`, `type`, `actorRole`, `actorRef`/`subjectRef` (numéros d'accréditation), `detail` | administrateurs |
| `gdf/recoveryQueue/{id}` | file de reprise : responsabilité non transférée à la clôture (`kind`, `status`, `ownerRef`, `queuedAt`) | administrateurs |
| `gdf/transfers/{id}` | trace serveur d'un transfert (`fromUid`, `toUid`), supprimée à l'effacement | **aucune lecture client** |
| `gdf/system/*` | `clockOffsetMs`, `clockAudit`, `worker_lock` | **fermé à tout client** |

Index : `database.rules.json` déclare les `.indexOn` utiles (demandes par `applicantUid`, `status`, `createdAt` ; départs par `status` ; notifications et e-mails par `createdAt`…).

Les mises à jour concurrentes passent par `tx()` (`src/server/rt.ts`) : transaction RTDB sur un nœud, avec lecture préalable pour que la valeur initiale `null` supposée par le SDK ne soit pas prise pour une absence.

## Machine à états de la demande

Source unique : `src/domain/accreditation.ts` (`TRANSITIONS`). Acteurs : `curator` (administrateur) et `system` (serveur, worker). Le candidat n'a aucune transition de statut : sa réponse à une demande d'informations est enregistrée sans changer l'état (la demande reste en pause jusqu'à la reprise par un administrateur).

```mermaid
stateDiagram-v2
    [*] --> submitted : candidat dépose
    submitted --> under_review : administrateur
    under_review --> pending_decision : administrateur
    pending_decision --> under_review : administrateur
    under_review --> paused : administrateur (motif)
    pending_decision --> paused : administrateur (motif)
    paused --> under_review : administrateur (reprise)
    under_review --> approved : administrateur
    pending_decision --> approved : administrateur
    under_review --> rejected : administrateur (motif)
    pending_decision --> rejected : administrateur (motif)
    paused --> rejected : administrateur (motif)
    approved --> provisioning : système
    provisioning --> active : système
    provisioning --> provisioning_failed : système
    provisioning_failed --> provisioning : système (worker)
    rejected --> [*]
    active --> [*]
```

Projection vers les statuts officiels du défi (`publicStage`) : `submitted` = **Envoyée** ; `under_review` et `pending_decision` = **En cours** ; `paused` = **En pause** ; `approved`, `provisioning`, `provisioning_failed`, `active` = **Validée** ; `rejected` = Refusée.

Actions de l'administrateur (`decideRequest`) : `start_review`, `set_pending`, `pause` (motif), `request_info` (question, met en pause), `resume`, `approve`, `reject` (motif). Autres propriétés : `version` incrémentée à chaque changement, une seule demande ouverte par identité (`gdf/users/{uid}/activeRequestId`), motif d'au moins 3 caractères pour pause et refus, historique écrit à chaque transition. L'activation (`provisionMembership`) est idempotente ; en cas d'échec, l'état `provisioning_failed` est repris par le worker.

**Activation** : crée l'adhésion (`GDF-2046-XXXXXX`, 6 permissions), écrit le récapitulatif (sans mot de passe ni jeton) et notifie le Gardien, l'administrateur référent (ou tous les administrateurs) et le responsable. **Parcours d'accueil en 7 étapes** : `src/domain/onboarding.ts` (la septième se valide en créant un premier brouillon). **Passeport de Gardien** : `/espace/passeport` et carte sur `/espace`.

Les contributions (extra, hors des six points) ont leur propre cycle (`src/domain/contribution.ts`) : `draft` → `submitted` → `under_review` → `changes_requested` (retour à `submitted` par l'auteur) / `approved` / `rejected`. L'approbation écrit la copie sans donnée personnelle dans `gdf/approved`.

## Suivi en temps réel

Le navigateur s'abonne aux nœuds RTDB avec `onValue` (`src/hooks/useLive.ts` : `useLiveDoc`, `useLiveQuery`). Le hook expose un état `loading`, `live`, `reconnecting` (d'après `.info/connected`) ou `error`. Les changements de statut sont annoncés via les régions `aria-live` de `Announcer.tsx`. L'abonnement est nettoyé au démontage. Aucun sondage : le serveur modifie le nœud, RTDB pousse la mise à jour.

## Départ, conservation et worker

Planification (`src/server/departure.ts`) : par le Gardien (`scheduleOwnDeparture`) ou par un administrateur avec motif (`scheduleStaffDeparture`, jamais sur soi-même). Date de clôture entre **1 jour** et **1 an** à l'avance (`validateClosureDate`) ; conservation `immediate`, `standard` (30 jours) ou `extended` (90 jours), choix de produit. Annulation possible jusqu'à la clôture (par le Gardien ou un administrateur). Demande d'effacement immédiat possible.

`runWorkerTick(deps)` (`src/server/worker.ts`) exécute, dans l'ordre : reprise des activations (`approved`, `provisioning` périmé, `provisioning_failed`), envoi des rappels, exécution des clôtures échues (puis remplissage de la file de reprise), surveillance des retards (rappels et escalade), effacement des données dont la conservation est écoulée. Chaque étape est idempotente et rejouable ; une erreur dans une étape est consignée dans `TickReport.errors` sans bloquer les autres.

- **Bail (lease)** : nœud `gdf/system/worker_lock` (60 s) acquis par transaction (heure réelle) ; si un autre exécutant le détient, le passage est ignoré (`skipped`).
- **Un seul code, plusieurs déclencheurs** : Cloud Function planifiée `gardiensWorker` (`functions/src/index.ts`, toutes les 5 minutes, région `europe-west1`, codebase `gardiens`, empaquetée par `npm run build:functions` ; **déploiement non confirmé**), `POST /api/worker/tick` (en-tête `x-worker-secret` égal à `WORKER_SECRET`, comparaison en temps constant, refus si le secret est vide), `npm run worker:tick`, et l'action `tick` de `POST /api/admin/time`.
- **Rappels** : à 7 jours (`d7`) et 24 heures (`d1`) avant la clôture ; un seul rappel (le plus proche) par passage ; chaque rappel est enregistré dans `remindersSent` et l'identifiant déterministe de notification empêche les doublons. Destinataires : le Gardien, les administrateurs et le responsable.
- **Clôture** : revendication atomique du départ (`executed`, `retentionUntil = clôture + durée`), adhésion `closed` et `permissions` supprimé, notifications au Gardien, aux administrateurs et au responsable. Si `GDF_ACCOUNT_OWNERSHIP=exclusive`, le compte Firebase Auth est ensuite désactivé et ses jetons révoqués.
- **Effacement** (après la conservation) : suppression des demandes et historiques, récapitulatifs, entrées `managerIndex`, notifications du Gardien (et celles des administrateurs qui le concernent), propositions non approuvées, nœuds `users` et `memberships` ; propositions approuvées conservées et **anonymisées** (« Ancien·ne Gardien·ne ») ; entrée **non identifiante** dans `gdf/retentionLog` ; en `exclusive`, suppression du compte Auth. Suppression aussi de la boîte intégrée `gdf/mailbox/{uid}` de la personne et des notifications et e-mails de son responsable qui la mentionnent (correctif récent, non rejoué sur données réelles).

### Temps simulé (démonstration)

`getDeps()` lit `gdf/system/clockOffsetMs` à chaque requête et fournit `now() = Date.now() + décalage`. Le décalage est valide entre 0 et 400 jours ; une avance unique est plafonnée à 120 jours (`src/domain/clock.ts`).

- `POST /api/admin/time` (administrateur résolu côté serveur) : `advance` (`days`, `hours`), `reset`, `tick` (exécute le **vrai** worker avec l'heure simulée), `status`. Chaque `advance` ou `reset` ajoute une ligne dans `gdf/system/clockAudit` (`at` réel, `by`, `action`, `offsetMs`).
- Panneau « Temps de démonstration (simulé) » sur `/conservateur/membres` : +1, +7, +30, +91 jours, « Lancer le worker maintenant », « Réinitialiser ».
- **Caveats** : le décalage est **global** (le worker planifié et `/api/worker/tick` l'utilisent aussi tant qu'il n'est pas remis à zéro) ; le passage déclenché par le panneau traite **tous** les départs programmés ; le bail utilise l'heure réelle ; le formulaire de départ choisit la date avec l'heure réelle du navigateur.
- Hors rapport avec cette horloge : `GDF_DEMO_MODE` (variable serveur) n'a d'effet que sous émulateur et ne fait que ramener le délai minimal de clôture à 1 minute.

## Notifications et e-mails

- **Notifications persistantes** : `gdf/notifications/{uid}/{id}`, canal `in_app`, identifiant déterministe `{recipientUid}__{dedupKey}` et création conditionnelle : un rejeu (nouvelle tentative, double clic, worker) ne duplique rien. Un nœud par destinataire ; les administrateurs reçoivent leur propre copie, avec `subjectUid` pour le rattachement. Le destinataire ne peut modifier que `read` et `readAt`.
- **E-mails** (`src/server/mailer.ts`, `src/domain/mail.ts`) : pour les types listés dans `MAIL_TYPES` et pour les destinataires qui ne sont pas administrateurs, un e-mail est **toujours** déposé dans la boîte intégrée `gdf/mailbox/{uid}/{id}` (page `/messagerie`), avec l'adresse réelle du destinataire (lue dans Firebase Auth), un sujet, un corps texte (identifiant, rôle et accès, prochaines étapes, lien) et un filtre qui masque tout motif ressemblant à un mot de passe ou à un jeton. Si `SMTP_URL` est défini, le message est en plus envoyé par SMTP (`nodemailer`, expéditeur `MAIL_FROM`, liens absolus d'après `PORTAL_PUBLIC_URL`) et marqué `deliveredVia: "smtp"`. Un échec d'envoi est journalisé (nom de l'erreur, jamais l'URL) et n'affecte pas l'opération métier. **Sans `SMTP_URL`, aucun e-mail externe n'est envoyé ; le chemin SMTP n'a jamais été exercé.**
- Responsable : `src/domain/manager.ts` définit les messages d'activation, de départ programmé, de rappel (7 jours, 24 heures) et de clôture.

## Export des données

`GET /api/me/export` (`src/server/export.ts`) : profil, demandes avec historique visible du candidat (jamais l'historique interne), adhésion, contributions, notifications, e-mails intégrés, départ. Ni jeton ni mot de passe. Bouton « Exporter mes données » (`src/features/shared/ExportDataButton.tsx`) sur `/espace/depart`.

## Continuité du travail

Module `src/domain/continuity.ts` (règles pures : types de responsabilité, score, seuils de retard `OVERDUE`, choix du suppléant, libellés du journal) et `src/server/continuity.ts` (inventaire, aperçu, transfert, file de reprise, surveillance des retards). Journal : `src/server/audit.ts`. Frise du cycle de vie : `src/domain/lifepass.ts`.

- **Responsabilités**, dérivées des données réelles : propositions ouvertes (`draft`, `changes_requested`, `submitted`, `under_review`), rattachement d'équipe (`managerUid`), demandes confiées à un administrateur (`assigneeUid`, statuts d'instruction).
- **Aperçu** (`simulateDeparture`, `GET /api/continuity/impact`) : lecture seule, même calcul que la clôture réelle.
- **Transfert** (`POST /api/continuity/transfer`, `GET /api/continuity/successors`) : seule une référence métier change.
- **Worker** : `runWorkerTick` enchaîne reprise des activations, rappels de clôture, clôtures, surveillance des retards (`watchOverdue` : rappels puis escalade vers l'administrateur disponible le moins chargé), nettoyage. La file de reprise est remplie **après** la révocation des droits, dans un bloc qui ne peut pas retarder la clôture.
- **Effacement** : `purgeContinuityOf` supprime les transferts et retire les données identifiantes de la file de reprise.
- **Pages** : `/espace/depart` (aperçu, transfert), `/espace/passeport` (LifePass), `/conservateur/membres` (aperçu d'impact d'un membre), `/conservateur/continuite` (file de reprise, règles, journal d'audit).

## Routes de l'application

Pages (`src/app/**/page.tsx`) :

- publiques et demandeur : `/`, `/devenir-gardien`, `/connexion`, `/demande`, `/demande/suivi`, `/aide`, `/notifications`, `/messagerie`, `/passeport-temporel` ;
- espace Gardien (`Guard need="member"`) : `/espace`, `/espace/activation`, `/espace/passeport`, `/espace/parcours`, `/espace/contributions`, `/espace/contributions/nouvelle`, `/espace/contributions/[id]`, `/espace/depart`, `/espace/profil` ;
- administrateur (`Guard need="staff"`) : `/conservateur`, `/conservateur/demandes/[id]`, `/conservateur/contributions`, `/conservateur/membres`, `/conservateur/continuite` ;
- responsable (`Guard need="manager"`) : `/responsable`.

Routes API (`src/app/api/**/route.ts`) : `POST /api/requests`, `POST /api/requests/[id]/decision`, `POST /api/requests/[id]/respond`, `POST /api/membership/onboarding`, `POST /api/contributions`, `PATCH|DELETE /api/contributions/[id]`, `POST /api/contributions/[id]/submit`, `POST /api/contributions/[id]/review`, `POST|DELETE /api/departure`, `POST /api/departure/erase`, `POST|DELETE /api/curator/members/[uid]/departure`, `GET /api/export/contributions`, `GET /api/me/export`, `GET /api/continuity/impact`, `GET /api/continuity/successors`, `POST /api/continuity/transfer`, `POST /api/admin/time`, `POST /api/worker/tick`.

La protection de route côté client (`Guard`) est un confort de navigation : l'autorisation réelle est appliquée par le serveur et par les règles RTDB.
