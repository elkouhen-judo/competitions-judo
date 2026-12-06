// Site « Ayumi en images » : jeu de données fictif, relatif à la date du jour.
// Produit le SQL qui remplit une base Supabase locale vide (schéma du projet appliqué).
// Aucune donnée réelle : noms, e-mails (domaine réservé .test) et résultats sont inventés.

const CLUB = "club-loire";
const DOMAIN = "ayumi.test";

function addDays(base, days) {
  const date = new Date(`${base}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// Générateur déterministe : le site se régénère à l'identique.
function random(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function sql(value) {
  if (value === null || value === undefined) return "null";
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  if (Array.isArray(value)) return `array[${value.map(sql).join(",")}]::text[]`;
  return `'${String(value).replace(/'/g, "''")}'`;
}

function insert(table, rows) {
  if (!rows.length) return "";
  const columns = Object.keys(rows[0]);
  const values = rows.map((row) => `(${columns.map((column) => sql(row[column])).join(",")})`);
  return `insert into public.${table} (${columns.join(",")}) values\n${values.join(",\n")};\n`;
}

const TACHI = [
  "Seoi-nage",
  "Uchi-mata",
  "O-soto-gari",
  "Tai-otoshi",
  "Ko-uchi-gari",
  "Harai-goshi",
  "De-ashi-barai",
  "O-uchi-gari"
];
const NE = [
  "Hon-gesa-gatame",
  "Yoko-shiho-gatame",
  "Tate-shiho-gatame",
  "Juji-gatame",
  "Okuri-eri-jime"
];
const OPPONENT_CLUBS = [
  "JC Rezé",
  "Dojo Nantais",
  "JC Saint-Herblain",
  "AS Orvault",
  "Judo Vertou",
  "JC Carquefou",
  "Budokan Angers",
  "JC La Baule"
];
const OPPONENT_NAMES = [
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
  "Chevalier"
];

