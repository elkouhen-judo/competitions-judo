const test = require("node:test");
const assert = require("./helpers/relaxed-assert");

const permissions = require("../core/domain/access/permission-policy");
const { createJudoka, createManagedChild } = require("../core/domain/access/judoka");
const { createManagedJudokaScope } = require("../core/domain/access/managed-judoka-scope");
const {
  createCompetition,
  createPersistedCompetition
} = require("../core/domain/competitions/competition");
const { createClubCompetition } = require("../core/domain/competitions/club-competition");
const { updateCombat } = require("../core/domain/competitions/combat");
const createCombatsService = require("../core/services/combats.service");
const createClubCompetitionsService = require("../core/services/club-competitions.service");
const createCompetitionsService = require("../core/services/competitions.service");
const createCoachDashboardService = require("../core/services/coach-dashboard.service");
const createProfileService = require("../core/services/profile.service");
const createRegistrationService = require("../core/services/registration.service");
const createUserContextService = require("../core/services/user-context.service");
const createAdminService = require("../core/services/admin.service");
const { createEmail } = require("../core/domain/access/email");
const { createProfileType } = require("../core/domain/access/profile-type");
const {
  createHandedness,
  createWeightCategory,
  createYearInCategory
} = require("../core/domain/category-reference");
const { toCanonicalJudoka } = require("../core/services/domain-adapters");
const { normalizeLastName, normalizeEmail } = require("../core/shared/text");
const { buildJudokaProfileSnapshot } = require("../core/domain/season-statistics");
const { getCompetitionCategoryLabel } = require("../core/domain/competition-results");
const { getCurrentSeasonBounds, isDateWithinSeason } = require("../core/domain/season");

function buildTestJudokaIdGenerator() {
  let count = 0;
  return () => `JUDO_TEST_${(count += 1)}`;
}

const cleanText = (value) => String(value || "").trim();

test("combats service rejects a combat attached to another judoka competition", async () => {
  const inserted = [];
  const service = createCombatsService({
    combatsRepository: {
      insert: async (payload) => inserted.push(payload)
    },
    competitionsRepository: {
      getById: async () => ({
        id_competition: "COMP1",
        id_judoka: "OTHER",
        nom: "Tournoi",
        date: "2026-06-11",
        categorie_age: "Cadet"
      })
    },
    userContextService: {
      getDomainUserContext: async () => ({
        user: { id_judoka: "JUDO1", profile_type: "JUDOKA", role: "NORMAL" },
        domainUser: toCanonicalJudoka({
          id_judoka: "JUDO1",
          profile_type: "JUDOKA",
          role: "NORMAL"
        }),
        managedJudokaScope: createManagedJudokaScope([])
      })
    },
    assertCanManageCombatFor: permissions.assertCanManageCombatFor,
    createPersistedCompetition,
    updateCombat,
    buildCombatId: () => "CB1"
  });

  await assert.rejects(
    () =>
      service.methods.ajouterCombat("judoka@example.com", {
        id_competition: "COMP1",
        id_judoka: "JUDO1",
        resultat: "V",
        type_victoire: "Ippon"
      }),
    /judoka de la compétition/
  );
  assert.deepEqual(inserted, []);
});

test("coach creates a club competition with linked judoka participations", async () => {
  const insertedClubEvents = [];
  const insertedCompetitions = [];
  let insertManyCalls = 0;
  let competitionIdCounter = 0;
  const service = createClubCompetitionsService({
    clubCompetitionsRepository: {
      insert: async (event) => insertedClubEvents.push(event),
      getById: async () => null
    },
    competitionsRepository: {
      // ECRIT-3 : les participations partent en un seul envoi.
      insertMany: async (rows) => {
        insertManyCalls += 1;
        rows.forEach(({ competition, idCompetition }) =>
          insertedCompetitions.push([idCompetition, competition])
        );
        return rows.map(({ competition, idCompetition }) => ({
          id_competition: idCompetition,
          id_judoka: competition.ownerJudokaId,
          club_competition_id: competition.clubCompetitionId,
          nom: competition.name,
          date: competition.competitionDate
        }));
      },
      listByClubCompetition: async () => []
    },
    judokasRepository: {
      listByIds: async (ids) =>
        ids.map((id) => ({
          id_judoka: id,
          prenom: `P${id}`,
          nom: "TEST",
          categorie_age: "Minime",
          club_id: "NANTES",
          saison_inscription: 2026
        }))
    },
    userContextService: {
      getDomainUserContext: async () => ({
        user: { id_judoka: "COACH1", profile_type: "JUDOKA", role: "COACH" },
        domainUser: toCanonicalJudoka({
          id_judoka: "COACH1",
          profile_type: "JUDOKA",
          role: "COACH"
        }),
        managedJudokaScope: createManagedJudokaScope([]),
        coachClubIds: ["NANTES"]
      })
    },
    canManageClubCompetition: permissions.canManageClubCompetition,
    buildClubCompetitionId: () => "CLUB1",
    buildCompetitionId: () => `COMP${(competitionIdCounter += 1)}`,
    createClubCompetition,
    createCompetition
  });

  const result = await service.methods.saveClubCompetition("coach@example.com", {
    name: "Tournoi Nantes",
    competitionDate: "2026-06-14",
    ageCategory: "Minime",
    level: "Régional",
    participantJudokaIds: ["J1", "J2"]
  });

  assert.equal(result.clubCompetitionId, "CLUB1");
  assert.equal(insertedClubEvents.length, 1);
  assert.equal(insertManyCalls, 1);
  assert.equal(insertedCompetitions.length, 2);
  assert.deepEqual(
    insertedCompetitions.map((row) => row[0]),
    ["COMP1", "COMP2"]
  );
  // ECRIT-2 : l'écriture renvoie la compétition club et ses participations.
  assert.deepEqual(result.clubCompetition, {
    clubCompetitionId: "CLUB1",
    name: "Tournoi Nantes",
    competitionDate: "2026-06-14",
    clubId: "NANTES",
    responseDeadline: ""
  });
  assert.deepEqual(
    result.competitions.map((competition) => [
      competition.competitionId,
      competition.ownerJudokaId
    ]),
    [
      ["COMP1", "J1"],
      ["COMP2", "J2"]
    ]
  );
  assert.deepEqual(
    insertedCompetitions.map((row) => row[1].ownerJudokaId),
    ["J1", "J2"]
  );
  assert.deepEqual(
    insertedCompetitions.map((row) => row[1].ageCategory),
    ["Minime", "Minime"]
  );
  assert.deepEqual(
    insertedCompetitions.map((row) => row[1].weightCategory),
    ["", ""]
  );
  assert.deepEqual(
    insertedCompetitions.map((row) => row[1].level),
    ["Régional", "Régional"]
  );
});

test("editing a club competition resynchronizes existing linked participations", async () => {
  const calls = [];
  const service = createClubCompetitionsService({
    clubCompetitionsRepository: {
      getById: async () => ({ id_club_competition: "CLUB1", club_id: "NANTES" }),
      update: async (id, event) => calls.push(["updateClub", id, event])
    },
    competitionsRepository: {
      listByClubCompetition: async () => [
        {
          id_competition: "COMP1",
          id_judoka: "J1",
          club_competition_id: "CLUB1",
          nom: "Ancien tournoi",
          date: "2026-06-01",
          categorie_age: "Minime",
          categorie_poids: "-46kg",
          niveau: "Départemental",
          classement: "2e"
        }
      ],
      updateClubCompetitionFields: async (id, fields) => calls.push(["updateFields", id, fields]),
      update: async () => {
        throw new Error("Unexpected per-participation update");
      },
      insertMany: async (rows) => {
        calls.push(["insertMany", rows.length]);
        return [];
      }
    },
    judokasRepository: {
      listByIds: async (ids) =>
        ids.map((id) => ({
          id_judoka: id,
          prenom: `P${id}`,
          nom: "TEST",
          categorie_age: "Minime",
          club_id: "NANTES",
          saison_inscription: 2026
        }))
    },
    userContextService: {
      getDomainUserContext: async () => ({
        user: { id_judoka: "COACH1", profile_type: "JUDOKA", role: "COACH" },
        domainUser: toCanonicalJudoka({
          id_judoka: "COACH1",
          profile_type: "JUDOKA",
          role: "COACH"
        }),
        managedJudokaScope: createManagedJudokaScope([]),
        coachClubIds: ["NANTES"]
      })
    },
    canManageClubCompetition: permissions.canManageClubCompetition,
    buildClubCompetitionId: () => "CLUB1",
    buildCompetitionId: () => "COMP_NEW",
    createClubCompetition,
    createCompetition
  });

  const result = await service.methods.saveClubCompetition("coach@example.com", {
    clubCompetitionId: "CLUB1",
    name: "Tournoi Nantes",
    competitionDate: "2026-06-14",
    ageCategory: "Minime",
    level: "National",
    participantJudokaIds: ["J1"]
  });

  assert.equal(result.success, true);
  assert.deepEqual(calls[0], [
    "updateClub",
    "CLUB1",
    {
      clubCompetitionId: "CLUB1",
      name: "Tournoi Nantes",
      competitionDate: "2026-06-14",
      ageCategory: "Minime",
      level: "National",
      clubId: "NANTES",
      participantJudokaIds: ["J1"],
      place: "",
      responseDeadline: "",
      convocationMessage: ""
    }
  ]);
  // ECRIT-3 : une seule requête, filtrée sur la compétition club, propage les champs hérités.
  // Elle n'écrit ni la catégorie de poids ni le classement, qui restent ceux de la participation.
  assert.deepEqual(calls[1], [
    "updateFields",
    "CLUB1",
    {
      name: "Tournoi Nantes",
      competitionDate: "2026-06-14",
      ageCategory: "Minime",
      level: "National"
    }
  ]);
  assert.deepEqual(calls[2], ["insertMany", 0]);
  assert.equal(calls.length, 3);
  assert.equal(result.competitions.length, 1);
  const [participation] = result.competitions;
  assert.equal(participation.competitionId, "COMP1");
  assert.equal(participation.clubCompetitionId, "CLUB1");
  assert.equal(participation.ownerJudokaId, "J1");
  assert.equal(participation.name, "Tournoi Nantes");
  assert.equal(participation.competitionDate, "2026-06-14");
  assert.equal(participation.ageCategory, "Minime");
  assert.equal(participation.weightCategory, "-46kg");
  assert.equal(participation.level, "National");
  assert.equal(participation.result, "2e");
});

test("admin cannot create a club competition", async () => {
  const service = createClubCompetitionsService({
    clubCompetitionsRepository: {
      insert: async () => {
        throw new Error("Unexpected insert");
      },
      getById: async () => null
    },
    competitionsRepository: {
      insert: async () => {
        throw new Error("Unexpected insert");
      },
      listByClubCompetition: async () => []
    },
    judokasRepository: {
      listByIds: async () => []
    },
    userContextService: {
      getDomainUserContext: async () => ({
        user: { id_judoka: "ADMIN1", profile_type: "JUDOKA", role: "ADMIN" },
        domainUser: toCanonicalJudoka({
          id_judoka: "ADMIN1",
          profile_type: "JUDOKA",
          role: "ADMIN"
        }),
        managedJudokaScope: createManagedJudokaScope([]),
        coachClubIds: ["NANTES"]
      })
    },
    canManageClubCompetition: permissions.canManageClubCompetition,
    buildClubCompetitionId: () => "CLUB1",
    buildCompetitionId: () => "COMP1",
    createClubCompetition,
    createCompetition
  });

  await assert.rejects(
    () =>
      service.methods.saveClubCompetition("admin@example.com", {
        name: "Tournoi Nantes",
        competitionDate: "2026-06-14",
        ageCategory: "Minime",
        level: "Régional",
        participantJudokaIds: ["J1"]
      }),
    /réservée aux coachs/
  );
});

test("coach cannot add a judoka outside the club competition age category", async () => {
  const service = createClubCompetitionsService({
    clubCompetitionsRepository: {
      insert: async () => {
        throw new Error("Unexpected insert");
      },
      getById: async () => null
    },
    competitionsRepository: {
      insert: async () => {
        throw new Error("Unexpected insert");
      },
      listByClubCompetition: async () => []
    },
    judokasRepository: {
      listByIds: async (ids) =>
        ids.map((id) => ({
          id_judoka: id,
          prenom: `P${id}`,
          nom: "TEST",
          categorie_age: id === "J1" ? "Minime" : "Cadet",
          club_id: "NANTES",
          saison_inscription: 2026
        }))
    },
    userContextService: {
      getDomainUserContext: async () => ({
        user: { id_judoka: "COACH1", profile_type: "JUDOKA", role: "COACH" },
        domainUser: toCanonicalJudoka({
          id_judoka: "COACH1",
          profile_type: "JUDOKA",
          role: "COACH"
        }),
        managedJudokaScope: createManagedJudokaScope([]),
        coachClubIds: ["NANTES"]
      })
    },
    canManageClubCompetition: permissions.canManageClubCompetition,
    buildClubCompetitionId: () => "CLUB1",
    buildCompetitionId: () => "COMP1",
    createClubCompetition,
    createCompetition
  });

  await assert.rejects(
    () =>
      service.methods.saveClubCompetition("coach@example.com", {
        name: "Tournoi Nantes",
        competitionDate: "2026-06-14",
        ageCategory: "Minime",
        level: "Régional",
        participantJudokaIds: ["J1", "J2"]
      }),
    /catégorie d'âge/
  );
});

