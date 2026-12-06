const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { chromium, expect } = require("@playwright/test");

const root = path.join(__dirname, "..");
const clientHandler = require(path.join(root, "api", "client.js"));
const { renderIndexHtml } = require(path.join(root, "api", "app.js"));

// Revue des parcours par profil (données fictives) : ADMIN-1, ADMIN-2, PART-1, FAM-1.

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

const person = (judokaId, firstName, extra = {}) => ({
  judokaId,
  firstName,
  lastName: "Test",
  accountEmail: `${firstName.toLowerCase()}@example.com`,
  profileType: "JUDOKA",
  accessRole: "NORMAL",
  ageCategory: "Minime",
  clubId: CLUB.clubId,
  registrationSeason: 2026,
  ...extra
});

async function startServer(scenario) {
  const rpc = [];
  const server = http.createServer(async (req, res) => {
    const route = req.url.split("?")[0];
    if (route === "/api/client") {
      const result = await callHandler(clientHandler, req);
      res.writeHead(result.statusCode, result.headers);
      res.end(result.body);
      return;
    }
    if (route === "/api/styles") {
      res.writeHead(200, { "content-type": "text/css; charset=utf-8" });
      res.end(fs.readFileSync(path.join(root, "assets", "app.css"), "utf8"));
      return;
    }
    if (route === "/api/rpc") {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        const request = JSON.parse(body || "{}");
        rpc.push(request);
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ result: scenario(request) }));
      });
      return;
    }
    if (route === "/") {
      const runtime = `window.KIROKU_RUNTIME_CONFIG={runtime:"vercel",appUrl:${JSON.stringify(`http://127.0.0.1:${server.address().port}`)},supabaseUrl:"http://supabase.test",supabaseAnonKey:"anon-key"};`;
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(renderIndexHtml().replace("</head>", `<script>${runtime}</script></head>`));
      return;
    }
    res.writeHead(404);
    res.end("Not found");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, url: `http://127.0.0.1:${server.address().port}`, rpc };
}

async function openApp(t, scenario, email, viewport) {
  const { server, url, rpc } = await startServer(scenario);
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport });
  await context.addInitScript(
    (session) => localStorage.setItem("kiroku_supabase_session", JSON.stringify(session)),
    {
      access_token: tokenFor(email),
      refresh_token: "",
      expires_at: Math.floor(Date.now() / 1000) + 3600
    }
  );
  const page = await context.newPage();
  const nativeDialogs = [];
  page.on("dialog", async (dialog) => {
    nativeDialogs.push(dialog.message());
    await dialog.dismiss();
  });
  t.after(async () => {
    assert.deepEqual(nativeDialogs, []);
    await context.close();
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  });
  await page.goto(url);
  await page.locator("#homeView").waitFor({ state: "visible" });
  return { page, rpc };
}

const VIEWPORTS = [
  ["desktop", { width: 1440, height: 900 }],
  ["mobile", { width: 375, height: 812 }]
];

