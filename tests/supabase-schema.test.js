const test = require("node:test");
const assert = require("./helpers/relaxed-assert");
const fs = require("node:fs");
const path = require("node:path");

const migrationsDir = path.join(__dirname, "..", "supabase", "migrations");
const schema = fs
  .readdirSync(migrationsDir)
  .filter((file) => file.endsWith(".sql"))
  .sort()
  .map((file) => fs.readFileSync(path.join(migrationsDir, file), "utf8"))
  .join("\n");

test("supabase schema defines the three business tables", () => {
  assert.match(schema, /create table if not exists public\.judokas/i);
  assert.match(schema, /create table if not exists public\.access_invitations/i);
  assert.match(schema, /create table if not exists public\.competitions/i);
  assert.match(schema, /create table if not exists public\.combats/i);
});

test("supabase schema preserves current text identifiers", () => {
  assert.match(schema, /id_judoka text primary key/i);
  assert.match(schema, /id_competition text primary key/i);
  assert.match(schema, /id_combat text primary key/i);
});

test("supabase schema protects relationships and cascade delete", () => {
  assert.match(
    schema,
    /competitions_id_judoka_fkey[\s\S]*references public\.judokas \(id_judoka\)/i
  );
  assert.match(schema, /combats_id_judoka_fkey[\s\S]*references public\.judokas \(id_judoka\)/i);
  assert.match(
    schema,
    /combats_id_competition_fkey[\s\S]*references public\.competitions \(id_competition\)[\s\S]*on delete cascade/i
  );
});

test("supabase schema includes role and result constraints", () => {
  assert.match(schema, /judokas_role_check[\s\S]*role in \('NORMAL', 'COACH', 'ADMIN'\)/i);
  assert.match(schema, /judokas_profile_type_check[\s\S]*profile_type in \('JUDOKA', 'PARENT'\)/i);
  assert.match(
    schema,
    /access_invitations_invited_profile_type_check[\s\S]*invited_profile_type in \('JUDOKA', 'PARENT'\)/i
  );
  assert.match(
    schema,
    /combats_resultat_check[\s\S]*resultat in \('Victoire', 'Défaite', 'Egalité'\)/i
  );
});

test("supabase schema stores the combat round", () => {
  assert.match(schema, /add column if not exists etape text not null default ''/i);
  assert.match(
    schema,
    /combats_etape_check[\s\S]*etape in \('', 'Poule', '1\/32', '1\/16', '1\/8', '1\/4', '1\/2', 'Finale', 'Repêchage', 'Place de 3'\)/i
  );
});

test("supabase schema stores opponent stance on combats", () => {
  assert.match(schema, /add column if not exists garde_adversaire text not null default ''/i);
});

test("supabase schema stores combat scores in a dedicated table", () => {
  assert.match(schema, /create table if not exists public\.combat_scores/i);
  assert.match(schema, /id_combat_score text primary key/i);
  assert.match(
    schema,
    /combat_scores_id_combat_fkey[\s\S]*references public\.combats \(id_combat\)[\s\S]*on delete cascade/i
  );
  assert.match(
    schema,
    /combat_scores_categorie_check[\s\S]*categorie in \('Tachi-waza', 'Ne-waza'\)/i
  );
  // COMBAT-TECH-OPT et COMBAT-SHIDO.
  assert.match(
    schema,
    /add constraint combat_scores_categorie_check check \(categorie in \('Tachi-waza', 'Ne-waza', ''\)\)/i
  );
  assert.match(
    schema,
    /combats_shido_check[\s\S]*score_judoka_shido is null or score_judoka_shido between 0 and 3/i
  );
  assert.match(
    schema,
    /combat_scores_valeur_check[\s\S]*valeur in \('Ippon', 'Waza-ari', 'Yuko'\)/i
  );
  assert.match(schema, /alter table public\.combat_scores enable row level security/i);
  assert.match(
    schema,
    /grant select,\s*insert,\s*update,\s*delete on table public\.combat_scores to service_role/i
  );
});

