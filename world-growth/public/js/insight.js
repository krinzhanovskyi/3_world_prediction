// Compare the annual rates at the precision displayed in the chart.
const format = new Intl.NumberFormat("de-CH", {minimumFractionDigits: 1, maximumFractionDigits: 1});
const rounded = n => Number(n.toFixed(1)) || 0;
export function explainGrowth(history, scenario) {
  const base = history?.at(-1);
  if (!base || !scenario) return "";
  const end = scenario.points?.at(-1);
  if (!end && scenario.available !== false) return "";
  const rate = rounded(base.value);
  const observation = rate === 0
    ? `Das reale BIP blieb ${base.year} auf dem Vorjahresniveau.`
    : `Das reale BIP ${rate > 0 ? "stieg" : "sank"} ${base.year} gegenüber dem Vorjahr um ${format.format(Math.abs(rate))} %.`;
  if (!end) return observation + " Die Datenreihe ist für ein belastbares Szenario zu kurz.";
  const target = rounded(end.value);
  const prefix = ` Für ${end.year} ergibt das Modell `;
  if (target === rate) return observation + prefix + `dieselbe gerundete Jahresrate von ${format.format(target)} %.`;
  if (target === 0) return observation + prefix + "eine Jahresrate von rund 0 %. Die Wirtschaftsleistung würde dann etwa auf dem Niveau des Vorjahres liegen.";
  let interpretation;
  if (target > 0) interpretation = rate < 0 ? "wieder Wachstum" : rate === 0 ? "Wachstum" : target > rate ? "schnelleres Wachstum" : "weiteres, aber langsameres Wachstum";
  else interpretation = rate >= 0 ? "einen Rückgang der Wirtschaftsleistung" : target < rate ? "einen stärkeren Rückgang" : "einen schwächeren Rückgang";
  return observation + prefix + `${format.format(target)} % und damit ${interpretation}.`;
}
