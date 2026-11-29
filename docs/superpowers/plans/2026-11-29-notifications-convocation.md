# Notifications de convocation — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** prévenir par notification push (iPhone et Android) les parents et le judoka quand un coach inscrit ce judoka à une compétition club.

**Architecture :** Web Push standard avec la bibliothèque `web-push`. Les abonnements d'appareil sont stockés dans une table Supabase `push_subscriptions` lue via le repository habituel. `saveClubCompetition` appelle, après création des participations, un service de notification qui construit les messages (fonction pure du domaine) et les envoie en parallèle avec un plafond de ~3 s, sans jamais faire échouer l'enregistrement. Le service worker affiche la notification et ouvre la compétition au toucher.

**Tech Stack :** Node 20 (fonctions Vercel), TypeScript compilé par esbuild (`core/`, `assets/`), Vue 3 vendorisé, Supabase PostgREST, `web-push` ^3.6, `node:test`, Playwright.

**Spec :** `docs/superpowers/specs/2026-11-29-notifications-convocation-design.md`

## Global Constraints

- Fonctionne sur iPhone (iOS/iPadOS 16.4+, Ayumi ajoutée à l'écran d'accueil) et sur Android (Chrome, Firefox, Samsung Internet).
- `Notification.requestPermission()` n'est appelée que dans le gestionnaire d'un clic utilisateur, jamais à l'ouverture.
- Chaque événement `push` appelle `self.registration.showNotification` (jamais de push silencieux, iOS révoque sinon).
- Titre : `Convocation : <compétition>, <date>` ; corps parent : `Confirmez la présence de <Prénom> avant le <date limite>` ; corps judoka : `Confirmez votre présence avant le <date limite>` ; sans date limite, le corps s'arrête au prénom (`Confirmez la présence de <Prénom>` / `Confirmez votre présence`).
- Dates : `Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })` pour la date de compétition (`sam. 14 déc.`), `{ day: "numeric", month: "short", timeZone: "UTC" }` pour la date limite (`10 déc.`).
- Notification envoyée uniquement pour une participation créée par cet enregistrement, et seulement si la date de compétition ≥ aujourd'hui (Europe/Paris).
- Un envoi en échec ou lent ne fait jamais échouer `saveClubCompetition` ; attente maximale 3000 ms.
- Un abonnement qui répond 404 ou 410 est supprimé.
- Variables `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:` ou `https:`), par projet Vercel ; absentes = fonctionnalité désactivée sans erreur (bouton masqué, aucun envoi).
- Une seule nouvelle dépendance : `web-push`. Pas de dialogue natif (`alert`/`confirm`/`prompt`).
- Couleurs, rayons, espacements : variables `:root` de `assets/app.tailwind.css` uniquement (UI-TOK-001).
- Après toute modification de `core/**/*.ts` : `npm run build:core` avant `node --test`.

## Review Focus

1. Un parent avec deux enfants inscrits à la même compétition reçoit deux notifications distinctes, chacune au prénom de l'enfant (tag par participation) — test Task 3.
2. Un téléphone partagé abonné par un compte puis par un autre : l'`endpoint` est réattribué au dernier compte, l'ancien ne reçoit plus rien — test Task 2 (upsert sur `endpoint`) et Task 4 (`subscribePush`).
3. Modifier la date ou le lieu d'une compétition club sans ajouter de judoka n'envoie rien — test Task 5.
4. Environnement sans clés VAPID (dev local, preview) : l'enregistrement fonctionne, aucun envoi, bouton absent — test Task 4 et Task 6.
5. Ouvrir la notification alors qu'une navigation était mémorisée : la compétition de la notification l'emporte sur l'état restauré — test Task 7.

---

### Task 1 : Table `push_subscriptions`

**Files :**
- Modify : `supabase/migrations/20260612000000_initial_schema.sql` (après le bloc `ffjudo_sync_runs`, en suivant le même modèle RLS / revoke / grant)
- Test : `tests/supabase-schema.test.js`

**Interfaces :**
- Produces : table `public.push_subscriptions(endpoint text primary key, id_judoka text not null references public.judokas (id_judoka) on update cascade on delete cascade, p256dh text not null, auth text not null, created_at timestamptz not null default now(), last_success_at timestamptz)`, index `push_subscriptions_id_judoka_idx on public.push_subscriptions (id_judoka)`.

