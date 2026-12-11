import { el, prefersReducedMotion } from "./dom.js";
import {
  contains,
  directionLabel,
  shortLampLabel,
  flagKind,
  formatDateLong,
  normalizeQuery,
  sectionId,
  splitChanges,
} from "./format.js";
import { TEAM_LINKS } from "./links.js";
import { GLOSSARY, gloss, splitGloss } from "./gloss.js";
import { OPS, TABLES } from "./tables.js";
import { renderMarketGauges } from "./gauges.js?v=20261203gauge1";
import { renderPressureCard } from "./pressure.js?v=20261203gauge1";
import { renderVolumeCard } from "./volume.js?v=20261203vol1";
import { NEWS, ledeHeading, ledeBody, ledeDetails } from "./news.js?v=20261211eve1";
import { domainMatches, reviewMatches, summaryMatches, visibleRows } from "./match.js";

function appendHighlighted(parent, text, query) {
  const raw = String(text ?? "");
  const needle = normalizeQuery(query).toLowerCase();
  if (!raw) return;
  if (!needle) {
    parent.append(document.createTextNode(raw));
    return;
  }
  const lower = raw.toLowerCase();
  let index = 0;
  while (index < raw.length) {
    const at = lower.indexOf(needle, index);
    if (at < 0) {
      parent.append(document.createTextNode(raw.slice(index)));
      return;
    }
    if (at > index) parent.append(document.createTextNode(raw.slice(index, at)));
    const mark = document.createElement("mark");
    mark.textContent = raw.slice(at, at + needle.length);
    parent.append(mark);
    index = at + needle.length;
  }
}

function appendCodeSpans(parent, text, query) {
  const raw = String(text ?? "");
  const re = /Warning\s+\d+-\d+/g;
  let last = 0;
  for (const match of raw.matchAll(re)) {
    const index = match.index ?? 0;
    if (index > last) appendHighlighted(parent, raw.slice(last, index), query);
    const span = document.createElement("span");
    span.className = "code-nowrap";
    appendHighlighted(span, match[0], query);
    parent.append(span);
    last = index + match[0].length;
  }
  if (last < raw.length || last === 0) appendHighlighted(parent, raw.slice(last), query);
}

function appendAnnotated(parent, text, query) {
  for (const token of splitChanges(text)) {
    if (!token.text) continue;
    if (!token.kind) {
      for (const part of splitGloss(token.text)) {
        if (!part.gloss) {
          appendCodeSpans(parent, part.text, query);
          continue;
        }
        const quiet = el("span", { className: "gloss" });
        appendHighlighted(quiet, part.text, query);
        parent.append(quiet);
      }
      continue;
    }
    const span = document.createElement("span");
    span.className = token.kind === "up" ? "chg-up" : "chg-down";
    appendHighlighted(span, token.text, query);
    parent.append(span);
  }
}

function badgeTone(tone, label) {
  const text = String(label || "");
  const bullish = /偏多|看多|多頭/.test(text);
  const bearish = /偏空|看空|空頭/.test(text);
  // 觀望／謹慎 is mid unless the label is clearly 偏多 or 偏空.
  if (/觀望|謹慎/.test(text) && !bullish && !bearish) return "mid";
  return tone || "mid";
}

// LED lamp color follows the DISPLAYED label (台股慣例: 偏多紅、謹慎/觀望/中性黃、偏空綠).
function ledColor(tone, label) {
  const text = String(label || "");
  if (/偏多|看多|多頭/.test(text)) return "red";
  if (/偏空|看空|空頭/.test(text)) return "green";
  if (/謹慎|觀望|中性/.test(text)) return "yellow";
  if (tone === "up" || tone === "danger") return "red";
  if (tone === "down" || tone === "success") return "green";
  return "yellow";
}

function displayThemeName(domain) {
  const short = String(domain && domain.shortName ? domain.shortName : "").trim();
  if (short) return short;
  return String(domain && domain.heading ? domain.heading : "")
    .replace(/（[^）]*）/g, "")
    .replace(/\([^)]*\)/g, "")
    .trim();
}

