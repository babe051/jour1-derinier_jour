# Sécurité et vie privée

Ce document décrit ce que le code fait réellement. **Il ne constitue pas une déclaration de conformité au RGPD** : il décrit des principes de protection des données appliqués et leurs limites. Une mise en production réelle nécessiterait une analyse juridique (base légale, information des personnes, registre, durées).

## Autorisation

- Firebase Authentication prouve l'identité. Les droits viennent de documents contrôlés par le serveur : `gdf_staff/{uid}` (conservateur) et `gdf_memberships/{uid}` (Gardien, avec `status` et `permissions`). Le navigateur ne peut écrire aucun de ces documents (règles Firestore : `allow write: if false`).
- **Chaque requête d'API** vérifie le jeton (`verifyIdToken`), résout le rôle depuis la base, puis contrôle la permission (`requireCurator`, `requirePermission`, `requirePermanent`). Le contrôle de route côté client (`Guard`) n'est qu'un confort.
- **Une session anonyme n'a jamais de droit** (serveur : `isAnonymous` ; règles : `permanent()`), même si un document existait pour son `uid`.
- **Séparation des acteurs** : le candidat ne peut ni décider de sa demande ni répondre à la place d'un autre ; un conservateur ne peut pas se clôturer lui-même par la voie de gestion des membres ; chaque contribution n'est modifiable que par son auteur tant qu'elle est en brouillon ou en « modifications demandées ».
- Les transitions d'état sont validées par la machine à états (`src/domain/accreditation.ts`) et appliquées en transaction (concurrence : deux approbations simultanées ne créent qu'une adhésion).

## Liaison de compte anonyme

Un visiteur peut disposer d'une session anonyme Firebase. Pour déposer une demande, il la **lie** à une adresse e-mail et un mot de passe (`linkWithCredential`) : l'`uid` est conservé, aucune donnée n'est copiée. Le serveur refuse toute demande émise par une session anonyme. Si l'adresse est déjà utilisée, l'utilisateur se connecte à ce compte et la session anonyme (qui ne contient aucune donnée du portail) est abandonnée.

## Approbation d'adhésion

Une demande ne devient une adhésion qu'après décision d'un conservateur. L'activation est faite par le serveur (idempotente), jamais par le client. Les permissions accordées sont fixes et minimales (créer, modifier et soumettre ses propositions, les suivre, programmer son départ, présenter le passeport) ; modérer ou publier n'en fait pas partie.

## Inventaire des données personnelles

| Donnée | Où | Qui y accède | Sort à la fin |
|---|---|---|---|
| Adresse e-mail, nom affiché, `uid`, fournisseur | Firebase Authentication | Utilisateur ; serveur (Admin) | Conservée en identité `shared` ; supprimée en `exclusive` (voir ci-dessous) |
| `uid`, `activeRequestId` | `gdf_users` | Propriétaire (lecture) | Supprimé |
| Nom affiché, collection, domaine, texte de motivation, décision et motif, question et réponse | `gdf_requests` | Candidat, conservateurs | Supprimé (avec l'historique `events`) |
| Identifiant d'accréditation, nom affiché, permissions, étapes d'accueil | `gdf_memberships` | Propriétaire, conservateurs | Supprimé |
| Contributions (titre, texte, sources, année) et auteur | `gdf_contributions` | Auteur actif, conservateurs | Brouillons et propositions non approuvées supprimés ; approuvées anonymisées |
| Notifications (titre, corps, lien) | `gdf_notifications` | Destinataire uniquement | Supprimées (celles dont la personne est destinataire ou sujet) |
| Récapitulatif d'activation | `gdf_summaries` | Propriétaire, conservateurs | Supprimé |
| Départ : dates, durée de conservation, historique | `gdf_departures` | Propriétaire, conservateurs | Supprimé après effacement |
| Journal d'effacement | `gdf_retention_log` | Conservateurs | Conservé, **non identifiant** (date, option, compteurs ; ni uid ni nom) |

Aucune donnée n'est envoyée à un tiers par le code du portail, hormis Firebase (Google) comme sous-traitant technique. Les journaux d'erreur serveur n'enregistrent que le message d'erreur interne.

## Confidentialité des notifications

- Un document par destinataire ; la règle Firestore n'autorise la lecture que par le destinataire (`recipientUid`) et la modification que de `read` et `readAt`.
- Les notifications destinées aux conservateurs mentionnent le nom affiché du candidat (par exemple « X souhaite devenir Gardien ») : elles sont visibles de tous les conservateurs, qui ont déjà accès à la demande. Elles portent un `subjectUid` permettant de les supprimer à l'effacement.
- Le récapitulatif d'activation est livré au Gardien et au conservateur référent (ou à tous les conservateurs si aucun n'est référent) ; `deliveredTo` en garde la trace.
- **Canal e-mail : non configuré.** Les notifications sont persistantes dans l'application (canal `in_app`) ; aucun e-mail n'est envoyé. Un utilisateur qui ne se reconnecte pas ne reçoit donc pas ses rappels. Un canal e-mail devrait être ajouté (extension de `deliveries`) avant un usage réel.
- Les liens de notification sont des chemins relatifs du portail, sans jeton ni identifiant sensible.

