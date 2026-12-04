# Démonstration pour le jury (moins de 3 minutes)

Scénario court, pensé pour se dérouler **au clavier** (Tab, Maj+Tab, Entrée, Espace, Échap ; le lien d'évitement « Aller au contenu » est le premier arrêt de Tab) avec **trois sessions de navigateur indépendantes**, une par rôle :

- **A, demandeur** (puis Gardien),
- **B, administrateur / validateur** (route `/conservateur`),
- **C, responsable** (route `/responsable`, lecture seule).

Le scénario suit le plan de test du jury : le demandeur demande, l'administrateur met en pause avec un motif, le demandeur voit la pause en direct, l'administrateur reprend et approuve, les récapitulatifs arrivent et le parcours d'accueil s'affiche, la fermeture est programmée avec conservation prolongée, le temps est avancé (rappel), la date passe (compte clôturé).

Le chronométrage de moins de 3 minutes est un **objectif** : il n'a pas été mesuré en conditions de jury. Le déroulé fonctionnel a été vérifié sur le projet réel (voir « Ce qui est vérifié »).

## Préparation (avant de passer devant le jury)

Aucun identifiant n'est publié dans ce dépôt. Préparer **à l'avance** :

1. Le portail lancé contre le projet réel (`npm run dev`, voir `README.md`) ou son URL publique, règles RTDB déployées (`npx firebase deploy --only database`), compte de service configuré côté serveur.
2. Trois comptes de test créés via `/connexion` (« Créer un compte ») : un demandeur, un administrateur (promu avec `npm run bootstrap:curator -- <email> --confirm-production`), un responsable. L'adresse e-mail du responsable sera saisie dans le formulaire de demande : elle doit être celle du compte C.
3. Pour que « le compte clôturé ne peut plus se connecter » soit visible, lancer le serveur avec `GDF_ACCOUNT_OWNERSHIP=exclusive` (la clôture désactive alors le compte Firebase Auth). Avec `shared` (défaut), le compte Firebase reste utilisable pour le musée mais n'a plus aucun droit de Gardien : l'espace Gardien est refusé.
4. Le demandeur ne doit **pas** déjà avoir de demande ni d'adhésion (utiliser un compte neuf à chaque passage). Dans B, ouvrir `/conservateur/membres`, vérifier que l'heure virtuelle indique « heure réelle, aucun décalage » (sinon « Réinitialiser »).
5. Trois fenêtres côte à côte (profils distincts ou fenêtres privées). A : `/demande`. B : `/conservateur`. C : `/responsable`.

## Ouverture (20 secondes)

« Le musée est ouvert à tout le monde, sans compte. Enrichir ses collections engage la qualité du contenu : il faut des contributeurs accrédités. Nous avons adapté le cycle de vie d'un compte, de l'arrivée au départ, à ces contributeurs. Trois rôles : demandeur, administrateur, responsable. Le temps que vous allez voir avancer est **simulé**, et les e-mails arrivent dans une **boîte intégrée**, pas dans une vraie messagerie. »

## Déroulé

| Temps | Session | Action (clavier) | Ce que le jury voit |
|---|---|---|---|
| 0:20 | A | Remplir `/demande` (nom, collection, domaine, motivation, adresse e-mail du responsable), Entrée sur « Envoyer ma demande » | Redirection vers le suivi : statut **Envoyée** |
| 0:35 | B | Ouvrir la demande, « Commencer l'examen » puis « Mettre en pause » avec un motif (« Il manque une source ») | |
| 0:50 | A | Ne rien toucher | Le suivi passe **En cours** puis **En pause** en direct, **sans recharger**, avec le motif et la prochaine action ; le changement est annoncé aux lecteurs d'écran |
| 1:05 | B | « Reprendre », puis « Approuver » (« Approuver et activer ») | |
| 1:15 | A | Ouvrir « Récapitulatif d'activation » (`/espace/activation`), puis `/messagerie` | **Validée** ; identifiant `GDF-2046-XXXXXX`, rôle, permissions, prochaines étapes ; **aucun mot de passe** ; l'e-mail correspondant est dans la boîte intégrée |
| 1:30 | C | `/responsable` puis `/messagerie` | Le responsable voit la personne en lecture seule (aucun bouton de décision) et a reçu l'e-mail d'activation |
| 1:40 | A | `/espace/parcours` (7 étapes), puis « Terminer ma mission » (`/espace/depart`) | Parcours d'accueil guidé ; page de départ : données gardées, durée et raison |
| 1:55 | A | Garder la date de clôture proposée, choisir « Prolongée : 90 jours », « Vérifier et programmer », puis « Programmer ma fin de mission » | Départ programmé, notification, possibilité d'annuler ; C reçoit l'avis de départ |
| 2:10 | B | `/conservateur/membres`, panneau « Temps de démonstration (simulé) » : « +1 jour », puis « Lancer le worker maintenant » | Rapport du worker : un rappel envoyé ; A et C reçoivent le rappel de clôture (centre de notifications et `/messagerie`) |
| 2:30 | B | « +7 jours », puis « Lancer le worker maintenant » | Rapport : clôture exécutée ; A ne peut plus agir en Gardien (en `exclusive`, ne peut même plus se connecter) ; C reçoit l'avis de clôture |
| 2:45 | B | « Réinitialiser » | Heure virtuelle de retour à l'heure réelle |

Variante hors chronomètre pour montrer l'effacement : choisir « Effacement immédiat » au départ, ou avancer ensuite de +91 jours et relancer le worker (effacement des données personnelles, contributions approuvées anonymisées, entrée non identifiante dans le journal).

### Scénario complémentaire : la continuité du travail (1 minute 30)

Phrase d'accroche : « Notre système ferme les comptes, mais ne ferme jamais la continuité du travail. »

Préparation : deux Gardiens actifs (A et A2), A avec une proposition en brouillon ; une session administrateur (B).

| Temps | Session | Action | Ce que le jury voit |
|---|---|---|---|
| 0:00 | A | `/espace/passeport` | LifePass : les 9 étapes du cycle de vie, l'étape en cours, les prochaines actions |
| 0:15 | A | `/espace/depart`, « Prévisualiser le départ » | Aperçu en **lecture seule** : « 1 responsabilité se retrouverait sans titulaire », score de continuité 0 %, droits révoqués, garanties |
| 0:35 | A | « Transférer », choisir A2, cocher la confirmation | Score à 100 % ; la boîte précise qu'aucun droit n'est transféré ; A2 reçoit une notification |
| 0:55 | A | Programmer le départ, B avance le temps et lance le worker | Les droits de A sont révoqués à l'heure, sans retard |
| 1:10 | B | `/conservateur/continuite` | Journal d'audit pseudonyme (numéro d'accréditation, pas de nom) ; file de reprise vide si tout a été transféré. Pour la montrer remplie, ne pas transférer avant la clôture |
| 1:25 | B | Conclusion | « Les comptes se ferment ; le travail continue. » |

