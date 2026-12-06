const test = require("node:test");
const assert = require("./helpers/relaxed-assert");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const appHandler = require(path.join(root, "api", "app.js"));
const html = appHandler.renderIndexHtml();
const css = fs.readFileSync(path.join(root, "assets", "app.css"), "utf8");
const notificationsClient = fs.readFileSync(
  path.join(root, "assets", "dist", "app-notifications.js"),
  "utf8"
);
const client = [
  fs.readFileSync(path.join(root, "assets", "vendor/vue.global.prod.js"), "utf8"),
  fs.readFileSync(path.join(root, "assets", "dist", "app-ui.js"), "utf8"),
  notificationsClient,
  ...[
    "app-auth.js",
    "app-screen-projections.js",
    "app-screen-login.js",
    "app-screen-home.js",
    "app-judoka-presentation.js",
    "app-screen-judoka.js",
    "app-competition-form-helpers.js",
    "app-screen-competition-form.js",
    "app-screen-club-competition.js",
    "app-screen-combat-form.js",
    "app-screen-competition.js",
    "app-screen-admins.js",
    "app-screen-coach-dashboard.js",
    "app-runtime.js",
    "app.js"
  ].map((file) => fs.readFileSync(path.join(root, "assets", "dist", file), "utf8"))
].join("\n");
const serviceWorkerHandler = require(path.join(root, "api", "service-worker.js"));
const serviceWorkerSource = serviceWorkerHandler.renderServiceWorker();
const vercel = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
const appShell = fs.readFileSync(path.join(root, "api", "app.js"), "utf8");
const core = fs.readFileSync(path.join(root, "api", "_core.js"), "utf8");
const coreIndex = fs.readFileSync(path.join(root, "core", "index.js"), "utf8");
const builtCoachDashboardService = fs.readFileSync(
  path.join(root, "core-dist", "services", "coach-dashboard.service.js"),
  "utf8"
);
const permissionsShim = fs.readFileSync(path.join(root, "core", "auth", "permissions.js"), "utf8");
const adminService = fs.readFileSync(
  path.join(root, "core", "services", "admin.service.ts"),
  "utf8"
);
const competitionsService = fs.readFileSync(
  path.join(root, "core", "services", "competitions.service.ts"),
  "utf8"
);
const profileService = fs.readFileSync(
  path.join(root, "core", "services", "profile.service.ts"),
  "utf8"
);
const registrationService = fs.readFileSync(
  path.join(root, "core", "services", "registration.service.ts"),
  "utf8"
);
const userContextService = fs.readFileSync(
  path.join(root, "core", "services", "user-context.service.ts"),
  "utf8"
);
const permissions = fs.readFileSync(
  path.join(root, "core", "domain", "access", "permission-policy.ts"),
  "utf8"
);
const accessInvitationDomain = fs.readFileSync(
  path.join(root, "core", "domain", "access", "access-invitation.ts"),
  "utf8"
);
const competitionDomain = fs.readFileSync(
  path.join(root, "core", "domain", "competitions", "competition.ts"),
  "utf8"
);
const seasonDomain = fs.readFileSync(path.join(root, "core", "domain", "season.ts"), "utf8");
const seasonStatisticsDomain = fs.readFileSync(
  path.join(root, "core", "domain", "season-statistics.ts"),
  "utf8"
);
const judokaDomain = fs.readFileSync(
  path.join(root, "core", "domain", "access", "judoka.ts"),
  "utf8"
);
const judokasRepository = fs.readFileSync(
  path.join(root, "core", "repositories", "judokas.repository.ts"),
  "utf8"
);
const invitationsRepository = fs.readFileSync(
  path.join(root, "core", "repositories", "invitations.repository.ts"),
  "utf8"
);
const supabaseClient = fs.readFileSync(
  path.join(root, "core", "infra", "supabase-client.js"),
  "utf8"
);
const textHelpers = fs.readFileSync(path.join(root, "core", "shared", "text.ts"), "utf8");
const sessionAuth = fs.readFileSync(path.join(root, "core", "auth", "session.js"), "utf8");
const rpc = fs.readFileSync(path.join(root, "api", "rpc.js"), "utf8");
const { CANONICAL_PRODUCTION_APP_URL, getCanonicalRedirectUrl, getRuntimeAppUrl } =
  appHandler.__internal;
const migrationFiles = fs
  .readdirSync(path.join(root, "supabase", "migrations"))
  .filter((file) => file.endsWith(".sql"))
  .sort();
const supabaseSchema = migrationFiles
  .map((file) => fs.readFileSync(path.join(root, "supabase", "migrations", file), "utf8"))
  .join("\n");
const uiBundle = `${html}\n${css}\n${client}`;

test("vercel config routes the app shell and rpc endpoint", () => {
  assert.equal(vercel.version, 2);
  assert.equal(vercel.installCommand, "npm install --include=dev");
  assert.deepEqual(vercel.rewrites[0], {
    source: "/service-worker.js",
    destination: "/api/service-worker"
  });
  assert.deepEqual(vercel.rewrites[1], {
    source: "/manifest.webmanifest",
    destination: "/api/manifest"
  });
  assert.deepEqual(vercel.rewrites[2], {
    source: "/sample-users-import.csv",
    destination: "/api/sample-users-import"
  });
  assert.deepEqual(vercel.rewrites[3], {
    source: "/api/rpc",
    destination: "/api/rpc"
  });
  assert.deepEqual(vercel.rewrites[4], {
    source: "/mcp",
    destination: "/api/mcp"
  });
  assert.deepEqual(vercel.rewrites[5], {
    source: "/mcp/authorize",
    destination: "/api/mcp-oauth"
  });
  assert.deepEqual(vercel.rewrites[6], {
    source: "/mcp/register",
    destination: "/api/mcp-oauth"
  });
  assert.deepEqual(vercel.rewrites[7], {
    source: "/mcp/token",
    destination: "/api/mcp-oauth"
  });
  assert.deepEqual(vercel.rewrites[8], {
    source: "/.well-known/oauth-authorization-server",
    destination: "/api/mcp-oauth"
  });
  assert.deepEqual(vercel.rewrites[9], {
    source: "/.well-known/oauth-protected-resource",
    destination: "/api/mcp-oauth"
  });
  assert.deepEqual(vercel.rewrites[10], {
    source: "/confidentialite",
    destination: "/api/privacy"
  });
  assert.deepEqual(vercel.rewrites[11], {
    source: "/rgpd",
    destination: "/api/privacy"
  });
  assert.deepEqual(vercel.rewrites[12], {
    source: "/(.*)",
    destination: "/api/app"
  });
});

test("vercel deployment stays within the Hobby plan serverless function limit", () => {
  const apiDir = path.join(root, "api");
  const functionFiles = fs
    .readdirSync(apiDir)
    .filter((file) => file.endsWith(".js") && !file.startsWith("_"));
  assert.ok(
    functionFiles.length <= 12,
    `Expected at most 12 serverless functions under api/, found ${functionFiles.length}: ${functionFiles.join(", ")}`
  );
});

