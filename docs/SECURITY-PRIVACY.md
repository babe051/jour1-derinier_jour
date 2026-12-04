# Sécurité et vie privée

Ce document décrit ce que le code fait réellement. **Il ne constitue pas une déclaration de conformité au RGPD** : il décrit des principes de protection des données appliqués et leurs limites. Une mise en production réelle nécessiterait une analyse juridique (base légale, information des personnes, registre, durées).

Base de données : **Firebase Realtime Database** uniquement (nœuds `gdf/*`), avec Firebase Authentication.

## Autorisation

- Firebase Authentication prouve l'identité. Les droits viennent de nœuds contrôlés par le serveur : `gdf/staff/{uid}` (administrateur / validateur, identifiant interne `curator`) et `gdf/memberships/{uid}` (Gardien, avec `status` et `permissions`). Le navigateur ne peut écrire aucun de ces nœuds (`database.rules.json` : `.write: false` à la racine).
- **Chaque requête d'API** vérifie le jeton (`verifyIdToken`), résout le rôle depuis la base, puis contrôle la permission (`requireCurator`, `requirePermission`, `requirePermanent`). Le contrôle de route côté client (`Guard`) n'est qu'un confort.
- **Une session anonyme n'a jamais de droit** (serveur : `isAnonymous` ; règles : `sign_in_provider !== 'anonymous'`), même si un nœud existait pour son `uid`.
- **Séparation des acteurs** : le candidat ne peut ni décider de sa demande ni répondre à la place d'un autre ; un administrateur ne peut pas se clôturer lui-même par la voie de gestion des membres ; chaque contribution n'est modifiable que par son auteur tant qu'elle est en brouillon ou en « modifications demandées ».
- **Le responsable ne décide jamais** : son accès est en lecture seule (voir ci-dessous) ; toutes les routes de décision exigent le rôle administrateur.
- Les transitions d'état sont validées par la machine à états (`src/domain/accreditation.ts`) et appliquées en transaction RTDB (deux approbations simultanées ne créent qu'une adhésion : cas écrit dans `tests/emulator/lifecycle.test.ts`, non exécuté contre le code actuel).

## Responsable (manager)

Le demandeur indique l'adresse e-mail de son responsable. Le serveur retrouve le compte correspondant et tient l'index `gdf/managerIndex/{managerUid}/{requestId}` (écrit par le serveur seulement). Sur la base de cet index, les règles autorisent le responsable à **lire** la demande, l'adhésion et le départ des personnes qui l'ont désigné, et rien d'autre ; aucune écriture. Il reçoit le récapitulatif d'activation (sans mot de passe ni jeton), l'avis de départ programmé, les rappels à 7 jours et 24 heures et l'avis de clôture. Il ne peut pas être son propre responsable. Un responsable n'a accès à aucun historique interne des administrateurs. Limite : l'adresse du responsable est saisie par le demandeur et n'est pas vérifiée ; le lien se fait par adresse e-mail du compte Firebase.

## Liaison de compte anonyme

Un visiteur peut disposer d'une session anonyme Firebase. Pour déposer une demande, il la **lie** à une adresse e-mail et un mot de passe (`linkWithCredential`) : l'`uid` est conservé, aucune donnée n'est copiée. Le serveur refuse toute demande émise par une session anonyme. Si l'adresse est déjà utilisée, l'utilisateur se connecte à ce compte et la session anonyme (qui ne contient aucune donnée du portail) est abandonnée.

## Approbation d'adhésion

Une demande ne devient une adhésion qu'après décision d'un administrateur. L'activation est faite par le serveur (idempotente), jamais par le client. Les permissions accordées sont fixes et minimales (créer, modifier et soumettre ses propositions, les suivre, programmer son départ, présenter le passeport) ; modérer ou publier n'en fait pas partie. Le **récapitulatif d'activation** (`gdf/summaries`) contient l'identifiant, le rôle, les permissions, la collection et les étapes suivantes : jamais de mot de passe ni de jeton.

## Inventaire des données personnelles