function adminScenario() {
  const admin = person("admin-1", "Alice", {
    accessRole: "NORMAL",
    isAdmin: true,
    adminAccess: true,
    clubId: ""
  });
  const users = [
    admin,
    person("j-lea", "Léa"),
    person("j-sam", "Sam", { clubId: "" }),
    person("j-tom", "Tom", { accessRole: "COACH" }),
    person("p-max", "Max", { profileType: "PARENT", clubId: "" })
  ];
  const page = (list) => ({ users: list, totalUsers: list.length, nextCursor: null });
  return (request) => {
    if (request.method === "getInitialData") {
      return {
        user: admin,
        isAdmin: true,
        isCoach: false,
        isParent: false,
        competitions: [],
        clubCompetitions: [],
        clubs: [],
        judokas: [admin]
      };
    }
    if (request.method === "getAdminsManagement") {
      return { user: admin, admins: [admin], ...page(users), accessInvitations: [] };
    }
    if (request.method === "getClubsManagement") {
      return {
        clubs: [
          { ...CLUB, coachIds: ["j-tom"], judokaCount: 2 },
          { clubId: "pole-espoir", name: "Pôle Espoir", coachIds: [], judokaCount: 0 }
        ],
        coaches: [users[3]]
      };
    }
    if (request.method === "getUsersPage") {
      const filter = request.args[0].filter;
      if (filter === "noClub")
        return page(
          users.filter((user) => user.profileType === "JUDOKA" && !user.clubId && user !== admin)
        );
      if (filter === "notRegistered") return page([]);
      if (filter === "coach") return page(users.filter((user) => user.accessRole === "COACH"));
      return page(users);
    }
    // CLUBADM-010 : les comptes proposés quand on tape un nom sur la carte du club.
    if (request.method === "getClubCandidates") {
      return {
        candidates: [
          { judokaId: "j-lea", fullName: "Léa Test", meta: "Judo Club Nantes · lea@example.com" },
          { judokaId: "p-max", fullName: "Max Test", meta: "Parent · max@example.com" }
        ]
      };
    }
    if (request.method === "setJudokaClubs") {
      return { success: true, message: "Club modifié." };
    }
    if (request.method === "grantCoachRole") {
      return { success: true, message: "Coach de Pôle Espoir." };
    }
    if (request.method === "removeClubCoach") {
      return { success: true, message: "Coach retiré de ce club." };
    }
    return null;
  };
}

