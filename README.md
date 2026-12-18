# TrickTrack

PWA de suivi de régularité en skate (score /10 par trick × position). 100 % locale (IndexedDB), hors ligne.

```bash
npm install
npm run dev        # développement
npm test           # tests Vitest (règles de score/statut, export/import)
npm run build      # build de production dans dist/
npm run preview -- --host   # servir le build sur le réseau local
```

**Règles modifiables** : `src/rules.ts` (score, statuts, ceintures, échauffement). Les calculs sont dans `src/stats.ts` (aucun score n'est stocké).

**Organisation** (vocabulaire dans [GLOSSARY.md](GLOSSARY.md)) :
- `src/stats.ts` : dérivations pures (score, statut, vue de couple, bilan de session, médailles, échauffement).
- `src/session.ts` : la session en direct (cycle de vie, échauffement, « bosser ce couple ») et sa vue.
- `src/focus.ts` : les règles « À bosser ».
- `src/actions.ts` : les autres écritures (répertoire, clips, sauvegarde). Reçoit la base, comme `src/backup.ts`.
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