| Donnée | Où | Qui y accède | Sort à la fin |
|---|---|---|---|
| Adresse e-mail, nom affiché, `uid`, fournisseur | Firebase Authentication | Utilisateur ; serveur (Admin) | Conservée en identité `shared` ; désactivée à la clôture puis supprimée à l'effacement en `exclusive` |
| `activeRequestId`, `lastRequestId` | `gdf/users/{uid}` | Propriétaire (lecture) | Supprimé |
| Nom affiché, collection, domaine, motivation, adresse du responsable, décision et motif, question et réponse | `gdf/requests` | Candidat, administrateurs, responsable (lecture) | Supprimé (avec `requestEvents` et `requestStaffEvents`) |
| Identifiant d'accréditation, nom affiché, permissions, étapes d'accueil | `gdf/memberships` | Propriétaire, administrateurs, responsable (lecture) | Supprimé |
| Contributions (titre, texte, sources, année) et auteur | `gdf/contributions` | Auteur actif, administrateurs | Brouillons et propositions non approuvées supprimés ; approuvées anonymisées |
| Notifications (titre, corps, lien) | `gdf/notifications/{uid}` | Destinataire uniquement | Celles du Gardien et celles des administrateurs qui le concernent : supprimées. **Celles du responsable à son sujet : non supprimées** (voir limites) |
| E-mails intégrés (adresse du destinataire, sujet, corps) | `gdf/mailbox/{uid}` | Destinataire uniquement | Supprimés par le worker à la fin de la conservation (correctif récent : écrit, non encore prouvé en conditions réelles) |
| Récapitulatif d'activation | `gdf/summaries` | Propriétaire, administrateurs | Supprimé |
| Départ : dates, durée de conservation, historique | `gdf/departures` | Propriétaire, administrateurs, responsable (lecture) | Supprimé après effacement |
| Journal d'effacement | `gdf/retentionLog` | Administrateurs | Conservé, **non identifiant** (date, option, propriété du compte, compteurs ; ni uid ni nom) |
| Journal du temps simulé | `gdf/system/clockAudit` | Serveur seulement | Conservé (uid de l'administrateur, date réelle, action) |

Aucune donnée n'est envoyée à un tiers par le code du portail, hormis Firebase (Google) comme sous-traitant technique, et un éventuel fournisseur SMTP **si** `SMTP_URL` est défini (aucun n'est configuré). Les journaux d'erreur serveur n'enregistrent que le message d'erreur interne ou le nom de l'erreur (jamais l'URL SMTP).

## Notifications et e-mails

- Un nœud par destinataire ; la règle RTDB n'autorise la lecture que par le destinataire et la modification que de `read` et `readAt` (notifications) ou `readAt` (e-mails).
- Les notifications destinées aux administrateurs mentionnent le nom affiché du candidat (par exemple « X souhaite devenir Gardien ») : elles sont visibles de tous les administrateurs, qui ont déjà accès à la demande. Elles portent un `subjectUid` permettant de les supprimer à l'effacement.
- Le récapitulatif d'activation est livré au Gardien, à l'administrateur référent (ou à tous les administrateurs si aucun n'est référent) et au responsable ; `deliveredTo` en garde la trace.
- **E-mail intégré** : les e-mails de cycle de vie sont déposés avec l'adresse réelle du destinataire dans `gdf/mailbox` et affichés sur `/messagerie`. Ils ne contiennent ni mot de passe ni jeton : le texte final passe par un filtre (`redactSecrets`) qui masque les motifs ressemblant à un mot de passe, à un jeton ou à une clé d'API.
- **E-mail externe (SMTP)** : actif seulement si `SMTP_URL` est défini (jamais dans le dépôt). Exercé avec un compte Gmail et un mot de passe d'application ; le mot de passe reste dans `.env.local` sur la machine et n'est copié nulle part ailleurs. Sans `SMTP_URL`, la boîte intégrée reste la seule livraison.
- Les liens de notification sont des chemins relatifs du portail, sans jeton ni identifiant sensible.

## Conservation

Options proposées au départ (`src/domain/retention.ts`) : **effacement immédiat**, **30 jours**, **90 jours**. Ce sont des **valeurs par défaut du produit, pas des durées légales** : aucune obligation légale n'est invoquée pour les justifier. La conservation permet notamment de revenir sur sa décision ou de récupérer ses propositions. La date d'effacement est calculée à partir de la **clôture effective** (`retentionUntil = clôture + durée`).

La personne peut demander l'**effacement immédiat** (`POST /api/departure/erase`) : avant la clôture, l'option devient « immédiate » ; après la clôture, l'échéance est avancée à maintenant ; les données sont supprimées au passage suivant du worker (pas instantanément).

## Clôture

À la date programmée (entre 1 jour et 1 an après la demande de planification), le worker : revendique le départ de façon atomique (`executed`), passe l'adhésion à `closed`, supprime `permissions`, calcule `retentionUntil`, notifie la personne, les administrateurs et le responsable. La révocation est effective immédiatement : le serveur relit l'adhésion à chaque requête, et les règles conditionnent la lecture des contributions au statut `active`. En `GDF_ACCOUNT_OWNERSHIP=exclusive`, le compte Firebase Auth est en plus **désactivé** et ses jetons de rafraîchissement révoqués ; un jeton d'identité déjà émis reste techniquement valide environ une heure mais ne confère plus aucun droit. Le départ est **annulable** jusqu'à l'exécution, par la personne ou par un administrateur (qui peut aussi le programmer, avec motif obligatoire, mais pas pour lui-même).

## Effacement et anonymisation

À l'échéance de conservation (`cleanupExpired`) : suppression des demandes (avec historiques, récapitulatifs et entrée d'index du responsable), notifications du Gardien et des administrateurs qui le concernent, brouillons et contributions non approuvées, nœuds `users` et `memberships`. Les **contributions approuvées sont conservées et anonymisées** : l'alias de la copie `gdf/approved` devient « Ancien·ne Gardien·ne ». Le départ est supprimé en dernier et un journal non identifiant est écrit. En `exclusive`, le compte Firebase Auth est supprimé.

Vérifié manuellement sur des comptes jetables du projet réel : programmation, rappels, clôture, effacement après conservation, annulation. Les tests automatisés sous émulateur qui couvrent ces cas sont exécutés et passent (`tests/emulator/contributions-departure.test.ts`, `tests/emulator/continuity.test.ts`).

## Continuité du travail : garanties

- **Aucun droit n'est transféré.** Un transfert change une référence métier (titulaire d'une proposition, rattachement d'équipe, référent d'une demande). Mots de passe, jetons et permissions ne sont ni copiés ni déplacés ; les droits du successeur restent ceux qu'il avait.
- **Autorisation côté serveur.** Le propriétaire est lu en base ; l'appelant doit être ce propriétaire (adhésion active) ou un administrateur. Le transfert exige une confirmation explicite et refuse le transfert vers soi-même, vers un compte inconnu ou vers une personne dont le départ est programmé.
- **La clôture n'est jamais retardée.** La file de reprise est remplie après la révocation des droits ; une erreur à cette étape n'apparaît que dans le rapport du worker.
- **L'aperçu du départ n'écrit rien** (ni notification, ni synchronisation) ; vérifié par comparaison de la base avant et après.
- **Journal d'audit pseudonyme.** Numéro d'accréditation seulement, jamais nom ni e-mail ; ajout seul.
- **Effacement.** Les transferts sont supprimés ; les éléments de la file de reprise perdent leur titulaire et leur libellé et sont marqués « expiré » ; un journal pseudonyme est conservé.

