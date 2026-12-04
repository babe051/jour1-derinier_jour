# Correspondance avec les exigences officielles (défi « Jour 1 → Dernier jour »)

Ce document relie chacune des 6 exigences officielles à ce qui est réalisé, à l'endroit du code, et à son **statut honnête**.

Base de données : Firebase Realtime Database (nœud `gdf/`) ; authentification : Firebase Authentication ; projet réel `jour1-derinier-jour`.

## Légende des statuts

- **Prouvé** : exécuté et vérifié manuellement sur le projet réel (Realtime Database et Authentication de production).
- **Fait** : implémenté dans le code ; non vérifié de bout en bout sur le projet réel (ou seulement par tests unitaires).
- **Partiel** : implémenté avec une limite précisée.
- **Non fait** : absent ou jamais exercé.

Tests automatisés : seuls les **tests unitaires** (`npm test`, 4 fichiers, 37 cas) ont été exécutés et passent ; typage sans erreur ; lint sans erreur (1 avertissement). Les suites `tests/emulator/*` (intégration et règles), `tests/e2e/lifecycle.spec.ts` (Playwright) **n'ont pas été exécutées contre le code actuel** : elles ne sont citées ici que comme couverture prévue, jamais comme preuve.

Vérifié manuellement sur le projet réel : demande du demandeur, puis côté administrateur prise en charge, pause, demande d'informations, reprise, approbation ; membre actif ; récapitulatif d'activation, passeport, parcours d'accueil, notifications ; contribution (création, soumission, approbation) ; programmation du départ ; parcours du rôle responsable ; boîte intégrée et export ; worker (rappels, clôture, effacement après conservation, annulation) sur des comptes jetables. **Non vérifié** : SMTP, NVDA, VoiceOver, suites émulateurs, Playwright, Lighthouse (sauf mention contraire dans `docs/ACCESSIBILITY-TESTS.md`).

## Les trois rôles

| Rôle | Identifiant interne / stockage | Capacités | Statut |
|---|---|---|---|
| Demandeur, puis Gardien | `gdf/memberships/{uid}` | Demande, suivi, réponse aux informations, récapitulatif, parcours, contributions, départ, export | Prouvé |
| Administrateur / validateur | `curator`, `gdf/staff/{uid}`, `/conservateur` ; premier compte : `npm run bootstrap:curator -- <email> --confirm-production` | Seul rôle qui décide ; modère ; gère les départs ; pilote le temps simulé | Prouvé (décisions : prise en charge, pause, informations, reprise, approbation) |
| Responsable (manager) | `managerEmail` / `managerUid` sur la demande, `gdf/managerIndex`, `/responsable` | Lecture seule ; reçoit activation, départ, rappels 7 j et 24 h, clôture ; ne décide jamais | Prouvé |

## Les six exigences

### 1. Une arrivée en plusieurs étapes (demande validée par un autre rôle ; accepté, refusé, en attente, en pause)

| Élément | Statut | Détail |
|---|---|---|
| Demande déposée par le demandeur, une seule demande ouverte par identité, e-mail du responsable requis | Prouvé (dépôt) ; anti-doublon : Fait | `submitRequest` (`src/server/requests.ts`), `/demande` |
| Validation par un autre rôle ; le demandeur ne peut jamais décider | Fait | Toutes les routes de décision exigent `requireCurator` ; règles : aucune écriture client. Cas de test écrit (`lifecycle.test.ts`), non exécuté ; test unitaire « interdit au candidat de décider… » exécuté |
| Prise en charge, pause avec motif, demande d'informations et réponse du demandeur, reprise, approbation | Prouvé | `decideRequest`, `respondToClarification` ; page `/conservateur/demandes/[id]` |
| En attente de décision (`pending_decision`) | Fait | Action « Laisser en attente de décision » ; non listée dans les vérifications live |
| Refus avec motif obligatoire | Fait | Motif d'au moins 3 caractères exigé par la machine à états (test unitaire « exige un motif pour pause et refus ») ; refus non listé dans les vérifications live |
| Machine à états, transitions interdites refusées | Fait (tests unitaires exécutés) | `src/domain/accreditation.ts` : « autorise le chemin nominal », « interdit les sauts d'état » |

### 2. Un suivi en temps réel (Envoyée, En cours, En pause, Validée)

