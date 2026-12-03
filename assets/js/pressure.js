import { el } from "./dom.js";
import { toNumber } from "./gauges.js?v=20261203gauge1";

// 股市壓力點判讀與操作建議. Brief field `pressure`:
//   { current, support, resistance, snapshot_label?, custom_advice?, sample? }
// Hidden when support / resistance are missing, non-numeric, or support >= resistance.
// Missing `current` keeps the card (range only, "--" marker). Static brief: not a live quote.

export const PRESSURE_RULES = {
  breakout: { key: "breakout", tone: "up", label: "突破壓力（偏強）", advice: "短線動能轉強，觀察是否站穩壓力轉支撐；已有部位可續抱，空手者留意追高風險。" },
  breakdown: { key: "breakdown", tone: "down", label: "跌破支撐（偏弱）", advice: "下檔支撐失守，短線趨勢轉弱，建議嚴控風險、保留現金，避免急於抄底。" },
  nearResistance: { key: "near-resistance", tone: "mid", label: "逼近壓力（留意賣壓）", advice: "靠近上檔壓力區，容易出現獲利了結賣壓，建議暫緩追高，觀察量能是否放大。" },
  nearSupport: { key: "near-support", tone: "mid", label: "回測支撐（觀察防守）", advice: "逼近下檔支撐區，留意買盤承接力道，若止穩可分批留意佈局機會。" },
  range: { key: "range", tone: "flat", label: "區間整理", advice: "指數位於支撐與壓力中段，尚未明確表態，建議維持既有步調、觀望為主。" },
};

export function normalizePressure(raw) {
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) return null;
  const current = toNumber(raw.current);
  const support = toNumber(raw.support);
  const resistance = toNumber(raw.resistance);
  if (support == null || resistance == null || support >= resistance) return null;
  const text = (v) => (typeof v === "string" ? v.trim() : "");
  return {
    current,
    support,
    resistance,
    snapshot: text(raw.snapshot_label ?? raw.snapshotLabel),
    customAdvice: text(raw.custom_advice ?? raw.customAdvice),
    sample: raw.sample === true,
  };
}

// Priority: breakout > breakdown > within 1% of resistance > within 1% of support > range.
export function decidePressure(current, support, resistance) {
  if (current == null) return null;
  if (current > resistance) return PRESSURE_RULES.breakout;
  if (current < support) return PRESSURE_RULES.breakdown;
  if ((resistance - current) / resistance <= 0.01) return PRESSURE_RULES.nearResistance;
  if ((current - support) / support <= 0.01) return PRESSURE_RULES.nearSupport;
  return PRESSURE_RULES.range;
}

// 0..100 position of the dot on the range bar; outside the range it sticks to that end.
export function markerPercent(current, support, resistance) {
  if (current == null) return null;
  const t = (current - support) / (resistance - support);
  return Math.min(1, Math.max(0, t)) * 100;
}

function fmt(n) {
  return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function pct(n) {
  return `${Math.abs(n).toFixed(2)}%`;
}

function distanceText(current, support, resistance) {
  if (current == null) return "--";
  const parts = [];
  parts.push(current > resistance ? `高於壓力 ${pct(((current - resistance) / resistance) * 100)}` : `距壓力 ${pct(((resistance - current) / resistance) * 100)}`);
  parts.push(current < support ? `低於支撐 ${pct(((support - current) / support) * 100)}` : `距支撐 ${pct(((current - support) / support) * 100)}`);
  return parts.join("、");
}

export function renderPressureCard(brief) {
  const data = normalizePressure(brief && brief.pressure);
  if (!data) return null;
  const rule = decidePressure(data.current, data.support, data.resistance);
  const percent = markerPercent(data.current, data.support, data.resistance);
  const side = data.current == null ? "none" : data.current > data.resistance ? "above" : data.current < data.support ? "below" : "in";

  const section = el("section", { className: "pressure", attrs: { "aria-label": "股市壓力點判讀與操作建議", "data-state": rule ? rule.key : "none", "data-side": side } });
  const head = el("div", { className: "pressure-head" });
  const titleWrap = el("div", { className: "pressure-title" });
  titleWrap.append(el("h2", { text: "股市壓力點判讀與操作建議" }));
  if (data.snapshot) titleWrap.append(el("p", { className: "pressure-snapshot", text: data.snapshot }));
  head.append(titleWrap);
  if (data.sample) head.append(el("span", { className: "fearfx-sample", text: "範例數據・非真實行情" }));
  section.append(head);

  const status = el("p", { className: "pressure-status" });
  status.append(el("span", { className: `press-tag press-${rule ? rule.tone : "flat"}`, text: rule ? rule.label : "--" }));
  section.append(status);

  const range = el("div", { className: "range" });
  const bubbleRow = el("div", { className: "range-bubble-row" });
  if (percent != null) {
    const bubble = el("span", { className: "range-bubble", attrs: { style: `--p:${percent.toFixed(2)}` } });
    bubble.append(el("span", { className: "range-bubble-name", text: "目前（Current）" }), el("strong", { className: "range-bubble-num", text: fmt(data.current) }));
    bubbleRow.append(bubble);
  } else {
    const bubble = el("span", { className: "range-bubble", attrs: { style: "--p:0" } });
    bubble.append(el("span", { className: "range-bubble-name", text: "目前（Current）" }), el("strong", { className: "range-bubble-num", text: "--" }));
    bubbleRow.append(bubble);
  }
  range.append(bubbleRow);
  const track = el("div", { className: "range-track-wrap" });
  const track0 = el("div", { className: "range-track" });
  track.append(track0);
  if (percent != null) track.append(el("span", { className: "range-dot", attrs: { style: `--p:${percent.toFixed(2)}`, "aria-hidden": "true" } }));
  range.append(track);
  const ends = el("div", { className: "range-ends" });
  const left = el("span", { className: "range-end range-end-left" });
  left.append(el("span", { className: "range-end-name", text: "支撐位（Support）" }), el("strong", { text: fmt(data.support) }));
  const right = el("span", { className: "range-end range-end-right" });
  right.append(el("span", { className: "range-end-name", text: "壓力位（Resistance）" }), el("strong", { text: fmt(data.resistance) }));
  ends.append(left, right);
  range.append(ends);
  section.append(range);

  section.append(el("p", { className: "pressure-distance", text: distanceText(data.current, data.support, data.resistance) }));

  const adviceText = data.customAdvice || (rule ? rule.advice : "");
  if (adviceText) {
    section.append(el("p", { className: `pressure-advice press-advice-${rule ? rule.tone : "flat"}`, text: adviceText }));
  }
  section.append(el("p", { className: "pressure-foot", text: "*以上點位與建議僅供參考，非投資建議" }));
  return section;
}