// Display-only: each fullwidth （qualifier） pair becomes ｜qualifier on the badge text.
// Color matching and social data-level stay on the original shortLampLabel result.
function lampDisplayText(shown) {
  return String(shown || "").replace(/（([^）]*)）/g, "｜$1");
}

function badge(tone, label, domainId) {
  if (!label) return null;
  const shown = shortLampLabel(label, domainId);
  if (!shown) return null;
  const display = lampDisplayText(shown);
  if (domainId === "social") {
    const socialLed = /偏多|看多|多頭|偏空|看空|空頭|謹慎|觀望|中性/.test(shown) ? ` led led-${ledColor(tone, shown)}` : " led led-social";
    const span = el("span", { className: "badge badge-social" + socialLed, text: display });
    span.dataset.level = shown;
    return span;
  }
  const cls = `badge tone-${badgeTone(tone, shown)} led led-${ledColor(tone, shown)}`;
  return el("span", { className: cls, text: display });
}

function scrollToId(id) {
  const target = document.getElementById(id);
  if (!target) return;
  target.scrollIntoView({
    behavior: prefersReducedMotion() ? "auto" : "smooth",
    block: "start",
  });
}

function columnRole(header) {
  const name = String(header || "");
  if (/漲跌|升跌|變動|幅度/.test(name)) return "change";
  if (/標註|旗標|備註|狀態/.test(name)) return "flag";
  return "text";
}

function signedPriceCell(raw) {
  return /^[+＋\-−－][\d,]+(?:\.\d+)?(?:\s*點)?$/.test(String(raw).trim());
}

function paintCell(cell, text, role, query, header) {
  const raw = String(text ?? "");
  const priceCol = /^(價位|收盤)$/.test(String(header || ""));
  if (role === "change" || (priceCol && signedPriceCell(raw))) {
    const kind = /^[+＋]/.test(raw.trim()) ? "up" : /^[-−－]/.test(raw.trim()) && /\d/.test(raw) ? "down" : "";
    if (kind) cell.classList.add(kind === "up" ? "chg-up" : "chg-down");
  } else if (role === "flag") {
    const kind = flagKind(raw);
    if (kind === "up") cell.classList.add("chg-up");
    else if (kind === "down") cell.classList.add("chg-down");
    else if (kind === "mid") {
      const pill = el("span", { className: "pill-mid" });
      appendAnnotated(pill, raw, query);
      cell.append(pill);
      return;
    }
  }
  appendAnnotated(cell, raw, query);
}

function renderTable(table, query, label) {
  const wrap = el("div", { className: "table-wrap" });
  const sheet = el("table", { className: `sheet cols-${Math.min(table.columns.length || 1, 9)}` });
  sheet.append(el("caption", { className: "visually-hidden", text: `${label}表格` }));
  if (table.columns.length) {
    const headRow = document.createElement("tr");
    for (const column of table.columns) {
      const cell = document.createElement("th");
      cell.scope = "col";
      const align = table.align && table.align[headRow.children.length];
      if (align === "start" && headRow.children.length > 0) cell.classList.add("cell-start");
      appendHighlighted(cell, column, query);
      headRow.append(cell);
    }
    const thead = document.createElement("thead");
    thead.append(headRow);
    sheet.append(thead);
  }
  const tbody = document.createElement("tbody");
  for (const cells of visibleRows(table, query)) {
    const row = document.createElement("tr");
    cells.forEach((value, index) => {
      const cell = document.createElement(index === 0 ? "th" : "td");
      if (index === 0) cell.scope = "row";
      const align = table.align && table.align[index];
      if (align === "start" && index > 0) cell.classList.add("cell-start");
      paintCell(cell, value, columnRole(table.columns[index] || ""), query, table.columns[index] || "");
      row.append(cell);
    });
    tbody.append(row);
  }
  sheet.append(tbody);
  wrap.append(sheet);
  return wrap;
}


