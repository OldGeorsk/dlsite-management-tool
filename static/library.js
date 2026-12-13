const themeSwitch = document.querySelector("#themeSwitch");
const themeStorage = "dlsite.theme";
function showTheme(theme) {
  document.body.dataset.theme = theme === "classic" ? "classic" : "warm";
  themeSwitch.title = I18n.t("theme.switch");
  for (const node of document.querySelectorAll("#toggleFolders, #scanOptions summary, .detail-step")) {
    node.title = I18n.t(node.dataset.i18nAria);
  }
  document.querySelectorAll(".page-nav a").forEach(link => {
    link.title = I18n.t(link.querySelector("span").dataset.i18n);
    link.setAttribute("aria-label", link.title);
  });
}
function restoreTheme() {
  try { showTheme(localStorage.getItem(themeStorage)); }
  catch { showTheme("warm"); }
}
restoreTheme();
themeSwitch.addEventListener("click", () => {
  showTheme(document.body.dataset.theme === "warm" ? "classic" : "warm");
  try { localStorage.setItem(themeStorage, document.body.dataset.theme); } catch { /* Session only. */ }
});
window.addEventListener("pageshow", restoreTheme);
window.addEventListener("localechange", () => showTheme(document.body.dataset.theme));

const divider = document.querySelector(".sidebar-divider");
const narrowLayout = matchMedia("(max-width: 760px)");
let sidebarWidth = parseInt(getComputedStyle(document.body).getPropertyValue("--sidebar-width"), 10);
let dragOffset = 0;

function resizeSidebar(width) {
  if (narrowLayout.matches) return;
  const max = Math.floor(document.documentElement.clientWidth * 0.30);
  sidebarWidth = Math.min(max, Math.max(188, Math.round(width)));
  document.body.style.setProperty("--sidebar-width", `${sidebarWidth}px`);
  divider.setAttribute("aria-valuemin", "188");
  divider.setAttribute("aria-valuemax", String(max));
  divider.setAttribute("aria-valuenow", String(sidebarWidth));
}

divider.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  dragOffset = sidebarWidth - event.clientX;
  divider.setPointerCapture(event.pointerId);
});
divider.addEventListener("pointermove", (event) => {
  if (divider.hasPointerCapture(event.pointerId)) resizeSidebar(event.clientX + dragOffset);
});
divider.addEventListener("keydown", (event) => {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  event.preventDefault();
  resizeSidebar(sidebarWidth + (event.key === "ArrowLeft" ? -12 : 12));
});

new ResizeObserver(() => resizeSidebar(sidebarWidth)).observe(document.documentElement);
narrowLayout.addEventListener("change", () => resizeSidebar(sidebarWidth));
resizeSidebar(sidebarWidth);

let webUIConnection;
window.addEventListener("pageshow", () => {
  webUIConnection = new EventSource("/api/web-ui");
});
window.addEventListener("pagehide", () => webUIConnection?.close());
