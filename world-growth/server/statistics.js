import { DatabaseSync } from "node:sqlite";
import { readFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { countries } from "./countries.js";

export const indicators = {
  population: { code: "SP.POP.TOTL", unit: "Personen", label: "Bevölkerung" },
  gdp: { code: "NY.GDP.MKTP.CD", unit: "USD", label: "Bruttoinlandsprodukt" },
  gdpGrowth: {
    code: "NY.GDP.MKTP.KD.ZG",
    unit: "%",
    label: "Reales BIP-Wachstum",
  },
  electricity: { code: "EG.ELC.ACCS.ZS", unit: "%", label: "Zugang zu Strom" },
};
const source = "World Bank · World Development Indicators";
export function openStore(directory, fetchData = fetch) {
  mkdirSync(directory, { recursive: true });
  const db = new DatabaseSync(join(directory, "atlas.sqlite"));
  db.exec(`
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS observations(
      country TEXT, metric TEXT, year INTEGER, value REAL NOT NULL,
      PRIMARY KEY(country,metric,year));
    CREATE TABLE IF NOT EXISTS revisions(
      country TEXT PRIMARY KEY, as_of TEXT NOT NULL, checked TEXT, origin TEXT NOT NULL);
  `);
  const put = db.prepare("INSERT OR REPLACE INTO observations VALUES(?,?,?,?)");
  const revision = db.prepare(
    "INSERT OR REPLACE INTO revisions VALUES(?,?,?,?)",
  );
  const meta = db.prepare("SELECT * FROM revisions WHERE country=?");
  const select = db.prepare(
    "SELECT year,value FROM observations WHERE country=? AND metric=? ORDER BY year",
  );
  const clear = db.prepare("DELETE FROM observations WHERE country=?");
  function save(code, series, asOf, checked, origin) {
    db.exec("BEGIN");
    try {
      clear.run(code);
      for (const key of Object.keys(indicators)) {
        for (const { year, value } of series[key] ?? []) {
          if (Number.isInteger(year) && Number.isFinite(value))
            put.run(code, key, year, value);
        }
      }
      revision.run(code, asOf, checked, origin);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  const seed = JSON.parse(
    readFileSync(new URL("./seed.json", import.meta.url), "utf8"),
  );
  for (const country of countries) {
    const existing = meta.get(country.code);
    if (
      seed.countries[country.code] &&
      (!existing || existing.as_of < seed.asOf)
    ) {
      save(
        country.code,
        seed.countries[country.code],
        seed.asOf,
        null,
        "snapshot",
      );
    }
  }
  function read(code) {
    const revision = meta.get(code);
    const series = Object.fromEntries(
      Object.keys(indicators).map((key) => [key, select.all(code, key)]),
    );
    return {
      series,
      source,
      asOf: revision?.as_of,
      checkedAt: revision?.checked,
      origin: revision?.origin,
    };
  }
  const pending = new Map();
  async function retrieve(code) {
    const ids = Object.values(indicators)
      .map((i) => i.code)
      .join(";");
    const url = new URL(
      `https://api.worldbank.org/v2/country/${code}/indicator/${ids}`,
    );
    const year = new Date().getUTCFullYear();
    url.search = new URLSearchParams({
      source: "2",
      date: `1990:${year}`,
      format: "json",
      per_page: "1000",
    });
    const response = await fetchData(url, {
      signal: AbortSignal.timeout(14000),
    });
    if (!response.ok) throw Error("World Bank HTTP " + response.status);
    const payload = await response.json();
    if (!Array.isArray(payload?.[1]) || Number(payload[0]?.pages) !== 1)
      throw Error("Unvollständige API-Antwort");
    const rows = payload[1].filter((r) => r.countryiso3code === code);
    const series = {};
    for (const [key, def] of Object.entries(indicators)) {
      const subset = rows.filter((r) => r.indicator?.id === def.code);
      if (!subset.length) throw Error("Unvollständige Indikatoren");
      series[key] = subset
        .filter((r) => Number.isFinite(r.value) && /^\d{4}$/.test(r.date))
        .map((r) => ({ year: Number(r.date), value: r.value }));
    }
    const now = new Date().toISOString();
    const date = payload[0].lastupdated || now.slice(0, 10);
    if (date >= (meta.get(code)?.as_of ?? ""))
      save(code, series, date, now, "api");
    else
      db.prepare("UPDATE revisions SET checked=? WHERE country=?").run(
        now,
        code,
      );
  }
  async function refresh(code) {
    const previous = meta.get(code);
    if (
      previous?.checked &&
      Date.now() - Date.parse(previous.checked) < 86400000
    )
      return;
    if (!pending.has(code))
      pending.set(
        code,
        retrieve(code).finally(() => pending.delete(code)),
      );
    await pending.get(code);
  }
  return { read, refresh, close: () => db.close() };
}
export const defaultDirectory = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "data",
);