const MARK_RE = /^((?:🔴|🟢|🟡|🟠|🔵|🟣|⚪|⚫|🤍|🖤|💙|⚠️|✅)\uFE0F?)\s*/u;
const LAMP_RE = /(?:🔴|🟢|🟡|🟠|🔵|🟣|⚪|⚫|🤍|🖤|💙|⚠️|✅)\uFE0F?\s*/gu;

function stripLamps(text) {
  return String(text ?? "").replace(LAMP_RE, "");
}

function splitPoint(text) {
  let raw = String(text ?? "").trim();
  let mark = "";
  const found = MARK_RE.exec(raw);
  if (found) {
    mark = found[1];
    raw = raw.slice(found[0].length);
  }
  let depth = 0;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === "（" || ch === "(" || ch === "「") depth += 1;
    else if ((ch === "）" || ch === ")" || ch === "」") && depth > 0) depth -= 1;
    else if (ch === "→" && depth === 0 && i > 0) {
      const head = raw.slice(0, i).replace(/[\s，、；]+$/u, "");
      const tail = raw.slice(i + 1).trim();
      if (head && tail) return { mark, head, tail };
    }
  }
  return { mark, head: raw, tail: "" };
}

function splitClauses(text) {
  const raw = String(text ?? "");
  const parts = [];
  let depth = 0;
  let last = 0;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === "（" || ch === "(" || ch === "「") depth += 1;
    else if ((ch === "）" || ch === ")" || ch === "」") && depth > 0) depth -= 1;
    else if (ch === "；" && depth === 0) {
      const part = raw.slice(last, i).trim();
      if (part) parts.push(part);
      last = i + 1;
    }
  }
  const rest = raw.slice(last).trim();
  if (rest) parts.push(rest);
  return parts;
}

function isShortJudgment(tail) {
  const text = String(tail || "").replace(/\s+/g, "");
  return text.length > 0 && text.length <= 40;
}

// 小標題 + 條列: "label：head", short judgment as a nested bullet, long one collapsed.
function markAnnotated(text, seen) {
  // A term the source already glosses later in the same point is not glossed again.
  for (const entry of GLOSSARY) {
    if (String(text || "").includes(`${entry.term}（${entry.zh}）`)) seen.add(entry.term);
  }
}

function renderPoint(label, text, seen, query, forceOpen, keepLamp) {
  markAnnotated(`${label} ${text}`, seen);
  const split = splitPoint(keepLamp ? text : stripLamps(text));
  const { mark, head, tail } = split;
  const item = el("li", { className: "point" });
  if (label) {
    const small = el("div", { className: "point-label" });
    appendAnnotated(small, gloss(label, seen), query);
    item.append(small);
  }
  const line = el("div", { className: "point-line" });
  if (keepLamp && mark) line.append(el("span", { className: "lamp", text: mark }), document.createTextNode(" "));
  appendAnnotated(line, gloss(head, seen), query);
  item.append(line);
  if (tail && isShortJudgment(tail)) {
    const sub = el("ul", { className: "subpoints" });
    const li = el("li");
    appendAnnotated(li, gloss(tail, seen), query);
    sub.append(li);
    item.append(sub);
  } else if (tail) {
    const more = el("details", { className: "more" });
    more.open = forceOpen === true;
    more.append(el("summary", { text: "補充" }));
    const body = el("p", { className: "more-body" });
    appendAnnotated(body, gloss(tail, seen), query);
    more.append(body);
    item.append(more);
  }
  return item;
}

