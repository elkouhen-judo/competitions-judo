import { inFilter, selectByIdBatches, uniqueIds } from "../shared/query";
import type { PushSubscriptionRow, SupabaseRestDeps } from "./types";

export interface PushSubscriptionsRepository {
  /** NOTIF : un appareil réabonné par un autre compte passe à ce compte. */
  upsert(row: Pick<PushSubscriptionRow, "endpoint" | "id_judoka" | "p256dh" | "auth">): Promise<void>;
  removeByEndpoint(endpoint: string): Promise<void>;
  listByJudokaIds(judokaIds: string[]): Promise<PushSubscriptionRow[]>;
  markSuccess(endpoints: string[]): Promise<void>;
}

const COLUMNS = "select=endpoint,id_judoka,p256dh,auth";

export default function createPushSubscriptionsRepository(deps: SupabaseRestDeps): PushSubscriptionsRepository {
  const { supabaseDelete, supabasePatch, supabaseSelect, supabaseUpsertMany, eqFilter } = deps;

  async function upsert(row: Pick<PushSubscriptionRow, "endpoint" | "id_judoka" | "p256dh" | "auth">): Promise<void> {
    if (!supabaseUpsertMany) {
      throw new Error("supabaseUpsertMany requis pour enregistrer un abonnement.");
    }
    await supabaseUpsertMany("push_subscriptions", [row], "endpoint");
  }

  async function removeByEndpoint(endpoint: string): Promise<void> {
    await supabaseDelete("push_subscriptions", eqFilter("endpoint", endpoint));
  }

  async function listByJudokaIds(judokaIds: string[]): Promise<PushSubscriptionRow[]> {
    return selectByIdBatches(judokaIds, (batchIds) =>
      supabaseSelect<PushSubscriptionRow>(
        "push_subscriptions",
        `${COLUMNS}&${inFilter("id_judoka", batchIds)}&order=endpoint.asc`
      )
    );
  }

  async function markSuccess(endpoints: string[]): Promise<void> {
    const unique = uniqueIds(endpoints);
    if (!unique.length) {
      return;
    }
    await supabasePatch("push_subscriptions", inFilter("endpoint", unique), {
      last_success_at: new Date().toISOString()
    });
  }

  return { listByJudokaIds, markSuccess, removeByEndpoint, upsert };
}