## Conservation

Options proposées au départ (`src/domain/retention.ts`) : **effacement immédiat**, **30 jours**, **90 jours**. Ce sont des **valeurs par défaut du produit, pas des durées légales** : aucune obligation légale n'est invoquée pour les justifier. La conservation permet notamment de revenir sur sa décision ou de récupérer ses propositions. La date d'effacement est calculée à partir de la **clôture effective** (`retentionUntil = clôture + durée`).

La personne peut demander l'**effacement immédiat** (`POST /api/departure/erase`) : avant la clôture, l'option devient « immédiate » ; après la clôture, l'échéance est avancée à maintenant ; les données sont supprimées au passage suivant du worker (pas instantanément, au plus tard au prochain passage planifié).

## Clôture

À la date programmée, le worker, dans une transaction : passe l'adhésion à `closed`, vide `permissions`, marque le départ `executed`, calcule `retentionUntil`, notifie la personne et les conservateurs. La révocation est effective immédiatement : le serveur relit l'adhésion à chaque requête, et les règles Firestore conditionnent la lecture des contributions au statut `active` (testé : `tests/emulator/contributions-departure.test.ts`, `tests/emulator/rules.test.ts`). Un jeton d'identité déjà émis reste techniquement valide environ une heure, mais ne confère plus aucun droit. Le départ est **annulable** jusqu'à l'exécution, par la personne ou par un conservateur (qui peut aussi le programmer, avec motif obligatoire).

## Effacement et anonymisation

À l'échéance de conservation (`cleanupExpired`) : suppression des demandes (avec historique), notifications (destinataire et sujet), récapitulatifs, brouillons et contributions non approuvées, document utilisateur et adhésion. Les **contributions approuvées sont conservées et anonymisées** : `authorUid` devient `null` et l'alias « Ancien·ne Gardien·ne » remplace l'identifiant d'accréditation. Le départ est supprimé en dernier et un journal non identifiant est écrit (testé : cas « programme, rappelle (sans doublon), clôture, révoque, puis efface après conservation »).

Limites de l'anonymisation : le texte d'une contribution approuvée n'est pas relu ; s'il contient des données personnelles, elles restent. Si un export (`GET /api/export/contributions`) a déjà été récupéré par le musée avant l'anonymisation, la copie du musée contient l'alias d'accréditation et n'est pas mise à jour par le portail.

## Propriété du compte : `GDF_ACCOUNT_OWNERSHIP`

- **`shared`** (défaut) : l'identité Firebase est aussi celle du musée. À la clôture et à l'effacement, le compte Firebase Authentication **n'est jamais désactivé ni supprimé** : seules les données `gdf_*` sont traitées. La personne conserve son compte pour le musée.
- **`exclusive`** : l'identité est propre au portail. À la clôture, le compte est **désactivé** et ses jetons de rafraîchissement révoqués ; à l'effacement, il est **supprimé**.

