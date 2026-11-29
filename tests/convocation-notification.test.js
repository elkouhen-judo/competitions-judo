// NOTIF : messages push envoyés quand un coach inscrit un judoka à une compétition club.
const test = require("node:test");
const assert = require("./helpers/relaxed-assert");

const {
  buildConvocationMessages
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
