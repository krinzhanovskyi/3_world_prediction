// Negative GDP growth is valid. Gaps break a training series.
export const horizons = [1, 3, 5, 10];
const mean = (values) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;
const models = {
  last(values) {
    return () => values.at(-1);
  },
  average(values) {
    return () => mean(values.slice(-5));
  },
  ar(values) {
    // Fit a regularised AR(1) to at most 20 years. A bounded coefficient
    // keeps long simulations stable even after a one-off shock.
    const window = values.slice(-20);
    const x = window.slice(0, -1),
      y = window.slice(1);
    const mx = mean(x),
      my = mean(y);
    const covariance = x.reduce((a, v, i) => a + (v - mx) * (y[i] - my), 0);
    const variance = x.reduce((a, v) => a + (v - mx) ** 2, 0);
    const beta = Math.max(-0.95, Math.min(0.95, covariance / (variance + 5)));
    return (h) => {
      let prediction = values.at(-1);
      for (let i = 0; i < h; i++) prediction = my + beta * (prediction - mx);
      return prediction;
    };
  },
};
export const modelNames = {
  last: "Letzter Jahreswert",
  average: "Fünfjahresmittel",
  ar: "Autoregression (AR-1)",
};
function recentSegment(history) {
  let start = history.length - 1;
  while (start > 0 && history[start].year === history[start - 1].year + 1)
    start--;
  return history.slice(Math.max(0, start));
}
function errors(values, horizon, originStart, originEnd, model) {
  const result = [];
  for (let origin = originStart; origin <= originEnd; origin++) {
    const actual = values[origin + horizon - 1];
    const prediction = models[model](values.slice(0, origin))(horizon);
    result.push(actual - prediction);
  }
  return result;
}
export function forecast(history, horizon) {
  if (!horizons.includes(horizon)) throw new RangeError("Ungültiger Horizont.");
  const segment = recentSegment(history);
  const values = segment.map((p) => p.value);
  const baseYear = segment.at(-1)?.year ?? null;
  if (values.length < 8)
    return {
      available: false,
      baseYear,
      reason:
        "Mindestens acht aufeinanderfolgende Beobachtungen werden benötigt.",
    };
  // Choose using only targets available before the first evaluation origin.
  const lastOrigin = values.length - horizon;
  const holdoutStart = lastOrigin - 4;
  const tuneEnd = holdoutStart - horizon;
  let chosen = "average";
  if (tuneEnd >= 10) {
    const scores = Object.keys(models).map((model) => ({
      model,
      mae: mean(errors(values, horizon, 8, tuneEnd, model).map(Math.abs)),
    }));
    scores.sort((a, b) => a.mae - b.mae);
    chosen = scores[0].model;
  }
  const evalStart = Math.max(8, holdoutStart);
  const residuals = errors(values, horizon, evalStart, lastOrigin, chosen);
  const baseline = errors(values, horizon, evalStart, lastOrigin, "last");
  const fit = models[chosen](values);
  const points = Array.from({ length: horizon }, (_, i) => {
    const step = i + 1;
    const value = fit(step);
    const absErrors = errors(
      values,
      step,
      evalStart,
      values.length - step,
      chosen,
    )
      .map(Math.abs)
      .sort((a, b) => a - b);
    // An empirical historical spread, with no claimed probability coverage.
    const width =
      absErrors.length >= 5
        ? absErrors[Math.ceil(absErrors.length * 0.8) - 1]
        : null;
    return {
      year: baseYear + step,
      value,
      low: width === null ? null : value - width,
      high: width === null ? null : value + width,
    };
  });
  return {
    available: true,
    baseYear,
    horizon,
    points,
    model: modelNames[chosen],
    trainedFrom: segment[0].year,
    trainedTo: baseYear,
    n: values.length,
    backtest: {
      count: residuals.length,
      mae: residuals.length ? mean(residuals.map(Math.abs)) : null,
      baselineMae: baseline.length ? mean(baseline.map(Math.abs)) : null,
    },
  };
}
