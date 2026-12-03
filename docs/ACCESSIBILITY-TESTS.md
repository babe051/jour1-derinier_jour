# Tests d'accessibilité — point 5 (clavier, lecteur d'écran, contrastes)

Mesures réalisées le 3 décembre 2026 sur le portail réel (serveur de dev Next.js branché sur le projet Firebase de production, sans émulateur), avec les comptes de test demandeur, attente, membre et conservateur. Les scripts d'audit sont hors dépôt (dossier de travail temporaire) ; ce document ne rapporte que ce qui a été mesuré.

## Outils

- axe-core (balises wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa + best-practice), injecté dans Chromium piloté par Playwright, fenêtre 1280x900.
- Trace clavier scriptée (Tab, Maj+Tab, Entrée, Échap) avec contrôle du contour de focus calculé.
- Lighthouse 13.7.0 (catégorie accessibilité), CLI, pages publiques uniquement.
- Arbre d'accessibilité Playwright (`ariaSnapshot`) : APPROXIMATION de ce que lit un lecteur d'écran, pas un test de lecteur d'écran.
- Zoom : fenêtre 640x512 et facteur d'échelle 2 (équivalent zoom 200 %).

## Résultats axe par page

Avant correctifs, une violation sur chaque page (35 pages/rôles) : `label-content-name-mismatch` sur le lien de marque de l'en-tête (le nom accessible ne contenait pas le texte visible). Après correctifs : 0 violation sur les 35 pages/rôles testés.

Pages (après = 0 violation partout) :
- Anonyme : `/`, `/devenir-gardien`, `/connexion`, `/demande`, `/aide`, `/passeport-temporel`.
- Demandeur : `/`, `/demande`, `/demande/suivi`, `/aide`, `/notifications`, `/passeport-temporel`.
- Attente : `/demande/suivi`, `/notifications`, `/aide`.
- Membre : `/messagerie`, `/responsable`, `/espace`, `/espace/activation`, `/espace/parcours`, `/espace/passeport`, `/espace/profil`, `/espace/contributions`, `/espace/contributions/nouvelle`, `/espace/depart`, `/notifications`, `/passeport-temporel`.
- Conservateur : `/messagerie`, `/conservateur`, `/conservateur/membres`, `/conservateur/contributions`, `/conservateur/demandes/[id]` (3 demandes), `/notifications`.

Dialogues ouverts au clavier, axe lancé avec le dialogue ouvert : 0 violation (pause, demande d'informations, approbation, refus, annulation de clôture, examen d'une contribution, annulation de départ, réinitialisation du passeport).

