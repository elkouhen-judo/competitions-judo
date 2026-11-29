// CLUBADM : l'admin d'un club gère les accès de ses clubs, et seulement d'eux.
const test = require("node:test");
const assert = require("./helpers/relaxed-assert");

const permissions = require("../core/domain/access/permission-policy");
const { createJudoka, createManagedChild } = require("../core/domain/access/judoka");
const { createEmail } = require("../core/domain/access/email");
const { createProfileType } = require("../core/domain/access/profile-type");
const {
  createHandedness,
  createWeightCategory,
  createYearInCategory
} = require("../core/domain/category-reference");
const createAdminService = require("../core/services/admin.service");
const createClubsService = require("../core/services/clubs.service");

const cleanText = (value) => String(value || "").trim();
const normalizeEmail = (value) =>
  String(value || "")
    .trim()
    .toLowerCase();

function person(id, extra = {}) {
  return {
    id_judoka: id,
    email: "",
    prenom: id,
    nom: "Test",
    profile_type: "JUDOKA",
    role: "NORMAL",
    is_admin: false,
    club_id: null,
    club_ids: [],
    ...extra
  };
}

// Nantes est administré par CA1 ; Rezé ne l'est pas. D1 est inscrit dans les deux, Rezé principal.
function createStore() {
  const judokas = [
    person("ADMIN1", { email: "admin@example.com", role: "ADMIN" }),
    person("CA1", { email: "ca@example.com" }),
    person("N1", { email: "n1@example.com", club_id: "NANTES", club_ids: ["NANTES"] }),
    person("N2", {
      club_id: "NANTES",
      club_ids: ["NANTES"],
      pending_parent_email: "pn@example.com"
    }),
    person("R1", {
      email: "r1@example.com",
      club_id: "REZE",
      club_ids: ["REZE"],
      pending_parent_email: "pr@example.com"
    }),
    person("D1", {
      email: "d1@example.com",
      role: "COACH",
      club_id: "REZE",
      club_ids: ["REZE", "NANTES"]
    }),
    person("S1", { email: "s1@example.com" }),
    person("P1", { email: "p1@example.com", profile_type: "PARENT" }),
    person("P2", { email: "p2@example.com", profile_type: "PARENT" }),
    person("C1", { email: "c1@example.com", role: "COACH" }),
    person("C2", { email: "c2@example.com", role: "COACH" })
  ];
  return {
    judokas,
    clubs: [
      { id_club: "NANTES", nom: "Judo Club Nantes" },
      { id_club: "REZE", nom: "Judo Club Rezé" }
    ],
    coachLinks: [
      { id_coach: "C1", id_club: "NANTES" },
      { id_coach: "C1", id_club: "REZE" },
      { id_coach: "C2", id_club: "REZE" },
      { id_coach: "D1", id_club: "REZE" }
    ],
    adminLinks: [{ id_admin: "CA1", id_club: "NANTES" }],
    parentLinks: [
      { id_parent: "P1", id_judoka: "N2" },
      { id_parent: "P2", id_judoka: "R1" }
    ],
    invitations: [
      { email: "pn@example.com", invited_profile_type: "PARENT", invited_by: "ADMIN1" },
      { email: "pr@example.com", invited_profile_type: "PARENT", invited_by: "ADMIN1" }
    ],
    calls: []
  };
}