### Pourquoi cet ordre pour le temps simulé

- Le formulaire de départ choisit la date avec l'heure **réelle** du navigateur et le serveur la valide avec l'heure virtuelle : **toujours programmer la clôture avant d'avancer le temps**. La date proposée par défaut est dans 7 jours ; la clôture doit être à au moins 1 jour et au plus 1 an.
- Avec la date par défaut (clôture à 7 jours), le rappel « 7 jours » est déjà exigible dès la programmation ; « +1 jour » suivi du worker l'envoie, puis « +7 jours » dépasse la clôture. Un rappel n'est envoyé qu'avant la clôture : après la clôture, plus aucun rappel. Pour montrer **aussi** le rappel « 24 heures », programmer la clôture à environ 9 jours, puis faire +7, worker, +1, worker, +1, worker. Un seul rappel (le plus proche) est envoyé par passage du worker.
- Les boutons d'avance ne font qu'avancer l'horloge : c'est « Lancer le worker maintenant » qui exécute les rappels, la clôture et l'effacement.

### Précautions sur le temps simulé

- Le décalage est **global** : il touche toute l'application, y compris le worker planifié et `/api/worker/tick`, tant qu'il n'est pas remis à zéro. **Toujours « Réinitialiser » après la démonstration.**
- « Lancer le worker maintenant » traite **tous** les départs programmés de la base, pas seulement celui de la démonstration : ne pas faire la démonstration sur une base qui contient des départs réels programmés.
- Chaque avance et chaque remise à zéro sont consignées (`gdf/system/clockAudit`).

## Ce qu'il faut dire à chaque temps fort

