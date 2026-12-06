// Site « Ayumi en images » : les parcours joués dans l'application, une capture par étape.
// Chaque parcours repart du jeu de données fictif (seed.js) remis à neuf.
/* global window -- code exécuté dans le navigateur */

const { DOMAIN, addDays } = require("./seed");

const today = () => new Date().toISOString().slice(0, 10);

const personNames = [
  "Marc",
  "Durand",
  "Léa",
  "Moreau",
  "Sophie",
  "Bernard",
  "Hugo",
  "Nina",
  "Tom",
  "Lefèvre",
  "Inès",
  "Garcia",
  "Yanis",
  "Robert",
  "Chloé",
  "Simon",
  "Noah",
  "Michel",
  "Jade",
  "Laurent",
  "Lucas",
  "David",
  "Emma",
  "Bertrand",
  "Adam",
  "Morel",
  "Théo",
  "Enzo",
  "Louis",
  "Sacha",
  "Nathan",
  "Maël",
  "Rose",
  "Alice",
  "Lina",
  "Manon",
  "Martin",
  "Petit",
  "Roux",
  "Fournier",
  "Girard",
  "Lambert",
  "Bonnet",
  "Mercier",
  "Faure",
  "Blanc",
  "Garnier",
  "Chevalier",
  "Camille",
  "Dupont",
  "Jules",
  "Perrin",
  "Lea"
];

async function openApp(page, appUrl) {
  await page.goto(appUrl);
  await page.locator("#homeView").waitFor();
  await page.waitForTimeout(600);
}

const radio = (page, scope, name) => page.locator(scope).getByRole("radio", { name, exact: true });

async function dismissToasts(page, { keepErrors = false } = {}) {
  const close = page.locator(keepErrors ? ".toast:not(.toast-error) button" : ".toast button");
  for (let index = (await close.count()) - 1; index >= 0; index -= 1) {
    await close
      .nth(index)
      .click()
      .catch(() => {});
  }
  await page.waitForTimeout(400);
}

