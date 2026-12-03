import { el } from "./dom.js";

// 大盤與追蹤股－量能趨勢比較. Brief field `volume`:
// {
//   sample?: true, asOf?: "snapshot label",
//   index:  { name?, changePct?, vol_today, vol_ma5, vol_ma20, vol_last5: [5 numbers], unit? },   // unit default 億元
//   stocks: [ { code?, name, changePct?, vol_today, vol_ma5, vol_ma20, vol_last5, unit? }, ... ]   // unit default 張 (or 億元)
// }
// Hidden when `volume` is missing / not an object / has neither index nor stocks.
// A present row with missing or non-numeric fields renders `--` in that cell and never breaks layout.
// Static snapshot (08:50 / 20:30), not live.

const SVG_NS = "http://www.w3.org/2000/svg";

export const VOLUME_MULTIPLE_RULES = [
  { key: "surge", min: 1.5, label: "放量", note: "偏強／資金進駐" },
  { key: "mild", min: 0.8, label: "溫和", note: "量能正常" },
  { key: "thin", min: -Infinity, label: "量縮", note: "觀望" },
];

export const VOLUME_TREND_LABELS = {
  up: "升溫趨勢 ▲",
  down: "退潮整理 ▼",
  flat: "橫盤觀望",
};

export function num(value) {
  if (value == null || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const text = value.replace(/[,\s%＋+]/g, "").replace(/[−－]/g, "-");
  if (!text || /^-+$/.test(text)) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

export function last5Of(raw) {
  if (!Array.isArray(raw)) return { values: [], complete: false };
  const values = raw.map(num);
  const complete = values.length === 5 && values.every((v) => v != null);
  return { values, complete };
}

// vol_today / vol_ma20, rounded to 2 decimals so the displayed "x" and its tag always agree.
export function volumeMultiple(today, ma20) {
  if (today == null || ma20 == null || ma20 <= 0) return null;
  return Math.round((today / ma20) * 100) / 100;
}

export function multipleRule(multiple) {
  if (multiple == null) return null;
  return VOLUME_MULTIPLE_RULES.find((rule) => multiple >= rule.min) || null;
}

// ma5 vs ma20: > +5% and last5 rising (last5[4] > last5[0], needs 5 numeric points) => up;
// < -5% => down; within ±5% or ma5 higher but last5 not rising / incomplete => flat.
export function trendOf(ma5, ma20, last5) {
  if (ma5 == null || ma20 == null || ma20 <= 0) return null;
  const diff = (ma5 - ma20) / ma20;
  if (diff < -0.05) return { key: "down", label: VOLUME_TREND_LABELS.down, diff };
  if (diff > 0.05) {
    const rising = last5 && last5.complete && last5.values[4] > last5.values[0];
    if (rising) return { key: "up", label: VOLUME_TREND_LABELS.up, diff };
  }
  return { key: "flat", label: VOLUME_TREND_LABELS.flat, diff };
}

function formatVolume(value, unit) {
  if (value == null) return null;
  const isMoney = /億/.test(unit);
  const digits = isMoney ? 2 : 0;
  return value.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: digits });
}

function signedPct(value) {
  const s = `${Math.abs(value).toFixed(2)}%`;
  if (value > 0) return `+${s}`;
  if (value < 0) return `-${s}`;
  return s;
}

export function normalizeRow(raw, defaults) {
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) return null;
  const text = (v) => (typeof v === "string" ? v.trim() : "");
  const unit = text(raw.unit) || defaults.unit;
  const last5 = last5Of(raw.vol_last5);
  const today = num(raw.vol_today);
  const ma5 = num(raw.vol_ma5);
  const ma20 = num(raw.vol_ma20);
  const multiple = volumeMultiple(today, ma20);
  return {
    name: text(raw.name) || defaults.name || "--",
    code: text(raw.code),
    changePct: num(raw.changePct),
    unit,
    today,
    ma5,
    ma20,
    last5,
    multiple,
    rule: multipleRule(multiple),
    trend: trendOf(ma5, ma20, last5),
  };
}

export function normalizeVolume(raw) {
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) return null;
  const index = normalizeRow(raw.index, { name: "加權指數", unit: "億元" });
  const stocks = (Array.isArray(raw.stocks) ? raw.stocks : []).map((s) => normalizeRow(s, { name: "--", unit: "張" })).filter(Boolean);
  if (!index && !stocks.length) return null;
  return {
    index,
    stocks,
    sample: raw.sample === true,
    asOf: typeof raw.asOf === "string" ? raw.asOf.trim() : "",
  };
}

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

// 5 bars scaled from 0 (max = full height) so a single spike reads as a spike; the last bar = today.
export function buildSparkline(last5, name, unit) {
  const { values, complete } = last5;
  if (!complete) return null;
  const max = Math.max(...values, 0);
  const W = 64;
  const H = 26;
  const bar = 9;
  const gap = 4.75;
  const svg = svgEl("svg", {
    class: "vol-spark-svg",
    viewBox: `0 0 ${W} ${H}`,
    role: "img",
    "aria-label": `${name} 近 5 日成交量（舊到新，最後一根為今日）：${values.map((v) => formatVolume(v, unit)).join("、")}`,
  });
  svg.append(svgEl("line", { class: "vol-spark-base", x1: 0, y1: H - 0.5, x2: W, y2: H - 0.5 }));
  values.forEach((v, i) => {
    const h = max > 0 ? Math.max(1.5, (Math.max(v, 0) / max) * (H - 3)) : 1.5;
    svg.append(
      svgEl("rect", {
        class: i === 4 ? "vol-spark-bar vol-spark-today" : "vol-spark-bar",
        x: (i * (bar + gap)).toFixed(2),
        y: (H - 1 - h).toFixed(2),
        width: bar,
        height: h.toFixed(2),
        rx: 1.5,
      }),
    );
  });
  return svg;
}

