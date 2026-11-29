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
  const deadline = input.responseDeadline ? ` avant le ${formatDay(deadlineFormat, input.responseDeadline)}` : "";

  return input.participations.flatMap((participation) => {
    const url = `/#/competition?competition=${encodeURIComponent(participation.competitionId)}`;
    const tag = `convocation-${participation.competitionId}`;
    const toParents = (input.parentIdsByChild[participation.judokaId] || []).map((parentId) => ({
      recipientJudokaId: parentId,
      title,
      body: `Confirmez la présence de ${participation.firstName}${deadline}`,
      url,
      tag
    }));
    const toJudoka = participation.hasAccount
      ? [{ recipientJudokaId: participation.judokaId, title, body: `Confirmez votre présence${deadline}`, url, tag }]
      : [];
    return [...toJudoka, ...toParents];
  });
}