function createRepositories(store) {
  const byId = (id) => store.judokas.find((row) => row.id_judoka === String(id)) || null;
  const byEmail = (email) =>
    store.judokas.find((row) => row.email && row.email.toLowerCase() === normalizeEmail(email)) ||
    null;
  let nextId = 1;
  const judokasRepository = {
    getById: async (id) => byId(id),
    getByEmail: async (email) => byEmail(email),
    getByName: async (prenom, nom) =>
      store.judokas.find(
        (row) =>
          row.prenom.toLowerCase() === prenom.toLowerCase() &&
          row.nom.toLowerCase() === nom.toLowerCase()
      ) || null,
    listByIds: async (ids) =>
      store.judokas.filter((row) => ids.map(String).includes(row.id_judoka)),
    // CLUBADM-010 : le dépôt réel tolère les accents ; le service affine.
    searchAccountsByName: async ({ words, scope }) => {
      store.calls.push(["searchAccountsByName", words, scope]);
      const fold = (value) =>
        String(value || "")
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase();
      return store.judokas.filter(
        (row) =>
          row.email &&
          words.every((word) => fold(`${row.prenom} ${row.nom}`).includes(word)) &&
          (!scope ||
            row.club_ids.some((id) => scope.clubIds.includes(id)) ||
            scope.judokaIds.includes(row.id_judoka))
      );
    },
    listByClubIds: async (ids) =>
      store.judokas.filter((row) => row.club_ids.some((id) => ids.includes(id))),
    listCoaches: async () => store.judokas.filter((row) => row.role === "COACH"),
    listAdmins: async () => store.judokas.filter((row) => row.role === "ADMIN" || row.is_admin),
    countByClub: async (id) => store.judokas.filter((row) => row.club_ids.includes(id)).length,
    listPage: async (options) => {
      store.calls.push(["listPage", options]);
      const scope = options.scope;
      const rows = store.judokas.filter(
        (row) =>
          !scope ||
          row.club_ids.some((id) => scope.clubIds.includes(id)) ||
          scope.judokaIds.includes(row.id_judoka)
      );
      return { rows, total: rows.length };
    },
    insert: async (judoka, extras = {}) => {
      const row = person(judoka.judokaId || `NEW${nextId++}`, {
        // Un enfant géré porte son nom dans `name` ({ firstName, lastName }).
        prenom: judoka.firstName || (judoka.name && judoka.name.firstName) || "",
        nom: judoka.lastName || (judoka.name && judoka.name.lastName) || "",
        email: judoka.accountEmail || "",
        profile_type: judoka.profileType || "JUDOKA",
        ...extras
      });
      store.judokas.push(row);
      return row;
    },
    update: async (id, changes) => {
      store.calls.push(["update", id, changes]);
      const row = byId(id);
      if (row && changes.accessRole) row.role = changes.accessRole;
      return row;
    },
    setClubs: async (id, clubIds, mainClubId) => {
      store.calls.push(["setClubs", id, clubIds, mainClubId]);
      const row = byId(id);
      row.club_ids = clubIds;
      row.club_id = mainClubId;
    },
    setRegistrationSeason: async (id, season) => store.calls.push(["season", id, season]),
    setAdminFlag: async (id, value) => store.calls.push(["adminFlag", id, value]),
    remove: async (id) => store.calls.push(["removeUser", id])
  };
  const clubsRepository = {
    listAll: async () => store.clubs,
    listByIds: async (ids) => store.clubs.filter((club) => ids.includes(club.id_club)),
    getById: async (id) => store.clubs.find((club) => club.id_club === id) || null,
    insert: async (club) => store.calls.push(["insertClub", club]),
    rename: async (id, nom) => store.calls.push(["rename", id, nom]),
    remove: async (id) => store.calls.push(["removeClub", id]),
    listCoachLinks: async () => store.coachLinks,
    listClubIdsByCoach: async (id) =>
      store.coachLinks.filter((link) => link.id_coach === id).map((link) => link.id_club),
    replaceCoachClubs: async (id, clubIds) => {
      store.calls.push(["replaceCoachClubs", id, clubIds]);
      store.coachLinks = [
        ...store.coachLinks.filter((link) => link.id_coach !== id),
        ...clubIds.map((idClub) => ({ id_coach: id, id_club: idClub }))
      ];
    },
    listAdminLinks: async (ids) =>
      ids === undefined
        ? store.adminLinks
        : store.adminLinks.filter((link) => ids.includes(link.id_club)),
    addClubAdmin: async (idAdmin, idClub) => store.calls.push(["addClubAdmin", idAdmin, idClub]),
    removeClubAdmin: async (idAdmin, idClub) =>
      store.calls.push(["removeClubAdmin", idAdmin, idClub]),
    // CLUBADM-008 : demandes de deuxième appartenance, les plus récentes d'abord.
    listMembershipRequests: async ({ judokaIds, clubIds, status }) =>
      (store.requests || [])
        .filter(
          (row) =>
            (!judokaIds || judokaIds.includes(row.id_judoka)) &&
            (!clubIds || clubIds.includes(row.id_club)) &&
            (!status || row.status === status)
        )
        .slice()
        .reverse(),
    getMembershipRequest: async (id) =>
      (store.requests || []).find((row) => row.id_request === id) || null,
    insertMembershipRequest: async (row) => {
      store.requests = store.requests || [];
      store.requests.push({
        ...row,
        id_request: `REQ${store.requests.length + 1}`,
        status: "pending",
        created_at: "2026-11-28T10:00:00.000Z"
      });
    },
    closeMembershipRequest: async (id, patch) => {
      const row = (store.requests || []).find(
        (candidate) => candidate.id_request === id && candidate.status === "pending"
      );
      if (!row) return null;
      Object.assign(row, patch);
      return row;
    }
  };
  const userContextService = {
    getCurrentUser: async (email) => byEmail(email),
    getJudokaById: async (id) => byId(id),
    getIdentity: async (email) => {
      const user = byEmail(email);
      if (!user) return null;
      return {
        user,
        coachClubIds: store.coachLinks
          .filter((l) => l.id_coach === user.id_judoka)
          .map((l) => l.id_club),
        childJudokaIds: store.parentLinks
          .filter((l) => l.id_parent === user.id_judoka)
          .map((l) => l.id_judoka),
        adminClubIds: store.adminLinks
          .filter((l) => l.id_admin === user.id_judoka)
          .map((l) => l.id_club)
      };
    }
  };
  return { judokasRepository, clubsRepository, userContextService };
}

