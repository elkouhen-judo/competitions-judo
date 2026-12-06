---
title: Ayumi Technical Specification
version: 1.4
date_created: 2026-06-11
last_updated: 2026-06-21
owner: competitions-judo
tags:
  - architecture
  - technical-spec
  - supabase
  - vercel
  - security
---

# Introduction

This specification defines the technical constraints, interfaces, data contracts, security rules, and validation criteria for Ayumi.

## 1. Purpose & Scope

This specification covers:
- runtime surfaces;
- deployment routing behavior;
- Supabase data model constraints;
- authentication and session verification;
- security and secret handling;
- server-side API contracts;
- test automation and validation expectations.

This specification does not redefine product behavior already described in `docs/spec.md`.

## 2. Definitions

| Term | Definition |
|---|---|
| Supabase | Backend platform used for authentication, database access, and RPC support. |
| Vercel | Hosting platform serving the app shell and serverless API endpoints. |
| OAuth | Authentication flow used here for Google login through Supabase Auth. |
| RPC | Remote procedure call exposed through `/api/rpc`. |
| Service role | Privileged Supabase server role used by backend business operations. |
| Anon key | Public Supabase key used by the browser for session-related auth requests. |

## 3. Technical Requirements, Constraints & Guidelines

### 3.1 Runtime surfaces

- **ARC-001**: `Index.html` shall provide the mobile-first frontend app shell; each Vue view shall live in its own partial under `assets/views/*.html`, assembled into the shell by `api/app.js` (`renderIndexHtml`) without a build step.
- **ARC-002**: `api/*` shall provide the Vercel serverless backend surface.
- **ARC-003**: `supabase/migrations/*` shall contain a single canonical SQL schema file for fresh deployments and idempotent updates on existing deployments.
- **ARC-004**: `tests/*` shall contain automated Node.js validation for deployment, schema, and UI structure expectations.
- **ARC-005**: Backend RPC code shall compose shared auth/runtime helpers in `api/_core.js`, domain models and policies in `core/domain/*`, application orchestration in `core/services/*`, and persistence adapters in `core/repositories/*`.
- **ARC-006**: Domain objects shall not expose Supabase record serialization methods; repositories shall translate domain objects to persistence records.
- **ARC-007**: Domain code should express business concepts through value objects and aggregate language such as `PersonName`, domain identifiers, competition/combat drafts, `ManagedJudokaScope`, and competition combat recording behavior.
- **ARC-008**: Application services may normalize inbound and persistence records into canonical DTOs, but business invariants shall be enforced by domain factories, value objects, aggregate commands, and access scopes.
- **ARC-009**: Browser screens may be migrated progressively to Vue 3 while preserving existing screen IDs and global action entry points until the full frontend migration is complete. The Vue 3 browser runtime shall be vendored locally and served through `/api/client` before screen scripts.
- **ARC-010**: `api/mcp-oauth.js` shall implement the OAuth 2.1 authorization endpoint (`/mcp/authorize`, delegating end-user authentication to the existing Google/Supabase login), the token endpoint (`/mcp/token`, exchanging a PKCE-verified authorization code for a short-lived Ayumi-signed JWT MCP access token), Dynamic Client Registration (RFC 7591, `/mcp/register`, returning a self-contained signed `client_id` rather than persisting registrations server-side), and the unauthenticated `/.well-known/oauth-authorization-server` and `/.well-known/oauth-protected-resource` discovery metadata — consolidated into a single Vercel function to stay within the Hobby plan serverless function limit (see `tests/vercel-deployment.test.js`).
- **ARC-011**: `api/mcp.js` shall expose a remote MCP server speaking JSON-RPC 2.0 over HTTP, secured by Ayumi-issued JWT MCP access tokens, independent from Supabase access tokens.
- **ARC-013**: `api/ffjudo-sync.js` shall run the FFJDA agenda synchronisation (`core/services/ffjudo-sync.service.ts`), triggered once a week, on Monday, by Vercel Cron (`vercel.json` `crons`: `/api/ffjudo-sync`, `0 4 * * 1` UTC). Parsers live in `core/domain/ffjudo/` (ligue page embedded JSON, national HTML cards, organiser → ligue mapping); reads go through the RPC method `getFfjudoEvents` (`core/services/ffjudo-agenda.service.ts`).
- **ARC-014**: The synchronisation reads only `https://pays-de-la-loire-judo.ffjudo.com/evenement`, `https://judo-bretagne.ffjudo.com/evenement`, `https://nouvelle-aquitaine-judo.ffjudo.com/evenement` and `https://www.ffjudo.com/evenements/agenda/{N}` (at most 10 pages), sequentially, one request per second at most, `User-Agent: Ayumi-agenda/1.0 (+https://competitions-judo.vercel.app/)`, 10 s timeout per request, no new request after 40 s (`SYNC_BUDGET_MS`), a source yielding no event or an unrecognised template counts as failed; never `?mois=` nor `/recherches` URLs (robots.txt).
- **ARC-015** (NOTIF): `core/services/push-notifications.service.ts` sends Web Push with the `web-push` library, called by `saveClubCompetition` with the participations it created. Messages are built by `core/domain/notifications/convocation-notification.ts`. Sends run in parallel and the save waits for them at most 3 seconds; errors are logged, never raised. A device answering 404 or 410 is deleted. `subscribePush` accepts only `https` endpoints of the browser push services (`fcm.googleapis.com`, `*.push.apple.com`, `*.push.services.mozilla.com`, `*.notify.windows.com`), 1024 characters at most, so the server never posts to an address chosen by a user. `web-push` stays on the CommonJS 3.x line (4.x is ESM-only). `api/service-worker.js` shows every push (`showNotification`, no silent push) and, on touch, focuses the app window (`/`) with a `{ type: "ayumi-open-url" }` message (kept until the account is loaded) or opens `/#/competition?competition=<id>`.
- **ARC-012**: Structured combat search (`core/services/coach-assistant-search.ts`, `methods.searchCombats`) shall stay transport-agnostic and deterministic; it shall not call any LLM. It serves the MCP `combats.search` tool.

