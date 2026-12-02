import express from "express";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { countries, normalise } from "./countries.js";
import { openStore, defaultDirectory, indicators } from "./statistics.js";
import { forecast, horizons } from "./forecast.js";

export function createApp(store) {
  const app = express();
  app.disable("x-powered-by");
  app.use(
    express.static(fileURLToPath(new URL("../public/", import.meta.url))),
  );
  app.use(
    "/vendor/three",
    express.static(
      fileURLToPath(new URL("../node_modules/three/build/", import.meta.url)),
    ),
  );
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  app.get("/api/countries", (req, res) => {
    const query = normalise(String(req.query.search ?? ""));
    res.json({
      countries: countries.filter((c) =>
        normalise([c.name, c.ru, c.code].join(" ")).includes(query),
      ),
    });
  });
  app.param("code", (req, res, next, code) => {
    req.country = countries.find((c) => c.code === code.toUpperCase());
    if (!req.country)
      return res
        .status(404)
        .json({ error: "Dieses Land gehört nicht zur Auswahl." });
    next();
  });
  app.get("/api/countries/:code/summary", (req, res) => {
    const snapshot = store.read(req.country.code);
    const data = Object.fromEntries(
      Object.entries(indicators).map(([key, definition]) => {
        const point = snapshot.series[key].at(-1);
        return [
          key,
          {
            ...definition,
            indicator: definition.code,
            source: "World Bank",
            sourceUrl: `https://api.worldbank.org/v2/country/${req.country.code}/indicator/${definition.code}?source=2&format=json`,
            status: point ? "available" : "no_data",
            value: point?.value ?? null,
            year: point?.year ?? null,
            retrievedAt: snapshot.checkedAt,
          },
        ];
      }),
    );
    res.json({ country: req.country, data, ...snapshot });
  });
  app.post("/api/countries/:code/refresh", async (req, res) => {
    try {
      await store.refresh(req.country.code);
      res.json({ ok: true });
    } catch {
      res
        .status(503)
        .json({
          error:
            "Die Weltbank ist gerade nicht erreichbar. Die gespeicherte Ausgabe bleibt verfügbar.",
        });
    }
  });
  app.get("/api/countries/:code/forecast", (req, res) => {
    const years = Number(req.query.years ?? 3);
    if (!horizons.includes(years))
      return res
        .status(400)
        .json({ error: "Erlaubt sind 1, 3, 5 oder 10 Jahre." });
    const result = forecast(
      store.read(req.country.code).series.gdpGrowth,
      years,
    );
    res.json({ country: req.country.code, ...result });
  });
  return app;
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const store = openStore(process.env.ATLAS_DATA_DIR || defaultDirectory);
  const option = (name) => {
    const i = process.argv.indexOf(name);
    return i < 0 ? undefined : process.argv[i + 1];
  };
  const port = Number(option("--port") || process.env.PORT || 3000);
  const host = option("--host") || "127.0.0.1";
  const server = createApp(store).listen(port, host, () =>
    console.log(`Nocterra: http://localhost:${port}`),
  );
  server.on("error", (error) => {
    console.error(error.message);
    store.close();
    process.exitCode = 1;
  });
}