function createServices(store = createStore()) {
  const { judokasRepository, clubsRepository, userContextService } = createRepositories(store);
  const admin = createAdminService({
    clubsRepository,
    competitionsRepository: { listByJudoka: async () => [], removeByJudoka: async () => {} },
    invitationsRepository: {
      getByEmail: async (email) =>
        store.invitations.find((i) => i.email === normalizeEmail(email)) || null,
      listAll: async () => store.invitations,
      removeByEmail: async (email) => store.calls.push(["removeInvitation", email])
    },
    judokasRepository,
    parentLinksRepository: {
      listByParent: async (id) => store.parentLinks.filter((link) => link.id_parent === id),
      listByChildren: async (ids) =>
        store.parentLinks.filter((link) => ids.includes(link.id_judoka)),
      insert: async (link) => store.calls.push(["link", link])
    },
    userContextService,
    buildJudokaId: (() => {
      let n = 0;
      return () => `IMPORT${++n}`;
    })(),
    cleanText,
    createEmail,
    createJudoka,
    createManagedChild,
    createProfileType,
    createHandedness,
    createWeightCategory,
    createYearInCategory,
    getCurrentDate: () => "2026-11-28",
    normalizeEmail
  });
  const clubs = createClubsService({
    clubsRepository,
    clubCompetitionsRepository: { countByClub: async () => 0 },
    judokasRepository,
    userContextService,
    isAdmin: permissions.isAdmin,
    buildClubId: () => "CLUB_NEW"
  });
  return { admin: admin.methods, clubs: clubs.methods, store };
}

test("CLUBADM-001 : sans droit admin ni club administré, la gestion des accès est refusée", async () => {
  const { admin, clubs } = createServices();
  await assert.rejects(() => admin.getUsersPage("n1@example.com"), /réservée aux admins/);
  await assert.rejects(() => clubs.getClubsManagement("n1@example.com"), /réservée aux admins/);
});

test("CLUBADM-002 : l'admin du club ne lit que son club, ses parents et ses coachs", async () => {
  const { admin, store } = createServices();
  const page = await admin.getUsersPage("ca@example.com");
  const [, options] = store.calls.find(([name]) => name === "listPage");
  assert.deepEqual(options.scope.clubIds, ["NANTES"]);
  assert.deepEqual([...options.scope.judokaIds].sort(), ["C1", "P1"]);
  assert.deepEqual(page.users.map((user) => user.judokaId).sort(), ["C1", "D1", "N1", "N2", "P1"]);
  await assert.rejects(
    () => admin.getUsersPage("ca@example.com", { filter: "noClub" }),
    /admin global/
  );
});

test("CLUBADM-002 : l'admin global garde une lecture sans périmètre", async () => {
  const { admin, store } = createServices();
  await admin.getUsersPage("admin@example.com", { filter: "noClub" });
  const [, options] = store.calls.find(([name]) => name === "listPage");
  assert.equal(options.scope, undefined);
});

test("CLUBADM-002 : l'admin du club ne voit et n'annule que les invitations de son club", async () => {
  const { admin, store } = createServices();
  const management = await admin.getAdminsManagement("ca@example.com");
  assert.equal(management.isGlobalAdmin, false);
  assert.deepEqual(management.admins, []);
  assert.deepEqual(
    management.accessInvitations.map((invitation) => invitation.email),
    ["pn@example.com"]
  );
  await admin.deleteAccessInvitation("ca@example.com", "pn@example.com");
  await assert.rejects(
    () => admin.deleteAccessInvitation("ca@example.com", "pr@example.com"),
    /introuvable/
  );
  assert.deepEqual(
    store.calls.filter(([name]) => name === "removeInvitation"),
    [["removeInvitation", "pn@example.com"]]
  );
});

