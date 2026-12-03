# Intégration dans le musée (`defie-principal`)

Ce guide permet à un développeur de brancher le portail sur le musée sans connaître son architecture interne. Il repose sur l'inspection réelle du dépôt du musée (lecture seule).

## État constaté du musée

- Next.js 16.5 (App Router), React 19, TypeScript, CSS Modules plus un fichier global `src/styles/globals.css` (tokens de couleur, `*`, `html`, `body`, `a`, `button`, classes `.btn`, `.container`, `.sr-only`…), polices Spectral et Source Sans 3 chargées dans `src/app/layout.tsx`.
- **Aucune trace de Firebase** (ni dépendance, ni code) : pas d'authentification, pas de base de données, pas de code serveur applicatif.
- `src/app/layout.tsx` (racine) rend `SiteHeader`, `<main id="contenu">` et `SiteFooter` pour toutes les routes.
- Routes : `/`, `/plan`, `/chronologie`, `/visite`, `/carnet`, `/salle/[slug]`, `/piece/[slug]`, `/souvenir`. Navigation dans `src/components/ui/SiteHeader.tsx` (tableau `NAV`).
- Données : `src/data/collection.ts` (`SALLES` : `energie`, `sante`, `communication` ; `PIECES` avec `statut` `documente` ou `imagine`).
- `next.config.ts` : `images.unoptimized`, `transpilePackages: ["three"]`, pas de `basePath`, pas de `rewrites`. Alias `@/*` vers `./src/*`.
- Le musée utilise TypeScript `^7.0.2` ; le portail est développé avec `^6.0.3` (compatibilité non vérifiée : lancer `npm run typecheck` après intégration).

## Deux options

### Option A (recommandée) : déploiement indépendant + réécriture de route

Le portail reste une application Next.js autonome, construite avec `NEXT_PUBLIC_BASE_PATH=/guardians`. Le musée lui renvoie les requêtes `/guardians/*` par une réécriture (`rewrites`). Pour l'utilisateur, tout est sur le même domaine.

Pourquoi la recommander, d'après l'inspection du musée :

