# Choix de conception : « Jour 1 → Dernier jour » pour les Gardiens du Futur

Notre musée raconte les réussites de l'Humanité. Nous n'avons pas construit une plateforme de ressources humaines : nous avons adapté le cycle de vie d'un compte, de l'arrivée au départ, aux personnes qui font vivre le musée : les contributeurs.

**Pourquoi le musée reste ouvert à toutes et tous.** Découvrir les réussites de l'Humanité est un droit, pas un privilège. Visiter, explorer et se souvenir ne demandent ni compte ni validation.

**Pourquoi l'accréditation des contributeurs demande une validation.** Enrichir les collections engage la fiabilité du musée : un récit imaginé ne doit pas passer pour un fait. L'arrivée d'un contributeur est donc validée par un autre rôle, le conservateur, qui peut prendre en charge, laisser en attente, mettre en pause avec un motif ou une question, approuver ou refuser avec explication. Le candidat ne peut jamais se valider lui-même : les droits sont attribués par le serveur, jamais par le navigateur.

**Comment le cycle de vie est adapté aux contributeurs.** À l'arrivée : demande, examen, activation, récapitulatif (identifiant, permissions, prochaines étapes) et parcours d'accueil en sept étapes. Pendant la mission : propositions de contributions, modérées à leur tour. Au départ : date de clôture choisie, durée de conservation, rappels, révocation des droits, effacement.

**Pourquoi un suivi en temps réel.** Une demande sans nouvelles crée de l'incertitude. Le candidat voit à tout moment l'état de sa demande (Envoyée, En cours, En pause, Validée), qui en est responsable et ce qui est attendu de lui, sans recharger la page. Les changements sont aussi annoncés aux lecteurs d'écran.

**Pourquoi des notifications.** Elles évitent les responsabilités oubliées : le conservateur est averti d'une nouvelle demande ou d'une réponse du candidat, le Gardien d'une décision et des échéances de départ. Chaque notification est enregistrée avec le changement d'état qui la provoque et n'est jamais envoyée deux fois. Aujourd'hui elles sont dans l'application ; le canal e-mail n'est pas configuré.

**Pourquoi un départ qui respecte la vie privée.** Partir ne doit pas laisser de données oubliées. La personne choisit la date de clôture et la durée de conservation (effacement immédiat, 30 ou 90 jours : des choix de produit, pas des durées légales), est prévenue avant, peut annuler, et peut demander l'effacement immédiat. À la clôture ses droits sont réellement révoqués ; ses données personnelles sont ensuite supprimées et ses contributions approuvées sont anonymisées. Nous ne prétendons pas à la conformité RGPD : nous appliquons des principes de minimisation, de transparence et de maîtrise.

**Pourquoi une interface 2D accessible.** Le musée peut être immersif ; la gestion d'un compte doit être simple pour tout le monde : navigation au clavier, lecteurs d'écran, contrastes, formulaires étiquetés, états écrits en toutes lettres et pas seulement en couleur, mouvement réduit. Les limites restantes sont décrites honnêtement dans `docs/ACCESSIBILITY.md`.

**Pourquoi un module indépendant et intégrable.** Le portail fonctionne seul, avec des collections de démonstration, et se branche sur le musée par des contrats clairs (identité, collections, navigation, événements, contributions approuvées) et un montage sous `/guardians`. Le musée n'a besoin que d'une réécriture de route et d'un lien de navigation ; le retour arrière est immédiat.
