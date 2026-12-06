/**
 * Central TypeScript type definitions shared across `core/` and `api/`.
 *
 * This module has no runtime behavior (type-only, erased at compile time):
 * no entry in `scripts/build-core.js`, no `core-dist/` output, no shim.
 */

import type { JudokaRow, ClubCompetitionRow } from "./repositories/types";

export interface Judoka {
  judokaId: string;
  accountEmail: string;
  firstName: string;
  lastName: string;
  profileType: "JUDOKA" | "PARENT";
  accessRole: "NORMAL" | "COACH" | "ADMIN";
  ageCategory: string;
  weightCategory: string;
  beltColor: string;
  gender: string;
  yearInCategory: string;
  handedness: string;
  /** Club principal du judoka ("" si non rattaché, CLUB-003a). */
  clubId?: string;
  /** CLUB-001 : toutes ses structures (club, pôle espoir…), club principal compris. */
  clubIds?: string[];
  /** Droit admin indépendant du rôle (un coach peut aussi être admin). */
  adminAccess?: boolean;
  /** INSCR-1 : année de début de la saison de la dernière inscription (null = jamais inscrit). */
  registrationSeason?: number | null;
}

export interface Club {
  clubId: string;
  name: string;
}

export interface Competition {
  competitionId: string;
  clubCompetitionId: string | null;
  ownerJudokaId: string;
  name: string;
  competitionDate: string;
  ageCategory: string;
  weightCategory: string;
  level: string;
  result: string | null;
  coachReview: string;
  /** CONV-002 : réponse de présence ; "" = sans réponse. */
  presence: "" | "PRESENT" | "ABSENT";
  /** CONV-003 : convocation de la compétition club ; null hors compétition club ou non lue. */
  convocation: CompetitionConvocation | null;
}

export interface CompetitionConvocation {
  place: string;
  /** "" sans date limite. */
  responseDeadline: string;
  message: string;
  /** CONV-008 : prénom et nom des coachs du club, lus avec le détail de la compétition. */
  coaches?: string[];
}

export interface CombatScore {
  category: string;
  technique?: string;
  neWazaType?: string;
  value: string;
  /** Rang du point dans le combat, tous camps confondus. */
  order?: number;
}

export interface CombatSideScore {
  ippon: number;
  wazaAri: number;
  yuko: number;
  /** Pénalités reçues (0 à 3). */
  shido?: number;
}

export interface CombatOfficialScore {
  judoka: CombatSideScore;
  opponent: CombatSideScore;
}

export interface Combat {
  combatId: string;
  judokaId: string;
  competitionId: string;
  opponent: string;
  opponentStance?: string;
  stage?: string;
  result: "Victoire" | "Défaite" | "Egalité";
  victoryType?: string;
  scores: CombatScore[];
  /** Points marqués par l'adversaire (techniques subies). */
  concededScores?: CombatScore[];
  /** Score officiel IWY - IWY ; null = non renseigné. */
  officialScore?: CombatOfficialScore | null;
  notes?: string;
}

/**
 * A {@link Combat} enriched with the display name of the judoka it belongs to.
 */
export type CombatReadModel = Combat & { judokaDisplayName: string; judokaHandedness?: string };

