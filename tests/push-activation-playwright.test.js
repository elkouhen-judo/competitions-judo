/* global window */
// NOTIF : activation des notifications de convocation dans l'application (données fictives).
// NOTIF_SHOT=before ne fait que les captures de l'état actuel, sans assertion.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { chromium, expect } = require("@playwright/test");

const root = path.join(__dirname, "..");
const clientHandler = require(path.join(root, "api", "client.js"));
const { renderIndexHtml } = require(path.join(root, "api", "app.js"));

const SHOT = process.env.NOTIF_SHOT || "after";
const ASSERT = SHOT === "after";
const shotsDir = path.join(root, "output", "playwright");
const IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";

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

const parent = {
  judokaId: "P1",
  accountEmail: "parent@example.com",
  firstName: "Claire",
  lastName: "Durand",
  profileType: "PARENT",
  accessRole: "NORMAL"
};
const child = {
  judokaId: "C1",
  accountEmail: "",
  firstName: "Léa",
  lastName: "Durand",
  profileType: "JUDOKA",
  accessRole: "NORMAL",
  ageCategory: "Minime"
};
const competition = {
  competitionId: "COMP1",
  ownerJudokaId: "C1",
  name: "Tournoi de Nantes",
  competitionDate: localDate(14),
  ageCategory: "Minime",
  weightCategory: "",
  level: "Départemental",
  clubCompetitionId: "CC1",
  presence: "",
  convocation: {
    place: "Gymnase du Breil, Nantes",
    message: "Judogi blanc et licence.",
    responseDeadline: localDate(10)
  }
};

async function startServer({ vapidPublicKey = "BPUBLICKEY_TEST", initialDataDelayMs = 0 } = {}) {
  const rpc = [];
  const server = http.createServer(async (req, res) => {
    const pathname = req.url.split("?")[0];
    if (pathname === "/api/client") {
      const response = await callHandler(clientHandler, req);
      res.writeHead(response.statusCode, response.headers);
      res.end(response.body);
      return;
    }
    if (pathname === "/api/styles") {
      res.writeHead(200, { "content-type": "text/css; charset=utf-8" });
      res.end(fs.readFileSync(path.join(root, "assets", "app.css"), "utf8"));
      return;
    }
    if (req.url === "/api/rpc") {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", async () => {
        const request = JSON.parse(body || "{}");
        rpc.push(request);
        if (request.method === "getInitialData" && initialDataDelayMs) {
          await new Promise((resolve) => setTimeout(resolve, initialDataDelayMs));
        }
        let result = { success: true };
        if (request.method === "getInitialData") {
          result = {
            user: parent,
            isAdmin: false,
            isCoach: false,
            isParent: true,
            competitions: [competition],
            combatRecords: {},
            clubCompetitions: [],
            judokas: [parent, child]
          };
        } else if (request.method === "getCompetitionDetail") {
          result = { competition, combats: [], canEditCompetition: true };
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ result }));
      });
      return;
    }
    if (pathname === "/") {
      const runtime = `window.KIROKU_RUNTIME_CONFIG={runtime:"vercel",appUrl:"http://127.0.0.1:${server.address().port}",supabaseUrl:"http://supabase.test",supabaseAnonKey:"anon-key",vapidPublicKey:${JSON.stringify(vapidPublicKey)}};`;
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(renderIndexHtml().replace("</head>", `<script>${runtime}</script></head>`));
      return;
    }
    res.writeHead(404);
    res.end("Not found");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, rpc, url: `http://127.0.0.1:${server.address().port}` };
}

// Simule Notification, PushManager et l'enregistrement du service worker (aucun vrai push).
function installPushFakes({
  permission = "default",
  subscribed = false,
  withPushManager = true
} = {}) {
  const fake = { requestPermissionCalls: 0, subscribeCalls: 0, unsubscribeCalls: 0, permission };
  window.__pushFake = fake;
  let subscription = null;
  const makeSubscription = () => ({
    endpoint: "https://push.example/device-1",
    toJSON: () => ({
      endpoint: "https://push.example/device-1",
      keys: { p256dh: "P256", auth: "AUTH" }
    }),
    unsubscribe: async () => {
      fake.unsubscribeCalls += 1;
      subscription = null;
      return true;
    }
  });
  if (subscribed) subscription = makeSubscription();
  window.Notification = {
    get permission() {
      return fake.permission;
    },
    requestPermission: async () => {
      fake.requestPermissionCalls += 1;
      fake.permission = "granted";
      return "granted";
    }
  };
  if (withPushManager) {
    window.PushManager = function PushManager() {};
  } else {
    delete window.PushManager;
  }
  const registration = {
    pushManager: {
      getSubscription: async () => subscription,
      subscribe: async () => {
        fake.subscribeCalls += 1;
        subscription = makeSubscription();
        return subscription;
      }
    }
  };
  Object.defineProperty(navigator.serviceWorker, "ready", { value: Promise.resolve(registration) });
}

