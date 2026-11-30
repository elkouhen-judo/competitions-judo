# Rappels de convocation — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal :** rappels push J-5 et veille des compétitions club. **Spec :** `docs/superpowers/specs/2026-11-30-rappels-convocation-design.md`

## Global Constraints
- Jamais « Absent ». Une seule fois par participation et par rappel. Secret `CRON_SECRET` obligatoire.

## Review Focus
1. Tâche lancée deux fois le même jour : aucun doublon (colonnes posées après envoi) — test Task 2.
2. Participation sans appareil abonné : marquée quand même (pas de relance infinie) — test Task 2.
3. Date limite passée : pas de « avant le » — test Task 1.
4. Requête sans secret : 401 — test Task 3.
5. Heure d'été : envoi à 19 h — documenté (VCL).

### Task 1 : messages (domaine)
`core/domain/notifications/convocation-notification.ts` : `buildReminderMessages({ kind: "j5" | "veille", participations: ReminderParticipation[], parentIdsByChild, today })` ; `buildConvocationMessages` n'écrit plus « avant le » si la limite est passée. Tests `tests/convocation-notification.test.js`.

### Task 2 : schéma, repository, service
Colonnes dans le schéma ; `competitionsRepository.listReminderCandidates(date, kind)` et `markRemindersSent(ids, kind)` ; `pushNotificationsService.sendReminders(today)` (J+5 et J+1, envoi attendu, marquage). Tests `tests/supabase-schema.test.js`, `tests/repository-mapping.test.js`, `tests/push-notifications.test.js`.

### Task 3 : tâche planifiée
`api/convocation-reminders.js` (modèle `api/ffjudo-sync.js`), cron dans `vercel.json`, règles NOTIF-009 à NOTIF-011 et spec-tech. Tests `tests/vercel-deployment.test.js`.
