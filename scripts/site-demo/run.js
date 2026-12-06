/* global document, NodeFilter, getComputedStyle -- code exécuté dans le navigateur */
// Site « Ayumi en images » : régénère les captures de la vitrine GitHub Pages.
//
//   node scripts/site-demo/run.js [parcours…]
//
// Lance une base Supabase locale (Docker) avec le schéma du projet, la remplit de données fictives
// (scripts/site-demo/seed.js), sert l'application en local avec le vrai code, puis joue chaque
// parcours dans Chromium à 390 px. Les noms de personnes sont floutés sur les captures.
// Sortie : output/site/shots/*.png. La page du site vit sur la branche gh-pages.

const { execFileSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..", "..");
const OUT = path.join(ROOT, "output", "site", "shots");
const STACK = path.join(os.tmpdir(), "ayumi-site-stack");
const PROJECT_ID = "ayumi-site";
const EXCLUDED =
  "studio,imgproxy,mailpit,realtime,storage-api,edge-runtime,logflare,vector,supavisor,postgres-meta";

function run(command, args, options = {}) {
  return execFileSync(command, args, {
    encoding: "utf8",
    stdio: ["pipe", "pipe", "pipe"],
    ...options
  });
}

function startStack() {
  fs.mkdirSync(path.join(STACK, "supabase", "migrations"), { recursive: true });
  if (
    !fs.existsSync(path.join(STACK, "supabase", "config.jsonc")) &&
    !fs.existsSync(path.join(STACK, "supabase", "config.toml"))
  ) {
    run("supabase", ["init"], { cwd: STACK });
  }
  const configFile = ["config.jsonc", "config.toml"]
    .map((name) => path.join(STACK, "supabase", name))
    .find((file) => fs.existsSync(file));
  fs.writeFileSync(
    configFile,
    fs
      .readFileSync(configFile, "utf8")
      .replace(/("?project_id"?\s*[:=]\s*)"[^"]*"/, `$1"${PROJECT_ID}"`)
  );
  const migrations = path.join(ROOT, "supabase", "migrations");
  fs.readdirSync(migrations).forEach((file) =>
    fs.copyFileSync(path.join(migrations, file), path.join(STACK, "supabase", "migrations", file))
  );
  try {
    run("supabase", ["start", "-x", EXCLUDED], { cwd: STACK, stdio: "inherit" });
  } catch (error) {
    if (!/already running/i.test(String(error.stderr || error.message))) throw error;
  }
  const status = JSON.parse(
    run("supabase", ["status", "-o", "json"], { cwd: STACK })
      .replace(/^[^{]*/, "")
      .replace(/}[^}]*$/, "}")
  );
  return {
    apiUrl: status.API_URL,
    serviceRoleKey: status.SERVICE_ROLE_KEY,
    jwtSecret: status.JWT_SECRET
  };
}

function dbContainer() {
  return run("docker", ["ps", "--format", "{{.Names}}"])
    .split("\n")
    .find((name) => name === `supabase_db_${PROJECT_ID}`);
}

const TABLES = [
  "combat_scores",
  "combats",
  "competitions",
  "club_competitions",
  "parent_judokas",
  "coach_clubs",
  "club_admins",
  "club_membership_requests",
  "access_invitations",
  "push_subscriptions",
  "judokas",
  "clubs",
  "ffjudo_events",
  "ffjudo_sync_runs"
];

function resetData(today) {
  const { buildDataset } = require("./seed");
  const script = `begin;\ntruncate ${TABLES.map((table) => `public.${table}`).join(", ")} cascade;\n${buildDataset(today).sql}\ncommit;\n`;
  run(
    "docker",
    ["exec", "-i", dbContainer(), "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-q"],
    { input: script }
  );
}

function signToken(email, stack) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "HS256", typ: "JWT" });
  const payload = encode({
    email,
    role: "authenticated",
    iss: `${stack.apiUrl}/auth/v1`,
    exp: Math.floor(Date.now() / 1000) + 6 * 3600
  });
  const signature = crypto
    .createHmac("sha256", stack.jwtSecret)
    .update(`${header}.${payload}`)
    .digest("base64url");
  return `${header}.${payload}.${signature}`;
}

