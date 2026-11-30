# Hors ligne le jour de la compétition — design

Date : 2026-11-30. Statut : validé.

## Objectif

Le jour J, dans un gymnase sans réseau, un parent, un judoka ou un coach peut ouvrir la compétition du jour et saisir combats et classement, même s'il ne l'a jamais ouverte avec du réseau.

## Périmètre

- Hors ligne = gestion de la compétition le jour J uniquement. Présence, création/modification de compétition club, suppressions, admin restent en ligne (OFF-003 inchangé).

## Approche (une seule raisonnable)

S'appuyer sur le cache local existant (`localStorage`, file d'attente OFF-007), sans changer d'architecture. Écartées : synchronisation en arrière-plan (Android seul, file à migrer vers IndexedDB, jeton de session dans le service worker) ; IndexedDB (inutile pour le volume d'une journée).

## Décisions

1. Préchargement : à chaque chargement des données initiales avec réseau, Ayumi met en cache, pour les compétitions dont la date est aujourd'hui ou demain (heure locale) : le détail de chaque compétition (`getCompetitionDetail`), pour le coach le détail de chaque compétition club (`getClubCompetitionDetail`) et de ses participations, et les suggestions d'adversaires de chaque judoka concerné (`getCombatSuggestions`). Jamais hors ligne, jamais deux fois dans le même lancement.
2. `getClubCompetitionDetail` est mis en cache comme `getCompetitionDetail` et lu hors ligne ; purgé à la déconnexion.
3. `navigator.storage.persist()` est demandé une fois par lancement quand l'API existe.
4. Aucun changement d'interface.

## Validation

- Playwright hors ligne simulé : parent ouvre la compétition du jour jamais consultée et saisit un combat (mis en file) ; coach ouvre la compétition club du jour et passe au participant suivant.
- Pas de préchargement hors ligne ni pour une compétition dans 2 jours.
- `npm test`, règle OFF-011 dans `docs/spec.md`.