test("detaching a participant from a club competition that has not started yet deletes the individual competition", async () => {
  const calls = [];
  const service = createClubCompetitionsService({
    clubCompetitionsRepository: {
      getById: async () => ({
        id_club_competition: "CLUB1",
        nom: "Tournoi",
        date: "2026-06-14",
        club_id: "NANTES"
      })
    },
    competitionsRepository: {
      getById: async () => ({
        id_competition: "COMP1",
        id_judoka: "J1",
        club_competition_id: "CLUB1",
        nom: "Tournoi",
        date: "2026-06-14"
      }),
      remove: async (id) => calls.push(["remove", id])
    },
    userContextService: {
      getDomainUserContext: async () => ({
        user: { id_judoka: "COACH1", profile_type: "JUDOKA", role: "COACH" },
        domainUser: toCanonicalJudoka({
          id_judoka: "COACH1",
          profile_type: "JUDOKA",
          role: "COACH"
        }),
        managedJudokaScope: createManagedJudokaScope([]),
        coachClubIds: ["NANTES"]
      })
    },
    canManageClubCompetition: permissions.canManageClubCompetition,
    getCurrentDate: () => "2026-06-01"
  });

  const result = await service.methods.detachClubCompetitionParticipant(
    "coach@example.com",
    "CLUB1",
    "COMP1"
  );

  assert.deepEqual(calls, [["remove", "COMP1"]]);
  assert.match(result.message, /n'a pas encore eu lieu/);
});

test("editing a finished club competition still allows adding participants (late entry)", async () => {
  const calls = [];
  const service = createClubCompetitionsService({
    clubCompetitionsRepository: {
      getById: async () => ({ id_club_competition: "CLUB1", club_id: "NANTES" }),
      update: async (id, event) => calls.push(["updateClub", id, event])
    },
    competitionsRepository: {
      listByClubCompetition: async () => [
        {
          id_competition: "COMP1",
          id_judoka: "J1",
          club_competition_id: "CLUB1",
          nom: "Tournoi Nantes",
          date: "2026-06-14",
          categorie_age: "Minime",
          niveau: "National",
          classement: ""
        }
      ],
      updateClubCompetitionFields: async (id, fields) => calls.push(["updateFields", id, fields]),
      insertMany: async (rows) => {
        rows.forEach(({ competition, idCompetition }) =>
          calls.push(["insertCompetition", idCompetition, competition])
        );
        return [];
      }
    },
    judokasRepository: {
      listByIds: async (ids) =>
        ids.map((id) => ({
          id_judoka: id,
          prenom: `P${id}`,
          nom: "TEST",
          categorie_age: "Minime",
          club_id: "NANTES",
          saison_inscription: 2026
        }))
    },
    userContextService: {
      getDomainUserContext: async () => ({
        user: { id_judoka: "COACH1", profile_type: "JUDOKA", role: "COACH" },
        domainUser: toCanonicalJudoka({
          id_judoka: "COACH1",
          profile_type: "JUDOKA",
          role: "COACH"
        }),
        managedJudokaScope: createManagedJudokaScope([]),
        coachClubIds: ["NANTES"]
      })
    },
    canManageClubCompetition: permissions.canManageClubCompetition,
    buildClubCompetitionId: () => "CLUB1",
    buildCompetitionId: () => "COMP_NEW",
    createClubCompetition,
    createCompetition,
    getCurrentDate: () => "2026-06-20"
  });

  await service.methods.saveClubCompetition("coach@example.com", {
    clubCompetitionId: "CLUB1",
    name: "Tournoi Nantes",
    competitionDate: "2026-06-14",
    ageCategory: "Minime",
    level: "National",
    participantJudokaIds: ["J2"]
  });
  const inserted = calls.filter(([kind]) => kind === "insertCompetition");
  assert.equal(inserted.length, 1);
  assert.equal(inserted[0][2].ownerJudokaId, "J2");
});

test("finished club competition blocks detaching a participant with combats", async () => {
  const calls = [];
  const service = createClubCompetitionsService({
    clubCompetitionsRepository: {
      getById: async () => ({
        id_club_competition: "CLUB1",
        nom: "Tournoi",
        date: "2026-06-14",
        club_id: "NANTES"
      })
    },
    competitionsRepository: {
      getById: async () => ({
        id_competition: "COMP2",
        id_judoka: "J2",
        club_competition_id: "CLUB1",
        nom: "Tournoi",
        date: "2026-06-14"
      }),
      remove: async (id) => calls.push(["remove", id])
    },
    combatsRepository: {
      listByCompetitionIds: async () => [{ id_combat: "K1", id_competition: "COMP2" }]
    },
    userContextService: {
      getDomainUserContext: async () => ({
        user: { id_judoka: "COACH1", profile_type: "JUDOKA", role: "COACH" },
        domainUser: toCanonicalJudoka({
          id_judoka: "COACH1",
          profile_type: "JUDOKA",
          role: "COACH"
        }),
        managedJudokaScope: createManagedJudokaScope([]),
        coachClubIds: ["NANTES"]
      })
    },
    canManageClubCompetition: permissions.canManageClubCompetition,
    getCurrentDate: () => "2026-06-14"
  });

  await assert.rejects(
    () => service.methods.detachClubCompetitionParticipant("coach@example.com", "CLUB1", "COMP2"),
    /ne peut pas être retiré/
  );
  assert.deepEqual(calls, []);
});

test("finished club competition allows detaching an empty participation", async () => {
  const calls = [];
  const service = createClubCompetitionsService({
    clubCompetitionsRepository: {
      getById: async () => ({
        id_club_competition: "CLUB1",
        nom: "Tournoi",
        date: "2026-06-14",
        club_id: "NANTES"
      })
    },
    competitionsRepository: {
      getById: async () => ({
        id_competition: "COMP2",
        id_judoka: "J2",
        club_competition_id: "CLUB1",
        nom: "Tournoi",
        date: "2026-06-14"
      }),
      remove: async (id) => calls.push(["remove", id])
    },
    combatsRepository: {
      listByCompetitionIds: async () => []
    },
    userContextService: {
      getDomainUserContext: async () => ({
        user: { id_judoka: "COACH1", profile_type: "JUDOKA", role: "COACH" },
        domainUser: toCanonicalJudoka({
          id_judoka: "COACH1",
          profile_type: "JUDOKA",
          role: "COACH"
        }),
        managedJudokaScope: createManagedJudokaScope([]),
        coachClubIds: ["NANTES"]
      })
    },
    canManageClubCompetition: permissions.canManageClubCompetition,
    getCurrentDate: () => "2026-06-14"
  });

  const result = await service.methods.detachClubCompetitionParticipant(
    "coach@example.com",
    "CLUB1",
    "COMP2"
  );
  assert.deepEqual(calls, [["remove", "COMP2"]]);
  assert.match(result.message, /sans combat ni classement/);
});

test("deleting a club competition detaches linked individual competitions", async () => {
  const calls = [];
  const service = createClubCompetitionsService({
    clubCompetitionsRepository: {
      getById: async () => ({
        id_club_competition: "CLUB1",
        nom: "Tournoi",
        date: "2026-06-14",
        club_id: "NANTES"
      }),
      remove: async (id) => calls.push(["removeClub", id])
    },
    competitionsRepository: {
      // ECRIT-3 : toutes les participations sont détachées en une requête.
      detachAllFromClubCompetition: async (id) => calls.push(["detachAll", id])
    },
    userContextService: {
      getDomainUserContext: async () => ({
        user: { id_judoka: "COACH1", profile_type: "JUDOKA", role: "COACH" },
        domainUser: toCanonicalJudoka({
          id_judoka: "COACH1",
          profile_type: "JUDOKA",
          role: "COACH"
        }),
        managedJudokaScope: createManagedJudokaScope([]),
        coachClubIds: ["NANTES"]
      })
    },
    canManageClubCompetition: permissions.canManageClubCompetition
  });

  const result = await service.methods.deleteClubCompetition("coach@example.com", "CLUB1");

  assert.deepEqual(calls, [
    ["detachAll", "CLUB1"],
    ["removeClub", "CLUB1"]
  ]);
  assert.match(result.message, /sans supprimer les compétitions et combats/);
});

test("getCoachDashboard rejects an admin requester", async () => {
  const { service } = createTestCoachDashboardService({
    getDomainUserContext: domainContextFor("ADMIN1", "ADMIN")
  });

  await assert.rejects(
    () => service.methods.getCoachDashboard("admin@example.com", {}),
    /réservé aux coachs/
  );
});

function createTestCompetitionsService({
  competitionsByCompetitionId = {},
  combatsByCompetitionId = {},
  combatScoresByCombatId = {},
  getDomainUserContext
} = {}) {
  const calls = {
    inserted: [],
    updated: [],
    updatedResult: [],
    coachReview: [],
    removed: [],
    combatReads: [],
    suggestionReads: []
  };

  const service = createCompetitionsService({
    combatsRepository: {
      // DETAIL-1 : les combats d'une compétition se lisent avec leurs points, en une requête.
      listByCompetitionWithScores: async (id) => {
        calls.combatReads.push(id);
        return (combatsByCompetitionId[id] || []).map((combat) => ({
          ...combat,
          combat_scores: combatScoresByCombatId[combat.id_combat] || []
        }));
      },
      // DETAIL-2 : adversaires et techniques d'un judoka, pour les suggestions de saisie.
      listSuggestionsByJudoka: async (judokaId) => {
        calls.suggestionReads.push(judokaId);
        return Object.values(combatsByCompetitionId)
          .flat()
          .filter((combat) => String(combat.id_judoka) === String(judokaId))
          .map((combat) => ({
            adversaire: combat.adversaire,
            garde_adversaire: combat.garde_adversaire,
            combat_scores: combatScoresByCombatId[combat.id_combat] || []
          }));
      }
    },
    competitionsRepository: {
      getById: async (id) => competitionsByCompetitionId[id] || null,
      existsForJudoka: async (idJudoka, name, competitionDate, excludedCompetitionId) =>
        Object.values(competitionsByCompetitionId).find(
          (competition) =>
            String(competition.id_judoka) === String(idJudoka) &&
            String(competition.nom || "") === String(name || "") &&
            String(competition.date || "") === String(competitionDate || "") &&
            String(competition.id_competition || "") !== String(excludedCompetitionId || "")
        ) || null,
      insert: async (draft, idCompetition) => {
        calls.inserted.push({ draft, idCompetition });
        const row = { ...draft, competitionId: idCompetition };
        competitionsByCompetitionId[idCompetition] = row;
        return row;
      },
      update: async (idCompetition, draft) => {
        calls.updated.push({ idCompetition, draft });
        return {
          ...competitionsByCompetitionId[idCompetition],
          nom: draft.name,
          date: draft.competitionDate
        };
      },
      updateResult: async (idCompetition, finalization) => {
        calls.updatedResult.push({ idCompetition, finalization });
        return { ...competitionsByCompetitionId[idCompetition], classement: finalization.result };
      },
      updateCoachReview: async (idCompetition, review) => {
        calls.coachReview.push({ idCompetition, review });
        return null;
      },
      remove: async (idCompetition) => calls.removed.push(idCompetition)
    },
    userContextService: { getDomainUserContext },
    normalizeLastName,
    canManageCombatFor: permissions.canManageCombatFor,
    canManageCompetition: permissions.canManageCompetition,
    assertCanAccessCompetition: permissions.assertCanAccessCompetition,
    assertCanManageCompetition: permissions.assertCanManageCompetition,
    resolveJudokaDataAccess: permissions.resolveJudokaDataAccess,
    resolveCompetitionOwnerId: permissions.resolveCompetitionOwnerId,
    buildCompetitionId: () => "COMP_NEW",
    createCompetition,
    createPersistedCompetition
  });

  return { service, calls };
}

function domainContextFor(idJudoka, role, extras = {}) {
  return async () => ({
    judokas: extras.judokas || [],
    domainUser:
      extras.domainUser || toCanonicalJudoka({ id_judoka: idJudoka, profile_type: "JUDOKA", role }),
    managedJudokaScope: extras.managedJudokaScope || createManagedJudokaScope([])
  });
}

test("MULTI-4 : saveCompetition ne crée plus de compétition, seul le coach en crée depuis une compétition club", async () => {
  const { service, calls } = createTestCompetitionsService({
    getDomainUserContext: domainContextFor("JUDO1", "NORMAL")
  });

  await assert.rejects(
    () =>
      service.methods.saveCompetition("judoka@example.com", {
        name: "Tournoi Nantes",
        competitionDate: "2026-06-14",
        ageCategory: "Cadet"
      }),
    /Seul le coach crée une compétition/
  );
  assert.equal(calls.inserted.length, 0);
});

test("saveCompetition lets the owner edit their own competition", async () => {
  const { service, calls } = createTestCompetitionsService({
    competitionsByCompetitionId: {
      COMP1: {
        id_competition: "COMP1",
        id_judoka: "JUDO1",
        nom: "Tournoi",
        date: "2026-06-14",
        categorie_age: "Cadet"
      }
    },
    getDomainUserContext: domainContextFor("JUDO1", "NORMAL")
  });

  const result = await service.methods.saveCompetition("judoka@example.com", {
    competitionId: "COMP1",
    name: "Tournoi Nantes 2",
    competitionDate: "2026-06-15",
    ageCategory: "Cadet"
  });

  assert.equal(result.success, true);
  assert.equal(result.message, "Compétition modifiée.");
  assert.equal(calls.updated.length, 1);
  assert.equal(calls.updated[0].idCompetition, "COMP1");
  assert.equal(calls.updated[0].draft.name, "Tournoi Nantes 2");
  assert.equal(result.competition.competitionId, "COMP1");
  assert.equal(result.competition.name, "Tournoi Nantes 2");
  assert.equal(result.competition.competitionDate, "2026-06-15");
});

test("saveCompetition preserves club-inherited fields on a linked participant competition", async () => {
  const { service, calls } = createTestCompetitionsService({
    competitionsByCompetitionId: {
      COMP1: {
        id_competition: "COMP1",
        id_judoka: "JUDO1",
        club_competition_id: "CLUB1",
        nom: "Tournoi club",
        date: "2026-06-14",
        categorie_age: "Cadet",
        categorie_poids: "",
        niveau: "Régional",
        classement: ""
      }
    },
    getDomainUserContext: domainContextFor("JUDO1", "NORMAL")
  });

  const result = await service.methods.saveCompetition("judoka@example.com", {
    competitionId: "COMP1",
    name: "Nom modifié côté judoka",
    competitionDate: "2026-06-20",
    ageCategory: "Junior",
    weightCategory: "-60kg",
    level: "National"
  });

  assert.equal(result.success, true);
  assert.equal(calls.updated.length, 1);
  assert.equal(calls.updated[0].draft.name, "Tournoi club");
  assert.equal(calls.updated[0].draft.competitionDate, "2026-06-14");
  assert.equal(calls.updated[0].draft.ageCategory, "Cadet");
  assert.equal(calls.updated[0].draft.weightCategory, "-60kg");
  assert.equal(calls.updated[0].draft.level, "Régional");
  assert.equal(calls.updated[0].draft.clubCompetitionId, "CLUB1");
});

test("saveCompetition lets the owner add age and weight categories to a legacy competition", async () => {
  const { service, calls } = createTestCompetitionsService({
    competitionsByCompetitionId: {
      COMP1: {
        id_competition: "COMP1",
        id_judoka: "JUDO1",
        nom: "Tournoi",
        date: "2026-06-14",
        categorie_age: "",
        categorie_poids: ""
      }
    },
    getDomainUserContext: domainContextFor("JUDO1", "NORMAL")
  });

  const result = await service.methods.saveCompetition("judoka@example.com", {
    competitionId: "COMP1",
    name: "Tournoi Nantes 2",
    competitionDate: "2026-06-15",
    ageCategory: "Cadet",
    weightCategory: "-50kg"
  });

  assert.equal(result.success, true);
  assert.equal(result.message, "Compétition modifiée.");
  assert.equal(calls.updated.length, 1);
  assert.equal(calls.updated[0].idCompetition, "COMP1");
  assert.equal(calls.updated[0].draft.ageCategory, "Cadet");
  assert.equal(calls.updated[0].draft.weightCategory, "-50kg");
});

test("saveCompetition rejects editing a competition owned by another judoka", async () => {
  const { service } = createTestCompetitionsService({
    competitionsByCompetitionId: {
      COMP1: { id_competition: "COMP1", id_judoka: "OTHER", nom: "Tournoi", date: "2026-06-14" }
    },
    getDomainUserContext: domainContextFor("JUDO1", "NORMAL")
  });

  await assert.rejects(
    () =>
      service.methods.saveCompetition("judoka@example.com", {
        competitionId: "COMP1",
        name: "Tournoi Nantes 2",
        competitionDate: "2026-06-15"
      }),
    /Modification de cette compétition non autorisée/
  );
});

test("saveCompetition rejects renaming a detached competition into a duplicate for the same judoka", async () => {
  // COMP-018 : une participation détachée d'une compétition club supprimée redevient individuelle.
  const { service } = createTestCompetitionsService({
    competitionsByCompetitionId: {
      COMP1: {
        id_competition: "COMP1",
        id_judoka: "JUDO1",
        nom: "Tournoi Nantes",
        date: "2026-06-14",
        categorie_age: "Cadet",
        club_competition_id: null
      },
      COMP2: {
        id_competition: "COMP2",
        id_judoka: "JUDO1",
        nom: "Tournoi Rennes",
        date: "2026-06-14",
        categorie_age: "Cadet",
        club_competition_id: null
      }
    },
    getDomainUserContext: domainContextFor("JUDO1", "NORMAL")
  });

  await assert.rejects(
    () =>
      service.methods.saveCompetition("judoka@example.com", {
        competitionId: "COMP2",
        name: "Tournoi Nantes",
        competitionDate: "2026-06-14",
        ageCategory: "Cadet"
      }),
    /déjà une compétition individuelle/
  );
});

test("finalizeCompetition records the final ranking for the competition owner", async () => {
  const { service, calls } = createTestCompetitionsService({
    competitionsByCompetitionId: {
      COMP1: {
        id_competition: "COMP1",
        id_judoka: "JUDO1",
        nom: "Tournoi",
        date: "2026-06-14",
        categorie_age: "Cadet"
      }
    },
    getDomainUserContext: domainContextFor("JUDO1", "NORMAL")
  });

  const result = await service.methods.finalizeCompetition("judoka@example.com", "COMP1", "1er");

  assert.equal(result.success, true);
  assert.deepEqual(calls.updatedResult, [
    {
      idCompetition: "COMP1",
      finalization: { competitionId: "COMP1", ownerJudokaId: "JUDO1", result: "1er" }
    }
  ]);
  assert.equal(result.message, "Classement enregistré.");
  assert.equal(result.competition.competitionId, "COMP1");
  assert.equal(result.competition.result, "1er");
});

test("finalizeCompetition requires a competition id", async () => {
  const { service } = createTestCompetitionsService({
    getDomainUserContext: domainContextFor("JUDO1", "NORMAL")
  });

  await assert.rejects(
    () => service.methods.finalizeCompetition("judoka@example.com", "", "1er"),
    /Compétition obligatoire/
  );
});

test("finalizeCompetition rejects an admin requester", async () => {
  const { service } = createTestCompetitionsService({
    competitionsByCompetitionId: {
      COMP1: {
        id_competition: "COMP1",
        id_judoka: "JUDO1",
        nom: "Tournoi",
        date: "2026-06-14",
        categorie_age: "Cadet"
      }
    },
    getDomainUserContext: domainContextFor("ADMIN1", "ADMIN")
  });

  await assert.rejects(
    () => service.methods.finalizeCompetition("admin@example.com", "COMP1", "1er"),
    /Finalisation de cette compétition non autorisée/
  );
});

test("saveCoachReview lets a coach record a review", async () => {
  const { service, calls } = createTestCompetitionsService({
    competitionsByCompetitionId: {
      COMP1: { id_competition: "COMP1", id_judoka: "JUDO1", nom: "Tournoi", date: "2026-06-14" }
    },
    getDomainUserContext: domainContextFor("COACH1", "COACH")
  });

  const result = await service.methods.saveCoachReview(
    "coach@example.com",
    "COMP1",
    "Bonne attitude, à retravailler au sol"
  );

  assert.equal(result.success, true);
  assert.deepEqual(calls.coachReview, [
    { idCompetition: "COMP1", review: "Bonne attitude, à retravailler au sol" }
  ]);
  // Aucune gestion d'objectif.
  assert.equal("saveCoachObjective" in service.methods, false);
});

test("saveCoachReview rejects a normal judoka", async () => {
  const { service } = createTestCompetitionsService({
    competitionsByCompetitionId: {
      COMP1: {
        id_competition: "COMP1",
        id_judoka: "JUDO1",
        nom: "Tournoi",
        date: "2026-06-14",
        categorie_age: "Cadet"
      }
    },
    getDomainUserContext: domainContextFor("JUDO1", "NORMAL")
  });

  await assert.rejects(
    () => service.methods.saveCoachReview("judoka@example.com", "COMP1", "Bilan"),
    /Seul un coach/
  );
});

test("saveCoachReview rejects an admin", async () => {
  const { service } = createTestCompetitionsService({
    competitionsByCompetitionId: {
      COMP1: {
        id_competition: "COMP1",
        id_judoka: "JUDO1",
        nom: "Tournoi",
        date: "2026-06-14",
        categorie_age: "Cadet"
      }
    },
    getDomainUserContext: domainContextFor("ADMIN1", "ADMIN")
  });

  await assert.rejects(
    () => service.methods.saveCoachReview("admin@example.com", "COMP1", "Bilan"),
    /Seul un coach/
  );
});

// Le compte et ses liens, tels que `getIdentity` les renvoie, déduits d'un contexte de test.
function identityFromContext(context) {
  const domainUser = context.domainUser || {};
  return {
    user: context.user || {
      id_judoka: domainUser.judokaId,
      profile_type: domainUser.profileType,
      role: domainUser.accessRole
    },
    coachClubIds: context.coachClubIds || [],
    childJudokaIds: []
  };
}

function createTestCoachDashboardService({
  competitionRows = [],
  combatsByCompetitionId = {},
  combatScoresByCombatId = {},
  getCurrentDate,
  judokaRows = [],
  getDomainUserContext
} = {}) {
  const calls = { scopes: [], combatBatches: [] };
  // Par défaut, tous les judokas des jeux de données appartiennent aux clubs du coach.
  // MULTI-5 : seuls les judokas des clubs du coach comptent ; un judoka sans club y est rangé.
  const getContext = async (email) => {
    const context = await getDomainUserContext(email);
    const coachClubIds =
      context.coachClubIds && context.coachClubIds.length ? context.coachClubIds : ["NANTES"];
    const ownerRows = competitionRows.map((row) => ({ id_judoka: row.id_judoka }));
    const judokas = (
      context.judokas && context.judokas.length ? context.judokas : [...judokaRows, ...ownerRows]
    ).map((judoka) => (judoka.club_id ? judoka : { ...judoka, club_id: coachClubIds[0] }));
    return { ...context, coachClubIds, judokas };
  };
  const inScope = (scope) =>
    competitionRows.filter(
      (row) =>
        (!scope.dateFrom || String(row.date || "") >= scope.dateFrom) &&
        (!scope.dateTo || String(row.date || "") <= scope.dateTo) &&
        (!scope.ageCategory || String(row.categorie_age || "") === scope.ageCategory)
    );
  const withScores = (ids) =>
    ids.flatMap((id) =>
      (combatsByCompetitionId[id] || []).map((combat) => ({
        ...combat,
        combat_scores: combatScoresByCombatId[combat.id_combat] || []
      }))
    );
  const service = createCoachDashboardService({
    combatsRepository: {
      // STAT-17 : compétitions du périmètre, combats des compétitions choisies et points, en un appel.
      listCoachDashboardData: async (scope, competitionIds) => {
        calls.scopes.push(scope);
        // MULTI-4 : la fonction SQL dit le club de chaque participation.
        const competitions = inScope(scope).map((row) => ({ stats_club_id: "NANTES", ...row }));
        const ids = competitions
          .map((row) => row.id_competition)
          .filter((id) => !competitionIds.length || competitionIds.includes(id));
        calls.combatBatches.push(ids);
        return { competitions, combats: withScores(ids) };
      },
      // COACH-2 : les combats se lisent par lots, avec leurs points.
      listByCompetitionIdsWithScores: async (ids) => {
        calls.combatBatches.push(ids);
        return ids.flatMap((id) =>
          (combatsByCompetitionId[id] || []).map((combat) => ({
            ...combat,
            combat_scores: combatScoresByCombatId[combat.id_combat] || []
          }))
        );
      }
    },
    competitionsRepository: {
      // COACH-1 : le périmètre et les filtres partent dans la requête.
      listInScope: async (scope) => {
        calls.scopes.push(scope);
        return competitionRows.filter(
          (row) =>
            (!scope.dateFrom || String(row.date || "") >= scope.dateFrom) &&
            (!scope.dateTo || String(row.date || "") <= scope.dateTo) &&
            (!scope.ageCategory || String(row.categorie_age || "") === scope.ageCategory)
        );
      }
    },
    getCurrentDate,
    userContextService: {
      getIdentity: async (email) => identityFromContext(await getContext(email)),
      getDomainUserContext: getContext
    }
  });

  return { service, calls };
}

test("STAT-23 : getCoachDashboard compare avec la même fenêtre un an plus tôt, en une lecture", async () => {
  const fight = (id, judoka, competition, resultat) => ({
    id_combat: id,
    id_judoka: judoka,
    id_competition: competition,
    resultat
  });
  const competitionRows = [
    {
      id_competition: "OLD1",
      id_judoka: "J1",
      date: "2025-10-05",
      niveau: "Régional",
      classement: "3e"
    },
    {
      id_competition: "OLD2",
      id_judoka: "J2",
      date: "2025-10-05",
      niveau: "Régional",
      classement: ""
    },
    // Entre les deux fenêtres : ni dans l'une, ni dans l'autre.
    {
      id_competition: "GAP",
      id_judoka: "J1",
      date: "2026-02-01",
      niveau: "Régional",
      classement: "1er"
    },
    {
      id_competition: "NEW1",
      id_judoka: "J1",
      date: "2026-10-04",
      niveau: "Régional",
      classement: "1er"
    },
    {
      id_competition: "NEW2",
      id_judoka: "J2",
      date: "2026-10-04",
      niveau: "Régional",
      classement: "2e"
    }
  ];
  const { service, calls } = createTestCoachDashboardService({
    competitionRows,
    combatsByCompetitionId: {
      OLD1: [fight("O1", "J1", "OLD1", "Victoire")],
      OLD2: [fight("O2", "J2", "OLD2", "Défaite")],
      GAP: [fight("G1", "J1", "GAP", "Victoire")],
      NEW1: [fight("N1", "J1", "NEW1", "Victoire"), fight("N2", "J1", "NEW1", "Victoire")],
      NEW2: [fight("N3", "J2", "NEW2", "Victoire")]
    },
    getCurrentDate: () => "2026-11-13",
    getDomainUserContext: domainContextFor("COACH1", "COACH")
  });

  const result = await service.methods.getCoachDashboard("coach@example.com", {
    dateFrom: "2026-09-01",
    dateTo: "2026-11-13"
  });
  // Une seule lecture, qui commence un an plus tôt.
  assert.equal(calls.scopes.length, 1);
  assert.equal(calls.scopes[0].dateFrom, "2025-09-01");
  assert.equal(result.stats.totalCombats, 3);
  assert.deepEqual(
    result.availableCompetitions.map((option) => option.competitionId),
    ["NEW1", "NEW2"]
  );
  assert.equal(result.previous.dateFrom, "2025-09-01");
  assert.equal(result.previous.dateTo, "2025-11-13");
  assert.equal(result.previous.stats.totalCombats, 2);
  assert.equal(result.previous.stats.victories, 1);

  // Compétitions choisies, période sans fin ou de plus d'un an : aucune comparaison.
  const chosen = await service.methods.getCoachDashboard("coach@example.com", {
    dateFrom: "2026-09-01",
    dateTo: "2026-11-13",
    competitionIds: ["NEW1", "NEW2"]
  });
  assert.equal(chosen.previous, null);
  assert.equal(
    (await service.methods.getCoachDashboard("coach@example.com", { dateFrom: "2026-09-01" }))
      .previous,
    null
  );
  assert.equal(
    (
      await service.methods.getCoachDashboard("coach@example.com", {
        dateFrom: "2025-01-01",
        dateTo: "2026-11-13"
      })
    ).previous,
    null
  );
});

test("STAT-23 : sous 2 judokas sur la période précédente, aucune comparaison", async () => {
  const { service } = createTestCoachDashboardService({
    competitionRows: [
      {
        id_competition: "OLD1",
        id_judoka: "J1",
        date: "2025-10-05",
        niveau: "Régional",
        classement: ""
      },
      {
        id_competition: "NEW1",
        id_judoka: "J1",
        date: "2026-10-04",
        niveau: "Régional",
        classement: ""
      },
      {
        id_competition: "NEW2",
        id_judoka: "J2",
        date: "2026-10-04",
        niveau: "Régional",
        classement: ""
      }
    ],
    combatsByCompetitionId: {
      OLD1: [{ id_combat: "O1", id_judoka: "J1", id_competition: "OLD1", resultat: "Victoire" }],
      NEW1: [{ id_combat: "N1", id_judoka: "J1", id_competition: "NEW1", resultat: "Victoire" }],
      NEW2: [{ id_combat: "N2", id_judoka: "J2", id_competition: "NEW2", resultat: "Défaite" }]
    },
    getDomainUserContext: domainContextFor("COACH1", "COACH")
  });
  const result = await service.methods.getCoachDashboard("coach@example.com", {
    dateFrom: "2026-09-01",
    dateTo: "2027-08-31"
  });
  assert.equal(result.stats.totalCombats, 2);
  assert.equal(result.previous, null);
});

test("getCoachDashboard computes stats filtered by competition and age category", async () => {
  const { service } = createTestCoachDashboardService({
    competitionRows: [
      {
        id_competition: "COMP1",
        club_competition_id: "CLUB1",
        date: "2026-02-10",
        categorie_age: "Cadet",
        niveau: "Départemental",
        classement: "1er"
      },
      {
        id_competition: "COMP1_BIS",
        club_competition_id: "CLUB1",
        nom: "Compétition club",
        date: "2026-02-10",
        categorie_age: "Cadet",
        niveau: "Départemental",
        classement: ""
      },
      {
        id_competition: "COMP2",
        date: "2026-03-15",
        categorie_age: "Minime",
        niveau: "National",
        classement: "3e"
      }
    ],
    combatsByCompetitionId: {
      COMP1: [
        {
          id_combat: "CB1",
          id_judoka: "JUDO1",
          id_competition: "COMP1",
          resultat: "Victoire",
          type_victoire: "Ippon",
          garde_adversaire: "Droitier"
        },
        {
          id_combat: "CB2",
          id_judoka: "JUDO2",
          id_competition: "COMP1",
          resultat: "Défaite",
          type_victoire: "Hansoku-make",
          garde_adversaire: "Gaucher"
        }
      ],
      COMP2: [
        {
          id_combat: "CB3",
          id_judoka: "JUDO1",
          id_competition: "COMP2",
          resultat: "Victoire",
          type_victoire: "Ippon",
          garde_adversaire: "Droitier"
        }
      ]
    },
    combatScoresByCombatId: {
      CB1: [{ id_combat: "CB1", categorie: "Tachi-waza", technique: "Seoi-nage", valeur: "Ippon" }]
    },
    judokaRows: [
      { id_judoka: "JUDO1", genre: "Homme", annee_categorie: "1", lateralite: "Droitier" },
      { id_judoka: "JUDO2", genre: "Femme", annee_categorie: "2", lateralite: "Gaucher" }
    ],
    getDomainUserContext: domainContextFor("COACH1", "COACH")
  });

  const allResult = await service.methods.getCoachDashboard("coach@example.com", {});
  assert.equal(allResult.stats.totalCombats, 3);
  assert.equal(allResult.stats.analyzedCompetitions, 2);
  assert.deepEqual(allResult.availableCompetitions, [
    {
      competitionId: "COMP1",
      competitionIds: ["COMP1", "COMP1_BIS"],
      name: "Compétition",
      competitionDate: "2026-02-10",
      clubId: "NANTES"
    },
    {
      competitionId: "COMP2",
      competitionIds: ["COMP2"],
      name: "Compétition",
      competitionDate: "2026-03-15",
      clubId: "NANTES"
    }
  ]);
  assert.equal(allResult.availableCompetitions.length, 2);
  // STAT-13 : l'effectif ne se lit ni par genre ni par garde.
  assert.equal(allResult.stats.engagedJudokas, 2);
  ["judokasByGender", "judokasByHandedness", "byLateralMatchup"].forEach((key) =>
    assert.equal(key in allResult.stats, false, key)
  );
  assert.equal(allResult.withheld, null);
  // STAT-21 : ni judoka, ni adversaire dans la réponse ; « name » n'y désigne qu'une compétition.
  const nominativeKeys = (value, path = "") =>
    Array.isArray(value)
      ? value.flatMap((item, index) => nominativeKeys(item, `${path}[${index}]`))
      : value && typeof value === "object"
        ? Object.entries(value).flatMap(([key, child]) => [
            ...([
              "judokaId",
              "ownerJudokaId",
              "opponent",
              "firstName",
              "lastName",
              "email"
            ].includes(key) ||
            (key === "name" && !path.startsWith(".availableCompetitions"))
              ? [`${path}.${key}`]
              : []),
            ...nominativeKeys(child, `${path}.${key}`)
          ])
        : [];
  assert.deepEqual(nominativeKeys(allResult), []);
  assert.equal(JSON.stringify(allResult).includes("JUDO"), false);
  assert.deepEqual(
    allResult.stats.victoriesByDecisionType.find((entry) => entry.decisionType === "Ippon"),
    { decisionType: "Ippon", count: 2, total: 2, rate: 100 }
  );
  // STAT-11 : podiums sur les participations classées, par niveau.
  assert.deepEqual(
    allResult.stats.byLevel
      .filter((line) => line.rankedParticipations)
      .map(({ key, podiums, rankedParticipations }) => [key, podiums, rankedParticipations]),
    [
      ["Départemental", 1, 1],
      ["National", 1, 1]
    ]
  );

  const ageFiltered = await service.methods.getCoachDashboard("coach@example.com", {
    ageCategory: "Cadet"
  });
  assert.equal(ageFiltered.stats.totalCombats, 2);
  assert.equal(ageFiltered.stats.analyzedCompetitions, 1);
  assert.deepEqual(
    ageFiltered.stats.byLevel.map(({ key, podiums, rankedParticipations }) => [
      key,
      podiums,
      rankedParticipations
    ])[0],
    ["Départemental", 1, 1]
  );
  assert.deepEqual(ageFiltered.availableCompetitions, [
    {
      competitionId: "COMP1",
      competitionIds: ["COMP1", "COMP1_BIS"],
      name: "Compétition",
      competitionDate: "2026-02-10",
      clubId: "NANTES"
    }
  ]);

  // STAT-20 : une compétition où un seul judoka a combattu ne donne que son volume.
  const competitionFiltered = await service.methods.getCoachDashboard("coach@example.com", {
    competitionIds: ["COMP2"]
  });
  assert.equal(competitionFiltered.stats, null);
  assert.deepEqual(competitionFiltered.withheld, { analyzedCompetitions: 1, totalCombats: 1 });
  assert.equal(competitionFiltered.availableCompetitions.length, 2);

  const exactDateFiltered = await service.methods.getCoachDashboard("coach@example.com", {
    dateFrom: "2026-03-15",
    dateTo: "2026-03-15"
  });
  assert.equal(exactDateFiltered.stats, null);
  assert.deepEqual(exactDateFiltered.withheld, { analyzedCompetitions: 1, totalCombats: 1 });
  assert.deepEqual(exactDateFiltered.availableCompetitions, [
    {
      competitionId: "COMP2",
      competitionIds: ["COMP2"],
      name: "Compétition",
      competitionDate: "2026-03-15",
      clubId: "NANTES"
    }
  ]);

  const dateRangeFiltered = await service.methods.getCoachDashboard("coach@example.com", {
    dateFrom: "2026-02-01",
    dateTo: "2026-02-28"
  });
  assert.equal(dateRangeFiltered.stats.totalCombats, 2);
  assert.equal(dateRangeFiltered.stats.analyzedCompetitions, 1);
  assert.deepEqual(dateRangeFiltered.availableCompetitions, [
    {
      competitionId: "COMP1",
      competitionIds: ["COMP1", "COMP1_BIS"],
      name: "Compétition",
      competitionDate: "2026-02-10",
      clubId: "NANTES"
    }
  ]);

  await assert.rejects(
    () =>
      service.methods.getCoachDashboard("coach@example.com", {
        dateFrom: "2026-03-16",
        dateTo: "2026-03-15"
      }),
    /date de début doit être antérieure ou égale/
  );
});

test("searchCombats defaults to 50 results when no limit is given, and respects an explicit limit", async () => {
  const combatRows = Array.from({ length: 60 }, (_, index) => ({
    id_combat: `CB${index}`,
    id_judoka: "JUDO1",
    id_competition: "COMP1",
    adversaire: "Léo Dupont",
    resultat: "Victoire",
    type_victoire: "Ippon"
  }));
  const { service } = createTestCoachDashboardService({
    competitionRows: [{ id_competition: "COMP1", nom: "Tournoi Nantes", date: "2026-06-14" }],
    combatsByCompetitionId: { COMP1: combatRows },
    judokaRows: [{ id_judoka: "JUDO1", prenom: "Aya", nom: "Durand" }],
    getDomainUserContext: domainContextFor("COACH1", "COACH")
  });

  const defaultResult = await service.methods.searchCombats("coach@example.com", {});
  assert.equal(defaultResult.matches.length, 50);

  const explicitResult = await service.methods.searchCombats("coach@example.com", {}, 5);
  assert.equal(explicitResult.matches.length, 5);
});

test("searchCombats returns structured matches for a coach and is reserved to coaches", async () => {
  const { service } = createTestCoachDashboardService({
    competitionRows: [
      { id_competition: "COMP1", nom: "Tournoi régional", date: "2026-06-19", niveau: "Régional" }
    ],
    combatsByCompetitionId: {
      COMP1: [
        {
          id_combat: "CB1",
          id_judoka: "JUDO1",
          id_competition: "COMP1",
          adversaire: "Léo Dupont",
          resultat: "Victoire",
          type_victoire: "Ippon"
        },
        {
          id_combat: "CB2",
          id_judoka: "JUDO2",
          id_competition: "COMP1",
          adversaire: "Noa Martin",
          resultat: "Défaite",
          type_victoire: "Ippon"
        }
      ]
    },
    judokaRows: [
      { id_judoka: "JUDO1", prenom: "Aya", nom: "Durand" },
      { id_judoka: "JUDO2", prenom: "Nina", nom: "Bernard" }
    ],
    getDomainUserContext: domainContextFor("COACH1", "COACH")
  });

  const { matches } = await service.methods.searchCombats("coach@example.com", {
    result: "Victoire"
  });
  assert.equal(matches.length, 1);
  assert.equal(matches[0].judokaName, "Aya Durand");

  const judokaService = createTestCoachDashboardService({
    getDomainUserContext: domainContextFor("JUDO1", "NORMAL")
  }).service;
  await assert.rejects(
    () => judokaService.methods.searchCombats("judoka@example.com", {}),
    /réservée aux coachs/
  );
});

test("getCoachDashboard rejects a non-coach requester", async () => {
  const { service } = createTestCoachDashboardService({
    getDomainUserContext: domainContextFor("JUDO1", "NORMAL")
  });

  await assert.rejects(
    () => service.methods.getCoachDashboard("judoka@example.com", {}),
    /réservé aux coachs/
  );
});

test("deleteCompetition removes the competition when authorized", async () => {
  const { service, calls } = createTestCompetitionsService({
    competitionsByCompetitionId: {
      COMP1: {
        id_competition: "COMP1",
        id_judoka: "JUDO1",
        nom: "Tournoi",
        date: "2026-06-14",
        categorie_age: "Cadet"
      }
    },
    getDomainUserContext: domainContextFor("JUDO1", "NORMAL")
  });

  const result = await service.methods.deleteCompetition("judoka@example.com", "COMP1");

  assert.equal(result.success, true);
  assert.deepEqual(calls.removed, ["COMP1"]);
});

// PART-1 : une participation liée à une compétition club se retire depuis la compétition club (COMP-027).
for (const [label, judokaId, role] of [
  ["judoka", "JUDO1", "NORMAL"],
  ["coach", "COACH1", "COACH"]
]) {
  test(`deleteCompetition refuses a club competition participation for a ${label}`, async () => {
    const { service, calls } = createTestCompetitionsService({
      competitionsByCompetitionId: {
        COMP1: {
          id_competition: "COMP1",
          id_judoka: "JUDO1",
          club_competition_id: "CC1",
          nom: "Interclubs",
          date: "2026-06-14",
          categorie_age: "Cadet"
        }
      },
      getDomainUserContext: domainContextFor(judokaId, role, {
        managedJudokaScope: createManagedJudokaScope(["JUDO1"])
      })
    });

    await assert.rejects(
      () => service.methods.deleteCompetition(`${label}@example.com`, "COMP1"),
      /Retirez ce judoka depuis la compétition club\./
    );
    assert.deepEqual(calls.removed || [], []);
  });
}

test("deleteCompetition rejects when the competition does not exist", async () => {
  const { service } = createTestCompetitionsService({
    getDomainUserContext: domainContextFor("JUDO1", "NORMAL")
  });

  await assert.rejects(
    () => service.methods.deleteCompetition("judoka@example.com", "MISSING"),
    /introuvable/
  );
});

// La règle « un coach voit les compétitions des judokas de ses clubs, un judoka les siennes »
// est portée par le périmètre de `getInitialData` : voir tests/loading-performance.test.js.
test("getCompetitionDetail only returns the combats of judokas in the requester's scope", async () => {
  const { service, calls } = createTestCompetitionsService({
    competitionsByCompetitionId: {
      COMP1: { id_competition: "COMP1", id_judoka: "JUDO1", nom: "Tournoi A", date: "2026-06-14" }
    },
    combatsByCompetitionId: {
      COMP1: [
        { id_combat: "CB1", id_judoka: "JUDO1", id_competition: "COMP1", resultat: "Victoire" },
        { id_combat: "CB2", id_judoka: "JUDO2", id_competition: "COMP1", resultat: "Défaite" }
      ]
    },
    getDomainUserContext: domainContextFor("COACH2", "COACH", {
      // Coach d'un club où seul JUDO1 est licencié : le combat de JUDO2 n'apparaît pas.
      managedJudokaScope: createManagedJudokaScope(["JUDO1"])
    })
  });

  const coachDetail = await service.methods.getCompetitionDetail("coach@example.com", "COMP1");
  assert.deepEqual(
    coachDetail.combats.map((combat) => combat.combatId),
    ["CB1"]
  );
  // DETAIL-1 : une seule lecture des combats ; DETAIL-2 : aucune lecture de suggestions.
  assert.deepEqual(calls.combatReads, ["COMP1"]);
  assert.deepEqual(calls.suggestionReads, []);
  assert.equal("combatSuggestions" in coachDetail, false);

  const { service: judokaService } = createTestCompetitionsService({
    competitionsByCompetitionId: {
      COMP1: { id_competition: "COMP1", id_judoka: "JUDO1", nom: "Tournoi A", date: "2026-06-14" }
    },
    combatsByCompetitionId: {
      COMP1: [
        { id_combat: "CB1", id_judoka: "JUDO1", id_competition: "COMP1", resultat: "Victoire" },
        { id_combat: "CB2", id_judoka: "JUDO2", id_competition: "COMP1", resultat: "Défaite" }
      ]
    },
    getDomainUserContext: domainContextFor("JUDO1", "NORMAL")
  });
  const judokaDetail = await judokaService.methods.getCompetitionDetail(
    "judoka@example.com",
    "COMP1"
  );
  assert.deepEqual(
    judokaDetail.combats.map((combat) => combat.combatId),
    ["CB1"]
  );
});

test("getCompetitionDetail does not return the combats of a refused competition", async () => {
  const { service } = createTestCompetitionsService({
    competitionsByCompetitionId: {
      COMP1: { id_competition: "COMP1", id_judoka: "JUDO2", nom: "Tournoi", date: "2026-06-14" }
    },
    combatsByCompetitionId: {
      COMP1: [
        { id_combat: "CB1", id_judoka: "JUDO2", id_competition: "COMP1", resultat: "Victoire" }
      ]
    },
    getDomainUserContext: domainContextFor("JUDO1", "NORMAL")
  });

  await assert.rejects(
    () => service.methods.getCompetitionDetail("judoka@example.com", "COMP1"),
    /Accès refusé/
  );
});

test("getCompetitionDetail splits scored and conceded points read with the combat", async () => {
  const { service } = createTestCompetitionsService({
    competitionsByCompetitionId: {
      COMP1: { id_competition: "COMP1", id_judoka: "JUDO1", nom: "Tournoi", date: "2026-06-14" }
    },
    combatsByCompetitionId: {
      COMP1: [
        { id_combat: "CB1", id_judoka: "JUDO1", id_competition: "COMP1", resultat: "Victoire" }
      ]
    },
    combatScoresByCombatId: {
      CB1: [
        {
          id_combat: "CB1",
          categorie: "Tachi-waza",
          technique: "Uchi-mata",
          valeur: "Waza-ari",
          ordre: 0,
          camp: "JUDOKA"
        },
        {
          id_combat: "CB1",
          categorie: "Tachi-waza",
          technique: "O-soto-gari",
          valeur: "Yuko",
          ordre: 1,
          camp: "ADVERSAIRE"
        }
      ]
    },
    getDomainUserContext: domainContextFor("JUDO1", "NORMAL")
  });

  const detail = await service.methods.getCompetitionDetail("judoka@example.com", "COMP1");

  assert.deepEqual(
    detail.combats[0].scores.map((score) => score.technique),
    ["Uchi-mata"]
  );
  assert.deepEqual(
    detail.combats[0].concededScores.map((score) => score.technique),
    ["O-soto-gari"]
  );
});

test("getCombatSuggestions ranks opponents and scored techniques of a judoka the requester manages", async () => {
  const combat = (id, opponent, stance = "") => ({
    id_combat: id,
    id_judoka: "JUDO1",
    id_competition: "COMP1",
    adversaire: opponent,
    garde_adversaire: stance,
    resultat: "Victoire"
  });
  const { service, calls } = createTestCompetitionsService({
    combatsByCompetitionId: {
      COMP1: [
        combat("CB1", "Léo Dupont", "Droitier"),
        combat("CB2", " Léo Dupont ", "Gaucher"),
        combat("CB3", "Noa Martin"),
        combat("CB4", "", "Droitier"),
        combat("CB5", "Léo Dupont")
      ]
    },
    combatScoresByCombatId: {
      CB1: [
        { categorie: "Tachi-waza", technique: "Uchi-mata", type_ne_waza: "", camp: "JUDOKA" },
        { categorie: "Tachi-waza", technique: "O-soto-gari", type_ne_waza: "", camp: "ADVERSAIRE" }
      ],
      CB2: [{ categorie: "Tachi-waza", technique: "Uchi-mata", type_ne_waza: "", camp: "" }],
      CB3: [{ categorie: "Ne-waza", technique: "", type_ne_waza: "Immobilisation", camp: "JUDOKA" }]
    },
    getDomainUserContext: domainContextFor("JUDO1", "NORMAL")
  });

  const suggestions = await service.methods.getCombatSuggestions("judoka@example.com", "JUDO1");

  assert.deepEqual(suggestions.opponents, ["Léo Dupont", "Noa Martin"]);
  // SAISIE-3 : la garde du combat le plus récent où elle est renseignée ; aucune garde inventée.
  assert.deepEqual(suggestions.opponentStances, { "Léo Dupont": "Gaucher" });
  // Les techniques subies (camp ADVERSAIRE) ne sont pas proposées.
  assert.deepEqual(suggestions.techniques, ["Uchi-mata", "Immobilisation"]);
  assert.deepEqual(calls.suggestionReads, ["JUDO1"]);
});

test("getCombatSuggestions reads nothing for a judoka the requester cannot manage", async () => {
  const { service, calls } = createTestCompetitionsService({
    combatsByCompetitionId: {
      COMP1: [
        { id_combat: "CB1", id_judoka: "JUDO2", adversaire: "Léo Dupont", resultat: "Victoire" }
      ]
    },
    getDomainUserContext: domainContextFor("JUDO1", "NORMAL")
  });

  assert.deepEqual(await service.methods.getCombatSuggestions("judoka@example.com", "JUDO2"), {
    opponents: [],
    opponentStances: {},
    techniques: []
  });
  assert.deepEqual(await service.methods.getCombatSuggestions("judoka@example.com", ""), {
    opponents: [],
    opponentStances: {},
    techniques: []
  });
  assert.deepEqual(calls.suggestionReads, []);
});

test("getCompetitionDetail enriches combats with judoka display names, scores, and exposes management flags", async () => {
  const { service } = createTestCompetitionsService({
    competitionsByCompetitionId: {
      COMP1: { id_competition: "COMP1", id_judoka: "JUDO1", nom: "Tournoi", date: "2026-06-14" }
    },
    combatsByCompetitionId: {
      COMP1: [{ id_combat: "CB1", id_judoka: "JUDO1", id_competition: "COMP1", resultat: "V" }]
    },
    combatScoresByCombatId: {
      CB1: [{ id_combat: "CB1", categorie: "Tachi-waza", technique: "Seoi-nage", valeur: "Ippon" }]
    },
    getDomainUserContext: domainContextFor("COACH1", "COACH", {
      judokas: [{ id_judoka: "JUDO1", prenom: "Hugo", nom: "durand" }],
      managedJudokaScope: createManagedJudokaScope(["JUDO1"])
    })
  });

  const detail = await service.methods.getCompetitionDetail("coach@example.com", "COMP1");

  assert.equal(detail.combats[0].judokaDisplayName, "Hugo DURAND");
  assert.deepEqual(detail.combats[0].scores, [
    { category: "Tachi-waza", technique: "Seoi-nage", neWazaType: "", value: "Ippon" }
  ]);
  assert.equal(detail.isCoach, true);
  assert.equal(detail.canManageCompetition, true);
  assert.equal(detail.hasInheritedClubCompetitionFields, false);
});

test("getCompetitionDetail refuses a coach for a judoka outside their clubs", async () => {
  const { service } = createTestCompetitionsService({
    competitionsByCompetitionId: {
      COMP1: {
        id_competition: "COMP1",
        id_judoka: "OTHER_CLUB_JUDOKA",
        nom: "Tournoi",
        date: "2026-06-14"
      }
    },
    getDomainUserContext: domainContextFor("COACH1", "COACH", {
      managedJudokaScope: createManagedJudokaScope(["JUDO1"])
    })
  });

  await assert.rejects(
    () => service.methods.getCompetitionDetail("coach@example.com", "COMP1"),
    /Accès refusé/
  );
});

test("getCompetitionDetail exposes inherited club competition fields", async () => {
  const { service } = createTestCompetitionsService({
    competitionsByCompetitionId: {
      COMP1: {
        id_competition: "COMP1",
        id_judoka: "JUDO1",
        club_competition_id: "CLUB1",
        nom: "Tournoi club",
        date: "2026-06-14",
        categorie_age: "Cadet"
      }
    },
    getDomainUserContext: domainContextFor("JUDO1", "NORMAL")
  });

  const detail = await service.methods.getCompetitionDetail("judoka@example.com", "COMP1");

  assert.equal(detail.hasInheritedClubCompetitionFields, true);
});

test("getCompetitionDetail exposes the coach review to a parent in managed scope, and no objective", async () => {
  const { service } = createTestCompetitionsService({
    competitionsByCompetitionId: {
      COMP1: {
        id_competition: "COMP1",
        id_judoka: "CHILD1",
        nom: "Tournoi",
        date: "2026-06-14",
        coach_objective: "Ancien objectif encore en base",
        coach_review: "Bonne attitude"
      }
    },
    getDomainUserContext: domainContextFor("PARENT1", "NORMAL", {
      domainUser: toCanonicalJudoka({
        id_judoka: "PARENT1",
        profile_type: "PARENT",
        role: "NORMAL"
      }),
      managedJudokaScope: createManagedJudokaScope(["PARENT1", "CHILD1"])
    })
  });

  const detail = await service.methods.getCompetitionDetail("parent@example.com", "COMP1");

  assert.equal(detail.isParent, true);
  assert.equal(detail.canEditCompetition, true);
  assert.equal(detail.competition.coachReview, "Bonne attitude");
  // Un ancien objectif resté en base ne sort plus de l'API.
  assert.equal(JSON.stringify(detail).includes("objecti"), false);
});

function createTestCombatsService({
  competitionsByCompetitionId = {},
  combatsById = {},
  getDomainUserContext
} = {}) {
  const calls = { inserted: [], updated: [], removed: [], scores: [] };
  // Ligne telle que la base la renvoie après l'écriture d'un combat.
  const toCombatRow = (combat, idCombat) => ({
    id_combat: idCombat,
    id_judoka: combat.judokaId,
    id_competition: combat.competitionId,
    adversaire: combat.draft.opponent,
    resultat: combat.draft.result,
    type_victoire: combat.draft.victoryType
  });

  const service = createCombatsService({
    combatsRepository: {
      getById: async (id) => combatsById[id] || null,
      insert: async (draft, idCombat) => {
        calls.inserted.push({ draft, idCombat });
        return toCombatRow(draft, idCombat);
      },
      update: async (idCombat, draft) => {
        calls.updated.push({ idCombat, draft });
        return toCombatRow(draft, idCombat);
      },
      remove: async (idCombat) => calls.removed.push(idCombat)
    },
    combatScoresRepository: {
      replaceForCombat: async (idCombat, scores, concededScores = []) => {
        calls.scores.push({ idCombat, scores });
        const toRow = (camp) => (score, index) => ({
          id_combat: idCombat,
          categorie: score.category,
          technique: score.technique,
          type_ne_waza: score.neWazaType,
          valeur: score.value,
          ordre: index,
          camp
        });
        return [...scores.map(toRow("JUDOKA")), ...concededScores.map(toRow("ADVERSAIRE"))];
      }
    },
    competitionsRepository: {
      getById: async (id) => competitionsByCompetitionId[id] || null
    },
    userContextService: { getDomainUserContext },
    normalizeLastName,
    assertCanManageCombatFor: permissions.assertCanManageCombatFor,
    createCombatUpdate: updateCombat,
    createPersistedCompetition,
    buildCombatId: () => "CB_NEW"
  });

  return { service, calls };
}

test("ajouterCombat records a combat the judoka is allowed to manage", async () => {
  const { service, calls } = createTestCombatsService({
    competitionsByCompetitionId: {
      COMP1: {
        id_competition: "COMP1",
        id_judoka: "JUDO1",
        nom: "Tournoi",
        date: "2026-06-14",
        categorie_age: "Cadet"
      }
    },
    getDomainUserContext: domainContextFor("JUDO1", "NORMAL")
  });

  const result = await service.methods.ajouterCombat("judoka@example.com", {
    id_competition: "COMP1",
    id_judoka: "JUDO1",
    resultat: "V",
    type_victoire: "Ippon",
    adversaire: "Lee",
    garde_adversaire: "gaucher",
    scores: [{ category: "ne waza", neWazaType: "osaekomi", value: "ippon" }]
  });

  assert.equal(result.success, true);
  assert.equal(calls.inserted.length, 1);
  assert.equal(calls.inserted[0].idCombat, "CB_NEW");
  assert.equal(calls.inserted[0].draft.opponent, "Lee");
  assert.equal(calls.inserted[0].draft.opponentStance, "Gaucher");
  assert.equal(calls.inserted[0].draft.result, "Victoire");
  assert.deepEqual(calls.inserted[0].draft.scores, [
    { category: "Ne-waza", technique: "", neWazaType: "Hon-gesa-gatame", value: "Ippon" }
  ]);
  assert.deepEqual(calls.scores, [
    {
      idCombat: "CB_NEW",
      scores: [
        { category: "Ne-waza", technique: "", neWazaType: "Hon-gesa-gatame", value: "Ippon" }
      ]
    }
  ]);
  // ECRIT-2 : l'écriture renvoie le combat enregistré, tel que la fiche l'affiche.
  assert.equal(result.competitionId, "COMP1");
  assert.equal(result.combat.combatId, "CB_NEW");
  assert.equal(result.combat.judokaId, "JUDO1");
  assert.equal(result.combat.opponent, "Lee");
  assert.equal(result.combat.result, "Victoire");
  assert.deepEqual(result.combat.scores, [
    { category: "Ne-waza", technique: "", neWazaType: "Hon-gesa-gatame", value: "Ippon", order: 0 }
  ]);
  assert.deepEqual(result.combat.concededScores, []);
});

test("updateCombat re-validates ownership of both the existing and the incoming combat", async () => {
  const { service, calls } = createTestCombatsService({
    competitionsByCompetitionId: {
      COMP1: {
        id_competition: "COMP1",
        id_judoka: "JUDO1",
        nom: "Tournoi",
        date: "2026-06-14",
        categorie_age: "Cadet"
      }
    },
    combatsById: {
      CB1: { id_combat: "CB1", id_judoka: "JUDO1", id_competition: "COMP1", resultat: "V" }
    },
    getDomainUserContext: domainContextFor("JUDO1", "NORMAL")
  });

  const result = await service.methods.updateCombat("judoka@example.com", {
    id_combat: "CB1",
    id_competition: "COMP1",
    id_judoka: "JUDO1",
    resultat: "D",
    type_victoire: "Ippon"
  });

  assert.equal(result.success, true);
  assert.equal(calls.updated.length, 1);
  assert.equal(calls.updated[0].idCombat, "CB1");
  assert.equal(calls.updated[0].draft.result, "Défaite");
  assert.equal(result.combat.combatId, "CB1");
  assert.equal(result.combat.result, "Défaite");
});

test("updateCombat rejects moving a combat to a judoka outside the requester's scope", async () => {
  const { service } = createTestCombatsService({
    competitionsByCompetitionId: {
      COMP1: { id_competition: "COMP1", id_judoka: "JUDO1", nom: "Tournoi", date: "2026-06-14" }
    },
    combatsById: {
      CB1: { id_combat: "CB1", id_judoka: "JUDO1", id_competition: "COMP1", resultat: "V" }
    },
    getDomainUserContext: domainContextFor("JUDO1", "NORMAL")
  });

  await assert.rejects(
    () =>
      service.methods.updateCombat("judoka@example.com", {
        id_combat: "CB1",
        id_competition: "COMP1",
        id_judoka: "OTHER",
        resultat: "D"
      }),
    /Modification de ce combat non autorisée/
  );
});

test("deleteCombat removes the combat when the requester can manage it", async () => {
  const { service, calls } = createTestCombatsService({
    combatsById: {
      CB1: { id_combat: "CB1", id_judoka: "JUDO1", id_competition: "COMP1", resultat: "V" }
    },
    getDomainUserContext: domainContextFor("JUDO1", "NORMAL")
  });

  const result = await service.methods.deleteCombat("judoka@example.com", "CB1");

  assert.equal(result.success, true);
  assert.deepEqual(calls.removed, ["CB1"]);
});

test("deleteCombat requires a combat id", async () => {
  const { service } = createTestCombatsService({
    getDomainUserContext: domainContextFor("JUDO1", "NORMAL")
  });

  await assert.rejects(
    () => service.methods.deleteCombat("judoka@example.com", ""),
    /Combat obligatoire/
  );
});

test("deleteCombat rejects an admin requester", async () => {
  const { service } = createTestCombatsService({
    combatsById: {
      CB1: { id_combat: "CB1", id_judoka: "JUDO1", id_competition: "COMP1", resultat: "V" }
    },
    getDomainUserContext: domainContextFor("ADMIN1", "ADMIN")
  });

  await assert.rejects(
    () => service.methods.deleteCombat("admin@example.com", "CB1"),
    /Suppression de ce combat non autorisée/
  );
});

function createTestProfileService({
  competitionsByJudoka = {},
  combatsByJudoka = {},
  getAccessibleJudokaProfile
} = {}) {
  const service = createProfileService({
    combatsRepository: { listByJudoka: async (id) => combatsByJudoka[id] || [] },
    competitionsRepository: { listByJudoka: async (id) => competitionsByJudoka[id] || [] },
    buildJudokaProfileSnapshot,
    userContextService: { getAccessibleJudokaProfile },
    getCompetitionCategoryLabel,
    getCurrentSeasonBounds,
    isDateWithinSeason
  });

  return { service };
}

test("getJudokaProfile builds a season snapshot from the judoka's competitions and combats", async () => {
  const { service } = createTestProfileService({
    competitionsByJudoka: {
      JUDO1: [
        {
          id_competition: "COMP1",
          id_judoka: "JUDO1",
          nom: "Tournoi",
          date: "2026-02-01",
          categorie_age: "Cadet",
          categorie_poids: "-55kg",
          classement: "1er"
        }
      ]
    },
    combatsByJudoka: {
      JUDO1: [{ id_combat: "CB1", id_judoka: "JUDO1", id_competition: "COMP1", resultat: "V" }]
    },
    getAccessibleJudokaProfile: async () => ({
      user: { id_judoka: "JUDO1", role: "NORMAL" },
      target: { id_judoka: "JUDO1", prenom: "Aya", nom: "Martin" }
    })
  });

  const profile = await service.methods.getJudokaProfile("judoka@example.com", "JUDO1", 2025);

  assert.equal(profile.judoka.firstName, "Aya");
  assert.equal(profile.seasonCompetitionCount, 1);
  assert.equal(profile.seasonWins, 1);
});

test("registerProfile rejects a user without a pending invitation", async () => {
  const service = createRegistrationService({
    adminService: { getAccessInvitation: async () => null },
    createEmail,
    supabaseRpc: async () => {
      throw new Error("Unexpected RPC call");
    }
  });

  await assert.rejects(
    () => service.methods.registerProfile("nobody@example.com"),
    /Accès non autorisé\. Une invitation est requise/
  );
});

test("registerProfile calls register_profile with the invited profile type and a normalized email", async () => {
  const calls = [];
  const service = createRegistrationService({
    adminService: {
      getAccessInvitation: async () => ({
        email: "judoka@example.com",
        invited_profile_type: "JUDOKA"
      })
    },
    createEmail,
    supabaseRpc: async (method, payload) => {
      calls.push([method, payload]);
      return { success: true };
    }
  });

  await service.methods.registerProfile(" judoka@example.com ", {
    firstName: "Hugo",
    lastName: "Durand"
  });

  assert.deepEqual(calls, [
    [
      "register_profile",
      {
        p_email: "judoka@example.com",
        p_type: "JUDOKA",
        p_prenom: "Hugo",
        p_nom: "Durand",
        p_children: []
      }
    ]
  ]);
});

test("registerProfile defaults to JUDOKA and empty names when the invitation/profile omit them", async () => {
  const calls = [];
  const service = createRegistrationService({
    adminService: { getAccessInvitation: async () => ({ email: "x@example.com" }) },
    createEmail,
    supabaseRpc: async (method, payload) => {
      calls.push([method, payload]);
      return { success: true };
    }
  });

  await service.methods.registerProfile("x@example.com");

  assert.deepEqual(calls[0][1], {
    p_email: "x@example.com",
    p_type: "JUDOKA",
    p_prenom: "",
    p_nom: "",
    p_children: []
  });
});

function createTestUserContextService(
  judokasByEmail = {},
  judokasById = {},
  parentLinksByParent = {},
  clubIdsByCoach = {},
  { memoizeInRequest, reads = [] } = {}
) {
  return createUserContextService({
    judokasRepository: {
      // CTX-1 : le compte, les clubs coachés et les enfants rattachés arrivent en une requête.
      getIdentityByEmail: async (email) => {
        reads.push(["identity", email]);
        const user = judokasByEmail[String(email || "").toLowerCase()] || null;
        return user
          ? {
              user,
              coachClubIds: clubIdsByCoach[user.id_judoka] || [],
              childJudokaIds: parentLinksByParent[user.id_judoka] || []
            }
          : null;
      },
      listAll: async () => {
        reads.push(["listAll"]);
        return Object.values(judokasById);
      },
      getById: async (idJudoka) => judokasById[idJudoka] || null,
      listByIds: async (ids) => {
        reads.push(["listByIds", ids]);
        return ids.map((id) => judokasById[id]).filter(Boolean);
      },
      listByClubIds: async (clubIds) => {
        reads.push(["listByClubIds", clubIds]);
        return Object.values(judokasById).filter((judoka) =>
          clubIds.includes(String(judoka.club_id || ""))
        );
      }
    },
    memoizeInRequest,
    normalizeEmail,
    assertCanAccessJudokaProfile: permissions.assertCanAccessJudokaProfile,
    createManagedJudokaScope,
    isAdmin: permissions.isAdmin,
    isCoach: permissions.isCoach,
    isParent: permissions.isParent
  });
}

test("CTX-1 : le contexte coûte 2 lectures au plus et n'est calculé qu'une fois par appel", async () => {
  const coach = {
    id_judoka: "COACH1",
    profile_type: "JUDOKA",
    role: "COACH",
    email: "coach@example.com"
  };
  const reads = [];
  const memo = new Map();
  const service = createTestUserContextService(
    { "coach@example.com": coach },
    { JUDO1: { id_judoka: "JUDO1", profile_type: "JUDOKA", role: "NORMAL", club_id: "NANTES" } },
    {},
    { COACH1: ["NANTES"] },
    {
      reads,
      memoizeInRequest: (key, load) => {
        if (!memo.has(key)) {
          memo.set(key, load());
        }
        return memo.get(key);
      }
    }
  );

  const identity = await service.getIdentity(" Coach@Example.com ");
  assert.deepEqual(identity.coachClubIds, ["NANTES"]);
  assert.equal((await service.getCurrentUser("coach@example.com")).id_judoka, "COACH1");
  const first = await service.getDomainUserContext("coach@example.com");
  const second = await service.getCurrentUserContext("COACH@example.com");

  assert.deepEqual(reads, [
    ["identity", "coach@example.com"],
    ["listByClubIds", ["NANTES"]]
  ]);
  assert.deepEqual(
    first.judokas.map((judoka) => judoka.id_judoka),
    ["COACH1", "JUDO1"]
  );
  assert.equal(second.user.id_judoka, "COACH1");
});

test("getCurrentUserContext gives a normal judoka an empty managed scope", async () => {
  const service = createTestUserContextService({
    "judoka@example.com": {
      id_judoka: "JUDO1",
      profile_type: "JUDOKA",
      role: "NORMAL",
      email: "judoka@example.com"
    }
  });

  const context = await service.getCurrentUserContext("judoka@example.com");

  assert.equal(context.user.id_judoka, "JUDO1");
  assert.deepEqual(context.judokas, []);
  assert.deepEqual(context.managedJudokaScope.toIds(), []);
});

test("getCurrentUserContext rejects an email with no matching account", async () => {
  const service = createTestUserContextService({});

  await assert.rejects(
    () => service.getCurrentUserContext("ghost@example.com"),
    /Accès refusé pour/
  );
});

test("getCurrentUserContext limits a coach to the judokas of the clubs they coach", async () => {
  const service = createTestUserContextService(
    {
      "coach@example.com": {
        id_judoka: "COACH1",
        profile_type: "JUDOKA",
        role: "COACH",
        email: "coach@example.com"
      }
    },
    {
      COACH1: { id_judoka: "COACH1", profile_type: "JUDOKA", role: "COACH" },
      JUDO1: { id_judoka: "JUDO1", profile_type: "JUDOKA", role: "NORMAL", club_id: "NANTES" },
      JUDO2: { id_judoka: "JUDO2", profile_type: "JUDOKA", role: "NORMAL", club_id: "RENNES" },
      JUDO3: { id_judoka: "JUDO3", profile_type: "JUDOKA", role: "NORMAL", club_id: "ANGERS" },
      NOCLUB: { id_judoka: "NOCLUB", profile_type: "JUDOKA", role: "NORMAL" }
    },
    {},
    { COACH1: ["NANTES", "RENNES"] }
  );

  const context = await service.getCurrentUserContext("coach@example.com");

  assert.deepEqual(context.judokas.map((judoka) => judoka.id_judoka).sort(), [
    "COACH1",
    "JUDO1",
    "JUDO2"
  ]);
  assert.deepEqual(context.coachClubIds, ["NANTES", "RENNES"]);
  assert.equal(context.managedJudokaScope.includes("JUDO1"), true);
  assert.equal(context.managedJudokaScope.includes("JUDO3"), false);
  assert.equal(context.managedJudokaScope.includes("NOCLUB"), false);
});

test("getCurrentUserContext gives a coach without club only their own profile", async () => {
  const service = createTestUserContextService(
    {
      "coach@example.com": {
        id_judoka: "COACH1",
        profile_type: "JUDOKA",
        role: "COACH",
        email: "coach@example.com"
      }
    },
    { JUDO1: { id_judoka: "JUDO1", profile_type: "JUDOKA", role: "NORMAL", club_id: "NANTES" } }
  );

  const context = await service.getCurrentUserContext("coach@example.com");

  assert.deepEqual(
    context.judokas.map((judoka) => judoka.id_judoka),
    ["COACH1"]
  );
});

test("getCurrentUserContext builds a managed scope for a parent including themself and their children", async () => {
  const service = createTestUserContextService(
    {
      "parent@example.com": {
        id_judoka: "PARENT1",
        profile_type: "PARENT",
        role: "NORMAL",
        email: "parent@example.com"
      }
    },
    { CHILD1: { id_judoka: "CHILD1", profile_type: "JUDOKA", role: "NORMAL" } },
    { PARENT1: ["CHILD1"] }
  );

  const context = await service.getCurrentUserContext("parent@example.com");

  assert.deepEqual(
    context.judokas.map((judoka) => judoka.id_judoka),
    ["PARENT1", "CHILD1"]
  );
  assert.deepEqual(context.managedJudokaScope.toIds(), ["PARENT1", "CHILD1"]);
});

test("getCurrentUserContext does not duplicate the parent when the link query already includes them", async () => {
  const service = createTestUserContextService(
    {
      "parent@example.com": {
        id_judoka: "PARENT1",
        profile_type: "PARENT",
        role: "NORMAL",
        email: "parent@example.com"
      }
    },
    {
      PARENT1: { id_judoka: "PARENT1", profile_type: "PARENT", role: "NORMAL" },
      CHILD1: { id_judoka: "CHILD1", profile_type: "JUDOKA", role: "NORMAL" }
    },
    { PARENT1: ["PARENT1", "CHILD1"] }
  );

  const context = await service.getCurrentUserContext("parent@example.com");

  assert.deepEqual(
    context.judokas.map((judoka) => judoka.id_judoka),
    ["PARENT1", "CHILD1"]
  );
});

test("getAccessibleJudokaProfile lets a parent access a managed child's profile", async () => {
  const service = createTestUserContextService(
    {
      "parent@example.com": {
        id_judoka: "PARENT1",
        profile_type: "PARENT",
        role: "NORMAL",
        email: "parent@example.com"
      }
    },
    {
      PARENT1: { id_judoka: "PARENT1", profile_type: "PARENT", role: "NORMAL" },
      CHILD1: { id_judoka: "CHILD1", profile_type: "JUDOKA", role: "NORMAL", prenom: "Hugo" }
    },
    { PARENT1: ["CHILD1"] }
  );

  const { user, target } = await service.getAccessibleJudokaProfile("parent@example.com", "CHILD1");

  assert.equal(user.id_judoka, "PARENT1");
  assert.equal(target.prenom, "Hugo");
});

test("getAccessibleJudokaProfile rejects a judoka trying to access a profile outside their scope", async () => {
  const service = createTestUserContextService(
    {
      "judoka@example.com": {
        id_judoka: "JUDO1",
        profile_type: "JUDOKA",
        role: "NORMAL",
        email: "judoka@example.com"
      }
    },
    {
      JUDO1: { id_judoka: "JUDO1", profile_type: "JUDOKA", role: "NORMAL" },
      OTHER: { id_judoka: "OTHER", profile_type: "JUDOKA", role: "NORMAL" }
    }
  );

  await assert.rejects(
    () => service.getAccessibleJudokaProfile("judoka@example.com", "OTHER"),
    /Accès refusé/
  );
});

test("getAccessibleJudokaProfile rejects when the target judoka does not exist", async () => {
  const service = createTestUserContextService(
    {
      "judoka@example.com": {
        id_judoka: "JUDO1",
        profile_type: "JUDOKA",
        role: "NORMAL",
        email: "judoka@example.com"
      }
    },
    { JUDO1: { id_judoka: "JUDO1", profile_type: "JUDOKA", role: "NORMAL" } }
  );

  await assert.rejects(
    () => service.getAccessibleJudokaProfile("judoka@example.com", "MISSING"),
    /Judoka introuvable/
  );
});

function createTestAdminService(judokasByEmail = {}, invitationsByEmail = {}, judokasByName = {}) {
  const calls = {
    inserted: [],
    removedUsers: [],
    removedCompetitionsByJudoka: [],
    invitations: [],
    links: [],
    updated: [],
    removedInvitations: [],
    clubAssignments: [],
    registrations: [],
    coachClubs: [],
    pages: [],
    lookups: {
      allJudokas: 0,
      currentUser: [],
      judokaByEmail: [],
      judokaByName: [],
      invitationByEmail: [],
      linksByParent: []
    }
  };
  const adminUser = { id_judoka: "ADMIN1", profile_type: "JUDOKA", role: "ADMIN" };

  const service = createAdminService({
    clubsRepository: {
      listAll: async () => [{ id_club: "NANTES", nom: "Judo Club Nantes" }],
      listClubIdsByCoach: async () => [],
      replaceCoachClubs: async (idCoach, clubIds) => calls.coachClubs.push([idCoach, clubIds])
    },
    competitionsRepository: {
      listByJudoka: async () => [],
      removeByJudoka: async (idJudoka) => calls.removedCompetitionsByJudoka.push(idJudoka)
    },
    invitationsRepository: {
      getByEmail: async (email) => {
        calls.lookups.invitationByEmail.push(email);
        return invitationsByEmail[String(email || "").toLowerCase()] || null;
      },
      insert: async (invitation) => {
        calls.invitations.push(invitation);
        return invitation;
      },
      listAll: async () => Object.values(invitationsByEmail),
      removeByEmail: async (email) => {
        calls.removedInvitations.push(email);
        delete invitationsByEmail[String(email || "").toLowerCase()];
      }
    },
    judokasRepository: {
      getByEmail: async (email) => {
        calls.lookups.judokaByEmail.push(email);
        return judokasByEmail[String(email || "").toLowerCase()] || null;
      },
      getByName: async (prenom, nom) => {
        calls.lookups.judokaByName.push(`${prenom}|${nom}`);
        return judokasByName[`${prenom}|${nom}`.toLowerCase()] || null;
      },
      insert: async (judoka, extras) => {
        calls.inserted.push({ judoka, extras });
        const row = {
          id_judoka: String(judoka.judokaId || ""),
          email: judoka.accountEmail || "",
          prenom: judoka.name.firstName,
          nom: judoka.name.lastName,
          profile_type: judoka.profileType,
          role: judoka.accessRole,
          pending_parent_email: extras && extras.pending_parent_email
        };
        if (row.email) {
          judokasByEmail[String(row.email).toLowerCase()] = row;
        }
        judokasByName[`${row.prenom}|${row.nom}`.toLowerCase()] = row;
        return judoka;
      },
      listAll: async () => {
        calls.lookups.allJudokas += 1;
        return Object.values(judokasByEmail);
      },
      // PAGE-3 : une page triée par nom, lue après un curseur, et le total de la recherche.
      listPage: async ({ search, after, limit, filter, seasonStartYear, clubIdsByWord }) => {
        calls.pages.push({
          search,
          after,
          limit,
          ...(filter ? { filter } : {}),
          ...(seasonStartYear ? { seasonStartYear } : {}),
          ...(clubIdsByWord ? { clubIdsByWord } : {})
        });
        const key = (row) => [
          String(row.nom || ""),
          String(row.prenom || ""),
          String(row.id_judoka || "")
        ];
        const compare = (a, b) => {
          const [ka, kb] = [key(a), key(b)];
          return (
            ka[0].localeCompare(kb[0]) || ka[1].localeCompare(kb[1]) || ka[2].localeCompare(kb[2])
          );
        };
        const needle = String(search || "").toLowerCase();
        const matching = Object.values(judokasByEmail)
          .filter(
            (row) =>
              !needle || `${row.nom} ${row.prenom} ${row.email}`.toLowerCase().includes(needle)
          )
          .sort(compare);
        const rest = after ? matching.filter((row) => compare(row, after) > 0) : matching;
        return { rows: rest.slice(0, limit), total: matching.length };
      },
      listAdmins: async () =>
        Object.values(judokasByEmail).filter((judoka) => judoka.role === "ADMIN"),
      update: async (idJudoka, changes) => {
        calls.updated.push({ idJudoka, changes });
        return null;
      },
      setAdminFlag: async (idJudoka, isAdmin) =>
        (calls.adminFlags = [...(calls.adminFlags || []), [idJudoka, isAdmin]]),
      setClubs: async (idJudoka, clubIds, mainClubId) =>
        calls.clubAssignments.push([idJudoka, mainClubId, clubIds]),
      setRegistrationSeason: async (idJudoka, season) =>
        calls.registrations.push([idJudoka, season]),
      listByClubIds: async (clubIds) =>
        Object.values(judokasByEmail).filter((judoka) =>
          clubIds.includes(String(judoka.club_id || ""))
        ),
      remove: async (idJudoka) => {
        calls.removedUsers.push(idJudoka);
        return null;
      }
    },
    parentLinksRepository: {
      insert: async (link) => {
        calls.links.push(link);
        return link;
      },
      listByParent: async (idParent) => {
        calls.lookups.linksByParent.push(idParent);
        return [];
      }
    },
    userContextService: {
      getCurrentUser: async (email) => {
        calls.lookups.currentUser.push(email);
        if (email === "admin@example.com") return adminUser;
        return judokasByEmail[String(email || "").toLowerCase()] || null;
      },
      getJudokaById: async (idJudoka) =>
        Object.values(judokasByEmail).find((row) => String(row.id_judoka) === String(idJudoka)) ||
        null
    },
    buildJudokaId: buildTestJudokaIdGenerator(),
    cleanText,
    createEmail,
    createJudoka,
    createManagedChild,
    createProfileType,
    createHandedness,
    createWeightCategory,
    createYearInCategory,
    getCurrentDate: () => "2026-06-21",
    normalizeEmail: (value) =>
      String(value || "")
        .trim()
        .toLowerCase()
  });

  return { service, calls };
}

// ADMIN-1 : l'admin nomme ou retire un coach depuis « Utilisateurs », sans passer par l'import CSV.
function coachRoleFixture() {
  return createTestAdminService({
    "lea@example.com": {
      id_judoka: "JUDO1",
      profile_type: "JUDOKA",
      role: "NORMAL",
      email: "lea@example.com"
    },
    noemail: { id_judoka: "JUDO2", profile_type: "JUDOKA", role: "NORMAL", email: "" },
    "parent@example.com": {
      id_judoka: "PAR1",
      profile_type: "PARENT",
      role: "NORMAL",
      email: "parent@example.com"
    },
    "coach@example.com": {
      id_judoka: "COACH1",
      profile_type: "JUDOKA",
      role: "COACH",
      email: "coach@example.com"
    },
    "old-admin@example.com": {
      id_judoka: "ADM2",
      profile_type: "JUDOKA",
      role: "ADMIN",
      email: "old-admin@example.com"
    }
  });
}

test("COACH-ROLE : nommer coach affecte à un club, parent compris ; la base pose le rôle", async () => {
  const { service, calls } = coachRoleFixture();

  const result = await service.methods.grantCoachRole("admin@example.com", "JUDO1", "NANTES");
  assert.equal(result.success, true);
  assert.match(result.message, /Coach de Judo Club Nantes/);
  await service.methods.grantCoachRole("admin@example.com", "PAR1", "NANTES");
  assert.deepEqual(calls.coachClubs, [
    ["JUDO1", ["NANTES"]],
    ["PAR1", ["NANTES"]]
  ]);
  // Le rôle n'est plus écrit par le service : la base le déduit des affectations.
  assert.deepEqual(calls.updated, []);

  await assert.rejects(
    () => service.methods.grantCoachRole("admin@example.com", "JUDO1"),
    /Choisissez le club/
  );
  await assert.rejects(
    () => service.methods.grantCoachRole("admin@example.com", "JUDO2", "NANTES"),
    /e-mail de connexion/
  );
  await assert.rejects(
    () => service.methods.grantCoachRole("lea@example.com", "JUDO1", "NANTES"),
    /réservée aux admins/
  );
});

test("ADMIN-ROLE : « Ajouter un admin » pose seulement l'indicateur d'admin global", async () => {
  const { service, calls } = coachRoleFixture();
  await service.methods.grantAdminRole("admin@example.com", "lea@example.com");

  assert.deepEqual(calls.adminFlags, [["JUDO1", true]]);
  assert.deepEqual(calls.updated, []);
});

test("getAdminsManagement lists pending invitations alongside registered users so invited parents stay visible", async () => {
  const { service } = createTestAdminService(
    {
      "admin@example.com": {
        id_judoka: "ADMIN1",
        profile_type: "JUDOKA",
        role: "ADMIN",
        email: "admin@example.com"
      }
    },
    {
      "parent@example.com": {
        email: "parent@example.com",
        invited_profile_type: "PARENT",
        invited_by: "ADMIN1"
      }
    }
  );

  const management = await service.methods.getAdminsManagement("admin@example.com");

  assert.equal(management.accessInvitations.length, 1);
  assert.equal(management.accessInvitations[0].email, "parent@example.com");
  assert.equal(management.accessInvitations[0].invitedProfileType, "PARENT");
});

function buildUsersByEmail(count) {
  const users = {
    "admin@example.com": {
      id_judoka: "ADMIN1",
      profile_type: "JUDOKA",
      role: "ADMIN",
      email: "admin@example.com",
      prenom: "Ada",
      nom: "AAA"
    }
  };
  for (let index = 1; index <= count; index += 1) {
    const rank = String(index).padStart(2, "0");
    users[`judoka${rank}@example.com`] = {
      id_judoka: `JUDO${rank}`,
      profile_type: "JUDOKA",
      role: "NORMAL",
      email: `judoka${rank}@example.com`,
      prenom: `Prenom${rank}`,
      nom: `NOM${rank}`
    };
  }
  return users;
}

test("PAGE-3 : getAdminsManagement renvoie une page de 10 utilisateurs et le total, sans lire tous les judokas", async () => {
  const { service, calls } = createTestAdminService(buildUsersByEmail(24));

  const management = await service.methods.getAdminsManagement("admin@example.com");

  assert.equal(management.users.length, 10);
  assert.equal(management.totalUsers, 25);
  assert.equal(management.users[0].judokaId, "ADMIN1");
  assert.deepEqual(management.nextCursor, {
    lastName: "NOM09",
    firstName: "Prenom09",
    judokaId: "JUDO09"
  });
  assert.deepEqual(
    management.admins.map((admin) => admin.judokaId),
    ["ADMIN1"]
  );
  assert.deepEqual(calls.pages, [{ search: "", after: null, limit: 10 }]);
  assert.equal(calls.lookups.allJudokas, 0);
});

test("PAGE-3 : getUsersPage lit la page suivante par curseur et envoie la recherche au serveur", async () => {
  const { service, calls } = createTestAdminService(buildUsersByEmail(24));

  const first = await service.methods.getUsersPage("admin@example.com");
  const second = await service.methods.getUsersPage("admin@example.com", {
    after: first.nextCursor
  });
  const third = await service.methods.getUsersPage("admin@example.com", {
    after: second.nextCursor
  });

  assert.deepEqual(calls.pages[1], {
    search: "",
    after: { nom: "NOM09", prenom: "Prenom09", id_judoka: "JUDO09" },
    limit: 10
  });
  assert.equal(second.users[0].judokaId, "JUDO10");
  assert.equal(second.totalUsers, 25);
  assert.deepEqual(
    third.users.map((user) => user.judokaId),
    ["JUDO20", "JUDO21", "JUDO22", "JUDO23", "JUDO24"]
  );
  // Toutes les pages réunies couvrent l'effectif, sans doublon.
  const ids = [...first.users, ...second.users, ...third.users].map((user) => user.judokaId);
  assert.equal(new Set(ids).size, 25);

  const searched = await service.methods.getUsersPage("admin@example.com", { search: "  nom07 " });
  assert.equal(calls.pages[3].search, "nom07");
  assert.deepEqual(
    searched.users.map((user) => user.judokaId),
    ["JUDO07"]
  );
  assert.equal(searched.totalUsers, 1);
  assert.equal(calls.lookups.allJudokas, 0);
});

// ADMIN-2 : « Sans club » et « Non réinscrits » partent au serveur ; un filtre inconnu est refusé.
test("ADMIN-2 : getUsersPage transmet le filtre et la saison en cours au serveur", async () => {
  // Le service de test date du 21/06/2026 : la saison en cours a commencé en septembre 2025.
  const { service, calls } = createTestAdminService(buildUsersByEmail(3));
  const currentSeason = 2025;

  await service.methods.getUsersPage("admin@example.com", { filter: "noClub" });
  await service.methods.getUsersPage("admin@example.com", {
    filter: "notRegistered",
    search: "nom"
  });

  assert.deepEqual(calls.pages, [
    { search: "", after: null, limit: 10, filter: "noClub" },
    {
      search: "nom",
      after: null,
      limit: 10,
      filter: "notRegistered",
      seasonStartYear: currentSeason
    }
  ]);
  await assert.rejects(
    () => service.methods.getUsersPage("admin@example.com", { filter: "everyone" }),
    /Filtre d'utilisateurs inconnu/
  );
});

test("ADMIN-3 : getUsersPage filtre les coachs et cherche aussi par nom de club", async () => {
  const { service, calls } = createTestAdminService(buildUsersByEmail(3));

  await service.methods.getUsersPage("admin@example.com", { filter: "coach" });
  await service.methods.getUsersPage("admin@example.com", { search: "Nantes léa" });

  assert.deepEqual(calls.pages, [
    { search: "", after: null, limit: 10, filter: "coach" },
    { search: "Nantes léa", after: null, limit: 10, clubIdsByWord: { nantes: ["NANTES"] } }
  ]);
});

test("PAGE-3 : getUsersPage est réservé aux admins", async () => {
  const { service, calls } = createTestAdminService(buildUsersByEmail(3));

  await assert.rejects(
    () => service.methods.getUsersPage("judoka01@example.com"),
    /réservée aux admins/
  );
  assert.deepEqual(calls.pages, []);
});

test("deleteAccessInvitation cancels a pending invitation", async () => {
  const { service, calls } = createTestAdminService(
    {
      "admin@example.com": {
        id_judoka: "ADMIN1",
        profile_type: "JUDOKA",
        role: "ADMIN",
        email: "admin@example.com"
      }
    },
    {
      "parent@example.com": {
        email: "parent@example.com",
        invited_profile_type: "PARENT",
        invited_by: "ADMIN1"
      }
    }
  );

  const result = await service.methods.deleteAccessInvitation(
    "admin@example.com",
    "parent@example.com"
  );

  assert.equal(result.success, true);
  assert.deepEqual(calls.removedInvitations, ["parent@example.com"]);
});

test("parent can update category and belt color for a linked child profile", async () => {
  const saved = [];
  const service = createAdminService({
    invitationsRepository: {},
    judokasRepository: {
      getById: async (idJudoka) => ({ id_judoka: idJudoka, genre: "" }),
      saveJudokaInfo: async (
        idJudoka,
        ageCategory,
        weightCategory,
        beltColor,
        gender,
        yearInCategory,
        handedness
      ) => {
        saved.push({
          idJudoka,
          ageCategory,
          weightCategory,
          beltColor,
          gender,
          yearInCategory,
          handedness
        });
      }
    },
    parentLinksRepository: {},
    userContextService: {
      getCurrentUserContext: async () => ({
        user: { id_judoka: "PARENT1", profile_type: "PARENT", role: "NORMAL" },
        judokas: [],
        managedJudokaScope: createManagedJudokaScope(["PARENT1", "CHILD1"])
      })
    },
    buildJudokaId: buildTestJudokaIdGenerator(),
    cleanText,
    createEmail,
    createJudoka,
    createManagedChild,
    createProfileType,
    createHandedness,
    createWeightCategory,
    createYearInCategory,
    normalizeEmail: (value) =>
      String(value || "")
        .trim()
        .toLowerCase()
  });

  const result = await service.methods.saveJudokaInfo(
    "parent@example.com",
    "CHILD1",
    "Minime",
    "-50kg",
    "Orange",
    "Homme",
    "1",
    "Gaucher"
  );

  assert.equal(result.success, true);
  assert.deepEqual(saved, [
    {
      idJudoka: "CHILD1",
      ageCategory: "Minime",
      weightCategory: "-50kg",
      beltColor: "Orange",
      gender: "Homme",
      yearInCategory: "1",
      handedness: "Gaucher"
    }
  ]);
});

test("parent cannot update an unrelated judoka profile", async () => {
  const service = createAdminService({
    invitationsRepository: {},
    judokasRepository: {
      saveJudokaInfo: async () => {
        throw new Error("Unexpected save");
      }
    },
    parentLinksRepository: {},
    userContextService: {
      getCurrentUserContext: async () => ({
        user: { id_judoka: "PARENT1", profile_type: "PARENT", role: "NORMAL" },
        judokas: [],
        managedJudokaScope: createManagedJudokaScope(["PARENT1", "CHILD1"])
      })
    },
    buildJudokaId: buildTestJudokaIdGenerator(),
    cleanText,
    createEmail,
    createJudoka,
    createManagedChild,
    createProfileType,
    createHandedness,
    createWeightCategory,
    createYearInCategory,
    normalizeEmail: (value) =>
      String(value || "")
        .trim()
        .toLowerCase()
  });

  await assert.rejects(
    () => service.methods.saveJudokaInfo("parent@example.com", "OTHER", "Minime", "", "Orange"),
    /Modification de profil non autorisée/
  );
});

test("admin cannot update an unrelated judoka sports profile", async () => {
  const service = createAdminService({
    invitationsRepository: {},
    judokasRepository: {
      saveJudokaInfo: async () => {
        throw new Error("Unexpected save");
      }
    },
    parentLinksRepository: {},
    userContextService: {
      getCurrentUserContext: async () => ({
        user: { id_judoka: "ADMIN1", profile_type: "JUDOKA", role: "ADMIN" },
        judokas: [],
        managedJudokaScope: createManagedJudokaScope([])
      })
    },
    buildJudokaId: buildTestJudokaIdGenerator(),
    cleanText,
    createEmail,
    createJudoka,
    createManagedChild,
    createProfileType,
    createHandedness,
    createWeightCategory,
    createYearInCategory,
    normalizeEmail: (value) =>
      String(value || "")
        .trim()
        .toLowerCase()
  });

  await assert.rejects(
    () => service.methods.saveJudokaInfo("admin@example.com", "OTHER", "Minime", "", "Orange"),
    /Modification de profil non autorisée/
  );
});

test("importUsersCsv links a judoka without email to an already-registered parent", async () => {
  const { service, calls } = createTestAdminService({
    "parent@example.com": {
      id_judoka: "PARENT1",
      profile_type: "PARENT",
      role: "NORMAL",
      email: "parent@example.com"
    }
  });

  const csv =
    "profileType,prenom,nom,email,parentEmail\n" + "JUDOKA,Hugo,Durand,,parent@example.com\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.deepEqual(
    { success: summary.success, imported: summary.imported, failed: summary.failed },
    { success: true, imported: 1, failed: 0 }
  );
  assert.equal(calls.inserted.length, 1);
  assert.equal(calls.inserted[0].judoka.name.firstName, "Hugo");
  assert.deepEqual(calls.links, [{ id_parent: "PARENT1", id_judoka: "JUDO_TEST_1" }]);
});