### 3.2 Vercel routing and runtime injection

- **VCL-001**: Vercel shall route `/api/rpc` directly to the RPC endpoint.
- **VCL-002**: Vercel shall route `/service-worker.js` to `/api/service-worker` and `/manifest.webmanifest` to `/api/manifest` before the catch-all app shell route.
- **VCL-003**: Vercel shall route all remaining non-API paths to `/api/app`.
- **VCL-004**: `/api/app` shall return `Index.html` assembled with its view partials (`assets/views/*.html`) and with runtime config injected into the HTML.
- **VCL-005**: Runtime config shall expose only public Supabase values required by the browser.
- **VCL-006**: The canonical production application URL shall be `https://competitions-judo.vercel.app/`.
- **VCL-007**: The canonical local development URL shall be `http://localhost:3100`, served via `vercel dev --listen 3100`.
- **VCL-008**: A separate Vercel project (`competitions-judo-dev`, production URL `https://competitions-judo-dev.vercel.app/`) shall provide a dev deployment environment, backed by its own Supabase project (independent schema and auth configuration from production), deployed from the `dev` git branch. Every dual-environment npm script carries an explicit suffix: `:prod` (`dev:prod`, `db:pull-env:prod`, `app:deploy:prod`, `redeploy:prod`) targets production; `:dev` (`dev:dev`, `db:pull-env:dev`, `app:deploy:dev`, `redeploy:dev`) targets the dev project explicitly (via `VERCEL_ORG_ID`/`VERCEL_PROJECT_ID` overrides), so no script silently mixes environments and no bare script name leaves the environment implicit.
- **VCL-009**: `terraform/` shall manage, as code, the Vercel project name/`node_version` and the Supabase Auth `site_url`/`uri_allow_list` for both environments (prod and dev), kept in sync with VCL-008/CFG-011. `terraform/modules/kiroku_project` shall hold environment-agnostic resource definitions (no hardcoded environment values); `terraform/environments/prod` and `terraform/environments/dev` shall each be an independent root module with its own state, calling that shared module with environment-specific values, so each environment can be planned/applied on its own without touching the other's state. Project creation, build/install commands (owned by `vercel.json`, VCL-010/VCL-011), and sensitive environment variables stay outside Terraform's scope — see `terraform/README.md` for rationale and the required one-time `terraform import`.
- **VCL-010**: `npm run build:styles` (Tailwind CSS compilation from `assets/app.tailwind.css` to `assets/app.css`) and `npm run build:assets` (`scripts/build-assets.js`, esbuild transpilation) shall run via `postinstall` so the compiled CSS and `assets/dist/*` files consumed by `/api/styles` and `/api/client` exist before Vercel bundles the serverless functions.
- **VCL-011**: `npm run build:core` (`scripts/build-core.js`, esbuild transpilation) shall run via `postinstall` (after `build:assets`) so the compiled `core-dist/*` files required by `.ts`-backed `core/` modules (via thin `core/**/*.js` shims) exist before Vercel bundles the serverless functions.
- **VCL-012**: The browser shall register a root-scoped service worker that serves the app shell (`/`, `/api/styles`, `/api/client`, `/manifest.webmanifest`, `/assets/fonts/*`) from its cache and shall keep `/api/rpc` network-only.
- **VCL-012a**: The service worker shall refresh the cached `/` in the background on each launch; a new version applies at the next launch.
- **VCL-012b**: The service worker cache name shall carry the JS and CSS content hashes; a deployment installs a new cache and deletes the previous one.
- **VCL-021**: `npm run build:assets` shall produce `assets/dist/client.min.js`, `assets/dist/styles.min.css` and `assets/dist/asset-manifest.json` (content hashes).
- **VCL-022**: `/api/app` shall reference `/api/client?v=<hash>` and `/api/styles?v=<hash>`; a request carrying the current hash is answered with `Cache-Control: public, max-age=31536000, immutable`, any other with `no-cache`.
- **VCL-023**: The font shall be served by the app from `/assets/fonts/` (`woff2`, `font-display: swap`); the page shall not request any third-party stylesheet.
- **VCL-024**: `vercel.json` shall pin functions to `dub1`, the Vercel region next to the production Supabase project (`eu-west-1`). The dev Supabase project is in `eu-central-1`.
- **VCL-025**: `/api/rpc` shall return a `Server-Timing` header (`total`, `auth`, `supabase` with request and stage counts) and log the same values with the method name.
- **VCL-026**: `vercel.json` shall cap every function at `maxDuration: 60` seconds, enough for the FFJDA synchronisation (about 8 s measured on 2026-11-22).
- **VCL-027** (PWA-1): `api/app.js` serves `/a-propos` from `api/_about.js` (no dedicated function: the Hobby plan allows 12). The page is server-rendered HTML using the app stylesheet and `:root` tokens, with a small inline script for `beforeinstallprompt`, phone detection and standalone detection; the service worker does not cache it.
- **VCL-028** (NOTIF-011): Vercel Cron calls `/api/convocation-reminders` at `0 17 * * *` (UTC) with `Authorization: Bearer <CRON_SECRET>`; any other request gets 401. The function waits for every send (60 s at most) and returns `{ j5, veille, sent }`.
- **VCL-013**: Browser reads without a local snapshot and mutations outside the offline queue shall fail explicitly when offline; supported offline mutations shall be queued locally, and slow mobile requests shall abort with a user-facing error.
- **VCL-020**: The client router shall encode shareable navigation context in the URL hash and restore it after reload.
- **VCL-014**: Offline business data caching shall be implemented in browser storage and shall not change the `/api/rpc` network-only service worker strategy.
- **VCL-015**: Offline mutation replay shall call the same authenticated `/api/rpc` methods used by connected actions; no offline path shall bypass server-side authorization or validation.
- **VCL-016**: Cached business data and pending offline operations shall be partitioned by authenticated user identity so a later user on the same browser cannot read another user's sports data.
- **VCL-017**: Pending offline operations shall include a stable local operation identifier, operation type, payload, user identity, creation timestamp, and status among `pending`, `syncing`, `synced`, `failed`, or `conflict`.
- **VCL-018**: Offline synchronization shall replay pending operations in creation order and mark an operation as synchronized only after the backend confirms success.
- **VCL-019**: If replay fails because of backend permission, validation, or conflict errors, the browser shall keep the local operation with the backend error details needed to render an actionable user-facing state.

