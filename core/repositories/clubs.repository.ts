import { inFilter, uniqueIds } from "../shared/query";
import type { ClubAdminRow, ClubRow, CoachClubRow, MembershipRequestRow, SupabaseRestDeps } from "./types";

export interface ClubsRepository {
  listAll(): Promise<ClubRow[]>;
  listByIds(clubIds: string[]): Promise<ClubRow[]>;
  getById(idClub: string): Promise<ClubRow | null>;
  insert(club: ClubRow): Promise<ClubRow | null>;
  rename(idClub: string, nom: string): Promise<ClubRow | null>;
  remove(idClub: string): Promise<void>;
  listCoachLinks(): Promise<CoachClubRow[]>;
  listClubIdsByCoach(idCoach: string): Promise<string[]>;
  replaceCoachClubs(idCoach: string, clubIds: string[]): Promise<void>;
  /** CLUBADM-001 : liens admin ↔ club, de tous les clubs ou des clubs donnés. */
  listAdminLinks(clubIds?: string[]): Promise<ClubAdminRow[]>;
  addClubAdmin(idAdmin: string, idClub: string): Promise<void>;
  removeClubAdmin(idAdmin: string, idClub: string): Promise<void>;
  /** CLUBADM-008 : demandes de deuxième appartenance, filtrées par judokas, clubs ou statut. */
  listMembershipRequests(filter: {
    judokaIds?: string[];
    clubIds?: string[];
    status?: MembershipRequestRow["status"];
  }): Promise<MembershipRequestRow[]>;
  getMembershipRequest(idRequest: string): Promise<MembershipRequestRow | null>;
  insertMembershipRequest(row: Pick<MembershipRequestRow, "id_judoka" | "id_club" | "requested_by">): Promise<void>;
  /** Décide une demande encore en attente ; null si elle ne l'est plus (décision concurrente). */
  closeMembershipRequest(
    idRequest: string,
    patch: Pick<MembershipRequestRow, "status"> & { decided_by: string; decided_at: string }
  ): Promise<MembershipRequestRow | null>;
}

const REQUEST_COLUMNS = "select=id_request,id_judoka,id_club,requested_by,status,created_at,decided_by,decided_at";

