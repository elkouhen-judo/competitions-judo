// NOTIF : abonnement des appareils et envoi Web Push des convocations.
import {
  buildConvocationMessages,
  buildReminderMessages,
  type ConvocationMessage,
  type ConvocationParticipation,
  type ReminderKind
} from "../domain/notifications/convocation-notification";
import type { CompetitionsRepository } from "../repositories/competitions.repository";
import type { JudokasRepository } from "../repositories/judokas.repository";
import type { ParentLinksRepository } from "../repositories/parent-links.repository";
import type { PushSubscriptionsRepository } from "../repositories/push-subscriptions.repository";

export interface WebPushSubscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export type SendWebPush = (subscription: WebPushSubscription, payload: object) => Promise<void>;

export interface PushNotificationsServiceDeps {
  pushSubscriptionsRepository: PushSubscriptionsRepository;
  parentLinksRepository: Pick<ParentLinksRepository, "listByChildren">;
  userContextService: { getIdentity(email: string): Promise<{ user: { id_judoka: string } } | null> };
  sendWebPush: SendWebPush | null;
  today: () => string;
  timeoutMs?: number;
  /** NOTIF-011 : rappels J-5 et veille (tâche planifiée). */
  competitionsRepository?: Pick<CompetitionsRepository, "listReminderCandidates" | "markRemindersSent">;
  judokasRepository?: Pick<JudokasRepository, "listByIds">;
}

export interface ConvocationNotificationInput {
  competitionName: string;
  competitionDate: string;
  responseDeadline: string;
  participations: ConvocationParticipation[];
}

const GONE_STATUSES = new Set([404, 410]);
const MAX_ENDPOINT_LENGTH = 1024;
const MAX_KEY_LENGTH = 256;
// Le serveur n'envoie qu'aux services push des navigateurs : jamais à une adresse choisie par l'utilisateur.
const PUSH_SERVICE_HOSTS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/];

function isPushServiceEndpoint(endpoint: string): boolean {
  if (endpoint.length > MAX_ENDPOINT_LENGTH) return false;
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && !url.port && PUSH_SERVICE_HOSTS.some((host) => host.test(url.hostname));
  } catch (_error) {
    return false;
  }
}

function readSubscription(input: unknown): WebPushSubscription {
  const source = (input || {}) as Partial<WebPushSubscription>;
  const endpoint = String(source.endpoint || "");
  const p256dh = String(source.keys?.p256dh || "");
  const auth = String(source.keys?.auth || "");
  if (!isPushServiceEndpoint(endpoint) || !p256dh || !auth || p256dh.length > MAX_KEY_LENGTH || auth.length > MAX_KEY_LENGTH) {
    throw new Error("Abonnement invalide.");
  }
  return { endpoint, keys: { p256dh, auth } };
}

