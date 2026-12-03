# Tests d'accessibilité — point 5 (clavier, lecteur d'écran, contrastes)

Mesures réalisées le 3 décembre 2026 sur le portail réel (serveur de dev Next.js branché sur le projet Firebase de production, sans émulateur), avec les comptes de test demandeur, attente, membre et conservateur. Les scripts d'audit sont hors dépôt (dossier de travail temporaire) ; ce document ne rapporte que ce qui a été mesuré.

## Outils

- axe-core (balises wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa + best-practice), injecté dans Chromium piloté par Playwright, fenêtre 1280x900.
- Trace clavier scriptée (Tab, Maj+Tab, Entrée, Échap) avec contrôle du contour de focus calculé.
- Lighthouse 13.7.0 (catégorie accessibilité, préréglage desktop), CLI, pages publiques puis pages connectées (Chromium lancé avec `--remote-debugging-port=9333`, connexion par l'interface, Lighthouse branché sur ce même navigateur avec `--disable-storage-reset`).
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

Élément « incomplete » d'axe sur le badge de notifications (non tranché par l'outil, pas une violation) : contraste mesuré par `getComputedStyle` sur le badge réel : texte `rgb(23, 22, 27)` sur fond `rgb(220, 189, 112)`, rapport 9,9:1 (seuil 4,5:1), police 12 px / graisse 700. Le contraste n'était donc pas en cause ; axe ne pouvait pas déterminer le fond à cause du pseudo-élément `::after` (soulignement) du lien de navigation actif. Correctif : soulignement remplacé par un `box-shadow` inset (`src/styles/portal.css`). Relance axe sur `/notifications` : demandeur 0 violation, 0 incomplete ; membre 0 violation, 0 incomplete (avant : 1 incomplete dans chaque cas).

Deuxième vague (dialogues et formulaires), 0 violation axe à chaque fois : confirmation de fin de mission (`/espace/depart`), « Programmer une clôture » et « Annuler la clôture » (`/conservateur/membres`), dialogue de pause avec erreur affichée, « Programmer une clôture » avec erreur affichée, formulaire `/demande` avec 5 erreurs affichées. Un « incomplete » de contraste subsiste sur le texte du dialogue « Programmer une clôture » (axe ne tranche pas à cause du voile du dialogue modal) ; mesure manuelle : texte `rgb(243, 235, 216)` sur fond `rgb(20, 20, 27)`, 15,4:1.

## Lighthouse accessibilité

- Pages publiques (`/`, `/devenir-gardien`, `/connexion`, `/aide`, `/passeport-temporel`, `/demande`) : score 100 sur chacune, mesuré après les premiers correctifs.
- Pages connectées (Chromium lancé à la main avec `--remote-debugging-port=9333`, session ouverte par le formulaire de connexion, Lighthouse 13.7.0 branché sur ce navigateur, `--disable-storage-reset`, préréglage desktop). Score d'accessibilité mesuré :

| Rôle | Page | Avant correctifs | Après correctifs |
| --- | --- | --- | --- |
| Demandeur | `/demande/suivi` | 100 | 100 (non relancé) |
| Demandeur | `/notifications` | 100 | 100 (relancé après la modification du lien actif) |
| Membre | `/espace` | 100 | 100 (non relancé) |
| Membre | `/espace/depart` | 100 | 100 (non relancé) |
| Membre | `/messagerie` | 100 | 100 (non relancé) |
| Membre | `/notifications` | 100 | 100 (non relancé) |
| Responsable | `/responsable` | 98 (`heading-order` : `h3` directement sous `h1`) | 96 (`list` : `<li role="status">` dans la liste, état de chargement), puis 100 |
| Conservateur | `/conservateur` | 100 | 100 (non relancé) |
| Conservateur | `/conservateur/membres` | 100 | 100 (non relancé) |
| Conservateur | `/conservateur/demandes/[id]` (2 demandes de test) | 100 (première tentative : `NO_FCP`, page non peinte, compilation du serveur de dev ; relancée et mesurée à 100) | 100 |

Remarque : la page `/messagerie` du demandeur n'a pas de score (le rôle n'a pas accès à cette page). Les 6 pages publiques restent à 100 (mesure antérieure, non relancée). Les scores de la colonne « après » marqués « non relancé » n'ont pas été remesurés après les modifications du lien actif de navigation et de la page responsable : ces modifications touchent l'en-tête commun, axe a été relancé sur `/notifications` (demandeur et membre) seulement.

## Clavier

