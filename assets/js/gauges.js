import { el } from "./dom.js";

// 市場恐慌指數與台幣匯率 block: VIX / VIXTWN half-circle gauges + USD/TWD bar.
// Brief fields: vix, vixtwn, twd = { value, change?, changePct?, prev?, asOf?, sample?, note? }.
// A bare number is read as { value }. Missing / non-numeric data renders "--" with the needle at the far left.

const SCALE_MIN = 10;
const SCALE_MAX = 40;
const SVG_NS = "http://www.w3.org/2000/svg";
const CX = 100;
const CY = 100;
const R = 78;

// Status bands: each ends at `max` (inclusive). Order matters.
export const VIX_BANDS = [
  { key: "low", max: 15, exclusive: true, label: "過低（市場平靜）" },
  { key: "normal", max: 20, label: "正常" },
  { key: "high", max: 30, label: "偏高（警戒）" },
  { key: "extreme", max: Infinity, label: "過高（恐慌）" },
];

export function toNumber(value) {
  if (value == null) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const text = value.replace(/[,\s%＋+]/g, "");
  if (!text || /^[-—–－]+$/.test(text)) return null;
  const n = Number(text.replace(/[−－]/g, "-"));
  return Number.isFinite(n) ? n : null;
}

export function normalizeGauge(raw) {
  const source = raw != null && typeof raw === "object" && !Array.isArray(raw) ? raw : { value: raw };
  const value = toNumber(source.value);
  let prev = toNumber(source.prev);
  let change = toNumber(source.change);
  if (value == null) return { value: null, change: null, changePct: null, sample: false };
  if (change == null && prev != null) change = value - prev;
  if (prev == null && change != null) prev = value - change;
  let changePct = toNumber(source.changePct);
  if (changePct == null && change != null && prev != null && prev !== 0) changePct = (change / prev) * 100;
  return {
    value,
    change,
    changePct,
    sample: source.sample === true,
    asOf: typeof source.asOf === "string" ? source.asOf.trim() : "",
    note: typeof source.note === "string" ? source.note.trim() : "",
  };
}

export function vixStatus(value) {
  if (value == null) return { key: "none", label: "--" };
  for (const band of VIX_BANDS) {
    if (band.exclusive ? value < band.max : value <= band.max) return { key: band.key, label: band.label };
  }
  return { key: "extreme", label: VIX_BANDS[3].label };
}

// 10 -> 0deg (far left), 40 -> 180deg (far right); out of range / missing clamps; missing = 0.
export function needleAngle(value) {
  if (value == null) return 0;
  const t = Math.min(1, Math.max(0, (value - SCALE_MIN) / (SCALE_MAX - SCALE_MIN)));
  return t * 180;
}

function pointAt(angle, radius) {
  const rad = (angle * Math.PI) / 180;
  return [CX - radius * Math.cos(rad), CY - radius * Math.sin(rad)];
}
const fx = (n) => n.toFixed(2);

function svgEl(tag, attrs = {}, text) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (text != null) node.textContent = text;
  return node;
}

function angleOf(value) {
  return needleAngle(value);
}

function arcPath(a1, a2) {
  const [x1, y1] = pointAt(a1, R);
  const [x2, y2] = pointAt(a2, R);
  return `M ${fx(x1)} ${fx(y1)} A ${R} ${R} 0 0 1 ${fx(x2)} ${fx(y2)}`;
}

export function buildGaugeSvg(gauge, title, status) {
  const angle = needleAngle(gauge.value);
  const svg = svgEl("svg", {
    class: "gauge-svg",
    viewBox: "0 0 200 116",
    role: "img",
    "aria-label":
      gauge.value == null
        ? `${title} 無資料`
        : `${title} ${gauge.value.toFixed(2)} ${status.label}，刻度 10 到 40，指針 ${Math.round(angle)} 度`,
  });
  const bands = [
    ["low", 10, 15],
    ["normal", 15, 20],
    ["high", 20, 30],
    ["extreme", 30, 40],
  ];
  for (const [key, from, to] of bands) {
    svg.append(svgEl("path", { class: `gauge-band gauge-band-${key}`, d: arcPath(angleOf(from), angleOf(to)), fill: "none" }));
  }
  for (const v of [15, 20, 30]) {
    const [x1, y1] = pointAt(angleOf(v), R - 10);
    const [x2, y2] = pointAt(angleOf(v), R + 10);
    svg.append(svgEl("line", { class: "gauge-gap", x1: fx(x1), y1: fx(y1), x2: fx(x2), y2: fx(y2) }));
  }
  for (const v of [15, 20, 30]) {
    const [x, y] = pointAt(angleOf(v), R + 17);
    svg.append(svgEl("text", { class: "gauge-tick", x: fx(x), y: fx(y + 3), "text-anchor": "middle" }, String(v)));
  }
  svg.append(svgEl("text", { class: "gauge-tick", x: "22", y: "113", "text-anchor": "middle" }, "10"));
  svg.append(svgEl("text", { class: "gauge-tick", x: "178", y: "113", "text-anchor": "middle" }, "40"));
  const needle = svgEl("g", { class: "gauge-needle", transform: `rotate(${angle.toFixed(1)} ${CX} ${CY})` });
  needle.append(svgEl("path", { class: "gauge-needle-shape", d: `M ${CX + 4} ${CY - 3.5} L ${CX - 68} ${CY} L ${CX + 4} ${CY + 3.5} Z` }));
  svg.append(needle);
  svg.append(svgEl("circle", { class: "gauge-hub", cx: CX, cy: CY, r: 6 }));
  return svg;
}