## Export des données

`GET /api/me/export` (utilisateur permanent authentifié, jeton en en-tête, limité à 5 appels par minute et par instance) renvoie les données de la personne seulement : profil, demandes avec historique visible, adhésion, contributions, notifications, e-mails intégrés, départ. Ni jeton, ni mot de passe, ni historique interne des administrateurs, ni données d'autrui. Bouton « Exporter mes données » sur `/espace/depart`.

## Propriété du compte : `GDF_ACCOUNT_OWNERSHIP`

- **`shared`** (défaut du code) : l'identité Firebase est aussi celle du musée. À la clôture et à l'effacement, le compte Firebase Authentication **n'est jamais désactivé ni supprimé** : seules les données `gdf/*` sont traitées. La personne conserve son compte pour le musée, mais n'a plus de droits de Gardien.
- **`exclusive`** : l'identité est propre au portail. À la clôture, le compte est **désactivé** et ses jetons de rafraîchissement révoqués (la personne ne peut plus se connecter) ; à l'effacement, il est **supprimé**.

## Règles de sécurité Realtime Database (résumé)

Fichier : `database.rules.json`. Déploiement : `npx firebase deploy --only database --project jour1-derinier-jour`. Principe : refus par défaut (`.read` et `.write` à `false` à la racine), lecture ciblée, **aucune écriture client** sauf `read` / `readAt` d'une notification et `readAt` d'un e-mail du destinataire. Chaque règle de lecture exige une identité **permanente** (fournisseur différent de `anonymous`).

