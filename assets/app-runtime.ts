import type {
  AppScreens,
  AuthApi,
  PushController,
  PushRpc,
  PushState,
  CombatReadModel,
  Competition,
  CompetitionDetail,
  InitialData,
  KirokuApp,
  KirokuAppState,
  KirokuUi,
  LocalDataApi,
  NavigationSnapshot,
  NotificationsApi,
  PendingOfflineOperation,
  PendingOfflineOperationType,
  RpcClientArgs,
  RpcClientMethod,
  RpcClientResult,
  RunServerOptions,
  RuntimeConfig,
  SeasonCompetitions,
  ViewId
} from "./types";

function createInitialState(): KirokuAppState {
  return {
    currentUser: null,
    isAdmin: false,
    adminClubIds: [],
    childJudokaIds: [],
    isCoach: false,
    isParent: false,
    homeMode: "judoka",
    competitions: [],
    clubCompetitions: [],
    clubs: [],
    clubNames: [],
    combatRecords: {},
    selectedClubId: "",
    currentCompetition: null,
    judokas: [],
    currentCombats: [],
    currentCombatSuggestions: null,
    loadedFrom: "",
    oldestCompetitionDate: "",
    loadedSeasonStartYears: [],
    isLoadingSeason: false,
    currentJudokaProfile: null,
    managedAdmins: [],
    managedUsers: [],
    managedUsersTotal: 0,
    managedAccessInvitations: [],
    canEditCurrentCompetition: false,
    isLoadingCompetition: false,
    isSubmitting: false,
    isOnline: typeof navigator === "undefined" ? true : navigator.onLine,
    isUsingCachedData: false,
    cachedDataLoadedAt: "",
    pendingRpcKeys: {},
    pendingOperations: [],
    homeFilterJudokaId: "",
    competitionsCurrentPage: 1,
    clubCompetitionsCurrentPage: 1,
    clubCompetitionsSearchText: "",
    clubCompetitionParticipantsCurrentPage: 1,
    clubCompetitionAvailableJudokasCurrentPage: 1,
    clubCompetitionFormParticipantsCurrentPage: 1,
    judokaCompetitionResultsCurrentPage: 1,
    adminsCurrentPage: 1,
    usersSearch: "",
    usersCurrentPage: 1,
    accessInvitationsCurrentPage: 1
  };
}

