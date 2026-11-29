import { normalizeBeltColor } from "../domain/access/belt-color";
import { getJudokaClubIds, toCanonicalJudoka, toInvitationReadModel } from "./domain-adapters";
import {
  applyImportProfileUpdatesToRow,
  buildChangedImportProfileUpdates,
  hasImportProfileUpdates,
  toJudokaRepositoryExtras,
  type ImportProfileOptions
} from "./admin-import-mapping";
import type { ClubsRepository } from "../repositories/clubs.repository";
import type { AccessInvitationRow, JudokaRow } from "../repositories/types";
import type { CompetitionsRepository } from "../repositories/competitions.repository";
import type { InvitationsRepository } from "../repositories/invitations.repository";
import type { JudokasRepository } from "../repositories/judokas.repository";
import type { ParentLinksRepository } from "../repositories/parent-links.repository";
import type { RpcMethods, UserImportRowResult, UsersPage, UsersPageRequest } from "../types";
import type { UserContextService } from "./user-context.service";
import type { createEmail } from "../domain/access/email";
import type { createJudoka, createManagedChild } from "../domain/access/judoka";
import type { createProfileType } from "../domain/access/profile-type";
import type {
  createHandedness,
  createWeightCategory,
  createYearInCategory
} from "../domain/category-reference";
import { parseCsv } from "../shared/csv";
import { getSeasonStartYear } from "../domain/season";

/** PAGE-3 : taille d'une page de la liste des utilisateurs. */
const USERS_PAGE_SIZE = 10;

type AdminMethods = Pick<
  RpcMethods,
  | "deleteAccessInvitation"
  | "deleteUser"
  | "getAdminsManagement"
  | "getUsersPage"
  | "grantAdminRole"
  | "grantCoachRole"
  | "removeClubCoach"
  | "getClubCandidates"
  | "importUsersCsv"
  | "revokeAdminRole"
  | "saveJudokaInfo"
>;

type AdminClubsRepository = Pick<
  ClubsRepository,
  "listAll" | "listClubIdsByCoach" | "replaceCoachClubs" | "listCoachLinks" | "listAdminLinks"
>;

/** CLUBADM-001 : l'admin global gère tout ; un admin de club, ses clubs seulement. */
export interface AccessScope {
  user: JudokaRow;
  isGlobalAdmin: boolean;
  clubIds: string[];
}

export interface AdminServiceDeps {
  clubsRepository?: AdminClubsRepository;
  competitionsRepository: CompetitionsRepository;
  invitationsRepository: InvitationsRepository;
  judokasRepository: JudokasRepository;
  parentLinksRepository: ParentLinksRepository;
  userContextService: UserContextService;
  buildJudokaId: () => string;
  cleanText: (value: unknown) => string;
  createEmail: typeof createEmail;
  createJudoka: typeof createJudoka;
  createManagedChild: typeof createManagedChild;
  createProfileType: typeof createProfileType;
  createHandedness: typeof createHandedness;
  createWeightCategory: typeof createWeightCategory;
  createYearInCategory: typeof createYearInCategory;
  getCurrentDate?: () => string;
  normalizeEmail: (value: unknown) => string;
}

export interface AdminService {
  getAccessInvitation(email: string): Promise<AccessInvitationRow | null>;
  methods: AdminMethods;
}

interface UserImportContext {
  invitationsByEmail: Map<string, AccessInvitationRow | null>;
  judokasByEmail: Map<string, JudokaRow | null>;
  judokasByName: Map<string, JudokaRow | null>;
  linksByParent: Map<string, Set<string>>;
}

interface UserImportControllerDeps {
  judokasRepository: JudokasRepository;
  clubsRepository?: AdminClubsRepository;
  parentLinksRepository: ParentLinksRepository;
  userContextService: UserContextService;
  buildJudokaId: () => string;
  cleanText: (value: unknown) => string;
  createEmail: typeof createEmail;
  createJudoka: typeof createJudoka;
  createManagedChild: typeof createManagedChild;
  createProfileType: typeof createProfileType;
  createHandedness: typeof createHandedness;
  createYearInCategory: typeof createYearInCategory;
  normalizeEmail: (value: unknown) => string;
  requireAccessManager: (email: string) => Promise<AccessScope>;
  getAccessInvitation: (email: string) => Promise<AccessInvitationRow | null>;
  getCurrentDate: () => string;
}

