/* global window */
// PWA-1 : page publique « À propos d'Ayumi » (sens du nom, intérêt et installation de l'application).
const http = require("node:http");
const path = require("node:path");
const fs = require("node:fs");
const test = require("node:test");
const assert = require("node:assert/strict");
const { chromium, expect } = require("@playwright/test");

const root = path.join(__dirname, "..");
const IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

async function startServer() {
  const { renderAboutHtml } = require(path.join(root, "api", "_about.js"));
  const server = http.createServer((req, res) => {
    const pathname = req.url.split("?")[0];
    if (pathname === "/api/styles") {
      res.writeHead(200, { "content-type": "text/css; charset=utf-8" });
      res.end(fs.readFileSync(path.join(root, "assets", "app.css"), "utf8"));
      return;
    }
    if (pathname === "/a-propos") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(renderAboutHtml());
      return;
    }
    res.writeHead(404);
    res.end("Not found");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, url: `http://127.0.0.1:${server.address().port}/a-propos` };
}

async function openAbout(
  browser,
  { userAgent, standalone = false, viewport = { width: 375, height: 812 } } = {}
) {
  const { server, url } = await startServer();
  const context = await browser.newContext({ viewport, ...(userAgent ? { userAgent } : {}) });
  if (standalone) {
    await context.addInitScript(() => {
      const original = window.matchMedia.bind(window);
      window.matchMedia = (query) =>
        query === "(display-mode: standalone)" ? { matches: true, media: query } : original(query);
    });
  }
  const page = await context.newPage();
  await page.goto(url);
  return { page, close: () => new Promise((resolve) => server.close(resolve)) };
}

async function sectionOrder(page) {
  return page.evaluate(() => {
    const ios = window.document.getElementById("aboutIosSteps");
    const android = window.document.getElementById("aboutAndroidSteps");
    return ios.compareDocumentPosition(android) & 4 ? "ios-first" : "android-first";
  });
}

test("PWA-1 : sans proposition du navigateur, aucun bouton d'installation et les deux procédures", async () => {
  const browser = await chromium.launch({ headless: true });
  let close = async () => {};
  try {
    const opened = await openAbout(browser, { viewport: { width: 1280, height: 900 } });
    close = opened.close;
    const page = opened.page;
    await expect(page.locator("#aboutInstallButton")).toBeHidden();
    await expect(page.locator("#aboutIosSteps")).toBeVisible();
    await expect(page.locator("#aboutAndroidSteps")).toBeVisible();
    await expect(page.locator("#aboutInstalled")).toBeHidden();
    assert.equal(await sectionOrder(page), "ios-first");
  } finally {
    await browser.close();
    await close();
  }
});

test("PWA-1 : sur Android, le bouton Installer Ayumi ouvre la fenêtre d'installation du navigateur", async () => {
  const browser = await chromium.launch({ headless: true });
  let close = async () => {};
  try {
    const opened = await openAbout(browser, { userAgent: ANDROID_UA });
    close = opened.close;
    const page = opened.page;
    assert.equal(await sectionOrder(page), "android-first");
    await page.evaluate(() => {
      window.__promptCalls = 0;
      const event = new window.Event("beforeinstallprompt", { cancelable: true });
      event.prompt = async () => {
        window.__promptCalls += 1;
      };
      event.userChoice = Promise.resolve({ outcome: "accepted" });
      window.dispatchEvent(event);
    });
    await expect(page.locator("#aboutInstallButton")).toBeVisible();
    await page.locator("#aboutInstallButton").click();
    await expect.poll(() => page.evaluate(() => window.__promptCalls)).toBe(1);
  } finally {
    await browser.close();
    await close();
  }
});

test("PWA-1 : sur iPhone, la procédure iPhone passe en premier", async () => {
  const browser = await chromium.launch({ headless: true });
  let close = async () => {};
  try {
    const opened = await openAbout(browser, { userAgent: IPHONE_UA });
    close = opened.close;
    const page = opened.page;
    assert.equal(await sectionOrder(page), "ios-first");
    await expect(page.locator("#aboutInstallButton")).toBeHidden();
  } finally {
    await browser.close();
    await close();
  }
});

test("PWA-1 : Ayumi déjà installée, la page le dit au lieu des procédures", async () => {
  const browser = await chromium.launch({ headless: true });
  let close = async () => {};
  try {
    const opened = await openAbout(browser, { userAgent: ANDROID_UA, standalone: true });
    close = opened.close;
    const page = opened.page;
    await expect(page.locator("#aboutInstalled")).toHaveText(
      "Ayumi est déjà installée sur ce téléphone."
    );
    await expect(page.locator("#aboutIosSteps")).toBeHidden();
    await expect(page.locator("#aboutAndroidSteps")).toBeHidden();
  } finally {
    await browser.close();
    await close();
  }
});
