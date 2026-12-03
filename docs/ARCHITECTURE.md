# Architecture

## Vue d'ensemble

```
 Navigateur (React 19, SDK firebase)                    Serveur Next.js (Node)                Firebase
 ───────────────────────────────────                    ──────────────────────                ────────
 AuthProvider ── Auth (anonyme → e-mail lié) ─────────────────────────────────────────────▶ Authentication
 useLiveDoc / useLiveQuery ── onSnapshot (LECTURE seule, règles) ─────────────────────────▶ Firestore (gdf_*)
 api() ── POST/PATCH/DELETE + Authorization: Bearer <jeton> ──▶ src/app/api/**/route.ts
                                                                  │ route() : jeton → principal → limite de débit
                                                                  ▼
                                                      src/server/*  (transactions Admin SDK) ───▶ Firestore
                                                                  ▲
                         Cloud Function planifiée ──┐             │
                         POST /api/worker/tick ─────┼──▶ runWorkerTick() (un seul code)
                         scripts/worker-tick.ts ────┘
```

Principe directeur : **le client lit, le serveur écrit.** Les règles Firestore autorisent la lecture ciblée (pour le temps réel) et interdisent toute écriture client, à une exception près (l'état de lecture d'une notification). Toute transition de cycle de vie passe par une transaction serveur qui vérifie l'acteur, l'état et la validité, écrit l'historique et les notifications, de façon atomique.

## Frontières de modules

| Dossier | Contenu | Dépendances autorisées |
|---|---|---|
| `src/domain/` | Logique pure : machine à états (`accreditation.ts`), cycle de vie des contributions (`contribution.ts`), rôles (`roles.ts`), conservation et rappels (`retention.ts`), notifications (`notifications.ts`), parcours d'accueil (`onboarding.ts`), validation `zod` (`validation.ts`), identifiants (`ids.ts`), collections de démonstration (`collections.ts`) | Aucune : ni Firebase, ni React |
| `src/server/` | Cas d'usage transactionnels (`requests.ts`, `contributions.ts`, `departure.ts`, `worker.ts`, `notify.ts`), authentification et rôles (`auth.ts`), injection d'horloge, base et auth (`deps.ts`), enveloppe HTTP (`http.ts`), initialisation Admin (`admin.ts`) | `domain`, `firebase-admin` |
| `src/app/api/` | Routes fines : valident l'entrée avec `zod`, appellent `src/server` | `server`, `domain` |
| `src/lib/` | Configuration publique (`config.ts`), initialisation client unique (`firebase-client.ts`, application nommée `gardiens`), appel d'API authentifié (`api.ts`) | `firebase` (client) |
| `src/hooks/`, `src/features/`, `src/components/` | Abonnements temps réel, fournisseur d'authentification, annonceur lecteur d'écran, notifications, composants d'interface | `domain`, `lib` |
| `src/styles/` | `museum.css` (tokens et base du musée), `portal.css` (compléments) | n/a |
| `src/app/` | Pages et routes API (Next.js App Router) | tout ce qui précède |

Règles : `domain` n'importe jamais `server` ni `features` ; `server` n'importe jamais le SDK client ; le navigateur n'importe jamais `src/server`. La logique du cycle de vie existe **une seule fois** : le serveur, le worker, les tests et l'interface consomment la même machine à états (`TRANSITIONS`).

## Modèle d'authentification

Firebase Authentication prouve l'**identité**, rien d'autre.

1. **Visiteur** : peut explorer le musée sans compte. Une session **anonyme** Firebase peut être créée pour préparer une demande.
2. **Liaison** : pour déposer une demande, la session anonyme est **liée** à une identité permanente e-mail/mot de passe (`linkWithCredential`). L'`uid` est conservé. Si l'adresse possède déjà un compte, l'utilisateur se connecte avec ce compte ; la session anonyme ne contient aucune donnée du portail et est simplement abandonnée.
3. **Jeton** : le client envoie le jeton d'identité dans l'en-tête `Authorization: Bearer`, jamais dans l'URL. Le serveur le vérifie (`verifyIdToken`) et détecte le caractère anonyme (`sign_in_provider === "anonymous"`).

## Modèle d'autorisation

Les rôles ne viennent **jamais** du navigateur ni des revendications (claims) du jeton : ils sont lus dans des documents que seul le serveur écrit.

- `gdf_staff/{uid}` existe : l'utilisateur est **conservateur**.
- `gdf_memberships/{uid}` avec `status: "active"` et un tableau `permissions` : l'utilisateur est **Gardien actif**.
- Une session anonyme n'a **jamais** de droit, même si un document existait pour son `uid` (`src/domain/roles.ts`, règles `permanent()`).
- Permissions d'un Gardien : `contribution:create`, `contribution:edit_own`, `contribution:submit_own`, `contribution:view_own`, `membership:schedule_departure`, `passport:view`. À la clôture, le tableau est vidé : la révocation est effective immédiatement côté serveur et côté règles (lecture des contributions conditionnée au statut `active`).
- Les mêmes vérifications existent en deux couches : fonctions `require*` du serveur (`src/server/auth.ts`) et règles Firestore (`firestore.rules`).