test("vercel runtime calls the rpc endpoint directly", () => {
  assert.match(appShell, /KIROKU_RUNTIME_CONFIG/);
  assert.match(
    appShell,
    /const CANONICAL_PRODUCTION_APP_URL = "https:\/\/competitions-judo\.vercel\.app";/
  );
  assert.match(appShell, /function getRuntimeAppUrl\(req\)/);
  assert.match(appShell, /function getCanonicalRedirectUrl\(req\)/);
  assert.match(appShell, /res\.redirect\(308,\s*redirectUrl\);/);
  assert.match(appShell, /appUrl:/);
  assert.match(appShell, /html\.replace\("<\/head>",/);
  // SHELL-2 : l'URL du CSS et du JS porte l'empreinte du contenu.
  assert.match(html, /href="\/api\/styles\?v=[0-9a-f]{12}"/);
  assert.match(html, /viewport-fit=cover/);
  assert.match(html, /rel="manifest" href="\/manifest\.webmanifest"/);
  assert.match(html, /src="\/api\/client\?v=[0-9a-f]{12}" defer/);
  assert.doesNotMatch(html, /vue@3\/dist\/vue\.global\.prod\.js/);
  assert.match(client, /vue v3\./);
  assert.match(client, /var Vue=function/);
  assert.match(uiBundle, /class="brand"/);
  assert.match(uiBundle, /async function runServer\(method,\s*args,\s*success,\s*failure\)/);
  assert.match(uiBundle, /fetch\("\/api\/rpc"/);
  assert.match(uiBundle, /navigator\.serviceWorker\.register\("\/service-worker\.js"\)/);
  assert.match(uiBundle, /Réseau trop lent/);
  assert.match(uiBundle, /Cette action nécessite une connexion/);
  assert.match(uiBundle, /Authorization: "Bearer " \+ session\.access_token/);
  assert.doesNotMatch(uiBundle, /google\.script/);
});

test("vercel runtime falls back to the canonical production URL for preview hosts", () => {
  const request = {
    headers: {
      host: "competitions-judo-git-feature-1234.vercel.app",
      "x-forwarded-proto": "https"
    },
    url: "/login?source=preview"
  };
  const previousPublicAppUrl = process.env.PUBLIC_APP_URL;
  const previousAppUrl = process.env.APP_URL;
  const previousProductionUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  delete process.env.PUBLIC_APP_URL;
  delete process.env.APP_URL;
  delete process.env.VERCEL_PROJECT_PRODUCTION_URL;

  try {
    assert.equal(getRuntimeAppUrl(request), CANONICAL_PRODUCTION_APP_URL);
    assert.equal(
      getCanonicalRedirectUrl(request),
      "https://competitions-judo.vercel.app/login?source=preview"
    );
  } finally {
    process.env.PUBLIC_APP_URL = previousPublicAppUrl;
    process.env.APP_URL = previousAppUrl;
    process.env.VERCEL_PROJECT_PRODUCTION_URL = previousProductionUrl;
  }
});

test("vercel runtime keeps localhost as-is for local development", () => {
  const request = {
    headers: {
      host: "localhost:3000",
      "x-forwarded-proto": "http"
    },
    url: "/"
  };
  const previousPublicAppUrl = process.env.PUBLIC_APP_URL;
  const previousAppUrl = process.env.APP_URL;
  const previousProductionUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  delete process.env.PUBLIC_APP_URL;
  delete process.env.APP_URL;
  delete process.env.VERCEL_PROJECT_PRODUCTION_URL;

  try {
    assert.equal(getRuntimeAppUrl(request), "http://localhost:3000");
    assert.equal(getCanonicalRedirectUrl(request), "");
  } finally {
    process.env.PUBLIC_APP_URL = previousPublicAppUrl;
    process.env.APP_URL = previousAppUrl;
    process.env.VERCEL_PROJECT_PRODUCTION_URL = previousProductionUrl;
  }
});

test("vercel runtime uses google auth without password login", () => {
  assert.match(uiBundle, /function waitForSupabaseSessionReadiness\(accessToken\)/);
  assert.match(uiBundle, /function getSupabaseAnonymousAuthHeaders\(\)/);
  assert.match(uiBundle, /const baseUrl = runtimeConfig\.appUrl \|\| window\.location\.origin;/);
  assert.match(
    uiBundle,
    /return new URL\(window\.location\.pathname \|\| "\/", baseUrl\)\.toString\(\);/
  );
  assert.match(uiBundle, /Authorization: "Bearer " \+ runtimeConfig\.supabaseAnonKey/);
  assert.match(uiBundle, /kiroku_supabase_session/);
  assert.match(uiBundle, /fetch\(`\$\{runtimeConfig\.supabaseUrl\}\/auth\/v1\/user`,/);
  assert.match(uiBundle, /await waitForSupabaseSessionReadiness\(accessToken\);/);
  assert.match(uiBundle, /await waitForSupabaseSessionReadiness\(session\.access_token\);/);
  assert.match(uiBundle, /\/auth\/v1\/token\?grant_type=refresh_token/);
  assert.doesNotMatch(uiBundle, /auth\/v1\/token\?grant_type=password/);
  assert.doesNotMatch(uiBundle, /auth\/v1\/signup/);
  assert.match(uiBundle, /id="googleLoginButton"/);
  assert.match(uiBundle, /function startGoogleLogin\(\)/);
  assert.match(uiBundle, /auth\/v1\/authorize/);
  assert.match(uiBundle, /searchParams\.set\("provider", "google"\)/);
  assert.match(uiBundle, /searchParams\.set\("redirect_to", getVercelAuthRedirectUrl\(\)\)/);
  assert.doesNotMatch(uiBundle, /searchParams\.set\("response_type"/);
  assert.match(uiBundle, /async function parseVercelAuthCallback\(\)/);
  assert.match(uiBundle, /return \{ handled: true, completedAuth: false \};/);
  assert.match(uiBundle, /return \{ handled: false, completedAuth: true \};/);
  assert.match(uiBundle, /access_token/);
  assert.match(uiBundle, /refresh_token/);
  assert.match(uiBundle, /async function exchangeVercelAuthCode\(authCode\)/);
  assert.match(uiBundle, /grant_type=authorization_code/);
  assert.match(uiBundle, /app\.runServerWithOptions\(/);
  assert.match(
    uiBundle,
    /retrySessionOnce: Boolean\(callbackResult && callbackResult\.completedAuth\)/
  );
  assert.match(uiBundle, /Connexion Google impossible/);
  assert.match(uiBundle, /Réponse invalide reçue depuis \/api\/rpc\./);
  assert.match(uiBundle, /Connexion Google impossible : réponse Supabase invalide\./);
  assert.doesNotMatch(uiBundle, /response\.json\(\)/);
  assert.match(uiBundle, /function showInvitationRequired\(\)/);
  assert.match(
    uiBundle,
    /normalizedError\.includes\("invitation"\) \|\| normalizedError\.includes\("non autorisé"\)/
  );
  assert.match(uiBundle, /Accès non autorisé\./);
  assert.doesNotMatch(uiBundle, /id="supabaseLoginForm"/);
  assert.doesNotMatch(uiBundle, /loginPassword/);
  assert.doesNotMatch(uiBundle, /Mot de passe oublié/);
  assert.doesNotMatch(vercel.rewrites.map((rewrite) => rewrite.source).join("\n"), /auth-signup/);
});

test("vercel login uses CSV-imported profiles without first-login name entry", () => {
  assert.doesNotMatch(uiBundle, /id="profileRegistrationForm"/);
  assert.doesNotMatch(uiBundle, /id="registrationPrenom"|id="registrationNom"/);
  assert.doesNotMatch(uiBundle, /"registerProfile",\s*\[\s*profile\s*\]/);
  assert.doesNotMatch(uiBundle, /Demandez à un admin d'importer votre profil via le fichier CSV/);
  assert.match(uiBundle, /Activation du profil en cours/);
  assert.match(coreIndex, /await registrationService\.methods\.registerProfile\(email, \{\}\);/);
  assert.doesNotMatch(coreIndex, /Invitation trouvée\. Finalisez votre profil/);
  assert.doesNotMatch(uiBundle, /id="registrationType"/);
  assert.doesNotMatch(uiBundle, /registrationChildren/);
  assert.match(adminService, /function createAccountProfile\(/);
  assert.match(adminService, /const idJudoka = buildJudokaId\(\);/);
  assert.match(adminService, /createJudoka\(\{\s*judokaId: idJudoka,\s*accountEmail,/);
  assert.match(
    registrationService,
    /async function registerProfile\(email: string,\s*profile: RegistrationProfileInput = \{\}\)/
  );
  assert.match(
    registrationService,
    /const invitation = await adminService\.getAccessInvitation\(email\)/
  );
  assert.match(registrationService, /Accès non autorisé\. Une invitation est requise\./);
  assert.match(registrationService, /supabaseRpc\("register_profile"/);
  assert.match(registrationService, /p_type: invitation\.invited_profile_type \|\| "JUDOKA"/);
  assert.match(registrationService, /p_prenom: profile\.firstName/);
  assert.match(registrationService, /p_nom: profile\.lastName/);
  assert.match(registrationService, /p_children: \[\]/);
  assert.doesNotMatch(registrationService, /child\.\$\{childId\.toLowerCase\(\)\}@kiroku\.local/);
  assert.deepEqual(migrationFiles, ["20260612000000_initial_schema.sql"]);
  assert.match(supabaseSchema, /email text unique/i);
  assert.match(
    supabaseSchema,
    /alter table public\.club_competitions\s+drop column if exists categorie_poids/i
  );
  assert.match(supabaseSchema, /create or replace function public\.register_profile/i);
  assert.doesNotMatch(supabaseSchema, /values\s*\(\s*'JUDO_[A-Z_]+',\s*'[^']+@/i);
  assert.match(supabaseSchema, /Aucun compte n'est créé par la migration/);
});

test("successful initial load leaves the login view", () => {
  assert.match(uiBundle, /function showHome\(\)[\s\S]{0,300}showView\("homeView"\)/);
});

test("MULTI-4 : judoka home lists competitions without creating any", () => {
  assert.doesNotMatch(uiBundle, /Voir mes compétitions/);
  assert.doesNotMatch(uiBundle, /id="homeActiveJudokaSummary"/);
  assert.doesNotMatch(uiBundle, /<h3>À venir<\/h3>/);
  // Seul le coach crée une compétition, depuis une compétition club.
  assert.doesNotMatch(uiBundle, /id="addCompetitionButton"/);
  assert.doesNotMatch(uiBundle, /function showHomeCompetitionForm\(\)/);
  assert.match(uiBundle, /function resolveCompetitionOwnerSelection\(\)/);
  assert.match(uiBundle, /function getCompetitionOwnerRequiredMessage\(\)/);
  assert.match(uiBundle, /competition\.ownerJudokaId = resolveCompetitionOwnerSelection\(\);/);
  assert.match(
    uiBundle,
    /errors\.owner = competition\.ownerJudokaId \? "" : getCompetitionOwnerRequiredMessage\(\);/
  );
  assert.match(uiBundle, /function getHomeActiveJudokaId\(\)/);
  assert.doesNotMatch(uiBundle, /canDelete: state\.isParent && !state\.isCoach && !state\.isAdmin/);
  assert.match(uiBundle, /showHomeActions = window\.Vue\.computed\(/);
  assert.match(
    uiBundle,
    /<div id="homeAdminActions" class="home-actions-row" v-show="showHomeActions">[\s\S]*?id="homeCompetitionsSection"/
  );
  assert.match(uiBundle, /v-for="competition in group\.items"/);
  assert.doesNotMatch(uiBundle, /activeJudokaSummaryHtml|competitionsHtml/);
  assert.match(
    uiBundle,
    /function createMountedViewModel\(id,\s*defaultState,\s*actions = \{\},\s*computedRefs = \{\}\)/
  );
  assert.match(uiBundle, /ui\.createMountedViewModel\("homeView", defaultHomeViewState,/);
  assert.doesNotMatch(
    uiBundle,
    /if \(!isAdmin && !isParent\) \{\s*document\.getElementById\("homeAdminActions"\)\.classList\.add\("hidden"\);/
  );
});

test("competition persistence keeps categories and omits removed place and actual weight fields", () => {
  assert.match(
    competitionsService,
    /const domainCompetitionInput = toCanonicalCompetition\(competition\);/
  );
  assert.match(competitionsService, /const competitionId = domainCompetitionInput\.competitionId;/);
  assert.match(coreIndex, /return toCanonicalCompetition\(competition\);/);
  assert.match(
    competitionsService,
    /await competitionsRepository\.update\(competitionId,\s*competitionDraft\);/
  );
  // MULTI-4 : saveCompetition ne crée plus de compétition.
  assert.doesNotMatch(competitionsService, /competitionsRepository\.insert\(/);
  assert.match(
    competitionsService,
    /async function finalizeCompetition\(email: string,\s*idCompetition: string,\s*result: string\)/
  );
  assert.match(
    competitionsService,
    /const finalization = createPersistedCompetition\(toCanonicalCompetition\(competition\)\)\.finalize\(\s*result\s*\);/
  );
  assert.match(
    competitionsService,
    /await competitionsRepository\.updateResult\(idCompetition,\s*finalization\);/
  );
  // FICHE-2 : le classement se saisit sur la fiche, sans écran de finalisation dédié.
  assert.doesNotMatch(uiBundle, /id="competitionFinalizationView"|finalizeCompetitionButton/);
  assert.match(uiBundle, /function saveCompetitionRanking\(result\)/);
  assert.match(uiBundle, /"finalizeCompetition",\s*\[\s*competitionId,\s*result\s*\]/);
  assert.doesNotMatch(uiBundle, /id="competition_classement"/);
  assert.doesNotMatch(uiBundle, /id="competition_result"/);
  assert.match(
    competitionDomain,
    /function createCompetitionDetailsDraft\(\s*competition: CompetitionInput = \{\}\s*\)/
  );
  assert.match(competitionDomain, /function createCompetitionFinalResult\(value: unknown\)/);
  assert.match(competitionDomain, /finalize\(finalResult: unknown\) \{/);
  assert.match(competitionDomain, /function cleanCompetitionText\(value: unknown\)/);
  assert.match(competitionDomain, /function createCompetitionDate\(value: unknown\)/);
  assert.match(competitionDomain, /function createCompetitionAgeCategory\(value: unknown\)/);
  assert.match(
    competitionDomain,
    /const ageCategory = createCompetitionAgeCategory\(competition\.ageCategory\);/
  );
  assert.match(
    competitionDomain,
    /weightCategory: createWeightCategory\(competition\.weightCategory,\s*ageCategory\)/
  );
  assert.doesNotMatch(competitionDomain, /nom:\s*name/);
  assert.doesNotMatch(competitionDomain, /categorie_age:/);
  assert.doesNotMatch(competitionDomain, /categorie_poids:/);
  assert.doesNotMatch(competitionDomain, /lieu:\s*""/);
  assert.doesNotMatch(competitionDomain, /poids_pesee:\s*""/);
});

test("admin can manage admins from a dedicated screen", () => {
  assert.match(
    uiBundle,
    /function handleModeTabClick\(modeKey\) \{\s*if \(modeKey === "admin"\) \{\s*screens\.admins\.showAdminsManagement\(\);/
  );
  assert.match(uiBundle, /id="adminsView" class="panel hidden"/);
  assert.match(uiBundle, /function showAdminsManagement\(keepMessage\)/);
  assert.match(uiBundle, /id="usersList"/);
  assert.match(uiBundle, /v-for="managedUser in managedUsersPage"/);
  assert.match(uiBundle, /v-for="admin in adminsPage"/);
  assert.doesNotMatch(uiBundle, /usersSummaryHtml|usersListHtml|adminsListHtml/);
  assert.match(uiBundle, /id="usersFilter"/);
  assert.match(uiBundle, /id="importUsersFile" accept="\.csv,text\/csv"/);
  assert.doesNotMatch(
    uiBundle,
    /id="invite_email"|id="invite_profile_type"|id="saveInvitationButton"/
  );
  assert.match(uiBundle, /function saveAdminRole\(\)/);
  assert.match(uiBundle, /function revokeAdminRole\(idJudoka,\s*name\)/);
  // PAGE-3 : la liste des utilisateurs est paginée par le serveur.
  assert.match(
    adminService,
    /async function getAdminsManagement\(email: string, request: UsersPageRequest = \{\}\)/
  );
  assert.match(adminService, /judokasRepository\.listPage\(\{/);
  assert.doesNotMatch(adminService, /users: \(await judokasRepository\.listAll\(\)\)/);
  assert.doesNotMatch(adminService, /async function saveAccessInvitation\(/);
  assert.doesNotMatch(adminService, /createAccessInvitation/);
  assert.match(
    accessInvitationDomain,
    /invited_profile_type: createProfileType\(invited_profile_type\)/
  );
  assert.doesNotMatch(adminService, /"ADMIN", "JUDOKA", "PARENT"/);
  assert.match(
    adminService,
    /async function grantAdminRole\(email: string,\s*targetEmail: string\)/
  );
  assert.match(adminService, /const targetModel = createJudoka\(toCanonicalJudoka\(target\)\);/);
  // ADMIN-ROLE : l'admin global est le seul statut ; il se pose par l'indicateur is_admin.
  assert.match(adminService, /judokasRepository\.setAdminFlag\(target\.id_judoka, true\)/);
  assert.match(adminService, /targetModel\.revokeAdminRole\(user\.id_judoka\)/);
  // Un coach promu admin garde son rôle coach : le droit admin est un indicateur séparé.
  assert.match(adminService, /judokasRepository\.setAdminFlag\(target\.id_judoka, true\)/);
  assert.match(judokaDomain, /return \{ accessRole: createRole\("ADMIN"\) \};/);
  assert.match(judokaDomain, /return \{ accessRole: createRole\("NORMAL"\) \};/);
  assert.match(adminService, /async function revokeAdminRole\(email: string,\s*idJudoka: string\)/);
  assert.match(adminService, /Vous ne pouvez pas retirer vos propres droits admin/);
});

test("admin can delete a user and their competitions from a dedicated section", () => {
  assert.match(uiBundle, /id="usersFilter"/);
  assert.match(uiBundle, /v-for="managedUser in managedUsersPage"/);
  assert.match(uiBundle, /@click="deleteUser\(managedUser\.judokaId,\s*managedUser\.fullName\)"/);
  assert.match(uiBundle, /function updateUsersSearch\(value\)/);
  assert.match(uiBundle, /function deleteUser\(idJudoka,\s*name\)/);
  assert.match(adminService, /async function deleteUser\(email: string,\s*idJudoka: string\)/);
  assert.match(adminService, /Vous ne pouvez pas supprimer votre propre compte/);
  assert.match(adminService, /Retirez d'abord les droits admin avant de supprimer ce compte/);
  assert.match(adminService, /competitionsRepository\.removeByJudoka\(idJudoka\)/);
  assert.match(adminService, /judokasRepository\.remove\(idJudoka\)/);
  assert.match(adminService, /const users = rows\.map\(toCanonicalJudoka\);/);
});

test("CSV import is the only way to create a user, no manual single-invite form remains", () => {
  assert.doesNotMatch(
    uiBundle,
    /id="invite_email"|id="invite_profile_type"|id="saveInvitationButton"|Inviter un utilisateur/
  );
  assert.doesNotMatch(uiBundle, /function saveAccessInvitation\(\)/);
  assert.doesNotMatch(adminService, /async function saveAccessInvitation\(/);
  assert.doesNotMatch(adminService, /"saveAccessInvitation"/);
  assert.match(uiBundle, /id="importUsersFile" accept="\.csv,text\/csv"/);
  assert.match(
    uiBundle,
    /pluralize\(\w+\.imported,\s*"ligne importée",\s*"lignes importées"\)[\s\S]*?Import CSV terminé : \$\{\w+\}, \$\{\w+\}\./
  );
  assert.doesNotMatch(
    uiBundle,
    /importUsersResults|id="importUsersResults"|v-for="entry in importUsersResults"/
  );
  assert.match(
    adminService,
    /async function importUsersCsv\(email: string,\s*csvContent: string(?:,\s*seasonStartYear\?: number)?(?:,\s*clubId\?: string)?\)/
  );
});

test("pending invitations stay visible in a dedicated paginated admin section", () => {
  assert.match(uiBundle, /isPending/);
  assert.match(uiBundle, /const accessInvitationsPageSize = 5/);
  assert.match(uiBundle, /id="accessInvitationsList"/);
  assert.match(uiBundle, /Annuler l'invitation/);
  assert.match(uiBundle, /function cancelInvitation\(email,\s*name\)/);
  assert.match(
    adminService,
    /async function deleteAccessInvitation\(email: string,\s*invitedEmail: string\)/
  );
  assert.match(adminService, /invitationsRepository\.listAll\(\)/);
  assert.match(adminService, /accessInvitations: invitations\.map\(toInvitationReadModel\)/);
});

test("judoka profile exposes season statistics through a dedicated screen", () => {
  assert.match(
    uiBundle,
    /id="openHomeJudokaProfileButton" v-if="canOpenJudokaProfile" class="button-secondary home-context-action" :disabled="actionDisabled" @click="openHomeJudokaProfile\(\)"/
  );
  assert.match(uiBundle, /id="openHomeJudokaProfileButtonText"/);
  assert.match(uiBundle, /id="judokaView" class="panel hidden"/);
  assert.match(uiBundle, /id="judokaHeroAvatar"/);
  assert.match(uiBundle, /id="judokaHeroRecord"/);
  assert.doesNotMatch(uiBundle, /id="judokaHeroName"/);
  assert.match(uiBundle, /function openHomeJudokaProfile\(\)/);
  assert.match(uiBundle, /Choisissez d'abord un judoka\./);
  assert.doesNotMatch(uiBundle, /votre périmètre/);
  assert.match(uiBundle, /Comment finissent ses combats/);
  assert.match(uiBundle, /endings-head">Perdus/);
  assert.match(uiBundle, /Compétitions de la saison/);
  assert.match(uiBundle, /id="judokaSeasonCombatCount"/);
  assert.match(uiBundle, /id="judokaSeasonBalance"/);
  assert.match(uiBundle, /id="judokaVictoryRate"/);
  assert.match(uiBundle, /v-for="entry in victoriesByDecisionType"/);
  assert.match(uiBundle, /v-for="entry in defeatsByDecisionType"/);
  assert.match(uiBundle, /rank-gold/);
  assert.match(uiBundle, /rank-silver/);
  assert.match(uiBundle, /rank-bronze/);
  assert.match(uiBundle, /function showJudokaProfile\(idJudoka,\s*keepMessage\)/);
  // UI-3 : un seul format de nom, « Hugo Durand ».
  assert.match(
    uiBundle,
    /return \[normalizeDisplayName\(j && j\.firstName\), normalizeDisplayName\(j && j\.lastName\)\]\s*\.filter\(Boolean\)\s*\.join\(" "\);/
  );
  assert.match(
    userContextService,
    /const managedJudokaIds = judokas\.map\(\(?j\)? => String\(j\.id_judoka\)\);/
  );
  assert.match(
    userContextService,
    /managedJudokaScope = createManagedJudokaScope\(managedJudokaIds\);/
  );
  assert.match(userContextService, /return \{ user, judokas, managedJudokaScope, coachClubIds \};/);
  // Un coach ne voit que les judokas des clubs qu'il coache.
  // CTX-1 : les clubs coachés viennent de la lecture du compte, sans requête supplémentaire.
  assert.match(userContextService, /coachClubIds = identity\.coachClubIds;/);
  assert.match(
    userContextService,
    /assertCanAccessJudokaProfile\(toCanonicalJudoka\(user\),\s*targetId,\s*userContext\.managedJudokaScope\);/
  );
  assert.match(
    permissions,
    /function assertCanAccessJudokaProfile\(\s*user: UserLike \| null \| undefined,\s*idJudoka: unknown,\s*managedJudokaScope: ManagedJudokaScope \| null \| undefined\s*\)/
  );
  assert.match(permissions, /throw new Error\("Accès refusé à cette fiche judoka\."\);/);
  assert.match(
    profileService,
    /async function getJudokaProfile\(email: string,\s*idJudoka\?: string,\s*seasonStartYear\?: number\): Promise<JudokaProfile>/
  );
  assert.match(
    seasonDomain,
    /function getCurrentSeasonBounds\(referenceDate: Date = new Date\(\)\)/
  );
  assert.match(profileService, /const snapshot = buildJudokaProfileSnapshot\(\{/);
  assert.match(profileService, /competitions: competitions\.map\(toCanonicalCompetition\),/);
  assert.match(profileService, /combats: combats\.map\(toCanonicalCombat\),/);
  assert.match(
    seasonStatisticsDomain,
    /const currentSeasonCompetitions = sortedCompetitions\.filter\(\(?c\)? =>\s*isDateWithinSeason\(c\.competitionDate,\s*currentBounds\)\s*\);/
  );
  assert.match(
    seasonStatisticsDomain,
    /const seasonWins = seasonCombats\.filter\(\(?c\)? => isVictoryCombatResult\(c\.result\)\)\.length;/
  );
  assert.match(
    seasonStatisticsDomain,
    /const seasonLosses = seasonCombats\.filter\(\(?c\)? => isLossCombatResult\(c\.result\)\)\.length;/
  );
  assert.match(
    seasonStatisticsDomain,
    /const seasonDraws = seasonCombats\.length - seasonWins - seasonLosses;/
  );
  assert.match(
    seasonStatisticsDomain,
    /const victoryRate = seasonCombats\.length\s*\? Math\.round\(\(seasonWins \/ seasonCombats\.length\) \* 100\)\s*: 0;/
  );
  assert.match(seasonStatisticsDomain, /computeDecisionBreakdown\(seasonCombats, "Victoire"\)/);
  assert.match(
    seasonStatisticsDomain,
    /function getCompetitionCombatRecord\(\s*combats: Combat\[\],\s*competitionId: unknown\s*\)/
  );
  assert.match(seasonStatisticsDomain, /const sortedCompetitions = \[\.\.\.competitions\]\.sort/);
  assert.match(seasonStatisticsDomain, /category: getCompetitionCategoryLabel\(lastCompetition\),/);
  assert.match(seasonStatisticsDomain, /weightCategory:/);
  assert.match(seasonStatisticsDomain, /competitionResults/);
  assert.match(seasonStatisticsDomain, /victoriesByDecisionType/);
});

test("admin role does not inherit coach sports management permissions", () => {
  assert.match(
    permissions,
    /function getCompetitionOwnerJudokaId\(competition: CompetitionLike \| null \| undefined\): unknown \{\s*return competition && competition\.ownerJudokaId;\s*\}/
  );
  assert.match(
    permissions,
    /function canManageClubCompetition\(user: UserLike \| null \| undefined\): boolean \{\s*return isCoach\(user\);\s*\}/
  );
  assert.match(
    permissions,
    /if \(isAdminOnly\(user\)\) throw new Error\("Gestion des compétitions réservée aux coachs\."\);/
  );
  assert.match(
    permissions,
    /function isInManagedScope\(\s*managedJudokaScope: ManagedJudokaScope \| null \| undefined,\s*idJudoka: unknown\s*\): boolean \{\s*return Boolean\(managedJudokaScope && managedJudokaScope\.includes\(idJudoka\)\);/
  );
  assert.match(
    permissions,
    /function resolveJudokaDataAccess\(\s*user: UserLike \| null \| undefined,\s*managedJudokaScope: ManagedJudokaScope \| undefined\s*\)/
  );
  assert.match(
    competitionsService,
    /const access = resolveJudokaDataAccess\(domainUser,\s*managedJudokaScope\);/
  );
});

test("judoka and invitation lookup use a case-insensitive normalized email match", () => {
  assert.match(userContextService, /const normalizedEmail = normalizeEmail\(email\);/);
  assert.match(judokasRepository, /function findEmailQueryValue\(email: string\): string/);
  assert.match(
    judokasRepository,
    /return supabaseSelectOne<JudokaRow>\(\s*"judokas",\s*`select=\*&email=ilike\.\$\{findEmailQueryValue\(email\)\}`\s*\);/
  );
  assert.match(invitationsRepository, /function findEmailQueryValue\(email: string\): string/);
  assert.match(
    invitationsRepository,
    /return supabaseSelectOne<AccessInvitationRow>\(\s*"access_invitations",\s*`select=\*&email=ilike\.\$\{findEmailQueryValue\(email\)\}`\s*\);/
  );
  assert.match(
    invitationsRepository,
    /return supabaseDelete\(\s*"access_invitations",\s*`email=ilike\.\$\{findEmailQueryValue\(email\)\}`\s*\);/
  );
});

test("combat mutations update the open competition locally after save", () => {
  // ECRIT-2 : le combat renvoyé par le serveur met à jour la fiche, sans getCompetitionDetail.
  assert.match(
    uiBundle,
    /"ajouterCombat"[\s\S]*showSuccess\(response\.message\);[\s\S]*resetCombatForm\(\);[\s\S]*showSavedCombat\(response, competitionId, afterReload\);/
  );
  assert.match(
    uiBundle,
    /"updateCombat"[\s\S]*showSuccess\(response\.message\);[\s\S]*resetCombatForm\(\);[\s\S]*showSavedCombat\(response, competitionId\);/
  );
  assert.match(uiBundle, /app\.local\.saveCombat\(response\.combat\);/);
  // getInitialData n'est rappelé qu'à l'ouverture, au retour en ligne et après un import.
  // (deux définitions, l'appel interne, le retour en ligne et l'import CSV.)
  assert.equal([...uiBundle.matchAll(/reloadInitialData(Then)?\(/g)].length, 5);
  assert.doesNotMatch(
    uiBundle,
    /judoka_nom: state\.currentUser \? getJudokaDisplayName\(state\.currentUser\) : ""/
  );
});

test("vercel runtime lets the connected user log out", () => {
  assert.match(uiBundle, /\.user-actions\s*\{[\s\S]*?display: flex;/);
  assert.match(
    css,
    /\.user-pill\s*\{[\s\S]*?padding:\s*0 var\(--space-3\);[\s\S]*?height:\s*38px;[\s\S]*?min-height:\s*38px;[\s\S]*?max-height:\s*38px;[\s\S]*?line-height:\s*var\(--line-height-none\);[\s\S]*?display:\s*flex;[\s\S]*?align-items:\s*center;/
  );
  // NAV-4 : nom et rôle ouvrent le menu du compte, qui porte la déconnexion.
  assert.match(uiBundle, /<details id="accountMenu" class="page-menu account-menu">/);
  assert.match(
    uiBundle,
    /<summary id="userInfo" class="user-pill" aria-label="Menu du compte">\s*<strong>\{\{ userName \}\}<\/strong>\s*<span class="user-pill-role">\{\{ roleLabel \}\}<\/span>/
  );
  assert.match(
    uiBundle,
    /id="logoutButton" type="button" role="menuitem" @click="logoutUser\(\)">Se déconnecter/
  );
  assert.match(uiBundle, /@click="openAccessManagement\(\)">Gestion des accès/);
  assert.match(uiBundle, /showHeader: false/);
  assert.match(uiBundle, /function setHeaderVisible\(visible\)/);
  assert.match(uiBundle, /app\.setHeaderVisible\(false\);/);
  assert.doesNotMatch(uiBundle, /onclick="logoutUser\(\)"/);
  assert.doesNotMatch(uiBundle, /document\.querySelector\("header"\)\.classList/);
  assert.match(uiBundle, /id="toastLayer" class="toast-layer"/);
  assert.match(uiBundle, /getJudokaDisplayName\(state\.currentUser\)/);
  assert.match(uiBundle, /const toneClass = type === "success" \? "success" : "error";/);
  assert.match(uiBundle, /notificationsViewModel = window\.Vue\.reactive\(\{/);
  assert.match(uiBundle, /notificationsViewModel\.toasts\.push\(\{/);
  assert.match(uiBundle, /<p :class="toast\.toneClass">/);
  assert.match(uiBundle, /@click="dismissToast\(toast\.id\)"/);
  assert.match(uiBundle, /function clearToasts\(\)/);
  assert.doesNotMatch(html, /id="message" class="message"/);
  assert.doesNotMatch(css, /\.message/);
  assert.doesNotMatch(
    client,
    /Object\.assign\(window,[\s\S]*?(dismissToast|saveCompetition|showHomeCompetitionForm|startGoogleLogin)/
  );
  assert.doesNotMatch(
    notificationsClient,
    /\$\("message"\)\.innerHTML|onclick="dismissToast|document\.createElement|document\.querySelector|innerHTML/
  );
  assert.match(uiBundle, /async function logoutUser\(\)/);
  assert.match(uiBundle, /auth\/v1\/logout/);
  assert.match(uiBundle, /clearVercelSession\(\)/);
  assert.match(uiBundle, /resetApplicationState\(\);/);
  assert.match(uiBundle, /showVercelLogin\(\);/);
});

test("vercel api keeps supabase api key usage server side", () => {
  assert.equal(vercel.functions["api/*.js"].excludeFiles, "core/**/*.ts");
  assert.doesNotMatch(
    builtCoachDashboardService,
    /readFileSync|core-dist\/prompts|coach-chat-structured-json\.prompt\.txt/
  );
  assert.match(core, /module\.exports = require\("\.\.\/core"\);/);
  assert.match(coreIndex, /createAdminService/);
  assert.match(coreIndex, /createClubCompetitionsService/);
  assert.match(coreIndex, /createCompetitionsService/);
  assert.match(coreIndex, /createCombatsService/);
  assert.match(coreIndex, /createCoachDashboardService/);
  assert.doesNotMatch(coreIndex, /createAnthropicClient|anthropic/i);
  assert.match(coreIndex, /core-dist\/services\/coach-dashboard\.service\.js/);
  assert.match(coreIndex, /core-dist\/repositories\/judokas\.repository\.js/);
  assert.match(coreIndex, /core-dist\/repositories\/club-competitions\.repository\.js/);
  assert.match(coreIndex, /core-dist\/repositories\/competitions\.repository\.js/);
  assert.match(coreIndex, /core-dist\/repositories\/combats\.repository\.js/);
  assert.match(coreIndex, /core-dist\/repositories\/invitations\.repository\.js/);
  assert.match(coreIndex, /core-dist\/repositories\/parent-links\.repository\.js/);
  assert.match(coreIndex, /core-dist\/services\/admin\.service\.js/);
  assert.match(coreIndex, /core-dist\/services\/competitions\.service\.js/);
  assert.match(coreIndex, /core-dist\/services\/combats\.service\.js/);
  assert.deepEqual(
    [...coreIndex.matchAll(/require\("(\.\/[^"]+)"\)/g)].map((match) => match[1]),
    [
      "./config/env.js",
      "./infra/supabase-client.js",
      "./infra/supabase-rest.js",
      "./infra/request-scope.js",
      "./auth/session.js",
      "./auth/mcp-token.js",
      "./auth/permissions.js",
      "./shared/text.js",
      "./shared/filters.js",
      "./shared/ids.js",
      "./domain/competition-results.js",
      "./domain/season.js",
      "./domain/access/judoka.js",
      "./domain/access/email.js",
      "./domain/access/profile-type.js",
      "./domain/category-reference.js",
      "./domain/access/managed-judoka-scope.js",
      "./domain/competitions/club-competition.js",
      "./domain/competitions/competition.js",
      "./domain/competitions/combat.js",
      "./domain/season-statistics.js",
      "./services/domain-adapters.js"
    ]
  );
  assert.match(permissionsShim, /require\("\.\.\/domain\/access\/permission-policy\.js"\)/);
  assert.match(coreIndex, /buildJudokaProfileSnapshot/);
  assert.match(coreIndex, /\.\.\.adminService\.methods/);
  assert.match(coreIndex, /\.\.\.clubCompetitionsService\.methods/);
  assert.match(coreIndex, /\.\.\.competitionsService\.methods/);
  assert.match(coreIndex, /\.\.\.combatsService\.methods/);
  assert.match(coreIndex, /\.\.\.coachDashboardService\.methods/);
  assert.match(supabaseClient, /function isJwtLikeToken\(value\)/);
  assert.match(supabaseClient, /function createSupabaseHeaders\(apiKey,\s*options = \{\}\)/);
  assert.match(textHelpers, /function normalizeLastName\(value: unknown\): string/);
  assert.match(
    adminService,
    /async function getAccessInvitation\(email: string\): Promise<AccessInvitationRow \| null>/
  );
  // INIT-1 : après le compte, les lectures de l'ouverture partent ensemble.
  assert.match(coreIndex, /const identity = await requireIdentity\(email\);/);
  assert.match(
    coreIndex,
    /await Promise\.all\(\[\s*userContextService\.getDomainUserContext\(email\),\s*competitionsRepository\.listInScopeWithResults\(/
  );
  // Un coach peut aussi être admin : l'en-tête affiche les deux rôles.
  // NAV-4 : un seul rôle affiché dans l'en-tête.
  assert.match(
    client,
    /const roleLabel = state\.isCoach\s*\? "Coach"\s*: state\.currentUser\?\.profileType === "PARENT"/
  );
  // AUTH-1 : la session est vérifiée dans la fonction, sans appel à /auth/v1/user.
  assert.doesNotMatch(sessionAuth, /fetch\([^)]*\/auth\/v1\/user/);
  assert.match(sessionAuth, /\/auth\/v1\/\.well-known\/jwks\.json/);
  assert.match(
    competitionsService,
    /const enriched = toCombatReadModelsWithJudokas\(filtered,\s*judokas,/
  );
  assert.match(
    competitionsService,
    /formatJudokaDisplayName: \(?judoka\)? =>\s*`\$\{judoka\.firstName\} \$\{normalizeLastName\(judoka\.lastName\)\}`/
  );
  assert.match(client, /competition\.ownerJudokaId = resolveCompetitionOwnerSelection\(\);/);
  assert.match(client, /ownerJudokaId: ""/);
  assert.doesNotMatch(
    client,
    /bindAutocomplete|dataset\.bound|competition_id_judoka|id="filterJudoka"/
  );
  assert.doesNotMatch(client, /competition\.id_judoka = resolveCompetitionOwnerSelection\(\);/);
  assert.doesNotMatch(coreIndex, /auth\/v1\/signup/);
  assert.doesNotMatch(coreIndex, /auth\/v1\/admin\/users/);
  assert.match(rpc, /const bodyPromise = readBody\(req\)/);
  assert.match(rpc, /verifySupabaseUser\(accessToken\)/);
  assert.match(rpc, /const body = await bodyPromise/);
  assert.match(rpc, /methods\[body\.method\]/);
  assert.match(rpc, /Corps JSON invalide\./);
  assert.match(sessionAuth, /const INVALID_SESSION_MESSAGE = "Session Supabase invalide\.";/);
  assert.match(supabaseClient, /Réponse Supabase invalide sur/);
  assert.match(supabaseClient, /Réponse Supabase RPC invalide pour/);
});

test("service worker serves the app shell from the cache and refreshes it in the background", () => {
  // SHELL-1 : la coquille s'affiche depuis le cache ; la version relue s'applique au lancement suivant.
  assert.match(
    serviceWorkerSource,
    /const cachedShell = caches\.open\(CACHE_NAME\)\.then\(\(cache\) => cache\.match\(SHELL_URL\)\);/
  );
  assert.match(
    serviceWorkerSource,
    /event\.waitUntil\(refreshedShell\.catch\(\(\) => undefined\)\);/
  );
  // Sans coquille en cache, une réponse redirigée est rejouée par le navigateur (navigation).
  assert.match(
    serviceWorkerSource,
    /\(cached\) => cached \|\| refreshedShell\.then\(\(response\) => \(response\.redirected \? fetch\(request\) : response\)\)/
  );
  assert.match(serviceWorkerSource, /cache\.put\(SHELL_URL, copy\)/);
  // Une redirection (hôte non canonique) n'est jamais mise en cache comme coquille.
  assert.match(serviceWorkerSource, /if \(!response\.ok \|\| response\.redirected\)/);
  // Le JS et le CSS portent une empreinte : ils sont lus dans le cache d'abord.
  assert.match(serviceWorkerSource, /event\.respondWith\(cacheFirst\(request\)\);/);
  // Une ancienne empreinte reçoit le fichier courant : il n'est pas rangé sous l'ancienne adresse.
  assert.match(
    serviceWorkerSource,
    /const isExpectedVersion = !version \|\| response\.headers\.get\("X-Asset-Version"\) === version;/
  );
  assert.match(serviceWorkerSource, /if \(response\.ok && isExpectedVersion\)/);
  assert.match(
    serviceWorkerSource,
    /const PRECACHE_URLS = \["\/","\/api\/styles\?v=[0-9a-f]{12}","\/api\/client\?v=[0-9a-f]{12}","\/manifest\.webmanifest"\];/
  );
  // Un déploiement change l'empreinte, donc le nom du cache : l'ancien cache est supprimé.
  assert.match(
    serviceWorkerSource,
    /const CACHE_NAME = "kiroku-app-shell-v9-[0-9a-f]{12}-[0-9a-f]{12}";/
  );
  assert.match(
    serviceWorkerSource,
    /keys\.filter\(\(key\) => key !== CACHE_NAME\)\.map\(\(key\) => caches\.delete\(key\)\)/
  );
});

test("the client bundle is minified, fingerprinted and cached for a year", async () => {
  const zlib = require("node:zlib");
  const manifest = JSON.parse(
    fs.readFileSync(path.join(root, "assets", "dist", "asset-manifest.json"), "utf8")
  );
  const call = (handler, url) =>
    new Promise((resolve) => {
      const headers = {};
      handler(
        { url, headers: {} },
        {
          setHeader: (name, value) => {
            headers[name.toLowerCase()] = value;
          },
          status() {
            return this;
          },
          send: (body) => resolve({ headers, body: String(body) })
        }
      );
    });

  // SHELL-2 : URL avec empreinte → cache d'un an ; sans empreinte ou périmée → revalidation.
  const js = await call(
    require(path.join(root, "api", "client.js")),
    `/api/client?v=${manifest.client}`
  );
  assert.equal(js.headers["cache-control"], "public, max-age=31536000, immutable");
  assert.ok(zlib.gzipSync(js.body).length < 120 * 1024, "le JS pèse moins de 120 Ko compressé");
  const css = await call(
    require(path.join(root, "api", "styles.js")),
    `/api/styles?v=${manifest.styles}`
  );
  assert.equal(css.headers["cache-control"], "public, max-age=31536000, immutable");
  assert.equal(css.headers["content-type"], "text/css; charset=utf-8");
  const stale = await call(
    require(path.join(root, "api", "client.js")),
    "/api/client?v=000000000000"
  );
  assert.equal(stale.headers["cache-control"], "no-cache");
  assert.equal(stale.headers["x-asset-version"], manifest.client);
  assert.equal(js.headers["x-asset-version"], manifest.client);
  const bare = await call(require(path.join(root, "api", "client.js")), "/api/client");
  assert.equal(bare.headers["cache-control"], "no-cache");
});

test("the font is served by the app without render-blocking third-party stylesheet", () => {
  // SHELL-3 : aucune requête vers Google Fonts, police woff2 locale avec font-display: swap.
  assert.doesNotMatch(html, /fonts\.googleapis\.com|fonts\.gstatic\.com/);
  assert.match(
    html,
    /rel="preload" href="\/assets\/fonts\/plus-jakarta-sans-latin-wght-normal\.woff2" as="font"/
  );
  const css = fs.readFileSync(path.join(root, "assets", "app.css"), "utf8");
  assert.match(
    css,
    /@font-face\s*\{[^}]*font-family:\s*'Plus Jakarta Sans'[^}]*font-display:\s*swap/
  );
  assert.doesNotMatch(css, /fonts\.googleapis\.com/);
  for (const file of [
    "plus-jakarta-sans-latin-wght-normal.woff2",
    "plus-jakarta-sans-latin-ext-wght-normal.woff2"
  ]) {
    assert.ok(fs.existsSync(path.join(root, "assets", "fonts", file)), file);
    assert.match(css, new RegExp(`/assets/fonts/${file.replace(/\./g, "\\.")}`));
  }
  assert.deepEqual(vercel.headers, [
    {
      source: "/assets/fonts/(.*)",
      headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }]
    }
  ]);
});

test("vercel functions run next to the Supabase database", () => {
  // INFRA-1 : la base de production est en eu-west-1 (Irlande) ; dub1 est la région Vercel voisine.
  assert.deepEqual(vercel.regions, ["dub1"]);
});

test("service worker never intercepts the downloadable CSV template, even as a navigation fallback", () => {
  assert.match(serviceWorkerSource, /const BYPASS_URLS = \["\/sample-users-import\.csv"\];/);
  assert.match(
    serviceWorkerSource,
    /request\.method !== "GET" \|\|\s*url\.origin !== self\.location\.origin \|\|\s*url\.pathname === "\/api\/rpc" \|\|\s*BYPASS_URLS\.includes\(url\.pathname\)/
  );
});

test("vercel serves a public RGPD page linked from the login screen and the account menu", () => {
  const privacyHandler = require(path.join(root, "api", "privacy.js"));
  const rewrites = vercel.rewrites.map((rule) => `${rule.source}->${rule.destination}`);
  assert.ok(
    rewrites.indexOf("/confidentialite->/api/privacy") < rewrites.indexOf("/(.*)->/api/app")
  );
  assert.ok(rewrites.includes("/rgpd->/api/privacy"));
  assert.match(html, /href="\/confidentialite"[^>]*>Données personnelles \(RGPD\)/);
  assert.match(html, /id="privacyLink" href="\/confidentialite"/);

  const previous = process.env.RGPD_CONTACT_EMAIL;
  delete process.env.RGPD_CONTACT_EMAIL;
  const withoutContact = privacyHandler.renderPrivacyHtml();
  assert.match(withoutContact, /<h1>Données personnelles<\/h1>/);
  assert.match(withoutContact, /Vos droits/);
  assert.match(withoutContact, /cnil\.fr/);
  assert.doesNotMatch(withoutContact, /mailto:/);
  process.env.RGPD_CONTACT_EMAIL = "contact@example.com<script>";
  const withContact = privacyHandler.renderPrivacyHtml();
  assert.match(withContact, /mailto:contact@example\.com&lt;script&gt;/);
  assert.doesNotMatch(withContact, /<script>/);
  if (previous === undefined) delete process.env.RGPD_CONTACT_EMAIL;
  else process.env.RGPD_CONTACT_EMAIL = previous;
});

test("the app ships its Ayumi icons for the browser tab and the home screen", () => {
  const manifestHandler = require(path.join(root, "api", "manifest.js"));
  assert.match(html, /<link rel="icon" href="\/favicon\.ico"/);
  assert.match(html, /<link rel="apple-touch-icon" href="\/assets\/icons\/apple-touch-icon\.png">/);
  assert.match(html, /<meta name="apple-mobile-web-app-title" content="Ayumi">/);
  const icons = manifestHandler.manifest.icons;
  assert.deepEqual(
    icons.map((icon) => `${icon.sizes}:${icon.purpose}`),
    ["192x192:any", "512x512:any", "512x512:maskable"]
  );
  for (const file of [
    "favicon.ico",
    ...icons.map((icon) => icon.src.slice(1)),
    "assets/icons/apple-touch-icon.png",
    "assets/icons/icon-32.png"
  ]) {
    assert.ok(fs.statSync(path.join(root, file)).size > 0, `${file} manquant`);
  }
});

test("vercel runs the FFJDA agenda sync once a day", () => {
  assert.deepEqual(vercel.crons, [
    { path: "/api/ffjudo-sync", schedule: "0 4 * * 1" },
    // NOTIF-011 : rappels J-5 et veille, 18 h à Paris l'hiver, 19 h l'été.
    { path: "/api/convocation-reminders", schedule: "0 17 * * *" }
  ]);
  assert.equal(vercel.functions["api/*.js"].maxDuration, 60);
  assert.ok(fs.existsSync(path.join(root, "api", "ffjudo-sync.js")));
});

// NOTIF : le service worker affiche chaque push et ouvre la compétition au toucher.
test("NOTIF : le service worker affiche les convocations et ouvre la compétition", () => {
  assert.match(serviceWorkerSource, /addEventListener\("push"/);
  assert.match(serviceWorkerSource, /event\.waitUntil\(self\.registration\.showNotification\(/);
  assert.match(serviceWorkerSource, /addEventListener\("notificationclick"/);
  assert.match(serviceWorkerSource, /clients\.openWindow\(/);
  assert.match(serviceWorkerSource, /ayumi-open-url/);
});

function renderAppWithEnv(env) {
  const saved = { ...process.env };
  Object.assign(process.env, env);
  let body = "";
  const res = {
    setHeader() {},
    redirect() {},
    status() {
      return { send: (value) => (body = value) };
    }
  };
  try {
    appHandler({ url: "/", headers: { host: "localhost:3100" } }, res);
  } finally {
    process.env = saved;
  }
  return body;
}

test("NOTIF : la clé publique VAPID est transmise au navigateur, vide sans configuration", () => {
  assert.match(
    renderAppWithEnv({ VAPID_PUBLIC_KEY: "BPUBLICKEY" }),
    /vapidPublicKey: "BPUBLICKEY"/
  );
  const saved = process.env.VAPID_PUBLIC_KEY;
  delete process.env.VAPID_PUBLIC_KEY;
  assert.match(renderAppWithEnv({}), /vapidPublicKey: ""/);
  if (saved !== undefined) process.env.VAPID_PUBLIC_KEY = saved;
});

test("NAV-8 : l'adresse de contact vient de RGPD_CONTACT_EMAIL, vide sans configuration", () => {
  assert.match(
    renderAppWithEnv({ RGPD_CONTACT_EMAIL: " contact@example.com " }),
    /contactEmail: "contact@example\.com"/
  );
  const saved = process.env.RGPD_CONTACT_EMAIL;
  delete process.env.RGPD_CONTACT_EMAIL;
  assert.match(renderAppWithEnv({}), /contactEmail: ""/);
  if (saved !== undefined) process.env.RGPD_CONTACT_EMAIL = saved;
});

test("NOTIF : le service worker vise la fenêtre de l'application et refuse les adresses externes", () => {
  assert.match(serviceWorkerSource, /new URL\(client\.url\)\.pathname === "\/"/);
  assert.match(serviceWorkerSource, /!data\.url\.startsWith\("\/\/"\)/);
});

test("vercel serves a public « À propos d'Ayumi » page explaining the name and how to install it", () => {
  // PWA-1 : servie par la fonction de l'application (limite de 12 fonctions du plan Hobby).
  let about = "";
  appHandler(
    { url: "/a-propos", headers: { host: "localhost:3100" } },
    {
      setHeader() {},
      redirect() {},
      status() {
        return { send: (value) => (about = value) };
      }
    }
  );
  assert.ok(!fs.existsSync(path.join(root, "api", "about.js")));
  assert.match(about, /<h1>[^<]*Ayumi[^<]*<\/h1>/);
  assert.match(about, /歩み/);
  assert.match(about, /la marche, le cheminement/);
  assert.match(about, /Sur l'écran d'accueil/);
  assert.match(about, /Installer l'application/);
  assert.match(about, /id="aboutInstallButton"[^>]*hidden/);
  assert.match(about, /href="\/"[^>]*>← Retour à Ayumi/);
});

test("PWA-1 : l'écran de connexion et le menu du compte mènent à « À propos d'Ayumi »", () => {
  assert.match(html, /href="\/a-propos"[^>]*>Pourquoi installer Ayumi \?<\/a>/);
  assert.match(html, /id="aboutLink" href="\/a-propos" role="menuitem">À propos d'Ayumi<\/a>/);
});

test("NOTIF-011 : la route des rappels exige le secret de la tâche planifiée", async () => {
  const { createConvocationRemindersHandler } = require(
    path.join(root, "api", "convocation-reminders.js")
  );
  const runs = [];
  const handler = createConvocationRemindersHandler({
    getCronSecret: () => "secret-de-test",
    sendReminders: async () => {
      runs.push(1);
      return { j5: 2, veille: 1, sent: 4 };
    }
  });
  const response = () => ({
    statusCode: 0,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  });
  const refused = response();
  await handler({ method: "GET", headers: { authorization: "Bearer autre" } }, refused);
  assert.equal(refused.statusCode, 401);
  assert.equal(runs.length, 0);
  const accepted = response();
  await handler({ method: "GET", headers: { authorization: "Bearer secret-de-test" } }, accepted);
  assert.equal(accepted.statusCode, 200);
  assert.deepEqual(accepted.body, { j5: 2, veille: 1, sent: 4 });
  assert.equal(runs.length, 1);
});
