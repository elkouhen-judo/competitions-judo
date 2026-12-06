(() => {
  type KirokuApp = import("./types").KirokuApp;
  type FfjudoAgendaEvent = import("../core/types").FfjudoAgendaEvent;

  // AGD : valeurs des options « Autre » (ligue inconnue) et « Non renseigné » (type absent).
  const OTHER_LIGUE = "__autre__";
  const UNKNOWN_TYPE = "__non_precise__";
  const NATIONAL_LIGUE = "National";
  const UV_OPTIONS = ["UV1", "UV2", "UV3", "UV4"];
  const GRADE_TYPE = "PASSAGE DE GRADE";
  const COMPETITION_TYPE = "COMPETITION";

  // AGD-017 : jour de la semaine d'une date du calendrier, sans décalage de fuseau.
  const WEEKDAY_FORMATTER = new Intl.DateTimeFormat("fr-FR", { weekday: "short", timeZone: "UTC" });
  const MONTH_FORMATTER = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
  const SYNC_DATE_FORMATTER = new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Europe/Paris"
  });
  const SYNC_TIME_FORMATTER = new Intl.DateTimeFormat("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Paris"
  });

  interface AgendaFilters {
    ligue: string;
    type: string;
    month: string;
    /** AGD-013 : UV cochées, toutes exigées. */
    uvs: string[];
    /** AGD-023 : recherche libre, chaque mot exigé. */
    search: string;
  }

  interface AgendaViewState {
    isLoading: boolean;
    loaded: boolean;
    loadError: string;
    canRetry: boolean;
    lastSyncAt: string;
    events: FfjudoAgendaEvent[];
    filters: AgendaFilters;
    /** AGD-016 : passages de grade sans UV reconnue, affichés à la demande. */
    showUnlabeledGrades: boolean;
    /** AGD-021 : panneau des filtres, replié à l'ouverture. */
    filtersOpen: boolean;
    /** AGD-001 : onglets coach et « Créer la compétition » pour le coach seul. */
    isCoach: boolean;
  }

  const defaultAgendaViewState: AgendaViewState = {
    isLoading: false,
    loaded: false,
    loadError: "",
    canRetry: true,
    lastSyncAt: "",
    events: [],
    filters: { ligue: "", type: "", month: "", uvs: [], search: "" },
    showUnlabeledGrades: false,
    filtersOpen: false,
    isCoach: false
  };

  // AGD-022 : titres, villes et organisateurs en casse normale ; les sigles (CD56, UV2, FFJDA) restent.
  const SMALL_WORDS = new Set(["de", "du", "des", "la", "le", "les", "et", "à", "au", "aux", "en", "sur", "sous", "pour", "par"]);
  const KEPT_ACRONYMS = new Set(["FFJDA", "FFJ", "UV", "TEC", "CD"]);

  function capitalizeWord(word: string): string {
    return word
      .split("-")
      .map((part, index) =>
        index > 0 && SMALL_WORDS.has(part) ? part : part.charAt(0).toLocaleUpperCase("fr") + part.slice(1)
      )
      .join("-");
  }

  function formatEventWord(word: string, index: number): string {
    if (/\p{Ll}/u.test(word)) return word;
    if (KEPT_ACRONYMS.has(word) || (/\d/.test(word) && !/^\d+(?:ER|ERE|ÈRE|E|EME|ÈME|IEME|IÈME)$/u.test(word))) {
      return word;
    }
    if (/^\p{Lu}$/u.test(word)) return word;
    const lower = word.toLocaleLowerCase("fr");
    if (index > 0 && SMALL_WORDS.has(lower)) return lower;
    const elision = /^([dl])(['’])(.+)$/u.exec(lower);
    if (elision) {
      const article = index > 0 ? elision[1] : elision[1].toLocaleUpperCase("fr");
      return `${article}${elision[2]}${capitalizeWord(elision[3])}`;
    }
    return /^\d/.test(lower) ? lower : capitalizeWord(lower);
  }

  function formatEventText(value: string): string {
    return String(value || "")
      .trim()
      .replace(/\s+/g, " ")
      .split(" ")
      .map(formatEventWord)
      .join(" ");
  }

  /** « 2026-12-05 » → « 05/12 ». */
  function shortDate(isoDate: string): string {
    const [, month = "", day = ""] = String(isoDate || "").split("-");
    return day && month ? `${day}/${month}` : "";
  }

  /** AGD-017 : « 2026-11-28 » → « sam. 28/11 ». */
  function dayDate(isoDate: string): string {
    const short = shortDate(isoDate);
    const date = new Date(`${String(isoDate).slice(0, 10)}T00:00:00Z`);
    return short && !Number.isNaN(date.getTime()) ? `${WEEKDAY_FORMATTER.format(date)} ${short}` : short;
  }

  function danOrdinal(dan: number): string {
    return dan === 1 ? "1er" : `${dan}e`;
  }

  /** AGD-015 : [1] → « 1er dan » ; [1, 2] → « 1er/2e dan » ; [1, 2, 3, 4] → « 1er au 4e dan ». */
  function gradeLabel(grades: number[]): string {
    if (!grades.length) return "";
    const first = grades[0];
    const last = grades[grades.length - 1];
    const isRange = grades.length >= 3 && last - first === grades.length - 1;
    const label = isRange ? `${danOrdinal(first)} au ${danOrdinal(last)}` : grades.map(danOrdinal).join("/");
    return `${label} dan`;
  }

  function capitalize(value: string): string {
    return value ? value.charAt(0).toLocaleUpperCase("fr-FR") + value.slice(1) : value;
  }

  function monthLabel(monthKey: string): string {
    return MONTH_FORMATTER.format(new Date(`${monthKey}-01T00:00:00Z`));
  }

  // Libellés FFJDA (majuscules sans accents) écrits pour l'écran.
  const TYPE_LABELS: Record<string, string> = {
    COMPETITION: "Compétition",
    "PASSAGE DE GRADE": "Passage de grade",
    STAGE: "Stage",
    FORMATION: "Formation",
    "KATA SPORTIF": "Kata sportif",
    AUTRES: "Autres"
  };

  function typeLabel(type: string): string {
    if (!type) {
      return "Non renseigné";
    }
    return TYPE_LABELS[type.toUpperCase()] ?? capitalize(type.toLocaleLowerCase("fr-FR"));
  }

  function ligueValue(event: FfjudoAgendaEvent): string {
    return event.ligue || OTHER_LIGUE;
  }

  function typeValue(event: FfjudoAgendaEvent): string {
    return event.typeEvenement || UNKNOWN_TYPE;
  }

  /** Date du jour à Paris, au format YYYY-MM-DD. */
  function todayInParis(): string {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
  }

  /** AGD-014 : date limite tant qu'elle n'est pas passée, puis « Inscriptions closes ». */
  function closingLabel(closing: string, today: string): string {
    if (!closing) return "";
    return closing >= today ? `Inscriptions jusqu'au ${shortDate(closing)}` : "Inscriptions closes";
  }

  function toCard(event: FfjudoAgendaEvent, today: string) {
    const place = formatEventText(event.ville || event.lieu);
    const type = event.typeEvenement ? typeLabel(event.typeEvenement) : "";
    const proprietaire = formatEventText(event.proprietaire);
    const owner = proprietaire && event.ligue ? `${proprietaire} — ${event.ligue}` : proprietaire || event.ligue;
    const start = new Date(`${String(event.dateDebut).slice(0, 10)}T00:00:00Z`);
    const validStart = !Number.isNaN(start.getTime());
    return {
      uvLabel: [gradeLabel(event.grades || []), ...(event.uvs || [])].filter(Boolean).join(" · "),
      eventKey: event.eventKey,
      titre: formatEventText(event.titre),
      sourceUrl: event.sourceUrl,
      dateLabel: event.dateFin ? `${dayDate(event.dateDebut)} → ${dayDate(event.dateFin)}` : dayDate(event.dateDebut),
      // AGD-021 : la date en tuile, jour de la semaine au-dessus du quantième.
      tileWeekday: validStart ? WEEKDAY_FORMATTER.format(start).toLocaleUpperCase("fr") : "",
      tileDay: validStart ? String(start.getUTCDate()) : "",
      rangeEndLabel: event.dateFin ? `→ ${dayDate(event.dateFin)}` : "",
      placeLabel: [place, type].filter(Boolean).join(" · "),
      ownerLabel: owner,
      closingLabel: closingLabel(event.inscriptionCloture, today),
      // AGD-014 : une clôture passée se lit sans être une alerte.
      isClosed: Boolean(event.inscriptionCloture) && event.inscriptionCloture < today,
      // AGD-018 : seule une compétition peut devenir une compétition club.
      canCreateCompetition: String(event.typeEvenement || "").toUpperCase() === COMPETITION_TYPE
    };
  }

  // AGD-023 : texte de recherche sans majuscules ni accents.
  function foldSearchText(value: unknown): string {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  }

  // AGD-023 : titre, ville, lieu, organisateur, ligue et code postal ; chaque mot doit s'y trouver.
  // Un nombre se lit comme le début d'un code postal (« 44 » = Loire-Atlantique, jamais 16440) ou
  // comme un nombre entier du texte.
  function matchesSearch(event: FfjudoAgendaEvent, search: string): boolean {
    const words = foldSearchText(search).split(/[\s,;]+/).filter(Boolean);
    if (!words.length) return true;
    const text = foldSearchText([event.titre, event.ville, event.lieu, event.proprietaire, event.ligue].join(" ")).replace(
      /[-']/g,
      " "
    );
    const numbers = new Set(text.match(/\d+/g) || []);
    const postalCode = String(event.codePostal || "");
    return words.every((word) =>
      /^\d+$/.test(word)
        ? postalCode.startsWith(word) || numbers.has(word)
        : text.includes(word.replace(/[-']/g, " "))
    );
  }

  function createKirokuFfjudoAgendaScreen(app: KirokuApp) {
    const { ui } = app;
    // L'état réactif existe dès la création : les valeurs calculées le lisent au montage.
    const viewModel: AgendaViewState = window.Vue.reactive({
      ...defaultAgendaViewState,
      events: [],
      filters: { ...defaultAgendaViewState.filters, uvs: [] }
    });
    const matchesOtherFilters = (event: FfjudoAgendaEvent, filters: AgendaFilters) =>
      (!filters.ligue || ligueValue(event) === filters.ligue) &&
      (!filters.type || typeValue(event) === filters.type) &&
      (!filters.month || event.dateDebut.slice(0, 7) === filters.month) &&
      matchesSearch(event, filters.search);
    let mounted = false;
    let requestId = 0;

    const model = () => viewModel;

    const filteredEvents = window.Vue.computed(() => {
      const { events, filters } = model();
      return events.filter(
        (event) => matchesOtherFilters(event, filters) && filters.uvs.every((uv) => (event.uvs || []).includes(uv))
      );
    });

    // AGD-016 : avec une UV cochée, les passages de grade dont le titre ne nomme aucune UV.
    const unlabeledGradeEvents = window.Vue.computed(() => {
      const { events, filters } = model();
      if (!filters.uvs.length) return [];
      return events.filter(
        (event) =>
          matchesOtherFilters(event, filters) &&
          typeValue(event).toUpperCase() === GRADE_TYPE &&
          !(event.uvs || []).length
      );
    });

    const computedRefs = {
      hasEvents: window.Vue.computed(() => model().events.length > 0),
      unlabeledGradeCount: window.Vue.computed(() => unlabeledGradeEvents.value.length),
      unlabeledGradeCards: window.Vue.computed(() => {
        const today = todayInParis();
        return model().showUnlabeledGrades ? unlabeledGradeEvents.value.map((event) => toCard(event, today)) : [];
      }),
      uvOptions: window.Vue.computed(() => UV_OPTIONS),
      // AGD-021 : une pastille par filtre actif, à côté du bouton « Filtres ».
      activeFilterPills: window.Vue.computed(() => {
        const { filters } = model();
        const month = filters.month ? capitalize(monthLabel(filters.month)) : "";
        const type = filters.type ? (filters.type === UNKNOWN_TYPE ? "Type non renseigné" : typeLabel(filters.type)) : "";
        const ligue = filters.ligue ? (filters.ligue === OTHER_LIGUE ? "Autre ligue" : filters.ligue) : "";
        return [ligue, type, month, ...filters.uvs].filter(Boolean);
      }),
      lastSyncLabel: window.Vue.computed(() => {
        const lastSyncAt = model().lastSyncAt;
        if (!lastSyncAt) {
          return model().loaded ? "Pas encore synchronisé" : "";
        }
        const date = new Date(lastSyncAt);
        return `Mis à jour le ${SYNC_DATE_FORMATTER.format(date)} à ${SYNC_TIME_FORMATTER.format(date)}`;
      }),
      ligueOptions: window.Vue.computed(() => {
        const values = [...new Set(model().events.map(ligueValue))];
        const rank = (value: string) => (value === NATIONAL_LIGUE ? 0 : value === OTHER_LIGUE ? 2 : 1);
        return values
          .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, "fr"))
          .map((value) => ({ value, label: value === OTHER_LIGUE ? "Autre" : value }));
      }),
      typeOptions: window.Vue.computed(() =>
        [...new Set(model().events.map(typeValue))]
          .sort((a, b) => (a === UNKNOWN_TYPE ? 1 : b === UNKNOWN_TYPE ? -1 : a.localeCompare(b, "fr")))
          .map((value) => ({ value, label: value === UNKNOWN_TYPE ? "Non renseigné" : typeLabel(value) }))
      ),
      monthOptions: window.Vue.computed(() =>
        [...new Set(model().events.map((event) => event.dateDebut.slice(0, 7)))]
          .sort()
          .map((value) => ({ value, label: monthLabel(value) }))
      ),
      monthGroups: window.Vue.computed(() => {
        const today = todayInParis();
        const groups = new Map<string, ReturnType<typeof toCard>[]>();
        for (const event of filteredEvents.value) {
          const key = event.dateDebut.slice(0, 7);
          groups.set(key, [...(groups.get(key) || []), toCard(event, today)]);
        }
        return [...groups.entries()].map(([key, events]) => ({ key, label: capitalize(monthLabel(key)), events }));
      })
    };

    function ensureViewModel(): AgendaViewState {
      if (!mounted) {
        const actions = {
          showCoachHome: () => showCoachHomeMode("coachHome"),
          showCoachCompetitions: () => showCoachHomeMode("coach"),
          showCoachJudoka: () => showCoachHomeMode("coachJudoka"),
          showCoachDashboard: () => app.screens.coachDashboard.showCoachDashboard(),
          showHome: () => app.showHome?.(),
          retryFfjudoAgenda: () => fetchAgenda(),
          createCompetitionFromEvent,
          clearFfjudoAgendaFilters,
          toggleFfjudoAgendaUv,
          toggleFfjudoAgendaFilters: () => {
            const current = ensureViewModel();
            current.filtersOpen = !current.filtersOpen;
          },
          showUnlabeledGradeSessions: () => {
            ensureViewModel().showUnlabeledGrades = true;
          }
        };
        ui.mountViewModel("ffjudoAgendaView", viewModel, actions, computedRefs);
        mounted = true;
      }
      return viewModel;
    }

    // NAV-6 : les onglets coach de l'agenda rouvrent l'accueil dans le mode choisi.
    function showCoachHomeMode(mode: "coachHome" | "coach" | "coachJudoka") {
      app.screens.home.setHomeMode(mode);
      if (app.showHome) app.showHome();
    }

    // AGD-018 : ouvre « Nouvelle compétition » prérempli ; rien n'est enregistré avant « Enregistrer ».
    function createCompetitionFromEvent(eventKey: string) {
      const event = ensureViewModel().events.find((candidate) => candidate.eventKey === eventKey);
      if (!event) return;
      app.screens.competition.showClubCompetitionForm({
        name: formatEventText(event.titre),
        competitionDate: event.dateDebut,
        level: event.suggestedLevel || "",
        ageCategory: event.suggestedAgeCategory || ""
      });
    }

    function clearFfjudoAgendaFilters() {
      const current = ensureViewModel();
      Object.assign(current.filters, { ligue: "", type: "", month: "", uvs: [], search: "" });
      current.showUnlabeledGrades = false;
    }

    function toggleFfjudoAgendaUv(uv: string) {
      const filters = ensureViewModel().filters;
      filters.uvs = filters.uvs.includes(uv) ? filters.uvs.filter((value) => value !== uv) : [...filters.uvs, uv];
      if (!filters.uvs.length) ensureViewModel().showUnlabeledGrades = false;
    }

    function fetchAgenda() {
      const current = ensureViewModel();
      const id = (requestId += 1);
      current.isLoading = true;
      current.loadError = "";
      app.runServer(
        "getFfjudoEvents",
        [],
        (agenda) => {
          if (id !== requestId) return;
          current.events = Array.isArray(agenda?.events) ? agenda.events : [];
          current.lastSyncAt = String(agenda?.lastSyncAt || "");
          current.loaded = true;
          current.isLoading = false;
        },
        () => {
          if (id !== requestId) return;
          current.isLoading = false;
          current.loadError = app.state.isOnline
            ? "Impossible de charger l'agenda."
            : "L'agenda n'est pas disponible hors connexion.";
        }
      );
    }

    function showFfjudoAgenda() {
      const current = ensureViewModel();
      current.isCoach = app.state.isCoach;
      ui.showView("ffjudoAgendaView");
      // Hors connexion, la liste déjà chargée pendant la session reste affichée.
      if (current.loaded && !app.state.isOnline) {
        return;
      }
      fetchAgenda();
    }

    return { showFfjudoAgenda };
  }

  window.createKirokuFfjudoAgendaScreen = createKirokuFfjudoAgendaScreen;
})();