function cell(className, label) {
  const node = el("div", { className });
  node.append(el("span", { className: "vol-label", text: label }));
  return node;
}

function buildRow(row, isIndex) {
  const wrap = el("div", { className: isIndex ? "vol-row vol-row-index" : "vol-row", attrs: { role: "row" } });

  const name = cell("vol-name", "名稱／漲跌");
  const nameLine = el("span", { className: "vol-name-line" });
  nameLine.append(el("strong", { className: "vol-name-text", text: row.name }));
  if (row.code) nameLine.append(el("span", { className: "vol-code", text: row.code }));
  if (isIndex) nameLine.append(el("span", { className: "vol-badge-index", text: "大盤" }));
  name.append(nameLine);
  name.append(
    row.changePct == null
      ? el("span", { className: "vol-chg chg-flat", text: "--" })
      : el("span", { className: `vol-chg ${row.changePct > 0 ? "chg-up" : row.changePct < 0 ? "chg-down" : "chg-flat"}`, text: signedPct(row.changePct) }),
  );
  wrap.append(name);

  const today = cell("vol-today", "今日量");
  const todayText = formatVolume(row.today, row.unit);
  const todayLine = el("span", { className: "vol-today-line" });
  todayLine.append(el("span", { className: todayText == null ? "vol-num vol-none" : "vol-num", text: todayText == null ? "--" : todayText }));
  if (todayText != null) todayLine.append(el("span", { className: "vol-unit", text: row.unit }));
  today.append(todayLine);
  wrap.append(today);

  const mult = cell("vol-mult", "相對月均量");
  const multLine = el("span", { className: "vol-mult-line" });
  if (row.multiple == null) {
    multLine.append(el("span", { className: "vol-x vol-none", text: "--" }));
  } else {
    multLine.append(el("span", { className: "vol-x", text: `${row.multiple.toFixed(2)}x` }));
    multLine.append(el("span", { className: `vol-tag vol-tag-${row.rule.key}`, text: row.rule.label, attrs: { title: row.rule.note } }));
  }
  mult.append(multLine);
  wrap.append(mult);

  const spark = cell("vol-spark", "近 5 日量");
  const svg = buildSparkline(row.last5, row.name, row.unit);
  if (svg) spark.append(svg);
  else spark.append(el("span", { className: "vol-none", text: "--" }));
  wrap.append(spark);

  const trend = cell("vol-trend", "趨勢");
  if (row.trend) trend.append(el("span", { className: `vol-trend-tag vol-trend-${row.trend.key}`, text: row.trend.label }));
  else trend.append(el("span", { className: "vol-none", text: "--" }));
  wrap.append(trend);
  return wrap;
}

export function renderVolumeCard(brief) {
  const data = normalizeVolume(brief && brief.volume);
  if (!data) return null;
  const section = el("section", { className: "volcmp", attrs: { "aria-label": "大盤與追蹤股－量能趨勢比較" } });
  const head = el("div", { className: "volcmp-head" });
  const titleWrap = el("div", { className: "volcmp-title" });
  titleWrap.append(el("h2", { text: "大盤與追蹤股－量能趨勢比較" }));
  titleWrap.append(
    el("p", {
      className: "volcmp-sub",
      text: data.asOf || "以當日早晚報快照為準，非即時成交量；倍數＝今日量 ÷ 20 日均量",
    }),
  );
  head.append(titleWrap);
  if (data.sample) head.append(el("span", { className: "fearfx-sample", text: "範例數據・非真實行情" }));
  section.append(head);

  const table = el("div", { className: "vol-table", attrs: { role: "table" } });
  const header = el("div", { className: "vol-row vol-row-head", attrs: { role: "row", "aria-hidden": "true" } });
  for (const [cls, text] of [["vol-name", "名稱／漲跌"], ["vol-today", "今日量"], ["vol-mult", "相對月均量"], ["vol-spark", "近 5 日量"], ["vol-trend", "趨勢"]]) {
    header.append(el("div", { className: cls, text }));
  }
  table.append(header);
  if (data.index) table.append(buildRow(data.index, true));
  for (const stock of data.stocks) table.append(buildRow(stock, false));
  section.append(table);

  section.append(
    el("p", {
      className: "volcmp-foot",
      text: "放量 ≥1.5x（偏強／資金進駐）；溫和 0.8x～1.49x（量能正常）；量縮 低於 0.8x（觀望）。趨勢＝5 日均量對 20 日均量：高於 5% 且近 5 日量遞增＝升溫，低於 5%＝退潮，±5% 內或未遞增＝橫盤。*僅供參考，非投資建議",
    }),
  );
  return section;
}
