// NOTIF : messages push d'une convocation, construits sans accès réseau ni horloge.

export interface ConvocationParticipation {
  competitionId: string;
  judokaId: string;
  firstName: string;
  hasAccount: boolean;
}

export interface ConvocationMessage {
  recipientJudokaId: string;
  title: string;
  body: string;
  url: string;
  tag: string;
}

const competitionDateFormat = new Intl.DateTimeFormat("fr-FR", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC"
});
const deadlineFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });

function formatDay(format: Intl.DateTimeFormat, isoDate: string): string {
  return format.format(new Date(`${isoDate}T00:00:00Z`));
}

// CONV-007 : après la date limite, la famille ne peut plus répondre : on l'envoie vers le coach.
function isDeadlinePassed(responseDeadline: string, today: string): boolean {
  return Boolean(responseDeadline) && responseDeadline < today;
}

function closedParentBody(firstName: string, ending: string): string {
  return `La date limite est passée : contactez le coach si ${firstName} participe${ending || "."}`;
}

function closedJudokaBody(ending: string): string {
  return `La date limite est passée : contactez le coach si vous participez${ending || "."}`;
}

// Une date limite absente ou déjà passée n'est pas citée.
function formatDeadline(responseDeadline: string, today: string): string {
  return responseDeadline && responseDeadline >= today ? ` avant le ${formatDay(deadlineFormat, responseDeadline)}` : "";
}

export function buildConvocationMessages(input: {
  competitionName: string;
  competitionDate: string;
  responseDeadline: string;
  participations: ConvocationParticipation[];
  parentIdsByChild: Record<string, string[]>;
  today: string;
}): ConvocationMessage[] {
  if (!input.competitionDate || input.competitionDate < input.today) {
    return [];
  }
  const title = `Convocation : ${input.competitionName}, ${formatDay(competitionDateFormat, input.competitionDate)}`;
  const deadline = formatDeadline(input.responseDeadline, input.today);
  const closed = isDeadlinePassed(input.responseDeadline, input.today);

  return input.participations.flatMap((participation) => {
    const url = `/#/competition?competition=${encodeURIComponent(participation.competitionId)}`;
    const tag = `convocation-${participation.competitionId}`;
    const toParents = (input.parentIdsByChild[participation.judokaId] || []).map((parentId) => ({
      recipientJudokaId: parentId,
      title,
      body: closed
        ? closedParentBody(participation.firstName, "")
        : `Confirmez la présence de ${participation.firstName}${deadline}`,
      url,
      tag
    }));
    const toJudoka = participation.hasAccount
      ? [
          {
            recipientJudokaId: participation.judokaId,
            title,
            body: closed ? closedJudokaBody("") : `Confirmez votre présence${deadline}`,
            url,
            tag
          }
        ]
      : [];
    return [...toJudoka, ...toParents];
  });
}

export type ReminderKind = "j5" | "veille";

export interface ReminderParticipation extends ConvocationParticipation {
  gender: string;
  presence: string;
  competitionName: string;
  competitionDate: string;
  responseDeadline: string;
  place: string;
}

function expected(gender: string): string {
  return gender === "Femme" ? "attendue" : gender === "Homme" ? "attendu" : "attendu(e)";
}

// NOTIF-009 / NOTIF-010 : rappels J-5 et veille ; une famille « Absent » n'est jamais rappelée.
export function buildReminderMessages(input: {
  kind: ReminderKind;
  participations: ReminderParticipation[];
  parentIdsByChild: Record<string, string[]>;
  today: string;
}): ConvocationMessage[] {
  return input.participations
    .filter((participation) => participation.presence !== "ABSENT")
    .flatMap((participation) => {
      const isPresent = participation.presence === "PRESENT";
      const title =
        input.kind === "veille"
          ? `Demain : ${participation.competitionName}`
          : `Rappel : ${participation.competitionName}, ${formatDay(competitionDateFormat, participation.competitionDate)}`;
      const suffix =
        input.kind === "veille"
          ? participation.place
            ? ` · ${participation.place}`
            : ""
          : formatDeadline(participation.responseDeadline, input.today);
      const ending = input.kind === "veille" || !isPresent ? suffix : "";
      // CONV-007 : sans réponse après la date limite, le rappel ne demande plus de confirmer.
      const closed = !isPresent && isDeadlinePassed(participation.responseDeadline, input.today);
      const parentBody = isPresent
        ? `${participation.firstName} est ${expected(participation.gender)}${ending || "."}`
        : closed
          ? closedParentBody(participation.firstName, ending)
          : `Confirmez la présence de ${participation.firstName}${ending}`;
      const judokaBody = isPresent
        ? `Vous êtes ${expected(participation.gender)}${ending || "."}`
        : closed
          ? closedJudokaBody(ending)
          : `Confirmez votre présence${ending}`;
      const url = `/#/competition?competition=${encodeURIComponent(participation.competitionId)}`;
      const tag = `rappel-${input.kind}-${participation.competitionId}`;
      const toJudoka = participation.hasAccount
        ? [{ recipientJudokaId: participation.judokaId, title, body: judokaBody, url, tag }]
        : [];
      const toParents = (input.parentIdsByChild[participation.judokaId] || []).map((parentId) => ({
        recipientJudokaId: parentId,
        title,
        body: parentBody,
        url,
        tag
      }));
      return [...toJudoka, ...toParents];
    });
}