## Modèle de données

Toutes les collections sont préfixées `gdf_` (aucune collision avec le musée). Les horodatages sont des `Timestamp` Firestore.

| Collection | Identifiant | Champs principaux |
|---|---|---|
| `gdf_staff` | `uid` du conservateur | `role` (`curator`), `displayName` |
| `gdf_users` | `uid` | `uid`, `activeRequestId`, `updatedAt` |
| `gdf_requests` | id généré | `id`, `applicantUid`, `displayName`, `collection`, `area`, `motivation`, `status`, `assigneeUid`, `pause` (`reason`, `kind` = `clarification` ou `hold`, `at`), `clarification` (`question`, `askedAt`, `response`, `respondedAt`), `decisionReason`, `accreditationId`, `provisioningError`, `version`, `createdAt`, `updatedAt` |
| `gdf_requests/{id}/events` | id généré | `from`, `to`, `actor` (`applicant`, `curator`, `system`), `actorUid`, `reason`, `note`, `visibility` (`applicant` ou `staff`), `at` : historique du cycle de vie |
| `gdf_memberships` | `uid` | `uid`, `accreditationId` (`GDF-2046-XXXXXX`), `requestId`, `displayName`, `role` (`contributor`), `permissions[]`, `collection`, `status` (`active`, `closed`), `activatedAt`, `closedAt`, `onboarding` (`done[]`, `updatedAt`) |
| `gdf_contributions` | id généré | `id`, `authorUid` (null après anonymisation), `authorAlias`, `title`, `description`, `collection`, `category`, `year` (2006 à 2046), `kind` (`historical` ou `speculative`), `sources[]`, `status`, `reviewNote`, `createdAt`, `updatedAt`, `submittedAt`, `decidedAt` |
| `gdf_notifications` | `{recipientUid}__{dedupKey}` | `id`, `recipientUid`, `subjectUid`, `type`, `title`, `body`, `link`, `important`, `read`, `readAt`, `createdAt`, `deliveries[]` (`channel`, `status`, `at`) |
| `gdf_departures` | `uid` | `uid`, `accreditationId`, `status` (`scheduled`, `canceled`, `executed`), `initiatedBy` (`self`, `staff`), `initiatedReason`, `closureAt`, `retention` (`immediate`, `standard`, `extended`), `retentionUntil`, `remindersSent[]` (`d7`, `d1`), `history[]`, `createdAt`, `executedAt` |
| `gdf_summaries` | `requestId` | `requestId`, `uid`, `accreditationId`, `displayName`, `role`, `permissions[]`, `collection`, `activatedAt`, `nextSteps[]`, `onboardingPath`, `deliveredTo[]` |
| `gdf_retention_log` | id généré | `at`, `retention`, `ownership`, `counts` : journal minimal, sans uid ni nom |
| `gdf_system` | `clock`, `worker_lock` | `clock.offsetMs` (démonstration) ; `worker_lock.owner`, `worker_lock.until` (bail). Fermée à tout client |

Index composites : `firestore.indexes.json` (notifications par destinataire et date, contributions par auteur et date, demandes par candidat et date ou par statut et date, événements par visibilité et date).

## Machine à états de la demande

Source unique : `src/domain/accreditation.ts` (`TRANSITIONS`). Acteurs : `curator` (conservateur) et `system` (serveur, worker). Le candidat n'a aucune transition de statut : sa réponse à une demande d'informations est enregistrée sans changer l'état (la demande reste en pause jusqu'à la reprise par le conservateur).

```mermaid
stateDiagram-v2
    [*] --> submitted : candidat dépose
    submitted --> under_review : conservateur
    under_review --> pending_decision : conservateur
    pending_decision --> under_review : conservateur
    under_review --> paused : conservateur (motif)
    pending_decision --> paused : conservateur (motif)
    paused --> under_review : conservateur (reprise)
    under_review --> approved : conservateur
    pending_decision --> approved : conservateur
    under_review --> rejected : conservateur (motif)
    pending_decision --> rejected : conservateur (motif)
    paused --> rejected : conservateur (motif)
    approved --> provisioning : système
    provisioning --> active : système
    provisioning --> provisioning_failed : système
    provisioning_failed --> provisioning : système (worker)
    rejected --> [*]
    active --> [*]
```

Projection vers les statuts officiels du défi (`publicStage`) : `submitted` = **Envoyée** ; `under_review` et `pending_decision` = **En cours** ; `paused` = **En pause** ; `approved`, `provisioning`, `provisioning_failed`, `active` = **Validée** ; `rejected` = Refusée.

Autres propriétés : version incrémentée à chaque changement (`version`), une seule demande ouverte par identité (`gdf_users.activeRequestId`), motif obligatoire (3 caractères minimum) pour pause et refus, historique écrit dans la même transaction. L'activation (`provisionMembership`) se fait en deux transactions (passage en `provisioning`, puis création de l'adhésion et du récapitulatif) et est idempotente ; en cas d'échec, l'état `provisioning_failed` est repris par le worker.

