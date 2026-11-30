// NOTIF : abonnement des appareils et envoi Web Push des convocations.
const test = require("node:test");
const assert = require("./helpers/relaxed-assert");

const createPushNotificationsService = require("../core/services/push-notifications.service");

const SUBSCRIPTION = {
  endpoint: "https://fcm.googleapis.com/fcm/send/dev1",
  keys: { p256dh: "KEY", auth: "AUTH" }
};

function createFakes({
  subscriptions = [],
  parentLinks = [],
  identity = { user: { id_judoka: "P1" } }
} = {}) {
  const calls = { upserts: [], removed: [], listed: [], success: [], sent: [] };
  const pushSubscriptionsRepository = {
    upsert: async (row) => calls.upserts.push(row),
    removeByEndpoint: async (endpoint) => calls.removed.push(endpoint),
    listByJudokaIds: async (ids) => {
      calls.listed.push(ids);
      return subscriptions.filter((row) => ids.includes(row.id_judoka));
    },
    markSuccess: async (endpoints) => calls.success.push(endpoints)
  };
  const parentLinksRepository = {
    listByChildren: async (ids) => parentLinks.filter((link) => ids.includes(link.id_judoka))
  };
  const userContextService = { getIdentity: async () => identity };
  return { calls, pushSubscriptionsRepository, parentLinksRepository, userContextService };
}

const CONVOCATION = {
  competitionName: "Tournoi de Nantes",
  competitionDate: "2026-12-12",
  responseDeadline: "2026-12-10",
  participations: [{ competitionId: "COMP1", judokaId: "LEA", firstName: "Léa", hasAccount: false }]
};

test("NOTIF : un appareil s'abonne au nom du compte connecté", async () => {
  const fakes = createFakes({ identity: { user: { id_judoka: "P2" } } });
  const service = createPushNotificationsService({
    ...fakes,
    sendWebPush: async () => {},
    today: () => "2026-11-29"
  });
  await service.methods.subscribePush("parent@example.com", SUBSCRIPTION);
  assert.deepEqual(fakes.calls.upserts, [
    {
      endpoint: "https://fcm.googleapis.com/fcm/send/dev1",
      id_judoka: "P2",
      p256dh: "KEY",
      auth: "AUTH"
    }
  ]);
});

test("NOTIF : un abonnement sans compte ou à une adresse non https est refusé", async () => {
  const anonymous = createFakes({ identity: null });
  const service = createPushNotificationsService({
    ...anonymous,
    sendWebPush: async () => {},
    today: () => "2026-11-29"
  });
  await assert.rejects(
    service.methods.subscribePush("x@example.com", SUBSCRIPTION),
    /Accès non autorisé/
  );

  const fakes = createFakes();
  const other = createPushNotificationsService({
    ...fakes,
    sendWebPush: async () => {},
    today: () => "2026-11-29"
  });
  await assert.rejects(
    other.methods.subscribePush("p@example.com", {
      ...SUBSCRIPTION,
      endpoint: "http://push.example/dev1"
    }),
    /Abonnement invalide/
  );
  assert.equal(fakes.calls.upserts.length, 0);
});

test("NOTIF : se désabonner retire l'appareil", async () => {
  const fakes = createFakes();
  const service = createPushNotificationsService({
    ...fakes,
    sendWebPush: async () => {},
    today: () => "2026-11-29"
  });
  await service.methods.unsubscribePush("p@example.com", { endpoint: "https://push.example/dev1" });
  assert.deepEqual(fakes.calls.removed, ["https://push.example/dev1"]);
});