- **Multi-acteurs réel** : le demandeur ne peut pas s'approuver lui-même ; tout passe par le serveur, qui vérifie l'acteur et l'état. Le responsable est informé mais ne décide jamais.
- **Temps réel** : le demandeur n'a jamais à recharger ni à s'inquiéter ; pause avec motif visible.
- **Récapitulatif** : identifiant, permissions et prochaines étapes sont remis au Gardien et au responsable, **sans mot de passe** ; le Gardien est ensuite guidé (parcours en 7 étapes, passeport).
- **E-mail** : chaque message est déposé dans la boîte intégrée (`/messagerie`) avec l'adresse réelle du destinataire, et envoyé par SMTP si `SMTP_URL` est défini (exercé avec Gmail). Sans `SMTP_URL`, aucun e-mail ne quitte le portail.
- **Départ et vie privée** : date de clôture, conservation immédiate, 30 ou 90 jours (**choix de produit, pas des durées légales**), rappels à 7 jours et 24 heures, annulation possible, droits réellement révoqués, export des données (« Exporter mes données » sur la page de départ), contributions approuvées anonymisées.
- **Continuité** : l'aperçu n'écrit rien ; le transfert ne déplace que la responsabilité, jamais un droit ; la clôture n'est jamais retardée ; l'escalade et les rappels de retard sont des règles déterministes, sans IA. Statuts et preuves : `docs/INNOVATION-AUDIT.md`.
- **Accessibilité** : refaire une étape au clavier seul. Ne pas affirmer de conformité : parler des décisions et renvoyer à `docs/ACCESSIBILITY.md` et `docs/ACCESSIBILITY-TESTS.md`.
- **Extras** (hors des six points du défi, à ne montrer que s'il reste du temps) : lecteur vocal (bouton à activer, Web Speech API), contributions avec relecture, passeport temporel.

## Ce qui est vérifié, et ce qui ne l'est pas

Vérifié manuellement sur le projet réel : demande, prise en charge, pause, demande d'informations, reprise, approbation ; membre actif ; récapitulatif d'activation, passeport, parcours d'accueil, notifications ; contribution (création, soumission, approbation) ; programmation du départ ; rôle responsable ; boîte intégrée et export ; worker (rappels, clôture, effacement après conservation, annulation) sur comptes jetables.

Vérifié par tests exécutés : suites sous émulateur (55 cas) et parcours Playwright de continuité (aperçu, transfert, audit, axe).

**Non vérifié** : NVDA, VoiceOver, vrai Orca, parcours Playwright historique `lifecycle.spec.ts` (non rejoué), règles de continuité sur le projet de production (non déployées), réception effective dans Gmail (vérifiée côté serveur seulement). La Cloud Function `gardiensWorker` n'est pas déployée : pour la démonstration, le panneau de temps simulé déclenche le worker, ou `npm run worker:loop` le lance toutes les 5 minutes.

## Dépannage

| Symptôme | Cause probable | Remède |
|---|---|---|
| Redirection depuis `/conservateur` ou « Accès réservé » | Le compte n'est pas dans `gdf/staff` | `npm run bootstrap:curator -- <email> --confirm-production` (le compte doit exister), recharger |
| `/responsable` vide | Le compte C n'a pas la même adresse e-mail que celle saisie dans la demande, ou n'existait pas encore au moment de l'activation | Créer le compte avec cette adresse ; le lien se refait à l'activation, à la programmation du départ et au passage du worker |
| Erreur « Un compte permanent est requis » | Session anonyme non liée à un e-mail | Se connecter ou créer un compte via `/connexion` |
| « Vous avez déjà une demande en cours » | Compte déjà utilisé pour une demande | Utiliser un compte neuf |
| Le panneau de temps refuse l'action | Compte non administrateur | Se connecter avec le compte B |
| « Un traitement était déjà en cours » | Bail du worker encore détenu (60 s) | Réessayer dans un instant |
| La clôture proposée est refusée après une avance de temps | La date a été choisie avec l'heure réelle alors que l'heure virtuelle est en avance | Réinitialiser le temps, puis reprogrammer |
| Aucun rappel visible | Date de clôture déjà dépassée par l'avance, ou rappel déjà envoyé (un seul envoi par échéance) | Voir « Pourquoi cet ordre pour le temps simulé » |
| Le suivi ne se met pas à jour | Connexion à la Realtime Database coupée (badge « Suivi en direct interrompu ») ou règles non déployées | Vérifier le réseau et `npx firebase deploy --only database` |
| Aucun e-mail dans un vrai webmail | Comportement attendu : pas de `SMTP_URL` configuré | Consulter `/messagerie` |
| Une activation reste « Activation à relancer » | Incident d'activation (cas prévu) | Le worker la relance : « Lancer le worker maintenant » ou `npm run worker:tick` |
