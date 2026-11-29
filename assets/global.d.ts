import type {
  AdminsScreen,
  AuthApi,
  ClubCompetitionDeps,
  ClubCompetitionScreen,
  CoachDashboardScreen,
  FfjudoAgendaScreen,
  CombatFormDeps,
  CombatFormScreen,
  CompetitionDetailDeps,
  CompetitionDetailScreen,
  CompetitionScreen,
  CompetitionFormHelpers,
  HomeScreen,
  JudokaProfile,
  JudokaProfilePresentationHelpers,
  JudokaProfileViewModel,
  JudokaScreen,
  KirokuApp,
  KirokuUi,
  LoginScreen,
  NotificationsApi,
  PushApi,
  RuntimeConfig,
  ScreenProjections,
  VueLike
} from "./types";

declare global {
  interface Window {
    Vue: VueLike;
    KIROKU_RUNTIME_CONFIG: RuntimeConfig;
    KirokuUI: KirokuUi;
    KirokuScreenProjections: ScreenProjections;
    KirokuPush: PushApi;
    KirokuCompetitionFormHelpers: CompetitionFormHelpers;
    createKirokuApp: () => KirokuApp;
    createKirokuAuth: (config: {
      runtimeConfig: RuntimeConfig;
      onInvitationRequired: () => void;
      onError: (error: unknown) => void;
    }) => AuthApi;
    createKirokuNotifications: () => NotificationsApi;
    createJudokaProfileViewModel: (
      profile: JudokaProfile | null,
      helpers: JudokaProfilePresentationHelpers
    ) => JudokaProfileViewModel | null;
    buildDecisionTypeLines: (
      entries: Array<{ decisionType: string; count: number }> | null | undefined,
      total: number
    ) => Array<{ decisionType: string; count: number; rate: number }>;
    createKirokuHomeScreen: (app: KirokuApp) => HomeScreen;
    createKirokuJudokaScreen: (app: KirokuApp) => JudokaScreen;
    createKirokuCompetitionDetailScreen: (
      app: KirokuApp,
      deps: CompetitionDetailDeps
    ) => CompetitionDetailScreen;
    createKirokuClubCompetitionScreen: (
      app: KirokuApp,
      deps: ClubCompetitionDeps
    ) => ClubCompetitionScreen;
    createKirokuCombatFormScreen: (app: KirokuApp, deps: CombatFormDeps) => CombatFormScreen;
    createKirokuCompetitionScreen: (app: KirokuApp) => CompetitionScreen;
    createKirokuAdminsScreen: (app: KirokuApp) => AdminsScreen;
    createKirokuCoachDashboardScreen: (app: KirokuApp) => CoachDashboardScreen;
    createKirokuFfjudoAgendaScreen: (app: KirokuApp) => FfjudoAgendaScreen;
    createKirokuLoginScreen: (app: KirokuApp) => LoginScreen;
  }
}

export {};
