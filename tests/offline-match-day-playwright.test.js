/* global window */
// OFF-011 : le jour J, la compétition du jour s'ouvre et se saisit hors connexion,
// même sans avoir été consultée avant (données fictives).
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { chromium, expect } = require("@playwright/test");

const root = path.join(__dirname, "..");
const clientHandler = require(path.join(root, "api", "client.js"));
const serviceWorkerHandler = require(path.join(root, "api", "service-worker.js"));
const { renderIndexHtml } = require(path.join(root, "api", "app.js"));

function localDate(offsetDays) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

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

const CLUB = { clubId: "club-nantes", name: "Judo Club Nantes" };
const parent = {
  judokaId: "P1",
  accountEmail: "parent@example.com",
  firstName: "Claire",
  lastName: "Durand",
  profileType: "PARENT",
  accessRole: "NORMAL"
};
const coach = {
  judokaId: "COACH1",
  accountEmail: "coach@example.com",
  firstName: "Marc",
  lastName: "Coach",
  profileType: "JUDOKA",
  accessRole: "COACH",
  clubId: CLUB.clubId
};
const judoka = (judokaId, firstName) => ({
  judokaId,
  accountEmail: "",
  firstName,
  lastName: "Durand",
  profileType: "JUDOKA",
  accessRole: "NORMAL",
  ageCategory: "Minime",
  weightCategory: "-46kg",
  clubId: CLUB.clubId
});
const lea = judoka("C1", "Léa");
const tom = judoka("C2", "Tom");

function participation(competitionId, owner, date, clubCompetitionId = "CC1") {
  return {
    competitionId,
    ownerJudokaId: owner.judokaId,
    name: "Tournoi du jour",
    competitionDate: date,
    ageCategory: "Minime",
    weightCategory: "-46kg",
    level: "Départemental",
    clubCompetitionId,
    result: null,
    coachReview: "",
    presence: "PRESENT"
  };
}

async function startServer({ role, competitionDate }) {
  const rpc = [];
  const competitions =
    role === "coach"
      ? [participation("COMP1", lea, competitionDate), participation("COMP2", tom, competitionDate)]
      : [participation("COMP1", lea, competitionDate)];
  const account = role === "coach" ? coach : parent;
  const server = http.createServer(async (req, res) => {
    const pathname = req.url.split("?")[0];
    if (pathname === "/service-worker.js") {
      const result = await callHandler(serviceWorkerHandler, req);
      res.writeHead(result.statusCode, result.headers);
      res.end(result.body);
      return;
    }
    if (pathname === "/api/client") {
      const result = await callHandler(clientHandler, req);
      res.writeHead(result.statusCode, result.headers);
      res.end(result.body);
      return;
    }
    if (pathname === "/api/styles") {
      res.writeHead(200, { "content-type": "text/css; charset=utf-8" });
      res.end(fs.readFileSync(path.join(root, "assets", "app.css"), "utf8"));
      return;
    }
    if (pathname === "/manifest.webmanifest") {
      res.writeHead(200, { "content-type": "application/manifest+json" });
      res.end(JSON.stringify({ name: "Ayumi", start_url: "/" }));
      return;
    }
    if (pathname === "/api/rpc") {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        const request = JSON.parse(body || "{}");
        rpc.push(request);
        let result = { success: true };
        if (request.method === "getInitialData") {
          result = {
            user: account,
            isAdmin: false,
            isCoach: role === "coach",
            isParent: role !== "coach",
            competitions,
            combatRecords: {},
            clubCompetitions:
              role === "coach"
                ? [
                    {
                      clubCompetitionId: "CC1",
                      name: "Tournoi du jour",
                      competitionDate,
                      clubId: CLUB.clubId,
                      responseDeadline: ""
                    }
                  ]
                : [],
            clubs: role === "coach" ? [CLUB] : [],
            judokas: role === "coach" ? [coach, lea, tom] : [parent, lea]
          };
        } else if (request.method === "getCompetitionDetail") {
          const competition = competitions.find((item) => item.competitionId === request.args[0]);
          result = { competition, combats: [], canEditCompetition: true };
        } else if (request.method === "getCombatSuggestions") {
          result = { opponents: ["Adversaire déjà rencontré"], techniques: [] };
        } else if (request.method === "getClubCompetitionDetail") {
          result = {
            clubCompetition: {
              id_club_competition: "CC1",
              nom: "Tournoi du jour",
              date: competitionDate,
              categorie_age: "Minime",
              niveau: "Départemental",
              club_id: CLUB.clubId
            },
            participations: competitions,
            judokas: [lea, tom],
            combatRecords: {}
          };
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ result }));
      });
      return;
    }
    if (pathname === "/") {
      const runtime = `window.KIROKU_RUNTIME_CONFIG={runtime:"vercel",appUrl:"http://127.0.0.1:${server.address().port}",supabaseUrl:"http://supabase.test",supabaseAnonKey:"anon-key"};`;
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(renderIndexHtml().replace("</head>", `<script>${runtime}</script></head>`));
      return;
    }
    res.writeHead(404);
    res.end("Not found");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, rpc, account, url: `http://127.0.0.1:${server.address().port}` };
}