test("supabase schema stores judoka gender, year-in-category and handedness for the coach dashboard", () => {
  assert.match(schema, /add column if not exists genre text not null default ''/i);
  assert.match(schema, /add column if not exists annee_categorie text not null default ''/i);
  assert.match(schema, /add column if not exists lateralite text not null default ''/i);
});

test("supabase schema stores club competitions and linked participations", () => {
  assert.match(schema, /create table if not exists public\.club_competitions/i);
  assert.match(schema, /id_club_competition text primary key/i);
  assert.match(schema, /niveau text not null default ''/i);
  assert.match(
    schema,
    /alter table public\.club_competitions[\s\S]*add column if not exists niveau text not null default ''/i
  );
  assert.match(
    schema,
    /competitions_club_competition_id_fkey[\s\S]*references public\.club_competitions \(id_club_competition\)[\s\S]*on delete set null/i
  );
  assert.match(schema, /add column if not exists club_competition_id text/i);
  assert.match(
    schema,
    /grant select,\s*insert,\s*update,\s*delete on table public\.club_competitions to service_role/i
  );
});

test("supabase schema enables row level security for app tables", () => {
  assert.match(schema, /alter table public\.judokas enable row level security/i);
  assert.match(schema, /alter table public\.access_invitations enable row level security/i);
  assert.match(schema, /alter table public\.competitions enable row level security/i);
  assert.match(schema, /alter table public\.combats enable row level security/i);
  assert.match(schema, /alter table public\.parent_judokas enable row level security/i);
});

test("supabase schema removes unused competition place and actual weight fields", () => {
  assert.match(schema, /drop column if exists lieu/i);
  assert.match(schema, /drop column if exists poids_pesee/i);
});

test("supabase schema stores final competition ranking for season stats", () => {
  assert.match(schema, /add column if not exists classement text not null default ''/i);
});

test("supabase schema blocks direct client table access", () => {
  assert.match(
    schema,
    /create policy "Service role access on access_invitations"[\s\S]*for all[\s\S]*to service_role[\s\S]*using\s*\(\s*true\s*\)[\s\S]*with check\s*\(\s*true\s*\)/i
  );
  assert.match(schema, /revoke all on table public\.judokas from anon,\s*authenticated/i);
  assert.match(
    schema,
    /revoke all on table public\.access_invitations from anon,\s*authenticated/i
  );
  assert.match(schema, /revoke all on table public\.competitions from anon,\s*authenticated/i);
  assert.match(schema, /revoke all on table public\.combats from anon,\s*authenticated/i);
  assert.match(schema, /revoke all on table public\.parent_judokas from anon,\s*authenticated/i);
  assert.match(
    schema,
    /grant select,\s*insert,\s*update,\s*delete on table public\.judokas to service_role/i
  );
  assert.match(
    schema,
    /grant select,\s*insert,\s*update,\s*delete on table public\.access_invitations to service_role/i
  );
  assert.match(
    schema,
    /grant select,\s*insert,\s*update,\s*delete on table public\.competitions to service_role/i
  );
  assert.match(
    schema,
    /grant select,\s*insert,\s*update,\s*delete on table public\.combats to service_role/i
  );
  assert.match(
    schema,
    /grant select,\s*insert,\s*update,\s*delete on table public\.parent_judokas to service_role/i
  );
});

test("supabase schema auto-links pending children when their parent registers", () => {
  assert.match(schema, /add column if not exists pending_parent_email text/i);
  assert.match(
    schema,
    /create index if not exists judokas_pending_parent_email_idx[\s\S]*on public\.judokas \(lower\(pending_parent_email\)\)/i
  );
  assert.match(
    schema,
    /insert into public\.parent_judokas \(id_parent, id_judoka\)\s*select v_user_id, id_judoka\s*from public\.judokas\s*where pending_parent_email is not null\s*and lower\(pending_parent_email\) = v_email/i
  );
  assert.match(
    schema,
    /update public\.judokas\s*set pending_parent_email = null\s*where pending_parent_email is not null\s*and lower\(pending_parent_email\) = v_email/i
  );
});

