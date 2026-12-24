# TrickTrack

PWA de suivi de régularité en skate (score /10 par trick × position). 100 % locale (IndexedDB), hors ligne.

```bash
npm install
npm run dev        # développement
npm test           # tests Vitest (règles de score/statut, export/import)
npm run test:e2e   # parcours complets dans WebKit (une fois : npx playwright install webkit)
npm run test:swift # contrat Swift ↔ TypeScript (macOS)
npm run build      # build de production dans dist/
npm run preview -- --host   # servir le build sur le réseau local
```

**Règles modifiables** : `src/rules.ts` (score, statuts, ceintures, échauffement). Les calculs sont dans `src/stats.ts` (aucun score n'est stocké).

**Organisation** (vocabulaire dans [GLOSSARY.md](GLOSSARY.md)) :
- `src/stats.ts` : dérivations pures (score, statut, vue de couple, bilan de session, médailles, échauffement).
- `src/session.ts` : la session en direct (cycle de vie, échauffement, « bosser ce couple ») et sa vue.
- `src/focus.ts` : les règles « À bosser ».
- `src/spotPhotos.ts` : photos de spots (réduites sur le téléphone, table `spotPhotos`) et partage d'un spot (photos, note, lien Plans) via la feuille de partage ; écran dans `components/SpotPhotos.tsx`.
- `src/plateau.ts` : les plateaux (« Tu stagnes sur ») et leurs pistes (trick plus simple, meilleur spot, filmer).
- `src/skateGame.ts` : Game of S.K.A.T.E. hors ligne (2 à 4 joueurs, un téléphone) ; partie en mémoire, aucune tentative créée. Écran `#/skate`.
- `src/recap.ts` : bilan du mois (pur, testé) ; `src/recapImage.ts` dessine l'image 1080×1350 ; `src/shareImage.ts` la partage (feuille iOS / Web Share / téléchargement). Écran `#/recap[/AAAA-MM]`.
- `src/path.ts` : le parcours de progression (tricks prérequis, étapes faites / débloquées / verrouillées, prochains tricks). Écran `#/path`.
- `src/clipCompare.ts` : logique pure de la comparaison de deux clips (ordre, choix par défaut, frise commune, image par image) ; `src/components/ClipCompare.tsx` les lit ensemble ; écran `#/compare/<trickId>/<position>`.
- `src/liveTaps.ts` : taps de l'écran verrouillé / de la montre → tentatives de leur session, même terminée (pur, testé) ; `src/liveActivity.ts` : pont vers l'activité en direct (plugin natif LiveSession), monté une fois dans `App.tsx`.
- `src/watchTaps.ts` : annulations venues de l'Apple Watch (entrées `undoes` de la file de taps → tentatives à supprimer). App montre : `ios/App/TrickTrackWatch` (SwiftUI, watchOS 10), relais iPhone `ios/App/App/WatchRelay.swift`, protocole `ios/App/Shared/WatchProtocol.swift`.
- `src/tips.ts` + `src/components/TipJar.tsx` : pourboires facultatifs (StoreKit 2, plugin natif TipJar ; produits de test dans `ios/App/TrickTrack.storekit`).
- `src/actions.ts` : les autres écritures (répertoire, clips, sauvegarde). Reçoit la base, comme `src/backup.ts`.
- `src/backup.ts` : export / import. `src/backupRows.ts` vérifie chaque ligne d'un fichier avant qu'il ne remplace les données ; une copie de sécurité (table `safety`) permet de revenir en arrière. `src/components/CrashScreen.tsx` : écran de secours si l'affichage plante.
- `contract/live-session.json` : exemples échangés entre TypeScript et Swift, relus par `src/contract.test.ts` et `ios/App/Shared/Tests`. Types côté Swift : `ios/App/Shared/LiveSessionWire.swift`.
- `src/device.ts` : tout l'état local de l'appareil (adapter localStorage, ou mémoire en test).
- `src/hooks.ts` : lectures réactives. Les écrans n'écrivent jamais directement en base.

**Sur téléphone** : le service worker exige HTTPS (ou `localhost`). Déployer `dist/` sur un hébergement
statique (Netlify, Vercel, GitHub Pages, Cloudflare Pages…), ouvrir l'URL puis « Ajouter à l'écran d'accueil ».
Après le premier chargement, tout fonctionne en mode avion.

**DA** : « Violet Ink », reprise du projet bitwise (`../bitwise`, DA 20) — tokens dans `src/index.css`.

**Migrations** : schéma Dexie versionné dans `src/db.ts`. La v2 (ceintures) ajoute `belt` par nom et les
nouveaux tricks sans doublon, sans toucher aux tentatives ni aux sessions (`src/migration.test.ts`).

## App iOS (Capacitor)

```bash
npm run ios        # tests + build + installation sur l'iPhone branché et déverrouillé
npm run ios:open   # ouvrir le projet dans Xcode
```

Bundle `com.moha.tricktrack`, équipe de signature `S7U7G682KP` (la même que bitwise).
En natif : vibrations iOS (plugin Haptics), export JSON par la feuille de partage, pas de service worker
(les fichiers sont embarqués dans l'app). Les données restent dans le conteneur de l'app.

## Crédits

Progression des tricks inspirée de *The Ultimate Trick Guide · Level 1 Foundations* (Braille Skateboarding). TrickTrack n'est pas affilié à Braille.

## Licence

MIT © 2026 Mohamed Bekheira. Voir [LICENSE](LICENSE).