function renderLede(brief, query, forceOpen) {
  const eyebrowParts = [formatDateLong(brief.date, brief.weekday), brief.sessionLabel].filter(Boolean);
  const eyebrow = eyebrowParts.join(" · ");
  if (query && !summaryMatches(brief, query)) {
    return el("p", { className: "edition", attrs: { id: "summary" }, text: eyebrow });
  }
  const seen = new Set();
  const article = el("article", {
    className: `lede tone-${brief.summaryTone || "mid"}`,
    attrs: { id: "summary" },
  });
  article.append(el("p", { className: "eyebrow", text: eyebrow }));
  const head = el("div", { className: "lede-head" });
  head.append(el("h2", { text: ledeHeading(brief) }));
  const leadBadge = badge(brief.summaryTone, brief.summaryLead);
  if (leadBadge) head.append(leadBadge);
  article.append(head);

  const showBody = !query || summaryMatches(brief, query);
  const body = ledeBody(brief);
  if (showBody && body) {
    const deck = el("p", { className: "deck" });
    appendAnnotated(deck, gloss(body, seen), query);
    article.append(deck);
  }

  const rhText = brief.rhNote || "";
  if (showBody && rhText) {
    const note = el("p", { className: "rh" });
    appendAnnotated(note, "已由 RH調查查核確認。僅供參考，非投資建議。", query);
    article.append(note);
  } else if (showBody && !/不構成投資建議|非投資建議/.test(rhText)) {
    article.append(el("p", { className: "disclaimer", text: "以上為依數據整理的參考，不構成投資建議。" }));
  }

  const allLedeDetails = ledeDetails(brief);
  const ledeDetailLines = allLedeDetails.filter((text) => !query || contains(text, query));
  if (showBody && ledeDetailLines.length) {
    const details = document.createElement("details");
    details.className = "fold";
    const detailHit = Boolean(query) && allLedeDetails.some((item) => contains(item, query));
    details.open = forceOpen === true || (forceOpen !== false && detailHit);
    details.append(el("summary", { text: `細節（${ledeDetailLines.length}）` }));
    for (const item of ledeDetailLines) details.append(renderNews(item, seen, query));
    article.append(details);
  }
  return article;
}

function renderLegend() {
  const note = el("p", { className: "legend" });
  note.append(document.createTextNode("社群情緒：安定、偏安定、中性、偏分裂、分裂。漲跌數字依台股慣例，"));
  note.append(el("span", { className: "chg-up", text: "紅漲" }));
  note.append(document.createTextNode("、"));
  note.append(el("span", { className: "chg-down", text: "綠跌" }));
  note.append(document.createTextNode("。"));
  return note;
}

function renderCapsules(domains) {
  const row = el("div", { className: "capsules" });
  for (const domain of domains) {
    const id = sectionId(domain.id);
    const label = directionLabel(domain);
    const button = el("button", {
      className: `capsule domain-${domain.id}`,
      attrs: {
        type: "button",
        "aria-label": ["前往", displayThemeName(domain), label, domain.keyMetric].filter(Boolean).join("，"),
      },
    });
    button.addEventListener("click", () => scrollToId(id));
    const top = el("span", { className: "capsule-top" });
    top.append(el("span", { className: "capsule-name", text: displayThemeName(domain) }));
    const chip = badge(domain.tone, label, domain.id);
    if (chip) top.append(chip);
    button.append(top);
    if (domain.keyMetric) {
      const metric = el("span", { className: "capsule-metric" });
      appendAnnotated(metric, stripLamps(domain.keyMetric), "");
      button.append(metric);
    }
    row.append(button);
  }
  return row;
}


// CSS halo-dot color for the domain heading, same rules as the right-side LED.
function haloColor(domain) {
  const shown = shortLampLabel(directionLabel(domain), domain.id);
  if (domain.id === "social") {
    if (/偏多|看多|多頭|偏空|看空|空頭|謹慎|觀望|中性/.test(shown)) return ledColor(domain.tone, shown);
    if (/分裂/.test(shown)) return "orange";
    return "gray";
  }
  return ledColor(domain.tone, shown);
}

function sectionHalo(domain) {
  return el("span", {
    className: `head-lamp halo halo-${haloColor(domain)}`,
    attrs: { "aria-hidden": "true" },
  });
}

function renderNews(text, seen, query) {
  const p = el("p", { className: "news" });
  appendAnnotated(p, gloss(text, seen), query);
  return p;
}

