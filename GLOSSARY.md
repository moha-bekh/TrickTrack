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
- **Photo de spot** (`SpotPhoto`) : image d'un spot réduite à `SPOT_PHOTO_MAX_SIDE` px avant stockage local. Supprimée avec le spot, absente des sauvegardes (comme les vidéos). Ne quitte le téléphone que par « Partager le spot ».
- **Certifié** (`certify.ts`) : un couple trick × position avec au moins un clip filmé avec l'app (`Clip.source = 'camera'`). S'ajoute au statut sans le changer ; un clip importé de la galerie ne certifie pas. Pas de vérification automatique : ce sont les potes qui jugent.
- **Plateau** : couple encore en rodage dont le score n'a pas progressé (plus de `PLATEAU_TOLERANCE`) sur ses `PLATEAU_SESSIONS` dernières sessions travaillées. Calculé dans `plateau.ts`, avec des pistes : trick plus simple, meilleur spot, filmer.
- **Parcours** : chemin de progression. Un trick est *débloqué* quand ses prérequis (table `PREREQUISITES` de `path.ts`) sont au moins au statut exigé dans leur position principale, et *fait* quand sa propre position principale est au moins solide. Rien n'est stocké.
- **Bilan du mois** (`monthRecap`) : résumé dérivé d'un mois civil (sessions, essais, réussite, couples gagnés = passés à solide/acquis pendant le mois, médailles débloquées, série en fin de mois, meilleur spot). Rien n'est stocké ; partageable en image.
- **Game of S.K.A.T.E.** : jeu à plusieurs sur un seul téléphone. Le poseur pose un trick, les autres doivent le refaire ; chaque raté donne une lettre de S-K-A-T-E. Rien n'est enregistré dans la progression.
- **Activité en direct** (Live Activity) : la session affichée sur l'écran verrouillé et dans la Dynamic Island, avec deux boutons Posé / Raté. Chaque **tap** (de l'écran verrouillé ou de la montre) attend dans une file de l'App Group, puis devient l'essai « tap-<id> » sur le couple en cours (`liveTaps.ts`) : rejouer un tap ne le compte jamais deux fois. Un **tap tardif** (reçu après la fin de sa session) compte quand même dans sa session, selon le mode, libre ou exam, où il a été fait.
- **Pourboire** : achat facultatif (StoreKit 2) pour soutenir l'app, qui reste gratuite et open source. Ne débloque rien.
- **Device store** (`device.ts`) : l'état propre à l'appareil, hors base de données (session en direct, langue, regroupement de la grille, dernier export).
- **Copie de sécurité** : les données d'avant le dernier import, gardées sur l'appareil. Une seule à la fois ; la remettre échange les deux. Sans les vidéos ni les photos.