- [ ] **Step 1 : test `supabase schema stores push subscriptions per account, server-side only`** — `assert.match` sur `create table if not exists public\.push_subscriptions`, `endpoint text primary key`, `on delete cascade` dans le DDL de la table, l'index ci-dessus, et pour `push_subscriptions` les trois assertions RLS / `revoke all … from anon, authenticated` / `grant select, insert, update, delete … to service_role` du test `ffjudo_events`.
- [ ] **Step 2 :** `node --test tests/supabase-schema.test.js` → FAIL sur la nouvelle table.
- [ ] **Step 3 :** ajouter le DDL idempotent (`if not exists`, `drop policy if exists`).
- [ ] **Step 4 :** `node --test tests/supabase-schema.test.js` → PASS.
- [ ] **Step 5 :** commit `feat(notif): table des abonnements push par compte`.

### Task 2 : Repository des abonnements

**Files :**
- Create : `core/repositories/push-subscriptions.repository.ts`, shim `core/repositories/push-subscriptions.repository.js` (`module.exports = require("../../core-dist/repositories/push-subscriptions.repository.js").default;`)
- Modify : `core/repositories/types.ts` (type `PushSubscriptionRow`)
- Test : `tests/repository-mapping.test.js`

**Interfaces :**
- Produces :
  ```ts
  export interface PushSubscriptionRow { endpoint: string; id_judoka: string; p256dh: string; auth: string; last_success_at?: string | null; }
  export interface PushSubscriptionsRepository {
    upsert(row: Pick<PushSubscriptionRow, "endpoint" | "id_judoka" | "p256dh" | "auth">): Promise<void>;
    removeByEndpoint(endpoint: string): Promise<void>;
    listByJudokaIds(judokaIds: string[]): Promise<PushSubscriptionRow[]>;
    markSuccess(endpoints: string[]): Promise<void>;
  }
  export default function createPushSubscriptionsRepository(deps: SupabaseRestDeps): PushSubscriptionsRepository;
  ```

- [ ] **Step 1 : tests** avec un faux `SupabaseRestDeps` qui enregistre les appels :
  - `upsert` appelle `supabaseUpsertMany("push_subscriptions", [row], "endpoint")` (`core/infra/supabase-rest.js:143`) ;
  - `markSuccess(endpoints)` appelle `supabasePatch` avec `inFilter("endpoint", …)` et `{ last_success_at }` ; `markSuccess([])` ne fait aucune requête ;
  - `listByJudokaIds([])` renvoie `[]` sans requête ; `listByJudokaIds(["A","B"])` utilise `inFilter("id_judoka", …)` et `order=endpoint.asc` ;
  - `removeByEndpoint` filtre par `eqFilter("endpoint", …)`.
- [ ] **Step 2 :** `npm run build:core && node --test tests/repository-mapping.test.js` → FAIL.
- [ ] **Step 3 :** implémenter ; câbler `pushSubscriptionsRepository` dans `core/index.js` à côté de `parentLinksRepository`.
- [ ] **Step 4 :** même commande → PASS.
- [ ] **Step 5 :** commit `feat(notif): repository des abonnements push`.

### Task 3 : Messages de convocation (domaine pur)

**Files :**
- Create : `core/domain/notifications/convocation-notification.ts` + shim `.js`
- Test : `tests/convocation-notification.test.js` (nouveau)

**Interfaces :**
- Produces :
  ```ts
  export interface ConvocationParticipation { competitionId: string; judokaId: string; firstName: string; hasAccount: boolean; }
  export interface ConvocationMessage { recipientJudokaId: string; title: string; body: string; url: string; tag: string; }
  export function buildConvocationMessages(input: {
    competitionName: string; competitionDate: string; responseDeadline: string;
    participations: ConvocationParticipation[];
    parentIdsByChild: Record<string, string[]>;
    today: string; // AAAA-MM-JJ, Europe/Paris
  }): ConvocationMessage[];
  ```
  `url` = `/#/competition?competition=<competitionId>` ; `tag` = `convocation-<competitionId>`.