// CSV import concern: resolving each row against existing judokas/invitations/parent
// links (with a per-import cache to avoid repeat lookups) and creating or updating
// accounts as needed. Kept separate from admin management (grant/revoke/delete) below.
function createUserImportController(deps: UserImportControllerDeps) {
  const {
    judokasRepository,
    clubsRepository,
    parentLinksRepository,
    userContextService,
    buildJudokaId,
    cleanText,
    createEmail,
    createJudoka,
    createManagedChild,
    createProfileType,
    createHandedness,
    createYearInCategory,
    normalizeEmail,
    requireAccessManager,
    getAccessInvitation
  } = deps;

  function createUserImportContext(): UserImportContext {
    return {
      invitationsByEmail: new Map(),
      judokasByEmail: new Map(),
      judokasByName: new Map(),
      linksByParent: new Map()
    };
  }

  function getNameCacheKey(prenom: string, nom: string): string {
    return `${cleanText(prenom).toLowerCase()}|${cleanText(nom).toLowerCase()}`;
  }

  function cacheJudokaForImport(context: UserImportContext, judoka: JudokaRow | null): void {
    if (!judoka) {
      return;
    }
    const email = normalizeEmail(judoka.email);
    if (email) {
      context.judokasByEmail.set(email, judoka);
    }
    const prenom = cleanText(judoka.prenom);
    const nom = cleanText(judoka.nom);
    if (prenom && nom) {
      context.judokasByName.set(getNameCacheKey(prenom, nom), judoka);
    }
  }

  async function getCachedJudokaByEmail(
    context: UserImportContext,
    email: string
  ): Promise<JudokaRow | null> {
    const normalizedEmail = normalizeEmail(email);
    if (!normalizedEmail) {
      return null;
    }
    if (context.judokasByEmail.has(normalizedEmail)) {
      return context.judokasByEmail.get(normalizedEmail) || null;
    }

    const judoka = await judokasRepository.getByEmail(normalizedEmail);
    context.judokasByEmail.set(normalizedEmail, judoka);
    cacheJudokaForImport(context, judoka);
    return judoka;
  }

  async function getCachedCurrentUser(
    context: UserImportContext,
    email: string
  ): Promise<JudokaRow | null> {
    const normalizedEmail = normalizeEmail(email);
    if (!normalizedEmail) {
      return null;
    }
    if (context.judokasByEmail.has(normalizedEmail)) {
      return context.judokasByEmail.get(normalizedEmail) || null;
    }

    const judoka = await userContextService.getCurrentUser(normalizedEmail);
    context.judokasByEmail.set(normalizedEmail, judoka);
    cacheJudokaForImport(context, judoka);
    return judoka;
  }

  async function getCachedJudokaByName(
    context: UserImportContext,
    prenom: string,
    nom: string
  ): Promise<JudokaRow | null> {
    const key = getNameCacheKey(prenom, nom);
    if (context.judokasByName.has(key)) {
      return context.judokasByName.get(key) || null;
    }

    const judoka = await judokasRepository.getByName(prenom, nom);
    context.judokasByName.set(key, judoka);
    cacheJudokaForImport(context, judoka);
    return judoka;
  }

  async function getCachedAccessInvitation(
    context: UserImportContext,
    email: string
  ): Promise<AccessInvitationRow | null> {
    const normalizedEmail = normalizeEmail(email);
    if (!normalizedEmail) {
      return null;
    }
    if (context.invitationsByEmail.has(normalizedEmail)) {
      return context.invitationsByEmail.get(normalizedEmail) || null;
    }

    const invitation = await getAccessInvitation(normalizedEmail);
    context.invitationsByEmail.set(normalizedEmail, invitation);
    return invitation;
  }

  async function createAccountProfile(
    context: UserImportContext,
    profileType: "JUDOKA" | "PARENT",
    prenom: string,
    nom: string,
    rawEmail: string,
    options: ImportProfileOptions = {}
  ): Promise<{ idJudoka: string; email: string; message: string }> {
    const accountEmail = createEmail(rawEmail);
    const existingUser = await getCachedCurrentUser(context, accountEmail);
    if (existingUser) {
      const profileLabel = profileType === "JUDOKA" ? "judoka" : "parent";
      if (existingUser.profile_type !== profileType) {
        throw new Error(`${accountEmail} n'est pas un profil ${profileType}.`);
      }
      const sameFirstName = cleanText(existingUser.prenom).toLowerCase() === prenom.toLowerCase();
      const sameLastName = cleanText(existingUser.nom).toLowerCase() === nom.toLowerCase();
      if (!sameFirstName || !sameLastName) {
        throw new Error(`${accountEmail} correspond déjà à un autre profil ${profileLabel}.`);
      }

      const updates = buildChangedImportProfileUpdates(existingUser, options);
      if (profileType === "JUDOKA") {
        if (hasImportProfileUpdates(updates)) {
          await judokasRepository.update(existingUser.id_judoka, updates);
          cacheJudokaForImport(context, applyImportProfileUpdatesToRow(existingUser, updates));
        }
      }

      return {
        idJudoka: existingUser.id_judoka,
        email: accountEmail,
        message: hasImportProfileUpdates(updates)
          ? `Profil ${profileLabel} existant mis à jour.`
          : `Profil ${profileLabel} existant, aucune modification.`
      };
    }

    const existingByName = await getCachedJudokaByName(context, prenom, nom);
    if (existingByName) {
      if (existingByName.profile_type !== profileType) {
        throw new Error(`${prenom} ${nom} existe déjà avec un autre type de profil.`);
      }
      if (existingByName.email) {
        throw new Error("Ce profil dispose déjà d'un email de connexion.");
      }

      await judokasRepository.update(existingByName.id_judoka, {
        accountEmail,
        profileType,
        ...(options.accessRole ? { role: options.accessRole } : {}),
        ...(options.ageCategory ? { ageCategory: options.ageCategory } : {}),
        ...(options.beltColor ? { beltColor: options.beltColor } : {}),
        ...(options.gender ? { gender: options.gender } : {}),
        ...(options.yearInCategory ? { yearInCategory: options.yearInCategory } : {}),
        ...(options.handedness ? { handedness: options.handedness } : {})
      });
      cacheJudokaForImport(context, {
        ...existingByName,
        email: accountEmail,
        profile_type: profileType,
        ...(options.accessRole ? { role: options.accessRole } : {}),
        ...toJudokaRepositoryExtras(options)
      });
      return {
        idJudoka: existingByName.id_judoka,
        email: accountEmail,
        message: "Profil existant activé avec son email."
      };
    }

    const idJudoka = buildJudokaId();
    await judokasRepository.insert(
      createJudoka({
        judokaId: idJudoka,
        accountEmail,
        firstName: prenom,
        lastName: nom,
        profileType,
        accessRole: options.accessRole || "NORMAL"
      }),
      {
        ...toJudokaRepositoryExtras(options)
      }
    );
    cacheJudokaForImport(context, {
      id_judoka: idJudoka,
      email: accountEmail,
      prenom,
      nom,
      profile_type: profileType,
      role: options.accessRole || "NORMAL",
      categorie_age: options.ageCategory || "",
      couleur_ceinture: options.beltColor || "",
      genre: options.gender || "",
      annee_categorie: options.yearInCategory || "",
      lateralite: options.handedness || ""
    });

    return {
      idJudoka,
      email: accountEmail,
      message: profileType === "PARENT" ? "Profil parent créé." : "Profil judoka créé."
    };
  }

  async function linkChildToParent(
    context: UserImportContext,
    parent: JudokaRow,
    idJudoka: string
  ): Promise<boolean> {
    let links = context.linksByParent.get(parent.id_judoka);
    if (!links) {
      const existingLinks = await parentLinksRepository.listByParent(parent.id_judoka);
      links = new Set(existingLinks.map((link) => String(link.id_judoka)));
      context.linksByParent.set(parent.id_judoka, links);
    }

    const alreadyLinked = links.has(String(idJudoka));
    if (alreadyLinked) {
      return false;
    }

    await parentLinksRepository.insert({ id_parent: parent.id_judoka, id_judoka: idJudoka });
    links.add(String(idJudoka));
    return true;
  }

  async function importUserRow(
    context: UserImportContext,
    row: Record<string, string>
  ): Promise<{ email: string | null; message: string }> {
    const profileType = createProfileType(row.profiletype);
    const prenom = cleanText(row.prenom);
    const nom = cleanText(row.nom);
    if (!prenom || !nom) {
      throw new Error("Prénom et nom obligatoires.");
    }

    const rawEmail = cleanText(row.email);
    const rawParentEmail = cleanText(row.parentemail);
    const ageCategory = cleanText(row.agecategory);
    const beltColor = normalizeBeltColor(cleanText(row.couleur_ceinture));
    const gender = cleanText(row.genre);
    const yearInCategory = createYearInCategory(cleanText(row.anneecategorie), ageCategory);
    const handedness = createHandedness(cleanText(row.lateralite));
    const rawRole = cleanText(row.role).toUpperCase();
    if (rawRole && rawRole !== "NORMAL" && rawRole !== "COACH") {
      throw new Error("Rôle invalide pour l'import (NORMAL ou COACH).");
    }

    if (profileType === "PARENT") {
      if (rawParentEmail) {
        throw new Error("Un profil PARENT ne peut pas avoir de parentEmail.");
      }
      if (!rawEmail) {
        throw new Error("Email obligatoire pour un profil PARENT.");
      }
      return createAccountProfile(context, "PARENT", prenom, nom, rawEmail);
    }

    if (rawRole === "COACH" && !rawEmail) {
      throw new Error("Un coach doit avoir un email pour se connecter.");
    }
    // COACH-ROLE : le rôle n'est plus écrit par l'import ; « COACH » affecte au club de la ligne
    // (assignImportedJudokaToClub) et la base en déduit le rôle.

    let parent: JudokaRow | null = null;
    let pendingParentEmail: string | null = null;
    if (rawParentEmail) {
      parent = await getCachedJudokaByEmail(context, rawParentEmail);
      if (parent) {
        if (parent.profile_type !== "PARENT") {
          throw new Error(`${rawParentEmail} n'est pas un profil PARENT.`);
        }
      } else {
        const invitation = await getCachedAccessInvitation(context, rawParentEmail);
        if (!invitation || invitation.invited_profile_type !== "PARENT") {
          throw new Error(
            `Aucune invitation ni compte PARENT trouvé pour ${rawParentEmail}. Invitez d'abord ce parent.`
          );
        }
        pendingParentEmail = rawParentEmail;
      }
    }

    if (rawEmail) {
      const accountProfile = await createAccountProfile(context, "JUDOKA", prenom, nom, rawEmail, {
        ageCategory,
        beltColor,
        gender,
        yearInCategory,
        handedness
      });
      if (parent) {
        const linked = await linkChildToParent(context, parent, accountProfile.idJudoka);
        return {
          email: accountProfile.email,
          message: linked
            ? "Profil judoka avec email rattaché au parent."
            : "Profil déjà rattaché à ce parent, aucune modification."
        };
      }

      if (pendingParentEmail) {
        await judokasRepository.update(accountProfile.idJudoka, { pendingParentEmail });
        return {
          email: accountProfile.email,
          message: `Profil judoka créé avec son email, en attente de la première connexion de ${pendingParentEmail}.`
        };
      }

      return accountProfile;
    }

    const existingChild = await getCachedJudokaByName(context, prenom, nom);
    if (existingChild) {
      if (existingChild.profile_type !== "JUDOKA") {
        throw new Error(`${prenom} ${nom} existe déjà avec un autre type de profil.`);
      }

      const existingId = existingChild.id_judoka;
      const profileUpdates = buildChangedImportProfileUpdates(existingChild, {
        ageCategory,
        beltColor,
        gender,
        yearInCategory,
        handedness
      });
      const profileInfoChanged = hasImportProfileUpdates(profileUpdates);
      if (profileInfoChanged) {
        await judokasRepository.update(existingId, profileUpdates);
        cacheJudokaForImport(context, applyImportProfileUpdatesToRow(existingChild, profileUpdates));
      }

      if (parent) {
        const linked = await linkChildToParent(context, parent, existingId);
        if (!linked) {
          return {
            email: null,
            message: profileInfoChanged
              ? "Profil existant mis à jour, déjà rattaché à ce parent."
              : "Profil déjà rattaché à ce parent, aucune modification."
          };
        }
        return { email: null, message: "Profil existant rattaché au parent." };
      }

      if (
        pendingParentEmail &&
        String(existingChild.pending_parent_email || "").toLowerCase() !==
          pendingParentEmail.toLowerCase()
      ) {
        await judokasRepository.update(existingId, { pendingParentEmail });
        cacheJudokaForImport(context, {
          ...existingChild,
          pending_parent_email: pendingParentEmail
        });
        return {
          email: null,
          message: `Profil existant, en attente de la première connexion de ${pendingParentEmail}.`
        };
      }

      return {
        email: null,
        message: profileInfoChanged
          ? "Profil judoka existant mis à jour."
          : "Profil déjà existant, aucune modification."
      };
    }

    const idJudoka = buildJudokaId();
    const managedChild = createManagedChild({
      judokaId: idJudoka,
      firstName: prenom,
      lastName: nom
    });
    await judokasRepository.insert(managedChild, {
      ...(ageCategory ? { categorie_age: ageCategory } : {}),
      ...(beltColor ? { couleur_ceinture: beltColor } : {}),
      ...(gender ? { genre: gender } : {}),
      ...(yearInCategory ? { annee_categorie: yearInCategory } : {}),
      ...(handedness ? { lateralite: handedness } : {}),
      ...(pendingParentEmail ? { pending_parent_email: pendingParentEmail } : {})
    });
    cacheJudokaForImport(context, {
      id_judoka: idJudoka,
      email: "",
      prenom,
      nom,
      profile_type: "JUDOKA",
      role: "NORMAL",
      categorie_age: ageCategory || "",
      couleur_ceinture: beltColor || "",
      genre: gender || "",
      annee_categorie: yearInCategory || "",
      lateralite: handedness || "",
      pending_parent_email: pendingParentEmail || ""
    });

    if (parent) {
      await linkChildToParent(context, parent, idJudoka);
      return { email: null, message: "Profil judoka créé et rattaché au parent." };
    }

    if (pendingParentEmail) {
      return {
        email: null,
        message: `Profil judoka créé, en attente de la première connexion de ${pendingParentEmail}.`
      };
    }

    return { email: null, message: "Profil judoka créé." };
  }

  function isCoachRow(row: Record<string, string>): boolean {
    return cleanText(row.role).toUpperCase() === "COACH";
  }

  // Colonne « club » facultative : nom d'un club existant (insensible à la casse).
  function resolveImportClubId(clubs: { id_club: string; nom: string }[], row: Record<string, string>): string {
    const clubName = cleanText(row.club);
    if (!clubName) {
      return "";
    }
    if (createProfileType(row.profiletype) === "PARENT" && !isCoachRow(row)) {
      throw new Error("Un profil PARENT n'appartient pas à un club.");
    }
    const club = clubs.find(
      (candidate) => cleanText(candidate.nom).toLocaleLowerCase("fr") === clubName.toLocaleLowerCase("fr")
    );
    if (!club) {
      throw new Error(`Club inconnu : ${clubName}. Créez-le d'abord dans la gestion des clubs.`);
    }
    return String(club.id_club);
  }

  // CLUBADM-008 : l'import n'inscrit jamais un judoka déjà inscrit dans un autre club ; il pourra
  // demander une seconde appartenance. Vérifié avant toute écriture de la ligne.
  async function assertSingleDirectClub(row: Record<string, string>, clubId: string): Promise<void> {
    if (!clubId) return;
    const existing = await findImportedJudoka(row);
    if (!existing || String(existing.profile_type || "") !== "JUDOKA") return;
    const clubIds = getJudokaClubIds(existing).map(String);
    if (!clubIds.length || clubIds.includes(clubId)) return;
    const isCoach = cleanText(row.role).toUpperCase() === "COACH" || String(existing.role || "").toUpperCase() === "COACH";
    if (!isCoach) {
      throw new Error("Ce judoka est déjà inscrit dans un autre club : il peut demander une seconde appartenance.");
    }
  }

  async function findImportedJudoka(row: Record<string, string>): Promise<JudokaRow | null> {
    const rawEmail = cleanText(row.email);
    return rawEmail
      ? judokasRepository.getByEmail(normalizeEmail(rawEmail))
      : judokasRepository.getByName(cleanText(row.prenom), cleanText(row.nom));
  }

  // INSCR-1 : une ligne JUDOKA importée inscrit le judoka pour la saison de l'import.
  async function registerImportedJudoka(row: Record<string, string>, seasonStartYear: number): Promise<string> {
    const judoka = await findImportedJudoka(row);
    if (!judoka || String(judoka.profile_type || "") !== "JUDOKA") {
      return "";
    }
    if (Number(judoka.saison_inscription) !== seasonStartYear) {
      await judokasRepository.setRegistrationSeason(judoka.id_judoka, seasonStartYear);
    }
    return String(judoka.id_judoka);
  }

  // INSCR-1 : saison de l'import ; la saison en cours par défaut.
  function resolveImportSeason(seasonStartYear: unknown): number {
    if (seasonStartYear === undefined || seasonStartYear === null || seasonStartYear === "") {
      return getSeasonStartYear(deps.getCurrentDate()) as number;
    }
    const season = Number(seasonStartYear);
    if (!Number.isInteger(season) || season < 2000 || season > 2100) {
      throw new Error("Saison de réinscription invalide.");
    }
    return season;
  }

  async function assignImportedJudokaToClub(row: Record<string, string>, clubId: string): Promise<void> {
    const judoka = await findImportedJudoka(row);
    if (!judoka) {
      return;
    }
    // CLUB-007 / CLUBADM-008 : un judoka sans club est inscrit dans le club du CSV. Inscrit ailleurs,
    // seul un coach est accepté (assertSingleDirectClub) : il coache ce club sans y être inscrit.
    // Un parent n'est inscrit dans aucun club.
    const clubIds = getJudokaClubIds(judoka);
    if (!clubIds.length && String(judoka.profile_type || "") === "JUDOKA") {
      await judokasRepository.setClubs(judoka.id_judoka, [clubId], clubId);
    }
    // COACH-ROLE : une ligne COACH, ou un coach existant, coache ce club (en plus des autres).
    if (clubsRepository && (isCoachRow(row) || String(judoka.role || "").toUpperCase() === "COACH")) {
      const coachClubIds = await clubsRepository.listClubIdsByCoach(judoka.id_judoka);
      if (!coachClubIds.includes(clubId)) {
        await clubsRepository.replaceCoachClubs(judoka.id_judoka, [...coachClubIds, clubId]);
      }
    }
  }

  // CLUBADM-003 : un admin de club importe pour un de ses clubs ; chaque ligne JUDOKA y est
  // rattachée, et un judoka existant dont le club principal est ailleurs n'est pas touché.
  function resolveForcedClub(scope: AccessScope, clubs: { id_club: string; nom: string }[], clubId: unknown) {
    if (scope.isGlobalAdmin) return null;
    const requested = String(clubId || "").trim() || (scope.clubIds.length === 1 ? scope.clubIds[0] : "");
    if (!requested) throw new Error("Choisissez le club de l'import.");
    if (!scope.clubIds.includes(requested)) throw new Error("Import réservé aux clubs que vous administrez.");
    const club = clubs.find((candidate) => String(candidate.id_club) === requested);
    if (!club) throw new Error("Club introuvable.");
    return club;
  }

  // Un parent appartient au périmètre d'un club s'il y a au moins un enfant.
  async function hasChildInClubs(parent: JudokaRow, clubIds: string[]): Promise<boolean> {
    const links = await parentLinksRepository.listByParent(parent.id_judoka);
    if (!links.length) return false;
    const children = await judokasRepository.listByIds(links.map((link) => String(link.id_judoka)));
    return children.some((child) => getJudokaClubIds(child).some((id) => clubIds.includes(String(id))));
  }

  // CLUBADM-003 : un admin de club ne touche qu'aux profils de son club. Un profil existant ailleurs
  // (autre club, sans club, parent sans enfant au club) n'est ni modifié, ni rattaché, ni lié.
  async function assertRowInClubScope(
    forcedClub: { id_club: string; nom: string },
    scope: AccessScope,
    row: Record<string, string>,
    parentsCreatedByImport: Set<string>
  ): Promise<{ existed: boolean }> {
    const clubName = cleanText(row.club);
    if (clubName && clubName.toLocaleLowerCase("fr") !== cleanText(forcedClub.nom).toLocaleLowerCase("fr")) {
      throw new Error(`Club de la ligne différent de ${forcedClub.nom}.`);
    }
    if (cleanText(row.club) && createProfileType(row.profiletype) === "PARENT" && !isCoachRow(row)) {
      throw new Error("Un profil PARENT n'appartient pas à un club.");
    }
    const existing = await findImportedJudoka(row);
    if (existing) {
      const inScope =
        String(existing.profile_type || "") === "PARENT"
          ? parentsCreatedByImport.has(normalizeEmail(existing.email)) || (await hasChildInClubs(existing, scope.clubIds))
          : scope.clubIds.includes(String(existing.club_id || ""));
      if (!inScope) {
        throw new Error("Ce profil existe déjà hors de votre club : demandez à l'admin global de le rattacher.");
      }
    }
    const parentEmail = normalizeEmail(row.parentemail);
    if (parentEmail && !parentsCreatedByImport.has(parentEmail)) {
      const parent = await judokasRepository.getByEmail(parentEmail);
      if (!parent || !(await hasChildInClubs(parent, scope.clubIds))) {
        throw new Error(
          "Ce parent n'est pas encore connu de votre club : ajoutez sa ligne PARENT dans le fichier, avant celles de ses enfants."
        );
      }
    }
    return { existed: Boolean(existing) };
  }

  async function importUsersCsv(email: string, csvContent: string, seasonStartYear?: number, clubId?: string) {
    const scope = await requireAccessManager(email);
    const season = resolveImportSeason(seasonStartYear);
    const rows = parseCsv(String(csvContent || ""));
    if (!rows.length) {
      throw new Error("Fichier CSV vide.");
    }

    const results: UserImportRowResult[] = [];
    const registeredIds = new Set<string>();
    const importedClubIds = new Set<string>();
    const importContext = createUserImportContext();
    const parentsCreatedByImport = new Set<string>();
    const clubs = clubsRepository ? await clubsRepository.listAll() : [];
    const forcedClub = resolveForcedClub(scope, clubs, clubId);
    for (let index = 0; index < rows.length; index += 1) {
      const rowNumber = index + 2;
      const row = rows[index];
      const label = `${cleanText(row.prenom)} ${cleanText(row.nom)}`.trim() || `ligne ${rowNumber}`;
      try {
        let createdParentEmail = "";
        if (forcedClub) {
          const { existed } = await assertRowInClubScope(forcedClub, scope, row, parentsCreatedByImport);
          // Un parent créé par cet import peut recevoir ses enfants dans la suite du fichier.
          if (!existed && createProfileType(row.profiletype) === "PARENT") {
            createdParentEmail = normalizeEmail(row.email);
          }
        }
        const isParentRow = createProfileType(row.profiletype) === "PARENT";
        const rowClubId = forcedClub
          ? isParentRow && !isCoachRow(row)
            ? ""
            : String(forcedClub.id_club)
          : resolveImportClubId(clubs, row);
        // COACH-ROLE : on ne devient coach qu'en coachant un club.
        if (isCoachRow(row) && !rowClubId) {
          const existingCoach = await findImportedJudoka(row);
          if (String(existingCoach?.role || "").toUpperCase() !== "COACH") {
            throw new Error("Un coach s'affecte à un club : renseignez la colonne club.");
          }
        }
        await assertSingleDirectClub(row, rowClubId);
        const outcome = await importUserRow(importContext, row);
        if (createdParentEmail) {
          parentsCreatedByImport.add(createdParentEmail);
        }
        if (rowClubId) {
          await assignImportedJudokaToClub(row, rowClubId);
          importedClubIds.add(rowClubId);
        }
        const registeredId = await registerImportedJudoka(row, season);
        if (registeredId) {
          registeredIds.add(registeredId);
        }
        results.push({
          row: rowNumber,
          name: label,
          email: outcome.email,
          success: true,
          message: outcome.message
        });
      } catch (error) {
        results.push({
          row: rowNumber,
          name: label,
          email: cleanText(row.email) || null,
          success: false,
          message: error instanceof Error ? error.message : "Erreur inconnue."
        });
      }
    }

    // INSCR-1 : judokas des clubs de l'import qui ne sont pas inscrits pour cette saison.
    const clubJudokas = importedClubIds.size ? await judokasRepository.listByClubIds([...importedClubIds]) : [];
    const notReregistered = clubJudokas.filter(
      (judoka) =>
        String(judoka.profile_type || "") === "JUDOKA" &&
        !registeredIds.has(String(judoka.id_judoka)) &&
        Number(judoka.saison_inscription) !== season
    ).length;

    return {
      success: results.every((result) => result.success),
      imported: results.filter((result) => result.success).length,
      failed: results.filter((result) => !result.success).length,
      results,
      seasonStartYear: season,
      registered: registeredIds.size,
      notReregistered
    };
  }

  return { importUsersCsv };
}