async function centerOn(page, locator) {
  await locator.first().evaluate((element) => element.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(250);
}

// Place l'élément en haut de l'écran, sous l'en-tête.
async function topOn(page, locator, offset = 96) {
  await locator
    .first()
    .evaluate(
      (element, gap) =>
        window.scrollTo(0, element.getBoundingClientRect().top + window.scrollY - gap),
      offset
    );
  await page.waitForTimeout(250);
}

async function openCompetition(page, name) {
  await page.locator("#homeView").getByText(name, { exact: true }).first().click();
  await page.locator("#competitionView").waitFor();
  await page.waitForTimeout(400);
}

const combats = {
  id: "combats",
  email: `lea@${DOMAIN}`,
  async play({ page, shot, appUrl }) {
    await openApp(page, appUrl);
    await shot("combat-01-accueil");
    await openCompetition(page, "Coupe de Loire-Atlantique");
    await shot("combat-02-competition-vide");
    await page.getByRole("button", { name: "Ajouter un combat" }).first().click();
    await page.locator("#combatFormView").waitFor();
    await shot("combat-03-saisie-rapide-vide");
    await page
      .locator("#combat_etape_toggle")
      .click()
      .catch(() => {});
    await shot("combat-04-choix-du-tour");
    await radio(page, "#combat_etape", "Poule").click();
    await radio(page, "#combat_resultat", "Victoire").click();
    await page
      .locator("#combatDecisionToggle")
      .click()
      .catch(() => {});
    await radio(page, "#combat_type_victoire", "Ippon").click();
    await shot("combat-05-saisie-rapide-remplie");
    await page.locator("#saveCombatButton").click();
    await page.locator("#competitionView").waitFor();
    await shot("combat-06-combat-enregistre");

    // Deuxième combat : le score point par point, puis l'issue proposée.
    await page.getByRole("button", { name: "Ajouter un combat" }).first().click();
    await page.locator("#combatFormView").waitFor();
    await page.locator("#combat_adversaire").fill("Camille Dupont");
    await page
      .locator("#combat_etape_toggle")
      .click()
      .catch(() => {});
    await radio(page, "#combat_etape", "1/8").click();
    await page.getByRole("button", { name: "Ajouter un Waza-ari au judoka" }).click();
    await page.getByRole("button", { name: "Ajouter un Yuko à l'adversaire" }).click();
    await page.getByRole("button", { name: "Ajouter un Shido à l'adversaire" }).click();
    await page.getByRole("button", { name: "Ajouter un Yuko au judoka" }).click();
    await centerOn(page, page.getByRole("status", { name: "Waza-ari au judoka" }));
    await shot("combat-07-score-pendant-le-combat");
    await centerOn(page, page.locator("#combat_outcome_proposal"));
    await shot("combat-08-issue-proposee");
    await page.locator("#combat_outcome_proposal").click();
    await page.locator("#combatScoreToPrecise").click();
    const selects = page.locator("#combatFormView select.combat-technique-select");
    await selects.first().waitFor();
    const techniques = ["T:Ko-uchi-gari", "T:De-ashi-barai", "T:Seoi-nage"];
    const count = await selects.count();
    for (let index = 0; index < count; index += 1) {
      await selects
        .nth(index)
        .selectOption(techniques[index % techniques.length])
        .catch(() => {});
    }
    await centerOn(page, selects.first());
    await shot("combat-09-deroule-et-techniques");
    await page.locator("#saveCombatButton").click();
    await page.locator("#competitionView").waitFor();

    // Troisième combat : une défaite en quart de finale.
    await page.getByRole("button", { name: "Ajouter un combat" }).first().click();
    await page.locator("#combatFormView").waitFor();
    await page.locator("#combat_adversaire").fill("Rose Mercier");
    await page
      .locator("#combat_etape_toggle")
      .click()
      .catch(() => {});
    await radio(page, "#combat_etape", "Quart de finale").click();
    await page.getByRole("button", { name: "Ajouter un Ippon à l'adversaire" }).click();
    await page.getByRole("button", { name: "Ajouter un Shido au judoka" }).click();
    await page.locator("#saveCombatButton").click();
    await page.locator("#competitionView").waitFor();
    await dismissToasts(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot("combat-10-competition-trois-combats");
    await centerOn(page, page.locator("#competitionView .combat-card").nth(1));
    await shot("combat-11-cartes-des-combats");
  }
};

async function tab(page, name) {
  await page.getByRole("button", { name, exact: true }).first().click();
  await page.waitForTimeout(700);
  await page.evaluate(() => window.scrollTo(0, 0));
}

async function openClubCompetition(page, name) {
  await tab(page, "Compétitions");
  await page
    .locator("#clubCompetitionsList .competition-open-button")
    .filter({ hasText: name })
    .first()
    .click();
  await page.locator("#clubCompetitionDetailView").waitFor();
  await page.waitForTimeout(600);
}

const judoka = {
  id: "judoka",
  email: `lea@${DOMAIN}`,
  async play({ page, shot, appUrl }) {
    await openApp(page, appUrl);
    await topOn(page, page.locator("#homeSeasonSummary"), 6);
    await shot("judoka-01-accueil");
    await page.evaluate(() => window.scrollTo(0, 0));
    await openCompetition(page, "Open minimes de Vertou");
    await shot("judoka-02-competition-terminee");
    await page.getByRole("button", { name: "Retour", exact: true }).first().click();
    await page.locator("#homeView").waitFor();
    await openCompetition(page, "Tournoi de Saint-Herblain");
    await centerOn(page, page.locator("#competitionRankingSection"));
    await shot("judoka-03-classement-a-saisir");
    await page.locator("#competitionRankingSection").getByRole("radio", { name: /^2e/ }).click();
    await page.waitForTimeout(800);
    await dismissToasts(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot("judoka-04-classement-enregistre");
    await page.getByRole("button", { name: "Retour", exact: true }).first().click();
    await page.locator("#homeView").waitFor();
    await page.locator("#homeProfileLink").click();
    await page.locator("#judokaView").waitFor();
    await page.waitForTimeout(700);
    await shot("judoka-05-fiche-saison");
    await centerOn(page, page.locator("#judokaCombatEndings"));
    await shot("judoka-05b-resultats");
    await page.locator("#judokaView .page-menu summary").first().click();
    await page.getByRole("menuitem", { name: "Modifier le profil sportif" }).click();
    await topOn(page, page.locator("#judokaProfileEditSection"));
    await shot("judoka-06-profil");
  }
};

const parent = {
  id: "parent",
  email: `parent@${DOMAIN}`,
  async play({ page, shot, appUrl }) {
    await openApp(page, appUrl);
    await shot("parent-01-accueil-enfants");
    await page.locator("#homeView").getByText("Nina", { exact: true }).first().click();
    await page.waitForTimeout(700);
    await shot("parent-02-autre-enfant");
    await page.locator("#homeView").getByText("Hugo", { exact: true }).first().click();
    await page.waitForTimeout(700);
    await openCompetition(page, "Open minimes de Vertou");
    await shot("parent-03-competition-enfant");
    await centerOn(page, page.locator("#competitionView .combat-card").nth(1));
    await shot("parent-04-combats-enfant");
    await page.getByRole("button", { name: "Retour", exact: true }).first().click();
    await page.locator("#homeView").waitFor();
    await page.locator("#homeProfileLink").click();
    await page.locator("#judokaView").waitFor();
    await page.waitForTimeout(700);
    await shot("parent-05-fiche-enfant");
    await page.locator("#userInfo").click();
    await page.waitForTimeout(400);
    await shot("parent-06-menu-du-compte");
    await page.locator("#agendaMenuLink").click();
    await page.locator("#ffjudoAgendaView .agenda-card").first().waitFor();
    await page.waitForTimeout(500);
    await shot("parent-07-agenda-ffjda");
  }
};

const convocation = {
  id: "convocation",
  email: `parent@${DOMAIN}`,
  async play({ page, shot, appUrl, openAs }) {
    await openApp(page, appUrl);
    await page.locator("#homeView").getByText("Voir la convocation", { exact: true }).click();
    await page.locator("#competitionView").waitFor();
    await page.waitForTimeout(500);
    await shot("convocation-01-convocation");
    await page
      .locator("#competitionView")
      .getByRole("radio", { name: "Présent", exact: true })
      .first()
      .click();
    await page.waitForTimeout(900);
    await dismissToasts(page);
    await shot("convocation-02-presence-confirmee");
    await page.getByRole("button", { name: "Retour", exact: true }).first().click();
    await page.locator("#homeView").waitFor();
    await topOn(
      page,
      page.locator("#homeView").getByText("Compétitions passées", { exact: true }),
      24
    );
    await shot("convocation-03-absent");

    // Côté coach : les réponses des familles sur la compétition du club.
    const coach = await openAs(`coach@${DOMAIN}`);
    await openApp(coach, appUrl);
    await openClubCompetition(coach, "Interclubs de Noël");
    await shot("convocation-04-reponses-du-club", coach);
  }
};

const coach = {
  id: "coach",
  email: `coach@${DOMAIN}`,
  async play({ page, shot, appUrl }) {
    await openApp(page, appUrl);
    await shot("coach-01-accueil");
    await tab(page, "Compétitions");
    await shot("coach-02-competitions-du-club");
    await page.locator("#addClubCompetitionButton").click();
    const form = page.locator("#clubCompetitionFormView");
    await form.waitFor();
    await page.fill("#club_competition_name", "Tournoi de la galette");
    await page.fill("#club_competition_date", addDays(today(), 27));
    await page.selectOption("#club_competition_categorie_age", "Minime");
    await form.getByRole("radio", { name: "Départemental", exact: true }).click();
    await page.fill("#club_competition_place", "Dojo de la Beaujoire, Nantes");
    await page.fill("#club_competition_deadline", addDays(today(), 20));
    await page.fill(
      "#club_competition_message",
      "Rendez-vous à 8 h 45 devant le dojo. Pensez à la licence."
    );
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot("coach-03-creation-competition");
    for (const name of ["Léa Moreau", "Tom Lefèvre", "Hugo Bernard", "Inès Garcia"]) {
      await form.getByRole("button", { name: `Ajouter ${name}` }).click();
    }
    await topOn(
      page,
      page.locator("#clubCompetitionParticipants, #clubCompetitionSelectedParticipants").first(),
      140
    );
    await shot("coach-04-choix-des-judokas");
    await page.locator("#saveClubCompetitionButton").click();
    await page.waitForTimeout(1200);
    await dismissToasts(page);
    await page.locator("#clubCompetitionDetailView .page-back").click();
    await page.waitForTimeout(600);
    await openClubCompetition(page, "Tournoi de Saint-Herblain");
    await topOn(
      page,
      page
        .locator("#clubDetailParticipantsList, #clubCompetitionDetailView .participant-card")
        .first(),
      150
    );
    await shot("coach-05-fiche-competition-club");
    await page
      .locator("#clubCompetitionDetailView")
      .getByText("Tom Lefèvre", { exact: true })
      .first()
      .click();
    await page.locator("#competitionView").waitFor();
    await page.waitForTimeout(600);
    const review = page.locator("#coachReviewText");
    await review.fill(
      "Tournoi maîtrisé : quatre victoires, dont deux en ne-waza. Continuer à travailler la garde gauche."
    );
    await review.blur();
    await page.waitForTimeout(800);
    await dismissToasts(page);
    await centerOn(page, review);
    await shot("coach-07-combats-d-un-judoka");
    await page.getByRole("button", { name: "Retour", exact: true }).first().click();
    await page.locator("#clubCompetitionDetailView").waitFor();
    await page.locator("#clubCompetitionDetailView .page-back").click();
    await page.waitForTimeout(600);

    // La saison du club, puis un filtre, puis les comparaisons avec la saison d'avant.
    await tab(page, "Statistiques");
    await page.locator("#coachDashboardView .dashboard-kpis").waitFor();
    await page.waitForTimeout(800);
    await shot("coach-10-stats-saison");
    await page.locator("#coachDashboardFilterToggle").click();
    const ageFilter = page.locator("#coachDashboardView select").first();
    await ageFilter.selectOption("Minime");
    await page.waitForTimeout(800);
    await shot("coach-11-filtres-saison");
    await ageFilter.selectOption({ index: 0 });
    await page.locator("#coachDashboardFilterToggle").click();
    await page.waitForTimeout(800);
    await topOn(
      page,
      page.locator("#coachDashboardEngagement, #coachDashboardByLevel").first(),
      120
    );
    await shot("coach-12-activite-et-comparaison");

    // Les statistiques d'une compétition, ouvertes depuis sa fiche.
    await openClubCompetition(page, "Tournoi de Saint-Herblain");
    await page.locator("#clubCompetitionStatsButton").click();
    await page.locator("#coachDashboardView .dashboard-kpis").waitFor();
    await page.waitForTimeout(600);
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot("coach-08-stats-competition");
    await centerOn(page, page.locator("#coachDashboardWinning"));
    await shot("coach-09-stats-techniques");
    await page.locator("#coachDashboardBackButton").click();
    await page.locator("#clubCompetitionDetailView").waitFor();
    await page.locator("#clubCompetitionDetailView .page-back").click();
    await page.waitForTimeout(600);
    await tab(page, "Judokas");
    await shot("coach-06-judokas-du-club");
    await tab(page, "Agenda");
    await page.locator("#ffjudoAgendaView .agenda-card").first().waitFor();
    await page.waitForTimeout(400);
    await shot("coach-14-agenda-ffjda");

    // Connexion d'un assistant Claude : client enregistré, puis écran de consentement.
    const redirectUri = "https://claude.ai/api/mcp/auth_callback";
    const registration = await page.evaluate(
      (uri) =>
        fetch("/mcp/register", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ client_name: "Claude", redirect_uris: [uri] })
        }).then((response) => response.json()),
      redirectUri
    );
    const authorize = new URL("/mcp/authorize", appUrl);
    Object.entries({
      response_type: "code",
      client_id: registration.client_id,
      redirect_uri: redirectUri,
      code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
      code_challenge_method: "S256",
      state: "demo"
    }).forEach(([key, value]) => authorize.searchParams.set(key, value));
    // Pas de Supabase Auth dans la pile locale : seule la lecture du compte connecté est simulée.
    await page.route("**/auth/v1/user", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ email: `coach@${DOMAIN}` })
      })
    );
    await page.goto(authorize.toString());
    await page.locator("#mcp-authorize-consent").waitFor();
    await shot("coach-13-assistant-claude");
  }
};