for (const [name, viewport] of VIEWPORTS) {
  test(`ADMIN-2 / CLUBADM-010 : l'admin filtre les judokas et nomme les coachs sur la carte du club sur ${name}`, async (t) => {
    const { page, rpc } = await openApp(t, adminScenario(), "alice@example.com", viewport);
    await page.locator("#accountMenu summary").click();
    await page.getByRole("menuitem", { name: "Gestion des accès" }).click();
    await expect(page.locator("#adminsView")).toBeVisible();
    const cards = page.locator("#usersList .admin-card");
    await expect(cards).toHaveCount(5);
    // ADMIN-3 : une ligne par utilisateur ; le judoka sans club est signalé.
    await expect(cards.filter({ hasText: "Sam Test" }).locator(".admin-user-flag")).toHaveText(
      "Sans club"
    );
    await expect(cards.filter({ hasText: "Léa Test" })).toContainText("Judo Club Nantes");

    // ADMIN-2 : « Sans club » part au serveur et ne garde que les judokas sans club.
    await page.locator("#usersKindFilter").getByRole("radio", { name: "Sans club" }).click();
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText("Sam Test");
    assert.equal(rpc.filter((r) => r.method === "getUsersPage").at(-1).args[0].filter, "noClub");
    await page.screenshot({
      path: `output/playwright/profiles-admin-${name}-01-sans-club.png`,
      fullPage: true,
      animations: "disabled"
    });
    await page.locator("#usersKindFilter").getByRole("radio", { name: "Non réinscrits" }).click();
    await expect(page.locator("#usersList .empty-state")).toHaveText(
      "Tous les judokas sont réinscrits pour la saison en cours."
    );
    // ADMIN-3 : « Coachs » part au serveur.
    await page.locator("#usersKindFilter").getByRole("radio", { name: "Coachs" }).click();
    await expect(cards).toHaveCount(1);
    assert.equal(rpc.filter((r) => r.method === "getUsersPage").at(-1).args[0].filter, "coach");
    await page.locator("#usersKindFilter").getByRole("radio", { name: "Tous" }).click();
    await expect(cards).toHaveCount(5);

    // CLUBADM-008 : l'admin global inscrit le judoka dans un seul club, puis confirme dans l'appli ;
    // une autre structure ne s'ajoute pas ici.
    const row = (fullName) => cards.filter({ hasText: fullName });
    await row("Sam Test").locator(".card-menu summary").click();
    await row("Sam Test").getByRole("menuitem", { name: "Changer de club" }).click();
    const choice = row("Sam Test").locator(".admin-user-club-choice");
    await expect(choice.getByRole("button", { name: "Enregistrer" })).toBeDisabled();
    await expect(choice.getByRole("combobox", { name: "Ajouter un club à Sam Test" })).toHaveCount(
      0
    );
    const clubSelect = choice.getByRole("combobox", { name: "Club" });
    await expect(clubSelect.locator("option")).toHaveText([
      "Aucun club",
      "Judo Club Nantes",
      "Pôle Espoir"
    ]);
    await clubSelect.selectOption({ label: "Judo Club Nantes" });
    await expect(choice).toContainText("Une autre structure s'ajoute par une demande");
    await page.screenshot({
      path: `output/playwright/profiles-admin-${name}-01b-clubs.png`,
      animations: "disabled"
    });
    await choice.getByRole("button", { name: "Enregistrer" }).click();
    await expect(page.locator("#confirmDialog")).toContainText(
      "Inscrire Sam Test à Judo Club Nantes ?"
    );
    await page.screenshot({
      path: `output/playwright/profiles-admin-${name}-01c-confirmer-clubs.png`,
      animations: "disabled"
    });
    await page.locator("#confirmDialogConfirm").click();
    await expect
      .poll(() => rpc.filter((r) => r.method === "setJudokaClubs").map((r) => r.args))
      .toEqual([["j-sam", ["club-nantes"], "club-nantes"]]);

    // CLUBADM-010 : la ligne d'une personne ne gère plus le rôle coach ; tout se fait sur le club.
    await row("Léa Test").locator(".card-menu summary").click();
    await expect(row("Léa Test").getByRole("menuitem", { name: "Nommer coach" })).toHaveCount(0);
    await expect(
      row("Léa Test").getByRole("menuitem", { name: "Retirer le rôle coach" })
    ).toHaveCount(0);
    await row("Léa Test").locator(".card-menu summary").click();
    await expect(row("Tom Test").locator(".card-menu")).toHaveCount(1);

    await page.locator(".admin-sub-tabs").getByRole("button", { name: "Clubs" }).click();
    await expect(page.locator("#coachClubsList")).toHaveCount(0);
    const clubCard = (clubName) =>
      page.locator("#clubsList .admin-card").filter({ hasText: clubName });
    const pole = clubCard("Pôle Espoir");
    const search = pole.getByRole("searchbox", { name: "Nommer coach de Pôle Espoir" });
    await search.fill("te");
    const options = pole.getByRole("option");
    await expect(options).toHaveCount(2);
    await expect(options.first()).toContainText("Léa Test");
    await expect(options.first()).toContainText("Judo Club Nantes · lea@example.com");
    await expect(options.last()).toContainText("Parent · max@example.com");
    assert.deepEqual(rpc.filter((r) => r.method === "getClubCandidates").at(-1).args, [
      "pole-espoir",
      "coach",
      "te"
    ]);
    await page.screenshot({
      path: `output/playwright/profiles-admin-${name}-02-nommer-coach.png`,
      fullPage: true,
      animations: "disabled"
    });
    await options.first().click();
    await expect
      .poll(() => rpc.filter((r) => r.method === "grantCoachRole").map((r) => r.args))
      .toEqual([["j-lea", "pole-espoir"]]);
    await expect(search).toHaveValue("");

    // « × » retire le coach de ce club seulement, après confirmation dans l'appli.
    await clubCard("Judo Club Nantes")
      .getByRole("button", { name: "Retirer Tom Test des coachs de Judo Club Nantes" })
      .click();
    await expect(page.locator("#confirmDialog")).toContainText("Ses autres clubs coachés restent.");
    await page.locator("#confirmDialogConfirm").click();
    await expect
      .poll(() => rpc.filter((r) => r.method === "removeClubCoach").map((r) => r.args))
      .toEqual([["club-nantes", "j-tom"]]);
  });
}