test("NOTIF : une convocation part sur chaque appareil des parents de l'enfant", async () => {
  const fakes = createFakes({
    parentLinks: [{ id_parent: "P1", id_judoka: "LEA" }],
    subscriptions: [
      { endpoint: "https://push.example/a", id_judoka: "P1", p256dh: "K1", auth: "A1" },
      { endpoint: "https://push.example/b", id_judoka: "P1", p256dh: "K2", auth: "A2" }
    ]
  });
  const sent = [];
  const service = createPushNotificationsService({
    ...fakes,
    sendWebPush: async (subscription, payload) =>
      sent.push([subscription.endpoint, subscription.keys, payload]),
    today: () => "2026-11-29"
  });
  await service.notifyConvocations(CONVOCATION);
  const payload = {
    title: "Convocation : Tournoi de Nantes, sam. 12 déc.",
    body: "Confirmez la présence de Léa avant le 10 déc.",
    url: "/#/competition?competition=COMP1",
    tag: "convocation-COMP1"
  };
  assert.deepEqual(sent, [
    ["https://push.example/a", { p256dh: "K1", auth: "A1" }, payload],
    ["https://push.example/b", { p256dh: "K2", auth: "A2" }, payload]
  ]);
  assert.deepEqual(fakes.calls.success, [["https://push.example/a", "https://push.example/b"]]);
});

test("NOTIF : un appareil disparu (410 ou 404) est supprimé, une erreur 500 le garde", async () => {
  const fakes = createFakes({
    parentLinks: [{ id_parent: "P1", id_judoka: "LEA" }],
    subscriptions: [
      { endpoint: "https://push.example/gone", id_judoka: "P1", p256dh: "K", auth: "A" },
      { endpoint: "https://push.example/missing", id_judoka: "P1", p256dh: "K", auth: "A" },
      { endpoint: "https://push.example/down", id_judoka: "P1", p256dh: "K", auth: "A" }
    ]
  });
  const statusByEndpoint = { gone: 410, missing: 404, down: 500 };
  const service = createPushNotificationsService({
    ...fakes,
    sendWebPush: async (subscription) => {
      const error = new Error("push refusé");
      error.statusCode = statusByEndpoint[subscription.endpoint.split("/").pop()];
      throw error;
    },
    today: () => "2026-11-29"
  });
  await service.notifyConvocations(CONVOCATION);
  assert.deepEqual(fakes.calls.removed.sort(), [
    "https://push.example/gone",
    "https://push.example/missing"
  ]);
});

test("NOTIF : un envoi qui ne répond pas ne retient pas l'enregistrement au-delà du plafond", async () => {
  const fakes = createFakes({
    parentLinks: [{ id_parent: "P1", id_judoka: "LEA" }],
    subscriptions: [
      { endpoint: "https://push.example/slow", id_judoka: "P1", p256dh: "K", auth: "A" }
    ]
  });
  const service = createPushNotificationsService({
    ...fakes,
    sendWebPush: () => new Promise(() => {}),
    today: () => "2026-11-29",
    timeoutMs: 50
  });
  const startedAt = Date.now();
  await service.notifyConvocations(CONVOCATION);
  assert.ok(Date.now() - startedAt < 500);
});

test("NOTIF : sans clés VAPID, rien n'est lu ni envoyé", async () => {
  const fakes = createFakes({ parentLinks: [{ id_parent: "P1", id_judoka: "LEA" }] });
  const service = createPushNotificationsService({
    ...fakes,
    sendWebPush: null,
    today: () => "2026-11-29"
  });
  assert.equal(service.isEnabled(), false);
  await service.notifyConvocations(CONVOCATION);
  assert.deepEqual(fakes.calls.listed, []);
});

test("NOTIF : les clés VAPID sont lues ensemble, ou pas du tout", () => {
  const { getVapidConfig } = require("../core/config/env.js");
  const saved = { ...process.env };
  try {
    delete process.env.VAPID_PUBLIC_KEY;
    process.env.VAPID_PRIVATE_KEY = "PRIV";
    process.env.VAPID_SUBJECT = "mailto:contact@example.com";
    assert.equal(getVapidConfig(), null);
    process.env.VAPID_PUBLIC_KEY = "PUB";
    assert.deepEqual(getVapidConfig(), {
      publicKey: "PUB",
      privateKey: "PRIV",
      subject: "mailto:contact@example.com"
    });
  } finally {
    process.env = saved;
  }
});

test("NOTIF : web-push se charge en CommonJS, sans dépendre de require(esm) de Node", () => {
  const manifest = require("web-push/package.json");
  assert.notEqual(manifest.type, "module");
});

