// PWA-1 : page publique « À propos d'Ayumi » : sens du nom, intérêt et installation de l'application.
function renderAboutHtml() {
  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#f3f5fa">
  <title>À propos d'Ayumi</title>
  <link rel="stylesheet" href="/api/styles">
  <link rel="manifest" href="/manifest.webmanifest">
  <link rel="icon" href="/favicon.ico" sizes="any">
  <link rel="apple-touch-icon" href="/assets/icons/apple-touch-icon.png">
  <style>
    body { background: var(--bg); color: var(--text); }
    .about { max-width: 760px; margin: 0 auto; padding: var(--space-6) var(--space-4) var(--space-10); line-height: 1.6; }
    .about h1 { font-size: var(--font-size-2xl); margin: var(--space-2) 0 var(--space-1); }
    .about h2 { font-size: var(--font-size-lg); margin: var(--space-6) 0 var(--space-2); }
    .about p, .about li { margin: var(--space-1) 0; }
    .about ul, .about ol { padding-left: var(--space-5); }
    .about ul { list-style: disc; }
    .about ol { list-style: decimal; }
    .about a { color: var(--primary); text-decoration: underline; }
    .about .about-name { font-size: var(--font-size-xl); font-weight: var(--font-weight-bold); }
    .about .about-card { margin-top: var(--space-4); padding: var(--space-4); border-radius: var(--radius-card); background: var(--panel); }
    .about .about-card h2 { margin-top: 0; }
    .about .about-meta { color: var(--muted); font-size: var(--font-size-sm); }
    .about .about-install { margin-top: var(--space-4); min-height: var(--control-height); width: 100%; }
    .about-steps { display: flex; flex-direction: column; }
    .about [hidden] { display: none; }
  </style>
</head>
<body>
  <main class="about">
    <a href="/">← Retour à Ayumi</a>
    <h1>À propos d'Ayumi</h1>

    <p class="about-name">Ayumi — 歩み</p>
    <p>« Ayumi » signifie en japonais « la marche, le cheminement » : la progression pas à pas. C'est celle de votre enfant, compétition après compétition.</p>

    <h2>Pourquoi installer Ayumi sur votre téléphone ?</h2>
    <ul>
      <li>Être prévenu dès que le coach convoque votre enfant.</li>
      <li>Ouvrir Ayumi en un geste, en plein écran, depuis l'écran d'accueil.</li>
      <li>Confirmer la présence en quelques secondes.</li>
    </ul>
    <button id="aboutInstallButton" type="button" class="about-install" hidden>Installer Ayumi</button>

    <p id="aboutInstalled" class="about-card" hidden>Ayumi est déjà installée sur ce téléphone.</p>

    <div id="aboutSteps" class="about-steps">
      <section id="aboutIosSteps" class="about-card">
        <h2>Sur iPhone (Safari)</h2>
        <ol>
          <li>Touchez le bouton Partager (le carré avec une flèche vers le haut).</li>
          <li>Touchez « Sur l'écran d'accueil », puis « Ajouter ».</li>
          <li>Ouvrez Ayumi depuis son icône, puis touchez « Notifications : activer » dans le menu du compte.</li>
        </ol>
        <p class="about-meta">iOS 16.4 au minimum. Dans Safari, sans l'icône, l'iPhone ne permet pas les notifications.</p>
      </section>
      <section id="aboutAndroidSteps" class="about-card">
        <h2>Sur Android (Chrome)</h2>
        <ol>
          <li>Touchez le menu ⋮, puis « Installer l'application » (ou « Ajouter à l'écran d'accueil »).</li>
          <li>Ouvrez Ayumi, puis touchez « Notifications : activer » dans le menu du compte.</li>
        </ol>
      </section>
    </div>
  </main>
  <script>
    (function () {
      var installed = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
      if (installed) {
        document.getElementById("aboutInstalled").hidden = false;
        document.getElementById("aboutSteps").hidden = true;
        return;
      }
      if (/Android/i.test(navigator.userAgent)) {
        var steps = document.getElementById("aboutSteps");
        steps.insertBefore(document.getElementById("aboutAndroidSteps"), steps.firstChild);
      }
      var deferred = null;
      var button = document.getElementById("aboutInstallButton");
      window.addEventListener("beforeinstallprompt", function (event) {
        event.preventDefault();
        deferred = event;
        button.hidden = false;
      });
      button.addEventListener("click", function () {
        if (!deferred) return;
        var prompt = deferred;
        deferred = null;
        button.hidden = true;
        prompt.prompt();
      });
    })();
  </script>
</body>
</html>`;
}

module.exports = function handler(_req, res) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
  res.status(200).send(renderAboutHtml());
};

module.exports.renderAboutHtml = renderAboutHtml;