- `gdf/staff/{uid}`, `gdf/users/{uid}` : lecture de son propre nœud.
- `gdf/requests` : liste réservée aux administrateurs ; un nœud est lisible par le candidat, un administrateur ou le responsable désigné (`managerIndex`). `requestEvents` : candidat ou administrateur ; `requestStaffEvents` : administrateurs.
- `gdf/memberships`, `gdf/departures` : liste pour les administrateurs ; un nœud pour son propriétaire, un administrateur ou le responsable de la demande d'origine.
- `gdf/contributions` : liste pour les administrateurs ; les propositions d'un auteur sont lisibles par lui seulement si son adhésion est `active`. `contributionIndex` et `approved` : administrateurs.
- `gdf/managerIndex/{managerUid}` : lisible par ce responsable.
- `gdf/notifications/{uid}`, `gdf/mailbox/{uid}` : lecture par le destinataire ; écriture limitée aux champs de lecture.
- `gdf/summaries` : liste pour les administrateurs ; un récapitulatif pour son propriétaire (`uid` du document). `gdf/retentionLog` : administrateurs.
- `gdf/system/*` : fermé à tout client (lecture et écriture).

- `gdf/audit` (journal d'audit, ajout seul par le serveur) et `gdf/recoveryQueue` (file de reprise) : lecture par les administrateurs. `gdf/transfers` : aucune lecture client.

Les tests de règles (`tests/emulator/rules.test.ts`) sont exécutés et passent avec les règles du dépôt chargées dans l'émulateur. **Les règles ajoutées pour la continuité (`audit`, `recoveryQueue`, `transfers`, index `assigneeUid`) ne sont pas déployées sur le projet de production** tant que `firebase deploy --only database` n'a pas été lancé.

## Gestion des identifiants

- La configuration web Firebase (`NEXT_PUBLIC_FIREBASE_*`) est publique par conception ; elle n'ouvre aucun accès par elle-même.
- Le **compte de service** Firebase est un secret serveur (`GOOGLE_APPLICATION_CREDENTIALS`, chemin hors dépôt, ou `FIREBASE_SERVICE_ACCOUNT_JSON`) : jamais dans un `NEXT_PUBLIC_*`, jamais committé. Le `.gitignore` exclut `.env`, `.env.local`, `firebase_env.txt`, `*-service-account*.json`, `serviceAccount*.json` et `gardiens-sa.json`.
- `WORKER_SECRET` protège `POST /api/worker/tick` (comparaison en temps constant ; endpoint fermé si vide). `SMTP_URL` peut contenir des identifiants : secret serveur.
- Aucun identifiant privilégié n'est publié : le premier administrateur est désigné avec `npm run bootstrap:curator -- <email> --confirm-production` (identifiants explicites et confirmation exigés hors émulateurs).
- **Temps simulé** : `POST /api/admin/time` exige un administrateur authentifié (rôle lu dans `gdf/staff`, jamais dans un indicateur envoyé par le client) ; chaque avance ou remise à zéro est consignée. Le décalage n'altère pas l'heure du système mais **change l'heure vue par toute l'application tant qu'il n'est pas remis à zéro** : un administrateur malveillant pourrait déclencher des clôtures et des effacements réels en avançant le temps. C'est un outil de démonstration, à réserver à un petit groupe d'administrateurs de confiance.
- En-têtes de sécurité (`next.config.ts`) : `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: SAMEORIGIN`. Les jetons ne circulent que dans l'en-tête `Authorization`.

## Limites connues

- **Effacement des e-mails** : `cleanupExpired` supprime désormais la boîte intégrée `gdf/mailbox/{uid}` de la personne ainsi que les notifications et e-mails de son responsable qui la mentionnent (identifiant d'accréditation ou nom). Ce correctif est couvert par la compilation et les tests unitaires existants, mais il n'a pas été rejoué sur des données réelles.
- **Limiteur de débit en mémoire, par instance** (`src/server/http.ts`) : première protection contre l'abus ; il n'est pas partagé entre instances et est réinitialisé au redémarrage. L'unicité (demande ouverte unique, adhésion unique, notifications dédupliquées) est garantie en base, pas par le limiteur.
- **E-mail externe** : un envoi SMTP a échoué silencieusement une fois (copie conservée dans la boîte intégrée, cause non analysée) ; la réception effective dans une messagerie n'a pas été vérifiée par nous.
- Pas de politique de contenu (CSP) ni de Firebase App Check configurés.
- L'adresse e-mail du demandeur et celle du responsable ne sont pas vérifiées.
- La conservation de 30 ou 90 jours et le délai de clôture sont des choix de produit ; l'exécution dépend du passage régulier du worker (Cloud Function `gardiensWorker`, dont le déploiement n'est pas confirmé, ou appel de `/api/worker/tick`).
- L'effacement ne couvre ni les sauvegardes ou journaux de la plateforme Firebase, ni les copies faites hors du portail (export vers le musée). Le texte d'une contribution approuvée n'est pas relu : s'il contient des données personnelles, elles restent.
- Ce document et ce code ne valent pas déclaration de conformité au RGPD.