async function openApp(
  browser,
  { viewport = { width: 375, height: 812 }, userAgent, fakes = {}, hash = "" } = {}
) {
  const { server, rpc, url } = await startServer(fakes.server);
  const context = await browser.newContext({ viewport, ...(userAgent ? { userAgent } : {}) });
  await context.addInitScript(
    (session) => localStorage.setItem("kiroku_supabase_session", JSON.stringify(session)),
    {
      access_token: tokenFor(parent.accountEmail),
      refresh_token: "",
      expires_at: Math.floor(Date.now() / 1000) + 3600
    }
  );
  await context.addInitScript(installPushFakes, fakes.browser || {});
  const page = await context.newPage();
  await page.goto(`${url}/${hash}`, { waitUntil: "commit" });
  return { page, rpc, close: () => new Promise((resolve) => server.close(resolve)) };
}

const methods = (rpc) => rpc.map((request) => request.method);

test("NOTIF : captures du menu du compte et du bloc Convocation (375 px et desktop)", async () => {
  fs.mkdirSync(shotsDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [label, viewport] of [
      ["375", { width: 375, height: 812 }],
      ["desktop", { width: 1280, height: 900 }]
    ]) {
      const { page, close } = await openApp(browser, { viewport });
      try {
        await page.locator("#homeView").waitFor({ state: "visible" });
        await page.locator("#userInfo").click();
        await page.locator("#accountMenu .page-menu-list").waitFor({ state: "visible" });
        await page.screenshot({
          path: path.join(shotsDir, `notifications-${SHOT}-menu-${label}.png`)
        });
      } finally {
        await page.context().close();
        await close();
      }
      const detail = await openApp(browser, { viewport, hash: "#/competition?competition=COMP1" });
      try {
        await detail.page.locator("#competitionConvocation").waitFor({ state: "visible" });
        await detail.page.locator("#competitionConvocation").scrollIntoViewIfNeeded();
        await detail.page.screenshot({
          path: path.join(shotsDir, `notifications-${SHOT}-convocation-${label}.png`)
        });
      } finally {
        await detail.page.context().close();
        await detail.close();
      }
    }
  } finally {
    await browser.close();
  }
});

test(
  "NOTIF : activer les notifications demande l'autorisation au toucher, puis abonne l'appareil",
  { skip: !ASSERT },
  async () => {
    const browser = await chromium.launch({ headless: true });
    const { page, rpc, close } = await openApp(browser);
    try {
      await page.locator("#homeView").waitFor({ state: "visible" });
      assert.equal(await page.evaluate(() => window.__pushFake.requestPermissionCalls), 0);
      await page.locator("#userInfo").click();
      await expect(page.locator("#pushToggleButton")).toHaveText("Activer les notifications");
      await page.locator("#pushToggleButton").click();
      await expect.poll(() => methods(rpc).includes("subscribePush")).toBe(true);
      assert.equal(await page.evaluate(() => window.__pushFake.requestPermissionCalls), 1);
      const request = rpc.find((item) => item.method === "subscribePush");
      assert.deepEqual(request.args, [
        { endpoint: "https://push.example/device-1", keys: { p256dh: "P256", auth: "AUTH" } }
      ]);
      await page.locator("#userInfo").click();
      await expect(page.locator("#pushToggleButton")).toHaveText("Désactiver les notifications");
    } finally {
      await browser.close();
      await close();
    }
  }
);

test(
  "NOTIF : sur iPhone sans installation, le bouton explique l'ajout à l'écran d'accueil",
  { skip: !ASSERT },
  async () => {
    const browser = await chromium.launch({ headless: true });
    const { page, rpc, close } = await openApp(browser, {
      userAgent: IPHONE_UA,
      fakes: { browser: { withPushManager: false } }
    });
    try {
      await page.locator("#homeView").waitFor({ state: "visible" });
      await page.locator("#userInfo").click();
      await page.locator("#pushToggleButton").click();
      await expect(page.locator("#confirmDialogMessage")).toContainText(
        "ajoutez d'abord Ayumi à l'écran d'accueil"
      );
      if (SHOT === "after") {
        await page.screenshot({
          path: path.join(shotsDir, "notifications-after-iphone-guide-375.png")
        });
      }
      assert.equal(await page.evaluate(() => window.__pushFake.requestPermissionCalls), 0);
      assert.equal(methods(rpc).includes("subscribePush"), false);
    } finally {
      await browser.close();
      await close();
    }
  }
);

