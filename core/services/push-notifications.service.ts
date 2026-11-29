// NOTIF : abonnement des appareils et envoi Web Push des convocations.
import { buildConvocationMessages, type ConvocationParticipation } from "../domain/notifications/convocation-notification";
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

  async function deliver(input: ConvocationNotificationInput): Promise<void> {
    if (!sendWebPush || !input.participations.length) {
      return;
    }
    const links = await parentLinksRepository.listByChildren(input.participations.map((row) => row.judokaId));
    const parentIdsByChild: Record<string, string[]> = {};
    links.forEach((link) => {
      (parentIdsByChild[String(link.id_judoka)] ||= []).push(String(link.id_parent));
    });
    const messages = buildConvocationMessages({ ...input, parentIdsByChild, today: today() });
    if (!messages.length) {
      return;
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
    isEnabled: () => Boolean(sendWebPush)
  };
}