- [ ] **Step 1 : tests** (valeurs exactes) — compétition `Tournoi de Nantes`, `2026-12-14`, limite `2026-12-10`, today `2026-11-29` :
  - enfant `Léa` sans compte, parent `P1` → un message `{ recipientJudokaId: "P1", title: "Convocation : Tournoi de Nantes, sam. 14 déc.", body: "Confirmez la présence de Léa avant le 10 déc." }` ;
  - judoka avec compte `J1` sans parent → `body: "Confirmez votre présence avant le 10 déc."` destiné à `J1` ;
  - judoka avec compte et deux parents → trois messages ;
  - limite vide → `body: "Confirmez la présence de Léa"` ;
  - `today: "2026-12-15"` → `[]` ;
  - parent `P1` avec deux enfants `Léa` et `Tom` → deux messages à `P1`, tags différents (Review Focus 1).
- [ ] **Step 2 :** `npm run build:core && node --test tests/convocation-notification.test.js` → FAIL.
- [ ] **Step 3 :** implémenter (formats `Intl` des Global Constraints).
- [ ] **Step 4 :** même commande → PASS.
- [ ] **Step 5 :** commit `feat(notif): messages de convocation`.

### Task 4 : Service de notifications push

**Files :**
- Create : `core/services/push-notifications.service.ts` + shim `.js`
- Modify : `core/config/env.js` (`getVapidConfig(): { publicKey, privateKey, subject } | null`, `null` si une variable manque), `core/index.js` (câblage avec `web-push` : `webpush.sendNotification(subscription, JSON.stringify(payload), { vapidDetails, TTL: 86400, urgency: "high" })`, méthodes RPC ajoutées à `methods`), `package.json` (`web-push`)
- Test : `tests/push-notifications.test.js` (nouveau)

**Interfaces :**
- Consumes : `PushSubscriptionsRepository` (Task 2), `buildConvocationMessages` (Task 3), `ParentLinksRepository.listByChildren`.
- Produces :
  ```ts
  export default function createPushNotificationsService(deps: {
    pushSubscriptionsRepository: PushSubscriptionsRepository;
    parentLinksRepository: Pick<ParentLinksRepository, "listByChildren">;
    userContextService: { getIdentity(email: string): Promise<{ user: { id_judoka: string } } | null> };
    sendWebPush: ((subscription: { endpoint: string; keys: { p256dh: string; auth: string } }, payload: object) => Promise<void>) | null;
    today: () => string;
    timeoutMs?: number; // 3000
  }): {
    methods: {
      subscribePush(email: string, input: { endpoint: string; keys: { p256dh: string; auth: string } }): Promise<{ success: true }>;
      unsubscribePush(email: string, input: { endpoint: string }): Promise<{ success: true }>;
    };
    notifyConvocations(input: { competitionName: string; competitionDate: string; responseDeadline: string; participations: ConvocationParticipation[] }): Promise<void>;
    isEnabled(): boolean;
  };
  ```
  `sendWebPush` rejette avec une erreur portant `statusCode` (comportement `web-push`).

- [ ] **Step 1 : tests** :
  - `subscribePush` sans compte → rejet « Accès non autorisé. » ; avec compte → `upsert` avec l'`id_judoka` du compte (Review Focus 2) ; `endpoint` non `https:` → rejet ;
  - `unsubscribePush` → `removeByEndpoint` ;
  - `notifyConvocations` envoie un push par abonnement de chaque destinataire, payload `{ title, body, url, tag }` ;
  - un envoi qui rejette `{ statusCode: 410 }` → `removeByEndpoint` de cet endpoint ; `500` → conservé ;
  - un envoi qui ne se résout jamais → `notifyConvocations` se résout en ≤ `timeoutMs` (test avec `timeoutMs: 50`) ;
  - `sendWebPush: null` → `isEnabled()` vaut `false`, aucune lecture d'abonnement (Review Focus 4).
- [ ] **Step 2 :** `npm run build:core && node --test tests/push-notifications.test.js` → FAIL.
- [ ] **Step 3 :** `npm install web-push`, implémenter, câbler.
- [ ] **Step 4 :** même commande → PASS.
- [ ] **Step 5 :** commit `feat(notif): envoi web push des convocations`.

### Task 5 : Déclenchement depuis `saveClubCompetition`

