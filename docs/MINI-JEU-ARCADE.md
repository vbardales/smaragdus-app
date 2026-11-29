# Mini-jeu arcade de pilotage — proposition

Ce document consigne une idée de Virginie. Elle n'est pas implémentée et ses paramètres restent à valider.

## Entrée et scénario

- Depuis la carte zoomée, cliquer un vaisseau ou une installation de son camp ouvre une courte partie en temps réel, sur une scène dédiée.
- Si le joueur pilote un appareil en vol, il affronte les cibles aériennes : vaisseaux, appareils et capsules ennemis.
- Depuis une installation ou un véhicule au sol, il défend la planète contre les vaisseaux, capsules de débarquement et unités terrestres ennemis.
- Le mini-jeu emploie les forces présentes sur la carte comme contexte. Il ne modifie pas les investissements, les scores stratégiques, les paliers ni l'issue de campagne.

## Commandes et résultat

- PC : flèches directionnelles pour piloter, Espace pour tirer.
- Mobile : joystick semi-transparent à gauche et bouton de tir à droite.
- Le pilote a une jauge de vie. Détruire un ennemi ajoute des points de mini-jeu ; détruire un allié en retire. À zéro vie, la partie s'arrête.
- Le résultat alimente un Hall of Fame limité aux X meilleures performances.

## Identité

- Joueur reconnu : réutiliser son nom de joueur.
- Visiteur sans compte : lui demander un nom ; sa catégorie est « Piétaille », sans grade dans l'armée.

## Décisions ouvertes

- Nombre d'entrées X du Hall of Fame, persistance et éventuelle remise à zéro.
- Valeurs de points par cible, pénalité de tir allié, jauge de vie et conditions de départ.
- Affichage public du nom de joueur dans le Hall of Fame.
- Comment faire apparaître les cibles sans créer des ennemis si le camp adverse ne possède pas d'unités correspondantes sur cette planète.

Principe de départ recommandé : le score arcade reste distinct des points investis dans la campagne.
