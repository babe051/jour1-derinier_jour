# Les Gardiens du Futur — Rapport pour le jury

Nuit de l'Info 2026 · Défi FläktGroup « Jour 1 → Dernier jour » · Ergonomie et accessibilité · Sujet national : « Le musée des réussites de l'Humanité »

Version PDF mise en page : [`Rapport-Final.pdf`](Rapport-Final.pdf) (4 pages A4, source : `rapport/rapport.html`).

---

## 1. Concept et solution

![Accueil : la frise du musée](screenshots/01-accueil-hero.png)

*Accueil : la frise du musée. Avant 2026, des réussites documentées ; après, des futurs imaginés, toujours signalés comme tels.*

**Problématique.** Le musée doit rester ouvert à toutes et tous, sans compte. Mais enrichir ses collections engage la fiabilité de ce qu'il raconte : il faut des contributeurs accrédités. Comment accueillir, valider, guider puis laisser partir un contributeur, sans rien perdre ni laisser personne dans le flou ?

**Notre idée.** FläktGroup décrit l'arrivée et le départ d'un salarié (RH, informatique, responsable). Nous avons adapté le cycle de vie d'un compte au musée, avec trois rôles :

- le **demandeur** (puis Gardien) ;
- l'**administrateur**, qui décide seul ;
- le **responsable**, informé sans jamais décider.

Le temps est l'interface : une règle graduée de 2006 à 2046 relie l'accueil, le suivi de demande et le passeport.

**Objectifs.**

- Rendre chaque statut compréhensible en un coup d'œil, sans recharger.
- Remettre à l'activation un récapitulatif clair (identifiant, droits, prochaines étapes), sans mot de passe.
- Permettre un départ maîtrisé : date, conservation, rappels, annulation.
- Garantir un parcours accessible au clavier et aux lecteurs d'écran.

**Lien avec le défi principal.** Le portail est un module indépendant, branché au musée par des contrats clairs (identité, collections, navigation) et montable sous `/guardians` (voir `INTEGRATION.md`). Il reprend la règle du musée : réussite documentée (sources exigées) ou scénario imaginé (toujours signalé).

**Choix de conception.** Interface 2D simple, pour que la gestion du compte reste facile même quand le musée est immersif. Palette tirée des photographies de l'équipe : indigo de la melhafa (la nuit), papier sable pour les objets officiels (passeport, récapitulatif), laiton de la clé pour « vous êtes ici ». Au-delà des six exigences : continuité du travail, aperçu de départ sans risque, lecteur vocal optionnel.

---

## 2. Fonctionnement et fonctionnalités

**Parcours :** Demande → Examen (prise en charge, pause avec motif, question) → Activation (récapitulatif, identifiant, droits) → Parcours d'accueil (7 étapes, passeport) → Contributions (faits sourcés, scénarios signalés) → Départ (date, conservation, rappels).

### Les six exigences officielles

| Exigence | Ce qui est réalisé | Preuve |
|---|---|---|
| 1. Arrivée en plusieurs étapes | Demande validée par un autre rôle : prise en charge, pause avec motif, demande d'informations, reprise, approbation ou refus motivé. Le demandeur ne peut jamais se valider lui-même (tout passe par le serveur). | Rejoué après la refonte |
| 2. Suivi en temps réel | Envoyée, En cours, En pause, Validée : mis à jour sans recharger, avec le motif de la pause et la prochaine action. Annoncé aux lecteurs d'écran (`aria-live`). | Rejoué |
| 3. Récapitulatif d'activation | Identifiant `GDF-2046-XXXXXX`, rôle, permissions, prochaines étapes, sans mot de passe, remis au Gardien et au responsable (boîte intégrée). Puis parcours d'accueil en 7 étapes. | Rejoué |
| 4. Départ maîtrisé | Clôture programmée (1 jour à 1 an), conservation immédiate / 30 / 90 jours (choix de produit, pas des durées légales), rappels à 7 jours et 24 h, annulation, droits révoqués, export des données, contributions anonymisées. | Aperçu rejoué ; programmation et worker prouvés avant la refonte |
| 5. Parcours accessible | Clavier seul, formulaires étiquetés, états écrits en toutes lettres, contrastes, mouvement réduit, menu mobile au clavier. | 0 violation axe (section 4) |
| 6. Documentation | Choix de conception, architecture, sécurité, accessibilité, démonstration jury. | `docs/` |

