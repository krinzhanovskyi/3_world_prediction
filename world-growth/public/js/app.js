import { explainGrowth } from "./insight.js";
import { createGlobe } from "./globe.js";
import { drawChart, drawTable } from "./chart.js";
const $ = (id) => document.getElementById(id);
const paths = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  moon: '<path d="M20 15A8.6 8.6 0 0 1 9 4a8.7 8.7 0 1 0 11 11z"/>',
  search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2 6m2-13v7h-7"/>',
  population:
    '<circle cx="9" cy="8" r="3"/><path d="M2 20v-2a7 7 0 0 1 14 0v2m0-15a3 3 0 0 1 0 6m2 3q4 0 4 6"/>',
  gdp: '<path d="m3 8 9-5 9 5zM3 21h18M6 10v8m6-8v8m6-8v8"/>',
  gdpGrowth: '<path d="m2 17 6-6 4 3 9-10m-6 0h6v6"/>',
  electricity: '<path d="m13 2-9 12h7l-1 8 10-13h-7z"/>',
  pause: '<path d="M8 5v14m8-14v14"/>',
};
function icon(name) {
  return (
    '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
    paths[name] +
    "</svg>"
  );
}
document
  .querySelectorAll("[data-icon]")
  .forEach((node) => (node.innerHTML = icon(node.dataset.icon)));
let countries = [],
  selected,
  summary,
  scenario,
  atlas,
  years = 3,
  selection = 0,
  forecastRequest = 0;
const attempted = new Set();
function setting(key, defaultValue) {
  try {
    return localStorage.getItem(key) ?? defaultValue;
  } catch {
    return defaultValue;
  }
}
function remember(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}
function applyTheme(theme) {
  const dark = theme === "dark";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]').content = dark
    ? "#101820"
    : "#f1f5f6";
  $("theme-label").textContent = dark ? "Tagansicht" : "Nachtansicht";
  $("theme").setAttribute(
    "aria-label",
    $("theme-label").textContent + " aktivieren",
  );
  $("theme").querySelector("[data-icon]").innerHTML = icon(
    dark ? "sun" : "moon",
  );
  $("map-mode").textContent = dark ? "Nacht" : "Tag";
  atlas?.theme(theme);
  remember("nocterra.theme", theme);
}
applyTheme(setting("nocterra.theme", "dark"));
$("theme").onclick = () =>
  applyTheme(
    document.documentElement.dataset.theme === "dark" ? "light" : "dark",
  );
document
  .querySelectorAll("[data-method]")
  .forEach((b) => (b.onclick = () => $("method").showModal()));