**Files :**
- Modify : `core/services/club-competitions.service.ts` (dépendance optionnelle `notifyConvocations?`, appelée après `insertMany`, dans un `try/catch` qui journalise et n'échoue jamais), `core/index.js` (passer `pushNotificationsService.notifyConvocations`)
- Test : `tests/application-services.test.js`

**Interfaces :**
- Consumes : `notifyConvocations` (Task 4).
- Participations passées : uniquement les lignes de `created`, avec `firstName` = `prenom` et `hasAccount` = `email` non vide pris dans `participantRows`.

- [ ] **Step 1 : tests** (même faux repositories que `coach creates a club competition with linked judoka participations`) :
  - création avec deux judokas → `notifyConvocations` reçu une fois avec deux participations, nom, date et limite de la compétition ;
  - édition qui ne change que le lieu (`listByClubCompetition` renvoie déjà les participants, aucun ajout) → `notifyConvocations` non appelé (Review Focus 3) ;
  - édition qui ajoute un judoka → seul le nouveau est transmis ;
  - `notifyConvocations` qui rejette → `saveClubCompetition` renvoie `success: true`.
- [ ] **Step 2 :** `npm run build:core && node --test tests/application-services.test.js` → FAIL.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** même commande → PASS.
- [ ] **Step 5 :** commit `feat(notif): notifier les nouvelles inscriptions à une compétition club`.

### Task 6 : Service worker et configuration client

**Files :**
- Modify : `api/service-worker.js` (`push`, `notificationclick`), `api/app.js` (`vapidPublicKey` dans `KIROKU_RUNTIME_CONFIG`, vide si absent), `assets/types.ts` (`RuntimeConfig.vapidPublicKey?: string`)
- Test : `tests/vercel-deployment.test.js`

**Interfaces :**
- Produces : message posté aux pages : `{ type: "ayumi-open-url", url }`.
- `push` : `event.waitUntil(self.registration.showNotification(data.title, { body, tag, data: { url }, icon: "/assets/icons/icon-192.png", badge: "/assets/icons/icon-192.png" }))`, avec un titre de repli `Ayumi` si la charge est illisible.
- `notificationclick` : fermer la notification ; si une fenêtre du site existe, `focus()` puis `postMessage({ type: "ayumi-open-url", url })` ; sinon `clients.openWindow(url)`.

- [ ] **Step 1 : tests** : `assert.match(serviceWorkerSource, /addEventListener\("push"/)`, `/showNotification\(/`, `/addEventListener\("notificationclick"/`, `/clients\.openWindow\(/`, `/ayumi-open-url/` ; le HTML rendu par `api/app.js` contient `vapidPublicKey` avec `VAPID_PUBLIC_KEY` défini, et `vapidPublicKey: ""` sans.
- [ ] **Step 2 :** `npm test` → FAIL sur ces assertions.
- [ ] **Step 3 :** implémenter ; vérifier qu'aucun motif verrouillé existant (`cache.put(SHELL_URL, copy)`, etc.) ne change.
- [ ] **Step 4 :** `npm test` → PASS.
- [ ] **Step 5 :** commit `feat(notif): le service worker affiche et ouvre les convocations`.

### Task 7 : Activation dans l'application

**Files :**
- Create : `assets/app-push.ts`
- Modify : `assets/views/header.html` (entrée de menu avant « Données personnelles »), `assets/views/competition.html` (ligne dans `#competitionConvocation`), `assets/app-runtime.ts` (abonnement au message `ayumi-open-url`, priorité du hash `competition` sur `readSavedNavigationState()`, désabonnement dans `logoutUser` avant `logoutSupabaseSession`), `assets/app.tailwind.css` si un style manque (tokens uniquement)
- Test : `tests/mobile-first-index.test.js` (motifs), nouveau `tests/push-activation-playwright.test.js`

**Interfaces :**
- Produces :
  ```ts
  export type PushState = "unavailable" | "needs-install" | "denied" | "off" | "on";
  export function getPushState(): Promise<PushState>;
  export function enablePush(runServer: RpcCaller): Promise<PushState>;   // appelée depuis un clic
  export function disablePush(runServer: RpcCaller): Promise<void>;
  ```
  - `unavailable` : pas de `vapidPublicKey`, ou ni `PushManager` ni iOS.
  - `needs-install` : iOS (`/iPad|iPhone|iPod/` ou `Macintosh` + tactile) et `!matchMedia("(display-mode: standalone)").matches && !navigator.standalone`.
- Menu du compte :
  - `on` → « Notifications : activées » (désactive au toucher) ;
  - `off` → « Notifications : activer » ;
  - `needs-install` → « Notifications : activer », qui ouvre un panneau in-app expliquant « Sur iPhone, ajoutez d'abord Ayumi à l'écran d'accueil : bouton Partager, puis « Sur l'écran d'accueil ». Ouvrez ensuite Ayumi depuis son icône. » ;
  - `denied` → « Notifications bloquées dans les réglages » (désactivé) ;
  - `unavailable` → rien.
- Bloc « Convocation » : ligne « Être prévenu des prochaines convocations » (lien-bouton → même action) visible si l'état est `off` ou `needs-install`.

- [ ] **Step 1 : tests Playwright** (navigateur Chromium, `Notification`/`PushManager` simulés par `page.addInitScript`, RPC simulé comme dans `tests/coach-competition-stats-visual.test.js`) :
  - aucune demande d'autorisation au chargement ; toucher « Notifications : activer » → `requestPermission` appelée une fois puis RPC `subscribePush` avec `endpoint` et `keys` ;
  - user agent iPhone non installé → panneau d'installation, aucun `requestPermission` ;
  - « Se déconnecter » avec abonnement actif → RPC `unsubscribePush` ;
  - `vapidPublicKey` vide → aucune entrée « Notifications » ;
  - état de navigation mémorisé sur l'accueil + ouverture de `/#/competition?competition=COMP1` → l'écran compétition `COMP1` s'affiche (Review Focus 5) ;
  - message `ayumi-open-url` reçu → l'écran compétition s'affiche.
- [ ] **Step 2 :** `npm test` → FAIL.
- [ ] **Step 3 :** implémenter ; respecter les motifs verrouillés de `tests/mobile-first-index.test.js` (AGENTS.md).
- [ ] **Step 4 :** `npm test` → PASS.
- [ ] **Step 5 :** captures avant/après à 375 px et 1280 px du menu du compte et du bloc « Convocation » dans `output/playwright/notifications-*`, comparées visuellement.
- [ ] **Step 6 :** commit `feat(notif): activer les notifications depuis l'application`.

### Task 8 : Documentation

**Files :**
- Modify : `docs/prd.md:81` (retirer « push » du hors périmètre, ajouter la notification de convocation aux décisions), `docs/spec.md` (section « Notifications » : règles `NOTIF-001` activation volontaire, `NOTIF-002` destinataires, `NOTIF-003` déclencheur, `NOTIF-004` texte, `NOTIF-005` ouverture, `NOTIF-006` iPhone, `NOTIF-007` déconnexion ; critère d'acceptation `AC-0xx` suivant), `docs/spec-tech.md` (table `push_subscriptions`, variables `VAPID_*` en `CFG-0xx`, flux d'envoi et plafond 3 s), `docs/supabase-schema.md`
- Test : `npm test` (tests de cohérence de la doc s'il en existe)

- [ ] **Step 1 :** rédiger selon les règles de rédaction d'AGENTS.md (une règle = une responsabilité, identifiants stables).
- [ ] **Step 2 :** `npm test` → PASS.
- [ ] **Step 3 :** commit `docs(notif): règles des notifications de convocation`.

### Task 9 : Configuration des environnements et essai réel (avec accord explicite)

Actions externes : soumises à validation de la description technique (AGENTS.md) avant exécution.

- [ ] **Step 1 :** générer deux paires de clés (`npx web-push generate-vapid-keys`), une pour dev, une pour prod.
- [ ] **Step 2 :** `vercel env add VAPID_PUBLIC_KEY|VAPID_PRIVATE_KEY|VAPID_SUBJECT production` sur `competitions-judo-dev`, puis sur `competitions-judo` (Terraform ne gère pas les variables d'environnement).
- [ ] **Step 3 :** migration du schéma sur dev puis `/deploy dev`.
- [ ] **Step 4 :** essai réel en dev :
  - par l'agent sur Chrome desktop ;
  - par l'utilisateur sur un iPhone (Ayumi installée) et sur un Android : compte coach qui inscrit un enfant → réception sur le téléphone du parent → toucher → écran compétition avec « Présent » / « Absent ».
- [ ] **Step 5 :** prod seulement sur demande explicite.
