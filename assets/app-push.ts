(() => {
  type PushState = import("./types").PushState;
  type PushRpc = import("./types").PushRpc;

  const SERVICE_WORKER_WAIT_MS = 3000;

  // NOTIF-006 : Safari iOS n'offre le push qu'à Ayumi ajoutée à l'écran d'accueil.
  function isIos(): boolean {
    const userAgent = navigator.userAgent || "";
    return /iPad|iPhone|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && navigator.maxTouchPoints > 1);
  }

  function isInstalled(): boolean {
    const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
    return standalone || window.matchMedia("(display-mode: standalone)").matches;
  }

  function toApplicationServerKey(base64Url: string): ArrayBuffer {
    const padded = `${base64Url}${"=".repeat((4 - (base64Url.length % 4)) % 4)}`;
    const raw = window.atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(raw, (char) => char.charCodeAt(0)).buffer;
  }

  // Le service worker peut ne jamais être prêt (navigateur privé, échec d'enregistrement).
  function readyRegistration(): Promise<ServiceWorkerRegistration | null> {
    return Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), SERVICE_WORKER_WAIT_MS))
    ]);
  }

  async function getPushState(vapidPublicKey: string): Promise<PushState> {
    if (!vapidPublicKey || !("serviceWorker" in navigator)) return "unavailable";
    if (isIos() && !isInstalled()) return "needs-install";
    if (!("PushManager" in window) || !("Notification" in window)) return "unavailable";
    if (Notification.permission === "denied") return "denied";
    const registration = await readyRegistration();
    if (!registration) return "unavailable";
    const subscription = await registration.pushManager.getSubscription();
    return subscription && Notification.permission === "granted" ? "on" : "off";
  }

  // Abonne l'appareil quand l'autorisation est déjà accordée (aucune demande à l'utilisateur).
  async function subscribeGranted(vapidPublicKey: string, rpc: PushRpc): Promise<PushState> {
    const registration = await readyRegistration();
    if (!registration) throw new Error("Notifications indisponibles sur cet appareil.");
    const subscription =
      (await registration.pushManager.getSubscription()) ||
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: toApplicationServerKey(vapidPublicKey)
      }));
    const json = subscription.toJSON();
    await rpc("subscribePush", [
      { endpoint: String(json.endpoint), keys: { p256dh: String(json.keys?.p256dh), auth: String(json.keys?.auth) } }
    ]);
    return "on";
  }

  // NOTIF-001 : appelée depuis un geste de l'utilisateur ; l'autorisation est demandée en premier.
  async function enablePush(vapidPublicKey: string, rpc: PushRpc): Promise<PushState> {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return permission === "denied" ? "denied" : "off";
    return subscribeGranted(vapidPublicKey, rpc);
  }

  // NOTIF-001 : autorisation accordée hors d'Ayumi (réglages du téléphone) : l'appareil est abonné au retour.
  async function resumePush(vapidPublicKey: string, rpc: PushRpc): Promise<PushState> {
    if (!("Notification" in window) || Notification.permission !== "granted") return getPushState(vapidPublicKey);
    return subscribeGranted(vapidPublicKey, rpc);
  }

  // NOTIF-007 : l'appareil est désabonné localement d'abord ; le serveur est prévenu sans
  // jamais retenir la déconnexion (session expirée : il purgera l'appareil au prochain envoi, 410).
  async function disablePush(rpc: PushRpc): Promise<void> {
    if (!("serviceWorker" in navigator)) return;
    const registration = await readyRegistration();
    const subscription = registration ? await registration.pushManager.getSubscription() : null;
    if (!subscription) return;
    const endpoint = subscription.endpoint;
    await subscription.unsubscribe();
    await Promise.race([
      rpc("unsubscribePush", [{ endpoint }]).catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, SERVICE_WORKER_WAIT_MS))
    ]);
  }

  // NOTIF-007 : un appareil déjà abonné est rattaché au compte connecté (téléphone partagé),
  // sans redemander l'autorisation.
  async function attachPush(rpc: PushRpc): Promise<void> {
    if (!("serviceWorker" in navigator) || !("Notification" in window) || Notification.permission !== "granted") return;
    const registration = await readyRegistration();
    const subscription = registration ? await registration.pushManager.getSubscription() : null;
    if (!subscription) return;
    const json = subscription.toJSON();
    await rpc("subscribePush", [
      { endpoint: String(json.endpoint), keys: { p256dh: String(json.keys?.p256dh), auth: String(json.keys?.auth) } }
    ]);
  }

  window.KirokuPush = { getPushState, enablePush, resumePush, disablePush, attachPush };
})();
