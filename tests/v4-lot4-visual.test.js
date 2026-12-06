/* global getComputedStyle */
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { chromium, expect } = require("@playwright/test");

const root = path.join(__dirname, "..");
const clientHandler = require(path.join(root, "api", "client.js"));
const { renderIndexHtml } = require(path.join(root, "api", "app.js"));

// V4 lot 4 (données fictives) : connexion, en-tête et menu du compte, confirmation, message, état vide.
// V4_SHOT=before|after préfixe les captures.
const SHOT = process.env.V4_SHOT || "after";
const ASSERT = SHOT === "after";

const CLUB = { clubId: "club-nantes", name: "Judo Club Nantes" };

function tokenFor(email) {
  return `header.${Buffer.from(JSON.stringify({ email })).toString("base64url")}.signature`;
}

function callHandler(handler, req) {
  return new Promise((resolve) => {
    const headers = {};
    handler(req, {
      setHeader(name, value) {
        headers[name.toLowerCase()] = value;
      },
      status(code) {
        this.statusCode = code;
        return this;
      },
      send(body) {
        resolve({ statusCode: this.statusCode || 200, headers, body: String(body) });
      }
    });
  });
}

function localDate(offsetDays) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const person = (judokaId, firstName, lastName, extra = {}) => ({
  judokaId,
  accountEmail: "",
  firstName,
  lastName,
  profileType: "JUDOKA",
  accessRole: "NORMAL",
  ageCategory: "Minime",
  weightCategory: "-46kg",
  beltColor: "",
  gender: "Homme",
  yearInCategory: "",
  handedness: "Droitier",
  clubId: CLUB.clubId,
  registrationSeason: 2099,
  ...extra
});

const coach = person("coach-1", "Alex", "Martin", {
  accountEmail: "coach@example.com",
  accessRole: "COACH",
  ageCategory: "Senior",
  clubId: ""
});

const ROSTER = [
  ["j-hugo", "Hugo", "Durand", "Orange", "Minime", "-46kg", "1", 2099],
  ["j-malo", "Malo", "Garnier", "Vert", "Minime", "-50kg", "2", 2099],
  ["j-zoe", "Zoé", "Lambert", "Blanc", "Minime", "-44kg", "", 2020],
  ["j-lea", "Léa", "Morel", "Orange", "Minime", "-48kg", "2", 2099],
  ["j-noah", "Noah", "Petit", "Blanc-Jaune", "Benjamin", "-38kg", "", 2099],
  ["j-jade", "Jade", "Roux", "Jaune", "Benjamin", "-40kg", "", 2099],
  ["j-ines", "Inès", "Tavares", "Vert", "Minime", "-52kg", "1", 2099],
  ["j-sami", "Sami", "Touré", "Jaune", "Benjamin", "-34kg", "", 2020]
];
const judokas = ROSTER.map(([id, first, last, belt, age, weight, year, season]) =>
  person(id, first, last, {
    beltColor: belt,
    ageCategory: age,
    weightCategory: weight,
    yearInCategory: year,
    registrationSeason: season
  })
);
const cc = (id, name, offset) => ({
  clubCompetitionId: id,
  name,
  competitionDate: localDate(offset),
  clubId: CLUB.clubId
});
const clubCompetitions = [
  cc("cc-noel", "Interclubs de Noël", 2),
  cc("cc-herblain", "Tournoi de Saint-Herblain", 15),
  cc("cc-coupe", "Coupe de Loire-Atlantique", -7),
  cc("cc-dept", "Championnat départemental", -13),
  cc("cc-reze", "Tournoi de Rezé", -24)
];
const entry = (ccId, owner, result = "", presence = "") => {
  const event = clubCompetitions.find((item) => item.clubCompetitionId === ccId);
  return {
    competitionId: `${ccId}-${owner}`,
    clubCompetitionId: ccId,
    ownerJudokaId: owner,
    name: event.name,
    competitionDate: event.competitionDate,
    ageCategory: "Minime",
    weightCategory: "",
    level: "Départemental",
    result,
    presence,
    coachReview: ""
  };
};
const competitions = [
  entry("cc-noel", "j-hugo"),
  entry("cc-noel", "j-lea"),
  entry("cc-herblain", "j-noah"),
  // CONV-007 : Hugo était absent à la Coupe : rien à classer pour lui.
  entry("cc-coupe", "j-hugo", "", "ABSENT"),
  entry("cc-coupe", "j-lea", "1er"),
  entry("cc-coupe", "j-ines", "3e"),
  entry("cc-dept", "j-malo", "2e"),
  entry("cc-dept", "j-ines", "Non classé"),
  entry("cc-reze", "j-hugo"),
  entry("cc-reze", "j-jade", "5e")
];

