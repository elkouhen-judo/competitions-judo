// NOTIF : messages push envoyés quand un coach inscrit un judoka à une compétition club.
const test = require("node:test");
const assert = require("./helpers/relaxed-assert");

const {
  buildConvocationMessages,
  buildReminderMessages
} = require("../core/domain/notifications/convocation-notification");

const BASE = {
  competitionName: "Tournoi de Nantes",
  competitionDate: "2026-12-12",
  responseDeadline: "2026-12-10",
  today: "2026-11-29"
};

test("NOTIF : le parent d'un enfant sans compte est prévenu au prénom de l'enfant", () => {
  const messages = buildConvocationMessages({
    ...BASE,
    participations: [
      { competitionId: "COMP1", judokaId: "LEA", firstName: "Léa", hasAccount: false }
    ],
    parentIdsByChild: { LEA: ["P1"] }
  });
  assert.deepEqual(messages, [
    {
      recipientJudokaId: "P1",
      title: "Convocation : Tournoi de Nantes, sam. 12 déc.",
      body: "Confirmez la présence de Léa avant le 10 déc.",
      url: "/#/competition?competition=COMP1",
      tag: "convocation-COMP1"
    }
  ]);
});

test("NOTIF : un judoka avec compte est prévenu lui-même", () => {
  const messages = buildConvocationMessages({
    ...BASE,
    participations: [
      { competitionId: "COMP2", judokaId: "J1", firstName: "Tom", hasAccount: true }
    ],
    parentIdsByChild: {}
  });
  assert.equal(messages.length, 1);
  assert.equal(messages[0].recipientJudokaId, "J1");
  assert.equal(messages[0].body, "Confirmez votre présence avant le 10 déc.");
});

test("NOTIF : un judoka avec compte et deux parents donne trois messages", () => {
  const messages = buildConvocationMessages({
    ...BASE,
    participations: [
      { competitionId: "COMP2", judokaId: "J1", firstName: "Tom", hasAccount: true }
    ],
    parentIdsByChild: { J1: ["P1", "P2"] }
  });
  assert.deepEqual(messages.map((message) => message.recipientJudokaId).sort(), ["J1", "P1", "P2"]);
});

test("NOTIF : sans date limite, le corps s'arrête au prénom", () => {
  const [message] = buildConvocationMessages({
    ...BASE,
    responseDeadline: "",
    participations: [
      { competitionId: "COMP1", judokaId: "LEA", firstName: "Léa", hasAccount: false }
    ],
    parentIdsByChild: { LEA: ["P1"] }
  });
  assert.equal(message.body, "Confirmez la présence de Léa");
});

test("NOTIF : une compétition déjà passée ne prévient personne", () => {
  const messages = buildConvocationMessages({
    ...BASE,
    today: "2026-12-15",
    participations: [
      { competitionId: "COMP1", judokaId: "LEA", firstName: "Léa", hasAccount: true }
    ],
    parentIdsByChild: { LEA: ["P1"] }
  });
  assert.deepEqual(messages, []);
});

test("NOTIF : un parent de deux enfants inscrits reçoit deux messages distincts", () => {
  const messages = buildConvocationMessages({
    ...BASE,
    participations: [
      { competitionId: "COMP1", judokaId: "LEA", firstName: "Léa", hasAccount: false },
      { competitionId: "COMP3", judokaId: "TOM", firstName: "Tom", hasAccount: false }
    ],
    parentIdsByChild: { LEA: ["P1"], TOM: ["P1"] }
  });
  assert.deepEqual(
    messages.map((message) => [message.recipientJudokaId, message.body, message.tag]),
    [
      ["P1", "Confirmez la présence de Léa avant le 10 déc.", "convocation-COMP1"],
      ["P1", "Confirmez la présence de Tom avant le 10 déc.", "convocation-COMP3"]
    ]
  );
});

test("NOTIF : une date limite déjà passée n'est plus citée", () => {
  const [message] = buildConvocationMessages({
    ...BASE,
    today: "2026-12-11",
    participations: [
      { competitionId: "COMP1", judokaId: "LEA", firstName: "Léa", hasAccount: false }
    ],
    parentIdsByChild: { LEA: ["P1"] }
  });
  assert.equal(message.body, "Confirmez la présence de Léa");
});

const REMINDER = {
  competitionId: "COMP1",
  judokaId: "LEA",
  firstName: "Léa",
  gender: "Femme",
  hasAccount: false,
  presence: "",
  competitionName: "Tournoi de Nantes",
  competitionDate: "2026-12-12",
  responseDeadline: "2026-12-10",
  place: "Gymnase du Breil"
};

test("NOTIF-009 : le rappel J-5 demande la réponse à une famille sans réponse", () => {
  const messages = buildReminderMessages({
    kind: "j5",
    participations: [REMINDER],
    parentIdsByChild: { LEA: ["P1"] },
    today: "2026-12-07"
  });
  assert.deepEqual(messages, [
    {
      recipientJudokaId: "P1",
      title: "Rappel : Tournoi de Nantes, sam. 12 déc.",
      body: "Confirmez la présence de Léa avant le 10 déc.",
      url: "/#/competition?competition=COMP1",
      tag: "rappel-j5-COMP1"
    }
  ]);
});

test("NOTIF-009 : le rappel J-5 d'un judoka présent confirme qu'il est attendu", () => {
  const messages = buildReminderMessages({
    kind: "j5",
    participations: [
      { ...REMINDER, presence: "PRESENT" },
      {
        ...REMINDER,
        competitionId: "COMP2",
        judokaId: "TOM",
        firstName: "Tom",
        gender: "Homme",
        presence: "PRESENT",
        hasAccount: true
      }
    ],
    parentIdsByChild: { LEA: ["P1"] },
    today: "2026-12-07"
  });
  assert.deepEqual(
    messages.map((message) => [message.recipientJudokaId, message.body]),
    [
      ["P1", "Léa est attendue."],
      ["TOM", "Vous êtes attendu."]
    ]
  );
});

test("NOTIF-010 : la veille, le rappel donne le lieu, et s'en passe sans lieu", () => {
  const messages = buildReminderMessages({
    kind: "veille",
    participations: [
      { ...REMINDER, presence: "PRESENT" },
      {
        ...REMINDER,
        competitionId: "COMP2",
        judokaId: "TOM",
        firstName: "Tom",
        gender: "",
        place: ""
      }
    ],
    parentIdsByChild: { LEA: ["P1"], TOM: ["P1"] },
    today: "2026-12-11"
  });
  assert.deepEqual(
    messages.map((message) => [message.title, message.body, message.tag]),
    [
      ["Demain : Tournoi de Nantes", "Léa est attendue · Gymnase du Breil", "rappel-veille-COMP1"],
      ["Demain : Tournoi de Nantes", "Confirmez la présence de Tom", "rappel-veille-COMP2"]
    ]
  );
});

test("NOTIF-009 : un judoka absent n'est jamais rappelé", () => {
  const messages = buildReminderMessages({
    kind: "veille",
    participations: [{ ...REMINDER, presence: "ABSENT", hasAccount: true }],
    parentIdsByChild: { LEA: ["P1"] },
    today: "2026-12-11"
  });
  assert.deepEqual(messages, []);
});