// Floute les noms de personnes sans toucher au DOM de Vue : des voiles posés par-dessus le texte.
async function blurNames(page, names) {
  await page.evaluate((list) => {
    document.querySelectorAll(".site-demo-blur").forEach((element) => element.remove());
    const pattern = new RegExp(
      `(?<![\\p{L}])(${list.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\p{L}])`,
      "gu"
    );
    const veil = (rect, owner) => {
      if (!rect.width || !rect.height) return;
      // Un texte caché sous une barre fixe ou un dialogue n'est pas voilé par-dessus.
      const hit =
        owner && document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      if (owner && (!hit || !(owner.contains(hit) || hit.contains(owner)))) return;
      const element = document.createElement("div");
      element.className = "site-demo-blur";
      Object.assign(element.style, {
        position: "fixed",
        left: `${rect.left - 2}px`,
        top: `${rect.top - 1}px`,
        width: `${rect.width + 4}px`,
        height: `${rect.height + 2}px`,
        backdropFilter: "blur(5px)",
        webkitBackdropFilter: "blur(5px)",
        borderRadius: "4px",
        zIndex: 2147483647,
        pointerEvents: "none"
      });
      document.body.appendChild(element);
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || parent.closest("script,style,.site-demo-blur")) continue;
      const style = getComputedStyle(parent);
      if (style.visibility === "hidden" || style.display === "none") continue;
      for (const match of node.data.matchAll(pattern)) {
        const range = document.createRange();
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        Array.from(range.getClientRects()).forEach((rect) => veil(rect, parent));
      }
    }
    document.querySelectorAll("input[type=text], input:not([type]), textarea").forEach((input) => {
      if (input.value && pattern.test(input.value)) {
        const rect = input.getBoundingClientRect();
        veil({
          left: rect.left + 12,
          top: rect.top + 8,
          width: Math.min(rect.width - 24, input.value.length * 9),
          height: rect.height - 16
        });
      }
      pattern.lastIndex = 0;
    });
  }, names);
}

module.exports = { startStack, resetData, signToken, blurNames, OUT, ROOT };

if (require.main === module) {
  (async () => {
    const { chromium } = require("@playwright/test");
    const { startServer } = require("./server");
    const { journeys, personNames } = require("./journeys");
    const today = new Date().toISOString().slice(0, 10);
    const stack = startStack();
    Object.assign(process.env, {
      SUPABASE_URL: stack.apiUrl,
      SUPABASE_SERVICE_ROLE_KEY: stack.serviceRoleKey,
      SUPABASE_ANON_KEY: "site-demo",
      SUPABASE_JWT_SECRET: stack.jwtSecret,
      RGPD_CONTACT_EMAIL: "contact@ayumi.test",
      MCP_JWT_SECRET: crypto.randomBytes(32).toString("hex")
    });
    fs.mkdirSync(OUT, { recursive: true });
    const server = await startServer();
    const appUrl = `http://127.0.0.1:${server.address().port}`;
    const browser = await chromium.launch({ args: ["--lang=fr-FR"] });
    const wanted = process.argv.slice(2);
    const failures = [];
    try {
      for (const journey of journeys.filter((item) => !wanted.length || wanted.includes(item.id))) {
        resetData(today);
        const contexts = [];
        const openAs = async (email) => {
          const context = await browser.newContext({
            viewport: { width: 390, height: 844 },
            deviceScaleFactor: 2,
            locale: "fr-FR",
            timezoneId: "Europe/Paris",
            colorScheme: "light"
          });
          contexts.push(context);
          if (email) {
            const session = {
              access_token: signToken(email, stack),
              refresh_token: "",
              expires_at: Math.floor(Date.now() / 1000) + 6 * 3600
            };
            await context.addInitScript(
              (value) => localStorage.setItem("kiroku_supabase_session", JSON.stringify(value)),
              session
            );
          }
          const opened = await context.newPage();
          opened.on("dialog", (dialog) => dialog.dismiss());
          if (process.env.SITE_DEMO_DEBUG) {
            opened.on(
              "console",
              (message) =>
                message.type() !== "log" && console.log(`    [console] ${message.text()}`)
            );
            opened.on("pageerror", (error) => console.log(`    [page] ${error.message}`));
          }
          return opened;
        };
        const page = await openAs(journey.email);
        const shot = async (name, target = page) => {
          await target.waitForTimeout(350);
          await blurNames(target, personNames);
          await target.screenshot({ path: path.join(OUT, `${name}.png`) });
          await target.evaluate(() =>
            document.querySelectorAll(".site-demo-blur").forEach((element) => element.remove())
          );
          console.log(`  ${name}.png`);
        };
        console.log(`Parcours ${journey.id}`);
        try {
          await journey.play({ page, shot, appUrl, openAs, context: page.context() });
        } catch (error) {
          failures.push(`${journey.id} : ${error.message.split("\n")[0]}`);
          const pages = contexts.flatMap((context) => context.pages());
          for (const [index, opened] of pages.entries()) {
            await opened
              .screenshot({ path: path.join(OUT, `_erreur-${journey.id}-${index + 1}.png`) })
              .catch(() => {});
          }
        }
        for (const context of contexts) await context.close();
      }
    } finally {
      await browser.close();
      server.close();
    }
    if (failures.length) {
      console.error(`Échecs :\n${failures.join("\n")}`);
      process.exitCode = 1;
    } else if (!wanted.length) {
      const { steps } = require("./build-site").buildSite();
      console.log(
        `output/site/index.html : ${steps} écrans. Publier : copier output/site sur la branche gh-pages.`
      );
    }
  })();
}