test("NOTIF : se déconnecter désabonne l'appareil", { skip: !ASSERT }, async () => {
  const browser = await chromium.launch({ headless: true });
  const { page, rpc, close } = await openApp(browser, {
    fakes: { browser: { permission: "granted", subscribed: true } }
  });
  try {
    await page.locator("#homeView").waitFor({ state: "visible" });
    await page.locator("#userInfo").click();
    await expect(page.locator("#pushToggleButton")).toHaveText("Désactiver les notifications");
    await page.locator("#logoutButton").click();
    await expect.poll(() => methods(rpc).includes("unsubscribePush")).toBe(true);
    const request = rpc.find((item) => item.method === "unsubscribePush");
    assert.deepEqual(request.args, [{ endpoint: "https://push.example/device-1" }]);
    await expect.poll(() => page.evaluate(() => window.__pushFake.unsubscribeCalls)).toBe(1);
  } finally {
    await browser.close();
    await close();
  }
});

test(
  "NOTIF : au rechargement, le lien d'une notification l'emporte sur la navigation mémorisée",
  { skip: !ASSERT },
  async () => {
    const browser = await chromium.launch({ headless: true });
    const { page, close } = await openApp(browser);
    try {
      await page.locator("#homeView").waitFor({ state: "visible" });
      // L'onglet garde l'accueil en mémoire ; la fenêtre est rechargée sur le lien de la notification.
      await page.evaluate(() =>
        window.history.replaceState(null, "", "/#/competition?competition=COMP1")
      );
      await page.reload();
      await page.locator("#competitionView").waitFor({ state: "visible" });
      await expect(page.locator("#competitionConvocation")).toBeVisible();
    } finally {
      await browser.close();
      await close();
    }
  }
);

test(
  "NOTIF : une notification touchée pendant le chargement ouvre la compétition une fois le compte chargé",
  { skip: !ASSERT },
  async () => {
    const browser = await chromium.launch({ headless: true });
    const { page, close } = await openApp(browser, {
      fakes: { server: { initialDataDelayMs: 1500 } }
    });
    try {
      await page.waitForFunction(() => typeof window.KirokuPush === "object");
      await page.evaluate(() =>
        navigator.serviceWorker.dispatchEvent(
          new MessageEvent("message", {
            data: { type: "ayumi-open-url", url: "/#/competition?competition=COMP1" }
          })
        )
      );
      await page.locator("#competitionView").waitFor({ state: "visible" });
      await expect(page.locator("#competitionConvocation")).toBeVisible();
    } finally {
      await browser.close();
      await close();
    }
  }
);

test(
  "NOTIF-001 : une autorisation accordée hors d'Ayumi abonne l'appareil au retour, et le menu propose de désactiver",
  { skip: !ASSERT },
  async () => {
    const browser = await chromium.launch({ headless: true });
    const { page, rpc, close } = await openApp(browser);
    try {
      await page.locator("#homeView").waitFor({ state: "visible" });
      await page.locator("#userInfo").click();
      await expect(page.locator("#pushToggleButton")).toHaveText("Activer les notifications");
      await page.locator("#userInfo").click();
      // L'utilisateur autorise les notifications dans les réglages du téléphone, puis revient.
      await page.evaluate(() => {
        window.__pushFake.permission = "granted";
        window.document.dispatchEvent(new window.Event("visibilitychange"));
      });
      await expect.poll(() => methods(rpc).includes("subscribePush")).toBe(true);
      assert.equal(await page.evaluate(() => window.__pushFake.requestPermissionCalls), 0);
      await page.locator("#userInfo").click();
      await expect(page.locator("#pushToggleButton")).toHaveText("Désactiver les notifications");
    } finally {
      await browser.close();
      await close();
    }
  }
);

test(
  "NOTIF-001 : après « Désactiver les notifications », le retour au premier plan ne réabonne pas l'appareil",
  { skip: !ASSERT },
  async () => {
    const browser = await chromium.launch({ headless: true });
    const { page, rpc, close } = await openApp(browser, {
      fakes: { browser: { permission: "granted", subscribed: true } }
    });
    try {
      await page.locator("#homeView").waitFor({ state: "visible" });
      await page.locator("#userInfo").click();
      await page.locator("#pushToggleButton").click();
      await expect.poll(() => page.evaluate(() => window.__pushFake.unsubscribeCalls)).toBe(1);
      const subscribesBefore = rpc.filter((item) => item.method === "subscribePush").length;
      await page.evaluate(() =>
        window.document.dispatchEvent(new window.Event("visibilitychange"))
      );
      await page.waitForTimeout(500);
      assert.equal(rpc.filter((item) => item.method === "subscribePush").length, subscribesBefore);
      assert.equal(await page.evaluate(() => window.__pushFake.subscribeCalls), 0);
      await page.locator("#userInfo").click();
      await expect(page.locator("#pushToggleButton")).toHaveText("Activer les notifications");
    } finally {
      await browser.close();
      await close();
    }
  }
);