function firstNewsSentence(text) {
  const raw = String(text || "").trim();
  if (!raw) return "";
  const stop = raw.indexOf("。");
  if (stop >= 0 && stop <= 120) return raw.slice(0, stop + 1);
  if (stop >= 0) return raw.slice(0, stop + 1);
  return raw.endsWith("。") ? raw : raw + "。";
}

function fallbackDomainNews(domain) {
  const first = (domain.facts && domain.facts[0]) || null;
  if (first) {
    const value = stripLamps(first.value || "");
    const text = first.label ? `${first.label}方面，${value}` : value;
    return [firstNewsSentence(text)];
  }
  if (domain.keyMetric) return [firstNewsSentence(stripLamps(domain.keyMetric))];
  return [];
}

function fallbackDomainDetails(domain) {
  const chunks = [];
  for (const fact of domain.facts || []) {
    const value = stripLamps(fact.value || "");
    if (value) chunks.push(fact.label ? `${fact.label}方面，${value}` : value);
  }
  for (const item of domain.highlights || []) {
    const text = stripLamps(item.text || item || "");
    if (text) chunks.push(text);
  }
  for (const item of domain.details || []) {
    if (item) chunks.push(stripLamps(item));
  }
  if (domain.extra) chunks.push(stripLamps(domain.extra));
  return chunks;
}

function domainNews(brief, domain) {
  const pack = NEWS[brief.id];
  if (pack && pack.domains && pack.domains[domain.id]) return pack.domains[domain.id];
  return fallbackDomainNews(domain);
}

function domainDetailLines(brief, domain) {
  const pack = NEWS[brief.id];
  const lines = [];
  const full = directionLabel(domain);
  const shown = shortLampLabel(full, domain.id);
  if (pack && pack.details && pack.details[domain.id]) lines.push(...pack.details[domain.id]);
  else lines.push(...fallbackDomainDetails(domain));
  if (full && shown !== full && !lines.some((text) => text.includes(full))) {
    lines.unshift(`完整方向為${full}。`);
  }
  return lines;
}

function domainTables(brief, domain) {
  const curated = (TABLES[brief.id] && TABLES[brief.id][domain.id]) || [];
  const out = curated.map((table) => ({ ...table }));
  if (domain.table && domain.table.rows.length) {
    out.push({ title: "追蹤標的收盤", columns: domain.table.columns, rows: domain.table.rows });
  }
  return out;
}

function renderDomain(brief, domain, query, forceOpen) {
  const section = el("section", {
    className: `domain domain-${domain.id}`,
    attrs: { id: sectionId(domain.id) },
  });
  const seen = new Set();
  const head = el("div", { className: "domain-head" });
  const title = el("h2");
  title.append(sectionHalo(domain));
  title.append(document.createTextNode(displayThemeName(domain)));
  head.append(title);
  const chip = badge(domain.tone, directionLabel(domain), domain.id);
  if (chip) head.append(chip);
  section.append(head);

  if (domain.keyMetric) {
    const metric = el("p", { className: "metric" });
    appendAnnotated(metric, gloss(stripLamps(domain.keyMetric), seen), query);
    section.append(metric);
  }
  if (domain.rh) {
    const note = el("p", { className: "rh" });
    appendAnnotated(note, domain.rh, query);
    section.append(note);
  }

  const paras = domainNews(brief, domain).filter((text) => !query || contains(text, query));
  for (const text of paras) section.append(renderNews(text, seen, query));

  const detailSource = domainDetailLines(brief, domain);
  const detailLines = detailSource.filter((item) => !query || contains(item, query));
  if (detailLines.length) {
    const details = document.createElement("details");
    details.className = "fold";
    const detailHit = Boolean(query) && detailSource.some((item) => contains(item, query));
    details.open = forceOpen === true || (forceOpen !== false && detailHit);
    details.append(el("summary", { text: `細節（${detailLines.length}）` }));
    for (const item of detailLines) details.append(renderNews(item, seen, query));
    section.append(details);
  }

  return section;
}

