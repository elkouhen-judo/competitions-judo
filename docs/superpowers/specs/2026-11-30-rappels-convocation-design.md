# Rappels de convocation J-5 et veille — design

Date : 2026-11-30. Statut : validé.

## Objectif
Rappeler par notification push une compétition club aux familles 5 jours avant et la veille.

## Décisions
- Tâche Vercel quotidienne `0 17 * * *` (18 h l'hiver, 19 h l'été à Paris) sur `/api/convocation-reminders`, protégée par `CRON_SECRET`.
- Participations de compétitions club seulement, datées de J+5 (rappel J-5) ou J+1 (veille), réponse « Sans réponse » ou « Présent » ; jamais « Absent ».
- Destinataires : parents liés et judoka avec compte (comme NOTIF-002).
- Textes : J-5 « Rappel : <compétition>, <date> » / sans réponse « Confirmez la présence de <Prénom> avant le <limite> », présent « <Prénom> est attendu(e). » ; veille « Demain : <compétition> » / « Confirmez la présence de <Prénom> · <lieu> » ou « <Prénom> est attendu(e) · <lieu> ». Sans lieu, « · lieu » disparaît ; date limite passée ou absente, « avant le » disparaît (aussi pour la notification d'inscription). Judoka : « Confirmez votre présence », « Vous êtes attendu(e) ».
- Approche A : colonnes `competitions.rappel_j5_envoye_le` et `rappel_veille_envoye_le` ; une participation n'est rappelée qu'une fois par rappel. Pas de rattrapage d'un jour manqué. Tous les envois sont attendus (pas de plafond de 3 s).
- Toucher le rappel ouvre la compétition.

## Approches écartées
- B (sans mémoire) : doublons si la tâche tourne deux fois.
- C (table générique) : plus lourd que le besoin.