export interface AccessInvitation {
  email: string;
  invitedProfileType: "JUDOKA" | "PARENT";
  invitedBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ManagedJudokaScope {
  ids: string[];
  includes(judokaId: unknown): boolean;
  toIds(): string[];
}

/**
 * Result of `userContextService.getCurrentUserContext`. `user` and `judokas`
 * are raw Supabase judoka rows (not yet passed through `toCanonicalJudoka`).
 */
export interface UserContext {
  user: JudokaRow;
  judokas: JudokaRow[];
  managedJudokaScope: ManagedJudokaScope;
  /** Clubs coachés par l'utilisateur (vide si l'utilisateur n'est pas coach). */
  coachClubIds?: string[];
}

/**
 * `UserContext` plus the canonical {@link Judoka} for the current user, as
 * returned by `userContextService.getDomainUserContext`.
 */
export type DomainUserContext = UserContext & { domainUser: Judoka };

/**
 * Generic shape returned by mutation RPC methods (save/delete/finalize/...).
 */
export interface OperationResult {
  success: boolean;
  message: string;
  competitionId?: string;
  judokaId?: string;
  clubCompetitionId?: string;
  /** ECRIT-2 : compétition enregistrée, pour mettre à jour l'état du navigateur sans rechargement. */
  competition?: Competition;
  /** ECRIT-2 : combat enregistré, tel que la fiche de compétition l'affiche. */
  combat?: CombatReadModel;
  /** COMP-018 : les participations de la compétition club supprimée l'ont été aussi. */
  participationsDeleted?: boolean;
  /** COMP-018 : dès le jour J, participations sans saisie supprimées avec la compétition club. */
  deletedCompetitionIds?: string[];
  /** ECRIT-2 : compétition club enregistrée et ses participations. */
  clubCompetition?: InitialData["clubCompetitions"][number];
  competitions?: Competition[];
}

/** PAGE-3 : dernière ligne d'une page d'utilisateurs, pour lire la page suivante. */
export interface UsersPageCursor {
  lastName: string;
  firstName: string;
  judokaId: string;
}

/** PAGE-3 : une page d'utilisateurs, paginée et filtrée par le serveur. */
export interface UsersPage {
  users: Judoka[];
  /** Nombre d'utilisateurs qui répondent à la recherche, toutes pages confondues. */
  totalUsers: number;
  /** Curseur de la page suivante ; null sur la dernière page. */
  nextCursor: UsersPageCursor | null;
}

export interface UsersPageRequest {
  search?: string;
  after?: UsersPageCursor | null;
  /** ADMIN-2 : "noClub" (judokas sans club), "notRegistered" (non réinscrits pour la saison en cours) ; ADMIN-3 : "coach". */
  filter?: string;
}

export interface AdminsManagement extends UsersPage {
  user: Judoka;
  admins: Judoka[];
  accessInvitations: AccessInvitation[];
  /** CLUBADM-002 : faux pour un admin de club, dont la vue est limitée à ses clubs. */
  isGlobalAdmin: boolean;
  adminClubIds: string[];
}

export interface ClubsManagement {
  clubs: { clubId: string; name: string; coachIds: string[]; judokaCount: number; adminIds: string[] }[];
  coaches: Pick<Judoka, "judokaId" | "firstName" | "lastName" | "accountEmail">[];
  /** CLUBADM-001 : admins des clubs listés (noms et e-mails). */
  clubAdmins: Pick<Judoka, "judokaId" | "firstName" | "lastName" | "accountEmail">[];
  /** Vrai pour l'admin global ; faux pour un admin de club, qui ne voit que ses clubs. */
  isGlobalAdmin: boolean;
}

/** CLUBADM-008 : état de la deuxième appartenance d'un judoka, vu par sa famille. */
export interface MembershipRequestState {
  /** Vrai quand le judoka ou son parent peut demander une structure maintenant. */
  canRequest: boolean;
  /** Pourquoi la demande n'est pas possible (vide si elle l'est, ou si l'appelant n'est pas de la famille). */
  reason: string;
  /** Vrai pour le judoka lui-même et ses parents ; faux pour un coach ou un admin. */
  isFamily: boolean;
  clubOptions: { clubId: string; name: string }[];
  pending: { requestId: string; clubName: string; createdAt: string } | null;
  lastRefused: { clubName: string; decidedAt: string } | null;
}

/** CLUBADM-008 : demande en attente, vue par un admin qui peut la décider. */
export interface MembershipRequestItem {
  requestId: string;
  judokaId: string;
  judokaName: string;
  currentClubNames: string[];
  clubId: string;
  clubName: string;
  requestedByName: string;
  createdAt: string;
}

export interface UserImportRowResult {
  row: number;
  name: string;
  email: string | null;
  success: boolean;
  message: string;
}

export interface UserImportSummary {
  success: boolean;
  imported: number;
  failed: number;
  results: UserImportRowResult[];
  /** INSCR-1 : saison de l'import, judokas inscrits par cet import, judokas des clubs importés non réinscrits. */
  seasonStartYear: number;
  registered: number;
  notReregistered: number;
}

/** COMBAT-SUGG : aides à la saisie d'un combat pour le judoka de la compétition. */
export interface CombatSuggestions {
  opponents: string[];
  /** SAISIE-3 : garde de chaque adversaire au combat le plus récent où elle est renseignée. */
  opponentStances: Record<string, string>;
  techniques: string[];
}

export interface CompetitionDetail {
  competition: Competition;
  combats: CombatReadModel[];
  isAdmin: boolean;
  isCoach: boolean;
  isParent: boolean;
  canManageCompetition: boolean;
  canEditCompetition: boolean;
  hasInheritedClubCompetitionFields: boolean;
  judokas: Judoka[];
}

/**
 * `clubCompetition` is the raw Supabase row for the club competition.
 */
export interface ClubCompetitionDetail {
  clubCompetition: ClubCompetitionRow;
  participations: Competition[];
  judokas: Judoka[];
  /** Bilan des combats saisis, indexé par identifiant de participation. */
  combatRecords?: Record<string, { total: number; wins: number; losses: number; draws: number }>;
}

export interface SeasonBounds {
  start: string;
  end: string;
  label: string;
}

export interface DecisionBreakdownEntry {
  decisionType: string;
  count: number;
  total: number;
  rate: number;
}

export interface TechniqueBreakdownEntry {
  technique: string;
  count: number;
}

export interface CompetitionResultBadge {
  label: string;
  className: string;
}

export interface CoachDashboardFilters {
  /** Limite les statistiques à un des clubs du coach. */
  clubId?: string;
  competitionIds?: string[];
  dateFrom?: string;
  dateTo?: string;
  ageCategory?: string;
}

/**
 * STAT-16 : bilan d'un niveau ; `key` vide = non renseigné. STAT-11 : podiums et participations
 * classées des compétitions de ce niveau.
 */
export interface CoachDashboardResultLine {
  key: string;
  label: string;
  combats: number;
  victories: number;
  defeats: number;
  podiums: number;
  rankedParticipations: number;
}

/**
 * STAT-24 : bilan d'un trimestre de saison (clé « 2026-T1 », septembre à novembre 2026) ou,
 * quand la période couvre plusieurs saisons, d'une saison (clé « 2026 »).
 */
export interface CoachDashboardPeriodEntry {
  key: string;
  label: string;
  participations: number;
  combats: number;
  victories: number;
  defeats: number;
  podiums: number;
}

/** STAT-7 : points au sol parmi les points dont la catégorie est connue. */
export interface CoachDashboardGroundShare {
  scored: { ground: number; counted: number };
  conceded: { ground: number; counted: number };
}

export interface CoachDashboardStats {
  analyzedCompetitions: number;
  totalCombats: number;
  victories: number;
  defeats: number;
  draws: number;
  victoryRate: number;
  victoriesByDecisionType: DecisionBreakdownEntry[];
  defeatsByDecisionType: DecisionBreakdownEntry[];
  /** STAT-13 : judokas différents avec au moins un combat. */
  engagedJudokas: number;
  topWinTechniques: TechniqueBreakdownEntry[];
  /** STAT-4 : techniques des points adverses dans les combats perdus. */
  topDefeatTechniques: TechniqueBreakdownEntry[];
  /** STAT-16, STAT-11 : bilan et podiums par niveau ; leur somme donne les tuiles. */
  byLevel: CoachDashboardResultLine[];
  byPeriod: CoachDashboardPeriodEntry[];
  /** STAT-27 : participations passées du périmètre, dont celles sans combat saisi. */
  participations: number;
  participationsWithoutCombat: number;
  groundShare: CoachDashboardGroundShare;
}

export interface CoachDashboardCompetitionOption {
  competitionId: string;
  competitionIds: string[];
  name: string;
  competitionDate: string;
  /** MULTI-1 : club de la compétition. */
  clubId: string;
}

export interface CoachDashboard {
  /** STAT-20 : null quand le périmètre compte trop peu de judokas pour des statistiques de groupe. */
  stats: CoachDashboardStats | null;
  /** STAT-20 : sous le seuil, seuls le nombre de combats et de compétitions sont donnés. */
  withheld: { analyzedCompetitions: number; totalCombats: number } | null;
  /**
   * STAT-23 : mêmes statistiques sur la même fenêtre de dates un an plus tôt ; null sans
   * dates, avec des compétitions choisies, sans donnée ou sous le seuil de 2 judokas.
   */
  previous?: { dateFrom: string; dateTo: string; stats: CoachDashboardStats } | null;
  availableCompetitions: CoachDashboardCompetitionOption[];
  /** MULTI-6 : une ligne par club, sur « Tous mes clubs » d'un coach de plusieurs clubs ; null sinon. */
  byClub?: CoachDashboardClubEntry[] | null;
}

/** MULTI-6 : bilan d'un club ; sous 2 judokas (DASH-027), withheld et aucun chiffre. */
export interface CoachDashboardClubEntry {
  clubId: string;
  withheld: boolean;
  engagedJudokas: number;
  participations: number;
  combats: number;
  victories: number;
  podiums: number;
}

export interface CoachChatFilters {
  ageCategory?: string;
  beltColor?: string;
  categoryYear?: string;
  competitionDate?: string;
  competitionLevel?: string;
  gender?: string;
  handedness?: string;
  neWazaType?: string;
  opponent?: string;
  opponentStance?: string;
  result?: string;
  scoreValue?: string;
  tachiWazaTechnique?: string;
  victoryType?: string;
  text?: string[];
}

export interface CoachAssistantMatch {
  judokaId: string;
  judokaName: string;
  beltColor: string;
  gender: string;
  yearInCategory: string;
  competitionId: string;
  competitionName: string;
  competitionDate: string;
  opponent: string;
  result: string;
  victoryType: string;
  scoreLabel: string;
}

export interface CompetitionCombatRecord {
  total: number;
  wins: number;
  losses: number;
  draws: number;
  label: string;
}

export interface SeasonCompetitionResult {
  competitionId: string;
  name: string;
  competitionDate: string;
  result: string;
  category: string;
  weightCategory: string;
  resultBadge: CompetitionResultBadge;
  combatRecord: CompetitionCombatRecord;
  /** STA-008 : compétition pas encore disputée, hors bilan de la saison. */
  isUpcoming?: boolean;
  /** CONV-007 : judoka absent, sans classement attendu. */
  isAbsent?: boolean;
}

export interface JudokaProfileLastCompetition {
  competitionId: string;
  name: string;
  competitionDate: string;
  category: string;
  weightCategory: string;
}

/**
 * Season statistics snapshot (see `core/domain/season-statistics.ts`) plus
 * the canonical judoka it was computed for.
 */
export interface JudokaProfile {
  judoka: Judoka;
  season: SeasonBounds;
  lastCompetition: JudokaProfileLastCompetition | null;
  victoriesByDecisionType: DecisionBreakdownEntry[];
  defeatsByDecisionType: DecisionBreakdownEntry[];
  topWinTechniques: TechniqueBreakdownEntry[];
  competitionResults: SeasonCompetitionResult[];
  seasonCombatCount: number;
  seasonCompetitionCount: number;
  seasonWins: number;
  seasonLosses: number;
  seasonDraws: number;
  victoryRate: number;
}

export interface InitialData {
  user: Judoka;
  isAdmin: boolean;
  isCoach: boolean;
  isParent: boolean;
  competitions: Competition[];
  /** Bilan des combats saisis, indexé par identifiant de compétition. */
  combatRecords?: Record<string, { total: number; wins: number; losses: number; draws: number }>;
  clubCompetitions: {
    clubCompetitionId: string;
    name: string;
    competitionDate: string;
    clubId?: string;
    /** CONV-001 : "" sans date limite. */
    responseDeadline?: string;
  }[];
  /** Clubs coachés par l'utilisateur (vide si l'utilisateur n'est pas coach). */
  clubs?: Club[];
  /** CLUB-010 : noms des clubs de l'utilisateur et des judokas qu'il voit. */
  clubNames?: Club[];
  /** CLUBADM-001 : clubs administrés par l'utilisateur. */
  adminClubIds?: string[];
  /** ROL-007 : enfants rattachés d'un parent (vide sinon), distincts des judokas de ses clubs. */
  childJudokaIds?: string[];
  judokas: Judoka[];
  /** PAGE-2 : début de la période chargée (saison en cours) ; "" si tout l'historique est chargé. */
  loadedFrom?: string;
  /** PAGE-2 : date de la plus ancienne compétition du périmètre, pour proposer les saisons passées. */
  oldestCompetitionDate?: string;
}

/** PAGE-2 : compétitions d'une saison passée, chargées à la demande. */
export interface SeasonCompetitions {
  seasonStartYear: number;
  competitions: Competition[];
  combatRecords: Record<string, { total: number; wins: number; losses: number; draws: number }>;
  clubCompetitions: InitialData["clubCompetitions"];
}

export type McpScope =
  | "access:read"
  | "judokas:read"
  | "competitions:read"
  | "competitions:write"
  | "combats:read"
  | "combats:write"
  | "coach-dashboard:read";

export interface McpTokenClaims {
  sub: string;
  email: string;
  role: string;
  scopes: McpScope[];
  iss: string;
  aud: string;
  iat: number;
  exp: number;
}

export interface McpAuthorizationCodeClaims {
  email: string;
  role: string;
  scopes: McpScope[];
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  iss: string;
  aud: string;
  iat: number;
  exp: number;
}

export interface McpRegisteredClientClaims {
  redirectUris: string[];
  clientName: string;
  iss: string;
  aud: string;
  iat: number;
  exp: number;
}

/**
 * The full backend RPC registry exposed via `/api/rpc`. Each property is a
 * method name dispatched by `body.method` in `api/rpc.js`.
 */
export interface RpcMethods {
  /** NOTIF : abonne l'appareil courant aux notifications du compte connecté. */
  subscribePush: (
    email: string,
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } }
  ) => Promise<{ success: true }>;
  /** NOTIF : désabonne un appareil (déconnexion ou désactivation). */
  unsubscribePush: (email: string, input: { endpoint: string }) => Promise<{ success: true }>;
  /** Charge le contexte de l'utilisateur courant, ses compétitions et celles du club. */
  getInitialData: (email: string) => Promise<InitialData>;
  /** PAGE-2 : compétitions d'une saison passée (année de début de saison). */
  getSeasonCompetitions: (email: string, seasonStartYear: number) => Promise<SeasonCompetitions>;
  /** DETAIL-2 : adversaires et techniques déjà saisis pour un judoka. */
  getCombatSuggestions: (email: string, judokaId: string) => Promise<CombatSuggestions>;
  /** Calcule le profil saisonnier d'un judoka (soi-même par défaut, ou un profil accessible). */
  getJudokaProfile: (email: string, idJudoka?: string, seasonStartYear?: number) => Promise<JudokaProfile>;
  /** Finalise l'inscription d'un compte après une invitation. */
  registerProfile: (email: string, profile: object) => Promise<object>;
  /** Supprime définitivement un utilisateur et ses compétitions/combats. */
  deleteUser: (email: string, idJudoka: string) => Promise<OperationResult>;
  /** Annule une invitation d'accès en attente. */
  deleteAccessInvitation: (email: string, invitedEmail: string) => Promise<OperationResult>;
  /** Liste les administrateurs, les utilisateurs et les invitations d'accès en attente. */
  getAdminsManagement: (email: string, request?: UsersPageRequest) => Promise<AdminsManagement>;
  /** PAGE-3 : page suivante ou recherche dans la liste des utilisateurs. */
  getUsersPage: (email: string, request?: UsersPageRequest) => Promise<UsersPage>;
  /** Promeut un judoka au rôle administrateur. */
  grantAdminRole: (email: string, targetEmail: string) => Promise<OperationResult>;
  /** COACH-ROLE : affecte un compte avec e-mail comme coach d'un club ; la base en déduit le rôle. */
  grantCoachRole: (email: string, idJudoka: string, clubId?: string) => Promise<OperationResult>;
  /** CLUBADM-010 : comptes à nommer coach ou admin d'un club, par nom (8 au plus, périmètre de l'appelant). */
  getClubCandidates: (
    email: string,
    idClub: string,
    role: "coach" | "admin",
    query: string
  ) => Promise<{ candidates: { judokaId: string; fullName: string; meta: string }[] }>;
  /** CLUBADM-010 : retire un coach d'un club, ses autres clubs coachés restent. */
  removeClubCoach: (email: string, idClub: string, idCoach: string) => Promise<OperationResult>;
  /** Retire le rôle administrateur d'un judoka. */
  revokeAdminRole: (email: string, idJudoka: string) => Promise<OperationResult>;
  /** Liste les clubs (avec leurs coachs et leur nombre de judokas) et les coachs. Admin uniquement. */
  getClubsManagement: (email: string) => Promise<ClubsManagement>;
  /** Crée un club, ou le renomme si clubId est fourni. Admin uniquement. */
  saveClub: (email: string, input: { clubId?: string; name?: string }) => Promise<OperationResult>;
  /** Supprime un club sans judoka, sans coach et sans compétition. Admin uniquement. */
  deleteClub: (email: string, idClub: string) => Promise<OperationResult>;
  /** CLUBADM-008 : état de la deuxième appartenance d'un judoka (famille). */
  getMembershipRequestState: (email: string, idJudoka: string) => Promise<MembershipRequestState>;
  /** CLUBADM-008 : le judoka ou son parent demande une deuxième structure. */
  requestClubMembership: (email: string, idJudoka: string, idClub: string) => Promise<OperationResult>;
  /** CLUBADM-008 : la famille annule sa demande en attente. */
  cancelClubMembershipRequest: (email: string, idJudoka: string) => Promise<OperationResult>;
  /** CLUBADM-008 : demandes en attente que l'appelant peut décider (admin global : toutes). */
  getMembershipRequests: (email: string) => Promise<{ requests: MembershipRequestItem[] }>;
  /** CLUBADM-008 : accepte ou refuse une demande en attente. */
  decideMembershipRequest: (email: string, idRequest: string, accept: boolean) => Promise<OperationResult>;
  /** CLUB-001 : remplace les clubs d'un judoka et choisit son club principal (le premier par défaut). Admin uniquement. */
  setJudokaClubs: (
    email: string,
    idJudoka: string,
    clubIds: string[],
    mainClubId?: string | null
  ) => Promise<OperationResult>;
  /** Importe des profils JUDOKA/PARENT en masse depuis un fichier CSV. */
  importUsersCsv: (
    email: string,
    csvContent: string,
    seasonStartYear?: number,
    /** CLUBADM-003 : club de l'import, choisi par un admin de club. */
    clubId?: string
  ) => Promise<UserImportSummary>;
  /** CLUBADM-001 : l'admin global nomme un admin du club, choisi par son nom (CLUBADM-010). */
  addClubAdmin: (email: string, idClub: string, idAdmin: string) => Promise<OperationResult>;
  /** CLUBADM-001 : l'admin global retire un admin du club. */
  removeClubAdmin: (email: string, idClub: string, idAdmin: string) => Promise<OperationResult>;
  /** Supprime une compétition de club. */
  deleteClubCompetition: (email: string, idClubCompetition: string) => Promise<OperationResult>;
  /** Détache une participation personnelle d'une compétition de club. */
  detachClubCompetitionParticipant: (
    email: string,
    idClubCompetition: string,
    idCompetition: string
  ) => Promise<OperationResult>;
  /** Détail d'une compétition de club et de ses participations. */
  getClubCompetitionDetail: (
    email: string,
    idClubCompetition: string
  ) => Promise<ClubCompetitionDetail>;
  /** Crée ou met à jour une compétition de club. */
  saveClubCompetition: (email: string, input: Record<string, unknown>) => Promise<OperationResult>;
  /** Supprime une compétition personnelle. */
  deleteCompetition: (email: string, idCompetition: string) => Promise<OperationResult>;
  /** Enregistre le classement final d'une compétition. */
  finalizeCompetition: (
    email: string,
    idCompetition: string,
    result: string
  ) => Promise<OperationResult>;
  /** Détail d'une compétition personnelle (combats, droits, judokas accessibles). */
  getCompetitionDetail: (email: string, idCompetition: string) => Promise<CompetitionDetail>;
  /** Crée ou met à jour une compétition personnelle. */
  saveCompetition: (email: string, competition: Record<string, unknown>) => Promise<OperationResult>;
  /** Enregistre le bilan post-compétition rédigé par le coach. */
  saveCoachReview: (email: string, idCompetition: string, review: string) => Promise<OperationResult>;
  /** CONV-002 : réponse « Présent » ou « Absent » d'une participation à une compétition club. */
  savePresence: (
    email: string,
    idCompetition: string,
    presence: "PRESENT" | "ABSENT"
  ) => Promise<OperationResult & { competition?: Competition }>;
  /** Met à jour la catégorie d'âge, le poids, la ceinture, le genre, l'année dans la catégorie et la garde d'un judoka. */
  saveJudokaInfo: (
    email: string,
    idJudoka: string,
    ageCategory: string,
    weightCategory: string,
    beltColor: string,
    gender: string,
    yearInCategory: string,
    handedness: string
  ) => Promise<OperationResult>;
  /** Ajoute un combat à une compétition. */
  ajouterCombat: (email: string, combat: Record<string, unknown>) => Promise<OperationResult>;
  /** Supprime un combat. */
  deleteCombat: (email: string, idCombat: string) => Promise<OperationResult>;
  /** Met à jour un combat existant. */
  updateCombat: (email: string, combat: Record<string, unknown>) => Promise<OperationResult>;
  /** Calcule les statistiques agrégées du tableau de bord coach selon les filtres fournis. */
  getCoachDashboard: (email: string, filters: CoachDashboardFilters) => Promise<CoachDashboard>;
  /** Agenda FFJDA : événements à venir, réservés aux coachs (AGD-001). */
  getFfjudoEvents: (email: string) => Promise<FfjudoAgenda>;
  /** Cherche des combats visibles par le coach selon des filtres structurés (outil MCP combats.search). */
  searchCombats: (
    email: string,
    filters?: CoachChatFilters,
    limit?: number
  ) => Promise<{ matches: CoachAssistantMatch[] }>;
}