async function openOnline(browser, setup) {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
  await context.addInitScript(
    (session) => window.localStorage.setItem("kiroku_supabase_session", JSON.stringify(session)),
    {
      access_token: tokenFor(setup.account.accountEmail),
      refresh_token: "",
      expires_at: Math.floor(Date.now() / 1000) + 3600
    }
  );
  const page = await context.newPage();
  await page.goto(setup.url);
  await page.locator("#homeView").waitFor({ state: "visible" });
  await page.waitForFunction(() => window.navigator.serviceWorker.controller !== null);
  return { context, page };
}

// Relance l'application hors connexion dans un nouvel onglet (même stockage, même service worker).
async function reopenOffline(context, url, hash) {
  const page = await context.newPage();
  await context.setOffline(true);
  await page.goto(`${url}/${hash}`);
  // Un onglet ouvert après la coupure garde navigator.onLine à true sous Playwright.
  await context.setOffline(false);
  await context.setOffline(true);
  // Sous Playwright, navigator.onLine reste à true : c'est le cas du gymnase où le téléphone
  // affiche du réseau mais où rien ne passe. Les lectures doivent alors venir du cache.
  await page.reload();
  return page;
}

const methods = (rpc) => rpc.map((request) => request.method);

async function withSetup(options, run) {
  const setup = await startServer(options);
  const browser = await chromium.launch({ headless: true });
  try {
    await run(browser, setup);
  } finally {
    await browser.close();
    setup.server.closeAllConnections();
    await new Promise((resolve) => setup.server.close(resolve));
  }
}

test("OFF-011 : une compétition club déjà ouverte se rouvre hors connexion, et la déconnexion efface son cache", async () => {
  await withSetup({ role: "coach", competitionDate: localDate(5) }, async (browser, setup) => {
    const { context } = await openOnline(browser, setup);
    const page = await context.newPage();
    await page.goto(`${setup.url}/#clubcompetitiondetail?clubCompetition=CC1`);
    await expect(page.locator("#clubCompetitionDetailView")).toContainText("Tournoi du jour");

    const offline = await reopenOffline(
      context,
      setup.url,
      "#clubcompetitiondetail?clubCompetition=CC1"
    );
    await expect(offline.locator("#clubCompetitionDetailView")).toContainText("Tournoi du jour");
    await expect(offline.locator("#clubCompetitionDetailView")).toContainText("Léa");

    await context.setOffline(false);
    await offline.locator("#userInfo").click();
    await offline.locator("#logoutButton").click();
    await expect(offline.getByText("Vous êtes déconnecté.")).toBeVisible();
    const keys = await offline.evaluate(() => Object.keys(window.localStorage));
    assert.equal(keys.filter((key) => key.startsWith("kiroku_club_competition_detail:")).length, 0);
  });
});