test("NOTIF : seuls les services de notification connus sont acceptés comme appareil", async () => {
  const fakes = createFakes();
  const service = createPushNotificationsService({
    ...fakes,
    sendWebPush: async () => {},
    today: () => "2026-11-29"
  });
  const subscribe = (endpoint) =>
    service.methods.subscribePush("p@example.com", { ...SUBSCRIPTION, endpoint });
  for (const endpoint of [
    "https://evil.example/push",
    "https://internal.vercel.app/hook",
    "https://fcm.googleapis.com.evil.example/x",
    `https://fcm.googleapis.com/fcm/send/${"a".repeat(1100)}`
  ]) {
    await assert.rejects(subscribe(endpoint), /Abonnement invalide/);
  }
  for (const endpoint of [
    "https://fcm.googleapis.com/fcm/send/abc",
    "https://web.push.apple.com/QABC",
    "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://wns2-db5p.notify.windows.com/w/?token=abc"
  ]) {
    await subscribe(endpoint);
  }
  assert.equal(fakes.calls.upserts.length, 4);
});

function createReminderFakes({
  candidates = { j5: [], veille: [] },
  subscriptions = [],
  parentLinks = []
} = {}) {
  const fakes = createFakes({ subscriptions, parentLinks });
  const reminderCalls = { listed: [], marked: [] };
  fakes.competitionsRepository = {
    listReminderCandidates: async (date, kind) => {
      reminderCalls.listed.push([date, kind]);
      return candidates[kind];
    },
    markRemindersSent: async (ids, kind) => reminderCalls.marked.push([kind, ids])
  };
  fakes.judokasRepository = {
    listByIds: async (ids) =>
      ids.map((id) => ({
        id_judoka: id,
        prenom: id === "LEA" ? "Léa" : "Tom",
        genre: id === "LEA" ? "Femme" : "Homme",
        email: ""
      }))
  };
  return { fakes, reminderCalls };
}

const CANDIDATE = {
  id_competition: "COMP1",
  id_judoka: "LEA",
  nom: "Tournoi de Nantes",
  date: "2026-12-12",
  presence: "",
  club_competitions: { lieu: "Gymnase du Breil", date_limite_reponse: "2026-12-10" }
};

test("NOTIF-011 : les rappels J-5 et veille partent puis sont notés, même sans appareil abonné", async () => {
  const { fakes, reminderCalls } = createReminderFakes({
    candidates: {
      j5: [CANDIDATE],
      veille: [
        {
          ...CANDIDATE,
          id_competition: "COMP9",
          id_judoka: "TOM",
          date: "2026-12-08",
          presence: "PRESENT"
        }
      ]
    },
    parentLinks: [
      { id_parent: "P1", id_judoka: "LEA" },
      { id_parent: "P2", id_judoka: "TOM" }
    ],
    subscriptions: [
      { endpoint: "https://fcm.googleapis.com/fcm/send/a", id_judoka: "P1", p256dh: "K", auth: "A" }
    ]
  });
  const sent = [];
  const service = createPushNotificationsService({
    ...fakes,
    sendWebPush: async (subscription, payload) =>
      sent.push([subscription.endpoint, payload.title, payload.body]),
    today: () => "2026-12-07"
  });
  const report = await service.sendReminders();
  assert.deepEqual(reminderCalls.listed, [
    ["2026-12-12", "j5"],
    ["2026-12-08", "veille"]
  ]);
  assert.deepEqual(sent, [
    [
      "https://fcm.googleapis.com/fcm/send/a",
      "Rappel : Tournoi de Nantes, sam. 12 déc.",
      "Confirmez la présence de Léa avant le 10 déc."
    ]
  ]);
  assert.deepEqual(reminderCalls.marked, [
    ["j5", ["COMP1"]],
    ["veille", ["COMP9"]]
  ]);
  assert.deepEqual(report, { j5: 1, veille: 1, sent: 1 });
});

test("NOTIF-011 : sans clés VAPID, aucun rappel n'est lu ni noté", async () => {
  const { fakes, reminderCalls } = createReminderFakes({
    candidates: { j5: [CANDIDATE], veille: [] }
  });
  const service = createPushNotificationsService({
    ...fakes,
    sendWebPush: null,
    today: () => "2026-12-07"
  });
  assert.deepEqual(await service.sendReminders(), { j5: 0, veille: 0, sent: 0 });
  assert.deepEqual(reminderCalls, { listed: [], marked: [] });
});
