# Glossaire TrickTrack

Le vocabulaire du domaine, tel qu'il est employé dans le code et les revues d'architecture.

- **Trick** : une figure du répertoire (Ollie, Kickflip…), avec ses positions applicables et un palier de médaille facultatif.
- **Position** (`Stance`) : regular, fakie, nollie, switch.
- **Couple** (`Pair`) : un trick × une position. C'est l'unité de progression : tout score, statut et focus porte sur un couple.
- **Essai** (`Attempt`) : un tap « posé » ou « raté » sur un couple, dans une session. Seule donnée de progression stockée ; tout le reste en est dérivé.
- **Score** : réussites sur les 10 derniers essais d'un couple, sur 10. Jamais stocké.
- **Statut** : jamais tenté, en cours, solide, acquis. Dérivé des essais (règles dans `rules.ts`).
- **Session** : une sortie au skatepark. **Active** tant qu'elle n'a pas de date de fin ; une seule à la fois.
- **Session en direct** (`session.ts`) : le module qui possède le cycle de vie de la session active et l'état « quel couple on bosse maintenant » (couple libre, échauffement). Son état est lié à l'id de la session.
- **Échauffement** : liste de couples solides à repasser en début de session, avant les couples « À bosser ».
- **À bosser** (`Focus`) : jusqu'à 3 couples épinglés, présélectionnés en session (`focus.ts`). Le **prochain à bosser** est le plus ancien épinglé encore travaillable.
- **Médaille** : palier de progression (Fer → Bronze → Argent → Or → Platine → Diamant → Légende). En interne, l'ancien nom `belt` (`blanche`… `noire`) est conservé. La Légende se valide à la main.
- **Bilan de session** (`sessionReport`) : totaux, progression de chaque couple (score avant, après, écart, statut) et médailles débloquées par la session.
- **Vue de couple** (`pairView`) : tout ce qu'un écran affiche pour un couple (score, statut, fenêtre, dernier essai, courbe).
- **Device store** (`device.ts`) : l'état propre à l'appareil, hors base de données (session en direct, langue, regroupement de la grille, dernier export).
