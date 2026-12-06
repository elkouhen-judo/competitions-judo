// Site « Ayumi en images » : sert l'application comme Vercel (api/*.js + réécritures), en local.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..", "..");
const REWRITES = {
  "/service-worker.js": "service-worker",
  "/manifest.webmanifest": "manifest",
  "/mcp": "mcp",
  "/mcp/authorize": "mcp-oauth",
  "/mcp/register": "mcp-oauth",
  "/mcp/token": "mcp-oauth",
  "/.well-known/oauth-authorization-server": "mcp-oauth",
  "/.well-known/oauth-protected-resource": "mcp-oauth",
  "/confidentialite": "privacy",
  "/rgpd": "privacy"
};
const TYPES = {
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".svg": "image/svg+xml",
  ".css": "text/css"
};

function adapt(res) {
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    if (!res.getHeader("content-type"))
      res.setHeader("content-type", "application/json; charset=utf-8");
    res.end(JSON.stringify(body));
  };
  res.send = (body) =>
    res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
  res.redirect = (code, url) => {
    res.statusCode = code;
    res.setHeader("location", url);
    res.end();
  };
  return res;
}

function handlerFor(route) {
  if (REWRITES[route]) return REWRITES[route];
  const api = /^\/api\/([a-z-]+)$/.exec(route);
  if (api && fs.existsSync(path.join(ROOT, "api", `${api[1]}.js`))) return api[1];
  return "app";
}

function startServer(port = 0) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    req.query = Object.fromEntries(url.searchParams);
    const staticFile = path.join(ROOT, url.pathname);
    if (
      url.pathname.startsWith("/assets/") &&
      staticFile.startsWith(ROOT) &&
      fs.existsSync(staticFile) &&
      fs.statSync(staticFile).isFile()
    ) {
      res.setHeader("content-type", TYPES[path.extname(staticFile)] || "application/octet-stream");
      res.end(fs.readFileSync(staticFile));
      return;
    }
    try {
      await require(path.join(ROOT, "api", `${handlerFor(url.pathname)}.js`))(req, adapt(res));
    } catch (error) {
      res.statusCode = 500;
      res.end(String(error && error.stack));
    }
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}

module.exports = { startServer };