test("importUsersCsv links a judoka with email to an already-registered parent", async () => {
  const { service, calls } = createTestAdminService({
    "parent@example.com": {
      id_judoka: "PARENT1",
      profile_type: "PARENT",
      role: "NORMAL",
      email: "parent@example.com"
    }
  });

  const csv =
    "profileType,prenom,nom,email,parentEmail\n" +
    "JUDOKA,Hugo,Durand,judoka@example.com,parent@example.com\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.deepEqual(
    { success: summary.success, imported: summary.imported, failed: summary.failed },
    { success: true, imported: 1, failed: 0 }
  );
  assert.equal(calls.inserted.length, 1);
  assert.equal(calls.inserted[0].judoka.accountEmail, "judoka@example.com");
  assert.deepEqual(calls.links, [{ id_parent: "PARENT1", id_judoka: "JUDO_TEST_1" }]);
});

test("importUsersCsv activates an existing named judoka with imported sports profile fields", async () => {
  const { service, calls } = createTestAdminService(
    {},
    {},
    {
      "hugo|durand": {
        id_judoka: "CHILD1",
        profile_type: "JUDOKA",
        role: "NORMAL",
        email: "",
        prenom: "Hugo",
        nom: "Durand"
      }
    }
  );

  const csv =
    "profileType,prenom,nom,email,parentEmail,role,ageCategory,couleur_ceinture,genre,anneeCategorie,lateralite\n" +
    "JUDOKA,Hugo,Durand,judoka@example.com,,,Minime,Orange,Homme,1,Droitier\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, true);
  assert.deepEqual(calls.updated, [
    {
      idJudoka: "CHILD1",
      changes: {
        accountEmail: "judoka@example.com",
        profileType: "JUDOKA",
        ageCategory: "Minime",
        beltColor: "Orange",
        gender: "Homme",
        yearInCategory: "1",
        handedness: "Droitier"
      }
    }
  ]);
});

