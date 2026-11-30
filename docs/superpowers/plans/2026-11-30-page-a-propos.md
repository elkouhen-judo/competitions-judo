# Page « À propos d'Ayumi » — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** une page publique `/a-propos` qui explique aux parents le sens d'Ayumi, l'intérêt de l'installer et comment l'installer (iPhone et Android), avec un bouton d'installation sur Android.

**Architecture :** page HTML rendue par `api/about.js` (modèle `api/privacy.js`), routée par `vercel.json` avant le fourre-tout `/(.*)`. Un petit script inline gère `beforeinstallprompt`, l'ordre des sections selon le téléphone et le mode déjà installé. Deux liens dans l'application (connexion, menu du compte).

**Tech Stack :** Node (fonction Vercel), HTML/CSS (tokens `:root` de `assets/app.tailwind.css`), `node:test`, Playwright.

**Spec :** `docs/superpowers/specs/2026-11-30-page-a-propos-design.md`

## Global Constraints

- Textes en français, exactement ceux du design ; « 歩み » et « la marche, le cheminement ».
- Page accessible sans connexion ; aucune donnée personnelle ; aucune nouvelle dépendance.
- Couleurs, rayons, espacements : variables `:root` uniquement.
- Bouton « Installer Ayumi » caché tant que `beforeinstallprompt` n'a pas eu lieu.
- Pas de dialogue natif.

## Review Focus

1. iPhone (aucun `beforeinstallprompt`) : jamais de bouton mort — test Task 1 (Playwright, sans événement).
2. Ayumi déjà installée (mode standalone) : pas de pas-à-pas inutile — test Task 1.
3. Téléphone inconnu (desktop) : les deux procédures restent lisibles — test Task 1.
4. Route `/a-propos` placée avant `/(.*)`, sinon l'application l'avale — test Task 1.
5. Écran de connexion à 375 px : le nouveau lien ne pousse pas le bouton Google hors écran — captures Task 2.

---

### Task 1 : page `/a-propos`

**Files :** Create `api/about.js` ; Modify `vercel.json` (rewrite `/a-propos` → `/api/about` juste après `/rgpd`) ; Test `tests/vercel-deployment.test.js` (ordre des rewrites, contenu) et `tests/about-page-playwright.test.js` (nouveau).

**Interfaces :** Produces `module.exports = handler`, `module.exports.renderAboutHtml(): string`. Éléments : `#aboutInstallButton` (caché par défaut), `#aboutIosSteps`, `#aboutAndroidSteps`, `#aboutInstalled` (caché par défaut).

- [ ] Tests : rewrite `/a-propos->/api/about` avant `/(.*)->/api/app` (et mise à jour de l'index `vercel.rewrites[12]` → 13) ; HTML contient `<h1>`, `歩み`, `la marche, le cheminement`, « Sur l'écran d'accueil », « Installer l'application », `href="/"`.
- [ ] Playwright : sans événement → bouton caché, deux procédures visibles ; événement `beforeinstallprompt` simulé → bouton visible, clic appelle `prompt()` ; UA iPhone → `#aboutIosSteps` avant `#aboutAndroidSteps` ; UA Android → l'inverse ; `display-mode: standalone` simulé → `#aboutInstalled` visible, procédures cachées.
- [ ] RED, implémenter, GREEN.

### Task 2 : liens et documentation

**Files :** Modify `assets/views/login.html` (lien « Pourquoi installer Ayumi ? » `href="/a-propos"`), `assets/views/header.html` (`<a id="aboutLink" href="/a-propos" role="menuitem">À propos d'Ayumi</a>` avant « Données personnelles »), `docs/spec.md` (règle `UIX-0xx`), `docs/spec-tech.md` (route `VCL-0xx`) ; Test `tests/vercel-deployment.test.js`.

- [ ] Captures avant (375 px, desktop : connexion, menu du compte).
- [ ] Tests : `html` contient les deux liens.
- [ ] RED, implémenter, GREEN ; captures après + page `/a-propos` ; `npm test`, `npm run check`.