### 3.3 Data model constraints

- **DAT-001**: Main business tables are `judokas`, `parent_judokas`, `clubs`, `coach_clubs`, `club_competitions`, `competitions`, and `combats`.
- **DAT-001a**: `clubs.id_club` is the club business identifier; `clubs.nom` is unique case-insensitively. `judokas.club_id` optionally references the judoka's main club and `judokas.club_ids` (text array, GIN index, constraint `judokas_main_club_member`) lists all their clubs (CLUB-001), `club_competitions.club_id` references the owning club, and `coach_clubs (id_coach, id_club)` links a coach to the clubs they coach. Club references use `on delete restrict`; a club can only be deleted once empty.
- **DAT-001b**: `judokas.is_admin` stores admin rights independently of `judokas.role`, so a `COACH` can also be admin. A user is admin when `role = ADMIN` or `is_admin = true`.
- **DAT-002**: `access_invitations` shall store admin-managed pending access invitations for first-time users together with the invited target profile type.
- **DAT-003**: `club_competitions.id_club_competition` is the club event business identifier.
- **DAT-004**: Business identifiers shall remain text fields.
- **DAT-005**: `judokas.id_judoka` is the judoka business identifier.
- **DAT-006**: `parent_judokas.id_parent` and `parent_judokas.id_judoka` define the parent-child link.
- **DAT-007**: `competitions.id_competition` is the competition business identifier.
- **DAT-008**: `combats.id_combat` is the combat business identifier.
- **DAT-009**: `competitions.id_judoka` references the owning judoka.
- **DAT-010**: `combats.id_judoka` references the concerned judoka.
- **DAT-011**: `combats.id_competition` references the parent competition.
- **DAT-012**: `competitions.club_competition_id` optionally links an individual competition participation to a club competition.
- **DAT-013**: Competition deletion shall cascade to combats.
- **DAT-014**: Deleting a club competition shall detach every linked individual competition by clearing `competitions.club_competition_id`, preserving those individual competitions, combats, and rankings.
- **DAT-015**: Removing a single participant from a club competition whose date is strictly in the future shall delete that judoka's individual competition row, cascading to its combats per DAT-013, instead of clearing `competitions.club_competition_id`; removing a participant from a club competition whose date is today or in the past is rejected per COMP-026.
- **DAT-016**: `judokas.profile_type` shall store the immutable underlying profile type among `JUDOKA` and `PARENT`.
- **DAT-017**: `judokas.role` shall store the structural access level among `NORMAL`, `COACH`, and `ADMIN`.
- **DAT-018**: If privileged rights are revoked, `judokas.role` shall resolve back to `NORMAL` without changing `judokas.profile_type`.
- **DAT-019**: The migration shall not seed any user account nor contain personal data. The first admin is designated by a one-off query setting `judokas.is_admin = true` on an existing profile.
- **DAT-020**: `judokas.annee_naissance` shall remain absent; the application shall not store judoka birth years for privacy reasons.
- **DAT-021**: `judokas.categorie_age` shall store the age category as a text field among `Poussinet`, `Poussin`, `Benjamin`, `Minime`, `Cadet`, `Junior`, `Senior`, `Vétéran`, or empty string.
- **DAT-022**: `judokas.genre` shall store the judoka's gender as a text field among `Homme`, `Femme`, or empty string.
- **DAT-023**: `judokas.annee_categorie` shall store the year within the age category as a text field, validated against the valid year count for that age category (`1`/`2` for Poussinet/Poussin/Benjamin/Minime, `1`/`2`/`3` for Cadet/Junior, not applicable for Senior/Vétéran), or empty string.
- **DAT-024**: `judokas.categorie_poids` and `competitions.categorie_poids` shall be validated against the official FFJDA weight category list for the given age category (and gender, for judokas) defined in `core/domain/category-reference.ts`. Age categories without official weight divisions (Poussinet, Poussin) shall use an empty value rather than free text. Vétéran reuses the Senior weight scale.
- **DAT-025**: `judokas.lateralite` shall store the judoka's handedness as a text field among `Droitier`, `Gaucher`, or empty string.
- **DAT-026**: The unused competition field for actual weigh-in shall remain absent.
- **DAT-027**: `competitions.classement` shall store the final ranking/result used by judoka season statistics, among `1er`, `2e`, `3e`, `4e`, `5e`, `6e`, `7e`, `8e`, `Non classé`, or an empty value before finalization.
- **DAT-028**: `competitions.niveau` shall store the competition level as a text field among `Départemental`, `Régional`, `National`, `International`, or empty string.
- **DAT-029**: `club_competitions` shall not contain a weight category column; club events only share name, date, age category, and participant links, while linked individual `competitions` keep their own optional `categorie_poids`.
- **DAT-030**: `club_competitions.niveau` shall store the shared club event level, propagated to linked individual `competitions.niveau` when participants are created or resynchronized.
- **DAT-031**: Result values in `combats` shall use the strict canonical labels `Victoire`, `Défaite`, or `Egalité`. Legacy values or complex scoring states are deprecated for the MVP baseline.
- **DAT-032**: `combat_scores` shall store the repeatable list of scoring techniques for a combat (one row per score), each referencing `combats.id_combat` with cascade delete, and an explicit `ordre` column preserving entry order.
- **DAT-033**: Judoka season statistics shall be computed on a season running from September 1st to August 31st.
- **DAT-036** (CONV-001): `club_competitions` stores the convocation in `lieu` (text, `''` by default), `date_limite_reponse` (date, nullable) and `message_convocation` (text, `''` by default).
- **DAT-039** (ROL-007): The trigger `coach_clubs_sync_role` on `coach_clubs` keeps `judokas.role` equal to `COACH` exactly while the account coaches at least one club (`public.sync_coach_role`), whatever the writer. The legacy role value `ADMIN` is migrated to the `is_admin` flag; services never write the coach or admin role directly.
- **DAT-040** (CLUBADM-008): `club_membership_requests` holds second-membership requests: `id_request`, `id_judoka`, `id_club`, `requested_by`, `status` among `pending`, `accepted`, `refused`, `cancelled`, `created_at`, `decided_by`, `decided_at`. A partial unique index keeps one `pending` request per judoka; a decision patches only a row still `pending`. Rows follow the judoka and the club on delete. Service role only.
- **DAT-041** (NOTIF-001): `push_subscriptions` holds one Web Push subscription per device: `endpoint` (primary key), `id_judoka` (the subscribed account, `on delete cascade`), `p256dh`, `auth`, `created_at`, `last_success_at`. Re-subscribing a device upserts on `endpoint`, moving it to the current account. Service role only (RLS, no `anon`/`authenticated` grant).
- **DAT-042** (NOTIF-011): `competitions.rappel_j5_envoye_le` and `competitions.rappel_veille_envoye_le` (timestamptz, nullable) record that a reminder left for the participation, even when no device was subscribed, so it is never sent twice.
- **DAT-038** (CLUBADM-001): `club_admins (id_admin, id_club)` links a club admin account to a club, with `on delete cascade` on both sides, service-role access only. The account read embeds it, so the access scope costs no extra request.
- **DAT-037** (CONV-002): `competitions` stores the presence answer in `presence` (`''`, `PRESENT` or `ABSENT`, checked by `competitions_presence_valid`) and its time in `presence_repondue_le` (timestamptz, nullable). Participation reads embed the convocation through `competitions_club_competition_id_fkey`; the `savePresence` RPC checks the scope, the club coach and the deadline server-side.
- **DAT-034**: `ffjudo_events` stores the FFJDA agenda keyed by `event_key` (`fed:<federal id>`, `loc:<host>:<site id>`, `nat:<slug>:<start date>`), with dates, type, place, town, postal code, organiser, resolved ligue, source URL, organiser website, `sources` (hosts that listed it) and `synced_at`. It has no contact nor FFJDA level column.
- **DAT-035**: `ffjudo_sync_runs` journals each synchronisation: start and end, status among `ok`, `partial`, `error`, per-source status and count, distinct event count.