test("OFF-011 : le parent ouvre hors connexion la compétition du jour jamais consultée et saisit un combat", async () => {
  await withSetup({ role: "parent", competitionDate: localDate(0) }, async (browser, setup) => {
    const { context } = await openOnline(browser, setup);
    await expect.poll(() => methods(setup.rpc).includes("getCompetitionDetail")).toBe(true);
    await expect.poll(() => methods(setup.rpc).includes("getCombatSuggestions")).toBe(true);

    const offline = await reopenOffline(context, setup.url, "#competition?competition=COMP1");
    await offline.locator("#competitionView").waitFor({ state: "visible" });
    await offline.getByRole("button", { name: "Ajouter un combat" }).click();
    await offline.locator("#combatFormView").waitFor({ state: "visible" });
    await expect(
      offline.locator('#combat_adversaire_suggestions option[value="Adversaire déjà rencontré"]')
    ).toHaveCount(1);
  });
});

test("OFF-011 : le coach ouvre hors connexion la compétition club du jour et un participant", async () => {
  await withSetup({ role: "coach", competitionDate: localDate(1) }, async (browser, setup) => {
    const { context } = await openOnline(browser, setup);
    await expect.poll(() => methods(setup.rpc).includes("getClubCompetitionDetail")).toBe(true);
    await expect
      .poll(() => setup.rpc.filter((r) => r.method === "getCompetitionDetail").length)
      .toBe(2);

    const offline = await reopenOffline(
      context,
      setup.url,
      "#clubcompetitiondetail?clubCompetition=CC1"
    );
    await expect(offline.locator("#clubCompetitionDetailView")).toContainText("Tom");
    const tomPage = await reopenOffline(context, setup.url, "#competition?competition=COMP2");
    await tomPage.locator("#competitionView").waitFor({ state: "visible" });
    await expect(tomPage.locator("#competitionView")).toContainText("Tom");
  });
});

test("OFF-011 : une compétition dans deux jours n'est pas préchargée", async () => {
  await withSetup({ role: "parent", competitionDate: localDate(2) }, async (browser, setup) => {
    const { page } = await openOnline(browser, setup);
    await page.waitForTimeout(1500);
    assert.deepEqual(
      methods(setup.rpc).filter((method) => method !== "getInitialData"),
      []
    );
  });
});

test("OFF-002 : la barre « Hors connexion » tient dans son cadre et ne recouvre pas l'en-tête, même à 320 px", async () => {
  await withSetup({ role: "parent", competitionDate: localDate(5) }, async (browser, setup) => {
    for (const width of [320, 375]) {
      const context = await browser.newContext({ viewport: { width, height: 700 } });
      await context.addInitScript(
        (session) =>
          window.localStorage.setItem("kiroku_supabase_session", JSON.stringify(session)),
        {
          access_token: tokenFor(setup.account.accountEmail),
          refresh_token: "",
          expires_at: Math.floor(Date.now() / 1000) + 3600
        }
      );
      const page = await context.newPage();
      await page.goto(setup.url);
      await page.locator("#homeView").waitFor({ state: "visible" });
      await page.waitForFunction(() => window.navigator.serviceWorker.controller !== null);
      await context.setOffline(true);
      await page.reload();
      const status = page.locator(".offline-status");
      await expect(status).toHaveText(/Hors connexion/);
      const layout = await status.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const brand = window.document.querySelector(".brand").getBoundingClientRect();
        const account = window.document.querySelector("#accountMenu").getBoundingClientRect();
        const overlaps = (other) =>
          box.left < other.right &&
          box.right > other.left &&
          box.top < other.bottom &&
          box.bottom > other.top;
        return {
          overflows:
            element.scrollHeight > element.clientHeight + 1 ||
            element.scrollWidth > element.clientWidth + 1,
          overlapsBrand: overlaps(brand),
          overlapsAccount: overlaps(account),
          inViewport: box.left >= 0 && box.right <= window.innerWidth
        };
      });
      assert.deepEqual(
        layout,
        { overflows: false, overlapsBrand: false, overlapsAccount: false, inViewport: true },
        `largeur ${width}`
      );
      await context.close();
    }
  });
});