test("CLUBADM-004 : l'admin du club nomme coach un judoka de son club, pour son club seulement", async () => {
  const { admin, store } = createServices();
  await admin.grantCoachRole("ca@example.com", "N1");
  // COACH-ROLE : le rôle vient de l'affectation ; le service ne l'écrit plus.
  assert.deepEqual(
    store.calls.filter(([name]) => name === "update"),
    []
  );
  assert.deepEqual(
    store.calls.filter(([name]) => name === "replaceCoachClubs"),
    [["replaceCoachClubs", "N1", ["NANTES"]]]
  );
  await assert.rejects(() => admin.grantCoachRole("ca@example.com", "R1"), /hors de vos clubs/);
});

test("CLUBADM-004 : un coach d'un autre club inscrit chez nous coache en plus notre club", async () => {
  const { admin, store } = createServices();
  const result = await admin.grantCoachRole("ca@example.com", "D1");
  assert.match(result.message, /Coach de Judo Club Nantes/);
  assert.deepEqual(
    store.calls.filter(([name]) => name === "update"),
    []
  );
  assert.deepEqual(
    store.calls.filter(([name]) => name === "replaceCoachClubs"),
    [["replaceCoachClubs", "D1", ["REZE", "NANTES"]]]
  );
});

test("CLUBADM-010 : l'admin global trouve tout compte avec e-mail par son nom, sans accents", async () => {
  const store = createStore();
  store.judokas.push(
    person("H1", {
      prenom: "Hélène",
      nom: "Dupré",
      email: "h1@example.com",
      club_id: "NANTES",
      club_ids: ["NANTES"]
    })
  );
  const { admin } = createServices(store);
  const { candidates } = await admin.getClubCandidates(
    "admin@example.com",
    "REZE",
    "coach",
    "dupre"
  );
  assert.deepEqual(candidates, [
    { judokaId: "H1", fullName: "Hélène Dupré", meta: "Judo Club Nantes · h1@example.com" }
  ]);
  // Prénom et nom ensemble, dans n'importe quel ordre.
  assert.equal(
    (await admin.getClubCandidates("admin@example.com", "REZE", "coach", "helene dupre")).candidates
      .length,
    1
  );
  // Une seule lettre ne cherche rien.
  assert.deepEqual(
    (await admin.getClubCandidates("admin@example.com", "REZE", "coach", "d")).candidates,
    []
  );
  // Admin du club : l'admin déjà en place n'est pas proposé.
  const admins = await admin.getClubCandidates("admin@example.com", "NANTES", "admin", "test");
  assert.equal(
    admins.candidates.some((candidate) => candidate.judokaId === "CA1"),
    false
  );
});

test("CLUBADM-010 : un admin de club ne trouve que les personnes de ses clubs, et jamais pour nommer un admin", async () => {
  const { admin } = createServices();
  const { candidates } = await admin.getClubCandidates("ca@example.com", "NANTES", "coach", "test");
  // Judokas de Nantes avec e-mail, parent d'un judoka de Nantes ; C1 coache déjà Nantes, N2 n'a pas d'e-mail.
  assert.deepEqual(candidates.map((candidate) => candidate.judokaId).sort(), ["D1", "N1", "P1"]);
  assert.equal(
    candidates.find((candidate) => candidate.judokaId === "P1").meta,
    "Parent · p1@example.com"
  );
  await assert.rejects(
    () => admin.getClubCandidates("ca@example.com", "REZE", "coach", "test"),
    /hors de vos clubs/
  );
  await assert.rejects(
    () => admin.getClubCandidates("ca@example.com", "NANTES", "admin", "test"),
    /admin global/
  );
});

test("CLUBADM-010 : retirer un coach d'un club garde ses autres clubs coachés", async () => {
  const { admin, store } = createServices();
  const result = await admin.removeClubCoach("ca@example.com", "NANTES", "C1");
  assert.match(result.message, /retiré de ce club/);
  assert.deepEqual(
    store.calls.filter(([name]) => name === "replaceCoachClubs"),
    [["replaceCoachClubs", "C1", ["REZE"]]]
  );
  await assert.rejects(
    () => admin.removeClubCoach("ca@example.com", "REZE", "C2"),
    /hors de vos clubs/
  );
  await assert.rejects(
    () => admin.removeClubCoach("ca@example.com", "NANTES", "C2"),
    /ne coache pas ce club/
  );
  const last = await admin.removeClubCoach("admin@example.com", "REZE", "C2");
  assert.match(last.message, /ne coache plus aucun club/);
});

