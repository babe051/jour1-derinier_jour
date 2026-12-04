# Choix de conception : « Jour 1 → Dernier jour » pour les Gardiens du Futur

Le musée raconte les réussites de l'Humanité. Nous n'avons pas construit une plateforme de ressources humaines : nous avons adapté le cycle de vie d'un compte, de l'arrivée au départ, aux personnes qui font vivre le musée, ses contributeurs.

**Le musée reste ouvert à toutes et tous.** Visiter ne demande ni compte ni validation. Seul le rôle de contributeur, qui engage la fiabilité des collections, demande une accréditation.

## Trois rôles

- **Demandeur, puis Gardien** : dépose la demande, la suit, contribue, programme son départ. Il ne peut jamais se valider lui-même : les droits sont attribués par le serveur, jamais par le navigateur.
- **Administrateur (validateur)** : seul rôle qui décide. Il prend en charge, laisse en attente, met en pause avec un motif ou une question, reprend, approuve ou refuse avec explication.
- **Responsable** : la personne que le demandeur désigne par son adresse e-mail. Elle est tenue informée (activation, départ, rappels à 7 jours et 24 heures, clôture) et consulte son équipe **en lecture seule**. Elle ne décide de rien : séparer « être informé » et « décider » évite qu'un responsable valide une accréditation à la place des administrateurs.

## États de la demande

Quatre statuts officiels sont affichés au demandeur : **Envoyée, En cours, En pause, Validée** (plus « Refusée »). En coulisse, « En cours » regroupe l'examen et l'attente de décision, et « Validée » couvre l'approbation et l'activation du compte. Une pause porte toujours un motif ; elle peut contenir une question à laquelle le demandeur répond, mais seul un administrateur reprend l'examen. Un refus est toujours motivé. Les transitions autorisées sont écrites une seule fois (machine à états) et utilisées par le serveur, les tests et l'interface.

## Durées de conservation : un choix de produit

À son départ, la personne choisit la date de clôture (au moins 1 jour, au plus 1 an à l'avance) et la conservation de ses données : **immédiate, 30 jours ou 90 jours**. Ce sont des **choix de produit**, pas des durées imposées par une loi : nous n'invoquons aucune obligation légale et nous ne prétendons pas à la conformité RGPD. Nous appliquons des principes de minimisation, de transparence et de maîtrise : rappels à 7 jours et 24 heures, annulation possible jusqu'à la clôture, droits réellement révoqués à la clôture, données personnelles supprimées à l'échéance, contributions approuvées anonymisées (« Ancien·ne Gardien·ne ») et journal d'effacement qui n'identifie personne. La personne peut aussi exporter ses données.

## Ce que nous innovons : fermer le compte, pas la continuité

Fermer un compte est facile ; perdre ce qu'il portait l'est aussi. À la clôture, les droits sont révoqués sans délai, mais les responsabilités du partant (propositions en cours, équipe rattachée, demandes à instruire) ne sont jamais abandonnées : la personne les **transfère** (confirmation explicite, aucun droit transmis), à défaut elles passent en **file de reprise** pour les administrateurs, et un **score de continuité** dit où l'on en est. Un **aperçu en lecture seule** montre l'impact avant de s'engager. Côté administrateurs, des **rappels de retard** puis une **escalade automatique** (règles simples et déterministes, pas d'IA) évitent qu'une demande reste sans suite ; un **journal d'audit pseudonyme** garde la trace. Le **LifePass** montre le cycle de vie complet sur une seule frise. Détail et preuves : `docs/INNOVATION-AUDIT.md`.

## Rôle de l'IA

Une IA a servi d'assistant pour développer nos idées : analyser les idées, signaler les points faibles et aider à les améliorer. Elle n'est pas intégrée au portail.

## Accessibilité

Le musée peut être immersif ; gérer son compte doit rester simple : interface 2D, navigation au clavier, formulaires étiquetés, états écrits en toutes lettres (pas seulement en couleur), changements de statut annoncés aux lecteurs d'écran, mouvement réduit. Un lecteur vocal optionnel (Web Speech API, jamais lancé automatiquement) complète, sans le remplacer, un lecteur d'écran. Nous ne revendiquons pas de conformité : ce qui a été mesuré et ce qui ne l'a pas été figure dans `docs/ACCESSIBILITY.md` et `docs/ACCESSIBILITY-TESTS.md`.

## Ce qui est simulé, et ce qui ne l'est pas

- **Le temps est simulé en démonstration.** Un administrateur peut avancer une horloge virtuelle (décalage côté serveur, panneau « Temps de démonstration (simulé) ») pour voir les rappels, la clôture et l'effacement sans attendre des jours. L'heure du système n'est jamais modifiée ; chaque avance est consignée. Ce décalage est global : on le remet à zéro après la démonstration.
- **L'e-mail est intégré et, si configuré, externe.** Les messages sont déposés, avec l'adresse réelle du destinataire, dans une boîte de réception intégrée au portail (`/messagerie`) ; si `SMTP_URL` est défini (exercé avec Gmail), ils sont aussi envoyés par SMTP. Sans `SMTP_URL`, aucun e-mail ne quitte le portail.
- Les durées de clôture et de conservation sont réelles ; seul le temps qui passe est simulé en démonstration. L'exécution réelle repose sur un worker planifié (Cloud Function ou appel périodique de l'API) dont le déploiement n'est pas confirmé.

## Un module indépendant et intégrable

Le portail fonctionne seul et se branche sur le musée par des contrats clairs (identité, collections, navigation, événements, contributions approuvées) et un montage sous `/guardians`. Le musée n'a besoin que d'une réécriture de route et d'un lien de navigation ; le retour arrière est immédiat (`docs/INTEGRATION.md`).

## Compléments hors des six points du défi

Lecteur vocal, contributions soumises à relecture, passeport temporel (exploration du musée) : ce sont des extras qui donnent du sens au rôle de Gardien. Ils ne remplacent aucune des six exigences.