$("close").onclick = () => $("method").close();
$("method").addEventListener("click", (e) => {
  if (e.target === $("method")) {
    const r = e.target.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      e.target.close();
  }
});
const compact = new Intl.NumberFormat("de-CH", {
  notation: "compact",
  maximumFractionDigits: 2,
});
const decimal = new Intl.NumberFormat("de-CH", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const signed = new Intl.NumberFormat("de-CH", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  signDisplay: "exceptZero",
});
const labels = {
  population: "Bevölkerung",
  gdp: "BIP (aktuelle USD)",
  gdpGrowth: "Reales BIP-Wachstum",
  electricity: "Zugang zu Strom",
};
async function api(path, options) {
  const response = await fetch(path, options);
  if (!response.ok)
    throw Error(
      (await response.json().catch(() => ({}))).error ||
        "Die Anfrage ist fehlgeschlagen.",
    );
  return response.json();
}
function renderStats() {
  $("stats").replaceChildren();
  for (const [key, name] of Object.entries(labels)) {
    const item = summary?.data[key],
      line = document.createElement("div");
    line.className = "stat";
    const dt = document.createElement("dt");
    dt.innerHTML = icon(key);
    dt.append(name);
    const dd = document.createElement("dd"),
      date = document.createElement("small");
    let text = "–";
    if (Number.isFinite(item?.value)) {
      text =
        key === "gdpGrowth"
          ? signed.format(item.value) + " %"
          : key === "electricity"
            ? decimal.format(item.value) + " %"
            : compact.format(item.value);
    }
    dd.textContent = text;
    date.textContent = item?.year ?? (summary ? "Keine Daten" : "Lädt …");
    dd.append(date);
    line.append(dt, dd);
    $("stats").append(line);
  }
  $("vintage").textContent = summary?.asOf
    ? "Weltbank · Stand " + summary.asOf.split("-").reverse().join(".")
    : "Weltbank · Daten werden geladen …";
}
function renderForecast() {
  const points = scenario?.points ?? [],
    latest = points.at(-1),
    test = scenario?.backtest;
  $("target").textContent = latest ? "Szenario " + latest.year : "Szenario";
  $("prediction").textContent = latest
    ? signed.format(latest.value) + " %"
    : "–";
  $("model").textContent =
    scenario?.model ?? scenario?.reason ?? "Wird berechnet …";
  const info = [];
  if (scenario?.baseYear) info.push("Basisjahr " + scenario.baseYear + ".");
  if (test)
    info.push(
      test.count
        ? "Rücktest (" +
            test.count +
            " Ziele): Ø Fehler " +
            decimal.format(test.mae) +
            " Prozentpunkte. Basisvergleich: " +
            decimal.format(test.baselineMae) +
            "."
        : "Zu wenige Daten für einen Rücktest.",
    );
  if (latest && latest.year <= new Date().getFullYear() - 1)
    info.push("Das Szenario endet in der Vergangenheit.");
  if (years === 10 && latest)
    info.push("Langfristszenario mit hoher Unsicherheit.");
  const insight = explainGrowth(summary?.series.gdpGrowth, scenario);
  $("insight-text").textContent = insight;
  $("insight").hidden = !insight;
  $("quality").textContent = info.join(" ");
  $("band-legend").hidden = !points.some((p) => p.low !== null);
  if (summary) drawChart($("chart"), summary.series.gdpGrowth, scenario);
  else $("chart").textContent = "Daten werden geladen …";
  drawTable($("table"), summary?.series.gdpGrowth ?? [], scenario);
}
async function loadForecast() {
  const token = ++forecastRequest,
    code = selected.code;
  scenario = null;
  renderForecast();
  try {
    const f = await api("/api/countries/" + code + "/forecast?years=" + years);
    if (token !== forecastRequest || selected.code !== code) return;
    scenario = f;
  } catch (e) {
    if (token !== forecastRequest || selected.code !== code) return;
    scenario = { reason: e.message };
  }
  renderForecast();
}
async function loadSummary(c, token) {
  const next = await api("/api/countries/" + c.code + "/summary");
  if (token !== selection) return;
  summary = next;
  renderStats();
  await loadForecast();
}
async function refresh() {
  const c = selected,
    token = selection;
  if (!c) return;
  $("refresh").disabled = true;
  $("notice").textContent = "Datenstand wird geprüft …";
  try {
    await api("/api/countries/" + c.code + "/refresh", { method: "POST" });
    if (token !== selection) return;
    await loadSummary(c, token);
    if (token === selection) $("notice").textContent = "Datenstand geprüft.";
  } catch (e) {
    if (token === selection) $("notice").textContent = e.message;
  } finally {
    if (token === selection) $("refresh").disabled = false;
  }
}
async function choose(c) {
  const token = ++selection;
  forecastRequest++;
  selected = c;
  summary = null;
  scenario = null;
  $("search").value = "";
  closeList();
  $("notice").textContent = "";
  $("refresh").disabled = false;
  $("country").textContent = c.name;
  $("region").textContent = c.region;
  $("iso").textContent = $("code-stamp").textContent = c.code;
  $("coordinates").textContent =
    Math.abs(c.lat).toFixed(1) +
    "° " +
    (c.lat < 0 ? "S" : "N") +
    " · " +
    Math.abs(c.lon).toFixed(1) +
    "° " +
    (c.lon < 0 ? "W" : "E");
  atlas?.select(c);
  renderStats();
  renderForecast();
  remember("nocterra.country", c.code);
  try {
    await loadSummary(c, token);
    if (token !== selection) return;
    if (
      !attempted.has(c.code) &&
      (!summary.checkedAt ||
        Date.now() - Date.parse(summary.checkedAt) > 86400000)
    ) {
      attempted.add(c.code);
      void refresh();
    }
  } catch (e) {
    if (token === selection) {
      $("notice").textContent = e.message;
      $("vintage").textContent = "Daten konnten nicht geladen werden.";
    }
  }
}
$("refresh").onclick = refresh;
document.querySelectorAll("[data-years]").forEach(
  (b) =>
    (b.onclick = () => {
      years = Number(b.dataset.years);
      document
        .querySelectorAll("[data-years]")
        .forEach((s) => s.setAttribute("aria-pressed", s === b));
      if (summary) void loadForecast();
    }),
);
new ResizeObserver(() => {
  if (summary) drawChart($("chart"), summary.series.gdpGrowth, scenario);
}).observe($("chart"));
const input = $("search"),
  list = $("matches");