test("CLUBADM-001 : les droits de l'admin global restent hors de portée d'un admin de club", async () => {
  const { admin, clubs } = createServices();
  await assert.rejects(
    () => admin.grantAdminRole("ca@example.com", "n1@example.com"),
    /réservée aux admins/
  );
  await assert.rejects(() => admin.deleteUser("ca@example.com", "N1"), /réservée aux admins/);
  await assert.rejects(() => clubs.deleteClub("ca@example.com", "NANTES"), /admin global/);
  await assert.rejects(() => clubs.addClubAdmin("ca@example.com", "NANTES", "N1"), /admin global/);
  await assert.rejects(
    () => clubs.saveClub("ca@example.com", { name: "Nouveau club" }),
    /admin global/
  );
});

test("CLUBADM-003 : l'import d'un admin de club rattache chaque judoka à son club", async () => {
  const { admin, store } = createServices();
  const csv = [
    "prenom,nom,email,profiletype,club",
    "Lina,Nouvelle,,JUDOKA,",
    "Rémi,Rezéen,r1@example.com,JUDOKA,",
    "Sam,Ailleurs,,JUDOKA,Judo Club Rezé"
  ].join("\n");
  const result = await admin.importUsersCsv("ca@example.com", csv, 2026);
  assert.equal(result.imported, 1);
  assert.match(result.results[1].message, /hors de votre club/);
  assert.match(result.results[2].message, /Club de la ligne différent/);
  const lina = store.judokas.find((row) => row.id_judoka === "IMPORT1");
  assert.deepEqual(lina.club_ids, ["NANTES"]);
  assert.equal(store.judokas.find((row) => row.id_judoka === "R1").club_ids.join(), "REZE");
});

test("CLUBADM-003 : un admin de club n'importe que pour un club qu'il administre", async () => {
  const { admin } = createServices();
  await assert.rejects(
    () => admin.importUsersCsv("ca@example.com", "prenom,nom\nA,B", 2026, "REZE"),
    /clubs que vous administrez/
  );
});

test("CLUBADM-005 : l'admin du club voit et renomme son club seulement", async () => {
  const { clubs, store } = createServices();
  const management = await clubs.getClubsManagement("ca@example.com");
  assert.equal(management.isGlobalAdmin, false);
  assert.deepEqual(
    management.clubs.map((club) => club.clubId),
    ["NANTES"]
  );
  assert.deepEqual(
    management.coaches.map((coach) => coach.judokaId),
    ["C1"]
  );
  await clubs.saveClub("ca@example.com", { clubId: "NANTES", name: "JC Nantes" });
  await assert.rejects(
    () => clubs.saveClub("ca@example.com", { clubId: "REZE", name: "X" }),
    /hors de vos clubs/
  );
  assert.deepEqual(
    store.calls.filter(([name]) => name === "rename"),
    [["rename", "NANTES", "JC Nantes"]]
  );
});

test("CLUBADM-006 : l'admin du club ne change que ses clubs dans les clubs d'un judoka", async () => {
  const { clubs, store } = createServices();
  // D1 : Rezé principal, Nantes en second. L'admin de Nantes ne peut retirer que Nantes.
  await clubs.setJudokaClubs("ca@example.com", "D1", [], null);
  await clubs.setJudokaClubs("ca@example.com", "N1", ["NANTES", "REZE"], "REZE");
  await assert.rejects(
    () => clubs.setJudokaClubs("ca@example.com", "R1", ["NANTES"], "NANTES"),
    /hors de vos clubs/
  );
  assert.deepEqual(
    store.calls.filter(([name]) => name === "setClubs"),
    [
      ["setClubs", "D1", ["REZE"], "REZE"],
      ["setClubs", "N1", ["NANTES"], "NANTES"]
    ]
  );
});