![Suivi de demande en pause](screenshots/04-suivi-en-pause.png)

*Le demandeur voit la pause en direct : motif, responsable actuel, prochaine action.*

![Demande côté administrateur](screenshots/06-conservateur-demande.png)

*L'administrateur, seul à décider : question posée, historique complet, actions de reprise ou de refus.*

![Récapitulatif d'activation](screenshots/07-activation.png)

*Récapitulatif d'activation : identifiant, droits, prochaines étapes. Aucun secret.*

![Aperçu de départ](screenshots/12-depart-apercu-continuite.png)

*Aperçu de départ en lecture seule : responsabilités sans titulaire, droits révoqués, calendrier, garanties.*

### Ce qui nous différencie

« On ferme les comptes, pas la continuité du travail. » À la clôture, les droits sont révoqués à l'heure exacte. Les responsabilités du partant (propositions, équipe, demandes) sont transférées avec confirmation, sinon placées en **file de reprise** pour les administrateurs, avec un **score de continuité**, des rappels de retard, une escalade déterministe (sans IA) et un **journal d'audit pseudonyme**. Le **LifePass** montre les 9 étapes du cycle de vie sur une seule frise.

---

## 3. Guide de test (10 minutes)

Guide détaillé avec dépannage : [`GUIDE-TEST.md`](GUIDE-TEST.md). Démonstration chronométrée : [`JURY-DEMO.md`](JURY-DEMO.md).

- **Dépôt :** <https://github.com/babe051/jour1-derinier_jour>
- **Version déployée :** aucune version publique à ce jour ; le portail se lance en local.
- **Prérequis :** Node.js 22, npm, Java, Firebase CLI. Mode émulateurs : aucune clé Firebase, données jetables.

```bash
npm install
npm run emulators            # terminal 1
# charger les règles sur l'espace de noms de l'application :
curl -X PUT "http://127.0.0.1:9000/.settings/rules.json?ns=demo-gardiens" \
  -H "Authorization: Bearer owner" --data-binary @database.rules.json
# terminal 2 (http://localhost:3100) :
FIREBASE_DATABASE_EMULATOR_HOST=127.0.0.1:9000 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
FIREBASE_PROJECT_ID=demo-gardiens GDF_DEMO_MODE=true NEXT_PUBLIC_GDF_DEMO_MODE=true npm run dev:emulated
# terminal 3 : administrateur + demandes d'exemple
FIREBASE_DATABASE_EMULATOR_HOST=127.0.0.1:9000 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
FIREBASE_PROJECT_ID=demo-gardiens GDF_DEMO_MODE=true NEXT_PUBLIC_USE_EMULATORS=true \
DEMO_CURATOR_PASSWORD='Demo-Curator-1234' npm run seed -- --with-sample
```

**Comptes.** Visiteur : aucun. Demandeur : à créer sur `/connexion?mode=creer`. Administrateur : `curator.demo@gardiens.test` / `Demo-Curator-1234` (émulateurs seulement). Responsable : à créer avec la même adresse e-mail que celle saisie dans la demande. Utiliser deux fenêtres indépendantes.

| # | Action | Résultat attendu |
|---|---|---|
| 1 | Ouvrir `localhost:3100`, survoler la frise (ou flèches du clavier). | L'année change : « documentée » avant 2026, « imaginée » après. Aucun compte requis. |
| 2 | Demandeur : créer un compte, remplir et envoyer la demande. | Suivi : **Envoyée**. |
| 3 | Administrateur : ouvrir la demande, « Commencer l'examen ». | Côté demandeur : **En cours**, sans recharger. |
| 4 | « Demander des informations », envoyer une question. | **En pause** + question visibles en direct. |
| 5 | Le demandeur répond. | L'administrateur voit la réponse. |
| 6 | « Reprendre », « Approuver », « Approuver et activer ». | **Validée** ; e-mail d'activation dans `/messagerie`. |
| 7 | Demandeur : « Récapitulatif d'activation », « Passeport ». | Identifiant, droits, prochaines étapes, aucun mot de passe ; LifePass. |
| 8 | « Mes contributions », « Nouvelle proposition ». | Brouillon créé ; source exigée pour un fait. |
| 9 | « Fin de mission », « Prévisualiser le départ ». | Aperçu en lecture seule, rien n'est écrit. |
| 10 | Choisir date et conservation, « Vérifier et programmer », « Programmer ma fin de mission ». | Départ programmé, rappels 7 j / 24 h, annulation possible. |
| 11 | Administrateur : « Membres & départs », « +7 jours », « Lancer le worker maintenant ». | Rapport du worker. Temps simulé : « Réinitialiser » ensuite. |
| 12 | Tout refaire au clavier ; fenêtre à 390 px. | Focus visible, menu mobile utilisable. |

![File des demandes (administrateur)](screenshots/05-conservateur-file.png)

*Vue administrateur : la file des demandes, mise à jour en direct.*

![Accueil mobile](screenshots/20-mobile-accueil.png) ![Menu mobile](screenshots/21-mobile-menu.png)

*Mobile (390 px) : accueil et menu replié.*

---

## 4. Qualité et conformité

### Accessibilité

- Audit axe-core (WCAG 2.0 à 2.2, niveaux A et AA) sur 46 combinaisons page × taille (23 pages, 1440 px et 390 px) : **0 violation** après correction d'une région de tableau défilante non focalisable.
- Focus clavier toujours visible (anneau vert vif réservé à cet usage), lien d'évitement, menu mobile utilisable au clavier (Échap pour fermer).
- États écrits en toutes lettres plus icône : jamais la couleur seule. Changements de statut annoncés (`aria-live`).
- `prefers-reduced-motion` respecté : animations coupées.
- **Non testé :** NVDA, VoiceOver, Orca. Nous ne revendiquons aucune conformité.

### Ergonomie

- Interface 2D simple, une action principale par écran, boutons d'au moins 48 px de haut.
- Navigation de section soulignée, filets de règle comme repères, une seule transition de page.
- Responsive vérifié à 1440 px et 390 px ; tableaux défilants focalisables.

### Sécurité et confidentialité

- **Le client lit, le serveur écrit** : règles Realtime Database sans écriture navigateur ; chaque décision est vérifiée côté serveur (acteur et état).
- Aucun mot de passe ni jeton dans les récapitulatifs ni les e-mails.
- Minimisation : adresse e-mail, nom d'affichage, contenu de la demande. Export des données, effacement après conservation, journal d'effacement non identifiant. Nous n'invoquons aucune obligation légale.

### Résultats des vérifications (4 décembre 2026)

| Contrôle | Résultat |
|---|---|
| Typage `tsc` | sans erreur |
| Lint `eslint` | 0 erreur, 1 avertissement existant (`VoiceReader`) |
| Tests unitaires | 69 / 69 réussis (6 fichiers) |
| Build de production | réussi |
| axe-core | 0 violation sur 46 combinaisons |
| Parcours complet (2 sessions, temps réel) | rejoué sous émulateurs : demande, examen, pause, reprise, activation, récapitulatif, passeport, aperçu de départ |
| Intégration sous émulateurs | 29 / 55 réussis ; plusieurs échecs viennent d'index absents sur l'espace de noms de l'émulateur, les autres n'ont pas été analysés |
| E2E Playwright | non rejoué pour ce rapport |

![Aide et accessibilité](screenshots/17-aide-accessibilite.png)

*Page « Aide et accessibilité » : raccourcis, lecteur vocal optionnel, déclaration honnête des limites.*

![Continuité et audit](screenshots/14-continuite-audit.png)

*Vue administrateur « Continuité » : score, file de reprise, journal d'audit pseudonyme.*

### Limites assumées

- **Temps simulé** en démonstration (décalage global, à réinitialiser) ; durées de conservation = choix de produit.
- **E-mail :** boîte intégrée au portail ; envoi SMTP exercé avec Gmail, réception non vérifiée.
- Exécution automatique à l'heure réelle : Cloud Function non déployée ; alternative locale `npm run worker:loop`.
- Aucune version déployée publiquement.

### Correspondance finale

Les six exigences sont réalisées. Les points 1 à 3 et l'aperçu de départ ont été rejoués après la refonte visuelle ; la programmation, les rappels et la clôture ont été prouvés sur le projet réel avant celle-ci (`CHALLENGE-REQUIREMENTS.md`). Une IA a servi d'assistant de conception et de développement ; elle n'est pas intégrée au portail.
