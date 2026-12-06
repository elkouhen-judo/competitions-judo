import type {
  AccessInvitation,
  AdminsManagement,
  ClubCompetitionDetail,
  CombatReadModel,
  CombatScore,
  CombatSuggestions,
  Competition,
  CompetitionDetail,
  InitialData,
  Judoka,
  JudokaProfile,
  OperationResult,
  RpcMethods,
  SeasonCompetitions,
  UserImportRowResult
} from "../core/types";

export interface RuntimeConfig {
  runtime?: string;
  appUrl?: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  /** NOTIF : clé publique Web Push ; vide = notifications indisponibles. */
  vapidPublicKey?: string;
  /** NAV-8 : adresse du lien « Contact » (RGPD_CONTACT_EMAIL) ; vide = lien masqué. */
  contactEmail?: string;
}

export interface SessionLike {
  access_token: string;
  refresh_token?: string;
  expires_at?: number;
}

export interface AuthCallbackResult {
  handled?: boolean;
  completedAuth?: boolean;
}

export interface ToastErrorLike {
  message?: string;
}

export interface ComputedRef<T> {
  readonly value: T;
}

export interface VueLike {
  reactive<T extends object>(value: T): T;
  computed<T>(getter: () => T): ComputedRef<T>;
  createApp(options: { setup(): Record<string, unknown> }): { mount(selector: string): void };
  toRefs<T extends object>(value: T): { [K in keyof T]: { value: T[K] } };
  nextTick(callback: () => void): Promise<void>;
}

export type ActionMap = Record<string, (...args: never[]) => unknown>;
export type ComputedRefMap = Record<string, ComputedRef<unknown>>;

export interface PaginationResult<T> {
  pageItems: T[];
  totalItems: number;
  totalPages: number;
  currentPage: number;
  canShowPreviousPage: boolean;
  canShowNextPage: boolean;
}

export interface PaginationRefs<T> {
  page: ComputedRef<T[]>;
  totalPages: ComputedRef<number>;
  currentPage: ComputedRef<number>;
  totalCount: ComputedRef<number>;
  canShowPreviousPage: ComputedRef<boolean>;
  canShowNextPage: ComputedRef<boolean>;
}

export type ViewId =
  | "loginView"
  | "homeView"
  | "judokaView"
  | "adminsView"
  | "competitionView"
  | "clubCompetitionFormView"
  | "clubCompetitionDetailView"
  | "competitionFormView"
  | "combatFormView"
  | "coachDashboardView"
  | "ffjudoAgendaView";

export interface NavigationSnapshot {
  viewId: ViewId;
  homeMode?: KirokuAppState["homeMode"];
  homeFilterJudokaId?: string;
  competitionId?: string;
  judokaId?: string;
  clubCompetitionId?: string;
}

export interface KirokuUi {
  $(id: string): HTMLElement;
  cleanText(value: unknown): string;
  createMountedViewModel<T extends object>(
    id: string,
    defaultState: T,
    actions?: ActionMap,
    computedRefs?: ComputedRefMap
  ): T;
  createPaginationRefs<T>(pagination: ComputedRef<PaginationResult<T>>): PaginationRefs<T>;
  formatCompetitionName(value: unknown): string;
  formatCompetitionRanking(value: unknown): string;
  formatDate(value: unknown): string;
  formatDateLong(value: unknown): string;
  formatDateTime(value: unknown): string;
  formatRecord(wins: number, losses: number, draws: number): string;
  formatRelativeDay(value: unknown): string;
  formatWeight(value: unknown): string;
  formatResultat(value: unknown): string;
  getDaysFromToday(value: unknown): number | null;
  getClassementBadgeClass(value: unknown): string;
  getBeltBackground(value: unknown): string;
  getBeltColors(value: unknown): { first: string; second: string };
  formatCountdown(value: unknown): string;
  getCompactJudokaLabel(judoka: Partial<Judoka> | null | undefined): string;
  getCurrentLocalDate(): string;
  getSeasonStartYear(dateValue: unknown): number | null;
  formatSeasonLabel(startYear: number): string;
  isRegisteredForDate(judoka: Partial<Judoka> | null | undefined, dateValue: unknown): boolean;
  getJudokaClubIds(judoka: Partial<Judoka> | null | undefined): string[];
  onChoiceKeydown(event: KeyboardEvent): void;
  getJudokaDisplayName(judoka: Partial<Judoka> | null | undefined): string;
  getJudokaInitials(judoka: Partial<Judoka> | null | undefined): string;
  mountViewModel<T extends object>(
    id: string,
    viewModel: T,
    actions?: ActionMap,
    computedRefs?: ComputedRefMap
  ): void;
  normalizeDisplayName(value: unknown): string;
  /** VOC-008 : « de Léa », « d'Ali ». */
  withDe(name: unknown): string;
  normalizeLastName(value: unknown): string;
  pluralize(count: number, singular: string, plural?: string): string;
  showView(
    id: ViewId,
    options?: {
      replace?: boolean;
      routeState?: Partial<NavigationSnapshot>;
      skipHistory?: boolean;
      preserveScroll?: boolean;
    }
  ): void;
  toInputDate(value: unknown): string;
  viewIds: readonly ViewId[];
}