test("CLUBADM-001 : l'admin global nomme et retire l'admin d'un club choisi par son nom", async () => {
  const { clubs, store } = createServices();
  await clubs.addClubAdmin("admin@example.com", "REZE", "P2");
  await assert.rejects(
    () => clubs.addClubAdmin("admin@example.com", "NANTES", "CA1"),
    /déjà ce club/
  );
  await assert.rejects(
    () => clubs.addClubAdmin("admin@example.com", "NANTES", "GHOST"),
    /introuvable/
  );
  await assert.rejects(
    () => clubs.addClubAdmin("admin@example.com", "NANTES", "N2"),
    /e-mail de connexion/
  );
  await clubs.removeClubAdmin("admin@example.com", "NANTES", "CA1");
  assert.deepEqual(
    store.calls.filter(([name]) => /ClubAdmin/.test(name)),
    [
      ["addClubAdmin", "P2", "REZE"],
      ["removeClubAdmin", "CA1", "NANTES"]
    ]
  );
  const management = await clubs.getClubsManagement("admin@example.com");
  assert.deepEqual(management.clubs.find((club) => club.clubId === "NANTES").adminIds, ["CA1"]);
  assert.deepEqual(
    management.clubAdmins.map((person) => person.judokaId),
    ["CA1"]
  );
});

test("CLUBADM-003 : un judoka sans club ou un homonyme d'un autre club n'est pas rattaché par l'import", async () => {
  const { admin, store } = createServices();
  const csv = [
    "prenom,nom,email,profiletype",
    "S1,Test,s1@example.com,JUDOKA",
    "R1,Test,,JUDOKA",
    "N2,Test,,JUDOKA"
  ].join("\n");
  const result = await admin.importUsersCsv("ca@example.com", csv, 2026);
  assert.match(result.results[0].message, /hors de votre club/);
  assert.match(result.results[1].message, /hors de votre club/);
  assert.equal(result.results[2].success, true);
  assert.deepEqual(store.judokas.find((row) => row.id_judoka === "S1").club_ids, []);
  assert.deepEqual(
    store.calls.filter(([name, id]) => name === "setClubs" && id !== "N2"),
    []
  );
});

test("CLUBADM-003 : un enfant n'est lié qu'à un parent connu du club ou créé par le même fichier", async () => {
  const { admin, store } = createServices();
  const csv = [
    "prenom,nom,email,profiletype,parentEmail",
    "Zoé,Ailleurs,,JUDOKA,p2@example.com",
    "Max,Frère,,JUDOKA,p1@example.com",
    "Nora,Nouvelle,nora.parent@example.com,PARENT,",
    "Tom,Nouvelle,,JUDOKA,nora.parent@example.com",
    "P2,Test,p2@example.com,PARENT,"
  ].join("\n");
  const result = await admin.importUsersCsv("ca@example.com", csv, 2026);
  assert.match(result.results[0].message, /pas encore connu de votre club/);
  assert.equal(result.results[1].success, true);
  assert.equal(result.results[2].success, true);
  assert.equal(result.results[3].success, true);
  assert.match(result.results[4].message, /hors de votre club/);
  const linkedParents = store.calls
    .filter(([name]) => name === "link")
    .map(([, link]) => link.id_parent);
  assert.ok(!linkedParents.includes("P2"));
  assert.ok(linkedParents.includes("P1"));
});

test("CLUBADM-008 : un admin de club ne crée jamais de seconde appartenance", async () => {
  const store = createStore();
  store.adminLinks.push({ id_admin: "CA1", id_club: "REZE" });
  const { clubs } = createServices(store);
  // N1 est à Nantes ; son admin, aussi admin de Rezé, ne peut pas l'inscrire en plus à Rezé.
  await assert.rejects(
    () => clubs.setJudokaClubs("ca@example.com", "N1", ["NANTES", "REZE"], "NANTES"),
    /demande du judoka/
  );
  // D1 : Rezé principal et Nantes en second ; retirer Rezé ferait de Nantes son club.
  await assert.rejects(
    () => clubs.setJudokaClubs("ca@example.com", "D1", ["NANTES"], "NANTES"),
    /admin global/
  );
});

test("CLUBADM-008 : l'admin global change le club d'un judoka, sans double appartenance", async () => {
  const { clubs, store } = createServices();
  await clubs.setJudokaClubs("admin@example.com", "N1", ["REZE"], "REZE");
  await assert.rejects(
    () => clubs.setJudokaClubs("admin@example.com", "R1", ["REZE", "NANTES"], "REZE"),
    /demande du judoka/
  );
  // Une double appartenance existante se retire.
  await clubs.setJudokaClubs("admin@example.com", "D1", ["REZE"], "REZE");
  assert.deepEqual(
    store.calls.filter(([name]) => name === "setClubs"),
    [
      ["setClubs", "N1", ["REZE"], "REZE"],
      ["setClubs", "D1", ["REZE"], "REZE"]
    ]
  );
});