test("importUsersCsv links an existing judoka account to an already-registered parent", async () => {
  const { service, calls } = createTestAdminService({
    "parent@example.com": {
      id_judoka: "PARENT1",
      profile_type: "PARENT",
      role: "NORMAL",
      email: "parent@example.com"
    },
    "judoka@example.com": {
      id_judoka: "CHILD1",
      profile_type: "JUDOKA",
      role: "NORMAL",
      email: "judoka@example.com",
      prenom: "Hugo",
      nom: "Durand"
    }
  });

  const csv =
    "profileType,prenom,nom,email,parentEmail\n" +
    "JUDOKA,Hugo,Durand,judoka@example.com,parent@example.com\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, true);
  assert.equal(calls.inserted.length, 0);
  assert.deepEqual(calls.links, [{ id_parent: "PARENT1", id_judoka: "CHILD1" }]);
});

test("importUsersCsv rejects a row referencing a parent with neither an account nor an invitation", async () => {
  const { service, calls } = createTestAdminService({});

  const csv =
    "profileType,prenom,nom,email,parentEmail\n" + "JUDOKA,Nina,Durand,,parent@example.com\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, false);
  assert.equal(summary.imported, 0);
  assert.equal(summary.failed, 1);
  assert.match(summary.results[0].message, /Aucune invitation ni compte PARENT trouvé/);
  assert.equal(calls.inserted.length, 0);
  assert.equal(calls.links.length, 0);
});

