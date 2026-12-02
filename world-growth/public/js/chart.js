const ns = "http://www.w3.org/2000/svg";
const decimal = new Intl.NumberFormat("de-CH", {
  maximumFractionDigits: 1,
  minimumFractionDigits: 1,
});
function svgNode(parent, tag, attributes, text) {
  const node = document.createElementNS(ns, tag);
  for (const [k, v] of Object.entries(attributes)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  parent.append(node);
  return node;
}
export function drawChart(container, history, result) {
  container.replaceChildren();
  if (!history.length) {
    container.textContent = "Keine historischen Wachstumsraten vorhanden.";
    return;
  }
  const w = Math.max(235, container.clientWidth),
    h = 202;
  const left = 47,
    right = w - 16,
    top = 20,
    bottom = h - 28;
  const points = result?.points ?? [],
    base = history.at(-1).year;
  const from = Math.max(history[0].year, base - 15),
    to = points.at(-1)?.year ?? base;
  const observed = history.filter((p) => p.year >= from);
  const values = [
    0,
    ...observed.map((p) => p.value),
    ...points.flatMap((p) => [p.value, p.low, p.high].filter(Number.isFinite)),
  ];
  const min = Math.min(...values),
    max = Math.max(...values),
    range = Math.max(2, max - min);
  const step = 10 ** Math.floor(Math.log10(range / 3));
  const gap =
    [1, 2, 2.5, 5, 10].map((x) => x * step).find((x) => x >= range / 4) ??
    step * 10;
  const low = Math.floor(min / gap) * gap,
    high = Math.max(low + gap, Math.ceil(max / gap) * gap);
  const x = (year) =>
    left + ((year - from) / Math.max(1, to - from)) * (right - left);
  const y = (value) => bottom - ((value - low) / (high - low)) * (bottom - top);
  const svg = svgNode(container, "svg", {
    class: "plot",
    viewBox: `0 0 ${w} ${h}`,
    role: "img",
    "aria-label": `Jährliches reales BIP-Wachstum von ${from} bis ${to}. Alle Zahlen stehen unter Jahreswerte.`,
  });
  for (let v = low; v <= high + 0.000001; v += gap) {
    svgNode(svg, "line", {
      x1: left,
      x2: right,
      y1: y(v),
      y2: y(v),
      stroke: "var(--border)",
      "stroke-dasharray": Math.abs(v) < 0.0001 ? "" : "3 5",
    });
    svgNode(
      svg,
      "text",
      { x: left - 7, y: y(v) + 4, "text-anchor": "end" },
      new Intl.NumberFormat("de-CH", { maximumFractionDigits: 1 }).format(v) +
        "%",
    );
  }
  const count = Math.max(2, Math.min(6, Math.floor((w - 50) / 60)));
  const years = new Set(
    Array.from({ length: count }, (_, i) =>
      Math.round(from + ((to - from) * i) / (count - 1)),
    ),
  );
  for (const year of years)
    svgNode(
      svg,
      "text",
      { x: x(year), y: h - 7, "text-anchor": "middle" },
      year,
    );
  const band = points.filter((p) => p.low !== null);
  if (band.length) {
    const anchor = observed.at(-1);
    const outline = [
      [anchor.year, anchor.value],
      ...band.map((p) => [p.year, p.high]),
      ...band
        .slice()
        .reverse()
        .map((p) => [p.year, p.low]),
    ];
    svgNode(svg, "polygon", {
      points: outline.map(([a, b]) => x(a) + "," + y(b)).join(" "),
      fill: "var(--accent)",
      opacity: 0.14,
    });
  }
  function line(data, colour, dashed) {
    const path = data
      .map(
        (p, i) =>
          (!i || p.year !== data[i - 1].year + 1 ? "M" : "L") +
          x(p.year) +
          "," +
          y(p.value),
      )
      .join(" ");
    svgNode(svg, "path", {
      d: path,
      fill: "none",
      stroke: colour,
      "stroke-width": 2.5,
      "stroke-linejoin": "round",
      "stroke-dasharray": dashed ? "6 5" : "",
    });
    for (const p of data) {
      const point = svgNode(svg, "circle", {
        cx: x(p.year),
        cy: y(p.value),
        r: dashed ? 2.8 : 2.2,
        fill: colour,
      });
      svgNode(
        point,
        "title",
        {},
        p.year + " · " + decimal.format(p.value) + " %",
      );
    }
  }
  line(observed, "var(--chart)", false);
  if (points.length) line([observed.at(-1), ...points], "var(--accent)", true);
}
export function drawTable(container, history, result) {
  const table = document.createElement("table");
  const header = table.createTHead().insertRow();
  for (const name of ["Jahr", "Wachstum", "Datenart"]) {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = name;
    header.append(th);
  }
  const body = table.createTBody();
  for (const [items, type] of [
    [result?.points ?? [], "Prognose"],
    [history, "Beobachtet"],
  ]) {
    for (const p of items.slice().reverse()) {
      const row = body.insertRow();
      for (const value of [p.year, decimal.format(p.value) + " %", type])
        row.insertCell().textContent = value;
    }
  }
  container.replaceChildren(table);
}
