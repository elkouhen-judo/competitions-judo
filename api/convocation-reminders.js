const crypto = require("node:crypto");

// NOTIF-011 : rappels J-5 et veille, déclenchés chaque jour par Vercel Cron (vercel.json),
// qui envoie « Authorization: Bearer <CRON_SECRET> ». Toute autre requête est refusée.
function hasValidSecret(authorization, secret) {
  if (!secret) {
    return false;
  }
  const expected = Buffer.from(`Bearer ${secret}`);
  const received = Buffer.from(String(authorization || ""));
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
}

function createConvocationRemindersHandler({ getCronSecret, sendReminders }) {
  return async function convocationRemindersHandler(req, res) {
    if (!hasValidSecret(req.headers.authorization, getCronSecret())) {
      res.status(401).json({ error: "Non autorisé." });
      return;
    }
    try {
      const report = await sendReminders();
      console.log(JSON.stringify({ convocationReminders: report }));
      res.status(200).json(report);
    } catch (error) {
      console.error(JSON.stringify({ convocationReminders: "exception", error: error.message }));
      res.status(500).json({ error: error.message || "Erreur serveur." });
    }
  };
}

module.exports = createConvocationRemindersHandler({
  getCronSecret: () => require("./_core").getCronSecret(),
  sendReminders: () => require("./_core").sendConvocationReminders()
});
module.exports.createConvocationRemindersHandler = createConvocationRemindersHandler;