export default function createAdminService(deps: AdminServiceDeps): AdminService {
  const {
    clubsRepository,
    competitionsRepository,
    invitationsRepository,
    judokasRepository,
    parentLinksRepository,
    userContextService,
    buildJudokaId,
    cleanText,
    createEmail,
    createJudoka,
    createManagedChild,
    createProfileType,
    createHandedness,
    createWeightCategory,
    createYearInCategory,
    getCurrentDate = () => new Date().toISOString().slice(0, 10),
    normalizeEmail
  } = deps;

  async function requireAdminUser(email: string): Promise<JudokaRow> {
    const user = await userContextService.getCurrentUser(email);
    if (!user) {
      throw new Error(`Accès refusé pour : ${email}`);
    }
    if (!createJudoka(toCanonicalJudoka(user)).isAdmin()) {
      throw new Error("Gestion des admins réservée aux admins.");
    }
    return user;
  }

  // CLUBADM-001 : l'admin global, ou un admin de club limité à ses clubs.
  async function requireAccessManager(email: string): Promise<AccessScope> {
    const user = await userContextService.getCurrentUser(email);
    if (!user) {
      throw new Error(`Accès refusé pour : ${email}`);
    }
    if (createJudoka(toCanonicalJudoka(user)).isAdmin()) {
      return { user, isGlobalAdmin: true, clubIds: [] };
    }
    // Le compte est déjà en mémoire pour l'appel (CTX-1) : ses clubs administrés viennent avec.
    const identity = userContextService.getIdentity ? await userContextService.getIdentity(email) : null;
    const clubIds = identity ? identity.adminClubIds || [] : [];
    if (!clubIds.length) {
      throw new Error("Gestion des admins réservée aux admins.");
    }
    return { user, isGlobalAdmin: false, clubIds };
  }

  // CLUBADM-002 : les personnes d'un club : ses judokas, leurs parents et ses coachs.
  async function loadClubPeople(clubIds: string[]) {
    const [clubJudokas, coachLinks] = await Promise.all([
      judokasRepository.listByClubIds(clubIds),
      clubsRepository ? clubsRepository.listCoachLinks() : Promise.resolve([])
    ]);
    const parentLinks = await parentLinksRepository.listByChildren(clubJudokas.map((j) => String(j.id_judoka)));
    const parentIds = [...new Set(parentLinks.map((link) => String(link.id_parent)))];
    const coachIds = [
      ...new Set(coachLinks.filter((link) => clubIds.includes(String(link.id_club))).map((link) => String(link.id_coach)))
    ];
    return { clubJudokas, parentIds, coachIds };
  }

  async function getAdmins(): Promise<JudokaRow[]> {
    return judokasRepository.listAdmins();
  }

  async function getAccessInvitation(email: string): Promise<AccessInvitationRow | null> {
    const normalizedEmail = normalizeEmail(email);
    if (!normalizedEmail) {
      return null;
    }

    return invitationsRepository.getByEmail(normalizedEmail);
  }

  const { importUsersCsv } = createUserImportController({
    judokasRepository,
    clubsRepository,
    parentLinksRepository,
    userContextService,
    buildJudokaId,
    cleanText,
    createEmail,
    createJudoka,
    createManagedChild,
    createProfileType,
    createHandedness,
    createYearInCategory,
    normalizeEmail,
    requireAccessManager,
    getAccessInvitation,
    getCurrentDate
  });

  // ADMIN-3 : un mot de la recherche retrouve aussi les utilisateurs des clubs dont le nom le contient.
  async function findClubIdsByWord(search: string): Promise<Record<string, string[]> | null> {
    const words = search.replace(/[%_*]/g, " ").split(/\s+/).filter(Boolean);
    if (!words.length || !clubsRepository) return null;
    const clubs = await clubsRepository.listAll();
    const byWord: Record<string, string[]> = {};
    words.forEach((word) => {
      const needle = word.toLocaleLowerCase("fr");
      const ids = clubs
        .filter((club) => String(club.nom || "").toLocaleLowerCase("fr").includes(needle))
        .map((club) => String(club.id_club));
      if (ids.length) byWord[needle] = ids;
    });
    return Object.keys(byWord).length ? byWord : null;
  }

  // PAGE-3 : le serveur renvoie une page d'utilisateurs et le total ; la recherche part au serveur.
  async function loadUsersPage(
    request: UsersPageRequest = {},
    scope?: { clubIds: string[]; judokaIds: string[] }
  ): Promise<UsersPage> {
    const after = request && request.after;
    const rawFilter = cleanText(request && request.filter);
    if (rawFilter && !["noClub", "notRegistered", "coach"].includes(rawFilter)) {
      throw new Error("Filtre d'utilisateurs inconnu.");
    }
    // CLUBADM-002 : un admin de club ne voit pas les profils sans club.
    if (scope && rawFilter === "noClub") {
      throw new Error("Filtre réservé à l'admin global.");
    }
    const filter = rawFilter as "" | "noClub" | "notRegistered" | "coach";
    const search = cleanText(request && request.search);
    const clubIdsByWord = await findClubIdsByWord(search);
    const { rows, total } = await judokasRepository.listPage({
      search,
      filter,
      ...(clubIdsByWord ? { clubIdsByWord } : {}),
      ...(scope ? { scope } : {}),
      ...(filter === "notRegistered" ? { seasonStartYear: getSeasonStartYear(getCurrentDate()) as number } : {}),
      after: after
        ? { nom: String(after.lastName || ""), prenom: String(after.firstName || ""), id_judoka: String(after.judokaId || "") }
        : null,
      limit: USERS_PAGE_SIZE
    });
    const users = rows.map(toCanonicalJudoka);
    const last = users[users.length - 1];
    return {
      users,
      totalUsers: total,
      nextCursor: last
        ? { lastName: last.lastName, firstName: last.firstName, judokaId: last.judokaId }
        : null
    };
  }

  async function getUsersScope(scope: AccessScope) {
    if (scope.isGlobalAdmin) return undefined;
    const people = await loadClubPeople(scope.clubIds);
    return { clubIds: scope.clubIds, judokaIds: [...people.parentIds, ...people.coachIds] };
  }

  async function getUsersPage(email: string, request: UsersPageRequest = {}): Promise<UsersPage> {
    const scope = await requireAccessManager(email);
    return loadUsersPage(request, await getUsersScope(scope));
  }

  // CLUBADM-002 : les invitations visibles par un admin de club sont celles de ses judokas
  // (leur e-mail ou celui du parent attendu), de leurs parents et de ses coachs.
  async function getClubInvitationEmails(scope: AccessScope): Promise<Set<string>> {
    const people = await loadClubPeople(scope.clubIds);
    const others = await judokasRepository.listByIds([...people.parentIds, ...people.coachIds]);
    const emails = new Set<string>();
    [...people.clubJudokas, ...others].forEach((row) => {
      [row.email, row.pending_parent_email].forEach((value) => {
        const normalized = normalizeEmail(value);
        if (normalized) emails.add(normalized);
      });
    });
    return emails;
  }

  // ADMIN-1 : après le contrôle d'accès, les trois lectures partent ensemble.
  async function getAdminsManagement(email: string, request: UsersPageRequest = {}) {
    const scope = await requireAccessManager(email);
    if (!scope.isGlobalAdmin) {
      const usersScope = await getUsersScope(scope);
      const [usersPage, invitations, emails] = await Promise.all([
        loadUsersPage(request, usersScope),
        invitationsRepository.listAll(),
        getClubInvitationEmails(scope)
      ]);
      return {
        user: toCanonicalJudoka(scope.user),
        isGlobalAdmin: false,
        adminClubIds: scope.clubIds,
        admins: [],
        ...usersPage,
        accessInvitations: invitations
          .filter((invitation) => emails.has(normalizeEmail(invitation.email)))
          .map(toInvitationReadModel)
      };
    }
    const [admins, usersPage, invitations] = await Promise.all([
      getAdmins(),
      loadUsersPage(request),
      invitationsRepository.listAll()
    ]);
    return {
      user: toCanonicalJudoka(scope.user),
      isGlobalAdmin: true,
      adminClubIds: scope.clubIds,
      admins: admins.map(toCanonicalJudoka),
      ...usersPage,
      accessInvitations: invitations.map(toInvitationReadModel)
    };
  }

  async function grantAdminRole(email: string, targetEmail: string) {
    await requireAdminUser(email);
    const normalizedEmail = createEmail(targetEmail);

    const target = await userContextService.getCurrentUser(normalizedEmail);
    if (!target) {
      throw new Error("Aucun judoka trouvé avec cet email.");
    }

    // ADMIN-ROLE : l'admin global est le seul statut hors affectation ; c'est l'indicateur is_admin,
    // indépendant du rôle (un coach devenu admin reste coach).
    if (createJudoka(toCanonicalJudoka(target)).isAdmin()) {
      throw new Error("Cet utilisateur est déjà admin.");
    }
    await judokasRepository.setAdminFlag(target.id_judoka, true);

    return {
      success: true,
      judokaId: target.id_judoka,
      message: "Droits admin accordés."
    };
  }

  // ADMIN-1 : le rôle coach se donne et se retire depuis « Utilisateurs », comme à l'import (AUTH-014).
  // COACH-ROLE : on est coach parce qu'on coache au moins un club. « Nommer coach » affecte donc la
  // personne à un club ; la base pose le rôle (coach_clubs_sync_role). Tout compte avec un e-mail,
  // parent compris, peut coacher.
  async function grantCoachRole(email: string, idJudoka: string, clubId?: string) {
    const scope = await requireAccessManager(email);
    if (!idJudoka) throw new Error("Judoka obligatoire.");
    const target = await userContextService.getJudokaById(idJudoka);
    if (!target) throw new Error("Judoka introuvable.");
    if (!clubsRepository) throw new Error("Gestion des clubs indisponible.");
    const requested = String(clubId || "").trim() || (!scope.isGlobalAdmin && scope.clubIds.length === 1 ? scope.clubIds[0] : "");
    if (!requested) throw new Error("Choisissez le club à coacher.");
    if (!scope.isGlobalAdmin) {
      // CLUBADM-004 : pour ses clubs, et une personne de ses clubs (membre ou parent d'un membre).
      if (!scope.clubIds.includes(requested)) throw new Error("Club hors de vos clubs.");
      await assertInClubPeople(scope, target);
    }
    const club = (await clubsRepository.listAll()).find((candidate) => String(candidate.id_club) === requested);
    if (!club) throw new Error("Club introuvable.");
    if (!cleanText(target.email)) {
      throw new Error("Un coach doit avoir un e-mail de connexion.");
    }
    const coachClubIds = await clubsRepository.listClubIdsByCoach(target.id_judoka);
    if (coachClubIds.map(String).includes(requested)) {
      throw new Error(`Ce compte coache déjà ${club.nom}.`);
    }
    await clubsRepository.replaceCoachClubs(target.id_judoka, [...coachClubIds.map(String), requested]);
    return { success: true, message: `Coach de ${club.nom}.` };
  }

  // CLUBADM-010 : retirer un coach d'un club ne touche pas à ses autres clubs ; le rôle part
  // avec le dernier club coaché (base).
  async function removeClubCoach(email: string, idClub: string, idCoach: string) {
    const scope = await requireAccessManager(email);
    const clubId = String(idClub || "").trim();
    if (!scope.isGlobalAdmin && !scope.clubIds.includes(clubId)) throw new Error("Club hors de vos clubs.");
    const target = await userContextService.getJudokaById(String(idCoach || ""));
    if (!target) throw new Error("Coach introuvable.");
    // CLUBADM-009 : un admin de club ne touche pas aux droits d'un admin global.
    if (!scope.isGlobalAdmin && createJudoka(toCanonicalJudoka(target)).isAdmin()) {
      throw new Error("Ce compte est admin global : seul un admin global peut modifier ses droits.");
    }
    if (!clubsRepository) throw new Error("Gestion des clubs indisponible.");
    const coachClubIds = (await clubsRepository.listClubIdsByCoach(target.id_judoka)).map(String);
    if (!coachClubIds.includes(clubId)) throw new Error("Ce compte ne coache pas ce club.");
    const remaining = coachClubIds.filter((id) => id !== clubId);
    await clubsRepository.replaceCoachClubs(target.id_judoka, remaining);
    return { success: true, message: remaining.length ? "Coach retiré de ce club." : "Coach retiré de ce club ; ce compte ne coache plus aucun club." };
  }

  async function assertInClubPeople(scope: AccessScope, target: JudokaRow): Promise<void> {
    if (getJudokaClubIds(target).some((id) => scope.clubIds.includes(String(id)))) return;
    const people = await loadClubPeople(scope.clubIds);
    const id = String(target.id_judoka);
    if (!people.parentIds.includes(id) && !people.coachIds.includes(id)) {
      throw new Error("Profil hors de vos clubs.");
    }
  }

  // CLUBADM-010 : candidats à nommer coach ou admin d'un club, par nom de famille (ou prénom).
  // Admin global : tout compte avec e-mail ; admin de club : les personnes de ses clubs.
  async function getClubCandidates(email: string, idClub: string, role: "coach" | "admin", query: string) {
    const scope = await requireAccessManager(email);
    const clubId = String(idClub || "").trim();
    if (role === "admin" && !scope.isGlobalAdmin) throw new Error("Action réservée à l'admin global.");
    if (!scope.isGlobalAdmin && !scope.clubIds.includes(clubId)) throw new Error("Club hors de vos clubs.");
    if (!clubsRepository) throw new Error("Gestion des clubs indisponible.");
    const words = foldName(query).split(/[\s,;]+/).filter(Boolean);
    if (!words.length || words.join("").length < 2) return { candidates: [] };
    let searchScope: { clubIds: string[]; judokaIds: string[] } | undefined;
    if (!scope.isGlobalAdmin) {
      const people = await loadClubPeople(scope.clubIds);
      searchScope = { clubIds: scope.clubIds, judokaIds: [...people.parentIds, ...people.coachIds] };
    }
    const [rows, clubs, coachLinks, adminLinks] = await Promise.all([
      judokasRepository.searchAccountsByName({ words, scope: searchScope, limit: 40 }),
      clubsRepository.listAll(),
      clubsRepository.listCoachLinks(),
      clubsRepository.listAdminLinks([clubId])
    ]);
    const taken = new Set(
      (role === "coach"
        ? coachLinks.filter((link) => String(link.id_club) === clubId).map((link) => link.id_coach)
        : adminLinks.map((link) => link.id_admin)
      ).map(String)
    );
    const clubName = (id: unknown) => clubs.find((club) => String(club.id_club) === String(id))?.nom || "";
    const candidates = rows
      .filter((row) => cleanText(row.email) && !taken.has(String(row.id_judoka)))
      .filter((row) => {
        const haystack = foldName(`${row.prenom} ${row.nom}`);
        return words.every((word) => haystack.includes(word));
      })
      .slice(0, 8)
      .map((row) => {
        const clubNames = getJudokaClubIds(row).map(clubName).filter(Boolean);
        const kind = String(row.profile_type || "").toUpperCase() === "PARENT" ? "Parent" : clubNames.join(", ") || "Sans club";
        return {
          judokaId: String(row.id_judoka),
          fullName: [row.prenom, row.nom].map(cleanText).filter(Boolean).join(" "),
          meta: `${kind} · ${cleanText(row.email)}`
        };
      });
    return { candidates };
  }

  function foldName(value: unknown): string {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[-']/g, " ")
      .trim();
  }

  async function revokeAdminRole(email: string, idJudoka: string) {
    const user = await requireAdminUser(email);
    if (!idJudoka) {
      throw new Error("Admin obligatoire.");
    }
    if (String(user.id_judoka) === String(idJudoka)) {
      throw new Error("Vous ne pouvez pas retirer vos propres droits admin.");
    }

    const target = await userContextService.getJudokaById(idJudoka);
    if (!target) {
      throw new Error("Admin introuvable.");
    }

    const targetModel = createJudoka(toCanonicalJudoka(target));
    if (!targetModel.isAdmin()) {
      throw new Error("Admin introuvable.");
    }
    if (target.is_admin) {
      await judokasRepository.setAdminFlag(idJudoka, false);
    }
    if (targetModel.accessRole === "ADMIN") {
      await judokasRepository.update(idJudoka, targetModel.revokeAdminRole(user.id_judoka));
    }

    return { success: true, message: "Droits admin retirés." };
  }

  async function saveJudokaInfo(
    email: string,
    idJudoka: string,
    ageCategory: string,
    weightCategory: string,
    beltColor: string,
    gender: string,
    yearInCategory: string,
    handedness: string
  ) {
    const userContext = await userContextService.getCurrentUserContext(email);
    const { user, managedJudokaScope } = userContext;
    if (!idJudoka) throw new Error("Judoka obligatoire.");
    const isSelf = user.id_judoka === idJudoka;
    // Coach : judokas de ses clubs ; parent : ses enfants. Les deux sont portés par managedJudokaScope.
    const isManagedJudoka = managedJudokaScope.includes(idJudoka);
    if (!isSelf && !isManagedJudoka) {
      throw new Error("Modification de profil non autorisée.");
    }
    const targetJudoka = await judokasRepository.getById(idJudoka);
    const validatedWeightCategory = createWeightCategory(
      weightCategory,
      ageCategory,
      gender || (targetJudoka && targetJudoka.genre)
    );
    const validatedYearInCategory = createYearInCategory(yearInCategory, ageCategory);
    const validatedHandedness = createHandedness(handedness);
    await judokasRepository.saveJudokaInfo(
      idJudoka,
      String(ageCategory || ""),
      validatedWeightCategory,
      normalizeBeltColor(beltColor),
      String(gender || ""),
      validatedYearInCategory,
      validatedHandedness
    );
    return { success: true, message: "Profil mis à jour." };
  }

  async function deleteAccessInvitation(email: string, invitedEmail: string) {
    const scope = await requireAccessManager(email);
    const normalizedEmail = normalizeEmail(invitedEmail);
    if (!normalizedEmail) {
      throw new Error("Invitation obligatoire.");
    }
    if (!scope.isGlobalAdmin && !(await getClubInvitationEmails(scope)).has(normalizedEmail)) {
      throw new Error("Invitation introuvable.");
    }

    const invitation = await getAccessInvitation(normalizedEmail);
    if (!invitation) {
      throw new Error("Invitation introuvable.");
    }

    await invitationsRepository.removeByEmail(normalizedEmail);
    return { success: true, message: "Invitation annulée." };
  }

  async function deleteUser(email: string, idJudoka: string) {
    const user = await requireAdminUser(email);
    if (!idJudoka) {
      throw new Error("Utilisateur obligatoire.");
    }
    if (String(user.id_judoka) === String(idJudoka)) {
      throw new Error("Vous ne pouvez pas supprimer votre propre compte.");
    }

    const target = await userContextService.getJudokaById(idJudoka);
    if (!target) {
      throw new Error("Utilisateur introuvable.");
    }
    if (target.role === "ADMIN" || target.is_admin) {
      throw new Error("Retirez d'abord les droits admin avant de supprimer ce compte.");
    }

    const competitions = await competitionsRepository.listByJudoka(idJudoka);
    const today = getCurrentDate();
    const lockedCompetitions = competitions.filter((competition) => String(competition.date || "") <= today);
    if (lockedCompetitions.length) {
      throw new Error("Impossible de supprimer un utilisateur ayant des compétitions passées ou terminées.");
    }

    if (competitions.length) {
      await competitionsRepository.removeByJudoka(idJudoka);
    }
    await judokasRepository.remove(idJudoka);
    return { success: true, message: "Utilisateur supprimé." };
  }

  return {
    getAccessInvitation,
    methods: {
      deleteAccessInvitation,
      deleteUser,
      getAdminsManagement,
      getUsersPage,
      grantAdminRole,
      grantCoachRole,
      removeClubCoach,
      getClubCandidates,
      importUsersCsv,
      revokeAdminRole,
      saveJudokaInfo
    }
  };
}