test("importUsersCsv creates a pending-linked judoka when the parent only has an invitation so far", async () => {
  const { service, calls } = createTestAdminService(
    {},
    {
      "parent@example.com": {
        email: "parent@example.com",
        invited_profile_type: "PARENT"
      }
    }
  );

  const csv =
    "profileType,prenom,nom,email,parentEmail\n" + "JUDOKA,Nina,Durand,,parent@example.com\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, true);
  assert.equal(summary.imported, 1);
  assert.match(summary.results[0].message, /en attente de la première connexion/);
  assert.equal(calls.inserted.length, 1);
  assert.equal(calls.inserted[0].extras.pending_parent_email, "parent@example.com");
  assert.equal(calls.links.length, 0);
});

test("importUsersCsv reuses an existing judoka identified by first and last name instead of duplicating it", async () => {
  const { service, calls } = createTestAdminService(
    {
      "parent@example.com": {
        id_judoka: "PARENT1",
        profile_type: "PARENT",
        role: "NORMAL",
        email: "parent@example.com"
      }
    },
    {},
    {
      "hugo|durand": {
        id_judoka: "JUDO_EXISTING",
        profile_type: "JUDOKA",
        nom: "Durand",
        prenom: "Hugo"
      }
    }
  );

  const csv =
    "profileType,prenom,nom,email,parentEmail\n" + "JUDOKA,Hugo,Durand,,parent@example.com\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, true);
  assert.match(summary.results[0].message, /rattaché au parent/);
  assert.equal(calls.inserted.length, 0);
  assert.deepEqual(calls.links, [{ id_parent: "PARENT1", id_judoka: "JUDO_EXISTING" }]);
});