export default function createPushNotificationsService(deps: PushNotificationsServiceDeps) {
  const { pushSubscriptionsRepository, parentLinksRepository, userContextService, sendWebPush, today } = deps;
  const timeoutMs = deps.timeoutMs ?? 3000;

  async function requireAccountId(email: string): Promise<string> {
    const identity = await userContextService.getIdentity(email);
    if (!identity) {
      throw new Error("Accès non autorisé.");
    }
    return String(identity.user.id_judoka);
  }

  async function subscribePush(email: string, input: unknown) {
    const subscription = readSubscription(input);
    const idJudoka = await requireAccountId(email);
    await pushSubscriptionsRepository.upsert({
      endpoint: subscription.endpoint,
      id_judoka: idJudoka,
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth
    });
    return { success: true as const };
  }

  async function unsubscribePush(email: string, input: { endpoint?: unknown } = {}) {
    await requireAccountId(email);
    const endpoint = String(input.endpoint || "");
    if (endpoint) {
      await pushSubscriptionsRepository.removeByEndpoint(endpoint);
    }
    return { success: true as const };
  }

  async function parentIdsByChildOf(judokaIds: string[]): Promise<Record<string, string[]>> {
    const links = await parentLinksRepository.listByChildren(judokaIds);
    const parentIdsByChild: Record<string, string[]> = {};
    links.forEach((link) => {
      (parentIdsByChild[String(link.id_judoka)] ||= []).push(String(link.id_parent));
    });
    return parentIdsByChild;
  }

  // Envoie chaque message sur chaque appareil de son destinataire ; renvoie le nombre d'envois réussis.
  async function sendMessages(messages: ConvocationMessage[]): Promise<number> {
    if (!sendWebPush || !messages.length) {
      return 0;
    }
    const subscriptions = await pushSubscriptionsRepository.listByJudokaIds(
      messages.map((message) => message.recipientJudokaId)
    );
    const delivered: string[] = [];
    await Promise.all(
      messages.flatMap(({ recipientJudokaId, ...payload }) =>
        subscriptions
          .filter((row) => row.id_judoka === recipientJudokaId)
          .map(async (row) => {
            try {
              await sendWebPush({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, payload);
              delivered.push(row.endpoint);
            } catch (error) {
              if (GONE_STATUSES.has(Number((error as { statusCode?: number }).statusCode))) {
                await pushSubscriptionsRepository.removeByEndpoint(row.endpoint);
              } else {
                console.warn("[notif] Envoi push en échec.", (error as Error).message);
              }
            }
          })
      )
    );
    if (delivered.length) {
      await pushSubscriptionsRepository.markSuccess(delivered);
    }
    return delivered.length;
  }

  async function deliver(input: ConvocationNotificationInput): Promise<void> {
    if (!sendWebPush || !input.participations.length) {
      return;
    }
    const parentIdsByChild = await parentIdsByChildOf(input.participations.map((row) => row.judokaId));
    await sendMessages(buildConvocationMessages({ ...input, parentIdsByChild, today: today() }));
  }

  function addDays(isoDate: string, days: number): string {
    const date = new Date(`${isoDate}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  }

  // NOTIF-011 : tâche quotidienne ; chaque participation n'est rappelée qu'une fois par rappel.
  async function sendReminders(): Promise<{ j5: number; veille: number; sent: number }> {
    const report = { j5: 0, veille: 0, sent: 0 };
    if (!sendWebPush || !deps.competitionsRepository || !deps.judokasRepository) {
      return report;
    }
    const competitionsRepository = deps.competitionsRepository;
    const judokasRepository = deps.judokasRepository;
    const day = today();
    const plan: [ReminderKind, number][] = [
      ["j5", 5],
      ["veille", 1]
    ];
    for (const [kind, offset] of plan) {
      const candidates = await competitionsRepository.listReminderCandidates(addDays(day, offset), kind);
      if (!candidates.length) continue;
      const judokaIds = [...new Set(candidates.map((row) => String(row.id_judoka)))];
      const [judokas, parentIdsByChild] = await Promise.all([
        judokasRepository.listByIds(judokaIds),
        parentIdsByChildOf(judokaIds)
      ]);
      const judokasById = new Map(judokas.map((row) => [String(row.id_judoka), row]));
      const participations = candidates.map((row) => {
        const judoka = judokasById.get(String(row.id_judoka));
        const event = (row as { club_competitions?: { lieu?: string; date_limite_reponse?: string | null } }).club_competitions || {};
        return {
          competitionId: String(row.id_competition),
          judokaId: String(row.id_judoka),
          firstName: String(judoka?.prenom || ""),
          gender: String(judoka?.genre || ""),
          hasAccount: Boolean(judoka?.email),
          presence: String(row.presence || ""),
          competitionName: String(row.nom || ""),
          competitionDate: String(row.date || ""),
          responseDeadline: String(event.date_limite_reponse || ""),
          place: String(event.lieu || "")
        };
      });
      report.sent += await sendMessages(buildReminderMessages({ kind, participations, parentIdsByChild, today: day }));
      await competitionsRepository.markRemindersSent(
        candidates.map((row) => String(row.id_competition)),
        kind
      );
      report[kind] = candidates.length;
    }
    return report;
  }

  // Plafond : l'enregistrement du coach n'attend jamais plus de `timeoutMs` ni n'échoue.
  async function notifyConvocations(input: ConvocationNotificationInput): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ceiling = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, timeoutMs);
    });
    const sending = deliver(input).catch((error) => {
      console.warn("[notif] Notification de convocation en échec.", (error as Error).message);
    });
    await Promise.race([sending, ceiling]);
    clearTimeout(timer);
  }

  return {
    methods: { subscribePush, unsubscribePush },
    notifyConvocations,
    sendReminders,
    isEnabled: () => Boolean(sendWebPush)
  };
}