Les contributions ont leur propre cycle (`src/domain/contribution.ts`) : `draft` → `submitted` → `under_review` → `changes_requested` (retour à `submitted` par l'auteur) / `approved` / `rejected`.

## Suivi en temps réel

Le navigateur s'abonne au document `gdf_requests/{id}` (et aux événements visibles par le candidat) avec `onSnapshot` (`src/hooks/useLive.ts`). Le hook expose un état `loading`, `live`, `reconnecting` ou `error`. Les changements de statut sont annoncés via les régions `aria-live` de `Announcer.tsx`. L'abonnement est nettoyé au démontage. Aucun sondage (polling) : le serveur modifie le document, Firestore pousse la mise à jour.

## Traitement planifié

`runWorkerTick(deps)` (`src/server/worker.ts`) exécute, dans l'ordre : reprise des activations (`approved`, `provisioning` périmé, `provisioning_failed`), envoi des rappels, exécution des clôtures échues, effacement des données dont la conservation est écoulée. Chaque étape est idempotente et rejouable ; une erreur dans une étape est consignée dans `TickReport.errors` sans bloquer les autres.

- **Bail (lease)** : document `gdf_system/worker_lock` (60 s) acquis par transaction ; si un autre exécutant le détient, le passage est ignoré (`skipped`). Évite les exécutions concurrentes.
- **Un seul code, plusieurs déclencheurs** : Cloud Function planifiée (`functions/src/index.ts`, fonction `gardiensWorker`, toutes les 5 minutes, région `europe-west1`, codebase `gardiens` déclarée dans `firebase.json` ; empaquetée par `npm run build:functions`), endpoint `POST /api/worker/tick`, script `npm run worker:tick`, tests.
- **`POST /api/worker/tick`** : exige l'en-tête `x-worker-secret` égal à `WORKER_SECRET` (comparaison en temps constant) ; refuse tout si le secret n'est pas défini.
- **Rappels** : à 7 jours (`d7`) et 24 heures (`d1`) avant la clôture ; un seul rappel (le plus proche) par passage ; chaque rappel est enregistré dans `remindersSent`, et l'identifiant déterministe de notification empêche les doublons.
- **Clôture** : dans une transaction, adhésion `closed`, `permissions: []`, départ `executed`, `retentionUntil = clôture + durée choisie`, notifications. En mode `exclusive`, le compte Firebase est ensuite désactivé et ses jetons révoqués.
- **Effacement** : voir `docs/SECURITY-PRIVACY.md`.

### Horloge de démonstration

`getDeps()` fournit `now()`. L'horloge est décalée (`gdf_system/clock.offsetMs`) **seulement si** `GDF_DEMO_MODE=true` **et** `FIRESTORE_EMULATOR_HOST` est défini (`demoClockEnabled()`). `POST /api/demo/advance` (réservé aux conservateurs authentifiés) augmente le décalage puis exécute le **vrai** worker avec cette horloge. En démonstration, le délai minimal de clôture passe de 1 jour à 1 minute (`DEMO_CLOSURE_WINDOW`). Contraintes : refusé hors émulateur ; le bail du worker utilise l'horloge réelle ; le décalage est global à l'instance d'émulateur (réinitialisable avec `reset: true`).

## Notifications

- **Persistantes**, dans `gdf_notifications`, canal `in_app`. **Aucun canal e-mail n'est configuré** : le champ `deliveries` consigne uniquement `in_app`.
- **Même transaction** que le changement d'état (`stageNotifications` lit avant d'écrire, `write()` crée après les mises à jour) : jamais d'état sans notification, jamais de notification sans état.
- **Identifiant déterministe** `{recipientUid}__{dedupKey}` ; si le document existe, il n'est pas recréé : un rejeu (nouvelle tentative, double clic, worker) ne duplique rien.
- **Un document par destinataire** (isolation) ; les conservateurs reçoivent leur propre copie, avec `subjectUid` pour le rattachement. Les destinataires ne lisent que leurs notifications (règles) et ne peuvent modifier que `read` et `readAt`.
- Types : `src/domain/notifications.ts` (demande reçue, examen, pause, informations demandées et reçues, reprise, approbation, refus, activation et récapitulatif, départ programmé, rappel, annulé, clôturé, conservation terminée, contribution soumise et décidée).

## Routes de l'application

La liste des pages et des routes API est tenue à jour dans `docs/CHALLENGE-REQUIREMENTS.md` (section « Routes de l'application »). Les pages sont dans `src/app/**/page.tsx`, avec trois zones : public (accueil, devenir Gardien, connexion, demande et suivi, aide, passeport temporel), espace Gardien (`/espace/*`, protégé par `Guard need="member"`) et espace conservateur (`/conservateur/*`, `Guard need="staff"`). La protection côté client est un confort de navigation : l'autorisation réelle est appliquée par le serveur et les règles Firestore.
