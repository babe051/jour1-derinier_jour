# Accessibilité

Ce document décrit les décisions d'accessibilité du portail, ce qui a été mesuré et ce qui reste à vérifier. **Il ne revendique pas de conformité WCAG** : l'accessibilité d'un parcours se démontre par des tests avec des personnes et des technologies d'assistance, que cette équipe n'a pas menés de façon exhaustive.

## Décisions de conception

- **Interface 2D, standard et sémantique** : HTML natif (`header`, `nav`, `main`, `section`, `table` avec `caption` et `scope`, `dialog`, `ol`), pas de canevas ni de 3D dans le portail. Le musée 3D peut être riche ; le parcours administratif (demande, suivi, départ) doit rester utilisable par toutes et tous.
- **Langue** : `<html lang="fr">`, contenu rédigé en français.
- **Une seule langue d'interface, aucun système d'internationalisation ajouté** (le musée n'en a pas).
- **Un titre `h1` par page**, hiérarchie de titres respectée, régions nommées par `aria-labelledby`.
- **L'information n'est jamais portée par la couleur seule** : la frise de suivi (`src/components/ui/Timeline.tsx`) écrit l'état en toutes lettres (« terminée », « étape en cours », « en pause », « refusée », « à venir ») et utilise une icône distincte par état ; le vert vif est réservé à la sélection et au focus, jamais au sens (`museum.css`).
- **Formulaires** (`src/components/ui/Field.tsx`) : chaque champ a un `label` lié, une aide et une erreur reliées par `aria-describedby`, `aria-invalid` sur erreur ; erreurs de serveur en français lisible ; le centre d'aide indique que l'envoi invalide place le focus sur le premier champ à corriger.
- **Changements de statut accessibles** : le statut d'une demande est mis à jour en direct (Realtime Database) et annoncé aux lecteurs d'écran par deux régions vivantes globales (`role="status"` poli et `role="alert"` assertif, `src/features/shared/Announcer.tsx`, qui évite les annonces consécutives identiques). Un indicateur textuel (« Suivi en direct actif », « Hors ligne : reconnexion en cours… », « Suivi en direct interrompu ») signale l'état de la connexion temps réel.
- **Pas de limite de temps** sur les formulaires ni de contenu clignotant.
- **Aide intégrée** : page `/aide` (clavier, lecteurs d'écran, affichage, cycle de la demande, données personnelles).
- **Lecteur vocal optionnel** (`src/features/voice/VoiceReader.tsx`, Web Speech API) : jamais lancé automatiquement, présenté comme complément aux lecteurs d'écran. Sa qualité dépend du navigateur et des voix installées ; il n'est pas un substitut.

## Navigation au clavier

- Lien d'évitement « Aller au contenu » en premier élément focalisable (`.skip-link`, `#contenu`).
- Anneau de focus visible sur tout élément (`:focus-visible` : contour sombre de 2 px plus halo vert vif de 5 px, visible sur fond sombre et sur papier).
- Dialogues basés sur l'élément natif `<dialog>` (`src/components/ui/Dialog.tsx`) : focus piégé par le navigateur en mode modal, `Échap` ferme, focus restitué à l'élément déclencheur.
- Ordre de tabulation = ordre du DOM ; aucun `tabindex` positif prévu.
- Cibles tactiles : hauteur minimale de 44 px prévue pour les liens d'en-tête (`.gh__link`) et le lien de marque ; les autres cibles n'ont pas été mesurées.

## Lecteurs d'écran

- Régions vivantes globales (voir ci-dessus) ; `role="alert"` pour les erreurs, `role="status"` pour les confirmations.
- États de chargement et de vérification d'accès annoncés (`role="status"` dans `Guard`).
- Frise : liste ordonnée avec `aria-label`, étape courante marquée `aria-current="step"`.
- Tableaux de données avec légende (`caption`) et en-têtes de colonnes (`scope="col"`).
- Pages de navigation : `aria-current="page"` sur le lien actif de l'en-tête.

## Contraste

Valeurs calculées à partir des variables de `src/styles/museum.css` (formule WCAG 2.x du rapport de luminance relative). Ce sont des calculs sur les couleurs de base, pas un audit de tous les états de l'interface.

| Paire | Rapport |
|---|---|
| `--text` (#f3ebd8) sur `--bg` (#0b0b0f) | 16,54 : 1 |
| `--text-dim` (#c4bba5) sur `--bg` | 10,29 : 1 |
| `--text-dim` sur `--surface` (#14141b) | 9,6 : 1 |
| `--text-faint` (#968e7b) sur `--bg` | 6,04 : 1 |
| `--text-faint` sur `--surface` | 5,63 : 1 |
| Bouton principal : `--ink` (#17161b) sur `--brass-300` (#dcbd70) | 9,9 : 1 |
| Focus `--lime-404` (#bef264) sur `--bg` | 15,04 : 1 |
| `--ink` sur `--ivory` (papier) | 15,15 : 1 |
| `--ink-soft` (#4a4739) sur `--paper` (#ebe1c9) | 7,17 : 1 |

## Mouvement réduit

`museum.css` neutralise animations, transitions et défilement animé sous `prefers-reduced-motion: reduce` (durées quasi nulles, `scroll-behavior: auto`, éléments révélés sans mouvement). `portal.css` ne définit ses animations que sous `prefers-reduced-motion: no-preference`.

## Résultats des tests

> Section à compléter uniquement avec des résultats vérifiés. Ne rien inscrire d'estimé.

| Contrôle | Résultat | Date et outil |
|---|---|---|
| Calcul des rapports de contraste des tokens | Voir tableau ci-dessus | Calcul par script à partir de `museum.css` |
| Test unitaire : la frise distingue les états autrement que par la couleur | Existe : `tests/unit/domain.test.ts`, cas « construit une frise avec états distincts (pas seulement la couleur) » (vérifie les états de données, pas le rendu) | `npm test` |
| Test unitaire du découpage du texte pour le lecteur vocal | Existe : `tests/unit/voice.test.ts` (2 cas ; ne teste pas la restitution audio) | `npm test` |
| Audit automatisé axe (`@axe-core/playwright`) | **Non renseigné : à exécuter.** La dépendance est installée et `playwright.config.ts` existe, mais le dossier `tests/e2e` ne contient aucun test à la date de rédaction | à compléter |
| Navigation clavier de bout en bout (demande, suivi, départ, curateur) | **Non renseigné : à vérifier manuellement** | à compléter |
| Lecteur d'écran (NVDA, Orca, VoiceOver) | **Non renseigné : non testé** | à compléter |
| Zoom 200 % et reflux à 320 px | **Non renseigné : non testé** | à compléter |
| Mode contraste élevé du système (`forced-colors`) | **Non renseigné : non testé** (aucune règle `forced-colors` dans les feuilles de style) | à compléter |

## Limites restantes

- Aucun audit automatisé ni manuel avec technologies d'assistance n'est consigné ci-dessus : l'absence de résultat n'est pas une preuve de conformité.
- Le thème est uniquement sombre (`color-scheme: dark`) ; aucun thème clair n'est proposé.
- Le lecteur vocal dépend du navigateur (Web Speech API) et peut être indisponible.
- Les cibles tactiles autres que l'en-tête n'ont pas été mesurées (objectif : 44 px).
- Les annonces de lecteur d'écran ont été conçues pour limiter les doublons mais n'ont pas été validées avec des lecteurs réels.
- La page de suivi dépend d'une connexion temps réel ; hors ligne, un message textuel l'indique mais les données affichées peuvent être en retard.
- Le contenu fourni par les utilisateurs (motivations, contributions) n'est pas relu pour sa lisibilité.