export interface ManagedAdminCard {
  judokaId: string;
  fullName: string;
  accountEmail: string;
  isCurrentAdmin: boolean;
}

export interface ManagedUserCard {
  judokaId: string;
  fullName: string;
  accountEmail: string;
  roleLabel: string;
  isAdmin: boolean;
  isCurrentUser: boolean;
  isPending: boolean;
  /** Club principal du judoka ("" si aucun) ; les profils PARENT n'appartiennent à aucun club. */
  clubId: string;
  /** CLUB-001 : toutes ses structures (club, pôle espoir…), club principal compris. */
  clubIds: string[];
  canHaveClub: boolean;
  /** COACH-ROLE : rôle coach actuel (il se donne et se retire sur la carte du club, CLUBADM-010). */
  isCoach: boolean;
  /** ADMIN-3 : catégorie d'âge, et signal « Sans club » / « Non réinscrit » d'un judoka. */
  ageCategory: string;
  flag: string;
}

export interface CompetitionCombatCard {
  combatId: string;
  judokaId: string;
  competitionId: string;
  opponent: string;
  opponentStance: string;
  stage: string;
  stageLabel: string;
  resultLetter: string;
  judokaHandedness: string;
  result: string;
  victoryType?: string;
  scoreLabels: string[];
  concededScoreLabels: string[];
  /** Score officiel « IWY - IWY » ; vide si non renseigné. */
  officialScoreLabel?: string;
  resultClass: string;
  judokaDisplayName: string;
  showJudoka: boolean;
  canEdit: boolean;
  notes: string;
  pendingSync?: boolean;
  pendingError?: string;
  pendingOperationId?: string;
}

export type PendingOfflineOperationType = "ajouterCombat" | "updateCombat" | "finalizeCompetition";
export type PendingOfflineOperationStatus = "pending" | "syncing" | "synced" | "failed" | "conflict";

export interface PendingOfflineOperation {
  id: string;
  type: PendingOfflineOperationType;
  competitionId: string;
  payload: unknown[];
  userEmail: string;
  createdAt: string;
  status: PendingOfflineOperationStatus;
  errorMessage?: string;
  summary: string;
}

export interface PresenceProjection {
  /** La participation appartient à une compétition club qui demande une réponse. */
  isAsked: boolean;
  /** La famille peut encore répondre (date limite non passée). */
  isOpen: boolean;
  canAnswer: boolean;
  presence: "" | "PRESENT" | "ABSENT";
  responseDeadline: string;
}