1. **Aucun Firebase côté musée** : le portail apporte `firebase`, `firebase-admin`, des routes API serveur, des règles et des fonctions. Les garder dans leur propre application évite d'imposer un runtime serveur Node (Admin SDK) et des secrets au musée, aujourd'hui sans back-end applicatif.
2. **Collisions CSS et de mise en page** : le portail embarque sa copie des tokens (`src/styles/museum.css`, issue de `globals.css`) et son propre en-tête et pied de page. Monté dans le musée, il serait enveloppé par le `SiteHeader`, `<main id="contenu">` et `SiteFooter` de la racine : double en-tête, deux `main`, styles globaux appliqués deux fois (risque d'accessibilité et de régressions visuelles).
3. **Collisions de modules** : les deux projets utilisent l'alias `@/` et possèdent tous deux `src/lib`, `src/components/ui`, `src/styles`. Copier le portail dans `src/` du musée écraserait ou mélangerait des fichiers ; il faudrait renommer tous les imports.
4. **Réversibilité** : désactiver la réécriture retire le portail sans toucher au reste du musée.
5. **Changements minimaux dans le musée** : une réécriture et un lien de navigation.

Limites : deux déploiements à exploiter ; la session Firebase n'est partagée avec le musée que si les deux utilisent le même nom d'application Firebase (voir « Authentification »).

### Option B : monter le module dans l'application du musée

Copier le code du portail dans le musée et exposer ses routes sous `app/guardians`. À réserver si une exploitation unique est imposée. Contraintes à traiter : conflit de layout racine (utiliser des groupes de routes avec deux layouts racines : `app/(musee)/layout.tsx` et `app/(portail)/layout.tsx`), conflit d'alias et de dossiers (placer le code dans `src/guardians/` et remplacer les imports `@/domain`, `@/server`, `@/lib`, `@/hooks`, `@/features`, `@/components`, `@/styles` par `@/guardians/...`), isolation du CSS, runtime Node pour `firebase-admin` et les routes API, ajout de dépendances.

## Option A : procédure

### 1. Construire et déployer le portail

```bash
NEXT_PUBLIC_BASE_PATH=/guardians \
NEXT_PUBLIC_MUSEUM_HOME_URL=/ \
NEXT_PUBLIC_USE_EMULATORS=false \
npm run build && npm start      # écoute sur le port 3100
```

`NEXT_PUBLIC_BASE_PATH` est lu à la construction : `basePath` de `next.config.ts`, préfixe des appels `api()` et des ressources `/_next`. Toutes les routes, y compris `/guardians/api/*`, sont donc sous `/guardians`.

### 2. Réécriture dans `defie-principal/next.config.ts`

```ts
import type { NextConfig } from "next";

const GARDIENS_ORIGIN = process.env.GARDIENS_ORIGIN ?? "http://localhost:3100";

const config: NextConfig = {
  reactStrictMode: true,
  images: { unoptimized: true },
  transpilePackages: ["three"],
  async rewrites() {
    return [
      { source: "/guardians", destination: `${GARDIENS_ORIGIN}/guardians` },
      { source: "/guardians/:path*", destination: `${GARDIENS_ORIGIN}/guardians/:path*` },
    ];
  },
};

export default config;
```

Variable à ajouter côté musée : `GARDIENS_ORIGIN` (URL interne du portail, sans slash final). Sur un hébergeur qui ne supporte pas les réécritures externes de Next.js, faire la même réécriture au niveau du reverse proxy (par exemple `location /guardians/ { proxy_pass http://gardiens:3100; }` avec transmission des en-têtes `Host` et `X-Forwarded-*`).

### 3. Entrée de navigation

Dans `src/components/ui/SiteHeader.tsx` du musée, ajouter une entrée. Utiliser une ancre native : la route est servie par une autre application, donc pas de navigation client ni de pré-chargement `next/link` (le pré-chargement demanderait une charge utile RSC à une autre application).

```tsx
const NAV = [
  { href: "/plan", label: "Explorer", match: ["/plan", "/salle", "/piece", "/souvenir"] },
  { href: "/chronologie", label: "Chronologie", match: ["/chronologie"] },
  { href: "/visite", label: "Visite guidée", match: ["/visite"] },
  { href: "/carnet", label: "Mon carnet", match: ["/carnet"] },
  { href: "/guardians", label: "Devenir Gardien", match: ["/guardians"], external: true },
];

// dans le rendu : si item.external, afficher <a href={item.href} ...> au lieu de <Link ...>
```

Le portail propose un lien « Retour au musée » qui pointe vers `NEXT_PUBLIC_MUSEUM_HOME_URL` (`/` en même origine).

### 4. Variables d'environnement

Côté **portail** (voir `.env.example`) :

| Variable | Valeur en intégration |
|---|---|
| `NEXT_PUBLIC_BASE_PATH` | `/guardians` (à la construction) |
| `NEXT_PUBLIC_MUSEUM_HOME_URL` | `/` (même origine) ou l'URL publique du musée |
| `NEXT_PUBLIC_FIREBASE_*` | Configuration web du projet Firebase partagé |
| `NEXT_PUBLIC_USE_EMULATORS` | `false` |
| `NEXT_PUBLIC_GDF_DEMO_MODE` | `false` (contrôles de démonstration masqués) |
| `FIREBASE_PROJECT_ID` + compte de service (`GOOGLE_APPLICATION_CREDENTIALS` ou `FIREBASE_SERVICE_ACCOUNT_JSON`) | Serveur uniquement |
| `GDF_ACCOUNT_OWNERSHIP` | `shared` si l'identité est celle du musée (défaut), `exclusive` sinon |
| `GDF_DEMO_MODE` | `false` en production (de toute façon sans effet hors émulateur) |
| `WORKER_SECRET` | Secret long aléatoire |

Côté **musée** : `GARDIENS_ORIGIN` seulement.

### 5. Initialisation Firebase

Le portail initialise Firebase dans `src/lib/firebase-client.ts` avec une **application nommée `gardiens`** (`initializeApp(config, "gardiens")`) : aucun conflit avec une instance par défaut que le musée créerait plus tard. Si le musée ajoute Firebase, il peut utiliser l'application par défaut sans changer le portail.

```ts
// côté musée, plus tard : application par défaut, mêmes valeurs NEXT_PUBLIC_FIREBASE_*
import { initializeApp } from "firebase/app";
export const museumApp = initializeApp({ /* config web du projet partagé */ });
```

### 6. Authentification

- **Même origine (option A avec réécriture)** : navigateur, domaine et stockage (IndexedDB) sont communs. Par défaut, le SDK Firebase clé la persistance de l'authentification sur la clé d'API **et le nom de l'application** : une application nommée `gardiens` et l'application par défaut du musée ne partagent donc pas automatiquement la session. Pour partager l'identité, faire utiliser le même nom d'application aux deux côtés (par exemple initialiser aussi l'application `gardiens` dans le musée, ou modifier `APP_NAME` dans `src/lib/firebase-client.ts`). À vérifier lors de l'intégration (non testé ici).
- **Domaines séparés** : chaque origine a sa propre session ; l'utilisateur se connecte dans le portail. Ajouter le domaine du portail aux « Domaines autorisés » de Firebase Authentication. **Ne jamais transmettre de jeton dans une URL** (paramètre, fragment) : le lien du musée vers le portail est un simple lien.
- Le portail ne fait confiance à aucun rôle venant du navigateur : les rôles viennent des documents `gdf_staff` et `gdf_memberships` (voir `docs/ARCHITECTURE.md`).
- Dans l'option A, l'identité Firebase du musée et celle du portail sont le même projet : `GDF_ACCOUNT_OWNERSHIP=shared` empêche le portail de désactiver un compte utilisé par le musée à la clôture.

### 7. Règles de sécurité Firestore

Le musée n'a pas de règles. Utiliser `firestore.rules` du portail telles quelles. Si le musée en ajoute un jour, **un seul fichier de règles est actif par projet** : fusionner en copiant le bloc du portail dans le même `match /databases/{database}/documents { ... }`, et renommer les fonctions auxiliaires pour éviter toute collision (`signedIn`, `permanent`, `isOwner`, `isStaff` deviennent `gdfSignedIn`, `gdfPermanent`, `gdfIsOwner`, `gdfIsStaff`). Le bloc ne contient que des chemins `gdf_*` : il ne touche à aucune collection du musée. Les tests `tests/emulator/rules.test.ts` valident le bloc isolé ; relancer `npm run test:emulator` après fusion.

### 8. Index

Fusionner le tableau `indexes` de `firestore.indexes.json` du portail dans le fichier du projet (il ne cible que des collections `gdf_*` et le groupe `events`), puis `firebase deploy --only firestore:indexes`.

### 9. Cloud Functions

Le worker planifié se trouve dans `functions/` (codebase `gardiens`, fonction `gardiensWorker`, toutes les 5 minutes, région `europe-west1`). Son code est empaqueté par `functions/build.mjs` (esbuild) depuis `../src` : **il doit rester dans le dépôt du portail**. Déploiement depuis le portail :

```bash
npm run build:functions
npx firebase deploy --only functions:gardiens --project <projet>
```

Alternative sans fonction : appeler `POST https://<domaine>/guardians/api/worker/tick` avec l'en-tête `x-worker-secret` par Cloud Scheduler ou un cron.

Si le musée devait un jour déployer ses propres fonctions, ajouter dans son `firebase.json` une entrée `functions` avec un `codebase` différent (`gardiens` est pris).

### 10. Données du musée (adaptateurs)

Les contrats sont dans `src/integration/contracts.ts` (types uniquement), les implémentations autonomes dans `src/integration/standalone.ts` (`standaloneAdapters`), et le point d'entrée public réexportant composants, domaine et adaptateurs dans `src/index.ts`. Contrats : `AuthenticationAdapter`, `CollectionsAdapter`, `MuseumNavigationAdapter`, `MuseumEventsAdapter`, `ContributionAdapter`, regroupés dans `PortalAdapters`.

Le portail connaît les collections par leurs **slugs**, alignés sur `SALLES` du musée (`energie`, `sante`, `communication`). En autonome, `CollectionsAdapter.list()` renvoie `DEMO_COLLECTIONS` ; côté serveur, `isKnownCollection` (`src/domain/collections.ts`) valide les slugs. Deux flux :

1. **Musée vers portail (liste des collections)** : fournir une `CollectionsAdapter` alimentée par `SALLES`. Contrat : `{ slug: string; title: string; summary: string }[]`.

```ts
// côté musée
import { SALLES } from "@/data/collection";
export const collectionsForPortal = SALLES.map((s) => ({ slug: s.slug, title: s.titre, summary: s.accroche }));
```

2. **Portail vers musée (contributions approuvées)** : `GET /guardians/api/export/contributions` (jeton de conservateur) renvoie `{ version: 1, generatedAt, items: ApprovedContribution[] }` sans donnée personnelle (alias d'accréditation, pas d'`uid`). Mapping vers le vocabulaire du musée : `kind: "historical"` correspond à `statut: "documente"` (sources obligatoires), `kind: "speculative"` à `statut: "imagine"` (le musée doit afficher « Scénario imaginé »). Une approbation ne publie pas automatiquement : l'intégration dans les salles reste décidée par l'équipe.

Points à traiter à l'intégration (travail restant, non automatisé) :

- Le serveur valide les collections avec `DEMO_COLLECTIONS` : tant que cette liste n'est pas alimentée par le musée, seules ses valeurs sont acceptées (les trois salles du musée y figurent, plus deux salles marquées « démo »).
- `standaloneNavigation.roomUrl` construit `<musée>/salles/<slug>`, alors que le musée expose `/salle/<slug>` : fournir une `MuseumNavigationAdapter` correcte (`/salle/${slug}`) ou corriger ce gabarit.
- Les pages du portail utilisent directement `MUSEUM_HOME_URL` et `DEMO_COLLECTIONS` ; les adaptateurs sont les points d'extension prévus, mais ne sont pas encore tous consommés par les pages (à vérifier au moment de l'intégration).

### 11. Design : tokens

`src/styles/museum.css` du portail est une copie du système visuel du musée (`globals.css` : mêmes variables `--night-*`, `--sand-*`, `--brass-*`, `--lime-404`, mêmes polices). En option A le portail garde sa copie : aucune coordination à chaque changement visuel, mais **les modifications de tokens du musée doivent être reportées à la main dans `museum.css`** pour garder la cohérence. En option B, supprimer la copie et réutiliser `globals.css`, en fournissant seulement `portal.css`.

### 12. Événements d'exploration (optionnel)

Le portail inclut un **Passeport temporel** (page `/guardians/passeport-temporel`), stocké uniquement dans le navigateur (`localStorage`, clé `gdf:passport:v1`) : salles visitées, œuvres vues, visite guidée terminée. Il est alimenté par un événement DOM que le musée émet (contrat dans `src/features/museum-passport/events.ts`, écouteur dans `src/integration/standalone.ts`). Les identifiants de salle reconnus sont `energie`, `sante`, `communication`. Sans émission côté musée, le passeport reste vide. Même origine requise (option A avec réécriture) : le `localStorage` n'est pas partagé entre origines.

```ts
// côté musée (par exemple src/lib/museum-events.ts)
export function emitMuseumEvent(type: "room_entered" | "exhibit_viewed" | "guided_tour_completed", id: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("museum:event", { detail: { type, id, at: Date.now() } }));
}

// exemples d'appel
// emitMuseumEvent("room_entered", "energie");                       // à l'ouverture de /salle/energie
// emitMuseumEvent("exhibit_viewed", "centrale-nouakchott-2013");    // à l'ouverture de /piece/<slug>
// emitMuseumEvent("guided_tour_completed", "visite-guidee");        // à la fin de /visite
```

Le passeport est un complément optionnel : il ne remplace pas le suivi de la demande d'accréditation (exigence 2).

### 13. Changements minimaux dans le musée

1. `next.config.ts` : fonction `rewrites` (voir étape 2).
2. `SiteHeader.tsx` : une entrée de navigation (étape 3).
3. Variable d'environnement `GARDIENS_ORIGIN`.
4. (Optionnel) émission d'événements et liste des collections (étapes 10 et 12).

Rien d'autre : aucune dépendance, aucun layout, aucune règle de style modifié.

### 14. Tests d'intégration

Manuels (aucun test automatisé d'intégration n'existe) :

1. `GET /guardians` renvoie la page d'accueil du portail, avec les feuilles de style et scripts chargés depuis `/guardians/_next/...` (onglet Réseau sans 404).
2. Le lien « Devenir Gardien » du musée ouvre le portail ; « Retour au musée » ramène à `/`.
3. Inscription, dépôt d'une demande, puis décision par un conservateur dans un second profil : le statut change en direct (appels `/guardians/api/*` en 200).
4. Rechargement profond sur `/guardians/demande/suivi` : pas de 404.
5. Les pages du musée (`/plan`, `/visite`, `/carnet`) sont inchangées.
6. Côté portail : `npm run test:all` et `npm run test:e2e` après toute fusion de règles ou d'index.

### 15. Retour arrière

Option A : retirer `rewrites` et l'entrée de navigation du musée, redéployer. Le portail et ses données `gdf_*` ne sont pas touchés ; les règles et index peuvent rester (inoffensifs). Pour supprimer aussi les données : supprimer les collections `gdf_*` dans la console Firestore et retirer la fonction (`firebase functions:delete gardiensWorker --codebase gardiens`).

## Option B : récapitulatif de la copie

Fichiers à importer (à placer sous `src/guardians/`) : `src/domain`, `src/server`, `src/lib`, `src/hooks`, `src/features`, `src/components`, `src/styles/portal.css` (et `museum.css` uniquement si le musée ne fournit pas déjà ces tokens), `src/integration` (contrats d'adaptation), `src/index.ts` (point d'entrée public). Pages et API : `src/app/*` du portail vers `src/app/(portail)/guardians/` et `src/app/api/*` vers `src/app/(portail)/guardians/api/`, avec `basePath` non défini (le segment `guardians` est porté par l'arborescence). Dépendances à ajouter au musée : `firebase`, `firebase-admin`, `zod` ; en développement : `firebase-tools`, `vitest`, `@firebase/rules-unit-testing`, `tsx`, `esbuild`. Ajouter `serverExternalPackages: ["firebase-admin"]` à `next.config.ts`. Reporter les en-têtes de sécurité de `next.config.ts` du portail. Les étapes 4 à 9 (variables, Firebase, authentification, règles, index, fonctions) sont identiques. Le retour arrière consiste à supprimer le dossier et les dépendances.

Cette option n'a pas été expérimentée : elle est décrite pour information.