Éléments « incomplete » restants d'axe (non tranchés par l'outil, pas des violations) : un calcul de contraste sur le badge de notifications (fond non déterminable à cause d'un pseudo-élément ; contraste calculé à la main ≈ 10:1, jetons `--brass-300` sur `--ink`). Une relance après correctif sur cet élément n'a pas pu être menée à terme (processus interrompu) : le correctif (badge `aria-hidden` + texte masqué visuellement) est en place mais son effet sur ce « incomplete » n'est pas re-mesuré.

## Lighthouse accessibilité

- Pages publiques (`/`, `/devenir-gardien`, `/connexion`, `/aide`, `/passeport-temporel`, `/demande`) : score 100 sur chacune, mesuré après les premiers correctifs.
- Pages authentifiées : Lighthouse NON exécuté (la tentative de pilotage d'un Chrome connecté par port de débogage a échoué par délai dépassé). Pour ces pages, seul axe fait foi.

## Clavier

Mesuré par script (Tab jusqu'à 90 arrêts par page) :
- Ordre de tabulation logique, aucun piège : le focus sort de la page à la fin du parcours (vers l'interface du navigateur), sur toutes les pages parcourues.
- Contour de focus visible (anneau vert + liseré sombre, `:focus-visible` global) sur tous les arrêts. Seule exception relevée : le bouton de l'overlay de développement Next.js (`nextjs-portal`), absent en production.
- Dialogues (8 testés) : ouverture à la touche Entrée, focus placé dans le dialogue (champ ou premier bouton), 14 Tab successifs sans quitter le dialogue, Échap ferme, focus restitué au bouton d'ouverture, `aria-labelledby` présent.
- Connexion, soumission vide : focus placé sur le premier champ invalide, `aria-invalid` posé. Mauvais identifiants : message « Adresse ou mot de passe incorrect. » dans une région `role="alert"`.
- Flux demandeur et suivi : vérifié à la trace clavier. Soumission vide du formulaire `/demande` : non concluant (le compte demandeur a déjà une demande, le formulaire n'était pas présenté) ; ce formulaire est en cours de modification par un autre agent.
- Nuance : la soumission vide du dialogue de pause n'a pas été validée correctement (mon script pressait Entrée dans le textarea, ce qui n'envoie pas le formulaire). Le correctif `role="alert"` sur les erreurs de champ couvre ce cas, mais il n'a pas été rejoué au clavier.

## Lecteur d'écran (approximation)

- Arbre d'accessibilité de `/demande/suivi` relevé : un seul h1, h2 par section, h3 pour les étapes, listes nommées, pastille de statut avec texte (« En pause (étape : En pause) »), icônes `aria-hidden`.
- Titres : un seul h1 par page et aucun saut de niveau sur toutes les pages testées (mesure par script).
- Annonces en direct PROUVÉES sur le suivi : un conservateur a changé le statut d'une demande de test, la page de suivi du demandeur a reçu dans une région `role="alert"` « Statut de votre demande mis à jour : En cours d'examen », puis des annonces `role="status"` pour la notification et l'e-mail. Le focus n'est pas volé. Le statut a ensuite été remis à l'état initial (« En attente de décision »).
- Statut jamais transmis par la couleur seule : chaque pastille porte icône + texte (`RequestChip`, `Chip`).

## Zoom 200 %

- Fenêtre 640x512 : avant, débordement horizontal du document sur `/conservateur` et `/conservateur/contributions` (un élément `sr-only` placé dans un tableau échappait au conteneur à défilement). Après correctif : aucun défilement horizontal sur aucune des pages testées.
- Facteur d'échelle 2 à 1280x900 : aucun foyer masqué par l'en-tête collant (sur `/espace`, `/espace/contributions/nouvelle`, `/espace/depart`).
- À 640x512 l'en-tête collant occupait 162 px sur 512 : il n'est désormais plus collant sous 700 px de large ou 600 px de haut. Ce dernier correctif a été vérifié seulement par la relance axe, pas par une nouvelle mesure de hauteur.

## Correctifs appliqués

- `src/components/SiteHeader.tsx` : lien de marque sans `aria-label` divergent (texte masqué visuellement pour « accueil du portail ») ; badges de notifications et de messagerie : `aria-label` sur un `span` (interdit) remplacé par texte masqué visuellement.
- `src/components/ui/Field.tsx` : message d'erreur de champ en `role="alert"` (annoncé à l'apparition).
- `src/styles/portal.css` : `.table-wrap` positionné (supprime le débordement à 200 %), en-tête non collant en petite fenêtre, pictogramme d'erreur avec texte alternatif vide.
- `src/app/demande/suivi/page.tsx` : référence de demande, `aria-label` sur `<code>` (non supporté) remplacé par texte masqué visuellement.

## Non testé (à ne pas déclarer comme fait)

- NVDA et VoiceOver : indisponibles sur cette machine. Non testés.
- Orca : installé, mais NON lancé (il aurait pris le contrôle de la session de bureau réelle et parlé à voix haute). Aucun test avec un vrai lecteur d'écran n'a eu lieu ; seul l'arbre d'accessibilité Playwright a servi d'approximation.
- Lighthouse sur les pages authentifiées (voir plus haut).
- Navigateurs autres que Chromium ; appareils mobiles réels ; mode contraste élevé / `forced-colors`.
- Contraste de tous les états de survol et de tous les états d'erreur dynamiques : axe couvre l'état affiché au moment du test seulement.
- Dialogue de confirmation de fin de mission (`/espace/depart`) et dialogue « Programmer une clôture » : non ouverts (le premier exige un formulaire complet, le second n'avait aucun bouton disponible sur les données de test).
- Parcours de bout en bout avec envoi réel du formulaire de demande au clavier.