let matches = [],
  active = -1;
function norm(s) {
  return s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().trim();
}
function closeList() {
  list.hidden = true;
  input.setAttribute("aria-expanded", "false");
  input.removeAttribute("aria-activedescendant");
  active = -1;
}
function showList() {
  const q = norm(input.value);
  matches = countries
    .filter((c) => norm([c.name, c.ru, c.code].join(" ")).includes(q))
    .sort((a, b) => a.name.localeCompare(b.name, "de"));
  active = -1;
  input.removeAttribute("aria-activedescendant");
  list.replaceChildren();
  for (const [i, c] of matches.entries()) {
    const li = document.createElement("li");
    li.role = "option";
    li.id = "match-" + i;
    li.textContent = c.name + " · " + c.code;
    li.setAttribute("aria-selected", "false");
    li.onmousedown = (e) => e.preventDefault();
    li.onclick = () => choose(c);
    list.append(li);
  }
  if (!matches.length) {
    const li = document.createElement("li");
    li.textContent = "Kein Land in der Auswahl gefunden.";
    li.setAttribute("aria-disabled", "true");
    li.role = "option";
    list.append(li);
  }
  list.hidden = false;
  input.setAttribute("aria-expanded", "true");
}
input.oninput = input.onfocus = showList;
input.onkeydown = (e) => {
  if (e.key === "Escape") {
    closeList();
    return;
  }
  if (e.key === "Enter" && !list.hidden && matches.length) {
    e.preventDefault();
    choose(matches[Math.max(0, active)]);
    return;
  }
  if (!["ArrowDown", "ArrowUp"].includes(e.key)) return;
  e.preventDefault();
  if (list.hidden) showList();
  if (!matches.length) return;
  active =
    active < 0
      ? e.key === "ArrowDown"
        ? 0
        : matches.length - 1
      : (active + (e.key === "ArrowDown" ? 1 : -1) + matches.length) %
        matches.length;
  [...list.children].forEach((n, i) =>
    n.setAttribute("aria-selected", String(i === active)),
  );
  input.setAttribute("aria-activedescendant", "match-" + active);
  list.children[active].scrollIntoView({ block: "nearest" });
};
input.onblur = () =>
  setTimeout(() => {
    if (document.activeElement !== input) closeList();
  }, 100);
document.addEventListener("pointerdown", (e) => {
  if (!e.target.closest(".search-wrap")) closeList();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "/" && e.target !== input && !$("method").open) {
    e.preventDefault();
    input.focus();
  }
});
document.querySelectorAll(".bar nav a").forEach(
  (a) =>
    (a.onclick = () => {
      document
        .querySelectorAll(".bar nav a")
        .forEach((b) => b.classList.toggle("active", a === b));
    }),
);
createGlobe($("map"))
  .then((g) => {
    atlas = g;
    atlas.theme(document.documentElement.dataset.theme);
    if (selected) atlas.select(selected);
  })
  .catch(() => {
    $("map-mode").textContent = "Karte konnte nicht geladen werden";
  });
try {
  ({ countries } = await api("/api/countries"));
  const initial =
    countries.find((c) => c.code === setting("nocterra.country", "AGO")) ??
    countries[0];
  await choose(initial);
} catch (e) {
  $("notice").textContent = e.message;
}
