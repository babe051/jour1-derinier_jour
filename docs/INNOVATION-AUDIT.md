# Audit des innovations : continuité du travail

Idée directrice : **le portail ferme les comptes, mais ne ferme jamais la continuité du travail.** À la clôture d'un compte, les droits sont révoqués sans délai ; ce qui restait à la charge de la personne (contributions en cours, équipe rattachée, demandes à instruire) est transféré, escaladé ou placé en file de reprise, jamais perdu.

Ce document recense les onze innovations visées, leur état avant le travail, ce qui a été fait, et la preuve. Les statuts sont ceux de la légende ci-dessous ; aucun n'est attribué sans preuve dans le code ou dans un test exécuté.

## Légende

- **ALREADY EXISTS — VERIFIED** : présent avant ce travail, vérifié par un test ou une lecture du code.
- **ALREADY EXISTS — BUG DETECTED** : présent mais défectueux.
- **PARTIAL — COMPLETED** : présent en partie, complété.
- **MISSING — IMPLEMENTED** : absent, implémenté.
- **NOT IMPLEMENTED — BLOCKER** : non réalisé, avec la raison.
- **NOT VERIFIED** : réalisé, mais non vérifié de bout en bout.

## Tableau

| Innovation | Statut avant | Action menée | Statut final | Preuve | Tests |
|---|---|---|---|---|---|
| **LifePass** (cycle de vie complet sur une frise) | PARTIAL : passeport de Gardien et parcours d'accueil en 7 étapes, sans vue du cycle complet jusqu'à l'effacement | Frise de 9 étapes (demande, examen, décision, activation, accueil, mission, départ, clôture, effacement) alimentée par les données réelles, avec prochaines actions | PARTIAL — COMPLETED | `src/domain/lifepass.ts`, `src/features/pass/LifePass.tsx`, page `/espace/passeport` | `tests/unit/lifepass.test.ts` (10 cas) ; e2e : 9 éléments de liste et axe sans violation grave |
| **Smart Anti-Forget** (rappels contre l'oubli) | PARTIAL : rappels de clôture à 7 jours et 24 heures uniquement | Rappels de retard (demande non prise en charge, référent inactif, clarification sans réponse, proposition soumise non examinée) ; le rappel de départ indique les responsabilités restantes | PARTIAL — COMPLETED | `OVERDUE`, `classifyRequest`, `watchOverdue` dans `src/domain/continuity.ts` et `src/server/continuity.ts`, appelé par `runWorkerTick` | `tests/unit/continuity.test.ts` (seuils) ; `tests/emulator/continuity.test.ts` : rappels sans doublon, rappel de départ |
| **Automatic Escalation** | MISSING | Une demande restée sans suite est confiée à l'administrateur disponible le moins chargé, journalisée, notifiée ; un référent indisponible déclenche l'escalade immédiate ; jamais contre le demandeur | MISSING — IMPLEMENTED | `pickBackup`, `watchOverdue` ; événement interne « Escalade automatique » | Émulateur : seuils, référent indisponible, sans suppléant, absence d'escalade contre le demandeur |
| **Zero Orphan** (aucune responsabilité sans titulaire) | MISSING | Inventaire des responsabilités réelles du partant (contributions, équipe, instructions) ; ce qui n'est pas transféré va en file de reprise après révocation | MISSING — IMPLEMENTED | `inventory` dans `src/server/continuity.ts` ; clôture dans `src/server/worker.ts` | Émulateur : détection, exclusion du terminé, clôture avec file de reprise, sans file si tout transféré, sans successeur |
| **Shadow Mode** (simuler le départ sans rien modifier) | MISSING | Aperçu en lecture seule : même calcul que la clôture réelle, sans notification ni écriture | MISSING — IMPLEMENTED | `simulateDeparture` ; route `GET /api/continuity/impact` ; bouton « Prévisualiser le départ » | Émulateur : base strictement identique avant et après ; e2e : comparaison de la base avant et après l'aperçu |
| **Responsibility Transfer** | MISSING | Transfert confirmé vers un successeur désigné (accréditation, e-mail ou administrateur selon le type). **Seule une référence métier change** : aucun mot de passe, jeton ni droit n'est transmis | MISSING — IMPLEMENTED | `transferResponsibility` ; route `POST /api/continuity/transfer` ; boîte de dialogue `TransferDialog` | Émulateur : droits du successeur inchangés, refus sans confirmation / vers soi / vers un inconnu / vers un partant / par un tiers ; e2e : transfert complet |
| **Continuity Score** | MISSING | Score = responsabilités réaffectées ÷ (réaffectées + ouvertes) ; 100 % lorsque rien n'a été identifié (indiqué comme tel) | MISSING — IMPLEMENTED | `continuityScore` ; jauge `ContinuityMeter` (`role="progressbar"`) | Unitaire : calcul et cas vide ; e2e : 0 % puis 100 % après transfert |
| **Recovery Queue** (file de reprise) | MISSING | Après révocation des droits, chaque responsabilité non transférée est mise en file pour les administrateurs ; résolue automatiquement si une escalade la couvre ; données personnelles retirées à l'effacement | MISSING — IMPLEMENTED | `enqueueRecovery`, `resolveRecovery`, `purgeContinuityOf` ; page `/conservateur/continuite` | Émulateur : file après clôture, résolution automatique, purge à l'effacement avec journal pseudonyme |
| **Smart Closure** | ALREADY EXISTS — VERIFIED : clôture programmée, droits révoqués, rappels, effacement | Aucune modification de la règle : la clôture n'est **jamais retardée**. La file de reprise est alimentée après la révocation ; une erreur à cette étape ne remonte que dans le rapport du worker | ALREADY EXISTS — VERIFIED (étendu) | `executeClosures` dans `src/server/worker.ts` (try/catch autour de la continuité) | Émulateur : clôture à l'heure même avec responsabilités ouvertes, sans successeur, départ annulé sans file |
| **Impact Dashboard** | MISSING | Tableau d'impact : responsabilités, droits révoqués, données concernées, rappels, calendrier, garanties ; côté Gardien (`/espace/depart`) et côté administrateur (`/conservateur/membres`) | MISSING — IMPLEMENTED | `ImpactPanel` ; même fonction que Shadow Mode | Émulateur : chiffrage de l'impact, date invalide, refus pour un non-administrateur ; e2e : deux vues, axe sans violation grave |
| **Audit Trail** | PARTIAL : historique des demandes et journal de l'horloge simulée, sans journal commun | Journal en ajout seul (`gdf/audit`), **pseudonyme** (numéro d'accréditation, jamais nom ni e-mail), alimenté par décisions, départs, transferts, escalades, clôtures, effacements ; lisible par les administrateurs | PARTIAL — COMPLETED | `src/server/audit.ts`, `AUDIT_TYPES` dans `src/domain/continuity.ts`, règles `audit` dans `database.rules.json` | Émulateur : entrées de transfert, d'escalade, de clôture, d'effacement ; e2e : trace visible sans le nom de la personne |