(() => {
  const initialDataCachePrefix = "kiroku_initial_data:";
  const lastInitialDataCacheKey = "kiroku_initial_data:last";
  const competitionDetailCachePrefix = "kiroku_competition_detail:";
  // OFF-011 : la compétition club du jour J reste lisible hors connexion.
  const clubCompetitionDetailCachePrefix = "kiroku_club_competition_detail:";
  const judokaProfileCachePrefix = "kiroku_judoka_profile:";
  const seasonCachePrefix = "kiroku_season:";
  const combatSuggestionsCachePrefix = "kiroku_combat_suggestions:";
  const pendingOperationsStoragePrefix = "kiroku_pending_ops:";
  // MULTI-2 : club choisi par le coach, retenu sur l'appareil pour son compte.
  const selectedClubStoragePrefix = "kiroku_selected_club:";

  interface HeaderViewModel {
    showHeader: boolean;
    userName: string;
    /** V4 lot 4 : nom complet et initiales, dans le menu du compte. */
    userFullName: string;
    userInitials: string;
    roleLabel: string;
    showOfflineStatus: boolean;
    offlineStatusText: string;
  }

  // RETOUR-1 : sur mobile, glisser depuis le bord gauche vers la droite revient en arrière,
  // exactement comme la flèche « ← » de l'écran (mêmes confirmations de sortie).
  const SWIPE_BACK_EDGE = 24;
  const SWIPE_BACK_DISTANCE = 80;
  const SWIPE_BACK_MAX_SHIFT = 60;

  function isBrowserSwipeBackAvailable(): boolean {
    // Safari sur iPhone/iPad, hors appli installée, fait déjà ce geste : pas de double retour.
    const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent);
    const isStandalone =
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone) ||
      window.matchMedia("(display-mode: standalone)").matches;
    return isIos && !isStandalone;
  }

  function findSwipeBackTarget(): { panel: HTMLElement; back: HTMLButtonElement } | null {
    if (document.querySelector("dialog[open]")) return null;
    const panels = Array.from(document.querySelectorAll<HTMLElement>("section.panel:not(.hidden)"));
    for (const panel of panels) {
      const back = panel.querySelector<HTMLButtonElement>(".page-back");
      if (back && back.offsetParent !== null && !back.disabled) return { panel, back };
    }
    return null;
  }

  function setupSwipeBack() {
    if (isBrowserSwipeBackAvailable()) return;
    let gesture: { startX: number; startY: number; back: HTMLButtonElement; tracking: boolean } | null = null;
    // Retour visuel : une flèche sort du bord gauche et se colore au seuil ; la page ne bouge pas,
    // pour que les barres d'actions fixées en bas restent en place.
    const indicator = document.createElement("div");
    indicator.className = "swipe-back-indicator";
    indicator.setAttribute("aria-hidden", "true");
    indicator.innerHTML =
      '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>';
    document.body.appendChild(indicator);

    function showIndicator(dx: number, y: number) {
      const progress = Math.max(0, Math.min(dx / SWIPE_BACK_DISTANCE, 1));
      indicator.style.top = `${y}px`;
      indicator.style.transform = `translate(${-48 + progress * SWIPE_BACK_MAX_SHIFT}px, -50%)`;
      indicator.style.opacity = String(progress);
      indicator.classList.toggle("swipe-back-ready", progress >= 1);
    }

    function hideIndicator() {
      indicator.style.opacity = "0";
      indicator.style.transform = "translate(-48px, -50%)";
      indicator.classList.remove("swipe-back-ready");
    }

    window.addEventListener(
      "touchstart",
      (event) => {
        gesture = null;
        if (event.touches.length !== 1) return;
        const touch = event.touches[0];
        if (touch.clientX > SWIPE_BACK_EDGE) return;
        const target = findSwipeBackTarget();
        if (!target) return;
        gesture = { startX: touch.clientX, startY: touch.clientY, back: target.back, tracking: false };
      },
      { passive: true }
    );

    window.addEventListener(
      "touchmove",
      (event) => {
        if (!gesture || event.touches.length !== 1) return;
        const touch = event.touches[0];
        const dx = touch.clientX - gesture.startX;
        const dy = touch.clientY - gesture.startY;
        if (!gesture.tracking) {
          // Un défilement vertical abandonne le geste ; seul un mouvement surtout horizontal le suit.
          if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
            gesture = null;
            return;
          }
          if (dx > 10 && dx > Math.abs(dy) * 1.5) gesture.tracking = true;
          else return;
        }
        showIndicator(dx, gesture.startY);
      },
      { passive: true }
    );

    window.addEventListener(
      "touchend",
      (event) => {
        if (!gesture) return;
        const current = gesture;
        gesture = null;
        if (!current.tracking) return;
        const touch = event.changedTouches[0];
        const dx = touch ? touch.clientX - current.startX : 0;
        hideIndicator();
        if (dx >= SWIPE_BACK_DISTANCE) current.back.click();
      },
      { passive: true }
    );

    window.addEventListener("touchcancel", () => {
      hideIndicator();
      gesture = null;
    });
  }

  function setupTooltipPositioning() {
    const tooltipSelector = ".tooltip, .info-tip";
    const contentSelector = ".tooltip-content, .info-tip-bubble";
    const viewportPadding = 12;

    const findTooltip = (target: EventTarget | null): HTMLElement | null => {
      if (!(target instanceof Element)) {
        return null;
      }
      const tooltip = target.closest(tooltipSelector);
      return tooltip instanceof HTMLElement ? tooltip : null;
    };

    const syncTooltipPosition = (tooltip: HTMLElement) => {
      const content = tooltip.querySelector(contentSelector);
      if (!(content instanceof HTMLElement)) {
        return;
      }

      tooltip.style.removeProperty("--tooltip-shift-x");
      tooltip.style.removeProperty("--tooltip-arrow-shift-x");
      const rect = content.getBoundingClientRect();
      const rightLimit = window.innerWidth - viewportPadding;
      let shift = 0;

      if (rect.left < viewportPadding) {
        shift = viewportPadding - rect.left;
      } else if (rect.right > rightLimit) {
        shift = rightLimit - rect.right;
      }

      const roundedShift = Math.round(shift);
      tooltip.style.setProperty("--tooltip-shift-x", `${roundedShift}px`);
      tooltip.style.setProperty("--tooltip-arrow-shift-x", `${-roundedShift}px`);
    };

    document.addEventListener("pointerover", (event) => {
      const tooltip = findTooltip(event.target);
      if (tooltip) {
        syncTooltipPosition(tooltip);
      }
    });
    document.addEventListener("focusin", (event) => {
      const tooltip = findTooltip(event.target);
      if (tooltip) {
        syncTooltipPosition(tooltip);
      }
    });
    window.addEventListener("resize", () => {
      document.querySelectorAll<HTMLElement>(tooltipSelector).forEach(syncTooltipPosition);
    });
  }

  // Routing/history concern: which view is shown, how it's reflected in the URL/history
  // entry, and how a navigation snapshot is persisted/restored across reloads. Decoupled
  // from the data layer below — it only ever reaches into `screens` and `state`.
  function createNavigationController(ui: KirokuUi, state: KirokuAppState, screens: AppScreens) {
    const { $, viewIds } = ui;
    const navigationStateStorageKey = "kiroku_navigation_state";
    let currentViewId: ViewId = "loginView";
    let hasNavigationState = false;

    function showHome() {
      screens.home.showHome();
    }

    function readHistoryNavigationState(stateValue: unknown): NavigationSnapshot | null {
      if (stateValue && typeof stateValue === "object" && "kirokuNavigation" in stateValue) {
        return normalizeNavigationSnapshot(
          (stateValue as { kirokuNavigation?: unknown }).kirokuNavigation
        );
      }
      if (stateValue && typeof stateValue === "object" && "kirokuView" in stateValue) {
        const viewId = String((stateValue as { kirokuView?: unknown }).kirokuView || "");
        if (isViewId(viewId)) {
          return { viewId };
        }
      }
      return null;
    }

    function isViewId(value: string): value is ViewId {
      return viewIds.includes(value as ViewId);
    }

    function getViewFromHash(hash: string): ViewId | "" {
      const slug = String(hash || "").replace(/^#\/?/, "").split("?", 1)[0];
      const found = viewIds.find((viewId) => viewId.replace(/View$/, "").toLowerCase() === slug);
      return found || "";
    }

    function getHashNavigationState(hash: string): Partial<NavigationSnapshot> {
      const query = String(hash || "").split("?")[1] || "";
      const params = new URLSearchParams(query);
      return {
        homeMode: (params.get("mode") || undefined) as NavigationSnapshot["homeMode"],
        homeFilterJudokaId: params.get("judoka") || undefined,
        competitionId: params.get("competition") || undefined,
        clubCompetitionId: params.get("clubCompetition") || undefined
      };
    }

    function getViewHash(id: ViewId, navigationState: NavigationSnapshot) {
      const params = new URLSearchParams();
      if (id === "homeView" && navigationState.homeMode) params.set("mode", navigationState.homeMode);
      if (navigationState.homeFilterJudokaId) params.set("judoka", navigationState.homeFilterJudokaId);
      if (navigationState.competitionId) params.set("competition", navigationState.competitionId);
      if (navigationState.clubCompetitionId) params.set("clubCompetition", navigationState.clubCompetitionId);
      const query = params.toString();
      return `#${id.replace(/View$/, "").toLowerCase()}${query ? `?${query}` : ""}`;
    }

    function syncHistory(id: ViewId, replace: boolean, navigationState: NavigationSnapshot) {
      const stateValue = { kirokuView: id, kirokuNavigation: navigationState };
      const url = getViewHash(id, navigationState);
      if (replace || !hasNavigationState) {
        window.history.replaceState(stateValue, "", url);
        hasNavigationState = true;
        return;
      }

      if (window.history.state && window.history.state.kirokuView === id) {
        window.history.replaceState(stateValue, "", url);
        return;
      }

      window.history.pushState(stateValue, "", url);
    }

    function focusActiveView(id: ViewId, preserveScroll: boolean) {
      const view = $(id);
      if (!preserveScroll) {
        window.scrollTo({ top: 0, left: 0, behavior: "auto" });
      }
      view.setAttribute("tabindex", "-1");
      window.Vue.nextTick(() => view.focus({ preventScroll: true }));
    }

    function showView(
      id: ViewId,
      options: {
        replace?: boolean;
        routeState?: Partial<NavigationSnapshot>;
        skipHistory?: boolean;
        preserveScroll?: boolean;
      } = {}
    ) {
      viewIds.forEach((viewId) => {
        $(viewId).classList.add("hidden");
      });

      $(id).classList.remove("hidden");
      currentViewId = id;
      const navigationState = persistNavigationState({ ...options.routeState, viewId: id });
      if (!options.skipHistory) {
        syncHistory(id, Boolean(options.replace), navigationState);
      }
      focusActiveView(id, Boolean(options.preserveScroll));
    }

    function getCurrentNavigationSnapshot(routeState: Partial<NavigationSnapshot> = {}): NavigationSnapshot {
      return {
        viewId: routeState.viewId || currentViewId,
        homeMode: routeState.homeMode || state.homeMode,
        homeFilterJudokaId:
          routeState.homeFilterJudokaId !== undefined
            ? routeState.homeFilterJudokaId
            : state.homeFilterJudokaId,
        competitionId:
          routeState.competitionId !== undefined
            ? routeState.competitionId
            : state.currentCompetition?.competitionId || "",
        judokaId:
          routeState.judokaId !== undefined
            ? routeState.judokaId
            : state.currentJudokaProfile?.judoka?.judokaId || "",
        clubCompetitionId: routeState.clubCompetitionId || ""
      };
    }

    function normalizeNavigationSnapshot(value: unknown): NavigationSnapshot | null {
      if (!value || typeof value !== "object") {
        return null;
      }
      const candidate = value as Partial<NavigationSnapshot>;
      const viewId = String(candidate.viewId || "");
      if (!isViewId(viewId) || viewId === "loginView") {
        return null;
      }
      return {
        viewId,
        homeMode: isHomeMode(candidate.homeMode) ? candidate.homeMode : undefined,
        homeFilterJudokaId: String(candidate.homeFilterJudokaId || ""),
        competitionId: String(candidate.competitionId || ""),
        judokaId: String(candidate.judokaId || ""),
        clubCompetitionId: String(candidate.clubCompetitionId || "")
      };
    }

    function isHomeMode(value: unknown): value is KirokuAppState["homeMode"] {
      return ["judoka", "parentHome", "coachHome", "coach", "coachJudoka", "family"].includes(
        String(value)
      );
    }

    function persistNavigationState(routeState: Partial<NavigationSnapshot> = {}): NavigationSnapshot {
      const snapshot = getCurrentNavigationSnapshot(routeState);
      try {
        sessionStorage.setItem(navigationStateStorageKey, JSON.stringify(snapshot));
      } catch (_error) {
        // Navigation restore is best-effort; browser storage can be unavailable in private contexts.
      }
      return snapshot;
    }

    function readSavedNavigationState(): NavigationSnapshot | null {
      try {
        const saved = sessionStorage.getItem(navigationStateStorageKey);
        return saved ? normalizeNavigationSnapshot(JSON.parse(saved)) : null;
      } catch (_error) {
        return null;
      }
    }

    function clearNavigationState() {
      try {
        sessionStorage.removeItem(navigationStateStorageKey);
      } catch (_error) {
        // Nothing to clear when session storage is unavailable.
      }
    }

    function readHashSnapshot(hash: string) {
      return normalizeNavigationSnapshot({ viewId: getViewFromHash(hash), ...getHashNavigationState(hash) });
    }

    // NOTIF-005 : lien d'une notification à ouvrir à la restauration ; lu au lancement, car
    // l'affichage des données en cache réécrit l'adresse avant la restauration.
    let pendingLinkHash = getHashNavigationState(window.location.hash).competitionId ? window.location.hash : "";

    function restoreNavigationState() {
      const linked = pendingLinkHash ? readHashSnapshot(pendingLinkHash) : null;
      pendingLinkHash = "";
      const restored =
        linked ||
        readHistoryNavigationState(window.history.state) ||
        readSavedNavigationState() ||
        readHashSnapshot(window.location.hash);
      showRestoredNavigationState(restored, { replace: true });
    }

    // NOTIF-005 : l'application déjà ouverte reçoit l'adresse de la notification touchée ;
    // avant que le compte soit chargé, l'adresse attend la restauration de la navigation.
    function openFromUrl(url: string) {
      const hash = url.includes("#") ? url.slice(url.indexOf("#")) : "";
      if (!state.currentUser) {
        pendingLinkHash = hash;
        return;
      }
      showRestoredNavigationState(readHashSnapshot(hash));
    }

    function showRestoredNavigationState(
      restored: NavigationSnapshot | null,
      options: { preserveScroll?: boolean; replace?: boolean; skipHistory?: boolean } = {}
    ) {
      if (!restored) {
        showHome();
        return;
      }
      if (restored.viewId === "competitionView" && restored.competitionId) {
        screens.competition.openCompetition(restored.competitionId, true);
        return;
      }
      // Un formulaire lié à une compétition (combat, modification, finalisation) ne peut pas être
      // reconstruit après un rechargement : on rouvre la compétition plutôt qu'un formulaire vide
      // rattaché à aucune compétition.
      if (
        restored.viewId === "combatFormView" ||
        restored.viewId === "competitionFormView" ||
        String(restored.viewId) === "competitionFinalizationView"
      ) {
        if (restored.competitionId) {
          screens.competition.openCompetition(restored.competitionId, true);
        } else {
          showHome();
        }
        return;
      }
      if (restored.viewId === "judokaView" && restored.judokaId) {
        screens.judoka.showJudokaProfile(restored.judokaId, true);
        return;
      }
      if (restored.viewId === "clubCompetitionDetailView" && restored.clubCompetitionId) {
        screens.competition.openClubCompetition(restored.clubCompetitionId);
        return;
      }
      if (restored.viewId === "adminsView" && (state.isAdmin || state.adminClubIds.length > 0)) {
        screens.admins.showAdminsManagement(true);
        return;
      }
      if (restored.viewId === "coachDashboardView" && state.isCoach) {
        screens.coachDashboard.showCoachDashboard();
        return;
      }
      if (restored.viewId === "ffjudoAgendaView") {
        screens.ffjudoAgenda.showFfjudoAgenda();
        return;
      }
      if (restored.viewId === "homeView") {
        if (isHomeMode(restored.homeMode)) {
          screens.home.setHomeMode(restored.homeMode);
        }
        if (restored.homeFilterJudokaId) {
          state.homeFilterJudokaId = restored.homeFilterJudokaId;
        }
        showHome();
        return;
      }
      showView(restored.viewId, options);
    }

    function setupHistoryNavigation() {
      window.addEventListener("popstate", (event) => {
        const navigationState = readHistoryNavigationState(event.state);
        showRestoredNavigationState(navigationState, { preserveScroll: true, skipHistory: true });
      });
    }

    return {
      showHome,
      showView,
      persistNavigationState,
      restoreNavigationState,
      openFromUrl,
      clearNavigationState,
      setupHistoryNavigation
    };
  }

  // Data concern: RPC calls (with session retry), the offline mutation queue, and the
  // initial-data/competition-detail local caches that back them. Kept as one unit because
  // every piece of it ultimately feeds the same request/response loop (an offline RPC call
  // is queued here and later replayed through the same `runServerWithOptions`).
  function createDataController(deps: {
    state: KirokuAppState;
    auth: AuthApi;
    screens: AppScreens;
    ui: KirokuUi;
    headerViewModel: HeaderViewModel;
    showError: NotificationsApi["showError"];
    getLoginScreen: () => AppScreens["login"];
  }) {
    const { state, auth, screens, ui, headerViewModel, showError, getLoginScreen } = deps;
    const { clearVercelSession, getValidVercelSession } = auth;
    const rpcTimeoutMs = 20000;

    async function runServer<M extends RpcClientMethod>(
      method: M,
      args: RpcClientArgs<M>,
      success?: (result: RpcClientResult<M>) => void,
      failure?: (error: unknown) => void
    ) {
      return runServerWithOptions(method, args, success, failure);
    }

    function getResponsePreview(body: unknown) {
      return String(body || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 160);
    }

    async function readJsonResponse<T>(response: Response, invalidMessage: string): Promise<T | null> {
      const body = await response.text();
      if (!body) {
        return null;
      }

      try {
        return JSON.parse(body) as T;
      } catch (_error) {
        const preview = getResponsePreview(body);
        throw new Error(preview ? `${invalidMessage} ${preview}` : invalidMessage);
      }
    }

    async function runServerWithOptions<M extends RpcClientMethod>(
      method: M,
      args: RpcClientArgs<M>,
      success?: (result: RpcClientResult<M>) => void,
      failure?: (error: unknown) => void,
      options: RunServerOptions = {}
    ) {
      const maxAttempts = options.retrySessionOnce ? 2 : 1;
      const pendingKey = getPendingRpcKey(method, args, options);

      if (pendingKey && state.pendingRpcKeys[pendingKey]) {
        showError({ message: "Action déjà en cours. Patientez quelques secondes avant de réessayer." });
        return;
      }

      if (pendingKey) {
        state.pendingRpcKeys[pendingKey] = true;
        state.isSubmitting = true;
      }

      try {
        if (!state.isOnline && !options.bypassOfflineQueue) {
          handleOfflineRequest(method, args, success, failure);
          return;
        }

        for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
          try {
          const session = await getValidVercelSession();
          if (!session) {
            getLoginScreen().showVercelLogin();
            return;
          }

          const response = await fetchRpc(method, args, session.access_token);
          const payload = await readJsonResponse<{
            error?: string;
            result?: RpcClientResult<M>;
          }>(response, "Réponse invalide reçue depuis /api/rpc.");
          if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
            throw new Error("Réponse vide ou invalide reçue depuis /api/rpc.");
          }

          if (!response.ok || payload.error || payload.result === undefined) {
            throw new Error(payload.error || "Erreur serveur.");
          }

          if (String(method) === "getCompetitionDetail") {
            saveCompetitionDetailCache(getCurrentUserEmailKey(), payload.result as unknown as CompetitionDetail);
          } else if (String(method) === "getClubCompetitionDetail") {
            saveClubCompetitionDetailCache(getCurrentUserEmailKey(), String(args[0] || ""), payload.result);
          } else if (String(method) === "getSeasonCompetitions") {
            saveSeasonCache(getCurrentUserEmailKey(), payload.result as unknown as SeasonCompetitions);
          } else if (String(method) === "getCombatSuggestions") {
            saveCombatSuggestionsCache(getCurrentUserEmailKey(), String(args[0] || ""), payload.result);
          } else if (String(method) === "getJudokaProfile") {
            saveJudokaProfileCache(
              getCurrentUserEmailKey(),
              String(args[0] || ""),
              args[1] as number | undefined,
              payload.result
            );
          }

          success?.(payload.result);
          return;
        } catch (error) {
          const errorMessage =
            error && typeof error === "object" && "message" in error
              ? String((error as { message?: unknown }).message || "")
              : String(error || "");
          if (
            options.retrySessionOnce &&
            attempt < maxAttempts &&
            isSessionAuthError(errorMessage)
          ) {
            await wait(600);
            continue;
          }

          if (isSessionAuthError(errorMessage)) {
            clearVercelSession();
            getLoginScreen().showVercelLogin();
          } else if (method === "getInitialData" && errorMessage.includes("Invitation trouvée")) {
            clearVercelSession();
            getLoginScreen().showProfileRegistration();
            return;
          } else if (
            method === "getInitialData" &&
            errorMessage.includes("invitation est requise")
          ) {
            clearVercelSession();
            getLoginScreen().showInvitationRequired();
            return;
          } else if (isNetworkFailure(error) && CACHED_READ_METHODS.has(String(method))) {
            handleOfflineRequest(method, args, success, failure);
            return;
          }
          failure ? failure(error) : showError(error);
          return;
          }
        }
      } finally {
        if (pendingKey) {
          delete state.pendingRpcKeys[pendingKey];
          state.isSubmitting = Object.keys(state.pendingRpcKeys).length > 0;
        }
      }
    }

    function getPendingRpcKey<M extends RpcClientMethod>(
      method: M,
      args: RpcClientArgs<M>,
      options: RunServerOptions
    ) {
      if (!isMutatingRpcMethod(String(method))) {
        return "";
      }

      return options.actionKey || `${String(method)}:${JSON.stringify(args)}`;
    }

    function isMutatingRpcMethod(method: string) {
      return !method.startsWith("get");
    }

    async function fetchRpc<M extends RpcClientMethod>(
      method: M,
      args: RpcClientArgs<M>,
      accessToken: string
    ) {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), rpcTimeoutMs);
      try {
        return await fetch("/api/rpc", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + accessToken,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ method, args }),
          signal: controller.signal
        });
      } catch (error) {
        // OFF-011 : réseau absent ou trop lent alors que le téléphone se croit connecté.
        const networkError =
          error && typeof error === "object" && "name" in error && error.name === "AbortError"
            ? new Error("Réseau trop lent. Vérifiez la connexion et réessayez.")
            : error instanceof Error
              ? error
              : new Error(String(error));
        throw Object.assign(networkError, { isNetworkFailure: true });
      } finally {
        window.clearTimeout(timeout);
      }
    }

    // OFF-011 : lectures servies par le cache local quand le réseau ne répond pas.
    const CACHED_READ_METHODS = new Set([
      "getCompetitionDetail",
      "getClubCompetitionDetail",
      "getSeasonCompetitions",
      "getCombatSuggestions",
      "getJudokaProfile"
    ]);

    function isNetworkFailure(error: unknown): boolean {
      return Boolean(error && typeof error === "object" && (error as { isNetworkFailure?: boolean }).isNetworkFailure);
    }

    function isSessionAuthError(message: string) {
      return (
        message.includes("Session Supabase invalide") ||
        message.includes("Utilisateur non identifié")
      );
    }

    function wait(delayMs: number): Promise<void> {
      return new Promise((resolve) => window.setTimeout(resolve, delayMs));
    }

    function getInitialDataCacheUserKey(data: InitialData) {
      return String(data.user && data.user.accountEmail || "").trim().toLowerCase();
    }

    function getInitialDataCacheStorageKey(userKey: string) {
      return userKey ? `${initialDataCachePrefix}${userKey}` : "";
    }

    function saveInitialDataCache(data: InitialData, cachedAt = new Date().toISOString()) {
      const userKey = getInitialDataCacheUserKey(data);
      const storageKey = getInitialDataCacheStorageKey(userKey);
      if (!storageKey) {
        return;
      }

      try {
        localStorage.setItem(storageKey, JSON.stringify({ cachedAt, data }));
        localStorage.setItem(lastInitialDataCacheKey, storageKey);
      } catch (_error) {
        // Cache storage is opportunistic; connected usage must keep working without it.
      }
    }

    function readInitialDataCache(): { cachedAt: string; data: InitialData } | null {
      if (!auth.hasLocalVercelSession()) {
        return null;
      }
      const expectedUserKey = auth.getLocalSessionEmailKey();
      if (!expectedUserKey) {
        return null;
      }

      const storageKey = localStorage.getItem(lastInitialDataCacheKey) || "";
      if (!storageKey || !storageKey.startsWith(initialDataCachePrefix)) {
        return null;
      }
      if (storageKey !== getInitialDataCacheStorageKey(expectedUserKey)) {
        return null;
      }

      try {
        const cached = JSON.parse(localStorage.getItem(storageKey) || "null") as {
          cachedAt?: string;
          data?: InitialData;
        } | null;
        if (!cached || !cached.data || !cached.data.user) {
          return null;
        }
        if (getInitialDataCacheUserKey(cached.data) !== expectedUserKey) {
          return null;
        }

        return {
          cachedAt: cached.cachedAt || "",
          data: cached.data
        };
      } catch (_error) {
        return null;
      }
    }

    function getCurrentUserEmailKey(): string {
      return String((state.currentUser && state.currentUser.accountEmail) || "")
        .trim()
        .toLowerCase();
    }

    function getCompetitionDetailCacheKey(email: string, competitionId: string) {
      return email && competitionId ? `${competitionDetailCachePrefix}${email}:${competitionId}` : "";
    }

    function saveCompetitionDetailCache(email: string, data: CompetitionDetail) {
      const key = getCompetitionDetailCacheKey(email, (data.competition && data.competition.competitionId) || "");
      if (!key) {
        return;
      }

      try {
        localStorage.setItem(key, JSON.stringify(data));
      } catch (_error) {
        // Cache storage is opportunistic; connected usage must keep working without it.
      }
    }

    function readCompetitionDetailCache(email: string, competitionId: string): CompetitionDetail | null {
      const key = getCompetitionDetailCacheKey(email, competitionId);
      if (!key) {
        return null;
      }

      try {
        return JSON.parse(localStorage.getItem(key) || "null") as CompetitionDetail | null;
      } catch (_error) {
        return null;
      }
    }

    function getClubCompetitionDetailCacheKey(email: string, clubCompetitionId: string) {
      return email && clubCompetitionId ? `${clubCompetitionDetailCachePrefix}${email}:${clubCompetitionId}` : "";
    }

    function saveClubCompetitionDetailCache(email: string, clubCompetitionId: string, data: unknown) {
      const key = getClubCompetitionDetailCacheKey(email, clubCompetitionId);
      if (!key) return;
      try {
        localStorage.setItem(key, JSON.stringify(data));
      } catch (_error) {
        // Cache storage is opportunistic; connected usage must keep working without it.
      }
    }

    function readClubCompetitionDetailCache(email: string, clubCompetitionId: string) {
      const key = getClubCompetitionDetailCacheKey(email, clubCompetitionId);
      if (!key) return null;
      try {
        return JSON.parse(localStorage.getItem(key) || "null");
      } catch (_error) {
        return null;
      }
    }

    // PAGE-2 : une saison passée déjà consultée reste lisible hors connexion.
    function getSeasonCacheKey(email: string, seasonStartYear: number) {
      return email ? `${seasonCachePrefix}${email}:${seasonStartYear}` : "";
    }

    function saveSeasonCache(email: string, season: SeasonCompetitions) {
      const key = getSeasonCacheKey(email, season.seasonStartYear);
      if (!key) return;
      try {
        localStorage.setItem(key, JSON.stringify(season));
      } catch (_error) {
        // Cache storage is opportunistic; connected usage must keep working without it.
      }
    }

    function readSeasonCache(email: string, seasonStartYear: number): SeasonCompetitions | null {
      const key = getSeasonCacheKey(email, seasonStartYear);
      if (!key) return null;
      try {
        return JSON.parse(localStorage.getItem(key) || "null") as SeasonCompetitions | null;
      } catch (_error) {
        return null;
      }
    }

    function getJudokaProfileCacheKey(email: string, judokaId: string, seasonStartYear?: number) {
      const season = seasonStartYear === undefined ? "current" : String(seasonStartYear);
      return email && judokaId ? `${judokaProfileCachePrefix}${email}:${judokaId}:${season}` : "";
    }

    function saveJudokaProfileCache(
      email: string,
      judokaId: string,
      seasonStartYear: number | undefined,
      data: unknown
    ) {
      const key = getJudokaProfileCacheKey(email, judokaId, seasonStartYear);
      if (!key) return;
      try {
        localStorage.setItem(key, JSON.stringify(data));
      } catch (_error) {
        // Cache storage is opportunistic; connected usage must keep working without it.
      }
    }

    function readJudokaProfileCache(email: string, judokaId: string, seasonStartYear?: number) {
      const key = getJudokaProfileCacheKey(email, judokaId, seasonStartYear);
      if (!key) return null;
      try {
        return JSON.parse(localStorage.getItem(key) || "null");
      } catch (_error) {
        return null;
      }
    }

    // DETAIL-2 : les suggestions de saisie déjà chargées restent disponibles hors connexion.
    function getCombatSuggestionsCacheKey(email: string, judokaId: string) {
      return email && judokaId ? `${combatSuggestionsCachePrefix}${email}:${judokaId}` : "";
    }

    function saveCombatSuggestionsCache(email: string, judokaId: string, data: unknown) {
      const key = getCombatSuggestionsCacheKey(email, judokaId);
      if (!key) return;
      try {
        localStorage.setItem(key, JSON.stringify(data));
      } catch (_error) {
        // Cache storage is opportunistic; connected usage must keep working without it.
      }
    }

    function readCombatSuggestionsCache(email: string, judokaId: string) {
      const key = getCombatSuggestionsCacheKey(email, judokaId);
      if (!key) return null;
      try {
        return JSON.parse(localStorage.getItem(key) || "null");
      } catch (_error) {
        return null;
      }
    }

    function getPendingOperationsStorageKey(email: string) {
      return email ? `${pendingOperationsStoragePrefix}${email}` : "";
    }

    function persistPendingOperations() {
      const key = getPendingOperationsStorageKey(getCurrentUserEmailKey());
      if (!key) {
        return;
      }

      try {
        localStorage.setItem(key, JSON.stringify(state.pendingOperations));
      } catch (_error) {
        // Cache storage is opportunistic; connected usage must keep working without it.
      }
    }

    function loadPendingOperationsForUser(email: string) {
      const key = getPendingOperationsStorageKey(email);
      if (!key) {
        state.pendingOperations = [];
        return;
      }

      try {
        const stored = JSON.parse(localStorage.getItem(key) || "null") as PendingOfflineOperation[] | null;
        state.pendingOperations = Array.isArray(stored) ? stored : [];
      } catch (_error) {
        state.pendingOperations = [];
      }
    }

    function getOfflineMutationDedupKey(type: PendingOfflineOperationType, args: unknown[]): string {
      if (type === "finalizeCompetition") {
        return `finalizeCompetition:${String(args[0] || "")}`;
      }
      if (type === "updateCombat") {
        const combat = args[0] as { combatId?: string } | undefined;
        return combat && combat.combatId ? `updateCombat:${combat.combatId}` : "";
      }
      return "";
    }

    function buildPendingOperationSummary(type: PendingOfflineOperationType, args: unknown[]): string {
      if (type === "finalizeCompetition") {
        return `Classement : ${String(args[1] || "")}`;
      }
      const combat = args[0] as { opponent?: string; result?: string } | undefined;
      return `Combat vs ${(combat && combat.opponent) || "adversaire"} — ${(combat && combat.result) || ""}`;
    }

    function upsertPendingOperation(type: PendingOfflineOperationType, args: unknown[]): PendingOfflineOperation {
      const dedupKey = getOfflineMutationDedupKey(type, args);
      if (dedupKey) {
        state.pendingOperations = state.pendingOperations.filter(
          (op) => getOfflineMutationDedupKey(op.type, op.payload) !== dedupKey
        );
      }

      const competitionId =
        type === "finalizeCompetition"
          ? String(args[0] || "")
          : String((args[0] as { competitionId?: string } | undefined)?.competitionId || "");

      const op: PendingOfflineOperation = {
        id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        type,
        competitionId,
        payload: args,
        userEmail: getCurrentUserEmailKey(),
        createdAt: new Date().toISOString(),
        status: "pending",
        summary: buildPendingOperationSummary(type, args)
      };
      state.pendingOperations.push(op);
      persistPendingOperations();
      return op;
    }

    function cancelPendingOperation(operationId: string) {
      state.pendingOperations = state.pendingOperations.filter((op) => op.id !== operationId);
      persistPendingOperations();
      syncOfflineStatusHeader();
    }

    function canManageJudokaLocally(judokaId: unknown): boolean {
      if (!judokaId) {
        return false;
      }
      if (state.isCoach) {
        return true;
      }
      if (state.isParent) {
        return state.judokas.some((j) => String(j.judokaId) === String(judokaId));
      }
      return Boolean(state.currentUser) && String(state.currentUser?.judokaId) === String(judokaId);
    }

    function findCompetitionLocally(competitionId: string): Competition | null {
      if (state.currentCompetition && String(state.currentCompetition.competitionId) === competitionId) {
        return state.currentCompetition;
      }
      return state.competitions.find((c) => String(c.competitionId) === competitionId) || null;
    }

    function getLocalOfflineMutationError(method: string, args: unknown[]): string {
      if (method === "ajouterCombat" || method === "updateCombat") {
        const combat = args[0] as { judokaId?: string } | undefined;
        if (!canManageJudokaLocally(combat && combat.judokaId)) {
          return "Ajout ou modification de ce combat non autorisé hors connexion.";
        }
        return "";
      }
      if (method === "finalizeCompetition") {
        const competitionId = String(args[0] || "");
        const competition = findCompetitionLocally(competitionId);
        if (!competition || !canManageJudokaLocally(competition.ownerJudokaId)) {
          return "Finalisation de cette compétition non autorisée hors connexion.";
        }
        return "";
      }
      return "";
    }

    function isOfflineQueueableMethod(method: string): method is PendingOfflineOperationType {
      return method === "ajouterCombat" || method === "updateCombat" || method === "finalizeCompetition";
    }

    function handleOfflineRequest<M extends RpcClientMethod>(
      method: M,
      args: RpcClientArgs<M>,
      success?: (result: RpcClientResult<M>) => void,
      failure?: (error: unknown) => void
    ) {
      const methodName = String(method);
      const methodArgs = args as unknown[];

      if (methodName === "getCompetitionDetail") {
        const competitionId = String(methodArgs[0] || "");
        const cached = readCompetitionDetailCache(getCurrentUserEmailKey(), competitionId);
        if (cached) {
          success?.(cached as unknown as RpcClientResult<M>);
          return;
        }
      } else if (methodName === "getClubCompetitionDetail") {
        const cached = readClubCompetitionDetailCache(getCurrentUserEmailKey(), String(methodArgs[0] || ""));
        if (cached) {
          success?.(cached as RpcClientResult<M>);
          return;
        }
      } else if (methodName === "getSeasonCompetitions") {
        const cached = readSeasonCache(getCurrentUserEmailKey(), Number(methodArgs[0]));
        if (cached) {
          success?.(cached as unknown as RpcClientResult<M>);
          return;
        }
      } else if (methodName === "getCombatSuggestions") {
        const cached = readCombatSuggestionsCache(getCurrentUserEmailKey(), String(methodArgs[0] || ""));
        if (cached) {
          success?.(cached as RpcClientResult<M>);
          return;
        }
      } else if (methodName === "getJudokaProfile") {
        const cached = readJudokaProfileCache(
          getCurrentUserEmailKey(),
          String(methodArgs[0] || ""),
          methodArgs[1] as number | undefined
        );
        if (cached) {
          success?.(cached as RpcClientResult<M>);
          return;
        }
      } else if (isOfflineQueueableMethod(methodName)) {
        const scopeError = getLocalOfflineMutationError(methodName, methodArgs);
        if (scopeError) {
          const error = new Error(scopeError);
          failure ? failure(error) : showError(error);
          return;
        }

        const op = upsertPendingOperation(methodName, methodArgs);
        if (methodName === "finalizeCompetition") {
          const competitionId = String(methodArgs[0] || "");
          const result = String(methodArgs[1] || "");
          state.competitions = state.competitions.map((competition) =>
            String(competition.competitionId) === competitionId
              ? { ...competition, result }
              : competition
          );
          if (state.currentCompetition && String(state.currentCompetition.competitionId) === competitionId) {
            state.currentCompetition = { ...state.currentCompetition, result };
          }
        }
        syncOfflineStatusHeader();
        const queuedResult = {
          success: true,
          message: "Enregistré localement. En attente de synchronisation.",
          competitionId: op.competitionId
        };
        success?.(queuedResult as unknown as RpcClientResult<M>);
        return;
      }

      const offlineError = new Error(
        "Cette action nécessite une connexion. Les données déjà chargées restent disponibles hors connexion."
      );
      failure ? failure(offlineError) : showError(offlineError);
    }

    async function syncPendingOperations() {
      const pending = state.pendingOperations
        .filter((op) => op.status === "pending")
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

      for (const op of pending) {
        op.status = "syncing";
        persistPendingOperations();
        syncOfflineStatusHeader();

        await runServerWithOptions(
          op.type,
          op.payload as RpcClientArgs<typeof op.type>,
          () => cancelPendingOperation(op.id),
          (error) => {
            op.status = "failed";
            op.errorMessage =
              error && typeof error === "object" && "message" in error
                ? String((error as { message?: unknown }).message || "")
                : String(error || "");
            persistPendingOperations();
            syncOfflineStatusHeader();
            showError(op.errorMessage);
          },
          { bypassOfflineQueue: true }
        );
      }

      syncOfflineStatusHeader();
      if (state.currentCompetition) {
        screens.competition.openCompetition(state.currentCompetition.competitionId, true);
      }
    }

    function applyInitialData(data: InitialData) {
      applyInitialDataSnapshot(data, { cachedAt: "", isCached: false });
      saveInitialDataCache(data);
    }

    function loadCachedInitialData() {
      const cached = readInitialDataCache();
      if (!cached) {
        return false;
      }

      applyInitialDataSnapshot(cached.data, { cachedAt: cached.cachedAt, isCached: true });
      return true;
    }

    function selectedClubStorageKey() {
      return `${selectedClubStoragePrefix}${String(state.currentUser?.judokaId || "")}`;
    }

    function readRememberedClubId(): string {
      try {
        return localStorage.getItem(selectedClubStorageKey()) || "";
      } catch {
        return "";
      }
    }

    // MULTI-2 et MULTI-3 : un seul club choisi, pour l'accueil et les statistiques, retenu sur l'appareil.
    function setSelectedClubId(clubId: string) {
      state.selectedClubId = String(clubId || "");
      try {
        if (state.selectedClubId) {
          localStorage.setItem(selectedClubStorageKey(), state.selectedClubId);
        } else {
          localStorage.removeItem(selectedClubStorageKey());
        }
      } catch {
        // Stockage indisponible (navigation privée) : le choix vaut pour la session.
      }
    }

    function applyInitialDataSnapshot(
      data: InitialData,
      cacheInfo: { cachedAt: string; isCached: boolean }
    ) {
      state.currentUser = data.user;
      state.isAdmin = Boolean(data.isAdmin);
      state.adminClubIds = Array.isArray(data.adminClubIds) ? data.adminClubIds.map(String) : [];
      state.childJudokaIds = Array.isArray(data.childJudokaIds) ? data.childJudokaIds.map(String) : [];
      state.isCoach = Boolean(data.isCoach);
      state.isParent = Boolean(data.isParent);
      state.isUsingCachedData = Boolean(cacheInfo.isCached);
      state.cachedDataLoadedAt = cacheInfo.cachedAt || "";
      state.competitions = Array.isArray(data.competitions) ? data.competitions : [];
      state.combatRecords = data.combatRecords && typeof data.combatRecords === "object" ? data.combatRecords : {};
      state.loadedFrom = String(data.loadedFrom || "");
      state.oldestCompetitionDate = String(data.oldestCompetitionDate || "");
      state.loadedSeasonStartYears = [];
      state.clubCompetitions = Array.isArray(data.clubCompetitions) ? data.clubCompetitions : [];
      state.clubs = Array.isArray(data.clubs) ? data.clubs : [];
      state.clubNames = Array.isArray(data.clubNames) ? data.clubNames : [];
      if (!state.selectedClubId) {
        state.selectedClubId = readRememberedClubId();
      }
      if (state.selectedClubId && !state.clubs.some((club) => club.clubId === state.selectedClubId)) {
        setSelectedClubId("");
      }
      state.judokas = Array.isArray(data.judokas) ? data.judokas : [];
      loadPendingOperationsForUser(getInitialDataCacheUserKey(data));
      // NAV-4 : un seul rôle affiché ; l'accès admin se voit dans le menu du compte.
      const roleLabel = state.isCoach
        ? "Coach"
        : state.currentUser?.profileType === "PARENT"
          ? "Parent"
          : state.isAdmin
            ? "Admin"
            : "Judoka";
      Object.assign(headerViewModel, {
        showHeader: true,
        // NAV-5 : le prénom seul tient sur la ligne de l'en-tête à 375 px.
        userName:
          ui.normalizeDisplayName(String(state.currentUser?.firstName || "").trim()) ||
          ui.getJudokaDisplayName(state.currentUser) ||
          "",
        userFullName: ui.getJudokaDisplayName(state.currentUser) || "",
        userInitials: ui.getJudokaInitials(state.currentUser),
        roleLabel,
        showOfflineStatus: state.isUsingCachedData || !state.isOnline || state.pendingOperations.length > 0,
        offlineStatusText: getOfflineStatusText()
      });
      screens.home.applyInitialData();
      if (state.isOnline && state.pendingOperations.some((op) => op.status === "pending")) {
        syncPendingOperations();
      }
    }

    function getOfflineStatusText() {
      const pendingCount = state.pendingOperations.filter(
        (op) => op.status === "pending" || op.status === "syncing"
      ).length;
      const failedCount = state.pendingOperations.filter((op) => op.status === "failed").length;

      if (failedCount) {
        return `${failedCount} modification${failedCount > 1 ? "s" : ""} à vérifier`;
      }

      if (pendingCount && state.isOnline) {
        return `Synchronisation de ${pendingCount} modification${pendingCount > 1 ? "s" : ""}…`;
      }

      if (pendingCount && !state.isOnline) {
        return `Hors connexion - ${pendingCount} modification${pendingCount > 1 ? "s" : ""} enregistrée${pendingCount > 1 ? "s" : ""} localement`;
      }

      if (state.isUsingCachedData) {
        const cachedDate = ui.formatDateTime(state.cachedDataLoadedAt);
        const cachedText = cachedDate
          ? `Hors connexion - données du ${cachedDate}`
          : "Hors connexion - données du dernier chargement";
        return cachedText;
      }

      if (!state.isOnline) {
        return "Hors connexion - mode local activé";
      }

      return "";
    }

    function syncOfflineStatusHeader() {
      const hasPendingOperations = state.pendingOperations.some(
        (op) => op.status === "pending" || op.status === "syncing" || op.status === "failed"
      );
      headerViewModel.showOfflineStatus = Boolean(headerViewModel.showHeader) &&
        (state.isUsingCachedData || !state.isOnline || hasPendingOperations);
      headerViewModel.offlineStatusText = getOfflineStatusText();
    }

    function setHeaderVisible(visible: boolean) {
      headerViewModel.showHeader = Boolean(visible);
      syncOfflineStatusHeader();
    }

    // Appelé à l'ouverture, au retour en ligne et après un import : jamais après une écriture.
    function reloadInitialDataThen(afterReload: () => void) {
      runServer(
        "getInitialData",
        [],
        (data) => {
          applyInitialData(data);
          afterReload();
        },
        showError
      );
    }

    function reloadInitialData() {
      reloadInitialDataThen(() => screens.home.showHome());
    }

    function getSeasonStartYear(dateValue: unknown): number {
      const [year, month] = String(dateValue || "").split("-").map(Number);
      return (month || 0) >= 9 ? year || 0 : (year || 0) - 1;
    }

    function pickCombatRecords(competitions: Competition[]) {
      const records: KirokuAppState["combatRecords"] = {};
      competitions.forEach((competition) => {
        const record = state.combatRecords[String(competition.competitionId)];
        if (record) {
          records[String(competition.competitionId)] = record;
        }
      });
      return records;
    }

    // ECRIT-2 : le cache local suit l'état après chaque écriture confirmée par le serveur.
    function persistLocalData() {
      if (!state.currentUser) {
        return;
      }
      const isLoadedAtOpening = (dateValue: unknown) => !state.loadedFrom || String(dateValue || "") >= state.loadedFrom;
      const competitions = state.competitions.filter((c) => isLoadedAtOpening(c.competitionDate));
      saveInitialDataCache(
        {
          user: state.currentUser,
          isAdmin: state.isAdmin,
          adminClubIds: state.adminClubIds,
          childJudokaIds: state.childJudokaIds,
          isCoach: state.isCoach,
          isParent: state.isParent,
          competitions,
          combatRecords: pickCombatRecords(competitions),
          clubCompetitions: state.clubCompetitions.filter((cc) => isLoadedAtOpening(cc.competitionDate)),
          clubs: state.clubs,
          clubNames: state.clubNames,
          judokas: state.judokas,
          loadedFrom: state.loadedFrom,
          oldestCompetitionDate: state.oldestCompetitionDate
        },
        state.isUsingCachedData && state.cachedDataLoadedAt ? state.cachedDataLoadedAt : undefined
      );
      state.loadedSeasonStartYears.forEach((seasonStartYear) => {
        const inSeason = (dateValue: unknown) =>
          !isLoadedAtOpening(dateValue) && getSeasonStartYear(dateValue) === seasonStartYear;
        const seasonCompetitions = state.competitions.filter((c) => inSeason(c.competitionDate));
        saveSeasonCache(getCurrentUserEmailKey(), {
          seasonStartYear,
          competitions: seasonCompetitions,
          combatRecords: pickCombatRecords(seasonCompetitions),
          clubCompetitions: state.clubCompetitions.filter((cc) => inSeason(cc.competitionDate))
        });
      });
    }

    function upsertBy<T>(list: T[], item: T, getId: (value: T) => string): T[] {
      const id = getId(item);
      return list.some((value) => getId(value) === id)
        ? list.map((value) => (getId(value) === id ? item : value))
        : [...list, item];
    }

    const getCompetitionId = (competition: Competition) => String(competition.competitionId);

    function rememberOldestCompetitionDate(competitions: Competition[]) {
      competitions.forEach((competition) => {
        const date = String(competition.competitionDate || "");
        if (date && (!state.oldestCompetitionDate || date < state.oldestCompetitionDate)) {
          state.oldestCompetitionDate = date;
        }
      });
    }

    function saveCompetitionLocally(competition: Competition) {
      state.competitions = upsertBy(state.competitions, competition, getCompetitionId);
      if (state.currentCompetition && getCompetitionId(state.currentCompetition) === getCompetitionId(competition)) {
        state.currentCompetition = competition;
      }
      rememberOldestCompetitionDate([competition]);
      persistLocalData();
    }

    function removeCompetitionLocally(competitionId: string) {
      state.competitions = state.competitions.filter((c) => getCompetitionId(c) !== String(competitionId));
      const records = { ...state.combatRecords };
      delete records[String(competitionId)];
      state.combatRecords = records;
      try {
        localStorage.removeItem(getCompetitionDetailCacheKey(getCurrentUserEmailKey(), String(competitionId)));
      } catch (_error) {
        // Cache storage is opportunistic; connected usage must keep working without it.
      }
      persistLocalData();
    }

    // Le bilan V/D de la carte d'accueil et le cache de la fiche suivent les combats affichés.
    function syncCurrentCombats(combats: KirokuAppState["currentCombats"]) {
      state.currentCombats = combats;
      const competitionId = state.currentCompetition ? getCompetitionId(state.currentCompetition) : "";
      if (!competitionId) {
        return;
      }
      const record = { total: 0, wins: 0, losses: 0, draws: 0 };
      combats.forEach((combat) => {
        record.total += 1;
        if (combat.result === "Victoire") record.wins += 1;
        else if (combat.result === "Défaite") record.losses += 1;
        else if (combat.result) record.draws += 1;
      });
      state.combatRecords = { ...state.combatRecords, [competitionId]: record };
      const cachedDetail = readCompetitionDetailCache(getCurrentUserEmailKey(), competitionId);
      if (cachedDetail) {
        saveCompetitionDetailCache(getCurrentUserEmailKey(), { ...cachedDetail, combats });
      }
      persistLocalData();
    }

    function saveCombatLocally(combat: CombatReadModel) {
      if (!state.currentCompetition || getCompetitionId(state.currentCompetition) !== String(combat.competitionId)) {
        return;
      }
      syncCurrentCombats(upsertBy(state.currentCombats, combat, (value) => String(value.combatId)));
    }

    function removeCombatLocally(combatId: string) {
      syncCurrentCombats(state.currentCombats.filter((combat) => String(combat.combatId) !== String(combatId)));
    }

    function saveClubCompetitionLocally(
      clubCompetition: InitialData["clubCompetitions"][number],
      competitions: Competition[]
    ) {
      const clubCompetitionId = String(clubCompetition.clubCompetitionId);
      state.clubCompetitions = upsertBy(state.clubCompetitions, clubCompetition, (value) =>
        String(value.clubCompetitionId)
      );
      const savedIds = new Set(competitions.map(getCompetitionId));
      state.competitions = [
        ...state.competitions.filter(
          (c) => String(c.clubCompetitionId || "") !== clubCompetitionId && !savedIds.has(getCompetitionId(c))
        ),
        ...competitions
      ];
      rememberOldestCompetitionDate(competitions);
      persistLocalData();
    }

    // COMP-018 : à venir, toutes les participations partent ; dès le jour J, celles sans saisie
    // partent et les autres restent, détachées.
    function removeClubCompetitionLocally(clubCompetitionId: string, participationsDeleted = false, deletedCompetitionIds: string[] = []) {
      const id = String(clubCompetitionId);
      const deletedIds = new Set(deletedCompetitionIds.map(String));
      const isLinked = (c: Competition) => String(c.clubCompetitionId || "") === id;
      state.clubCompetitions = state.clubCompetitions.filter((cc) => String(cc.clubCompetitionId) !== id);
      state.competitions = state.competitions
        .filter((c) => !(isLinked(c) && (participationsDeleted || deletedIds.has(getCompetitionId(c)))))
        .map((c) => (isLinked(c) ? { ...c, clubCompetitionId: null } : c));
      persistLocalData();
    }

    function addSeasonLocally(season: SeasonCompetitions) {
      const competitions = Array.isArray(season.competitions) ? season.competitions : [];
      const clubCompetitions = Array.isArray(season.clubCompetitions) ? season.clubCompetitions : [];
      const seasonCompetitionIds = new Set(competitions.map(getCompetitionId));
      const seasonClubCompetitionIds = new Set(clubCompetitions.map((cc) => String(cc.clubCompetitionId)));
      state.competitions = [
        ...state.competitions.filter((c) => !seasonCompetitionIds.has(getCompetitionId(c))),
        ...competitions
      ];
      state.clubCompetitions = [
        ...state.clubCompetitions.filter((cc) => !seasonClubCompetitionIds.has(String(cc.clubCompetitionId))),
        ...clubCompetitions
      ];
      state.combatRecords = { ...state.combatRecords, ...(season.combatRecords || {}) };
      if (!state.loadedSeasonStartYears.includes(season.seasonStartYear)) {
        state.loadedSeasonStartYears = [...state.loadedSeasonStartYears, season.seasonStartYear];
      }
    }

    const local: LocalDataApi = {
      saveCompetition: saveCompetitionLocally,
      removeCompetition: removeCompetitionLocally,
      saveCombat: saveCombatLocally,
      removeCombat: removeCombatLocally,
      saveClubCompetition: saveClubCompetitionLocally,
      removeClubCompetition: removeClubCompetitionLocally,
      addSeason: addSeasonLocally
    };

    return {
      runServer,
      runServerWithOptions,
      applyInitialData,
      loadCachedInitialData,
      local,
      reloadInitialData,
      reloadInitialDataThen,
      cancelPendingOperation,
      syncPendingOperations,
      setHeaderVisible,
      setSelectedClubId,
      syncOfflineStatusHeader
    };
  }

  window.createKirokuApp = function createKirokuApp() {
    const runtimeConfig: RuntimeConfig = window.KIROKU_RUNTIME_CONFIG || {};
    const defaultListPageSize = 10;
    const state = window.Vue.reactive(createInitialState());

    const ui = window.KirokuUI;
    const notifications: NotificationsApi = window.createKirokuNotifications();
    const { clearMessage, showError, showSuccess } = notifications;

    // Assigned once below, but must stay `let`: closures defined here (getLoginScreen,
    // onInvitationRequired) capture it by reference before that assignment runs.
    // eslint-disable-next-line prefer-const
    let loginScreen: AppScreens["login"] | undefined;

    function getLoginScreen(): AppScreens["login"] {
      if (!loginScreen) {
        throw new Error("Écran de connexion non initialisé.");
      }
      return loginScreen;
    }

    // NOTIF : état des notifications de l'appareil, lu par l'en-tête et le bloc « Convocation ».
    const pushStatus = window.Vue.reactive({ state: "unavailable" as PushState });
    const PUSH_MENU_LABELS: Record<PushState, string> = {
      unavailable: "",
      "needs-install": "Activer les notifications",
      off: "Activer les notifications",
      on: "Désactiver les notifications",
      denied: "Notifications bloquées dans les réglages"
    };

    const headerViewModel: HeaderViewModel = window.Vue.reactive({
      showHeader: false,
      userName: "",
      userFullName: "",
      userInitials: "",
      roleLabel: "",
      showOfflineStatus: false,
      offlineStatusText: ""
    });

    ui.mountViewModel(
      "appHeader",
      headerViewModel,
      {
        logoutUser,
        openPersonalSpace: () => screens.home.setHomeMode("judoka"),
        openFamilySpace: () => screens.home.setHomeMode("family"),
        openAccessManagement: () => screens.admins.showAdminsManagement(),
        openFamilyAgenda: () => screens.ffjudoAgenda.showFfjudoAgenda(),
        togglePush: () => (pushStatus.state === "on" ? push.disable() : push.enable())
      },
      {
        // Le coach retrouve « Mon espace » ici ; un compte uniquement parent n'en a pas.
        showPersonalSpaceLink: window.Vue.computed(
          () => state.isCoach && state.currentUser?.profileType !== "PARENT"
        ),
        showFamilyLink: window.Vue.computed(() => state.isCoach && state.isParent),
        // CLUBADM-001 : l'admin global ou l'admin d'au moins un club gère les accès.
        showAdminLink: window.Vue.computed(() => state.isAdmin || state.adminClubIds.length > 0),
        // AGD-001 : le coach a l'onglet « Agenda » ; parents et judokas passent par le menu.
        showAgendaLink: window.Vue.computed(() => !state.isCoach),
        // NAV-8 : sans adresse configurée, pas de lien « Contact ».
        contactHref: window.Vue.computed(() => {
          const email = String(runtimeConfig.contactEmail || "").trim();
          return email ? `mailto:${email}` : "";
        }),
        pushMenuLabel: window.Vue.computed(() => PUSH_MENU_LABELS[pushStatus.state]),
        pushMenuDisabled: window.Vue.computed(() => pushStatus.state === "denied")
      }
    );

    const screens = {} as AppScreens;
    const navigation = createNavigationController(ui, state, screens);
    const { showHome, persistNavigationState, restoreNavigationState, clearNavigationState, setupHistoryNavigation } =
      navigation;
    ui.showView = navigation.showView;

    const auth: AuthApi = window.createKirokuAuth({
      runtimeConfig,
      onInvitationRequired: () => loginScreen && loginScreen.showInvitationRequired(),
      onError: showError
    });

    const data = createDataController({ state, auth, screens, ui, headerViewModel, showError, getLoginScreen });
    const {
      runServer,
      runServerWithOptions,
      applyInitialData,
      loadCachedInitialData,
      local,
      reloadInitialData,
      reloadInitialDataThen,
      cancelPendingOperation,
      syncPendingOperations,
      setHeaderVisible,
      setSelectedClubId,
      syncOfflineStatusHeader
    } = data;

    const vapidPublicKey = String(runtimeConfig.vapidPublicKey || "");
    // NOTIF-001 : « Désactiver » (ou la déconnexion) est retenu sur l'appareil ; seul « Activer »
    // le lève. Sans lui, une autorisation encore accordée réabonnerait l'appareil au retour.
    const pushOptOutStorageKey = "kiroku_push_opt_out";
    function isPushOptedOut() {
      try {
        return localStorage.getItem(pushOptOutStorageKey) === "1";
      } catch (_error) {
        return false;
      }
    }
    function setPushOptedOut(optedOut: boolean) {
      try {
        if (optedOut) localStorage.setItem(pushOptOutStorageKey, "1");
        else localStorage.removeItem(pushOptOutStorageKey);
      } catch (_error) {
        // Sans stockage, le choix ne survit pas au lancement : rien de bloquant.
      }
    }
    const pushRpc: PushRpc = (method, args) =>
      new Promise((resolve, reject) => {
        runServer(method, args, resolve, reject);
      });
    const push: PushController = {
      status: pushStatus,
      async refresh() {
        try {
          pushStatus.state = await window.KirokuPush.getPushState(vapidPublicKey);
        } catch (_error) {
          pushStatus.state = "unavailable";
        }
      },
      async enable() {
        if (pushStatus.state === "needs-install") {
          // NOTIF-006 : sur iPhone, le push n'existe qu'une fois Ayumi sur l'écran d'accueil.
          await notifications.confirmAction({
            message:
              "Sur iPhone, ajoutez d'abord Ayumi à l'écran d'accueil : bouton Partager, puis « Sur l'écran d'accueil ». Ouvrez ensuite Ayumi depuis son icône pour activer les notifications.",
            confirmLabel: "Compris",
            cancelLabel: "Fermer"
          });
          return;
        }
        setPushOptedOut(false);
        try {
          pushStatus.state = await window.KirokuPush.enablePush(vapidPublicKey, pushRpc);
          if (pushStatus.state === "on") showSuccess("Notifications activées sur cet appareil.");
        } catch (error) {
          showError(error);
          await push.refresh();
        }
      },
      async disable() {
        setPushOptedOut(true);
        try {
          await window.KirokuPush.disablePush(pushRpc);
        } catch (_error) {
          // Le désabonnement ne bloque jamais la déconnexion.
        }
        await push.refresh();
      }
    };

    // NOTIF-007 : une fois le compte connu, l'appareil abonné lui est rattaché (une fois par lancement).
    let pushAttached = false;
    function applyInitialDataAndAttachPush(initialData: InitialData) {
      applyInitialData(initialData);
      if (!pushAttached && vapidPublicKey) {
        pushAttached = true;
        void window.KirokuPush.attachPush(pushRpc).catch(() => undefined);
      }
      prefetchMatchDay();
    }

    // OFF-011 : le jour J se passe souvent sans réseau. Avec des données fraîches, les
    // compétitions du jour et du lendemain sont mises en cache, une fois par lancement.
    let matchDayPrefetched = false;
    function prefetchMatchDay() {
      if (matchDayPrefetched || !state.isOnline) return;
      matchDayPrefetched = true;
      void navigator.storage?.persist?.().catch(() => false);
      const today = ui.getCurrentLocalDate();
      const next = new Date(`${today}T12:00:00`);
      next.setDate(next.getDate() + 1);
      const pad = (value: number) => String(value).padStart(2, "0");
      const tomorrow = `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`;
      const isMatchDay = (date: unknown) => String(date || "") === today || String(date || "") === tomorrow;
      const ignore = () => undefined;
      const competitions = state.competitions.filter((competition) => isMatchDay(competition.competitionDate));
      competitions.forEach((competition) =>
        runServer("getCompetitionDetail", [String(competition.competitionId)], ignore, ignore)
      );
      [...new Set(competitions.map((competition) => String(competition.ownerJudokaId || "")).filter(Boolean))].forEach(
        (judokaId) => runServer("getCombatSuggestions", [judokaId], ignore, ignore)
      );
      if (state.isCoach) {
        state.clubCompetitions
          .filter((clubCompetition) => isMatchDay(clubCompetition.competitionDate))
          .forEach((clubCompetition) =>
            runServer("getClubCompetitionDetail", [String(clubCompetition.clubCompetitionId)], ignore, ignore)
          );
      }
    }

    const app: KirokuApp = {
      applyInitialData: applyInitialDataAndAttachPush,
      push,
      auth,
      cancelPendingOperation,
      confirmAndRun,
      defaultListPageSize,
      loadCachedInitialData,
      local,
      notifications,
      persistNavigationState,
      reloadInitialData,
      reloadInitialDataThen,
      resetApplicationState,
      runtimeConfig,
      setSelectedClubId,
      runServer,
      runServerWithOptions,
      setHeaderVisible,
      restoreNavigationState,
      screens,
      state,
      ui
    };

    screens.home = window.createKirokuHomeScreen(app);
    screens.judoka = window.createKirokuJudokaScreen(app);
    screens.competition = window.createKirokuCompetitionScreen(app);
    screens.admins = window.createKirokuAdminsScreen(app);
    screens.coachDashboard = window.createKirokuCoachDashboardScreen(app);
    screens.ffjudoAgenda = window.createKirokuFfjudoAgendaScreen(app);
    loginScreen = window.createKirokuLoginScreen(app);
    screens.login = loginScreen;
    app.loginScreen = loginScreen;
    setupNetworkStatus();
    setupHistoryNavigation();
    void push.refresh();
    // NOTIF-001 : au retour au premier plan (réglages du téléphone), l'état est relu ; une
    // autorisation accordée entre-temps abonne l'appareil sans redemander.
    async function syncPushOnReturn() {
      if (document.visibilityState !== "visible" || !vapidPublicKey) return;
      await push.refresh();
      if (
        pushStatus.state === "off" &&
        !isPushOptedOut() &&
        state.currentUser &&
        "Notification" in window &&
        Notification.permission === "granted"
      ) {
        try {
          pushStatus.state = await window.KirokuPush.resumePush(vapidPublicKey, pushRpc);
        } catch (_error) {
          await push.refresh();
        }
      }
    }
    document.addEventListener("visibilitychange", () => void syncPushOnReturn());
    void navigator.permissions
      ?.query({ name: "notifications" as PermissionName })
      .then((status) => status.addEventListener("change", () => void syncPushOnReturn()))
      .catch(() => undefined);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", (event: MessageEvent) => {
        const data = event.data as { type?: string; url?: string } | null;
        if (data && data.type === "ayumi-open-url" && typeof data.url === "string") {
          navigation.openFromUrl(data.url);
        }
      });
    }
    setupTooltipPositioning();
    setupSwipeBack();

    function resetApplicationState() {
      Object.assign(state, createInitialState());
      clearNavigationState();
    }

    async function logoutUser() {
      clearMessage();
      // NOTIF-007 : un téléphone partagé ne reçoit plus les convocations du compte quitté.
      if (pushStatus.state === "on") await push.disable();
      await auth.logoutSupabaseSession();
      purgeLocalUserData();
      resetApplicationState();
      getLoginScreen().showVercelLogin();
      showSuccess("Vous êtes déconnecté.");
    }

    function purgeLocalUserData() {
      const prefixes = [
        initialDataCachePrefix,
        competitionDetailCachePrefix,
        clubCompetitionDetailCachePrefix,
        judokaProfileCachePrefix,
        seasonCachePrefix,
        combatSuggestionsCachePrefix,
        pendingOperationsStoragePrefix,
        selectedClubStoragePrefix,
        "kiroku_supabase_session"
      ];
      for (let index = localStorage.length - 1; index >= 0; index -= 1) {
        const key = localStorage.key(index) || "";
        if (prefixes.some((prefix) => key === prefix || key.startsWith(prefix))) {
          localStorage.removeItem(key);
        }
      }
    }

    // CONFIRM-1 : toutes ces actions sont destructives ; la confirmation est dessinée par l'appli.
    async function confirmAndRun<M extends RpcClientMethod>({
      message,
      confirmLabel = "Supprimer",
      cancelLabel,
      method,
      args,
      onSuccess
    }: {
      message: string;
      confirmLabel?: string;
      cancelLabel?: string;
      method: M;
      args: RpcClientArgs<M>;
      onSuccess?: (response: RpcClientResult<M>) => void;
    }) {
      const options = cancelLabel ? { message, confirmLabel, cancelLabel, danger: true } : { message, confirmLabel, danger: true };
      if (!(await notifications.confirmAction(options))) {
        return;
      }

      runServer(method, args, onSuccess, showError);
    }

    function setupNetworkStatus() {
      window.addEventListener("online", async () => {
        state.isOnline = true;
        syncOfflineStatusHeader();
        showSuccess("Connexion rétablie.");
        await syncPendingOperations();
        if (state.currentUser && state.isUsingCachedData) {
          reloadInitialData();
        }
      });
      window.addEventListener("offline", () => {
        state.isOnline = false;
        syncOfflineStatusHeader();
      });
    }

    app.showHome = showHome;

    return app;
  };
})();