test(
  "NOTIF : un appareil déjà abonné est rattaché au compte connecté, sans redemander l'autorisation",
  { skip: !ASSERT },
  async () => {
    const browser = await chromium.launch({ headless: true });
    const { page, rpc, close } = await openApp(browser, {
      fakes: { browser: { permission: "granted", subscribed: true } }
    });
    try {
      await page.locator("#homeView").waitFor({ state: "visible" });
      await expect.poll(() => methods(rpc).includes("subscribePush")).toBe(true);
      const request = rpc.find((item) => item.method === "subscribePush");
      assert.deepEqual(request.args, [
        { endpoint: "https://push.example/device-1", keys: { p256dh: "P256", auth: "AUTH" } }
      ]);
      assert.equal(await page.evaluate(() => window.__pushFake.requestPermissionCalls), 0);
      assert.equal(await page.evaluate(() => window.__pushFake.subscribeCalls), 0);
    } finally {
      await browser.close();
      await close();
    }
  }
);

test(
  "NOTIF : se déconnecter avec une session expirée termine la déconnexion et désabonne l'appareil",
  { skip: !ASSERT },
  async () => {
    const browser = await chromium.launch({ headless: true });
    const { page, close } = await openApp(browser, {
      fakes: { browser: { permission: "granted", subscribed: true } }
    });
    try {
      await page.locator("#homeView").waitFor({ state: "visible" });
      // La session ne peut plus être rafraîchie : les appels serveur n'aboutissent plus.
      await page.evaluate(() => {
        const session = JSON.parse(window.localStorage.getItem("kiroku_supabase_session"));
        window.localStorage.setItem(
          "kiroku_supabase_session",
          JSON.stringify({ ...session, refresh_token: "", expires_at: 1 })
        );
      });
      await page.locator("#userInfo").click();
      await page.locator("#logoutButton").click();
      await expect(page.getByText("Vous êtes déconnecté.")).toBeVisible({ timeout: 8000 });
      assert.equal(await page.evaluate(() => window.__pushFake.unsubscribeCalls), 1);
    } finally {
      await browser.close();
      await close();
    }
  }
);

test("NOTIF : sans clé publique, aucune entrée Notifications", { skip: !ASSERT }, async () => {
  const browser = await chromium.launch({ headless: true });
  const { page, close } = await openApp(browser, { fakes: { server: { vapidPublicKey: "" } } });
  try {
    await page.locator("#homeView").waitFor({ state: "visible" });
    await page.locator("#userInfo").click();
    await page.locator("#logoutButton").waitFor({ state: "visible" });
    await expect(page.locator("#pushToggleButton")).toHaveCount(0);
  } finally {
    await browser.close();
    await close();
  }
});

test(
  "NOTIF : le bloc Convocation propose d'être prévenu tant que l'appareil n'est pas abonné",
  { skip: !ASSERT },
  async () => {
    const browser = await chromium.launch({ headless: true });
    const { page, close } = await openApp(browser, { hash: "#/competition?competition=COMP1" });
    try {
      await page.locator("#competitionConvocation").waitFor({ state: "visible" });
      await expect(page.locator("#competitionPushHint")).toHaveText(
        "Être prévenu des prochaines convocations"
      );
    } finally {
      await browser.close();
      await close();
    }
  }
);

test(
  "NOTIF : ouvrir une notification affiche la compétition, même avec des données en cache",
  { skip: !ASSERT },
  async () => {
    const browser = await chromium.launch({ headless: true });
    const { page, close } = await openApp(browser);
    try {
      await page.locator("#homeView").waitFor({ state: "visible" });
      // Application fermée : le service worker ouvre une fenêtre sur le lien (clients.openWindow).
      // Le cache local de l'accueil s'affiche d'abord ; le lien doit quand même l'emporter.
      const opened = await page.context().newPage();
      await opened.goto(
        page.url().replace(/#.*$/, "").replace(/\/$/, "") + "/#/competition?competition=COMP1"
      );
      await opened.locator("#competitionView").waitFor({ state: "visible" });
      await expect(opened.locator("#competitionConvocation")).toBeVisible();

      // Application déjà ouverte : le service worker poste l'adresse à la fenêtre.
      await page.evaluate(() =>
        navigator.serviceWorker.dispatchEvent(
          new MessageEvent("message", {
            data: { type: "ayumi-open-url", url: "/#/competition?competition=COMP1" }
          })
        )
      );
      await page.locator("#competitionView").waitFor({ state: "visible" });
    } finally {
      await browser.close();
      await close();
    }
  }
);
