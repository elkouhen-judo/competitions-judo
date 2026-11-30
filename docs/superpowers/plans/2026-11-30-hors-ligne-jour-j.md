# Hors ligne le jour J — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** la compétition du jour (et du lendemain) s'ouvre et se saisit hors ligne sans avoir été consultée avant.

**Architecture :** dans `assets/app-runtime.ts`, cache de `getClubCompetitionDetail` à côté de `getCompetitionDetail` (écriture au succès RPC, lecture dans `handleOfflineRequest`, purge dans `purgeLocalUserData`) ; une fonction `prefetchMatchDay()` appelée après l'application des données initiales fraîches (même point que `attachPush`) ; `navigator.storage.persist()`.

**Tech Stack :** TypeScript (esbuild), Vue 3 vendorisé, Playwright.

**Spec :** `docs/superpowers/specs/2026-11-30-hors-ligne-jour-j-design.md`

## Global Constraints

- Préchargement uniquement en ligne, une fois par lancement, pour les dates `aujourd'hui` et `demain` en heure locale (`ui.getCurrentLocalDate()`).
- Les échecs de préchargement sont silencieux (aucun toast).
- OFF-003 inchangé ; aucune nouvelle dépendance ; aucun changement visuel.

## Review Focus

1. Compétition club du jour d'un coach avec 30 participants : le préchargement ne bloque pas l'accueil (requêtes après affichage) — vérifier dans le test coach.
2. Compétition passée ou dans 2 jours : aucun préchargement — test Task 2.
3. Déconnexion : le cache de compétition club est purgé — test Task 1.
4. Hors ligne au lancement : aucun appel de préchargement — test Task 2.
5. Quota `localStorage` plein : le préchargement échoue sans erreur visible — garde `try/catch` existante.

---

### Task 1 : cache de la compétition club

**Files :** `assets/app-runtime.ts` ; test `tests/offline-playwright.test.js`.

- [ ] Test : coach en ligne ouvre la compétition club, passe hors ligne, recharge, rouvre → l'écran s'affiche ; après « Se déconnecter », la clé `kiroku_club_competition_detail:` n'existe plus.
- [ ] RED → implémenter (`clubCompetitionDetailCachePrefix`, save/read, branche `handleOfflineRequest`, purge) → GREEN.

### Task 2 : préchargement du jour J et stockage persistant

**Files :** `assets/app-runtime.ts` ; tests `tests/offline-playwright.test.js` ; `docs/spec.md` (OFF-011), `docs/spec-tech.md` si besoin.

- [ ] Tests : parent avec une compétition datée d'aujourd'hui, chargement en ligne sans ouvrir la compétition → hors ligne, rechargement, ouverture de la compétition et saisie d'un combat (mis en file) ; compétition dans 2 jours → aucun `getCompetitionDetail` au chargement ; lancement hors ligne → aucun appel de préchargement ; coach → `getClubCompetitionDetail` préchargé puis compétition club ouverte hors ligne.
- [ ] RED → implémenter `prefetchMatchDay()` + `navigator.storage.persist()` → GREEN ; `npm test` ; `npm run check`.
