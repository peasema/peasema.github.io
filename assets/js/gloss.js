// First mention of an English term in a section gets a Chinese gloss in （）.
// Pure string work; callers render with textContent only.

export const GLOSSARY = [
  { term: "VIXTWN", zh: "台指選擇權波動率指數" },
  { term: "VIX", zh: "恐慌指數" },
  { term: "FedWatch", zh: "芝商所利率觀測工具" },
  { term: "FOMC", zh: "聯邦公開市場委員會" },
  { term: "Fed", zh: "美國聯準會" },
  { term: "Brent", zh: "布蘭特原油" },
  { term: "WTI", zh: "西德州中級原油" },
  { term: "OPEC+", zh: "石油輸出國組織與盟國" },
  { term: "OPEC", zh: "石油輸出國組織" },
  { term: "ISM", zh: "美國供應管理協會" },
  { term: "PMI", zh: "採購經理人指數" },
  { term: "JOLTS", zh: "職缺與勞動流動調查" },
  { term: "NFP", zh: "非農就業" },
  { term: "ADP", zh: "美國自動數據處理公司就業報告" },
  { term: "NDAA", zh: "國防授權法案" },
  { term: "LNG", zh: "液化天然氣" },
  { term: "ETF", zh: "指數股票型基金" },
  { term: "ADR", zh: "美國存託憑證" },
  { term: "AI", zh: "人工智慧" },
  { term: "HBM", zh: "高頻寬記憶體" },
  { term: "S&P 500", zh: "標普500指數" },
  { term: "Nasdaq", zh: "那斯達克" },
  { term: "STOXX 600", zh: "歐洲斯托克600指數" },
  { term: "KOSPI", zh: "韓國綜合股價指數" },
  { term: "DAX", zh: "德國股價指數" },
  { term: "MSCI", zh: "明晟" },
  { term: "Nvidia", zh: "輝達" },
  { term: "TISA", zh: "台灣個人投資儲蓄帳戶" },
  { term: "UKMTO", zh: "英國海事貿易行動辦公室" },
  { term: "IRGC", zh: "伊朗革命衛隊" },
  { term: "CENTCOM", zh: "美軍中央司令部" },
  { term: "ECB", zh: "歐洲央行" },
  { term: "AIT", zh: "美國在台協會" },
  { term: "COMEX", zh: "紐約商品交易所" },
  { term: "KOL", zh: "網路意見領袖" },
  { term: "10Y", zh: "10 年期" },
];

const WORD_CHAR = /[A-Za-z0-9_]/;

export function gloss(text, seen) {
  let out = String(text ?? "");
  if (!out || /https?:\/\//i.test(out)) return out;
  for (const entry of GLOSSARY) {
    if (seen.has(entry.term)) continue;
    let at = out.indexOf(entry.term);
    while (at >= 0) {
      const before = at > 0 ? out[at - 1] : "";
      const after = out[at + entry.term.length] || "";
      const okLeft = !WORD_CHAR.test(before);
      const okRight = !WORD_CHAR.test(after) && !(entry.term === "OPEC" && after === "+");
      if (okLeft && okRight) break;
      at = out.indexOf(entry.term, at + 1);
    }
    if (at < 0) continue;
    seen.add(entry.term);
    const end = at + entry.term.length;
    const near = out.slice(Math.max(0, at - entry.zh.length - 2), end + entry.zh.length + 3);
    if (near.includes(entry.zh)) continue;
    const rest = out.slice(end).replace(/^ (?=\S)/, "");
    out = `${out.slice(0, end)}（${entry.zh}）${rest}`;
  }
  return out;
}

const GLOSS_RE = new RegExp(
  `（(?:${GLOSSARY.map((entry) => entry.zh.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})）`,
  "g",
);

// Split a plain string into [{text, gloss:boolean}] so the gloss can be styled quieter.
export function splitGloss(text) {
  const raw = String(text ?? "");
  const parts = [];
  let last = 0;
  for (const match of raw.matchAll(GLOSS_RE)) {
    if (match.index > last) parts.push({ text: raw.slice(last, match.index), gloss: false });
    parts.push({ text: match[0], gloss: true });
    last = match.index + match[0].length;
  }
  if (last < raw.length || !parts.length) parts.push({ text: raw.slice(last), gloss: false });
  return parts;
}