function signedFixed(n, digits = 2) {
  const s = Math.abs(n).toFixed(digits);
  if (n > 0) return `+${s}`;
  if (n < 0) return `-${s}`;
  return s;
}

function signClass(n) {
  if (n > 0) return "chg-up";
  if (n < 0) return "chg-down";
  return "chg-flat";
}

// USD/TWD: quote up = 貶 = green (chg-down); quote down = 升 = red (chg-up).
// VIX / VIXTWN still use signClass (red up, green down).
function twdSignClass(n) {
  if (n > 0) return "chg-down";
  if (n < 0) return "chg-up";
  return "chg-flat";
}

function changeText(gauge) {
  if (gauge.change == null) return null;
  const pct = gauge.changePct == null ? "" : `（${signedFixed(gauge.changePct)}%）`;
  return `${signedFixed(gauge.change)}${pct}`;
}

export function gaugeCard(raw, name, sub) {
  const gauge = normalizeGauge(raw);
  const status = vixStatus(gauge.value);
  const card = el("article", { className: "gauge-card", attrs: { "data-status": status.key } });
  const head = el("h3", { className: "gauge-title" });
  head.append(el("span", { className: "gauge-name", text: name }), el("span", { className: "gauge-sub", text: sub }));
  card.append(head);
  card.append(buildGaugeSvg(gauge, name, status));
  card.append(el("p", { className: "gauge-value", text: gauge.value == null ? "--" : gauge.value.toFixed(2) }));
  const change = el("p", { className: "gauge-change" });
  change.append(document.createTextNode("漲跌 "));
  const text = changeText(gauge);
  change.append(el("span", { className: text == null ? "gauge-none" : signClass(gauge.change), text: text == null ? "--" : text }));
  card.append(change);
  const stat = el("p", { className: "gauge-status" });
  stat.append(el("span", { className: "gauge-dot", attrs: { "aria-hidden": "true" } }), el("span", { text: status.label }));
  card.append(stat);
  return { card, gauge };
}

export function twdCard(raw) {
  const gauge = normalizeGauge(raw);
  const card = el("article", { className: "twd-card", attrs: { "data-dir": gauge.change == null ? "none" : gauge.change > 0 ? "weak" : gauge.change < 0 ? "strong" : "flat" } });
  const head = el("h3", { className: "gauge-title" });
  head.append(el("span", { className: "gauge-name", text: "台幣匯率" }), el("span", { className: "gauge-sub", text: "USD/TWD" }));
  card.append(head);
  const body = el("div", { className: "twd-body" });
  body.append(el("p", { className: "gauge-value twd-value", text: gauge.value == null ? "--" : gauge.value.toFixed(2) }));
  const dir = el("p", { className: "twd-dir" });
  if (gauge.change == null) {
    dir.append(el("span", { className: "gauge-none", text: "--" }));
  } else if (gauge.change === 0) {
    dir.append(el("span", { className: "chg-flat", text: "— 持平" }));
  } else {
    const fen = Math.abs(gauge.change) * 100;
    const fenText = (Math.round(fen * 10) / 10).toString();
    const pct = gauge.changePct == null ? "" : `（${signedFixed(gauge.changePct)}%）`;
    const weak = gauge.change > 0;
    dir.append(
      el("span", {
        className: twdSignClass(gauge.change),
        text: `${weak ? "▲ 貶" : "▼ 升"} ${fenText} 分${pct}`,
      }),
    );
  }
  body.append(dir);
  card.append(body);
  card.append(el("p", { className: "twd-note", text: "USD/TWD 數字變大＝台幣貶（綠）；變小＝台幣升（紅）；1 分 = 0.01 元。" }));
  return { card, gauge };
}

export function renderMarketGauges(brief) {
  const section = el("section", { className: "fearfx", attrs: { "aria-label": "市場恐慌指數與台幣匯率" } });
  const head = el("div", { className: "fearfx-head" });
  head.append(el("h2", { text: "市場恐慌指數與台幣匯率" }));
  section.append(head);
  const grid = el("div", { className: "fearfx-grid" });
  const vix = gaugeCard(brief && brief.vix, "VIX", "美股恐慌指數");
  const vixtwn = gaugeCard(brief && brief.vixtwn, "VIXTWN", "台灣波動率指數");
  const twd = twdCard(brief && brief.twd);
  grid.append(vix.card, vixtwn.card, twd.card);
  section.append(grid);
  if ([vix.gauge, vixtwn.gauge, twd.gauge].some((g) => g.sample)) {
    head.append(el("span", { className: "fearfx-sample", text: "範例數據・非真實行情" }));
  }
  return section;
}