function renderReview(brief, query, forceOpen) {
  const pack = NEWS[brief.id];
  const fromPack = pack && Array.isArray(pack.review) ? pack.review : null;
  const matched = fromPack
    ? fromPack.filter((text) => !query || contains(text, query))
    : brief.dailyReview.filter((item) => !query || reviewMatches(item, query));
  if (!matched.length) return null;
  const section = el("section", { className: "review", attrs: { id: "review" } });
  const details = el("details", { className: "review-fold" });
  details.open = forceOpen === true;
  details.append(el("summary", { text: `今日修正與復盤（${matched.length}）` }));
  const seen = new Set();
  if (fromPack) {
    for (const text of matched) details.append(renderNews(text, seen, query));
  } else {
    for (const item of matched) {
      const unit = displayThemeName({ shortName: "", heading: item.unit || "綜合" }) || item.unit || "綜合";
      let para = "";
      if (item.gap && item.fix) para = `早上局勢研判是${item.gap.replace(/。$/, "")}，故判斷標準可調整為：${item.fix}`;
      else if (item.gap) para = item.gap;
      else para = item.fix;
      details.append(renderNews(`${unit}：${para}`, seen, query));
    }
  }
  section.append(details);
  return section;
}

function renderWatch(brief, query) {
  const pack = NEWS[brief.id];
  if (!pack || !pack.watch) return null;
  if (query && !contains(pack.watch, query) && !contains(pack.watchTitle || "", query)) return null;
  const section = el("section", { className: "watch", attrs: { id: "watch" } });
  section.append(el("h2", { text: pack.watchTitle || "關注" }));
  const seen = new Set();
  section.append(renderNews(pack.watch, seen, query));
  return section;
}

function renderSources() {
  const section = el("section", { className: "sources", attrs: { id: "sources", "aria-label": "隊員追蹤頁" } });
  section.append(el("h2", { text: "隊員追蹤頁" }));
  const list = el("ul");
  for (const link of TEAM_LINKS) {
    const item = document.createElement("li");
    const anchor = el("a", { text: link.title, attrs: { href: link.href } });
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    item.append(anchor);
    list.append(item);
  }
  section.append(list);
  return section;
}

export function renderBrief(container, brief, options = {}) {
  const query = normalizeQuery(options.query || "");
  const forceOpen = options.forceOpen;
  container.replaceChildren();
  container.classList.remove("loading");
  container.removeAttribute("aria-busy");
  if (!brief) {
    container.append(el("p", { className: "empty", text: "沒有可顯示的彙整。" }));
    return { matched: false };
  }

  const domains = brief.domains.filter((domain) => !query || domainMatches(domain, query));
  const summaryHit = !query || summaryMatches(brief, query);
  const reviewHit = brief.dailyReview.some((item) => !query || reviewMatches(item, query));
  const matched = !query || summaryHit || domains.length > 0 || reviewHit;

  container.append(renderLede(brief, query, forceOpen));
  if (domains.length) container.append(renderCapsules(domains));
  if (!query) {
    const pressure = renderPressureCard(brief);
    if (pressure) container.append(pressure);
  }
  if (!query) container.append(renderMarketGauges(brief));
  if (!query) {
    const volume = renderVolumeCard(brief);
    if (volume) container.append(volume);
  }
  if (!query) container.append(renderLegend());
  if (query && !matched) {
    container.append(el("p", { className: "empty", text: "沒有符合的段落。" }));
  }
  for (const domain of domains) container.append(renderDomain(brief, domain, query, forceOpen));
  const watch = renderWatch(brief, query);
  if (watch) container.append(watch);
  const review = renderReview(brief, query, forceOpen);
  if (review) container.append(review);
  if (!query) container.append(renderSources());
  return { matched };
}

export function renderFatal(container, message) {
  container.classList.remove("loading");
  container.removeAttribute("aria-busy");
  container.replaceChildren();
  const box = el("div", { className: "error", attrs: { role: "alert" } });
  box.append(el("p", { className: "error-title", text: "載入失敗" }));
  box.append(el("p", { text: message || "無法讀取 data/briefs.json。" }));
  container.append(box);
}