Mesuré par script (Tab jusqu'à 90 arrêts par page) :
- Ordre de tabulation logique, aucun piège : le focus sort de la page à la fin du parcours (vers l'interface du navigateur), sur toutes les pages parcourues.
- Contour de focus visible (anneau vert + liseré sombre, `:focus-visible` global) sur tous les arrêts. Seule exception relevée : le bouton de l'overlay de développement Next.js (`nextjs-portal`), absent en production.
- Dialogues (8 testés) : ouverture à la touche Entrée, focus placé dans le dialogue (champ ou premier bouton), 14 Tab successifs sans quitter le dialogue, Échap ferme, focus restitué au bouton d'ouverture, `aria-labelledby` présent.
- Connexion, soumission vide : focus placé sur le premier champ invalide, `aria-invalid` posé. Mauvais identifiants : message « Adresse ou mot de passe incorrect. » dans une région `role="alert"`.
- Formulaire `/demande` au clavier seul, avec deux comptes neufs sans demande (plus-adresses de test) : 16 Tab jusqu'au bouton « Envoyer ma demande », Entrée sur formulaire vide : le focus va sur le premier champ invalide (« Nom d'affichage », `aria-invalid="true"`), 5 messages d'erreur en `role="alert"` plus une annonce assertive « Le formulaire contient des erreurs : corrigez les champs signalés. », axe 0 violation dans cet état. Remplissage au clavier seul (frappe, flèches dans les listes, Tab) puis Entrée sur le bouton : demande créée (`POST /api/requests` 200), redirection vers `/demande/suivi`. Une première tentative a montré la redirection après plus de 5 s (compilation à la demande du serveur de dev à la première visite de `/demande/suivi`) : à revérifier sur une build de production. Défaut mineur relevé et non corrigé : après un envoi réussi, l'annonce assertive d'erreurs précédente reste dans la région en direct.
- Dialogue de pause, clic réel sur « Mettre en pause » avec motif vide : le dialogue reste ouvert, message « Saisissez au moins 3 caractères. » dans un `role="alert"`, champ en `aria-invalid="true"` relié au message par `aria-describedby`, axe 0 violation. Avant correctif, le focus restait sur le bouton de confirmation ; après correctif, il passe sur le champ « Motif de la pause ». Même correctif sur « Programmer une clôture » (membres) et sur le motif de modération des contributions (ce dernier non rejoué). Échap ferme et le focus revient au bouton « Mettre en pause ».
- Dialogues ouverts en plus (Entrée sur le déclencheur) : « Confirmer la fin de votre mission » (focus sur « Modifier », piège de focus, Échap, retour sur « Vérifier et programmer »), « Programmer une clôture » (focus sur le champ date, 5 arrêts, retour sur « Programmer une clôture pour A11y Testeur »), « Annuler la clôture » (focus sur « Conserver la clôture », retour sur le bouton d'ouverture). Sur les trois, `dialog` modal (`:modal`) avec `aria-labelledby`, aucun arrêt de tabulation hors du dialogue (le cycle passe par l'interface du navigateur, la page derrière est inerte). Rien n'a été programmé ni annulé : fermeture par Échap uniquement.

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
- `src/app/responsable/page.tsx` : nom de la personne en `h2` (au lieu de `h3` sous le `h1`, Lighthouse `heading-order`) ; état de chargement : `role="status"` sur un `span` interne et non sur le `li` (Lighthouse `list`).
- `src/styles/portal.css` : soulignement du lien de navigation actif en `box-shadow` inset au lieu d'un pseudo-élément `::after` (le soulignement est désormais collé au bas du lien, 6 px plus bas qu'avant) ; supprime l'« incomplete » de contraste d'axe sur le badge.
- `src/app/conservateur/demandes/[id]/page.tsx`, `src/app/conservateur/membres/page.tsx`, `src/app/conservateur/contributions/page.tsx` : à la soumission invalide d'un dialogue, le focus passe sur le champ en erreur (avant : il restait sur le bouton de confirmation). Aucun changement de comportement ni d'API.

## Non testé (à ne pas déclarer comme fait)

- NVDA et VoiceOver : indisponibles sur cette machine. Non testés.
- Orca : installé, mais NON lancé (il aurait pris le contrôle de la session de bureau réelle et parlé à voix haute). Aucun test avec un vrai lecteur d'écran n'a eu lieu ; seul l'arbre d'accessibilité Playwright a servi d'approximation.
- Lighthouse : pages connectées non couvertes par la liste ci-dessus (`/espace/*` hors `/espace` et `/espace/depart`, `/conservateur/contributions`, etc.) ; un seul run par page, sans moyenne.
- Navigateurs autres que Chromium ; appareils mobiles réels ; mode contraste élevé / `forced-colors`.
- Contraste de tous les états de survol et de tous les états d'erreur dynamiques : axe couvre l'état affiché au moment du test seulement.
- Envoi réel du dialogue de fin de mission et de « Programmer une clôture » : seuls l'ouverture, la navigation et la fermeture ont été testées, pas la validation finale (pour ne pas modifier de données).
- Redirection après envoi de `/demande` mesurée sur le serveur de dev seulement (plus de 5 s à la première visite, à revérifier sur une build de production).