Les deux comportements sont testés (`tests/emulator/contributions-departure.test.ts`, cas « identité exclusive… ; identité partagée… »).

## Règles de sécurité Firestore (résumé)

Fichier : `firestore.rules` (bloc isolé, uniquement des collections `gdf_*`). Principe : lecture ciblée, écriture serveur.

- `gdf_staff`, `gdf_users` : lecture de son propre document ; aucune liste ; aucune écriture.
- `gdf_requests` : lecture par le candidat ou un conservateur ; `events` lisibles par un conservateur ou, si `visibility == 'applicant'`, par le candidat ; aucune écriture.
- `gdf_memberships`, `gdf_departures` : lecture par le propriétaire ou un conservateur ; liste réservée aux conservateurs ; aucune écriture.
- `gdf_contributions` : lecture par un conservateur ou par l'auteur dont l'adhésion est `active` ; aucune écriture.
- `gdf_notifications` : lecture par le destinataire ; seule la mise à jour de `read` et `readAt` est permise.
- `gdf_summaries` : lecture par le propriétaire ou un conservateur ; `gdf_retention_log` : conservateurs en lecture ; `gdf_system` : fermé à tout client.
- Tout ce qui n'est pas listé est refusé par défaut (Firestore) ; chaque règle exige une identité **permanente**.

Testé par `tests/emulator/rules.test.ts` (10 cas) sous émulateur.

## Gestion des identifiants

- La configuration web Firebase (`NEXT_PUBLIC_FIREBASE_*`) est publique par conception ; elle n'ouvre aucun accès par elle-même.
- Le **compte de service** Firebase est un secret serveur (`GOOGLE_APPLICATION_CREDENTIALS` ou `FIREBASE_SERVICE_ACCOUNT_JSON`) : jamais dans un `NEXT_PUBLIC_*`, jamais committé. Les fichiers `.env`, `.env.local` et `firebase_env.txt` sont ignorés par Git.
- `WORKER_SECRET` protège `POST /api/worker/tick` (comparaison en temps constant ; endpoint fermé si vide).
- Aucun identifiant privilégié permanent n'est publié : le conservateur de démonstration est créé uniquement dans les émulateurs avec un mot de passe aléatoire affiché une seule fois (`scripts/seed-demo.ts`). En production, le premier conservateur est désigné par `npm run bootstrap:curator` (confirmation explicite `--confirm-production`, identifiants explicites).
- **Démonstration accélérée** : l'horloge décalée n'existe que si `GDF_DEMO_MODE=true` **et** l'émulateur Firestore est détecté ; l'endpoint exige en plus un conservateur authentifié. Aucun endpoint non authentifié ne simule le temps ni ne force une clôture.
- En-têtes de sécurité (`next.config.ts`) : `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: SAMEORIGIN`. Les jetons ne circulent que dans l'en-tête `Authorization`.

## Limites connues

- **Limiteur de débit en mémoire, par instance** (`src/server/http.ts`) : première protection contre l'abus ; il n'est pas partagé entre instances et est réinitialisé au redémarrage. L'unicité (demande ouverte unique, adhésion unique, notifications dédupliquées) est garantie en base, pas par le limiteur.
- **Pas de canal e-mail** (voir ci-dessus).
- Pas de politique de contenu (CSP) ni de Firebase App Check configurés.
- L'adresse e-mail n'est pas vérifiée avant le dépôt d'une demande.
- La conservation de 30 ou 90 jours et le délai de clôture sont des choix de produit ; l'exécution dépend du passage régulier du worker (Cloud Function planifiée ou appel de `/api/worker/tick`).
- L'effacement ne couvre ni les sauvegardes Firestore ou journaux de la plateforme, ni les copies faites hors du portail (export vers le musée).
- Ce document et ce code ne valent pas déclaration de conformité au RGPD.