test("CLUBADM-008 : l'import global fait coacher un club par un coach inscrit ailleurs, sans l'y inscrire", async () => {
  const { admin, store } = createServices();
  const csv = [
    "prenom,nom,email,profiletype,role,club",
    "D1,Test,d1@example.com,JUDOKA,COACH,Judo Club Nantes",
    "R1,Test,r1@example.com,JUDOKA,,Judo Club Nantes"
  ].join("\n");
  const result = await admin.importUsersCsv("admin@example.com", csv, 2026);
  assert.equal(result.results[0].success, true, result.results[0].message);
  assert.match(result.results[1].message, /déjà inscrit dans un autre club/);
  assert.deepEqual(
    store.calls.filter(([name]) => name === "setClubs"),
    []
  );
  assert.deepEqual(
    store.coachLinks.filter((link) => link.id_coach === "D1").map((link) => link.id_club),
    ["REZE", "NANTES"]
  );
});

test("CLUBADM-009 : un admin de club ne retire ni le rôle coach ni le club d'un admin global", async () => {
  const store = createStore();
  store.judokas.push(
    person("G1", {
      email: "g1@example.com",
      role: "COACH",
      is_admin: true,
      club_id: "NANTES",
      club_ids: ["NANTES"]
    })
  );
  store.coachLinks.push({ id_coach: "G1", id_club: "NANTES" });
  const { admin, clubs } = createServices(store);
  await assert.rejects(
    () => admin.removeClubCoach("ca@example.com", "NANTES", "G1"),
    /admin global/
  );
  await assert.rejects(
    () => clubs.setJudokaClubs("ca@example.com", "G1", [], null),
    /admin global/
  );
  assert.deepEqual(
    store.calls.filter(([name]) => name === "replaceCoachClubs" || name === "setClubs"),
    []
  );
  // L'admin global, lui, garde la main.
  await clubs.setJudokaClubs("admin@example.com", "G1", [], null);
  assert.deepEqual(
    store.calls.filter(([name]) => name === "setClubs"),
    [["setClubs", "G1", [], null]]
  );
});

test("COACH-ROLE : l'admin du club affecte comme coach un parent d'un judoka de son club", async () => {
  const { admin, store } = createServices();
  await admin.grantCoachRole("ca@example.com", "P1");
  assert.deepEqual(
    store.calls.filter(([name]) => name === "replaceCoachClubs"),
    [["replaceCoachClubs", "P1", ["NANTES"]]]
  );
  // Un parent sans enfant dans ses clubs reste hors de portée.
  await assert.rejects(() => admin.grantCoachRole("ca@example.com", "P2"), /hors de vos clubs/);
  await assert.rejects(
    () => admin.grantCoachRole("ca@example.com", "N1", "REZE"),
    /hors de vos clubs/
  );
});

// CLUBADM-008 : un pôle sans admin, que la famille peut demander comme deuxième structure.
function createMembershipServices() {
  const store = createStore();
  store.clubs.push({ id_club: "POLE", nom: "Pôle Espoir" });
  return createServices(store);
}

test("CLUBADM-008 : le parent demande une deuxième structure pour son enfant, puis l'annule", async () => {
  const { clubs, store } = createMembershipServices();
  const state = await clubs.getMembershipRequestState("p1@example.com", "N2");
  assert.equal(state.isFamily, true);
  assert.equal(state.canRequest, true);
  assert.deepEqual(
    state.clubOptions.map((club) => club.clubId),
    ["REZE", "POLE"]
  );
  const result = await clubs.requestClubMembership("p1@example.com", "N2", "POLE");
  assert.match(result.message, /Demande envoyée à Pôle Espoir/);
  assert.equal(store.requests[0].requested_by, "P1");
  const pending = await clubs.getMembershipRequestState("p1@example.com", "N2");
  assert.equal(pending.canRequest, false);
  assert.equal(pending.pending.clubName, "Pôle Espoir");
  await assert.rejects(
    () => clubs.requestClubMembership("p1@example.com", "N2", "REZE"),
    /déjà en attente/
  );
  await clubs.cancelClubMembershipRequest("p1@example.com", "N2");
  assert.equal(store.requests[0].status, "cancelled");
  assert.equal((await clubs.getMembershipRequestState("p1@example.com", "N2")).canRequest, true);
  // Aucun club n'a été ajouté par la demande elle-même.
  assert.deepEqual(
    store.calls.filter(([name]) => name === "setClubs"),
    []
  );
});

