# Démonstration pour le jury

Durée visée : 10 à 12 minutes. Deux sessions de navigateur **indépendantes** : **Session A** (candidat puis Gardien) et **Session B** (conservateur). Tout se passe sous émulateurs Firebase : aucun compte réel, aucun secret.

## Préparation

Prérequis : Node.js 22, Java (émulateur Firestore), Firebase CLI, `npm install`.

```bash
cp .env.example .env.local        # mode émulateurs par défaut
set -a; source .env.local; set +a # les scripts tsx ne lisent pas .env.local

# Terminal 1 : émulateurs Auth (9099) et Firestore (8080)
npm run emulators

# Terminal 2 : conservateur de démonstration (+ 3 dossiers synthétiques facultatifs)
npm run seed -- --with-sample
# Notez le mot de passe affiché UNE fois (ou imposez-le : DEMO_CURATOR_PASSWORD=... npm run seed)

# Terminal 3 : application sur http://localhost:3100
npm run dev:emulated
```

Conservateur de démonstration : `curator.demo@gardiens.test`, mot de passe affiché par `seed`. Il n'existe que dans les émulateurs ; aucun identifiant privilégié permanent n'est publié. Les émulateurs ne conservent pas les données au redémarrage : relancer `seed`.

Pour que le panneau de démonstration accélérée apparaisse et fonctionne, `.env.local` doit contenir `NEXT_PUBLIC_GDF_DEMO_MODE=true` (interface) et `GDF_DEMO_MODE=true` (serveur), ce qui est le cas de `.env.example`. Le serveur exige en plus `FIRESTORE_EMULATOR_HOST`.

Fenêtres : ouvrir deux profils de navigateur (ou une fenêtre normale et une fenêtre privée) et les placer côte à côte.
- **Session A** : `http://localhost:3100`
- **Session B** : `http://localhost:3100/connexion`, connexion avec le compte conservateur.

Les identifiants des adresses de la Session A sont libres (tout e-mail fonctionne dans l'émulateur).

## Ce qu'il faut dire en ouverture (30 secondes)

« Le musée est ouvert à tout le monde, sans compte. Mais enrichir ses collections engage la qualité du contenu : il faut donc des contributeurs accrédités. Nous avons adapté le cycle de vie complet d'un compte, de l'arrivée au départ, à ces contributeurs : demande validée par un autre rôle, suivi en temps réel, récapitulatif à l'activation, départ maîtrisé, le tout accessible. »

## Déroulé (les 24 étapes du scénario)

| # | Session | Action | Ce que le jury doit voir |
|---|---|---|---|
| 1 | A | Ouvrir l'accueil du portail, puis « Devenir Gardien » | Le musée reste public ; seul le rôle de contributeur demande une accréditation |
| 2 | A | « Créer un compte et déposer ma demande » : e-mail, mot de passe, nom affiché | La session visiteur anonyme est liée à une identité permanente (même `uid`) |
| 3 | A | Remplir le formulaire de demande (collection, domaine, motivation de 30 caractères minimum), « Envoyer ma demande » | Redirection vers le suivi ; statut **Envoyée** |
| 4 | B | Tableau de bord conservateur : la nouvelle demande apparaît, puis l'ouvrir | La demande et la notification arrivent chez le conservateur sans rechargement |
| 5 | B | « Commencer l'examen » | |
| 6 | A | Observer le suivi (sans recharger) | Le statut passe à **En cours** en direct ; la région vivante annonce le changement aux lecteurs d'écran |
| 7 | B | « Demander des informations » avec une question | La demande passe **En pause** |
| 8 | A | Lire le motif sur la page de suivi | Statut **En pause**, question visible, responsable actuel et prochaine action expliqués |
| 9 | A | Répondre via « Envoyer ma réponse » | Le conservateur est notifié ; la demande reste en pause jusqu'à sa reprise |
| 10 | B | « Reprendre » | A voit **En cours** |
| 11 | B | « Approuver » | A voit **Validée** |
| 12 | A | Observer l'activation | Adhésion créée par le serveur ; identifiant `GDF-2046-XXXXXX` |
| 13 | A et B | Ouvrir « Récapitulatif d'activation » (A) et la notification « Activation » (B) | Identifiant, permissions, prochaines étapes ; le récapitulatif est aussi livré au conservateur |
| 14 | A | « Mon passeport » | Passeport d'accréditation imprimable, sans secret |
| 15 | A | Parcours d'accueil en 7 étapes | Guidage ; la dernière étape se valide en créant un premier brouillon |
| 16 | A | Créer et soumettre une proposition (« Proposer une réussite »), en distinguant histoire documentée et scénario imaginé | Un fait documenté exige une source ; un futur imaginé est présenté comme tel |
| 17 | B | « Contributions » : examiner puis approuver la proposition | A reçoit la décision ; l'export vers le musée ne contient aucune donnée personnelle |
| 18 | A | « Terminer ma mission » : choisir une date de clôture (voir ci-dessous) | Départ programmé, notification, annulation possible |
| 19 | A | Choisir la conservation : immédiate, 30 jours ou 90 jours (le texte explique chaque option) | Résumé de confirmation avant envoi (« Vérifier et programmer ») |
| 20 | B | « Membres et départs », panneau « Rappels et traitements planifiés » : avancer l'horloge | A et B reçoivent le rappel (7 jours, puis 24 heures) |
| 21 | B | Avancer l'horloge jusqu'à la date de clôture | L'adhésion passe à clôturée |
| 22 | A | Tenter d'ouvrir « Mon espace » ou de créer une proposition | Permissions réellement révoquées ; message de mission terminée |
| 23 | B | Avancer l'horloge de 31 jours (ou 91 selon l'option) | Effacement des données personnelles ; contribution approuvée anonymisée ; entrée non identifiante dans le journal de conservation |
| 24 | A | « Retourner au musée public » | Le musée reste accessible à toutes et tous |