export default function createClubsRepository(deps: SupabaseRestDeps): ClubsRepository {
  const { supabaseDelete, supabaseInsert, supabasePatch, supabaseSelect, supabaseSelectOne, eqFilter } = deps;

  async function listAll(): Promise<ClubRow[]> {
    return supabaseSelect<ClubRow>("clubs", "select=id_club,nom&order=nom.asc,id_club.asc");
  }

  // INIT-1 : les clubs d'un coach sont filtrés par la requête.
  async function listByIds(clubIds: string[]): Promise<ClubRow[]> {
    const ids = uniqueIds(clubIds);
    if (!ids.length) {
      return [];
    }
    return supabaseSelect<ClubRow>("clubs", `select=id_club,nom&${inFilter("id_club", ids)}&order=nom.asc,id_club.asc`);
  }

  async function getById(idClub: string): Promise<ClubRow | null> {
    return supabaseSelectOne<ClubRow>("clubs", `select=id_club,nom&${eqFilter("id_club", idClub)}`);
  }

  async function insert(club: ClubRow): Promise<ClubRow | null> {
    return supabaseInsert<ClubRow>("clubs", { id_club: club.id_club, nom: club.nom });
  }

  async function rename(idClub: string, nom: string): Promise<ClubRow | null> {
    return supabasePatch<ClubRow>("clubs", eqFilter("id_club", idClub), { nom });
  }

  async function remove(idClub: string): Promise<void> {
    await supabaseDelete("clubs", eqFilter("id_club", idClub));
  }

  async function listCoachLinks(): Promise<CoachClubRow[]> {
    return supabaseSelect<CoachClubRow>("coach_clubs", "select=id_coach,id_club&order=id_coach.asc,id_club.asc");
  }

  async function listClubIdsByCoach(idCoach: string): Promise<string[]> {
    const rows = await supabaseSelect<CoachClubRow>(
      "coach_clubs",
      `select=id_club&${eqFilter("id_coach", idCoach)}&order=id_club.asc`
    );
    return rows.map((row) => String(row.id_club));
  }

  async function replaceCoachClubs(idCoach: string, clubIds: string[]): Promise<void> {
    await supabaseDelete("coach_clubs", eqFilter("id_coach", idCoach));
    for (const idClub of [...new Set(clubIds.map(String))]) {
      await supabaseInsert<CoachClubRow>("coach_clubs", { id_coach: idCoach, id_club: idClub });
    }
  }

  async function listAdminLinks(clubIds?: string[]): Promise<ClubAdminRow[]> {
    const order = "order=id_club.asc,id_admin.asc";
    if (clubIds === undefined) {
      return supabaseSelect<ClubAdminRow>("club_admins", `select=id_admin,id_club&${order}`);
    }
    const ids = uniqueIds(clubIds);
    if (!ids.length) {
      return [];
    }
    return supabaseSelect<ClubAdminRow>("club_admins", `select=id_admin,id_club&${inFilter("id_club", ids)}&${order}`);
  }

  async function addClubAdmin(idAdmin: string, idClub: string): Promise<void> {
    await supabaseInsert<ClubAdminRow>("club_admins", { id_admin: idAdmin, id_club: idClub });
  }

  async function removeClubAdmin(idAdmin: string, idClub: string): Promise<void> {
    await supabaseDelete("club_admins", `${eqFilter("id_admin", idAdmin)}&${eqFilter("id_club", idClub)}`);
  }

  async function listMembershipRequests(filter: {
    judokaIds?: string[];
    clubIds?: string[];
    status?: MembershipRequestRow["status"];
  }): Promise<MembershipRequestRow[]> {
    const parts = [REQUEST_COLUMNS];
    if (filter.judokaIds) {
      const ids = uniqueIds(filter.judokaIds);
      if (!ids.length) return [];
      parts.push(inFilter("id_judoka", ids));
    }
    if (filter.clubIds) {
      const ids = uniqueIds(filter.clubIds);
      if (!ids.length) return [];
      parts.push(inFilter("id_club", ids));
    }
    if (filter.status) parts.push(eqFilter("status", filter.status));
    parts.push("order=created_at.desc");
    return supabaseSelect<MembershipRequestRow>("club_membership_requests", parts.join("&"));
  }

  async function getMembershipRequest(idRequest: string): Promise<MembershipRequestRow | null> {
    return supabaseSelectOne<MembershipRequestRow>(
      "club_membership_requests",
      `${REQUEST_COLUMNS}&${eqFilter("id_request", idRequest)}`
    );
  }

  async function insertMembershipRequest(
    row: Pick<MembershipRequestRow, "id_judoka" | "id_club" | "requested_by">
  ): Promise<void> {
    await supabaseInsert("club_membership_requests", { ...row, status: "pending" });
  }

  async function closeMembershipRequest(
    idRequest: string,
    patch: Pick<MembershipRequestRow, "status"> & { decided_by: string; decided_at: string }
  ): Promise<MembershipRequestRow | null> {
    return supabasePatch<MembershipRequestRow>(
      "club_membership_requests",
      `${eqFilter("id_request", idRequest)}&${eqFilter("status", "pending")}`,
      patch
    );
  }

  return {
    listMembershipRequests,
    getMembershipRequest,
    insertMembershipRequest,
    closeMembershipRequest,
    listAdminLinks,
    addClubAdmin,
    removeClubAdmin,
    listAll,
    listByIds,
    getById,
    insert,
    rename,
    remove,
    listCoachLinks,
    listClubIdsByCoach,
    replaceCoachClubs
  };
}