| Élément | Statut | Détail |
|---|---|---|
| Statut mis à jour sans rechargement | Prouvé (demande suivie pendant les actions de l'administrateur) | Abonnements `onValue` (`src/hooks/useLive.ts`), page `/demande/suivi` |
| 4 statuts officiels projetés (plus Refusée) | Fait | `publicStage` ; test unitaire « projette les 4 statuts officiels » exécuté |
| Motif de la pause, responsable actuel, prochaine action, historique visibles par le demandeur | Prouvé (pause avec motif) ; reste : Fait | `currentResponsible`, `nextExpectedAction` ; l'historique interne des administrateurs n'est jamais lisible par le demandeur (règles) |
| Changements annoncés aux lecteurs d'écran | Fait ; **non testé avec NVDA ni VoiceOver** | Régions `aria-live` (`Announcer.tsx`) |
| Frise qui ne repose pas sur la couleur seule | Fait (test unitaire exécuté : états de données, pas le rendu) | `buildTimeline` |

### 3. Un récapitulatif à l'activation (identifiant, accès et permissions, prochaines étapes) puis un guidage

| Élément | Statut | Détail |
|---|---|---|
| Activation serveur idempotente après approbation | Prouvé | `provisionMembership` ; identifiant `GDF-2046-XXXXXX`, 6 permissions |
| Récapitulatif à l'activation, **sans mot de passe ni jeton** | Prouvé (récapitulatif et notifications) ; absence de secret : Fait (test unitaire « n'écrit jamais de secret ») | `/espace/activation`, `gdf/summaries`, e-mails dans `/messagerie` |
| Récapitulatif au demandeur, à l'administrateur et au responsable | Prouvé (demandeur et responsable) | `deliveredTo`, `managerActivationCopy` |
| Parcours d'accueil en 7 étapes, passeport de Gardien | Prouvé | `/espace/parcours`, `/espace/passeport` ; `src/domain/onboarding.ts` |
| E-mail externe du récapitulatif | **Prouvé** (SMTP Gmail) | Envoi réel via `SMTP_URL` : les enregistrements de la boîte intégrée passent à `deliveredVia: smtp` (demande envoyée, examen, rejet, annulation, récapitulatif d'activation, rappels). La réception dans la boîte Gmail n'a pas été vérifiée par nous ; un e-mail est resté une fois en `inbox` (cause non analysée) |

### 4. Un départ maîtrisé (clôture planifiée, conservation, rappels, vie privée)

| Élément | Statut | Détail |
|---|---|---|
| Clôture planifiée (≥ 1 jour, ≤ 1 an), par le Gardien ou par un administrateur avec motif | Prouvé (par le Gardien) ; par un administrateur : Fait | `src/server/departure.ts` |
| Conservation immédiate, 30 jours ou 90 jours, avec explication | Prouvé | **Choix de produit, pas des durées légales** ; `src/domain/retention.ts`, `/espace/depart` |
| Rappels 7 jours et 24 heures (Gardien, administrateurs, responsable) | Prouvé (worker, comptes jetables) | `sendReminders` ; un seul rappel (le plus proche) par passage |
| Annulation jusqu'à la clôture | Prouvé | `cancelDeparture` |
| Clôture : droits révoqués ; en `exclusive`, compte Auth désactivé et jetons révoqués | Prouvé (clôture) ; désactivation Auth : dépend de `GDF_ACCOUNT_OWNERSHIP` | `executeClosures` |
| Effacement après conservation, contributions approuvées anonymisées (« Ancien·ne Gardien·ne »), journal non identifiant | Prouvé (effacement des demandes, notifications, adhésion, contributions) ; la suppression de la boîte e-mail et des messages du responsable vient d'être ajoutée et n'a pas été rejouée en conditions réelles |
| Export des données personnelles | Prouvé | `GET /api/me/export`, bouton « Exporter mes données » sur `/espace/depart` |
| Rappels et avis par e-mail externe | **Non fait** | Notifications dans l'application et boîte intégrée seulement |
| Exécution automatique à l'heure réelle | **Partiel** : la Cloud Function `gardiensWorker` existe mais n'est **pas déployée** (elle exigerait de copier `SMTP_URL` vers Secret Manager, non fait). Alternative livrée : `npm run worker:loop` (planificateur local, toutes les 5 minutes) | Déclencheurs manuels : panneau « Temps de démonstration », `POST /api/worker/tick` avec secret, `npm run worker:tick` |
| Temps **simulé** pour la démonstration | Prouvé comme outil ; **simulation, pas du temps réel** | `POST /api/admin/time`, panneau « Temps de démonstration (simulé) » sur `/conservateur/membres`, audit `gdf/system/clockAudit` ; décalage global, le passage manuel traite tous les départs programmés |

### 5. Un parcours accessible (clavier, lecteurs d'écran, contraste, formulaires, changements de statut)

| Élément | Statut | Détail |
|---|---|---|
| Lien d'évitement, focus visible, formulaires étiquetés, états écrits en toutes lettres, mouvement réduit, boîtes de dialogue | **Fait** (décisions de conception) | `src/components/ui/*`, `src/styles/*.css` ; détail dans `docs/ACCESSIBILITY.md` |
| Changements de statut annoncés (`aria-live`) | Fait, non vérifié avec un lecteur d'écran | `Announcer.tsx` |
| Audit automatisé axe, navigation clavier, zoom 200 %, Lighthouse, annonces de statut | **Prouvé en partie** : axe sans violation sur 35 combinaisons page/rôle, avec 8 dialogues ouverts puis 3 dialogues et 2 états d'erreur supplémentaires ; clavier scripté (ordre, piège, focus visible, dialogues) ; annonces `role=alert` des changements de statut ; Lighthouse accessibilité 100 sur 6 pages publiques et sur 10 pages connectées (demandeur, membre, responsable, conservateur) ; formulaire `/demande` rempli et envoyé au clavier seul ; zoom 200 % sans défilement horizontal après correction. **Non fait** : NVDA, VoiceOver, vrai Orca, Lighthouse sur les autres pages connectées, envoi final des dialogues de clôture | détail et limites dans `docs/ACCESSIBILITY-TESTS.md` |
| Conformité WCAG | **Non revendiquée** | |

Les résultats réels de tests d'accessibilité se trouvent dans `docs/ACCESSIBILITY-TESTS.md`.

### 6. Documentation (courte explication des choix)

| Élément | Statut | Détail |
|---|---|---|
| Note de conception courte (rôles, états, conservation, accessibilité, ce qui est simulé) | **Fait** | `docs/CHOIX-CONCEPTION.md` |
| Documentation technique | **Fait** | `README.md`, `docs/ARCHITECTURE.md`, `docs/INTEGRATION.md`, `docs/SECURITY-PRIVACY.md`, `docs/JURY-DEMO.md`, `docs/ACCESSIBILITY.md` |

## Ce qui est simulé

- **Le temps** : horloge virtuelle côté serveur (décalage `gdf/system/clockOffsetMs`), pilotée par un administrateur.
- **L'e-mail** : boîte de réception intégrée au portail (`/messagerie`) avec l'adresse réelle du destinataire, plus envoi SMTP réel quand `SMTP_URL` est défini (exercé avec Gmail ; sans `SMTP_URL`, aucun envoi externe).

## Compléments hors des six points du défi (extras)

| Élément | Statut | Détail |
|---|---|---|
| Lecteur vocal | Fait, non testé avec des utilisateurs ni en restitution audio | Web Speech API, jamais lancé automatiquement, `src/features/voice/` ; 2 tests unitaires du découpage du texte |
| Contributions avec relecture par les administrateurs, export sans donnée personnelle | Prouvé (création, soumission, approbation) | `src/server/contributions.ts`, `GET /api/export/contributions` |
| Passeport temporel (exploration du musée, état local au navigateur) | Fait, non testé | `/passeport-temporel`, `src/features/museum-passport/` ; ne remplace pas l'exigence 2 |
| Rôle responsable en lecture seule et boîte intégrée | Prouvé | Précisions utiles au défi, au-delà de sa liste officielle |
| Intégration au musée (adaptateurs, base path) | Préparation, non réalisée | `docs/INTEGRATION.md` |
| Continuité du travail : aperçu du départ, transfert, file de reprise, escalade, LifePass, journal d'audit | Fait ; vérifié sous émulateur et par un parcours Playwright, **règles non déployées en production** | `docs/INNOVATION-AUDIT.md` |

## Routes

Pages et routes API : liste tenue à jour dans `docs/ARCHITECTURE.md` (section « Routes de l'application »). Pages clés : `/demande`, `/demande/suivi`, `/messagerie`, `/notifications`, `/espace`, `/espace/activation`, `/espace/passeport`, `/espace/parcours`, `/espace/depart`, `/conservateur`, `/conservateur/demandes/[id]`, `/conservateur/membres`, `/conservateur/contributions`, `/responsable`, `/aide`.

## Tests automatisés

| Fichier | Contenu | Statut |
|---|---|---|
| `tests/emulator/lifecycle.test.ts` | 8 cas : cycle de la demande, refus, attente puis pause, anti-doublon, concurrence, activation idempotente, reprise d'échec, séparation des acteurs | Exécuté, passe |
| `tests/emulator/contributions-departure.test.ts` | 10 cas : contributions, départ, rappels, clôture, effacement, propriété du compte | Exécuté, passe |
| `tests/emulator/rules.test.ts` | 10 cas de règles de sécurité | Exécuté, passe |
| `tests/emulator/continuity.test.ts` | 27 cas : inventaire, aperçu en lecture seule, transferts, clôture et file de reprise, escalade, effacement, audit | Exécuté, passe |
| `tests/e2e/continuity.spec.ts` | 1 parcours Playwright : LifePass, aperçu, transfert, audit, axe sur 7 états | Exécuté, passe |
| `tests/e2e/lifecycle.spec.ts` | 3 scénarios Playwright (cycle complet en temps réel, accès visiteur refusé, pages publiques avec axe) | Non rejoué après les changements de continuité |

Les suites sous émulateur s'exécutent avec les règles `database.rules.json` chargées dans l'émulateur ; elles ne prouvent rien sur les règles déployées en production tant que celles-ci ne le sont pas (voir `docs/INNOVATION-AUDIT.md`).

## Vérifications en direct (3 décembre 2026) : refus, annulation, dates, accueil, effacement

Exécuté dans un vrai navigateur (Chromium) contre le serveur de développement branché sur le projet réel (Realtime Database et Authentication de production, SMTP Gmail actif, `GDF_ACCOUNT_OWNERSHIP=exclusive`), avec des comptes jetables créés pour l'occasion. Le temps simulé a été avancé de 4 jours au plus à chaque essai puis remis à 0.

| Élément | Statut | Constat |
|---|---|---|
| Refus avec motif obligatoire (interface administrateur), motif visible en direct par le demandeur, e-mail de refus | **Prouvé** | Motif vide refusé dans la boîte de dialogue (aucun appel envoyé) ; après refus, la page de suivi du demandeur passe à « Refusée » avec le motif sans rechargement ; e-mail « Demande refusée » enregistré avec `deliveredVia: smtp` |
| Décisions sur une demande refusée | **Prouvé** | `approve`, `start_review`, `resume`, `pause`, `request_info`, `set_pending`, `reject` renvoient tous 409 ; le statut reste `rejected`, aucune adhésion créée |
| Saut d'état depuis « Envoyée » | **Prouvé, après correction** | `approve` et `reject` refusés (409). Défaut trouvé : l'action `resume` (cible `under_review`) était acceptée sur une demande « Envoyée » et la faisait passer en examen ; corrigée dans `decideRequest` (`resume` exige l'état « En pause », `start_review` est refusé depuis « En pause ») et revérifiée en direct (409) |
| Annulation du départ par l'interface | **Prouvé** | Programmation (+4 j, standard), clic sur « Annuler mon départ », boîte de confirmation, compte actif, historique « programmé » puis « annulé » ; courriels du Gardien et du responsable en SMTP ; après avance du temps simulé de 4 j 2 h et passage du worker : 0 clôture, adhésion active, compte Auth actif. Défaut trouvé : le responsable n'était pas prévenu de l'annulation ; ajouté (`managerDepartureCanceledCopy`) |
| Date passée ou au-delà d'un an | **Prouvé** | Interface : message d'erreur dans le formulaire, aucune requête envoyée, aucun départ créé (hier, +1 h, +400 j) ; l'API refuse aussi (400) |
| Parcours d'accueil | **Prouvé avec réserve** | La première connexion arrive sur le tableau de bord, avec la carte « Et maintenant ? » qui propose la prochaine étape ; **il n'y a pas d'écran d'accueil imposé ni de redirection automatique** (choix de conception : rien n'est forcé, jamais). La progression est enregistrée côté serveur : après déconnexion et reconnexion, elle reprend à la bonne étape et rien ne se relance de force. Relance : lien « Parcours d'accueil » toujours présent dans le menu, « Revoir le parcours » sur le tableau de bord et dans le bilan, qui rouvre l'étape 1 |
| Effacement immédiat avec responsable nommé | **Prouvé** | Départ à +3 j en « Effacement immédiat », temps avancé de 4 j puis worker : adhésion et compte Auth supprimés, boîte intégrée, notifications, demande, index du responsable supprimés ; messages et notifications du responsable citant ce Gardien supprimés (ceux des autres Gardiens conservés) ; journal de conservation sans identifiant ni nom ; une recherche dans tout `gdf/` ne retrouve ni l'uid, ni le nom, ni l'adresse e-mail, ni la demande. Seule trace : la notification « Données effacées » des administrateurs, qui cite l'identifiant d'accréditation (pseudonyme) |
| Courrier au responsable | **Corrigé** | Les e-mails destinés au responsable saluaient le Gardien par son nom et affichaient son rôle de candidat ; ils sont désormais rédigés pour le responsable (rôle lecture seule), sans donnée personnelle du Gardien dans l'en-tête (le corps cite toujours son nom, par nature de l'information) |

Limites : un e-mail de test (« Votre dossier est examiné ») est resté en `deliveredVia: inbox` (envoi SMTP non abouti une fois, cause non investiguée) ; le rendu dans la boîte Gmail réelle n'a pas été ouvert ; temps simulé, pas temps réel ; les suites émulateurs et Playwright n'ont toujours pas été exécutées.