export interface ScreenProjections {
  formatCombatStage(stage: unknown): string;
  projectPresence(
    competition: Pick<Competition, "clubCompetitionId" | "competitionDate" | "presence" | "convocation"> | null | undefined,
    today: string,
    isClubCoach: boolean
  ): PresenceProjection;
  getWeightCategoryOptions(ageCategory: string, gender?: string): string[];
  getYearInCategoryOptions(ageCategory: string): string[];
  mergePendingCombatCards(
    cards: CompetitionCombatCard[],
    pendingOperations: PendingOfflineOperation[] | null | undefined,
    competitionId: string,
    helpers: {
      formatResultat(value: unknown): string;
      normalizeDisplayName(value: unknown): string;
      showJudoka: boolean;
      canEdit: boolean;
      judokas: Judoka[];
      getJudokaDisplayName(judoka: Partial<Judoka> | null | undefined): string;
    }
  ): CompetitionCombatCard[];
  paginateList<T>(
    items: T[] | null | undefined,
    currentPage: number,
    pageSize: number
  ): {
    pageItems: T[];
    totalItems: number;
    totalPages: number;
    currentPage: number;
    canShowPreviousPage: boolean;
    canShowNextPage: boolean;
  };
  projectCompetitionCombats(
    combats: CombatReadModel[],
    helpers: {
      formatResultat(value: unknown): string;
      normalizeDisplayName(value: unknown): string;
      showJudoka: boolean;
      canEdit: boolean;
    }
  ): {
    combats: CompetitionCombatCard[];
    combatsEmptyMessage: string;
    hasCombats: boolean;
    isLoadingCombats: boolean;
  };
  projectCompetitionDetail(
    competition: Competition,
    canEditCompetition: boolean,
    helpers: { formatDate(value: unknown): string }
  ): {
    competitionTitle: string;
    competitionSubtitle: string;
    competitionDate: string;
    ageWeightLabel: string;
    competitionResult: string;
    competitionAiAnalysis: string;
    canEditCompetition: boolean;
    canFinalizeCompetition: boolean;
  };
  projectManagedAdmins(
    admins: Judoka[],
    currentUser: Judoka | null,
    helpers: { getJudokaDisplayName(judoka: Partial<Judoka> | null | undefined): string }
  ): {
    admins: ManagedAdminCard[];
    hasAdmins: boolean;
  };
  projectAccessInvitations(
    pendingInvitations: AccessInvitation[],
    search: string,
    currentPage: number,
    pageSize: number
  ): {
    invitations: ManagedUserCard[];
    invitationsSummary: string;
    invitationsEmptyMessage: string;
    canShowPreviousInvitationsPage: boolean;
    canShowNextInvitationsPage: boolean;
    hasInvitations: boolean;
  };
  projectManagedUsers(
    users: Judoka[],
    totalCount: number,
    search: string,
    currentPage: number,
    pageSize: number,
    currentUser: Judoka | null,
    helpers: { getJudokaDisplayName(judoka: Partial<Judoka> | null | undefined): string },
    currentSeasonStartYear?: number
  ): {
    users: ManagedUserCard[];
    usersSummary: string;
    usersEmptyMessage: string;
    canResetUsersSearch: boolean;
    canShowNextUsersPage: boolean;
    hasUsers: boolean;
  };
}