function familyScenario({ childClubId, extraCompetitions = [], linkedExtra = {} }) {
  const parent = person("p-1", "Claire", { profileType: "PARENT", clubId: "" });
  const child = person("j-hugo", "Hugo", { clubId: childClubId, accountEmail: "" });
  const linked = {
    competitionId: "p-hugo",
    clubCompetitionId: "cc-1",
    ownerJudokaId: "j-hugo",
    name: "Coupe d'automne",
    competitionDate: localDate(-1),
    ageCategory: "Minime",
    weightCategory: "",
    level: "Régional",
    result: "",
    coachReview: "",
    ...linkedExtra
  };
  return (request) => {
    if (request.method === "getInitialData") {
      return {
        user: parent,
        isAdmin: false,
        isCoach: false,
        isParent: true,
        competitions: childClubId ? [linked, ...extraCompetitions] : [],
        combatRecords: {},
        clubCompetitions: [],
        clubs: [],
        judokas: [parent, child]
      };
    }
    if (request.method === "getCompetitionDetail") {
      const competition =
        extraCompetitions.find((item) => item.competitionId === request.args[0]) || linked;
      return { competition, combats: [], canEditCompetition: true };
    }
    if (request.method === "finalizeCompetition") {
      linked.result = request.args[1];
      return { success: true, message: "Classement enregistré.", competition: { ...linked } };
    }
    return null;
  };
}