async function startServer() {
  const server = http.createServer(async (req, res) => {
    if (req.url.split("?")[0] === "/api/client") {
      const response = await callHandler(clientHandler, req);
      res.writeHead(response.statusCode, response.headers);
      res.end(response.body);
      return;
    }
    if (req.url.split("?")[0] === "/api/styles") {
      res.writeHead(200, { "content-type": "text/css; charset=utf-8" });
      res.end(fs.readFileSync(path.join(root, "assets", "app.css"), "utf8"));
      return;
    }
    if (req.url === "/api/rpc") {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        const request = JSON.parse(body || "{}");
        let result = null;
        if (request.method === "getClubCompetitionDetail") {
          const event = clubCompetitions.find((item) => item.clubCompetitionId === request.args[0]);
          result = {
            clubCompetition: {
              id_club_competition: event.clubCompetitionId,
              nom: event.name,
              date: event.competitionDate,
              categorie_age: "Minime",
              niveau: "Départemental",
              club_id: CLUB.clubId
            },
            participations: competitions.filter(
              (c) => c.clubCompetitionId === event.clubCompetitionId
            ),
            judokas,
            combatRecords: {}
          };
        } else if (request.method === "getCompetitionDetail") {
          const competition = competitions.find((c) => c.competitionId === request.args[0]);
          result = { competition, combats: [], canEditCompetition: true };
        } else if (request.method === "deleteClubCompetition") {
          // COMP-018 : dès le jour J, seules les participations sans saisie sont supprimées.
          const deletedCompetitionIds = request.args[0] === "cc-coupe" ? ["cc-coupe-j-hugo"] : [];
          result = { success: true, message: "Compétition club supprimée.", deletedCompetitionIds };
        } else if (request.method === "getInitialData") {
          result = {
            user: coach,
            isAdmin: false,
            isCoach: true,
            isParent: false,
            competitions,
            combatRecords: {},
            clubCompetitions,
            clubs: [CLUB],
            judokas: [coach, ...judokas]
          };
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ result }));
      });
      return;
    }
    if (req.url === "/" || req.url.startsWith("/?")) {
      const runtime = `window.KIROKU_RUNTIME_CONFIG={runtime:"vercel",appUrl:"http://127.0.0.1:${server.address().port}",supabaseUrl:"http://supabase.test",supabaseAnonKey:"anon-key"};`;
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(renderIndexHtml().replace("</head>", `<script>${runtime}</script></head>`));
      return;
    }
    res.writeHead(404);
    res.end("Not found");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, url: `http://127.0.0.1:${server.address().port}` };
}

async function openLogin(t, viewport) {
  const { server, url } = await startServer();
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  t.after(async () => {
    await context.close();
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  });
  await page.goto(url);
  await page.locator("#loginView").waitFor({ state: "visible" });
  return page;
}

async function openTab(t, viewport, label) {
  const { server, url } = await startServer();
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport });
  await context.addInitScript(
    (session) => localStorage.setItem("kiroku_supabase_session", JSON.stringify(session)),
    {
      access_token: tokenFor(coach.accountEmail),
      refresh_token: "",
      expires_at: Math.floor(Date.now() / 1000) + 3600
    }
  );
  const page = await context.newPage();
  t.after(async () => {
    await context.close();
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  });
  await page.goto(url);
  await page.locator("#homeView").waitFor({ state: "visible" });
  await page.locator("#homeView").getByRole("button", { name: label, exact: true }).click();
  await page.waitForTimeout(400);
  return page;
}

