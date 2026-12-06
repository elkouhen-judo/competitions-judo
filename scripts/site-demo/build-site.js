// Site « Ayumi en images » : assemble output/site/index.html à partir du modèle de page,
// des textes des parcours (site-journeys.json) et des captures de output/site/shots.
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..", "..");
const SITE = path.join(ROOT, "output", "site");

function buildSite() {
  const journeys = JSON.parse(fs.readFileSync(path.join(__dirname, "site-journeys.json"), "utf8"));
  const shots = new Set(
    fs
      .readdirSync(path.join(SITE, "shots"))
      .filter((file) => file.endsWith(".png") && !file.startsWith("_"))
  );
  const used = journeys.flatMap((journey) => journey.steps.map((step) => step.file));
  const missing = used.filter((file) => !shots.has(file));
  if (missing.length) throw new Error(`Captures manquantes : ${missing.join(", ")}`);
  const unused = [...shots].filter((file) => !used.includes(file));
  const template = fs.readFileSync(path.join(__dirname, "index.template.html"), "utf8");
  const data = JSON.stringify(journeys).replace(/</g, "\\u003c");
  fs.writeFileSync(path.join(SITE, "index.html"), template.replace("__JOURNEYS__", data));
  fs.writeFileSync(path.join(SITE, ".nojekyll"), "");
  return { steps: used.length, unused };
}

module.exports = { buildSite };

if (require.main === module) {
  const { steps, unused } = buildSite();
  console.log(
    `output/site/index.html : ${steps} écrans.${unused.length ? ` Captures non utilisées : ${unused.join(", ")}` : ""}`
  );
}