### 3.3b Data access performance

- **PERF-001**: The user context shall cost at most 2 Supabase requests (account with its coached clubs and children, then the judokas in scope) and shall be computed once per RPC call.
- **PERF-002**: Independent reads of one RPC shall be sent in parallel.
- **PERF-003**: Every list read shall carry a stable `order`, an explicit `limit` and `Prefer: count=exact`; when the announced total is not reached, the remaining pages are read, and an incomplete list raises an error.
- **PERF-004**: A coach scope shall be filtered by club (`judokas.club_ids=ov.{…}` filter or join), never by a list of judoka ids in the URL; id lists are sent in batches of 100, in parallel.
- **PERF-010**: `getInitialData` reads the `clubs` table once, in parallel with the other reads. It returns `clubs` (the clubs coached by the user) and `clubNames` (the clubs of the user and of the judokas in scope, CLUB-010).
- **PERF-005**: `getInitialData` shall load the current season and upcoming competitions, with each competition's combat results embedded (`combats(resultat)`); `getSeasonCompetitions` loads one past season on demand.
- **PERF-006**: Combats shall be read with their points in one request (`combat_scores(*)`); combat points are written in one insert.
- **PERF-007**: A write RPC shall return the saved element (`competition`, `combat`, `clubCompetition`, `competitions`); the browser updates its state and cache. `getInitialData` is only called at opening, when back online and after a CSV import.
- **PERF-009**: `getCoachDashboard` shall cost at most 3 Supabase requests, whatever the number of participations: 2 for the user context, 1 call to the SQL function `coach_dashboard_data`, sent in parallel with the judokas read. The function returns the competitions of the scope (clubs or judokas allowed, dates, age category), the combats of the selected competitions and their points, and computes nothing; the statistics stay in TypeScript. The coach access check stays in the Vercel function, before the call. A read-only RPC (`supabaseRpc(..., { readOnly: true })`) does not clear the request's memoized reads.
- **PERF-008**: `getAdminsManagement` and `getUsersPage` shall return users by pages of 10, read by cursor (`nom`, `prenom`, `id_judoka`), with the search applied by the server.