const VIEWPORTS = [
  ["mobile", { width: 375, height: 812 }],
  ["desktop", { width: 1440, height: 900 }]
];

for (const [name, viewport] of VIEWPORTS) {
  const shot = (page, step, fullPage = true) =>
    page.screenshot({
      path: `output/playwright/v4-lot4-${SHOT}-${name}-${step}.png`,
      fullPage,
      animations: "disabled"
    });

  test(`V4 lot 4 : connexion sur ${name}`, async (t) => {
    const page = await openLogin(t, viewport);
    await page.waitForTimeout(300);
    if (ASSERT) {
      await expect(page.locator("#appHeader h1")).toHaveText("Ayumi");
      await expect(page.locator("#loginView h2")).toHaveText("Connexion");
      const loginBg = await page
        .locator("#loginView .login-container")
        .evaluate((el) => getComputedStyle(el).backgroundColor);
      assert.equal(loginBg, "rgb(255, 255, 255)");
    }
    await shot(page, "01-connexion");
  });

  test(`V4 lot 4 : en-tête et menu du compte sur ${name}`, async (t) => {
    const page = await openTab(t, viewport, "Accueil");
    await page.locator("#accountMenu summary").click();
    await page.waitForTimeout(300);
    if (ASSERT) {
      await expect(page.locator("#userInfo .user-pill-avatar")).toHaveText("AM");
      const identity = page.locator(".account-menu-identity");
      await expect(identity).toContainText("Alex Martin");
      await expect(identity).toContainText("Coach");
      await expect(page.locator("#logoutButton")).toHaveCSS("color", "rgb(159, 47, 45)");
      // UIX-051 : espaces, informations, déconnexion, séparés par un trait.
      await expect(page.locator("#accountMenu [role=menuitem]")).toHaveText([
        "Mon espace",
        "À propos d'Ayumi",
        "Données personnelles",
        "Se déconnecter"
      ]);
      await expect(page.locator("#accountMenu .account-menu-group")).toHaveCount(3);
    }
    await shot(page, "02-menu-compte", false);
  });

  test(`V4 lot 4 : confirmation, message et état vide sur ${name}`, async (t) => {
    const page = await openTab(t, viewport, "Compétitions");
    await page.locator("#clubCompetitionsSearch").fill("zzz");
    await page.waitForTimeout(300);
    if (ASSERT) {
      await expect(page.locator("#clubCompetitionsList .empty-action")).toHaveCSS(
        "border-top-style",
        "none"
      );
    }
    await shot(page, "03-etat-vide", false);
    await page.locator("#clubCompetitionsSearch").fill("");
    await page
      .locator("#clubCompetitionsList .competition-open-button")
      .filter({ hasText: "Interclubs de Noël" })
      .click();
    const detail = page.locator("#clubCompetitionDetailView");
    await detail.waitFor({ state: "visible" });
    await detail.locator(".page-menu summary").click();
    await detail.getByRole("menuitem", { name: "Supprimer la compétition club" }).click();
    await page.locator("#confirmDialog").waitFor({ state: "visible" });
    await page.waitForTimeout(300);
    if (ASSERT) {
      const actions = page.locator(".confirm-dialog-actions button");
      await expect(actions).toHaveText(["Annuler", "Supprimer"]);
      await expect(page.locator("#confirmDialogConfirm")).toHaveClass(/confirm-dialog-danger/);
    }
    await shot(page, "04-confirmation", false);
    await page.locator("#confirmDialogConfirm").click();
    await page.locator("#toastLayer .toast").first().waitFor();
    await page.waitForTimeout(300);
    if (ASSERT) {
      const message = page.locator("#toastLayer .toast .success");
      await expect(message).toContainText("Compétition club supprimée.");
      await expect(message).toHaveCSS("background-color", "rgb(14, 26, 43)");
    }
    await shot(page, "05-message", false);
  });
}