test("CLUBADM-008 : seuls le judoka et ses parents demandent ; jamais sans club ni au-delà de deux", async () => {
  const { clubs } = createMembershipServices();
  // Un coach ou un admin de club n'est pas de la famille.
  await assert.rejects(
    () => clubs.requestClubMembership("c1@example.com", "N1", "POLE"),
    /Seuls le judoka et ses parents/
  );
  await assert.rejects(
    () => clubs.requestClubMembership("ca@example.com", "N1", "POLE"),
    /Seuls le judoka et ses parents/
  );
  assert.equal((await clubs.getMembershipRequestState("c1@example.com", "N1")).isFamily, false);
  // Le judoka lui-même peut demander.
  await clubs.requestClubMembership("n1@example.com", "N1", "POLE");
  // Sans club : la première inscription reste à un admin.
  await assert.rejects(
    () => clubs.requestClubMembership("s1@example.com", "S1", "POLE"),
    /sans club est d'abord inscrit/
  );
  // Déjà deux structures (Rezé et Nantes).
  await assert.rejects(
    () => clubs.requestClubMembership("d1@example.com", "D1", "POLE"),
    /déjà rattaché à un autre club/
  );
  await assert.rejects(
    () => clubs.requestClubMembership("p2@example.com", "R1", "REZE"),
    /fait déjà partie de ce club/
  );
});

test("CLUBADM-008 : l'admin de la structure demandée accepte ; le club principal ne change pas", async () => {
  const { clubs, store } = createMembershipServices();
  await clubs.requestClubMembership("p2@example.com", "R1", "NANTES");
  // CA1 administre Nantes : il voit la demande, avec le club actuel et le parent demandeur.
  const { requests } = await clubs.getMembershipRequests("ca@example.com");
  assert.equal(requests.length, 1);
  assert.equal(requests[0].clubName, "Judo Club Nantes");
  assert.deepEqual(requests[0].currentClubNames, ["Judo Club Rezé"]);
  assert.equal(requests[0].requestedByName, "P2 Test");
  const result = await clubs.decideMembershipRequest("ca@example.com", requests[0].requestId, true);
  assert.match(result.message, /R1 Test rejoint Judo Club Nantes/);
  assert.deepEqual(
    store.calls.filter(([name]) => name === "setClubs"),
    [["setClubs", "R1", ["REZE", "NANTES"], "REZE"]]
  );
  await assert.rejects(
    () => clubs.decideMembershipRequest("ca@example.com", requests[0].requestId, false),
    /n'est plus en attente/
  );
});

test("CLUBADM-008 : un admin d'une autre structure ne décide pas ; l'admin global décide toutes les demandes", async () => {
  const { clubs, store } = createMembershipServices();
  await clubs.requestClubMembership("p1@example.com", "N2", "POLE");
  // CA1 administre Nantes, pas le pôle : la demande ne lui est ni montrée ni décidable.
  assert.deepEqual((await clubs.getMembershipRequests("ca@example.com")).requests, []);
  await assert.rejects(
    () => clubs.decideMembershipRequest("ca@example.com", "REQ1", true),
    /hors de vos clubs/
  );
  await assert.rejects(() => clubs.getMembershipRequests("p1@example.com"), /réservée aux admins/);
  const { requests } = await clubs.getMembershipRequests("admin@example.com");
  assert.equal(requests.length, 1);
  const result = await clubs.decideMembershipRequest("admin@example.com", "REQ1", false);
  assert.equal(result.message, "Demande refusée.");
  assert.deepEqual(
    store.calls.filter(([name]) => name === "setClubs"),
    []
  );
  const state = await clubs.getMembershipRequestState("p1@example.com", "N2");
  assert.equal(state.lastRefused.clubName, "Pôle Espoir");
  assert.equal(state.canRequest, true);
});

test("CLUBADM-008 : accepter revérifie la limite de deux structures", async () => {
  const { clubs, store } = createMembershipServices();
  await clubs.requestClubMembership("p2@example.com", "R1", "POLE");
  // Entre-temps, un admin a inscrit R1 dans un deuxième club.
  const r1 = store.judokas.find((row) => row.id_judoka === "R1");
  r1.club_ids = ["REZE", "NANTES"];
  await assert.rejects(
    () => clubs.decideMembershipRequest("admin@example.com", "REQ1", true),
    /déjà deux structures : refusez/
  );
  assert.equal(store.requests[0].status, "pending");
});