test("importUsersCsv re-importing the same name twice does not create a duplicate profile", async () => {
  const judokasByName = {};
  const { service, calls } = createTestAdminService({}, {}, judokasByName);

  const csv = "profileType,prenom,nom,email,parentEmail\n" + "JUDOKA,Hugo,Durand,,\n";

  const first = await service.methods.importUsersCsv("admin@example.com", csv);
  assert.equal(calls.inserted.length, 1);
  judokasByName["hugo|durand"] = {
    id_judoka: calls.inserted[0].judoka.judokaId,
    profile_type: "JUDOKA",
    prenom: "Hugo",
    nom: "Durand"
  };

  const second = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(first.success, true);
  assert.equal(second.success, true);
  assert.equal(calls.inserted.length, 1);
  assert.match(second.results[0].message, /aucune modification/);
});

test("importUsersCsv creates a direct parent account profile from an email row", async () => {
  const { service, calls } = createTestAdminService({});

  const csv =
    "profileType,prenom,nom,email,parentEmail\n" + "PARENT,Claire,Durand,parent@example.com,\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, true);
  assert.equal(calls.invitations.length, 0);
  assert.equal(calls.inserted.length, 1);
  assert.equal(calls.inserted[0].judoka.accountEmail, "parent@example.com");
  assert.equal(calls.inserted[0].judoka.profileType, "PARENT");
});

