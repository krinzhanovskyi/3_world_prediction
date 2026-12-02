import express from "express";
import { countries } from "./data/countries.js";

const app = express();
const port = 3000;

app.use(express.json());

const indicators = {
  population: {
    code: "SP.POP.TOTL",
    unit: "Personen",
  },
  gdp: {
    code: "NY.GDP.MKTP.CD",
    unit: "aktuelle USD",
  },
  gdpGrowth: {
    code: "NY.GDP.MKTP.KD.ZG",
    unit: "%",
  },
  electricity: {
    code: "EG.ELC.ACCS.ZS",
    unit: "%",
  },
};

async function fetchLatestIndicator(countryCode, indicator) {
  const url = new URL(
    `https://api.worldbank.org/v2/country/${countryCode}` +
      `/indicator/${indicator.code}`,
  );

  url.searchParams.set("format", "json");
  url.searchParams.set("mrnev", "1");

  const response = await fetch(url, {
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new Error(`World Bank HTTP ${response.status}`);
  }

  const payload = await response.json();

  if (!Array.isArray(payload) || !Array.isArray(payload[1])) {
    throw new Error("Unerwartete Antwort der Weltbank");
  }

  const observation = payload[1].find((item) => Number.isFinite(item.value));

  return {
    status: observation ? "available" : "no_data",
    value: observation?.value ?? null,
    year: observation ? Number(observation.date) : null,
    unit: indicator.unit,
    indicator: indicator.code,
    source: "World Bank",
    sourceUrl: url.toString(),
    retrievedAt: new Date().toISOString(),
  };
}

app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

app.get("/api/countries", (req, res) => {
  const query = String(req.query.search ?? "")
    .trim()
    .toLocaleLowerCase("de-CH");

  const result = countries.filter((country) =>
    country.name.toLocaleLowerCase("de-CH").includes(query),
  );

  res.json({ countries: result });
});

app.get("/api/countries/:code/summary", async (req, res) => {
  const code = req.params.code.toUpperCase();

  const country = countries.find((item) => item.code === code);

  if (!country) {
    return res.status(404).json({
      error: "Das Land gehört nicht zu den untersuchten Ländern",
    });
  }

  const entries = Object.entries(indicators);

  const results = await Promise.allSettled(
    entries.map(([, indicator]) => fetchLatestIndicator(code, indicator)),
  );

  const data = Object.fromEntries(
    results.map((result, index) => {
      const [key, indicator] = entries[index];

      if (result.status === "fulfilled") {
        return [key, result.value];
      }

      console.error(code, key, result.reason.message);

      return [
        key,
        {
          status: "unavailable",
          value: null,
          year: null,
          unit: indicator.unit,
          indicator: indicator.code,
          source: "World Bank",
          error: "Die Kennzahl konnte nicht geladen werden",
        },
      ];
    }),
  );

  const allFailed = results.every((result) => result.status === "rejected");

  res.status(allFailed ? 502 : 200).json({
    country,
    data,
  });
});

app.listen(port, () => {
  console.log(`Server: http://localhost:${port}`);
});