### Utiliser l'horloge de démonstration (étapes 18 à 23)

Le panneau « Rappels et traitements planifiés » de la page conservateur « Membres et départs » (visible uniquement avec `NEXT_PUBLIC_GDF_DEMO_MODE=true`) propose : **Avancer l'horloge de +1 jour, +8 jours, +31 jours, +91 jours**, et **Réinitialiser**. Chaque clic décale l'horloge **de l'application** puis exécute le **vrai** worker (reprise d'activations, rappels, clôtures, effacements) et affiche son rapport (clôtures, rappels, effacements, activations).

Scénario conseillé :

1. Session A : programmer la clôture à environ **10 jours** (en mode démonstration, le délai minimal est d'**1 minute** ; sinon 1 jour), conservation **30 jours**.
2. Session B : **+8 jours** : rappel « dans 7 jours » envoyé (rapport : rappels envoyés non nuls).
3. Session B : **+1 jour** : rappel « moins de 24 heures ».
4. Session B : **+1 jour** : la clôture est exécutée (rapport : clôtures = 1). Session A voit sa mission terminée.
5. Session B : **+31 jours** : effacement (rapport : effacements = 1).

Variante rapide : programmer la clôture à 2 minutes (valeur par défaut en démonstration), cliquer sur **+1 jour** : le rappel d'urgence part (un seul rappel, le plus proche, par passage) puis, au clic suivant, la clôture. Pour l'effacement immédiat, choisir « Effacement immédiat » : les données sont supprimées au passage suivant la clôture.

Précautions : l'horloge décalée est globale à l'instance d'émulateur ; utiliser **Réinitialiser** après la démonstration. Elle est refusée hors émulateur.

## Ce qu'il faut dire à chaque temps fort

- **Pourquoi des comptes** : le musée est ouvert ; la contribution engage sa fiabilité.
- **Multi-acteurs réel** : le candidat ne peut pas s'approuver lui-même ; tout passe par le serveur, qui vérifie l'acteur et l'état.
- **Temps réel** : le candidat n'a jamais à recharger ni à s'inquiéter ; pause avec motif, question, réponse.
- **Récapitulatif** : identifiant, permissions et prochaines étapes sont remis au Gardien et au conservateur ; le Gardien est ensuite guidé.
- **Départ et vie privée** : l'utilisateur choisit une date et une durée de conservation (30 et 90 jours sont des choix de produit), est averti avant, peut annuler, et peut demander l'effacement immédiat ; les contributions approuvées sont anonymisées.
- **Accessibilité** : refaire une étape au clavier seul (lien d'évitement, focus visible, annonces vocales). Ne pas affirmer de conformité : parler des décisions et renvoyer à `docs/ACCESSIBILITY.md`.
- **Complément du sujet national** : le portail est un module indépendant, intégrable au musée (`docs/INTEGRATION.md`).

## Dépannage

| Symptôme | Cause probable | Remède |
|---|---|---|
| `seed` : « réservé aux ÉMULATEURS » | Variables serveur absentes du shell | `set -a; source .env.local; set +a`, ou lancer `npm run seed` via `firebase emulators:exec` |
| Connexion du conservateur impossible | Émulateurs relancés (données perdues) ou mauvais mot de passe | Relancer `npm run seed` ; noter le nouveau mot de passe |
| « Accès réservé » ou redirection côté conservateur | Le compte n'a pas de document `gdf_staff` | Relancer `seed` ; en réel, `bootstrap:curator` |
| Pas de panneau de démonstration | `NEXT_PUBLIC_GDF_DEMO_MODE` non défini au démarrage de Next | Vérifier `.env.local` et redémarrer `npm run dev:emulated` |
| Le panneau répond « Démo accélérée indisponible » | `GDF_DEMO_MODE` ou `FIRESTORE_EMULATOR_HOST` absent côté serveur | Compléter `.env.local`, redémarrer le serveur |
| « Un traitement était déjà en cours » | Bail du worker encore détenu (60 s) | Réessayer dans un instant |
| Le suivi ne se met pas à jour | Émulateurs arrêtés ou `NEXT_PUBLIC_USE_EMULATORS` à `false` | Vérifier les terminaux ; badge « Suivi en direct interrompu » |
| Une activation reste « Activation à relancer » | Incident d'activation (cas prévu) | Le worker la relance : cliquer sur l'une des avances d'horloge ou lancer `npm run worker:tick` |
| `adresse déjà utilisée` à l'inscription | Compte existant dans l'émulateur | Se connecter avec ce compte, ou redémarrer les émulateurs |
| Le premier rappel n'apparaît pas | Fenêtre de rappel pas encore atteinte | Voir le scénario conseillé ; un rappel n'est envoyé qu'une fois |

Après la démonstration : `Ctrl+C` dans les terminaux ; les données d'émulateur disparaissent.