test("importUsersCsv creates a direct judoka account profile from an email row", async () => {
  const { service, calls } = createTestAdminService({});

  const csv =
    "profileType,prenom,nom,email,parentEmail\n" + "JUDOKA,Hugo,Durand,judoka@example.com,\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, true);
  assert.equal(calls.invitations.length, 0);
  assert.equal(calls.inserted.length, 1);
  assert.equal(calls.inserted[0].judoka.accountEmail, "judoka@example.com");
  assert.equal(calls.inserted[0].judoka.profileType, "JUDOKA");
});

test("importUsersCsv links children to a parent created earlier in the same CSV", async () => {
  const { service, calls } = createTestAdminService({});

  const csv =
    "profileType,prenom,nom,email,parentEmail\n" +
    "PARENT,Claire,Durand,parent@example.com,\n" +
    "JUDOKA,Hugo,Durand,,parent@example.com\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, true);
  assert.equal(summary.imported, 2);
  assert.equal(calls.links.length, 1);
  assert.equal(calls.links[0].id_parent, calls.inserted[0].judoka.judokaId);
});

test("importUsersCsv reuses per-file lookups for repeated parent links", async () => {
  const { service, calls } = createTestAdminService({
    "parent@example.com": {
      id_judoka: "PARENT1",
      profile_type: "PARENT",
      role: "NORMAL",
      email: "parent@example.com",
      prenom: "Claire",
      nom: "Durand"
    }
  });

  const csv =
    "profileType,prenom,nom,email,parentEmail\n" +
    "JUDOKA,Hugo,Durand,,parent@example.com\n" +
    "JUDOKA,Nina,Durand,,parent@example.com\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, true);
  assert.equal(calls.links.length, 2);
  assert.deepEqual(calls.lookups.judokaByEmail, ["parent@example.com"]);
  assert.deepEqual(calls.lookups.linksByParent, ["PARENT1"]);
});

test("COACH-ROLE : une ligne COACH de l'import affecte au club de la ligne", async () => {
  const { service, calls } = createTestAdminService({});

  const csv =
    "profileType,prenom,nom,email,parentEmail,role,club\n" +
    "JUDOKA,Karim,Haddad,karim.haddad@example.com,,COACH,Judo Club Nantes\n" +
    "JUDOKA,Sami,Haddad,sami.haddad@example.com,,COACH,\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.imported, 1);
  assert.match(summary.results[1].message, /Un coach s'affecte à un club/);
  assert.equal(calls.inserted.length, 1);
  assert.notEqual(calls.inserted[0].judoka.accessRole, "COACH");
  assert.deepEqual(calls.coachClubs, [[calls.inserted[0].judoka.judokaId, ["NANTES"]]]);
});

test("importUsersCsv rejects a COACH role without an account email", async () => {
  const { service, calls } = createTestAdminService({});

  const csv =
    "profileType,prenom,nom,email,parentEmail,role,club\n" +
    "JUDOKA,Karim,Haddad,,,COACH,Judo Club Nantes\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, false);
  assert.match(summary.results[0].message, /Un coach doit avoir un email/);
  assert.equal(calls.inserted.length, 0);
});

test("COACH-ROLE : un parent importé avec COACH coache le club sans y être inscrit", async () => {
  const { service, calls } = createTestAdminService({});

  const csv =
    "profileType,prenom,nom,email,parentEmail,role,club\n" +
    "PARENT,Claire,Durand,parent@example.com,,COACH,Judo Club Nantes\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, true, JSON.stringify(summary.results));
  assert.equal(calls.inserted.length, 1);
  assert.deepEqual(calls.coachClubs, [[calls.inserted[0].judoka.judokaId, ["NANTES"]]]);
  assert.deepEqual(calls.clubAssignments, []);
});

test("importUsersCsv assigns an age category to a judoka created with an account email", async () => {
  const { service, calls } = createTestAdminService({});

  const csv =
    "profileType,prenom,nom,email,parentEmail,role,ageCategory\n" +
    "JUDOKA,Hugo,Durand,judoka@example.com,,,Minime\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, true);
  assert.equal(calls.inserted[0].extras.categorie_age, "Minime");
});

test("importUsersCsv assigns a belt color to a judoka created with an account email", async () => {
  const { service, calls } = createTestAdminService({});

  const csv =
    "profileType,prenom,nom,email,parentEmail,role,ageCategory,couleur_ceinture\n" +
    "JUDOKA,Hugo,Durand,judoka@example.com,,,Minime,Orange\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, true);
  assert.equal(calls.inserted[0].extras.couleur_ceinture, "Orange");
});

test("importUsersCsv assigns an age category to a managed judoka without an account email", async () => {
  const { service, calls } = createTestAdminService({});

  const csv =
    "profileType,prenom,nom,email,parentEmail,role,ageCategory\n" +
    "JUDOKA,Nina,Durand,,,,Minime\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, true);
  assert.equal(calls.inserted[0].extras.categorie_age, "Minime");
});

test("importUsersCsv assigns a belt color to a managed judoka without an account email", async () => {
  const { service, calls } = createTestAdminService({});

  const csv =
    "profileType,prenom,nom,email,parentEmail,role,ageCategory,couleur_ceinture\n" +
    "JUDOKA,Nina,Durand,,,,Minime,Jaune\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, true);
  assert.equal(calls.inserted[0].extras.couleur_ceinture, "Jaune");
});

test("importUsersCsv assigns gender and year in category to a judoka created with an account email", async () => {
  const { service, calls } = createTestAdminService({});

  const csv =
    "profileType,prenom,nom,email,parentEmail,role,ageCategory,genre,anneeCategorie\n" +
    "JUDOKA,Hugo,Durand,judoka@example.com,,,Minime,Homme,1\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, true);
  assert.equal(calls.inserted[0].extras.genre, "Homme");
  assert.equal(calls.inserted[0].extras.annee_categorie, "1");
});

test("importUsersCsv assigns handedness to a judoka created with an account email", async () => {
  const { service, calls } = createTestAdminService({});

  const csv =
    "profileType,prenom,nom,email,parentEmail,role,ageCategory,genre,anneeCategorie,lateralite\n" +
    "JUDOKA,Hugo,Durand,judoka@example.com,,,Minime,Homme,1,Gaucher\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, true);
  assert.equal(calls.inserted[0].extras.lateralite, "Gaucher");
});

test("importUsersCsv assigns gender and year in category to a managed judoka without an account email", async () => {
  const { service, calls } = createTestAdminService({});

  const csv =
    "profileType,prenom,nom,email,parentEmail,role,ageCategory,genre,anneeCategorie\n" +
    "JUDOKA,Nina,Durand,,,,Minime,Femme,2\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, true);
  assert.equal(calls.inserted[0].extras.genre, "Femme");
  assert.equal(calls.inserted[0].extras.annee_categorie, "2");
});

test("importUsersCsv updates an existing judoka's age category and coaches the row's club instead of failing the row", async () => {
  const { service, calls } = createTestAdminService({
    "judoka@example.com": {
      id_judoka: "CHILD1",
      profile_type: "JUDOKA",
      role: "NORMAL",
      email: "judoka@example.com",
      prenom: "Hugo",
      nom: "Durand",
      categorie_age: "Minime"
    }
  });

  const csv =
    "profileType,prenom,nom,email,parentEmail,role,ageCategory,club\n" +
    "JUDOKA,Hugo,Durand,judoka@example.com,,COACH,Cadet,Judo Club Nantes\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, true);
  assert.equal(summary.failed, 0);
  assert.equal(calls.inserted.length, 0);
  // COACH-ROLE : le rôle vient de l'affectation au club, pas d'une écriture du rôle.
  assert.deepEqual(calls.updated, [{ idJudoka: "CHILD1", changes: { ageCategory: "Cadet" } }]);
  assert.deepEqual(calls.coachClubs, [["CHILD1", ["NANTES"]]]);
  assert.match(summary.results[0].message, /mis à jour/);
});

test("importUsersCsv updates an existing judoka's gender and year in category", async () => {
  const { service, calls } = createTestAdminService({
    "judoka@example.com": {
      id_judoka: "CHILD1",
      profile_type: "JUDOKA",
      role: "NORMAL",
      email: "judoka@example.com",
      prenom: "Hugo",
      nom: "Durand",
      categorie_age: "Cadet",
      genre: "",
      annee_categorie: ""
    }
  });

  const csv =
    "profileType,prenom,nom,email,parentEmail,role,ageCategory,genre,anneeCategorie\n" +
    "JUDOKA,Hugo,Durand,judoka@example.com,,,Cadet,Homme,2\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, true);
  assert.deepEqual(calls.updated, [
    { idJudoka: "CHILD1", changes: { gender: "Homme", yearInCategory: "2" } }
  ]);
  assert.match(summary.results[0].message, /mis à jour/);
});

test("importUsersCsv updates an existing judoka's belt color", async () => {
  const { service, calls } = createTestAdminService({
    "judoka@example.com": {
      id_judoka: "CHILD1",
      profile_type: "JUDOKA",
      role: "NORMAL",
      email: "judoka@example.com",
      prenom: "Hugo",
      nom: "Durand",
      couleur_ceinture: ""
    }
  });

  const csv =
    "profileType,prenom,nom,email,parentEmail,role,ageCategory,couleur_ceinture\n" +
    "JUDOKA,Hugo,Durand,judoka@example.com,,,,Marron\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, true);
  assert.deepEqual(calls.updated, [{ idJudoka: "CHILD1", changes: { beltColor: "Marron" } }]);
  assert.match(summary.results[0].message, /mis à jour/);
});

test("importUsersCsv updates an existing judoka's handedness", async () => {
  const { service, calls } = createTestAdminService({
    "judoka@example.com": {
      id_judoka: "CHILD1",
      profile_type: "JUDOKA",
      role: "NORMAL",
      email: "judoka@example.com",
      prenom: "Hugo",
      nom: "Durand",
      lateralite: ""
    }
  });

  const csv =
    "profileType,prenom,nom,email,parentEmail,role,ageCategory,genre,anneeCategorie,lateralite\n" +
    "JUDOKA,Hugo,Durand,judoka@example.com,,,,,,Droitier\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, true);
  assert.deepEqual(calls.updated, [{ idJudoka: "CHILD1", changes: { handedness: "Droitier" } }]);
  assert.match(summary.results[0].message, /mis à jour/);
});

test("importUsersCsv re-importing an existing judoka without changes leaves their role untouched", async () => {
  const { service, calls } = createTestAdminService({
    "judoka@example.com": {
      id_judoka: "CHILD1",
      profile_type: "JUDOKA",
      role: "COACH",
      email: "judoka@example.com",
      prenom: "Hugo",
      nom: "Durand",
      categorie_age: "Minime"
    }
  });

  const csv =
    "profileType,prenom,nom,email,parentEmail\n" + "JUDOKA,Hugo,Durand,judoka@example.com,\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, true);
  assert.equal(calls.updated.length, 0);
  assert.match(summary.results[0].message, /aucune modification/);
});

test("importUsersCsv updates an existing managed judoka's age category when re-imported by name", async () => {
  const { service, calls } = createTestAdminService(
    {},
    {},
    {
      "nina|durand": {
        id_judoka: "CHILD2",
        profile_type: "JUDOKA",
        prenom: "Nina",
        nom: "Durand",
        categorie_age: "Minime"
      }
    }
  );

  const csv =
    "profileType,prenom,nom,email,parentEmail,role,ageCategory\n" + "JUDOKA,Nina,Durand,,,,Cadet\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, true);
  assert.deepEqual(calls.updated, [{ idJudoka: "CHILD2", changes: { ageCategory: "Cadet" } }]);
  assert.match(summary.results[0].message, /mis à jour/);
});

test("importUsersCsv updates an existing managed judoka re-imported by name without changing their coach role", async () => {
  const { service, calls } = createTestAdminService(
    {},
    {},
    {
      "nina|durand": {
        id_judoka: "CHILD2",
        profile_type: "JUDOKA",
        role: "COACH",
        prenom: "Nina",
        nom: "Durand",
        categorie_age: "Minime"
      }
    }
  );

  const csv =
    "profileType,prenom,nom,email,parentEmail,role,ageCategory\n" +
    "JUDOKA,Nina,Durand,,,NORMAL,Cadet\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, true);
  // COACH-ROLE : « NORMAL » dans l'import ne retire pas un coach ; seules ses affectations comptent.
  assert.deepEqual(calls.updated, [{ idJudoka: "CHILD2", changes: { ageCategory: "Cadet" } }]);
  assert.match(summary.results[0].message, /mis à jour/);
});

test("importUsersCsv updates an existing managed judoka's gender and year in category when re-imported by name", async () => {
  const { service, calls } = createTestAdminService(
    {},
    {},
    {
      "nina|durand": {
        id_judoka: "CHILD2",
        profile_type: "JUDOKA",
        prenom: "Nina",
        nom: "Durand",
        categorie_age: "Minime",
        genre: "",
        annee_categorie: ""
      }
    }
  );

  const csv =
    "profileType,prenom,nom,email,parentEmail,role,ageCategory,genre,anneeCategorie\n" +
    "JUDOKA,Nina,Durand,,,,Minime,Femme,1\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, true);
  assert.deepEqual(calls.updated, [
    { idJudoka: "CHILD2", changes: { gender: "Femme", yearInCategory: "1" } }
  ]);
  assert.match(summary.results[0].message, /mis à jour/);
});

test("importUsersCsv updates an existing managed judoka's belt color when re-imported by name", async () => {
  const { service, calls } = createTestAdminService(
    {},
    {},
    {
      "nina|durand": {
        id_judoka: "CHILD2",
        profile_type: "JUDOKA",
        prenom: "Nina",
        nom: "Durand",
        couleur_ceinture: ""
      }
    }
  );

  const csv =
    "profileType,prenom,nom,email,parentEmail,role,ageCategory,couleur_ceinture\n" +
    "JUDOKA,Nina,Durand,,,,,Jaune\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, true);
  assert.deepEqual(calls.updated, [{ idJudoka: "CHILD2", changes: { beltColor: "Jaune" } }]);
  assert.match(summary.results[0].message, /mis à jour/);
});

test("importUsersCsv updates an existing PARENT row instead of failing it", async () => {
  const { service, calls } = createTestAdminService({
    "parent@example.com": {
      id_judoka: "PARENT1",
      profile_type: "PARENT",
      role: "NORMAL",
      email: "parent@example.com",
      prenom: "Claire",
      nom: "Durand"
    }
  });

  const csv =
    "profileType,prenom,nom,email,parentEmail\n" + "PARENT,Claire,Durand,parent@example.com,\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, true);
  assert.equal(calls.inserted.length, 0);
  assert.match(summary.results[0].message, /aucune modification/);
});

test("importUsersCsv rejects a PARENT row whose email belongs to a different person", async () => {
  const { service } = createTestAdminService({
    "parent@example.com": {
      id_judoka: "PARENT1",
      profile_type: "PARENT",
      role: "NORMAL",
      email: "parent@example.com",
      prenom: "Sophie",
      nom: "Martin"
    }
  });

  const csv =
    "profileType,prenom,nom,email,parentEmail\n" + "PARENT,Claire,Durand,parent@example.com,\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, false);
  assert.match(summary.results[0].message, /correspond déjà à un autre profil parent/);
});

test("importUsersCsv rejects a PARENT row whose email belongs to a JUDOKA account", async () => {
  const { service } = createTestAdminService({
    "parent@example.com": {
      id_judoka: "JUDO1",
      profile_type: "JUDOKA",
      role: "NORMAL",
      email: "parent@example.com",
      prenom: "Claire",
      nom: "Durand"
    }
  });

  const csv =
    "profileType,prenom,nom,email,parentEmail\n" + "PARENT,Claire,Durand,parent@example.com,\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.success, false);
  assert.match(summary.results[0].message, /n'est pas un profil PARENT/);
});

test("importUsersCsv processes the bundled sample file: children link, the already-registered parent is updated", async () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const csv = fs.readFileSync(
    path.join(__dirname, "..", "assets", "sample-users-import.csv"),
    "utf8"
  );

  const { service, calls } = createTestAdminService({
    "parent@example.com": {
      id_judoka: "PARENT1",
      profile_type: "PARENT",
      role: "NORMAL",
      email: "parent@example.com",
      prenom: "Claire",
      nom: "Durand"
    }
  });

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.imported, 4);
  assert.equal(summary.failed, 0);
  assert.equal(calls.links.length, 2);
  assert.ok(calls.links.every((link) => link.id_parent === "PARENT1"));
  assert.deepEqual(
    calls.inserted.map((call) => call.extras && call.extras.couleur_ceinture),
    ["Orange", "Jaune", "Marron"]
  );
  // Colonne club : les trois judokas rejoignent le Judo Club Nantes, et le coach coache ce club.
  assert.equal(calls.clubAssignments.length, 3);
  assert.ok(calls.clubAssignments.every(([, idClub]) => idClub === "NANTES"));
  assert.equal(calls.coachClubs.length, 1);
  assert.deepEqual(calls.coachClubs[0][1], ["NANTES"]);
});

