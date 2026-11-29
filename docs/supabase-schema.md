---
title: Ayumi Supabase Schema Notes
date_created: 2026-06-10
last_updated: 2026-11-28
owner: competitions-judo
tags:
  - database
  - supabase
---

# Schéma Supabase

Projet cible :

`https://dqtdbfmehwdexikkblwg.supabase.co`

## Migration

Le schéma canonique et les évolutions idempotentes sont dans :

- `supabase/migrations/20260612000000_initial_schema.sql`

Le fichier crée les tables :

- `public.judokas`
- `public.club_competitions`
- `public.competitions`
- `public.combats`
- `public.combat_scores`
- `public.clubs`
- `public.coach_clubs`
- `public.club_admins`

Les identifiants existants sont conservés en `text` pour simplifier l'import depuis Google Sheets :

- `id_judoka`
- `id_club_competition`
- `id_competition`
- `id_combat`

Il crée aussi les fonctions appelables par le rôle service (`service_role`) uniquement :

- `public.register_profile` : inscription d'un profil invité.
- `public.coach_dashboard_data(p_club_ids, p_judoka_ids, p_date_from, p_date_to, p_age_category, p_competition_ids)` : lecture du tableau de bord coach en un appel (STAT-17). Renvoie `{ competitions, combats }` : les compétitions dont le club de résultat (`stats_club_id` : club de la compétition club, sinon club principal du judoka, MULTI-4) est dans `p_club_ids`, ou dont le judoka est listé dans `p_judoka_ids`, filtrées par dates et catégorie d'âge, puis les combats des compétitions choisies (toutes si `p_competition_ids` est vide) avec leurs `combat_scores` triés par `ordre`. Aucun calcul.

## Relations

- `competitions.club_competition_id` référence optionnellement `club_competitions.id_club_competition`.
- `competitions.id_judoka` référence `judokas.id_judoka`.
- `combats.id_judoka` référence `judokas.id_judoka`.
- `combats.id_competition` référence `competitions.id_competition` avec `on delete cascade`.
- `combat_scores.id_combat` référence `combats.id_combat` avec `on delete cascade` (une ligne par prise marquée, ordre préservé par la colonne `ordre`).
- `judokas.club_id` référence optionnellement `clubs.id_club` (`on delete restrict`) : le club principal du judoka (CLUB-003a).
- `judokas.club_ids text[]` (index GIN) : tous les clubs du judoka (CLUB-001). La contrainte `judokas_main_club_member` impose `club_id` parmi `club_ids`, et `club_id` nul seulement si `club_ids` est vide. Les deux colonnes s'écrivent ensemble.
- `club_competitions.club_id` référence `clubs.id_club` (`on delete restrict`) : le club propriétaire de la compétition club.
- `club_admins (id_admin, id_club)` relie un admin de club (`judokas.id_judoka`) aux clubs qu'il administre (CLUBADM-001), avec `on delete cascade` des deux côtés.
- `coach_clubs (id_coach, id_club)` relie un coach (`judokas.id_judoka`) aux clubs qu'il coache, avec `on delete cascade` des deux côtés.

La cascade permet de supprimer automatiquement les combats d'une compétition supprimée, et les prises marquées d'un combat supprimé.
La suppression ou le détachement d'une compétition club conserve les compétitions individuelles via `club_competition_id = null`.

`public.judokas` stocke aussi `genre` (`Homme`, `Femme`, ou vide), `annee_categorie` (l'année dans la catégorie d'âge — `1`/`2` pour Poussinet à Minime, `1`/`2`/`3` pour Cadet/Junior, ou vide) et `lateralite` (`Droitier`, `Gaucher`, ou vide), utilisés pour filtrer et ventiler le tableau de bord coach. `saison_inscription` (entier, année de début de saison, ex. `2026` pour 2026-2027) est la dernière saison pour laquelle le judoka est inscrit : posée par l'import CSV de l'admin (INSCR-1) ou par l'inscription en ligne, vide pour un parent. Un judoka ne peut être engagé que dans une compétition dont la saison ne dépasse pas cette valeur (INSCR-2).

`public.club_competitions` porte aussi la convocation (CONV-001) : `lieu`, `date_limite_reponse` (au plus tard le jour de la compétition, contrôlé par l'application) et `message_convocation`. `public.competitions` porte la réponse de présence de chaque participation (CONV-002) : `presence` (`''` sans réponse, `PRESENT` ou `ABSENT`, contrainte `competitions_presence_valid`) et `presence_repondue_le`.

`public.push_subscriptions` (NOTIF-001) garde un abonnement Web Push par appareil : `endpoint` (clé primaire), `id_judoka` (compte abonné, `on delete cascade`), `p256dh`, `auth`, `created_at` et `last_success_at`. Lecture et écriture par le rôle de service uniquement.

## Exécution

```
npx supabase db push
```

En l'absence du CLI Supabase, ouvrir le SQL Editor du projet Supabase et coller le contenu de `supabase/migrations/20260612000000_initial_schema.sql`.

Une fois le schéma créé, l'étape suivante sera de préparer les exports CSV des onglets Google Sheets dans cet ordre :

1. `Judokas`
2. `Competitions`
3. `Combats`

Cet ordre respecte les clés étrangères.

`public.combats` stocke aussi `etape` : le tour du combat dans la compétition (`Poule`, `1/32`, `1/16`, `1/8`, `1/4`, `1/2`, `Repêchage`, `Place de 3`, `Finale`, ou vide), contraint par `combats_etape_check`.

`public.combats` stocke le score officiel IWY - IWY sur six colonnes `smallint` : `score_judoka_ippon`, `score_judoka_wazaari`, `score_judoka_yuko`, `score_adversaire_ippon`, `score_adversaire_wazaari`, `score_adversaire_yuko`. Elles sont toutes nulles (score non renseigné) ou toutes entre 0 et 9, contrainte `combats_score_check` (l'application limite l'Ippon à 1). `score_judoka_shido` et `score_adversaire_shido` (`smallint`, null ou 0 à 3, contrainte `combats_shido_check`) portent les shidos.

`public.combat_scores.ordre` est le rang du point dans le combat, tous camps confondus (les anciens points ont un rang par camp). `categorie` peut être vide : point enregistré sans technique (contrainte `combat_scores_categorie_check`).

`public.combat_scores.camp` indique qui a marqué le point : `JUDOKA` ou `ADVERSAIRE` (`combat_scores_camp_check`).

`public.clubs` stocke les clubs (`id_club`, `nom` unique sans tenir compte de la casse). `public.judokas.is_admin` porte le droit admin indépendamment de `role`, pour qu'un coach puisse aussi être admin.