function buildDataset(today) {
  const rand = random(20261206);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const seasonStart =
    Number(today.slice(5, 7)) >= 9 ? Number(today.slice(0, 4)) : Number(today.slice(0, 4)) - 1;

  const judoka = (id, prenom, nom, extra = {}) => ({
    id_judoka: id,
    email: null,
    prenom,
    nom,
    role: "NORMAL",
    profile_type: "JUDOKA",
    categorie_age: "Minime",
    categorie_poids: "",
    couleur_ceinture: "Orange",
    genre: "Homme",
    annee_categorie: "",
    lateralite: "Droitier",
    saison_inscription: seasonStart,
    club_id: CLUB,
    club_ids: [CLUB],
    is_admin: false,
    ...extra
  });

  const people = [
    judoka("coach-marc", "Marc", "Durand", {
      email: `coach@${DOMAIN}`,
      role: "COACH",
      categorie_age: "Senior",
      couleur_ceinture: "Noir 3e Dan",
      categorie_poids: "-81kg"
    }),
    judoka("lea", "Léa", "Moreau", {
      email: `lea@${DOMAIN}`,
      genre: "Femme",
      categorie_poids: "-52kg",
      couleur_ceinture: "Orange-Vert",
      annee_categorie: "2"
    }),
    judoka("parent-sophie", "Sophie", "Bernard", {
      email: `parent@${DOMAIN}`,
      profile_type: "PARENT",
      categorie_age: "",
      couleur_ceinture: "",
      genre: "Femme",
      club_id: null,
      club_ids: [],
      saison_inscription: null
    }),
    judoka("hugo", "Hugo", "Bernard", {
      categorie_poids: "-46kg",
      couleur_ceinture: "Orange",
      annee_categorie: "1"
    }),
    judoka("nina", "Nina", "Bernard", {
      categorie_age: "Benjamin",
      genre: "Femme",
      categorie_poids: "-36kg",
      couleur_ceinture: "Jaune-Orange",
      lateralite: "Gaucher"
    }),
    judoka("tom", "Tom", "Lefèvre", { categorie_poids: "-50kg", couleur_ceinture: "Vert" }),
    judoka("ines", "Inès", "Garcia", {
      genre: "Femme",
      categorie_poids: "-48kg",
      couleur_ceinture: "Orange",
      lateralite: "Gaucher"
    }),
    judoka("yanis", "Yanis", "Robert", {
      categorie_poids: "-55kg",
      couleur_ceinture: "Orange-Vert"
    }),
    judoka("chloe", "Chloé", "Simon", {
      genre: "Femme",
      categorie_poids: "-44kg",
      couleur_ceinture: "Jaune-Orange"
    }),
    judoka("noah", "Noah", "Michel", {
      categorie_age: "Benjamin",
      categorie_poids: "-38kg",
      couleur_ceinture: "Jaune"
    }),
    judoka("jade", "Jade", "Laurent", {
      categorie_age: "Benjamin",
      genre: "Femme",
      categorie_poids: "-40kg",
      couleur_ceinture: "Orange"
    }),
    judoka("lucas", "Lucas", "David", {
      categorie_age: "Cadet",
      categorie_poids: "-60kg",
      couleur_ceinture: "Vert-Bleu"
    }),
    judoka("emma", "Emma", "Bertrand", {
      categorie_age: "Cadet",
      genre: "Femme",
      categorie_poids: "-57kg",
      couleur_ceinture: "Bleu",
      lateralite: "Gaucher"
    }),
    judoka("adam", "Adam", "Morel", { categorie_poids: "-42kg", couleur_ceinture: "Jaune-Orange" })
  ];
  const benjamins = ["nina", "noah", "jade"];
  const cadets = ["lucas", "emma"];

  const clubCompetitions = [];
  const competitions = [];
  const combats = [];
  const scores = [];

  function event(id, nom, offset, categorie, niveau, extra = {}) {
    const row = {
      id_club_competition: id,
      nom,
      date: addDays(today, offset),
      categorie_age: categorie,
      niveau,
      lieu: "",
      date_limite_reponse: null,
      message_convocation: "",
      club_id: CLUB,
      ...extra
    };
    clubCompetitions.push(row);
    return row;
  }

  function addCombat(competition, index, outcome, extra = {}) {
    const id = `${competition.id_competition}-k${index}`;
    const won = outcome === "Victoire";
    const victory =
      extra.victory || pick(["Ippon", "Ippon", "Waza-ari", "Waza-ari", "Yuko", "Décision"]);
    const judokaPoints = { Ippon: 0, Wazaari: 0, Yuko: 0 };
    const opponentPoints = { Ippon: 0, Wazaari: 0, Yuko: 0 };
    const winner = won ? judokaPoints : opponentPoints;
    const loser = won ? opponentPoints : judokaPoints;
    if (victory === "Ippon") winner.Ippon = 1;
    if (victory === "Waza-ari") winner.Wazaari = 1;
    if (victory === "Yuko") winner.Yuko = 1;
    if (victory === "Ippon" && rand() < 0.4) loser.Yuko = 1;
    const shidos = [Math.floor(rand() * 2), Math.floor(rand() * 3)];
    combats.push({
      id_combat: id,
      id_judoka: competition.id_judoka,
      id_competition: competition.id_competition,
      adversaire: `${pick(["Théo", "Enzo", "Louis", "Sacha", "Nathan", "Maël", "Rose", "Alice", "Lina", "Manon"])} ${pick(OPPONENT_NAMES)} (${pick(OPPONENT_CLUBS)})`,
      resultat: outcome,
      deroule: "",
      type_victoire: victory === "Décision" ? "Décision" : victory,
      garde_adversaire: pick(["Droitier", "Droitier", "Gaucher"]),
      etape: extra.etape || ["Poule", "1/8", "1/4", "1/2", "Finale"][Math.min(index, 4)],
      score_judoka_ippon: judokaPoints.Ippon,
      score_judoka_wazaari: judokaPoints.Wazaari,
      score_judoka_yuko: judokaPoints.Yuko,
      score_adversaire_ippon: opponentPoints.Ippon,
      score_adversaire_wazaari: opponentPoints.Wazaari,
      score_adversaire_yuko: opponentPoints.Yuko,
      score_judoka_shido: won ? shidos[0] : shidos[1],
      score_adversaire_shido: won ? shidos[1] : shidos[0]
    });
    let order = 1;
    const addScores = (points, camp) => {
      [
        ["Ippon", points.Ippon],
        ["Waza-ari", points.Wazaari],
        ["Yuko", points.Yuko]
      ].forEach(([valeur, count]) => {
        for (let n = 0; n < count; n += 1) {
          const ground = rand() < 0.3;
          scores.push({
            id_combat_score: `${id}-s${order}`,
            id_combat: id,
            categorie: ground ? "Ne-waza" : "Tachi-waza",
            technique: ground ? "" : pick(TACHI),
            type_ne_waza: ground ? pick(NE) : "",
            valeur,
            ordre: order,
            camp
          });
          order += 1;
        }
      });
    };
    addScores(judokaPoints, "JUDOKA");
    addScores(opponentPoints, "ADVERSAIRE");
  }

  // Une participation par judoka ; résultats tirés selon un niveau propre à chacun.
  function enter(clubEvent, judokaId, options = {}) {
    const person = people.find((item) => item.id_judoka === judokaId);
    const competition = {
      id_competition: `${clubEvent.id_club_competition}-${judokaId}`,
      id_judoka: judokaId,
      club_competition_id: clubEvent.id_club_competition,
      nom: clubEvent.nom,
      date: clubEvent.date,
      categorie_age: clubEvent.categorie_age || person.categorie_age,
      categorie_poids: person.categorie_poids,
      classement: "",
      niveau: clubEvent.niveau,
      coach_review: "",
      presence: "",
      ...options.row
    };
    competitions.push(competition);
    if (options.combats === 0) return competition;
    const strength =
      { lea: 0.72, tom: 0.62, hugo: 0.55, emma: 0.66, lucas: 0.5, nina: 0.58 }[judokaId] || 0.48;
    const results = options.results || [];
    let wins = 0;
    let index = 0;
    const max = options.combats || 4;
    while (index < max) {
      const outcome = results[index] || (rand() < strength ? "Victoire" : "Défaite");
      addCombat(competition, index, outcome);
      if (outcome === "Victoire") wins += 1;
      index += 1;
      if (!results.length && outcome === "Défaite" && index >= 2) break;
    }
    if (options.rank !== undefined) competition.classement = options.rank;
    else
      competition.classement =
        wins >= 4
          ? "1er"
          : wins === 3
            ? "2e"
            : wins === 2
              ? pick(["3e", "5e"])
              : wins === 1
                ? "7e"
                : "Non classé";
    return competition;
  }

  // Saison précédente : la comparaison du coach a des chiffres d'avant.
  const previous = [
    event("prev-rentree", "Tournoi de rentrée de Rezé", -420, "Minime", "Départemental"),
    event("prev-noel", "Open de Noël de Vertou", -360, "Minime", "Départemental"),
    event("prev-dep", "Championnat départemental minimes", -300, "Minime", "Départemental"),
    event("prev-reg", "Championnat régional minimes", -250, "Minime", "Régional"),
    event("prev-benj", "Coupe benjamins d'Orvault", -330, "Benjamin", "Départemental"),
    event("prev-cadets", "Open cadets de Carquefou", -310, "Cadet", "Régional")
  ];
  previous
    .slice(0, 4)
    .forEach((clubEvent) =>
      ["lea", "tom", "ines", "yanis", "chloe"].forEach((id) => enter(clubEvent, id))
    );
  benjamins.forEach((id) => enter(previous[4], id));
  cadets.forEach((id) => enter(previous[5], id));

  // Saison en cours.
  const rentree = event("rentree", "Tournoi de rentrée de Rezé", -63, "Minime", "Départemental");
  const vertou = event("vertou", "Open minimes de Vertou", -42, "Minime", "Départemental");
  const regional = event("regional", "Coupe régionale minimes", -21, "Minime", "Régional");
  const herblain = event("herblain", "Tournoi de Saint-Herblain", -7, "Minime", "Départemental");
  const benjOrvault = event(
    "benj-orvault",
    "Coupe benjamins d'Orvault",
    -28,
    "Benjamin",
    "Départemental"
  );
  const cadetsAngers = event("cadets-angers", "Open cadets d'Angers", -35, "Cadet", "Régional");
  const today44 = event("coupe-44", "Coupe de Loire-Atlantique", 0, "Minime", "Départemental", {
    lieu: "Salle Sportive Métropolitaine, Rezé"
  });
  const noel = event("noel", "Interclubs de Noël", 7, "Minime", "Départemental", {
    lieu: "Gymnase du Breil, Nantes",
    date_limite_reponse: addDays(today, 4),
    message_convocation: "Pesée de 9 h à 9 h 30. Judogi blanc et licence 2026-2027."
  });
  const benjNoel = event("benj-noel", "Petits tigres de Noël", 14, "Benjamin", "Départemental", {
    lieu: "Dojo de Carquefou",
    date_limite_reponse: addDays(today, 9)
  });
  event("ligue", "Championnat de ligue minimes", 35, "Minime", "Régional", {
    lieu: "Salle Arena Loire, Trélazé"
  });

  const leaRentree = enter(rentree, "lea", {
    results: ["Victoire", "Victoire", "Victoire", "Défaite", "Victoire"],
    combats: 5,
    rank: "3e"
  });
  leaRentree.coach_review =
    "Très bonne journée : Léa a imposé sa garde dès le début des combats. Travailler la sortie de saisie au sol.";
  ["tom", "hugo", "ines", "yanis", "chloe", "adam"].forEach((id) => enter(rentree, id));
  const leaVertou = enter(vertou, "lea", {
    results: ["Victoire", "Victoire", "Victoire", "Victoire"],
    combats: 4,
    rank: "1er"
  });
  leaVertou.coach_review =
    "Première victoire en tournoi ! Quatre combats maîtrisés, dont deux par ippon sur seoi-nage.";
  ["tom", "ines", "yanis", "adam"].forEach((id) => enter(vertou, id));
  const hugoVertou = enter(vertou, "hugo", {
    results: ["Victoire", "Victoire", "Défaite", "Victoire"],
    combats: 4,
    rank: "2e"
  });
  hugoVertou.coach_review =
    "Belle finale perdue de peu. Hugo doit garder sa garde haute en fin de combat.";
  enter(regional, "lea", {
    results: ["Victoire", "Défaite", "Victoire", "Défaite"],
    combats: 4,
    rank: "5e"
  });
  ["tom", "hugo", "ines", "yanis", "chloe"].forEach((id) => enter(regional, id));
  // Léa : classement encore à saisir ; Hugo : absent (CONV-007).
  enter(herblain, "lea", { results: ["Victoire", "Victoire", "Défaite"], combats: 3, rank: "" });
  enter(herblain, "hugo", {
    combats: 0,
    row: { presence: "ABSENT", presence_repondue_le: `${addDays(today, -10)}T18:00:00Z` }
  });
  enter(herblain, "tom", {
    results: ["Victoire", "Victoire", "Victoire", "Victoire"],
    combats: 4,
    rank: "1er"
  });
  enter(herblain, "yanis", {
    results: ["Victoire", "Défaite", "Victoire", "Victoire"],
    combats: 4,
    rank: "3e"
  });
  enter(herblain, "adam", { results: ["Victoire", "Défaite"], combats: 2, rank: "7e" });
  const ninaOrvault = enter(benjOrvault, "nina", {
    results: ["Victoire", "Victoire", "Défaite"],
    combats: 3,
    rank: "3e"
  });
  ninaOrvault.coach_review = "Nina a osé attaquer : bravo pour son premier podium.";
  ["noah", "jade"].forEach((id) => enter(benjOrvault, id));
  cadets.forEach((id) => enter(cadetsAngers, id));
  // Jour J : Léa saisit ses combats sur le site.
  enter(today44, "lea", { combats: 0, row: { presence: "PRESENT" } });
  enter(today44, "tom", { combats: 0, row: { presence: "PRESENT" } });
  // Convocations à venir.
  enter(noel, "hugo", { combats: 0 });
  enter(noel, "lea", { combats: 0, row: { presence: "PRESENT" } });
  enter(noel, "tom", { combats: 0, row: { presence: "PRESENT" } });
  enter(noel, "ines", { combats: 0, row: { presence: "ABSENT" } });
  enter(noel, "yanis", { combats: 0 });
  enter(noel, "chloe", { combats: 0 });
  enter(benjNoel, "nina", { combats: 0 });
  enter(benjNoel, "noah", { combats: 0 });

  // Agenda FFJDA.
  const ffjudo = [
    [
      "2026-loire-minimes",
      "Tournoi Excellence Minimes de Nantes",
      13,
      null,
      "Compétition",
      "Nantes",
      "44000",
      "Comité Loire-Atlantique",
      -10,
      10
    ],
    [
      "2026-stage-noel",
      "Stage de Noël des Pays de la Loire",
      18,
      20,
      "Stage",
      "Angers",
      "49000",
      "Ligue des Pays de la Loire",
      -20,
      12
    ],
    [
      "2027-coupe-cadets",
      "Coupe régionale Cadets / Cadettes",
      41,
      null,
      "Compétition",
      "La Roche-sur-Yon",
      "85000",
      "Ligue des Pays de la Loire",
      5,
      35
    ],
    [
      "2027-france-minimes",
      "Coupe de France Minimes par équipes de clubs",
      62,
      63,
      "National",
      "Ceyrat",
      "63122",
      "FFJDA",
      10,
      50
    ],
    [
      "2027-benjamins",
      "Rencontre benjamins du Morbihan",
      26,
      null,
      "Animation",
      "Vannes",
      "56000",
      "Comité du Morbihan",
      -30,
      -2
    ]
  ].map(([key, titre, start, end, type, ville, cp, owner, open, close]) => ({
    event_key: key,
    titre,
    date_debut: addDays(today, start),
    date_fin: end ? addDays(today, end) : null,
    inscription_ouverture: addDays(today, open),
    inscription_cloture: addDays(today, close),
    type_evenement: type,
    lieu: "",
    ville,
    code_postal: cp,
    proprietaire: owner,
    ligue: "Pays de la Loire",
    source_url: `https://www.ffjudo.com/calendrier/${key}`,
    site_web: "",
    sources: ["ffjudo"],
    synced_at: `${addDays(today, -1)}T04:00:00Z`
  }));

  return {
    sql: [
      insert("clubs", [{ id_club: CLUB, nom: "Judo Club des Bords de Loire" }]),
      insert("judokas", people),
      insert("coach_clubs", [{ id_coach: "coach-marc", id_club: CLUB }]),
      insert("parent_judokas", [
        { id_parent: "parent-sophie", id_judoka: "hugo" },
        { id_parent: "parent-sophie", id_judoka: "nina" }
      ]),
      insert("club_competitions", clubCompetitions),
      insert("competitions", competitions),
      insert("combats", combats),
      insert("combat_scores", scores),
      insert("ffjudo_events", ffjudo),
      `insert into public.ffjudo_sync_runs (started_at, finished_at, status, sources, event_count) values (${sql(`${addDays(today, -1)}T04:00:00Z`)}, ${sql(`${addDays(today, -1)}T04:01:00Z`)}, 'ok', '["ffjudo"]'::jsonb, ${ffjudo.length});\n`
    ].join("\n"),
    counts: { competitions: competitions.length, combats: combats.length }
  };
}

module.exports = { buildDataset, DOMAIN, addDays };

if (require.main === module) {
  const today = process.argv[2] || new Date().toISOString().slice(0, 10);
  process.stdout.write(buildDataset(today).sql);
}