## Anomalie corrigée

**Notification perdue quand le référent n'est plus là.** Lorsqu'un administrateur référent avait quitté ou n'était plus disponible, la réponse d'un demandeur à une demande d'informations, et l'avis d'activation destiné aux administrateurs, étaient adressés au seul référent, sans repli s'il n'était plus disponible. Le routage passe désormais par `reviewerRecipients` (`src/server/recipients.ts`) : le référent s'il est disponible, sinon les administrateurs disponibles.
Test : « réachemine la réponse du demandeur vers un administrateur disponible quand le référent est parti ».

## Articulation avec l'existant

- **Clôture** : les droits sont révoqués d'abord ; la continuité n'intervient qu'ensuite et ne peut ni bloquer ni retarder la clôture.
- **Rappels de départ** (7 jours, 24 heures) : mentionnent maintenant les responsabilités encore ouvertes.
- **Décisions, départs, clôtures, effacements** existants : alimentent le journal d'audit.
- **Effacement** : supprime les transferts et retire des éléments de la file de reprise toute donnée identifiante ; l'élément est marqué « expiré ».
- **Autorisation** : appliquée côté serveur (propriétaire lu en base, appelant actif ou administrateur). Le navigateur ne fait que lire.
- **IA** : aucune. Seuils et choix du suppléant sont des règles déterministes (suppléant : administrateur disponible le moins chargé, départage par identifiant).

## Tests exécutés pour ce travail

| Suite | Résultat |
|---|---|
| Unitaires (`npm test`, 6 fichiers) | 69 réussis |
| Émulateur Realtime Database (4 fichiers, dont les trois suites existantes remises à jour) | 55 réussis |
| Playwright `tests/e2e/continuity.spec.ts` (1 scénario, axe sur 7 états) | 1 réussi |
| `tsc --noEmit` | sans erreur |
| ESLint | 0 erreur, 1 avertissement préexistant (`VoiceReader.tsx`) |

Trois suites émulateur existantes (`lifecycle`, `contributions-departure`, `rules`) n'avaient jamais été exécutées contre le code courant : quatre cas étaient périmés (trois expressions régulières obsolètes, un appel `ref(db, "")` invalide) et ont été corrigés ; elles passent.

## Limites et points non résolus

- **Règles non déployées en production.** `database.rules.json` a changé (nœuds `audit`, `recoveryQueue`, `transfers`, index `assigneeUid`). Tant qu'elles ne sont pas déployées (`npx firebase deploy --only database --project jour1-derinier-jour`), les lectures client du journal et de la file de reprise sont refusées et l'index manque. **Statut : NOT VERIFIED sur le projet réel** ; vérifié seulement sous émulateur avec ces règles chargées.
- **Pas de rôle « responsable suppléant » distinct.** L'escalade cible d'autres administrateurs, pas un suppléant nommé.
- **Pas d'étape d'acceptation du successeur.** Le transfert est immédiat, journalisé et réversible par un administrateur.
- **Un responsable sans adhésion** ne peut ni programmer de départ ni transférer.
- **Worker planifié non confirmé en production** : la Cloud Function `gardiensWorker` n'est pas déployée ; l'escalade et la file de reprise s'exécutent quand le worker tourne (panneau de temps simulé, `npm run worker:loop` ou `POST /api/worker/tick`).
- **Parcours Playwright historique** (`tests/e2e/lifecycle.spec.ts`) non rejoué après ces changements.
- **Lecteurs d'écran réels** (NVDA, VoiceOver, Orca) : non testés ; seuls axe et l'arbre d'accessibilité ont servi.