for (const [name, viewport] of VIEWPORTS) {
  test(`FAM-1 : un enfant sans club dit pourquoi il n'a aucune compétition sur ${name}`, async (t) => {
    const { page } = await openApp(
      t,
      familyScenario({ childClubId: "" }),
      "claire@example.com",
      viewport
    );
    await expect(page.locator("#competitionsList .empty-action-body")).toHaveText(
      "Hugo n'est rattaché à aucun club : aucun coach ne peut l'inscrire. Demandez au club de le rattacher."
    );
    await page.screenshot({
      path: `output/playwright/profiles-family-${name}-01-sans-club.png`,
      fullPage: true,
      animations: "disabled"
    });
  });

  test(`PART-1 : une participation à une compétition club ne se supprime pas depuis sa fiche sur ${name}`, async (t) => {
    const { page } = await openApp(
      t,
      familyScenario({ childClubId: CLUB.clubId }),
      "claire@example.com",
      viewport
    );
    await page.getByRole("button", { name: /Coupe d'automne/ }).click();
    await expect(page.locator("#competitionView")).toBeVisible();
    await page.locator("#competitionAdminActions summary").click();
    await expect(page.getByRole("menuitem", { name: "Modifier la compétition" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Supprimer la compétition" })).toHaveCount(0);
    await page.screenshot({
      path: `output/playwright/profiles-family-${name}-02-menu.png`,
      animations: "disabled"
    });
  });
}

for (const [name, viewport] of VIEWPORTS) {
  test(`ACCUEIL-5 : le parent classe la dernière compétition depuis l'accueil sur ${name}`, async (t) => {
    const { page, rpc } = await openApp(
      t,
      familyScenario({ childClubId: CLUB.clubId }),
      "claire@example.com",
      viewport
    );
    const todo = page.locator("#homePendingRanking");
    await expect(todo).toContainText("À faire");
    await expect(todo).toContainText("Quelle place pour Hugo à Coupe d'automne ?");
    await page.screenshot({
      path: `output/playwright/profiles-family-${name}-03-a-faire.png`,
      fullPage: true,
      animations: "disabled"
    });
    await todo.getByRole("button", { name: "3e", exact: true }).click();
    await expect(page.locator("#homeRankingSaved")).toContainText("Classement enregistré : 3e.");
    await expect(todo).toHaveCount(0);
    assert.deepEqual(rpc.find((request) => request.method === "finalizeCompetition").args, [
      "p-hugo",
      "3e"
    ]);
  });
}

// CONV-007 : CONV7_SHOT=before|after préfixe les captures ; les assertions portent sur « after ».
const CONV7_SHOT = process.env.CONV7_SHOT || "after";

for (const [name, viewport] of VIEWPORTS) {
  test(`CONV-007 : un enfant absent n'est plus à classer et une convocation sans date limite attend la réponse sur ${name}`, async (t) => {
    const upcoming = {
      competitionId: "p-hugo-noel",
      clubCompetitionId: "cc-2",
      ownerJudokaId: "j-hugo",
      name: "Tournoi de Noël",
      competitionDate: localDate(10),
      ageCategory: "Minime",
      weightCategory: "",
      level: "Départemental",
      result: "",
      coachReview: "",
      presence: "",
      convocation: { place: "Gymnase du Breil", responseDeadline: "", message: "" }
    };
    const { page } = await openApp(
      t,
      familyScenario({
        childClubId: CLUB.clubId,
        linkedExtra: { presence: "ABSENT" },
        extraCompetitions: [upcoming]
      }),
      "claire@example.com",
      viewport
    );
    await page.waitForTimeout(300);
    if (CONV7_SHOT === "after") {
      await expect(page.locator("#homePendingRanking")).toHaveCount(0);
      const presence = page.locator("#homePendingPresence");
      await expect(presence).toContainText("Confirmez la présence");
      await expect(presence).toContainText("Tournoi de Noël");
      await expect(presence).toContainText("réponse possible jusqu'au jour de la compétition");
      const absentRow = page.locator(".result-row").filter({ hasText: "Coupe d'automne" });
      await expect(absentRow.locator(".row-tag")).toHaveText("Absent");
    }
    await page.screenshot({
      path: `output/playwright/conv007-${CONV7_SHOT}-famille-${name}-01-accueil.png`,
      fullPage: true,
      animations: "disabled"
    });
    await page.locator(".result-row").filter({ hasText: "Coupe d'automne" }).click();
    await page.locator("#competitionView").waitFor({ state: "visible" });
    await page.waitForTimeout(300);
    if (CONV7_SHOT === "after") {
      await expect(page.locator("#competitionRankingStatus")).toHaveText("Absent");
      await expect(page.locator("#competitionRankingSection")).not.toHaveClass(/ranking-pending/);
    }
    await page.screenshot({
      path: `output/playwright/conv007-${CONV7_SHOT}-famille-${name}-02-competition.png`,
      fullPage: true,
      animations: "disabled"
    });
  });
}

// AUDIT-2 : AUDIT2_SHOT=before|after préfixe les captures ; les assertions portent sur « after ».
const AUDIT2_SHOT = process.env.AUDIT2_SHOT || "after";

for (const [name, viewport] of VIEWPORTS) {
  test(`CONV-008 / UIX-028 : la convocation nomme le coach et un bilan vide n'est pas annoncé sur ${name}`, async (t) => {
    const upcoming = {
      competitionId: "p-hugo-noel",
      clubCompetitionId: "cc-2",
      ownerJudokaId: "j-hugo",
      name: "Tournoi de Noël",
      competitionDate: localDate(10),
      ageCategory: "Minime",
      weightCategory: "",
      level: "Départemental",
      result: "",
      coachReview: "",
      presence: "",
      convocation: {
        place: "Gymnase du Breil",
        responseDeadline: localDate(5),
        message: "Judogi blanc et licence.",
        coaches: ["Alex Martin", "Tom Test"]
      }
    };
    const { page } = await openApp(
      t,
      familyScenario({ childClubId: CLUB.clubId, extraCompetitions: [upcoming] }),
      "claire@example.com",
      viewport
    );
    await page.locator("#homePendingPresenceOpen").click();
    await page.locator("#competitionView").waitFor({ state: "visible" });
    await page.waitForTimeout(300);
    if (AUDIT2_SHOT === "after") {
      await expect(page.locator("#competitionConvocationCoaches")).toHaveText(
        "Coachs : Alex Martin, Tom Test"
      );
    }
    await page.screenshot({
      path: `output/playwright/audit2-${AUDIT2_SHOT}-convocation-${name}.png`,
      fullPage: true,
      animations: "disabled"
    });
    // La compétition passée, sans bilan : la famille ne lit pas de section vide.
    await page.goBack();
    await page.locator("#homeView").waitFor({ state: "visible" });
    await page.locator(".result-row").filter({ hasText: "Coupe d'automne" }).click();
    await page.locator("#competitionView").waitFor({ state: "visible" });
    await page.waitForTimeout(300);
    if (AUDIT2_SHOT === "after") {
      await expect(page.locator(".coach-assessment-section")).toHaveCount(0);
    }
    await page.screenshot({
      path: `output/playwright/audit2-${AUDIT2_SHOT}-bilan-${name}.png`,
      fullPage: true,
      animations: "disabled"
    });
  });
}

for (const [name, viewport] of VIEWPORTS) {
  test(`FICHE-8 : la compétition liste les autres compétitions du judoka sur ${name}`, async (t) => {
    const other = (competitionId, label, days, result) => ({
      competitionId,
      ownerJudokaId: "j-hugo",
      name: label,
      competitionDate: localDate(days),
      ageCategory: "Minime",
      weightCategory: "",
      level: "Départemental",
      result,
      coachReview: ""
    });
    const extraCompetitions = [
      other("p-reze", "Tournoi de Rezé", -20, "3e"),
      other("p-noel", "Interclubs de Noël", 6, "")
    ];
    const { page, rpc } = await openApp(
      t,
      familyScenario({ childClubId: CLUB.clubId, extraCompetitions }),
      "claire@example.com",
      viewport
    );
    await page
      .getByRole("button", { name: /Coupe d'automne/ })
      .first()
      .click();
    await expect(page.locator("#competitionView")).toBeVisible();
    const side = page.locator("#competitionSideList");
    if (name === "mobile") {
      await expect(side).toBeHidden();
      return;
    }
    await expect(side).toBeVisible();
    await expect(side.locator(".competition-side-heading")).toHaveText(["À venir", "Passées"]);
    await expect(side.locator(".competition-side-item strong")).toHaveText([
      "Interclubs de Noël",
      "Coupe d'automne",
      "Tournoi de Rezé"
    ]);
    await expect(side.locator("[aria-current='page']")).toContainText("Classement à saisir");
    await page.screenshot({
      path: `output/playwright/competition-side-${name}-01.png`,
      animations: "disabled"
    });
    await side.getByRole("button", { name: /Tournoi de Rezé/ }).click();
    await expect(page.locator("#competitionTitle")).toHaveText("Tournoi de Rezé");
    await expect(side.locator("[aria-current='page']")).toContainText("Tournoi de Rezé");
    assert.equal(rpc.filter((r) => r.method === "getCompetitionDetail").at(-1).args[0], "p-reze");
  });
}

test("FAM-1 : un judoka sans club le lit dans « Mon espace »", async (t) => {
  const judoka = person("j-ines", "Inès", { clubId: "" });
  const { page } = await openApp(
    t,
    (request) =>
      request.method === "getInitialData"
        ? {
            user: judoka,
            isAdmin: false,
            isCoach: false,
            isParent: false,
            competitions: [],
            clubCompetitions: [],
            clubs: [],
            judokas: [judoka]
          }
        : null,
    "inès@example.com",
    { width: 375, height: 812 }
  );
  await expect(page.locator("#competitionsList .empty-action-body")).toHaveText(
    "Vous n'êtes rattaché à aucun club : aucun coach ne peut vous inscrire. Demandez au club de vous rattacher."
  );
  await page.screenshot({
    path: "output/playwright/profiles-judoka-mobile-01-sans-club.png",
    fullPage: true,
    animations: "disabled"
  });
});
