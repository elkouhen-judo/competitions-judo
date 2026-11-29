const SUPABASE_URL_ENV = "SUPABASE_URL";
const SUPABASE_SERVICE_ROLE_KEY_ENV = "SUPABASE_SERVICE_ROLE_KEY";
const SUPABASE_ANON_KEY_ENV = "SUPABASE_ANON_KEY";
const SUPABASE_JWT_SECRET_ENV = "SUPABASE_JWT_SECRET";
const MCP_JWT_SECRET_ENV = "MCP_JWT_SECRET";
const MCP_TOKEN_TTL_SECONDS_ENV = "MCP_TOKEN_TTL_SECONDS";
const CRON_SECRET_ENV = "CRON_SECRET";
const VAPID_PUBLIC_KEY_ENV = "VAPID_PUBLIC_KEY";
const VAPID_PRIVATE_KEY_ENV = "VAPID_PRIVATE_KEY";
const VAPID_SUBJECT_ENV = "VAPID_SUBJECT";
const DEFAULT_MCP_TOKEN_TTL_SECONDS = 900;

function getRequiredEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Configuration manquante : ${name} est obligatoire.`);
  }
  return value;
}

function getSupabaseConfig() {
  return {
    url: getRequiredEnv(SUPABASE_URL_ENV).replace(/\/$/, ""),
    serviceRoleKey: getRequiredEnv(SUPABASE_SERVICE_ROLE_KEY_ENV),
    anonKey: getRequiredEnv(SUPABASE_ANON_KEY_ENV)
  };
}

// Facultatif : secret des jetons HS256. Les projets à clés asymétriques sont vérifiés par JWKS.
function getSupabaseJwtSecret() {
  return String(process.env[SUPABASE_JWT_SECRET_ENV] || "").trim();
}

function getMcpJwtSecret() {
  return String(process.env[MCP_JWT_SECRET_ENV] || "").trim();
}

function getMcpTokenTtlSeconds() {
  const raw = Number(process.env[MCP_TOKEN_TTL_SECONDS_ENV] || DEFAULT_MCP_TOKEN_TTL_SECONDS);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_MCP_TOKEN_TTL_SECONDS;
}

// Agenda FFJDA : secret envoyé par Vercel Cron à /api/ffjudo-sync ; vide = synchro refusée.
function getCronSecret() {
  return String(process.env[CRON_SECRET_ENV] || "").trim();
}

// NOTIF : clés Web Push de l'environnement ; une seule absente = notifications désactivées.
function getVapidConfig() {
  const publicKey = String(process.env[VAPID_PUBLIC_KEY_ENV] || "").trim();
  const privateKey = String(process.env[VAPID_PRIVATE_KEY_ENV] || "").trim();
  const subject = String(process.env[VAPID_SUBJECT_ENV] || "").trim();
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
}

module.exports = {
  getVapidConfig,
  VAPID_PUBLIC_KEY_ENV,
  CRON_SECRET_ENV,
  getCronSecret,
  SUPABASE_ANON_KEY_ENV,
  SUPABASE_SERVICE_ROLE_KEY_ENV,
  SUPABASE_URL_ENV,
  SUPABASE_JWT_SECRET_ENV,
  MCP_JWT_SECRET_ENV,
  MCP_TOKEN_TTL_SECONDS_ENV,
  getRequiredEnv,
  getSupabaseConfig,
  getSupabaseJwtSecret,
  getMcpJwtSecret,
  getMcpTokenTtlSeconds
};