/** CONFIRM-1 : une confirmation affichée par l'appli. */
export interface ConfirmOptions {
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

export interface NotificationsApi {
  /** CONFIRM-1 : vrai si l'utilisateur confirme ; jamais de fenêtre native du navigateur. */
  confirmAction(options: ConfirmOptions): Promise<boolean>;
  clearMessage(): void;
  dismissToast(toastId: string): void;
  showError(error: ToastErrorLike | unknown): void;
  showSuccess(message: string): void;
}

export interface AuthApi {
  clearVercelSession(): void;
  getLocalSessionEmailKey(): string;
  getValidVercelSession(): Promise<SessionLike | null>;
  hasLocalVercelSession(): boolean;
  logoutSupabaseSession(): Promise<void>;
  parseVercelAuthCallback(): Promise<AuthCallbackResult | undefined>;
  startGoogleLogin(): void;
}

export interface HomeScreen {
  applyInitialData(): void;
  getHomeActiveJudokaId(): string;
  hideHomeFilterOptions(): void;
  setHomeMode(mode: "judoka" | "parentHome" | "coachHome" | "coach" | "coachJudoka" | "family"): void;
  showHome(): void;
  showHomeFilterOptions(): void;
}

export interface JudokaScreen {
  showJudokaProfile(idJudoka?: string, keepMessage?: boolean): void;
}

export interface CompetitionDetailDeps {
  deleteCombat(idCombat: string): void;
  showCombatForm(idCombat?: string | Event): void;
}

export interface CompetitionDetailScreen {
  getCurrentCompetition(): Competition;
  openCompetition(idCompetition: string, keepMessage?: boolean, onLoaded?: () => void): void;
  openCompetitionFromClubDetail(idCompetition: string, participants?: ClubParticipantLink[]): void;
  openCompetitionFromJudokaProfile(idCompetition: string): void;
  showCompetitionForm(idCompetition: string): void;
}

export interface CombatFormDeps {
  getCurrentCompetition(): Competition;
  openCompetition(idCompetition: string, keepMessage?: boolean, onLoaded?: () => void): void;
}

export interface CombatFormScreen {
  bindEvents(): void;
  deleteCombat(idCombat: string): void;
  showCombatForm(idCombat?: string | Event): void;
}

/** COACH-4 : un participant d'une compétition club, dans l'ordre de sa liste. */
export interface ClubParticipantLink {
  competitionId: string;
  judokaName: string;
}

export interface ClubCompetitionDeps {
  openCompetitionFromClubDetail(idCompetition: string, participants?: ClubParticipantLink[]): void;
}

/** AGD-018 : champs du formulaire « Nouvelle compétition » préremplis depuis l'agenda FFJDA. */
export interface ClubCompetitionPrefill {
  name: string;
  competitionDate: string;
  level: string;
  ageCategory: string;
}

export interface ClubCompetitionScreen {
  confirmDeleteClubCompetitionById(idClubCompetition: string, name?: string): void;
  openClubCompetition(idClubCompetition: string): void;
  showClubCompetitionForm(prefill?: ClubCompetitionPrefill): void;
}

export interface CompetitionScreen {
  bindEvents(): void;
  confirmDeleteClubCompetitionById(idClubCompetition: string, name?: string): void;
  openClubCompetition(idClubCompetition: string): void;
  openCompetition(idCompetition: string, keepMessage?: boolean, onLoaded?: () => void): void;
  openCompetitionFromJudokaProfile(idCompetition: string): void;
  showClubCompetitionForm(prefill?: ClubCompetitionPrefill): void;
  showCompetitionForm(idCompetition: string): void;
}

/** AGD : agenda FFJDA en lecture seule, ouvert depuis le menu du compte. */
export interface FfjudoAgendaScreen {
  showFfjudoAgenda(): void;
}

export interface AdminsScreen {
  showAdminsManagement(keepMessage?: boolean): void;
}

/** TDB-1 : une compétition club dont on ouvre les statistiques depuis sa fiche. */
export interface CoachDashboardCompetitionPreset {
  clubCompetitionId: string;
  name: string;
  competitionDate: string;
  /** Les compétitions individuelles des participants. */
  competitionIds: string[];
  clubId: string;
}

export interface CoachDashboardScreen {
  showCoachDashboard(options?: { competition?: CoachDashboardCompetitionPreset }): void;
}

export interface LoginScreen {
  bindEvents(): void;
  init(): Promise<void>;
  showInvitationRequired(): void;
  showProfileRegistration(): void;
  showVercelLogin(): void;
  startGoogleLogin(): void;
}

export interface AppScreens {
  admins: AdminsScreen;
  coachDashboard: CoachDashboardScreen;
  competition: CompetitionScreen;
  ffjudoAgenda: FfjudoAgendaScreen;
  home: HomeScreen;
  judoka: JudokaScreen;
  login: LoginScreen;
}

export interface KirokuAppState {
  currentUser: Judoka | null;
  isAdmin: boolean;
  /** CLUBADM-001 : clubs administrés ; non vide, la gestion des accès est ouverte. */
  adminClubIds: string[];
  /** ROL-007 : enfants rattachés d'un parent, distincts des judokas des clubs qu'il coache. */
  childJudokaIds: string[];
  isCoach: boolean;
  isParent: boolean;
  homeMode: "judoka" | "parentHome" | "coachHome" | "coach" | "coachJudoka" | "family";
  competitions: Competition[];
  /** Bilan des combats par compétition, pour les cartes de l'accueil. */
  combatRecords: Record<string, { total: number; wins: number; losses: number; draws: number }>;
  clubCompetitions: Array<{ clubCompetitionId: string; name: string; competitionDate: string; clubId?: string; responseDeadline?: string }>;
  /** Clubs coachés par l'utilisateur connecté (vide si non coach). */
  clubs: Array<{ clubId: string; name: string }>;
  /** CLUB-010 : noms des clubs de l'utilisateur et des judokas qu'il voit. */
  clubNames: Array<{ clubId: string; name: string }>;
  /** Club choisi pour filtrer l'espace coach ("" = tous ses clubs). */
  selectedClubId: string;
  currentCompetition: CompetitionDetail["competition"] | null;
  judokas: Judoka[];
  currentCombats: CompetitionDetail["combats"];
  /** COMBAT-SUGG : adversaires et techniques déjà saisis pour le judoka de la compétition ouverte. */
  currentCombatSuggestions: CombatSuggestions | null;
  /** PAGE-2 : début de la période chargée à l'ouverture ("" = tout l'historique). */
  loadedFrom: string;
  /** PAGE-2 : date de la plus ancienne compétition du périmètre ("" si aucune). */
  oldestCompetitionDate: string;
  /** PAGE-2 : saisons passées chargées à la demande (année de début de saison). */
  loadedSeasonStartYears: number[];
  isLoadingSeason: boolean;
  currentJudokaProfile: JudokaProfile | null;
  managedAdmins: AdminsManagement["admins"];
  managedUsers: AdminsManagement["users"];
  /** PAGE-3 : nombre d'utilisateurs qui répondent à la recherche, toutes pages confondues. */
  managedUsersTotal: number;
  managedAccessInvitations: AdminsManagement["accessInvitations"];
  canEditCurrentCompetition: boolean;
  isLoadingCompetition: boolean;
  isSubmitting: boolean;
  isOnline: boolean;
  isUsingCachedData: boolean;
  cachedDataLoadedAt: string;
  pendingRpcKeys: Record<string, boolean>;
  pendingOperations: PendingOfflineOperation[];
  homeFilterJudokaId: string;
  competitionsCurrentPage: number;
  clubCompetitionsCurrentPage: number;
  clubCompetitionsSearchText: string;
  clubCompetitionParticipantsCurrentPage: number;
  clubCompetitionAvailableJudokasCurrentPage: number;
  clubCompetitionFormParticipantsCurrentPage: number;
  judokaCompetitionResultsCurrentPage: number;
  adminsCurrentPage: number;
  usersSearch: string;
  usersCurrentPage: number;
  accessInvitationsCurrentPage: number;
}

export interface RunServerOptions {
  actionKey?: string;
  retrySessionOnce?: boolean;
  bypassOfflineQueue?: boolean;
}

export type RpcClientMethod = keyof RpcMethods;
export type RpcClientArgs<M extends RpcClientMethod> = RpcMethods[M] extends (
  email: string,
  ...args: infer TArgs
) => Promise<unknown>
  ? TArgs
  : never;
export type RpcClientResult<M extends RpcClientMethod> = Awaited<ReturnType<RpcMethods[M]>>;

/** ECRIT-2 : après une écriture, le navigateur met à jour son état et son cache sans recharger. */
export interface LocalDataApi {
  saveCompetition(competition: Competition): void;
  removeCompetition(competitionId: string): void;
  saveCombat(combat: CombatReadModel): void;
  removeCombat(combatId: string): void;
  saveClubCompetition(
    clubCompetition: InitialData["clubCompetitions"][number],
    competitions: Competition[]
  ): void;
  removeClubCompetition(clubCompetitionId: string, participationsDeleted?: boolean, deletedCompetitionIds?: string[]): void;
  /** PAGE-2 : ajoute une saison passée chargée à la demande. */
  addSeason(season: SeasonCompetitions): void;
}

/** NOTIF : état des notifications push sur cet appareil. */
export type PushState = "unavailable" | "needs-install" | "denied" | "off" | "on";

/** NOTIF : appel RPC promis, limité aux méthodes d'abonnement. */
export type PushRpc = <M extends "subscribePush" | "unsubscribePush">(
  method: M,
  args: RpcClientArgs<M>
) => Promise<unknown>;

export interface PushApi {
  getPushState(vapidPublicKey: string): Promise<PushState>;
  enablePush(vapidPublicKey: string, rpc: PushRpc): Promise<PushState>;
  resumePush(vapidPublicKey: string, rpc: PushRpc): Promise<PushState>;
  disablePush(rpc: PushRpc): Promise<void>;
  attachPush(rpc: PushRpc): Promise<void>;
}

/** NOTIF : état réactif et actions des notifications, partagés par l'en-tête et les écrans. */
export interface PushController {
  status: { state: PushState };
  refresh(): Promise<void>;
  /** NOTIF-001 : à appeler depuis un geste de l'utilisateur. */
  enable(): Promise<void>;
  disable(): Promise<void>;
}

export interface KirokuApp {
  applyInitialData(data: InitialData): void;
  push: PushController;
  local: LocalDataApi;
  auth: AuthApi;
  cancelPendingOperation(operationId: string): void;
  confirmAndRun<M extends RpcClientMethod>(config: {
    message: string;
    /** Libellé du bouton de confirmation (« Supprimer » par défaut). */
    confirmLabel?: string;
    cancelLabel?: string;
    method: M;
    args: RpcClientArgs<M>;
    onSuccess?: (response: RpcClientResult<M>) => void;
  }): Promise<void>;
  defaultListPageSize: number;
  loginScreen?: LoginScreen;
  loadCachedInitialData(): boolean;
  notifications: NotificationsApi;
  persistNavigationState(routeState?: Partial<NavigationSnapshot>): void;
  reloadInitialData(): void;
  reloadInitialDataThen(afterReload: () => void): void;
  resetApplicationState(): void;
  setSelectedClubId(clubId: string): void;
  runServer<M extends RpcClientMethod>(
    method: M,
    args: RpcClientArgs<M>,
    success?: (result: RpcClientResult<M>) => void,
    failure?: (error: unknown) => void
  ): Promise<void>;
  runServerWithOptions<M extends RpcClientMethod>(
    method: M,
    args: RpcClientArgs<M>,
    success?: (result: RpcClientResult<M>) => void,
    failure?: (error: unknown) => void,
    options?: RunServerOptions
  ): Promise<void>;
  runtimeConfig: RuntimeConfig;
  restoreNavigationState(): void;
  screens: AppScreens;
  setHeaderVisible(visible: boolean): void;
  showHome?(): void;
  state: KirokuAppState;
  ui: KirokuUi;
}

export interface JudokaProfilePresentationHelpers {
  formatCompetitionName(value: unknown): string;
  formatCompetitionRanking(value: unknown): string;
  formatDate(value: unknown): string;
  getJudokaDisplayName(judoka: Partial<Judoka> | null | undefined): string;
  getJudokaInitials(judoka: Partial<Judoka> | null | undefined): string;
  getCurrentLocalDate?(): string;
  formatRelativeDay?(value: unknown): string;
  formatCountdown?(value: unknown): string;
  isRegisteredForDate?(judoka: Partial<Judoka> | null | undefined, dateValue: unknown): boolean;
}

export interface CombatScoreFormRow {
  category: string;
  technique: string;
  neWazaType: string;
  value: string;
  /** COMBAT-PTS : qui a marqué le point (JUDOKA ou ADVERSAIRE). */
  camp?: string;
  /** Saisie libre en cours (« Autre technique… »), même si le champ est encore vide. */
  customTechnique?: boolean;
  /** Clé stable de la ligne dans le déroulé (réordonnable). */
  key?: number;
  /** Point ajouté par « Victoire par / Défaite par », retiré si la décision change avant d'être précisé. */
  autoFromDecision?: boolean;
}

export interface CombatTechniqueFamily {
  label: string;
  techniques: string[];
}

export interface CompetitionFormHelpers {
  createEmptyCombatScoreRow(): CombatScoreFormRow;
  isCombatScoreRowComplete(score: CombatScoreFormRow): boolean;
  neWazaFamilies: CombatTechniqueFamily[];
  neWazaTechniques: string[];
  tachiWazaFamilies: CombatTechniqueFamily[];
  tachiWazaTechniques: string[];
}

export interface JudokaProfileViewModel {
  profileTitle: string;
  profileSubtitle: string;
  seasonCompetitionCount: string;
  seasonCombatCount: string;
  seasonWins: string;
  seasonLosses: string;
  seasonDraws: string;
  victoryRate: string;
  winShare: number;
  lossShare: number;
  heroAvatar: string;
  heroName: string;
  heroSummary: string;
  heroCategory: string;
  heroWeightCategory: string;
  heroYearInCategory: string;
  heroHandedness: string;
  heroUnregistered: string;
  heroSeason: string;
  victoriesByDecisionType: Array<{ decisionType: string; count: number; rate: number }>;
  defeatsByDecisionType: Array<{ decisionType: string; count: number; rate: number }>;
  topWinTechniques: Array<{ technique: string; count: number }>;
  hasTopWinTechniques: boolean;
  competitionResults: Array<{
    competitionId: string;
    name: string;
    date: string;
    result: string;
    needsRanking: boolean;
    /** CONV-007 : judoka absent, sans classement attendu. */
    isAbsent: boolean;
    combatRecord: string;
    countdown: string;
    whenLabel: string;
    rankDotLabel: string;
    rankDotClass: string;
  }>;
  hasCompetitionResults: boolean;
}

export type {
  AccessInvitation,
  AdminsManagement,
  ClubCompetitionDetail,
  CombatReadModel,
  CombatScore,
  CombatSuggestions,
  Competition,
  CompetitionDetail,
  InitialData,
  Judoka,
  JudokaProfile,
  OperationResult,
  SeasonCompetitions,
  UserImportRowResult
};