const offline = {
  id: "hors-connexion",
  email: `lea@${DOMAIN}`,
  async play({ page, shot, appUrl, context }) {
    await openApp(page, appUrl);
    await page.waitForFunction(() => window.navigator.serviceWorker.controller !== null, null, {
      timeout: 15000
    });
    // Les compétitions du jour sont gardées sur le téléphone dès le chargement (OFF-011).
    await page.waitForFunction(
      () =>
        Object.keys(window.localStorage).some((key) =>
          key.startsWith("kiroku_competition_detail")
        ) && Object.keys(window.localStorage).some((key) => key.startsWith("kiroku_initial_data")),
      null,
      { timeout: 20000 }
    );
    await page.waitForTimeout(1000);
    // Relance dans le gymnase : même stockage, même service worker, plus de réseau.
    const gym = await context.newPage();
    await context.setOffline(true);
    await gym.goto(appUrl);
    await gym.locator("#homeView").waitFor();
    // Un onglet ouvert après la coupure se croit en ligne : on rejoue la coupure (cf. tests hors connexion).
    await context.setOffline(false);
    await context.setOffline(true);
    await gym.locator(".offline-status").waitFor();
    await gym.waitForTimeout(600);
    await shot("offline-01-accueil-hors-connexion", gym);
    await openCompetition(gym, "Coupe de Loire-Atlantique");
    await gym.getByRole("button", { name: "Ajouter un combat" }).first().click();
    await gym.locator("#combatFormView").waitFor();
    await gym.locator("#combat_adversaire").fill("Manon Faure");
    await radio(gym, "#combat_resultat", "Victoire").click();
    await gym
      .locator("#combatDecisionToggle")
      .click()
      .catch(() => {});
    await radio(gym, "#combat_type_victoire", "Waza-ari").click();
    await gym.locator("#saveCombatButton").click();
    await gym.locator("#competitionView").waitFor();
    await gym.waitForTimeout(800);
    await dismissToasts(gym);
    await shot("offline-02-combat-en-attente", gym);
    // Retour du réseau : l'envoi part seul ; on le ralentit pour le voir passer.
    await gym.route("**/api/rpc", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      await route.continue();
    });
    await context.setOffline(false);
    await gym
      .locator(".offline-status")
      .filter({ hasText: "Synchronisation" })
      .waitFor({ timeout: 10000 });
    await shot("offline-03-envoi-en-cours", gym);
    await gym.locator(".offline-status").waitFor({ state: "detached", timeout: 20000 });
    await gym.unroute("**/api/rpc");
    await gym.waitForTimeout(600);
    await dismissToasts(gym);
    if (!(await gym.locator("#competitionView").isVisible()))
      await openCompetition(gym, "Coupe de Loire-Atlantique");
    await shot("offline-04-envoye", gym);
    // Un envoi refusé par le serveur reste visible, avec son motif.
    await context.setOffline(true);
    await gym.getByRole("button", { name: "Ajouter un combat" }).first().click();
    await gym.locator("#combatFormView").waitFor();
    await radio(gym, "#combat_resultat", "Défaite").click();
    await gym.locator("#saveCombatButton").click();
    await gym.locator("#competitionView").waitFor();
    await gym.route("**/api/rpc", async (route) => {
      const body = route.request().postDataJSON() || {};
      if (body.method === "ajouterCombat") {
        await route.fulfill({
          status: 400,
          contentType: "application/json",
          body: JSON.stringify({
            error: "La compétition a été modifiée par le coach : vérifiez ce combat."
          })
        });
        return;
      }
      await route.continue();
    });
    await context.setOffline(false);
    await gym
      .locator(".offline-status")
      .filter({ hasText: "à vérifier" })
      .waitFor({ timeout: 15000 });
    await gym.waitForTimeout(600);
    await dismissToasts(gym, { keepErrors: true });
    await shot("offline-05-envoi-refuse", gym);
  }
};

const connexion = {
  id: "connexion",
  email: null,
  async play({ page, shot, appUrl, openAs }) {
    await page.goto(appUrl);
    await page.locator("#loginView").waitFor();
    await page.waitForTimeout(500);
    await shot("acces-01-connexion");
    const stranger = await openAs(`inconnu@${DOMAIN}`);
    await stranger.goto(appUrl);
    await stranger.waitForTimeout(2500);
    await shot("acces-02-invitation-requise", stranger);
    await page
      .locator("#loginView")
      .getByRole("link", { name: "Données personnelles (RGPD)" })
      .click();
    await page.waitForLoadState("networkidle");
    await shot("acces-03-donnees-personnelles");
    const lea = await openAs(`lea@${DOMAIN}`);
    await openApp(lea, appUrl);
    await shot("acces-04-connecte", lea);
  }
};

module.exports = {
  journeys: [connexion, combats, judoka, parent, convocation, coach, offline],
  personNames
};