test("supabase schema lets imported profiles sign up through the auth hook", () => {
  assert.match(
    schema,
    /create or replace function public\.hook_check_invited_signup\(event jsonb\)/i
  );
  assert.match(schema, /from public\.judokas[\s\S]*lower\(email\) = normalized_email/i);
  assert.doesNotMatch(schema, /lower\(email\) = normalized_email\s+and role = 'ADMIN'/i);
  assert.match(schema, /from public\.access_invitations[\s\S]*lower\(email\) = normalized_email/i);
  assert.match(schema, /'Accès non autorisé\. Une invitation est requise\.'/i);
  assert.match(schema, /v_email_name text := replace\(split_part\(v_email, '@', 1\), '\.', ' '\)/i);
  assert.doesNotMatch(schema, /raise exception 'Prénom et nom obligatoires\.'/i);
  assert.match(schema, /grant usage on schema public to supabase_auth_admin/i);
  assert.match(
    schema,
    /grant execute on function public\.hook_check_invited_signup\(jsonb\) to supabase_auth_admin/i
  );
  assert.match(schema, /grant select on table public\.judokas to supabase_auth_admin/i);
  assert.match(schema, /grant select on table public\.access_invitations to supabase_auth_admin/i);
  assert.match(
    schema,
    /create policy "Supabase auth admin read judokas for signup hook"[\s\S]*for select[\s\S]*to supabase_auth_admin[\s\S]*using\s*\(\s*true\s*\)/i
  );
  assert.match(
    schema,
    /create policy "Supabase auth admin read invitations for signup hook"[\s\S]*for select[\s\S]*to supabase_auth_admin[\s\S]*using\s*\(\s*true\s*\)/i
  );
});

test("supabase schema stores the official IWY - IWY score on combats", () => {
  for (const column of [
    "score_judoka_ippon",
    "score_judoka_wazaari",
    "score_judoka_yuko",
    "score_adversaire_ippon",
    "score_adversaire_wazaari",
    "score_adversaire_yuko"
  ]) {
    assert.match(schema, new RegExp(`add column if not exists ${column} smallint`, "i"));
  }
  assert.match(schema, /combats_score_check[\s\S]*between 0 and 9/i);
});

