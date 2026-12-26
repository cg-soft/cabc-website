(() => {
  // Online only: never persist tokens, member data or scheduling requests.
  const standalone = window.navigator.standalone === true ||
    window.matchMedia("(display-mode: standalone)").matches;
  document.documentElement.classList.toggle("standalone-app", standalone);
  if (standalone && ["", "#", "#home", "#calendar"].includes(window.location.hash)) {
    // "#login" asks for sign-in, or opens the start view when this device is remembered.
    window.history.replaceState(null, "", "#login");
  }
  const updateConnection = () => {
    const offline = window.navigator.onLine === false;
    document.documentElement.classList.toggle("is-offline", offline);
    const notice = document.querySelector("#network-notice");
    // Filled only while offline, so search engines never pick it up as page text.
    notice.textContent = offline ? "You’re offline. Connect to the internet to load or change the calendar." : "";
    notice.hidden = !offline;
  };
  window.addEventListener("online", updateConnection);
  window.addEventListener("offline", updateConnection);
  updateConnection();
  // The service worker only keeps the installed app from showing an old copy after a release; it caches nothing.
  if (window.navigator.serviceWorker && window.location.protocol !== "file:")
    window.navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).catch(() => {});
})();