test("CLUBADM-008 : l'import n'inscrit pas dans un second club un judoka inscrit ailleurs (CLUB-007)", async () => {
  const { service, calls } = createTestAdminService({
    "lina@example.com": {
      id_judoka: "LINA",
      profile_type: "JUDOKA",
      role: "NORMAL",
      email: "lina@example.com",
      prenom: "Lina",
      nom: "Martin",
      club_id: "RENNES",
      club_ids: ["RENNES"]
    }
  });
  const csv =
    "profileType,prenom,nom,email,parentEmail,club\nJUDOKA,Lina,Martin,lina@example.com,,Judo Club Nantes\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.failed, 1);
  assert.match(summary.results[0].message, /déjà inscrit dans un autre club/);
  assert.deepEqual(calls.clubAssignments, []);
  assert.deepEqual(calls.updated, []);
});

test("importUsersCsv rejects an unknown club or a club on a parent row without writing", async () => {
  const { service, calls } = createTestAdminService();
  const csv =
    "profileType,prenom,nom,email,parentEmail,club\n" +
    "JUDOKA,Lina,Martin,,,Club Fantôme\n" +
    "PARENT,Sophie,Martin,sophie.martin@example.com,,Judo Club Nantes\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv);

  assert.equal(summary.failed, 2);
  assert.match(summary.results[0].message, /Club inconnu : Club Fantôme/);
  assert.match(summary.results[1].message, /PARENT n'appartient pas à un club/);
  assert.deepEqual(calls.inserted, []);
  assert.deepEqual(calls.clubAssignments, []);
});

// ---------------------------------------------------------------------------------------------
// INSCR-1 / INSCR-2 : réinscription par import, pas de compétition sans inscription à la saison.
// ---------------------------------------------------------------------------------------------

function registrationContext(user, judokas = []) {
  return async () => ({
    user,
    judokas,
    domainUser: toCanonicalJudoka(user),
    managedJudokaScope: createManagedJudokaScope([
      String(user.id_judoka),
      ...judokas.map((row) => String(row.id_judoka))
    ])
  });
}

test("INSCR-1 : l'import inscrit chaque judoka pour la saison choisie et compte les non-réinscrits du club", async () => {
  const known = {
    "hugo@example.com": {
      id_judoka: "J_HUGO",
      email: "hugo@example.com",
      prenom: "Hugo",
      nom: "Durand",
      profile_type: "JUDOKA",
      role: "NORMAL",
      club_id: "NANTES",
      saison_inscription: 2025
    },
    "nina@example.com": {
      id_judoka: "J_NINA",
      email: "nina@example.com",
      prenom: "Nina",
      nom: "Roux",
      profile_type: "JUDOKA",
      role: "NORMAL",
      club_id: "NANTES",
      saison_inscription: 2025
    },
    "parent@example.com": {
      id_judoka: "P1",
      email: "parent@example.com",
      prenom: "Paul",
      nom: "Roux",
      profile_type: "PARENT",
      role: "NORMAL"
    }
  };
  const { service, calls } = createTestAdminService(known);
  const csv =
    "profileType,prenom,nom,email,parentEmail,club\n" +
    "JUDOKA,Hugo,Durand,hugo@example.com,,Judo Club Nantes\n" +
    "PARENT,Paul,Roux,parent@example.com,,\n";

  const summary = await service.methods.importUsersCsv("admin@example.com", csv, 2026);

  assert.equal(summary.success, true);
  // Seul le judoka est inscrit ; le parent n'a pas de saison.
  assert.deepEqual(calls.registrations, [["J_HUGO", 2026]]);
  assert.equal(summary.seasonStartYear, 2026);
  assert.equal(summary.registered, 1);
  // Nina, du même club, absente du fichier : non réinscrite, ses données restent.
  assert.equal(summary.notReregistered, 1);
  assert.equal(calls.removedUsers.length, 0);
});

test("INSCR-1 : sans saison choisie, l'import inscrit pour la saison en cours ; une saison invalide est refusée", async () => {
  const known = {
    "hugo@example.com": {
      id_judoka: "J_HUGO",
      email: "hugo@example.com",
      prenom: "Hugo",
      nom: "Durand",
      profile_type: "JUDOKA",
      role: "NORMAL"
    }
  };
  const { service, calls } = createTestAdminService(known);
  const csv = "profileType,prenom,nom,email,parentEmail\nJUDOKA,Hugo,Durand,hugo@example.com,\n";

  // La date du service de test est le 21/06/2026 : saison 2025-2026.
  const summary = await service.methods.importUsersCsv("admin@example.com", csv);
  assert.equal(summary.seasonStartYear, 2025);
  assert.deepEqual(calls.registrations, [["J_HUGO", 2025]]);

  await assert.rejects(
    () => service.methods.importUsersCsv("admin@example.com", csv, "abc"),
    /Saison de réinscription invalide/
  );
});

test("INSCR-2 : un judoka non réinscrit ne peut pas être ajouté à une compétition club de la nouvelle saison", async () => {
  const seasonByJudoka = { J_OK: 2026, J_OLD: 2025, J_NEVER: null };
  const make = () =>
    createClubCompetitionsService({
      clubCompetitionsRepository: { insert: async () => {}, getById: async () => null },
      competitionsRepository: {
        insertMany: async (rows) => rows.map(() => ({})),
        listByClubCompetition: async () => []
      },
      judokasRepository: {
        listByIds: async (ids) =>
          ids.map((id) => ({
            id_judoka: id,
            prenom: id,
            nom: "TEST",
            categorie_age: "Minime",
            club_id: "NANTES",
            saison_inscription: seasonByJudoka[id]
          }))
      },
      userContextService: {
        getDomainUserContext: async () => ({
          user: { id_judoka: "COACH1", profile_type: "JUDOKA", role: "COACH" },
          domainUser: toCanonicalJudoka({
            id_judoka: "COACH1",
            profile_type: "JUDOKA",
            role: "COACH"
          }),
          managedJudokaScope: createManagedJudokaScope([]),
          coachClubIds: ["NANTES"]
        })
      },
      canManageClubCompetition: permissions.canManageClubCompetition,
      buildClubCompetitionId: () => "CLUB1",
      buildCompetitionId: () => "COMP1",
      createClubCompetition,
      createCompetition
    });
  const input = (date, ids) => ({
    name: "Coupe",
    competitionDate: date,
    ageCategory: "Minime",
    level: "Régional",
    participantJudokaIds: ids
  });

  await assert.rejects(
    () =>
      make().methods.saveClubCompetition(
        "coach@example.com",
        input("2026-10-10", ["J_OK", "J_OLD"])
      ),
    /inscrits pour la saison 2026-2027/
  );
  await assert.rejects(
    () => make().methods.saveClubCompetition("coach@example.com", input("2026-10-10", ["J_NEVER"])),
    /inscrits pour la saison 2026-2027/
  );
  const accepted = await make().methods.saveClubCompetition(
    "coach@example.com",
    input("2026-10-10", ["J_OK"])
  );
  assert.equal(accepted.success, true);
  // Une compétition d'une saison passée accepte un judoka inscrit depuis (saisie après coup).
  const late = await make().methods.saveClubCompetition(
    "coach@example.com",
    input("2026-05-10", ["J_OLD"])
  );
  assert.equal(late.success, true);
});

test("INSCR-2 : une compétition d'un judoka non réinscrit ne passe pas dans la nouvelle saison, l'historique reste modifiable", async () => {
  const parent = { id_judoka: "P1", profile_type: "PARENT", role: "NORMAL" };
  const child = {
    id_judoka: "CHILD1",
    profile_type: "JUDOKA",
    role: "NORMAL",
    saison_inscription: 2025
  };
  const { service } = createTestCompetitionsService({
    competitionsByCompetitionId: {
      OLD: {
        id_competition: "OLD",
        id_judoka: "CHILD1",
        nom: "Tournoi passé",
        date: "2026-03-14",
        categorie_age: "Cadet"
      }
    },
    getDomainUserContext: registrationContext(parent, [child])
  });

  // Une compétition de la saison 2025-2026 se modifie toujours (MULTI-4 : plus aucune création ici).
  const edited = await service.methods.saveCompetition("parent@example.com", {
    competitionId: "OLD",
    ownerJudokaId: "CHILD1",
    name: "Tournoi passé",
    competitionDate: "2026-03-14",
    ageCategory: "Cadet",
    weightCategory: "-55kg"
  });
  assert.equal(edited.success, true);
  // Déplacer une compétition vers la nouvelle saison est refusé.
  await assert.rejects(
    () =>
      service.methods.saveCompetition("parent@example.com", {
        competitionId: "OLD",
        ownerJudokaId: "CHILD1",
        name: "Tournoi passé",
        competitionDate: "2026-09-20",
        ageCategory: "Cadet"
      }),
    /non réinscrit/
  );
});

test("COACH-ROLE : un parent qui coache voit ses enfants et les judokas de son club", async () => {
  const parentCoach = {
    id_judoka: "PAR1",
    profile_type: "PARENT",
    role: "COACH",
    email: "parent@example.com"
  };
  const service = createTestUserContextService(
    { "parent@example.com": parentCoach },
    {
      PAR1: parentCoach,
      KID1: { id_judoka: "KID1", profile_type: "JUDOKA", role: "NORMAL", club_id: "REZE" },
      JUDO1: { id_judoka: "JUDO1", profile_type: "JUDOKA", role: "NORMAL", club_id: "NANTES" },
      OTHER: { id_judoka: "OTHER", profile_type: "JUDOKA", role: "NORMAL", club_id: "ANGERS" }
    },
    { PAR1: ["KID1"] },
    { PAR1: ["NANTES"] }
  );

  const context = await service.getCurrentUserContext("parent@example.com");

  assert.deepEqual(context.judokas.map((judoka) => judoka.id_judoka).sort(), [
    "JUDO1",
    "KID1",
    "PAR1"
  ]);
  assert.equal(context.managedJudokaScope.includes("KID1"), true);
  assert.equal(context.managedJudokaScope.includes("JUDO1"), true);
  assert.equal(context.managedJudokaScope.includes("OTHER"), false);
});

// NOTIF : saveClubCompetition prévient les familles des seules nouvelles inscriptions.
function createNotifyingClubCompetitionsService({ existing = [], notifyConvocations }) {
  let counter = 0;
  return createClubCompetitionsService({
    clubCompetitionsRepository: {
      insert: async () => {},
      update: async () => {},
      getById: async () => ({ id_club_competition: "CLUB1", club_id: "NANTES" })
    },
    competitionsRepository: {
      listByClubCompetition: async () => existing,
      updateClubCompetitionFields: async () => {},
      insertMany: async (rows) =>
        rows.map(({ competition, idCompetition }) => ({
          id_competition: idCompetition,
          id_judoka: competition.ownerJudokaId,
          club_competition_id: competition.clubCompetitionId,
          nom: competition.name,
          date: competition.competitionDate
        }))
    },
    judokasRepository: {
      listByIds: async (ids) =>
        ids.map((id) => ({
          id_judoka: id,
          email: id === "J1" ? "j1@example.com" : "",
          prenom: `Prénom${id}`,
          nom: "TEST",
          categorie_age: "Minime",
          club_id: "NANTES",
          saison_inscription: 2026
        }))
    },
    userContextService: {
      getDomainUserContext: async () => ({
        user: { id_judoka: "COACH1", profile_type: "JUDOKA", role: "COACH" },
        domainUser: toCanonicalJudoka({
          id_judoka: "COACH1",
          profile_type: "JUDOKA",
          role: "COACH"
        }),
        managedJudokaScope: createManagedJudokaScope([]),
        coachClubIds: ["NANTES"]
      })
    },
    canManageClubCompetition: permissions.canManageClubCompetition,
    buildClubCompetitionId: () => "CLUB1",
    buildCompetitionId: () => `COMP${(counter += 1)}`,
    createClubCompetition,
    createCompetition,
    notifyConvocations
  });
}

const NOTIFIED_COMPETITION = {
  name: "Tournoi Nantes",
  competitionDate: "2026-12-12",
  ageCategory: "Minime",
  level: "Régional",
  responseDeadline: "2026-12-10"
};

test("NOTIF : créer une compétition club prévient les familles des judokas inscrits", async () => {
  const notified = [];
  const service = createNotifyingClubCompetitionsService({
    notifyConvocations: async (input) => notified.push(input)
  });
  await service.methods.saveClubCompetition("coach@example.com", {
    ...NOTIFIED_COMPETITION,
    participantJudokaIds: ["J1", "J2"]
  });
  assert.deepEqual(notified, [
    {
      competitionName: "Tournoi Nantes",
      competitionDate: "2026-12-12",
      responseDeadline: "2026-12-10",
      participations: [
        { competitionId: "COMP1", judokaId: "J1", firstName: "PrénomJ1", hasAccount: true },
        { competitionId: "COMP2", judokaId: "J2", firstName: "PrénomJ2", hasAccount: false }
      ]
    }
  ]);
});

const EXISTING_PARTICIPATION = {
  id_competition: "COMP_OLD",
  id_judoka: "J1",
  club_competition_id: "CLUB1",
  nom: "Tournoi Nantes",
  date: "2026-12-12",
  categorie_age: "Minime"
};

test("NOTIF : modifier le lieu sans ajouter de judoka ne prévient personne", async () => {
  const notified = [];
  const service = createNotifyingClubCompetitionsService({
    existing: [EXISTING_PARTICIPATION],
    notifyConvocations: async (input) => notified.push(input)
  });
  await service.methods.saveClubCompetition("coach@example.com", {
    ...NOTIFIED_COMPETITION,
    clubCompetitionId: "CLUB1",
    place: "Gymnase du Breil",
    participantJudokaIds: ["J1"]
  });
  assert.deepEqual(notified, []);
});

test("NOTIF : ajouter un judoka à une compétition club ne prévient que sa famille", async () => {
  const notified = [];
  const service = createNotifyingClubCompetitionsService({
    existing: [EXISTING_PARTICIPATION],
    notifyConvocations: async (input) => notified.push(input)
  });
  await service.methods.saveClubCompetition("coach@example.com", {
    ...NOTIFIED_COMPETITION,
    clubCompetitionId: "CLUB1",
    participantJudokaIds: ["J1", "J2"]
  });
  assert.deepEqual(
    notified.map((input) => input.participations.map((row) => row.judokaId)),
    [["J2"]]
  );
});

test("NOTIF : un envoi en échec n'empêche pas d'enregistrer la compétition club", async () => {
  const service = createNotifyingClubCompetitionsService({
    notifyConvocations: async () => {
      throw new Error("service push indisponible");
    }
  });
  const result = await service.methods.saveClubCompetition("coach@example.com", {
    ...NOTIFIED_COMPETITION,
    participantJudokaIds: ["J1"]
  });
  assert.equal(result.success, true);
});