test("STAT-17 : la lecture du tableau de bord coach est une fonction réservée au rôle service, sans calcul", () => {
  const match =
    /create or replace function public\.coach_dashboard_data\(([\s\S]*?)\)\s*returns jsonb([\s\S]*?)\$\$;/i.exec(
      schema
    );
  assert.ok(match, "fonction coach_dashboard_data absente");
  const [, params, body] = match;
  [
    "p_club_ids text[]",
    "p_judoka_ids text[]",
    "p_date_from date",
    "p_date_to date",
    "p_age_category text",
    "p_competition_ids text[]"
  ].forEach((param) => assert.ok(params.includes(param), param));
  // Lecture seule, sans statistique calculée en SQL.
  assert.match(body, /\bstable\b/i);
  assert.doesNotMatch(body, /\b(count|sum|avg)\s*\(|\b(insert|update|delete)\b/i);
  assert.match(body, /join public\.judokas j on j\.id_judoka = c\.id_judoka/i);
  assert.match(body, /'combat_scores'/);
  // MULTI-4 : le club d'un résultat est celui de sa compétition club, sinon le club actuel du judoka.
  assert.match(
    body,
    /join public\.club_competitions cc on cc\.id_club_competition = c\.club_competition_id/i
  );
  assert.match(body, /coalesce\(cc\.club_id, j\.club_id\) as stats_club_id/i);
  const signature =
    "public\\.coach_dashboard_data\\(text\\[\\], text\\[\\], date, date, text, text\\[\\]\\)";
  assert.match(schema, new RegExp(`grant execute on function ${signature} to service_role`, "i"));
  assert.match(
    schema,
    new RegExp(`revoke execute on function ${signature} from authenticated, anon, public`, "i")
  );
});

test("supabase schema no longer stores a coach objective", () => {
  assert.doesNotMatch(schema, /add column if not exists coach_objective/i);
  assert.match(
    schema,
    /alter table public\.competitions\s+drop column if exists coach_objective;/i
  );
  assert.match(schema, /add column if not exists coach_review text not null default ''/i);
});

test("INSCR-1 : le judoka garde la saison de sa dernière inscription", () => {
  assert.match(
    schema,
    /alter table public\.judokas\s+add column if not exists saison_inscription integer;/i
  );
  // Mise en service : les judokas déjà présents sont inscrits pour 2026-2027, une seule fois.
  assert.match(
    schema,
    /update public\.judokas\s+set saison_inscription = 2026\s+where saison_inscription is null\s+and profile_type = 'JUDOKA'\s+and created_at < '2026-11-14';/i
  );
  // Inscription sur invitation : la saison en cours.
  assert.match(
    schema,
    /insert into public\.judokas \(id_judoka, email, prenom, nom, role, profile_type, saison_inscription\)/i
  );
});

test("supabase schema stores the FFJDA agenda server-side only, without contacts or level", () => {
  assert.match(schema, /create table if not exists public\.ffjudo_events/i);
  assert.match(schema, /event_key text primary key/i);
  assert.match(schema, /create table if not exists public\.ffjudo_sync_runs/i);
  assert.match(
    schema,
    /create index if not exists ffjudo_events_date_debut_idx on public\.ffjudo_events \(date_debut\)/i
  );
  for (const table of ["ffjudo_events", "ffjudo_sync_runs"]) {
    assert.match(
      schema,
      new RegExp(`alter table public\\.${table} enable row level security`, "i")
    );
    assert.match(
      schema,
      new RegExp(`revoke all on table public\\.${table} from anon, authenticated`, "i")
    );
    assert.match(
      schema,
      new RegExp(
        `grant select, insert, update, delete on table public\\.${table} to service_role`,
        "i"
      )
    );
  }
  const agendaDdl = schema.slice(
    schema.search(/create table if not exists public\.ffjudo_events/i)
  );
  assert.doesNotMatch(
    agendaDdl.slice(0, agendaDdl.search(/create table if not exists public\.ffjudo_sync_runs/i)),
    /contact|niveau/i
  );
});

test("supabase schema stores push subscriptions per account, server-side only", () => {
  assert.match(schema, /create table if not exists public\.push_subscriptions/i);
  const ddl = schema.slice(schema.search(/create table if not exists public\.push_subscriptions/i));
  const tableDdl = ddl.slice(0, ddl.indexOf(");"));
  assert.match(tableDdl, /endpoint text primary key/i);
  assert.match(tableDdl, /id_judoka text not null/i);
  assert.match(
    tableDdl,
    /references public\.judokas \(id_judoka\)\s+on update cascade on delete cascade/i
  );
  assert.match(tableDdl, /p256dh text not null/i);
  assert.match(tableDdl, /auth text not null/i);
  assert.match(tableDdl, /last_success_at timestamptz/i);
  assert.match(
    schema,
    /create index if not exists push_subscriptions_id_judoka_idx on public\.push_subscriptions \(id_judoka\)/i
  );
  assert.match(schema, /alter table public\.push_subscriptions enable row level security/i);
  assert.match(schema, /revoke all on table public\.push_subscriptions from anon, authenticated/i);
  assert.match(
    schema,
    /grant select, insert, update, delete on table public\.push_subscriptions to service_role/i
  );
});

test("NOTIF-011 : chaque participation retient l'envoi de ses rappels J-5 et veille", () => {
  assert.match(schema, /add column if not exists rappel_j5_envoye_le timestamptz/i);
  assert.match(schema, /add column if not exists rappel_veille_envoye_le timestamptz/i);
});