### 3.4 Authentication and authorization

- **AUTH-001**: Authentication shall use Google through Supabase Auth.
- **AUTH-002**: The OAuth callback shall complete in the browser runtime.
- **AUTH-003**: The browser shall persist the Supabase session locally.
- **AUTH-004**: Browser logout shall call Supabase Auth logout when possible, clear the locally persisted session, and return to the login screen.
- **AUTH-005**: Password-based login shall remain unsupported.
- **AUTH-006**: Magic-link login shall remain unsupported.
- **AUTH-007**: Business API calls shall send `Authorization: Bearer <access_token>` to `/api/rpc`.
- **AUTH-008**: The backend shall verify the access token inside the function: signature (project JWKS for `ES256`/`RS256`, or `SUPABASE_JWT_SECRET` of at least 32 characters for `HS256`), expiry, and issuer `<SUPABASE_URL>/auth/v1`. No call to `/auth/v1/user` is made.
- **AUTH-008a**: The project JWKS shall be cached in memory for 10 minutes and re-read when a token carries an unknown key id, at most once every 30 seconds per function instance.
- **AUTH-008b**: Accepted limit: a revoked session stays valid until its access token expires (1 h).
- **AUTH-009**: The backend shall read the email from the verified token before applying business permissions.
- **AUTH-010**: Effective application permissions shall be derived from `judokas.role` plus `judokas.profile_type`. `COACH` grants sports visibility and mutations over club sports data; `ADMIN` grants access governance only and does not inherit coach permissions.
- **AUTH-010a**: A coach's sports scope shall be resolved server-side as the judokas whose `club_ids` overlap the coach's `coach_clubs` (plus their own profile), carried by the same managed-judoka scope as parents; every service (competitions, combats, club competitions, dashboard, combat search, MCP) shall filter on it. The dashboard and the combat search cover the judokas of the chosen clubs only: the coach's own profile counts there only when it belongs to one of those clubs (MULTI-5).
- **AUTH-011**: A Google signup shall be allowed when the email already exists on an imported `judokas` profile.
- **AUTH-012**: Backend profile registration shall reject any email that is neither already linked to a judoka profile nor present in `access_invitations`.
- **AUTH-013**: A Supabase `before-user-created` hook shall reject Google signups whose verified email is neither linked to an existing imported profile nor present in `access_invitations`, except for pre-seeded admin accounts explicitly allowed by the backend.
- **AUTH-014**: When Google signup is rejected by the invitation hook, the browser shall return to the login screen with an explicit invitation-required message rather than a generic OAuth failure.
- **AUTH-015**: Backend profile registration shall create the initial profile type from `access_invitations.invited_profile_type`.
- **AUTH-016**: Backend profile registration shall always create the initial access role as `NORMAL`.
- **AUTH-017**: Backend profile registration shall create only the initial invited profile.
- **AUTH-018**: A child profile may store a verified email to support direct Google login without changing the child role to `PARENT`, `COACH`, or `ADMIN`.
- **AUTH-019**: Child management mutations shall be restricted to users whose immutable `profile_type` is `PARENT`.
- **AUTH-020**: MCP authentication shall chain Google login to Supabase session verification, then Ayumi email and role resolution, then OAuth 2.1 authorization-code issuance, then Ayumi-signed JWT MCP access token exchange.
- **AUTH-021**: Any authenticated Ayumi user (`COACH`, `ADMIN`, `PARENT`, or `JUDOKA`) may obtain an MCP authorization code or access token; the scopes minted at the authorize step (not a hard rejection) are what constrain a `PARENT`/`JUDOKA` caller to their own perimeter.
- **AUTH-022**: MCP authorization shall assign scopes only from a fixed Ayumi MCP scope vocabulary based on the resolved caller role (full sports read/write for `COACH`, access-governance scopes only and no judoka/competition/combat scopes for `ADMIN`, judoka/competition/combat read-write limited to the caller's own managed judokas for `PARENT`/`JUDOKA`), and `/api/mcp` shall enforce those scopes again on each authenticated MCP request and filter `tools/list` to callable tools only.
- **AUTH-023**: The MCP token endpoint shall require PKCE (`code_verifier` matching the `code_challenge` bound to the authorization code via SHA-256) before issuing an access token; requests without a valid verifier shall be rejected with `invalid_grant`.
- **AUTH-024**: The MCP authorization endpoint shall verify that the requested `redirect_uri` exactly matches one of the URIs registered for the `client_id`, and shall never redirect to an unregistered URI.

### 3.5 Security and secrets

- **SEC-001**: Business Supabase operations shall run server-side only.
- **SEC-002**: Supabase roles `anon` and `authenticated` shall not have direct access to business tables.
- **SEC-003**: Business table grants shall be limited to the server-side `service_role`.
- **SEC-004**: `SUPABASE_SERVICE_ROLE_KEY` shall never be sent to the browser.
- **SEC-005**: When the service role key is an `sb_secret_...` key, it shall be sent only in the `apikey` header and not as `Authorization: Bearer`.
- **SEC-006**: Missing or invalid bearer tokens shall cause explicit request rejection.
- **SEC-008**: `/api/ffjudo-sync` shall reject (401) any request whose `Authorization` header is not exactly `Bearer <CRON_SECRET>` (constant-time comparison), and shall refuse every request when `CRON_SECRET` is not set.
- **SEC-009**: FFJDA organiser contact fields (`contactNom`, `contactTelephone`, `contactEmail`) and free text (`contenu`, `intro`, `commentaires`) shall be dropped by the parser and never reach storage, logs or the browser.
- **SEC-007**: MCP JWT signing (access tokens, authorization codes, and registered client identifiers) shall use a dedicated server-side secret (`MCP_JWT_SECRET`) distinct from Supabase and Google credentials, with each token kind segregated by a distinct `aud` claim.

### 3.6 Platform and configuration

- **PLT-001**: Node.js version shall remain `>=20`.
- **CFG-001**: `SUPABASE_URL` is required.
- **CFG-002**: `SUPABASE_ANON_KEY` is required.
- **CFG-003**: `SUPABASE_SERVICE_ROLE_KEY` is required.
- **CFG-003a**: `SUPABASE_JWT_SECRET` is optional; it is only used for projects that still sign access tokens with `HS256`.
- **CFG-004**: Google Auth provider must be enabled in Supabase Auth.
- **CFG-005**: Google OAuth callback `https://<project-ref>.supabase.co/auth/v1/callback` must be allowed in Google configuration.
- **CFG-006**: The public Vercel URL must be allowed in Supabase redirect URLs.
- **CFG-006a**: The public Vercel URL is `https://competitions-judo.vercel.app/`.
- **CFG-006b**: `http://localhost:3100` must also be allowed in Supabase redirect URLs to support local development.
- **CFG-007**: Supabase Auth must configure the `before-user-created` hook to call `public.hook_check_invited_signup`.
- **CFG-008**: The hook migration shall grant `supabase_auth_admin` the schema, function, table, and RLS access needed to read `judokas` and `access_invitations`.
- **CFG-011**: Each deployment environment (production, dev) shall use its own dedicated Supabase project (own `SUPABASE_URL`/`SUPABASE_ANON_KEY`/`SUPABASE_SERVICE_ROLE_KEY`, own Google OAuth redirect URI, own copy of the schema migration); environment variables and data shall never be shared across Supabase projects.
- **CFG-012**: Environment configuration shall provide `MCP_JWT_SECRET`; `MCP_TOKEN_TTL_SECONDS` is optional and configures the MCP token lifetime when set.
- **CFG-015**: `CRON_SECRET` is required for `/api/ffjudo-sync`; Vercel sends it to the cron call. Each environment has its own value.
- **CFG-014**: Local Supabase backups shall use environment-specific PostgreSQL connection strings stored outside Git, retain seven timestamped backup directories, and require explicit confirmation before restoration.
- **CFG-016** (NOTIF): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (`mailto:` or `https:` URL) enable Web Push; each environment has its own key pair, set in Vercel outside Terraform. When one is missing, no notification is sent and the activation entry is hidden. `VAPID_PUBLIC_KEY` reaches the browser through `KIROKU_RUNTIME_CONFIG.vapidPublicKey`; the private key never does.
- **CFG-017** (NAV-8): `RGPD_CONTACT_EMAIL`, set in Vercel and never versioned, is the contact address of « Données personnelles » and of the account menu « Contact ». It reaches the browser through `KIROKU_RUNTIME_CONFIG.contactEmail`; when empty, the page asks to go through the coach and the menu shows no « Contact ».

### 3.7 Backup and restoration

- **BKP-001**: The local backup job shall export the Supabase schema, data, and exportable roles into `backups/supabase/<environment>/<timestamp>/`.
- **BKP-002**: Each backup shall include a SHA-256 manifest for integrity verification.
- **BKP-003**: The macOS cron job shall run the production backup daily and retain the seven most recent successful backups.
- **BKP-004**: Restoration shall require an explicit confirmation and shall require an additional confirmation for production targets.
- **BKP-005**: Restoration shall preserve environment separation by requiring an explicit source and target environment.
- **BKP-006**: Backup connection strings and generated backup data shall remain outside version control.
- **BKP-007**: Supabase Auth configuration, API keys, and Storage objects shall be treated as separate recovery items and shall not be assumed to be restored by the local database dump.

### 3.8 Local validation gates

- **GAT-001**: Validation gates shall run locally; the project has no CI/CD pipeline.
- **GAT-002**: `npm run check` shall run `tsc`, `eslint` and `prettier --check`; any error fails it.
- **GAT-003**: Git hooks shall live in `.githooks/` and be enabled by `postinstall` (`core.hooksPath`); outside a git repository the step shall do nothing.
- **GAT-004**: The `pre-commit` hook shall run `npm run check`; the `pre-push` hook shall run `npm test`.
- **GAT-005**: `app:deploy:dev` and `app:deploy:prod` shall refuse to publish uncommitted tracked changes, then run `npm run check` and `npm test`.
- **GAT-006**: `app:deploy:prod` shall additionally require the `main` branch, identical to its upstream.
- **GAT-007**: After publishing, the deploy scripts shall check that `/` and `/api/client` answer `200` on the target URL.
- **GAT-008**: `db:deploy` shall back up the Supabase project targeted by `.env.local` before applying the migration, and shall abort if the backup fails or the project is unknown.
- **GAT-009**: `--no-verify` (git) and `--skip-backup` (`db:deploy`) are emergency bypasses only.
- **GAT-010**: No personal data shall be committed. `scripts/check-personal-data.js` refuses real e-mail addresses (only fictional domains such as `example.com` and public organisation addresses are allowed), real database identifiers (`JUDO…`, `CLUB…` + 32 hex), mobile numbers (demo numbers such as `0600000000` allowed) and the real names and e-mails listed in `.personal-data-denylist`. That file is ignored by git and generated from the prod database by `npm run privacy:refresh`. The check runs on the lines added to each commit (`pre-commit`), on each commit message (`commit-msg`), and on all tracked files and all commit messages before each deployment (`predeploy`, `npm run privacy:check`).

### 3.9 Design system

- **UI-TOK-001**: Colors, border radii and spacing of the app shall come from the CSS variables declared once in `:root` of `assets/app.tailwind.css`: no hexadecimal color nor `rgba()` outside `:root` (overlay, tints and shadows are tokens: `--overlay`, `--hover-tint`, `--shadow-*`), every border radius is `0`, `50%` or one of `--radius-sm` (6px), `--radius` (12px), `--radius-card` (16px), `--radius-pill`, every gap, padding and margin uses `--space-0-5` (2px), `--space-1` to `--space-6` (4–24px), `--space-8` (32px), `--space-10` (40px), `--space-14` (56px) or `--touch-min` (44px), a negative margin is written `calc(-1 * var(--space-n))`, except the bar clearances inside `calc(… + env(safe-area-inset-bottom))`. `tests/design-tokens.test.js` enforces it.
- **UI-TOK-004**: Typography of the app shall come from the CSS variables of `:root`: every `font-size` is one of `--font-size-2xs` (11px), `-xs` (12px), `-sm` (13px), `-md` (14px), `-base` (16px), `-lg` (18px), `-xl` (20px), `-2xl` (22px), `-3xl` (24px), `-4xl` (30px), `--font-size-brand` or `--font-size-display` (fluid `clamp()`); every `font-weight` one of `--font-weight-regular` (400), `-medium` (500), `-semibold` (600), `-bold` (700), `-extrabold` (800); every `line-height` one of `--line-height-none` (1), `-tight` (1.1), `-snug` (1.2), `-normal` (1.3), `-relaxed` (1.4), `-body` (1.55); every `letter-spacing` `0`, `normal` or one of `--letter-spacing-tight` (−0.02em), `-wide` (0.04em), `-caps` (0.06em); `inherit` stays allowed; `@font-face` is exempt; no Tailwind type utility in `@apply`. `tests/design-tokens.test.js` enforces it.
- **UI-TOK-005**: Every `var(--x)` without fallback in `assets/app.tailwind.css` refers to a declared variable: a missing token is a test failure, not a silent `0`. `tests/design-tokens.test.js` enforces it.
- **UI-TOK-006**: Belt colors are tokens `--belt-white`, `--belt-yellow`, `--belt-orange`, `--belt-green`, `--belt-blue`, `--belt-brown`, `--belt-black`, with `--belt-edge` outlining light belts. `ui.getBeltBackground()` maps a value of `BELT_COLORS` to one token, or to a two-half gradient for a two-color belt (UIX-044).
- **UI-TOK-002**: Each state has one hue: `--success` is `--win`, `--warning` is `--pending`.
- **UI-TOK-003**: The design system « Ayumi design system » (claude.ai Design System artifact) mirrors these variables in its `tokens.json` and documents the components and usage rules; the « Ayumi ergonomie » mockups load its `tokens.css`. A token added or changed in `:root` is copied there, with the compiled `assets/app.css` as `components/bundle.css` for the component previews, then the copy installed on the mockups canvas is refreshed.

### 3.10 Showcase site

- **SITE-001**: The showcase site « Ayumi en images » is published by GitHub Pages from the `gh-pages` branch. `node scripts/site-demo/run.js` rebuilds it into `output/site/`: a local Supabase stack (Docker, project schema) filled with fictional data (`scripts/site-demo/seed.js`), the real `api/` handlers served locally, each journey played in Chromium at 390 px with person names blurred. Page texts live in `scripts/site-demo/site-journeys.json`. No production or development data is used.

## 4. Interfaces & Data Contracts

### 4.1 Runtime surfaces

| Surface | Type | Purpose |
|---|---|---|
| `Index.html` | Frontend app shell | Browser UI |
| `assets/views/*.html` | Frontend view partials | One Vue view per file, assembled into `Index.html` by `/api/app` |
| `assets/app.tailwind.css` | Frontend style source | Tailwind CSS entry file compiled by `npm run build:styles` |
| `assets/app.css` | Frontend style output | Generated CSS served by `/api/styles` |
| `/api/app` | Vercel serverless endpoint | Returns HTML and injects runtime config |
| `/api/rpc` | Vercel serverless endpoint | Executes authenticated business methods |
| `api/_core.js` | Shared backend core | Shared auth, Supabase helpers, and method composition |
| `core/domain/*` | Backend domain model | Entities, value objects, business policies, and domain services |
| `core/services/*` | Backend application services | Use-case orchestration over the domain |
| `core/repositories/*` | Backend persistence adapters | Data access for business aggregates and mapping from domain objects to Supabase records |
| `supabase/migrations/*` | SQL migrations | Schema and DB-side logic |
| `/api/client` | Vercel serverless endpoint | Concatenates frontend JS, including files compiled from `assets/*.ts` into `assets/dist/*` |
| `assets/dist/*` | Build output (gitignored) | esbuild-transpiled `assets/*.ts` sources, produced by `npm run build:assets` (`scripts/build-assets.js`) |
| `core-dist/*` | Build output (gitignored) | esbuild-transpiled `core/**/*.ts` sources, produced by `npm run build:core` (`scripts/build-core.js`) and required via thin `core/**/*.js` shims |

### 4.2 Vercel routing contract

| Route | Destination | Behavior |
|---|---|---|
| `/api/rpc` | `/api/rpc` | Receives POST JSON requests for business actions |
| `/service-worker.js` | `/api/service-worker` | Serves the root-scoped service worker that caches the app shell |
| `/manifest.webmanifest` | `/api/manifest` | Serves the installable app manifest |
| `/(.*)` | `/api/app` | Serves the application shell for all other paths |

### 4.3 `/api/app` response contract

The endpoint returns HTML with runtime configuration injected into the page:

```html
<script>
  window.KIROKU_RUNTIME_CONFIG = {
    runtime: "vercel",
    appUrl: "<public-app-url>",
    supabaseUrl: "<public-supabase-url>",
    supabaseAnonKey: "<public-anon-key>"
  };
</script>
```

## 5. Related Specifications / Further Reading

- `docs/spec.md` - functional requirements, roles, acceptance criteria, and business edge cases