for (const [name, viewport] of VIEWPORTS) {
  test(`COMP-018 : supprimer une compétition club passée retire les participations sans saisie sur ${name}`, async (t) => {
    const page = await openTab(t, viewport, "Compétitions");
    const shot = (step) =>
      page.screenshot({
        path: `output/playwright/comp018-${SHOT}-${name}-${step}.png`,
        animations: "disabled"
      });
    await page
      .locator("#clubCompetitionsList .competition-open-button")
      .filter({ hasText: "Coupe de Loire-Atlantique" })
      .click();
    const detail = page.locator("#clubCompetitionDetailView");
    await detail.waitFor({ state: "visible" });
    await detail.locator(".page-menu summary").click();
    await detail.getByRole("menuitem", { name: "Supprimer la compétition club" }).click();
    await page.locator("#confirmDialog").waitFor({ state: "visible" });
    await page.waitForTimeout(300);
    if (ASSERT) {
      await expect(page.locator("#confirmDialogMessage")).toContainText(
        "Les participations sans combat ni classement seront supprimées ; les autres seront détachées avec leurs combats."
      );
    }
    await shot("confirm");
    await page.locator("#confirmDialogConfirm").click();
    await page.locator("#toastLayer .toast").first().waitFor();
    if (ASSERT) {
      // La participation vide disparaît, les autres restent détachées.
      const cached = await page.evaluate(() => {
        const key = Object.keys(localStorage).find(
          (candidate) =>
            candidate !== "kiroku_supabase_session" &&
            /initial/i.test(candidate) &&
            localStorage.getItem(candidate).startsWith("{")
        );
        return JSON.parse(localStorage.getItem(key)).data.competitions;
      });
      const coupe = cached.filter((c) => c.competitionId.startsWith("cc-coupe-"));
      assert.deepEqual(
        coupe.map((c) => [c.competitionId, c.clubCompetitionId]),
        [
          ["cc-coupe-j-lea", null],
          ["cc-coupe-j-ines", null]
        ]
      );
    }
  });
}

for (const [name, viewport] of VIEWPORTS) {
  test(`CONV-007 : un absent n'est plus à classer côté coach sur ${name}`, async (t) => {
    const page = await openTab(t, viewport, "Accueil");
    await page.waitForTimeout(300);
    if (ASSERT) {
      const todo = page.getByRole("region", { name: /À faire/ });
      await expect(todo).toContainText("Tournoi de Rezé");
      await expect(todo).not.toContainText("Coupe de Loire-Atlantique");
      await expect(page.locator("#homeView")).toContainText("1 classement vous attend");
    }
    await page.screenshot({
      path: `output/playwright/conv007-${SHOT}-coach-${name}-01-accueil.png`,
      fullPage: true,
      animations: "disabled"
    });
    await page.getByRole("button", { name: "Compétitions", exact: true }).click();
    await page
      .locator("#clubCompetitionsList .competition-open-button")
      .filter({ hasText: "Coupe de Loire-Atlantique" })
      .click();
    const detail = page.locator("#clubCompetitionDetailView");
    await detail.waitFor({ state: "visible" });
    await page.waitForTimeout(300);
    if (ASSERT) {
      await expect(detail).toContainText("2 classés sur 2");
      await expect(detail).toContainText("Tous classés");
      await expect(detail).toContainText("1 absent");
      const hugo = detail.locator(".participant-card").filter({ hasText: "Hugo" });
      await expect(hugo.locator(".row-tag")).toHaveText("Absent");
    }
    await page.screenshot({
      path: `output/playwright/conv007-${SHOT}-coach-${name}-02-detail.png`,
      fullPage: true,
      animations: "disabled"
    });
  });
}

test("V4 lot 4 : aucune fenêtre native du navigateur", () => {
  const sources = ["app-runtime.ts", "app-screen-login.ts", "app-notifications.ts"].map((file) =>
    fs.readFileSync(path.join(root, "assets", file), "utf8")
  );
  for (const source of sources) assert.doesNotMatch(source, /\b(alert|confirm|prompt)\(/);
});