/** Agenda FFJDA : un événement à venir tel que l'écran l'affiche (aucune donnée de contact). */
export interface FfjudoAgendaEvent {
  eventKey: string;
  titre: string;
  dateDebut: string;
  dateFin: string;
  inscriptionCloture: string;
  typeEvenement: string;
  lieu: string;
  ville: string;
  /** AGD-023 : code postal de l'événement, cherché par la recherche libre ; vide si inconnu. */
  codePostal: string;
  ligue: string;
  proprietaire: string;
  sourceUrl: string;
  /** AGD-012 : UV proposées par la séance (« UV1 »…« UV4 »), vide hors passage de grade. */
  uvs: string[];
  /** AGD-015 : dans visés (1 à 6), lus dans le titre d'une séance d'UV ; vide si inconnus. */
  grades: number[];
  /** AGD-019 : niveau suggéré pour la compétition club, déduit de l'organisateur ; vide si inconnu. */
  suggestedLevel: string;
  /** AGD-020 : catégorie d'âge citée seule par le titre ; vide sinon. */
  suggestedAgeCategory: string;
}

/** Agenda FFJDA : événements à venir et date de la dernière synchronisation réussie ("" si aucune). */
export interface FfjudoAgenda {
  events: FfjudoAgendaEvent[];
  lastSyncAt: string;
}
