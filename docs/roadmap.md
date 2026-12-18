# Feuille de route

TrickTrack reste **gratuit et open source (MIT)**. Un **pourboire** facultatif permet de soutenir le projet.
Aucune donnée ne quitte le téléphone : chaque fonctionnalité ci-dessous respecte cette règle.

Issue de l'étude de marché du 18 décembre 2026 (concurrents : Session/Shrednotes, Bltz, Shred Camp,
Tricks On Track, NBDbyMe, apps de Game of S.K.A.T.E.).

## État (18 décembre 2026)

Tous les lots ci-dessous sont implémentés (« fait »). Restent à faire hors code : créer les trois pourboires dans
App Store Connect, et tester sur appareil l'activité en direct, la montre et la feuille de partage.

## Principes

- Tout se déduit des essais : aucun score, statut ou bilan n'est stocké.
- Les constantes réglables vont dans `src/rules.ts`.
- Chaque logique pure a ses tests Vitest. Les textes sont en français dans le code, avec leur traduction dans `src/i18n.en.ts`.
- Direction artistique Violet Ink (voir `../bitwise`).

## Lot 0 — Pourboire (fait)

Une section « Soutenir TrickTrack » dans Plus, avec trois pourboires (petit, moyen, grand) en achat
consommable via StoreKit 2 et un merci après l'achat. L'app reste entièrement fonctionnelle sans.
Les produits sont à créer dans App Store Connect (`com.moha.tricktrack.tip.small|medium|large`) ;
un fichier `.storekit` permet de tester en local.

## Priorité 1

1. *Fait.* **Saisie depuis l'écran verrouillé.** Une activité en direct (Live Activity) sur l'écran verrouillé et
   dans la Dynamic Island pendant une session, avec le trick en cours, le bilan de la session et deux
   boutons Posé / Raté. Les taps passent par une file dans l'App Group, que l'app verse dans la base
   dès que le JavaScript tourne. Le même mécanisme sert à la montre.
2. *Fait.* **Game of S.K.A.T.E. hors ligne.** De 2 à 4 joueurs sur un seul téléphone, avec les tricks pris dans
   le répertoire du rider (par exemple ses tricks solides) et des lettres S, K, A, T, E. Rien n'est
   enregistré dans la progression.
3. *Fait.* **Détection des plateaux.** Un trick dont le score ne bouge plus depuis 3 sessions est signalé, avec
   un conseil : revenir à un trick plus simple de la même famille, essayer un autre spot (stats par spot),
   filmer un essai.

## Priorité 2

4. *Fait.* **Bilan du mois partageable.** Une image générée sur le téléphone avec les tricks gagnés, la série,
   les médailles et le meilleur spot, partagée via la feuille de partage iOS.
5. *Fait.* **App Apple Watch.** Saisie Posé / Raté au poignet pendant une session, transmise à l'iPhone
   (WatchConnectivity), puis versée dans la même file que l'écran verrouillé.
6. *Fait.* **Comparer deux clips.** Deux vidéos d'un même trick côte à côte, l'ancienne et la récente, lues
   ensemble au ralenti.
7. *Fait.* **Parcours de progression.** Des tricks prérequis (« ollie solide → kickflip »), affichés comme un
   chemin qui se débloque à partir des statuts. Il prolonge les médailles.

## Hors périmètre pour l'instant

Bibliothèque de tutos, carte communautaire des skateparks, abonnement, comptes et serveur.
