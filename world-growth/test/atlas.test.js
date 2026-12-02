import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { countries } from "../server/countries.js";
import { openStore, indicators } from "../server/statistics.js";
import { forecast, horizons } from "../server/forecast.js";
import { createApp } from "../server/server.js";

test("All study countries have matching geometry and timestamped source data", () => {
  const seed = JSON.parse(
    readFileSync(new URL("../server/seed.json", import.meta.url)),
  );
  const geo = JSON.parse(
    readFileSync(
      new URL("../public/assets/geo/countries.geojson", import.meta.url),
    ),
  );
  assert.equal(new Set(countries.map((c) => c.code)).size, 45);
  for (const c of countries) {
    assert.ok(
      geo.features.some((f) => f.properties.code === c.code),
      c.code,
    );
    const series = seed.countries[c.code];
    for (const key of Object.keys(indicators)) {
      assert.ok(Array.isArray(series[key]));
      series[key].forEach((p, i) =>
        assert.ok(
          Number.isFinite(p.value) && (!i || p.year > series[key][i - 1].year),
        ),
      );
    }
    for (const h of horizons) {
      const f = forecast(series.gdpGrowth, h);
      if (!f.available) {
        assert.ok(f.reason);
        continue;
      }
      assert.equal(f.points.length, h);
      assert.equal(f.points.at(-1).year, series.gdpGrowth.at(-1).year + h);
      for (const p of f.points)
        assert.ok(
          Number.isFinite(p.value) &&
            (p.low === null || (p.low <= p.value && p.high >= p.value)),
        );
    }
  }
});

test("Gaps and a short final run prevent extrapolation; zeros are observations", () => {
  const history = Array.from({ length: 22 }, (_, i) => ({
    year: 1990 + i,
    value: 0,
  }));
  assert.equal(forecast(history, 3).points[2].value, 0);
  assert.equal(
    forecast([...history, { year: 2025, value: 0 }], 1).available,
    false,
  );
  assert.equal(forecast([], 10).available, false);
  assert.throws(() => forecast(history, 2), RangeError);
});

test("Local API, allowed horizons and cached fallback during network failure", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "nocterra-test-"));
  const store = openStore(dir, async () => {
    throw Error("offline");
  });
  const server = createApp(store).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await new Promise((r) => server.close(r));
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const request = (path, options) =>
    fetch("http://127.0.0.1:" + server.address().port + path, options);
  assert.match(await (await request("/")).text(), /Wirtschaftsatlas/);
  assert.equal(
    (await (await request("/api/countries")).json()).countries.length,
    45,
  );
  assert.equal(
    (
      await (
        await request("/api/countries?search=" + encodeURIComponent("Непал"))
      ).json()
    ).countries[0].code,
    "NPL",
  );
  assert.equal((await request("/api/countries/CHE/summary")).status, 404);
  assert.equal(
    (await request("/api/countries/AGO/forecast?years=2")).status,
    400,
  );
  assert.equal(
    (await (await request("/api/countries/AGO/forecast?years=10")).json())
      .points.length,
    10,
  );
  const before = await (await request("/api/countries/AGO/summary")).json();
  assert.equal(
    (await request("/api/countries/AGO/refresh", { method: "POST" })).status,
    503,
  );
  assert.deepEqual(
    (await (await request("/api/countries/AGO/summary")).json()).series,
    before.series,
  );
});

test("Concurrent updates share a fetch, a zero replaces old data and persists after restart", async () => {
  let calls = 0;
  const dir = mkdtempSync(join(tmpdir(), "nocterra-update-"));
  let store = openStore(dir, async () => {
    calls++;
    return new Response(
      JSON.stringify([
        { pages: 1, lastupdated: "2099-01-01" },
        Object.values(indicators).map((i) => ({
          countryiso3code: "AGO",
          indicator: { id: i.code },
          value: 0,
          date: "2025",
        })),
      ]),
    );
  });
  try {
    await Promise.all([store.refresh("AGO"), store.refresh("AGO")]);
    await store.refresh("AGO");
    assert.equal(calls, 1);
    store.close();
    store = openStore(dir);
    assert.deepEqual(
      store.read("AGO").series.gdpGrowth.map((p) => ({ ...p })),
      [{ year: 2025, value: 0 }],
    );
    assert.equal(store.read("AGO").origin, "api");
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
