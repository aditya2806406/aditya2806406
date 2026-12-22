import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { removeBackground } from "@imgly/background-removal-node";
import sharp from "sharp";
import subsetFont from "subset-font";
import {
  siCss,
  siDocker,
  siExpress,
  siGit,
  siGithub,
  siHtml5,
  siInstagram,
  siJavascript,
  siMongodb,
  siNodedotjs,
  siPython,
  siReact,
  siStreamlit,
  siTailwindcss
} from "simple-icons";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const config = JSON.parse(await fs.readFile(path.join(__dirname, "config.json"), "utf8"));
const fontBuffer = await fs.readFile(path.join(__dirname, "fonts", "JetBrainsMono-Regular.ttf"));

const OUT = path.join(__dirname, "cards");
const PROJECT_OUT = path.join(OUT, "projects");
const LINK_OUT = path.join(OUT, "links");
await fs.mkdir(PROJECT_OUT, { recursive: true });
await fs.mkdir(LINK_OUT, { recursive: true });

// --- Colors & Helpers ---
const DEFAULT_COLORS = {
  light: {
    card: "#FBF3EC",
    border: "#EAD3CC",
    text: "#1E0B0C",
    secondary: "#7A5E5A",
    squares: ["#F1E2DD", "#F7C6BF", "#F08A80", "#E1141A", "#9A0B10"]
  },
  dark: {
    card: "#140A0B",
    border: "#2E1A1C",
    text: "#FBF3EC",
    secondary: "#A98F8B",
    squares: ["#24100F", "#5A0D12", "#9A1218", "#E1141A", "#FF5A5E"]
  }
};
const C = {
  light: { ...DEFAULT_COLORS.light, ...(config.colors?.light || {}) },
  dark: { ...DEFAULT_COLORS.dark, ...(config.colors?.dark || {}) }
};

const esc = (s = "") =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const fmt = (n) => Number(n || 0).toLocaleString("en-US");
const safe = (s) => String(s || "").replace(/[^a-z0-9_-]/gi, "-").toLowerCase();
const shortHash = (s) => crypto.createHash("sha1").update(String(s)).digest("hex").slice(0, 7);

function hexLum(hex) {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function brandColorForTheme(hex, theme) {
  if (!hex) return theme === "dark" ? "#FBF3EC" : "#1E0B0C";
  const norm = hex.startsWith("#") ? hex : `#${hex}`;
  const lum = hexLum(norm);
  if (theme === "dark" && lum < 0.14) return "#FBF3EC";
  if (theme === "light" && lum > 0.88) return "#1E0B0C";
  return norm;
}

// --- Font Subsetting ---
const fontCache = new Map();
async function getEmbeddedFontCss(text) {
  const unique = [...new Set([" ", ...String(text)])].sort().join("");
  if (fontCache.has(unique)) return fontCache.get(unique);
  const subset = await subsetFont(fontBuffer, unique, { targetFormat: "woff2" });
  const b64 = Buffer.from(subset).toString("base64");
  const css = `@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:400;src:url(data:font/woff2;base64,${b64}) format('woff2');}`;
  fontCache.set(unique, css);
  return css;
}

// --- Loop Keyframes (12s cycle: 0-26% build, 26-88% hold, 88-95% clear, 95-100% pause) ---
const BUCKETS = 24;
function buildLoopCss(extraCss = "") {
  const rules = [];
  for (let k = 0; k < BUCKETS; k++) {
    const p = ((k / BUCKETS) * 22).toFixed(2);
    const pEnd = (Number(p) + 2.5).toFixed(2);
    rules.push(
      `@keyframes pop${k}{0%,${p}%{opacity:0;transform:scale(.35)} ${pEnd}%,88%{opacity:1;transform:scale(1)} 94%,100%{opacity:0;transform:scale(.35)}}` +
        `.p${k}{animation:pop${k} 12s cubic-bezier(.22,1,.36,1) infinite;transform-box:fill-box;transform-origin:center}`
    );
  }
  return `
    text{font-family:'JetBrains Mono',monospace}
    ${rules.join("\n")}
    ${extraCss}
    @media (prefers-reduced-motion:reduce){
      *{animation:none !important;opacity:1 !important;transform:none !important;stroke-dashoffset:0 !important}
    }
  `;
}

async function svgDoc(width, height, inner, usedText, extraCss = "", defsExtra = "") {
  const fontCss = await getEmbeddedFontCss(usedText);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <style>${fontCss}\n${buildLoopCss(extraCss)}</style>
    ${defsExtra}
  </defs>
  ${inner}
</svg>`;
}

async function cardShell(w, h, body, theme, usedText, extraCss = "", defsExtra = "") {
  const c = C[theme];
  const rect = `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="20" fill="${c.card}" stroke="${c.border}" stroke-width="2"/>`;
  return svgDoc(w, h, rect + body, usedText, extraCss, defsExtra);
}

async function writePair(file, lightSvg, darkSvg) {
  await fs.writeFile(file, lightSvg, "utf8");
  await fs.writeFile(file.replace(/\.svg$/, ".dark.svg"), darkSvg, "utf8");
}

// --- Load GitHub Data or Sample Data ---
function buildSampleData() {
  const days = [];
  const base = new Date("2025-12-22T00:00:00Z");
  for (let i = 0; i < 364; i++) {
    const d = new Date(base.getTime() + i * 86400000);
    const date = d.toISOString().slice(0, 10);
    const inStreak = i >= 240 && i <= 248;
    const count = inStreak ? 5 : (i * 7 + 3) % 11 === 0 ? 4 : (i * 3) % 5 === 0 ? 2 : 0;
    days.push({ date, contributionCount: count });
  }
  return {
    isSample: true,
    stats: { commits: 120, pullRequests: 8, issues: 5, stars: 12, repositories: 10 },
    contributions: { total: 185, days },
    streak: {
      current: 3,
      currentStreakStart: "2026-12-18",
      currentStreakEnd: "2026-12-20",
      longest: 9,
      longestStreakStart: "2026-08-19",
      longestStreakEnd: "2026-08-27"
    },
    languages: [
      { name: "JavaScript", color: "#f1e05a", size: 45000, percentage: 45 },
      { name: "Python", color: "#3572A5", size: 28000, percentage: 28 },
      { name: "Java", color: "#b07219", size: 16000, percentage: 16 },
      { name: "CSS", color: "#663399", size: 7000, percentage: 7 },
      { name: "HTML", color: "#e34c26", size: 4000, percentage: 4 }
    ],
    repositories: []
  };
}

let data;
let isSample = false;
try {
  const raw = JSON.parse(await fs.readFile(path.join(__dirname, "data", "github.json"), "utf8"));
  data = raw;
  if (data.contributions?.days && !data.streak?.longestStreakStart && data.streak?.longestStreakEnd) {
    const days = data.contributions.days;
    const endIdx = days.findIndex((d) => d.date === data.streak.longestStreakEnd);
    if (endIdx >= 0 && data.streak.longest > 0) {
      const startIdx = Math.max(0, endIdx - data.streak.longest + 1);
      data.streak.longestStreakStart = days[startIdx].date;
    }
  }
} catch {
  data = buildSampleData();
  isSample = true;
}

// --- Icons (simple-icons with brand colors + clean 24x24 line icons when missing) ---
const LINE_ICONS = {
  Java: {
    hex: "#ED8B00",
    svg: `<path d="M5 12h10v4a5 5 0 0 1-10 0v-4zm10 1h2.5a2 2 0 0 1 0 4H15M4 20h12M8 3c0 2 2 2 2 4M12 3c0 2 2 2 2 4" fill="none" stroke="COLOR" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`
  },
  SQL: {
    hex: "#336791",
    svg: `<ellipse cx="12" cy="6" rx="7" ry="3" fill="none" stroke="COLOR" stroke-width="1.9"/><path d="M5 6v12c0 1.66 3.13 3 7 3s7-1.34 7-3V6M5 12c0 1.66 3.13 3 7 3s7-1.34 7-3" fill="none" stroke="COLOR" stroke-width="1.9"/>`
  },
  "Power BI": {
    hex: "#F2C811",
    svg: `<rect x="4" y="12" width="4" height="8" rx="1" fill="none" stroke="COLOR" stroke-width="1.9"/><rect x="10" y="8" width="4" height="12" rx="1" fill="none" stroke="COLOR" stroke-width="1.9"/><rect x="16" y="4" width="4" height="16" rx="1" fill="none" stroke="COLOR" stroke-width="1.9"/>`
  },
  Excel: {
    hex: "#217346",
    svg: `<rect x="4" y="4" width="16" height="16" rx="2" fill="none" stroke="COLOR" stroke-width="1.9"/><path d="M4 10h16M10 4v16M13.5 13l3 4m0-4l-3 4" fill="none" stroke="COLOR" stroke-width="1.9" stroke-linecap="round"/>`
  },
  LinkedIn: {
    hex: "#0A66C2",
    svg: `<rect x="3" y="3" width="18" height="18" rx="3" fill="none" stroke="COLOR" stroke-width="1.9"/><circle cx="8" cy="8.5" r="1.1" fill="COLOR"/><path d="M8 11.5v5.5M12 17v-5.5m0 2c0-1.5 1.2-2 2.2-2s1.8.7 1.8 2V17" fill="none" stroke="COLOR" stroke-width="1.9" stroke-linecap="round"/>`
  },
  Email: {
    hex: "#EA4335",
    svg: `<rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="COLOR" stroke-width="1.9"/><path d="M3.5 6l8.5 7 8.5-7" fill="none" stroke="COLOR" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`
  }
};

const SIMPLE_ICON_MAP = {
  Python: siPython,
  JavaScript: siJavascript,
  React: siReact,
  "Node.js": siNodedotjs,
  Express: siExpress,
  MongoDB: siMongodb,
  HTML5: siHtml5,
  CSS3: siCss,
  "Tailwind CSS": siTailwindcss,
  Streamlit: siStreamlit,
  Git: siGit,
  Docker: siDocker,
  GitHub: siGithub,
  Instagram: siInstagram
};

function renderIcon(name, x, y, size, theme, overrideColor = null) {
  const si = SIMPLE_ICON_MAP[name];
  if (si) {
    const color = overrideColor || brandColorForTheme(si.hex, theme);
    const scale = (size / 24).toFixed(4);
    return `<g transform="translate(${x},${y}) scale(${scale})"><path d="${si.path}" fill="${color}"/></g>`;
  }
  const line = LINE_ICONS[name];
  if (line) {
    const color = overrideColor || brandColorForTheme(line.hex, theme);
    const scale = (size / 24).toFixed(4);
    return `<g transform="translate(${x},${y}) scale(${scale})">${line.svg.replaceAll("COLOR", color)}</g>`;
  }
  const fallback = overrideColor || (theme === "dark" ? "#FBF3EC" : "#1E0B0C");
  return `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="4" fill="none" stroke="${fallback}" stroke-width="2"/>`;
}

// --- 5x7 Pixel Font ---
const PIXEL_5X7 = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01111", "10000", "10000", "10111", "10001", "10001", "01110"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  J: ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  " ": ["000", "000", "000", "000", "000", "000", "000"]
};

// --- Avatar 40x40 High-Contrast Face Mosaic (with real foreground segmentation) ---
async function loadAvatarGrid() {
  const avatarPath = path.join(__dirname, "avatar.jpg");
  const avatarBytes = await fs.readFile(avatarPath);
  const segBlob = await removeBackground(new Blob([avatarBytes], { type: "image/jpeg" }));
  const segBuf = Buffer.from(await segBlob.arrayBuffer());

  const meta = await sharp(segBuf).metadata();
  const w = meta.width || 1000;
  const h = meta.height || 1000;

  // Tight crop around head, face, beard, and shoulders
  const size = Math.min(w, h, Math.round(w * 0.56));
  const left = Math.max(0, Math.round((w - size) * 0.50));
  const top = Math.max(0, Math.round(h * 0.06));

  const baseCrop = sharp(segBuf).extract({ left, top, width: size, height: size });

  // RGBA 40x40 for alpha-based foreground/background mask
  const { data: rgba } = await baseCrop
    .clone()
    .resize(40, 40, { fit: "cover" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Contrast-normalized sharpened grayscale 40x40 for facial depth
  const { data: gray } = await baseCrop
    .clone()
    .flatten({ background: { r: 128, g: 128, b: 128 } })
    .grayscale()
    .normalise({ lower: 2, upper: 98 })
    .sharpen({ sigma: 0.9 })
    .resize(40, 40, { fit: "cover" })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const isBg = new Uint8Array(1600);
  const fgVals = [];
  for (let pos = 0; pos < 1600; pos++) {
    const alpha = rgba[pos * 4 + 3];
    if (alpha < 128) {
      isBg[pos] = 1;
    } else {
      fgVals.push(gray[pos]);
    }
  }

  fgVals.sort((a, b) => a - b);
  const lo = fgVals[Math.floor(fgVals.length * 0.04)] ?? 0;
  const hi = fgVals[Math.floor(fgVals.length * 0.96)] ?? 255;
  const span = Math.max(1, hi - lo);

  const cells = [];
  for (let y = 0; y < 40; y++) {
    for (let x = 0; x < 40; x++) {
      const pos = y * 40 + x;
      if (isBg[pos]) {
        cells.push({ x, y, bg: true, level: 0 });
      } else {
        const norm = Math.min(1, Math.max(0, (gray[pos] - lo) / span));
        const level = Math.min(6, Math.max(0, Math.floor(norm * 7)));
        cells.push({ x, y, bg: false, level });
      }
    }
  }
  return cells;
}

const avatarCells = await loadAvatarGrid();

// 7 distinct red shades (darkest -> lightest)
const LIGHT_FACE_SHADES = ["#5A070B", "#7E0A10", "#A91016", "#D4161D", "#EA4B4F", "#F38C86", "#F8C8C2"];
const DARK_FACE_SHADES  = ["#3E070A", "#630A0E", "#8D0E14", "#B91218", "#E1141A", "#FF5A5E", "#FF8A8D"];

// --- 1. Header Card (1280x420) ---
async function renderHeader(theme) {
  const c = C[theme];
  // Flip shades between light and dark so portrait always reads as a face
  const faceShades = theme === "light" ? LIGHT_FACE_SHADES : DARK_FACE_SHADES;

  const px0 = 46;
  const py0 = 30;
  const pCell = 8;
  const pGap = 1;
  const portraitRects = avatarCells
    .map((cell) => {
      const fill = cell.bg ? c.squares[0] : faceShades[cell.level];
      const bucket = Math.min(BUCKETS - 1, Math.floor(((cell.x + cell.y) / 78) * 16));
      return `<rect class="p${bucket}" x="${px0 + cell.x * (pCell + pGap)}" y="${py0 + cell.y * (pCell + pGap)}" width="${pCell}" height="${pCell}" rx="1.5" fill="${fill}"/>`;
    })
    .join("");

  // Name in 5x7 pixel font on a 41x11 contribution-style grid
  const nameStr = (config.name || "ADITYA").toUpperCase();
  const cols = 41;
  const rows = 11;
  const gCell = 15;
  const gGap = 3;
  const gx0 = 462;
  const gy0 = 72;

  const letterSet = new Set();
  let cursorCol = 3;
  for (const ch of nameStr) {
    const glyph = PIXEL_5X7[ch] || PIXEL_5X7[" "];
    glyph.forEach((rowStr, ry) => {
      [...rowStr].forEach((bit, rx) => {
        if (bit === "1") letterSet.add(`${cursorCol + rx},${ry + 2}`);
      });
    });
    cursorCol += glyph[0].length + 1;
  }

  let gridSvg = "";
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const x = gx0 + col * (gCell + gGap);
      const y = gy0 + r * (gCell + gGap);
      const isLetter = letterSet.has(`${col},${r}`);
      const pseudoRand = (col * 17 + r * 31 + 7) % 10;
      const randShade = pseudoRand < 4 ? c.squares[0] : pseudoRand < 7 ? c.squares[1] : c.squares[2];

      if (isLetter) {
        gridSvg += `<rect x="${x}" y="${y}" width="${gCell}" height="${gCell}" rx="3" fill="${c.squares[4]}" style="animation:lit${col} 12s ease-in-out infinite"/>`;
      } else {
        gridSvg += `<rect x="${x}" y="${y}" width="${gCell}" height="${gCell}" rx="3" fill="${randShade}" class="bgSq"/>`;
      }
    }
  }

  let nameAnimCss = `
    @keyframes bgDim{0%,4%{opacity:1} 16%,88%{opacity:.35} 94%,100%{opacity:1}}
    .bgSq{animation:bgDim 12s ease-in-out infinite}
    @keyframes sweep{0%,22%{transform:translateX(-260px);opacity:0} 26%{opacity:.75} 44%{transform:translateX(820px);opacity:0} 100%{transform:translateX(820px);opacity:0}}
    .sweep{animation:sweep 12s ease-in-out infinite}
  `;
  for (let col = 0; col < cols; col++) {
    const t0 = (4 + (col / cols) * 16).toFixed(2);
    const t1 = (Number(t0) + 2.5).toFixed(2);
    nameAnimCss += `@keyframes lit${col}{0%,${t0}%{fill:${c.squares[1]};opacity:.45} ${t1}%,88%{fill:${c.squares[4]};opacity:1} 94%,100%{fill:${c.squares[1]};opacity:.45}}\n`;
  }

  const roleText = config.role || data.bio || "CSE Student | Exploring Software, Data & AI";
  const locText = data.location || config.location || "India";
  const infoSvg = `
    <text class="p16" x="${gx0}" y="308" font-size="21" fill="${c.text}">${esc(roleText)}</text>
    <rect class="p18" x="${gx0}" y="335" width="12" height="12" rx="2.5" fill="${c.squares[3]}"/>
    <text class="p18" x="${gx0 + 22}" y="347" font-size="18" fill="${c.secondary}">${esc(locText)}</text>
  `;

  const sweepClip = `<clipPath id="nameArea"><rect x="${gx0}" y="${gy0}" width="${cols * (gCell + gGap)}" height="${rows * (gCell + gGap)}"/></clipPath>
    <linearGradient id="shine" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0"/>
      <stop offset="0.5" stop-color="#ffffff" stop-opacity="0.38"/>
      <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>`;
  const sweepRect = `<g clip-path="url(#nameArea)"><rect class="sweep" x="${gx0}" y="${gy0}" width="180" height="${rows * (gCell + gGap)}" fill="url(#shine)"/></g>`;

  const usedText = roleText + locText;
  return cardShell(1280, 420, portraitRects + gridSvg + sweepRect + infoSvg, theme, usedText, nameAnimCss, sweepClip);
}

// --- 2. About Card (1280x360) — Non-overlapping layout ---
function wrapText(text, maxChars = 64) {
  const words = String(text || "").split(/\s+/);
  const lines = [];
  let line = "";
  for (const w of words) {
    if ((line + " " + w).trim().length > maxChars) {
      if (line) lines.push(line.trim());
      line = w;
    } else {
      line = (line + " " + w).trim();
    }
  }
  if (line) lines.push(line.trim());
  return lines;
}

async function renderAbout(theme) {
  const c = C[theme];
  const commits = (config.about || []).slice(0, 4).map((item) =>
    typeof item === "string" ? { message: item, date: "" } : item
  );
  const title = "$ git log --graph --oneline";
  let usedText = title + "HEAD -> main";

  const lineStartY = 104;
  const rowGap = 64;
  const lineLen = (commits.length - 1) * rowGap;

  const extraCss = `
    @keyframes drawLine{0%,2%{stroke-dashoffset:${lineLen}} 24%,88%{stroke-dashoffset:0} 94%,100%{stroke-dashoffset:${lineLen}}}
    .branchLine{stroke-dasharray:${lineLen};stroke-dashoffset:0;animation:drawLine 12s ease-in-out infinite}
  `;

  let rowsSvg = `<path class="branchLine" d="M 68 ${lineStartY} V ${lineStartY + lineLen}" stroke="${c.squares[3]}" stroke-width="3" fill="none" stroke-linecap="round"/>`;

  commits.forEach((cm, i) => {
    const y = lineStartY + i * rowGap;
    const hash = shortHash(cm.message);
    const bucket = Math.min(BUCKETS - 1, i * 4 + 2);
    const dateStr = cm.date || "";
    const msgLines = wrapText(cm.message, 68).slice(0, 2);
    usedText += hash + cm.message + dateStr;

    const headPill =
      i === 0
        ? `<rect x="176" y="${y - 12}" width="114" height="22" rx="6" fill="${c.squares[0]}" stroke="${c.squares[3]}" stroke-width="1.2"/>
           <text x="233" y="${y + 3}" text-anchor="middle" font-size="12" fill="${c.squares[4]}">HEAD -&gt; main</text>`
        : "";
    const msgX = i === 0 ? 304 : 176;
    const firstMax = i === 0 ? 64 : 80;
    const lines = wrapText(cm.message, firstMax).slice(0, 2);
    const msgSvg = lines
      .map((ln, li) => `<text x="${msgX}" y="${y + 4 + li * 20}" font-size="15" fill="${c.text}">${esc(ln)}</text>`)
      .join("");

    rowsSvg += `<g class="p${bucket}">
      <rect x="60" y="${y - 8}" width="16" height="16" rx="4" fill="${i === 0 ? c.squares[4] : c.squares[2]}" stroke="${c.card}" stroke-width="2"/>
      <text x="96" y="${y + 4}" font-size="15" fill="${c.squares[3]}">${hash}</text>
      ${headPill}
      ${msgSvg}
      <text x="1226" y="${y + 4}" text-anchor="end" font-size="14" fill="${c.secondary}">${esc(dateStr)}</text>
    </g>`;
  });

  const body = `<text x="52" y="54" font-size="20" fill="${c.secondary}">${esc(title)}</text>${rowsSvg}`;
  return cardShell(1280, 360, body, theme, usedText, extraCss);
}

// --- 3. Stack Card (1280x330) — Larger Colourful Brand Icons ---
async function renderStack(theme) {
  const c = C[theme];
  const items = (config.stack || []).slice(0, 16);
  const title = "TECH STACK";
  let usedText = title;

  const extraCss = items
    .map((_, i) => {
      const t0 = (i * 1.3).toFixed(2);
      const t1 = (Number(t0) + 3.2).toFixed(2);
      return `@keyframes flip${i}{0%,${t0}%{opacity:0;transform:scaleX(0)} ${t1}%,88%{opacity:1;transform:scaleX(1)} 94%,100%{opacity:0;transform:scaleX(0)}}
      .f${i}{animation:flip${i} 12s cubic-bezier(.22,1,.36,1) infinite;transform-box:fill-box;transform-origin:center}`;
    })
    .join("\n");

  const tiles = items
    .map((name, i) => {
      usedText += name;
      const col = i % 8;
      const row = Math.floor(i / 8);
      const x = 52 + col * 149;
      const y = 86 + row * 112;
      const w = 134;
      const h = 98;
      return `<g class="f${i}">
        <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${c.card}" stroke="${c.border}" stroke-width="2"/>
        ${renderIcon(name, x + w / 2 - 20, y + 14, 40, theme)}
        <text x="${x + w / 2}" y="${y + 80}" text-anchor="middle" font-size="13" fill="${c.text}">${esc(name)}</text>
      </g>`;
    })
    .join("");

  const body = `<text x="52" y="54" font-size="22" fill="${c.text}">${title}</text>${tiles}`;
  return cardShell(1280, 330, body, theme, usedText, extraCss);
}

// --- 4. Stats Card (630x320) ---
async function renderStats(theme) {
  const c = C[theme];
  const s = data.stats || {};
  const title = "GITHUB STATS";
  const sampleLabel = isSample ? "Sample data" : "";
  const metrics = [
    ["Commits", s.commits || 0],
    ["PRs", s.pullRequests || 0],
    ["Issues", s.issues || 0],
    ["Stars", s.stars || 0],
    ["Repos", s.repositories || 0]
  ];
  let usedText = title + sampleLabel;

  let dropCss = "";
  let towersSvg = "";

  metrics.forEach(([label, val], i) => {
    const n = Number(val || 0);
    const numStr = fmt(n);
    usedText += label + numStr;
    const cx = 76 + i * 118;
    const blocks = n === 0 ? 1 : Math.min(8, Math.max(1, Math.round(Math.log10(n + 1) * 3.1)));
    const bw = 64;
    const bh = 16;
    const bgap = 4;
    const baseY = 250;

    for (let b = 0; b < blocks; b++) {
      const by = baseY - (b + 1) * (bh + bgap);
      const t0 = (i * 2 + b * 1.4).toFixed(2);
      const t1 = (Number(t0) + 3).toFixed(2);
      const cls = `drop_${i}_${b}`;
      dropCss += `@keyframes ${cls}{0%,${t0}%{opacity:0;transform:translateY(-22px)} ${t1}%,88%{opacity:1;transform:translateY(0)} 94%,100%{opacity:0;transform:translateY(8px)}}.${cls}{animation:${cls} 12s cubic-bezier(.22,1,.36,1) infinite}`;
      const fill = n === 0 ? c.squares[0] : c.squares[Math.min(4, 1 + Math.floor((b / 7) * 3.9))];
      towersSvg += `<rect class="${cls}" x="${cx - bw / 2}" y="${by}" width="${bw}" height="${bh}" rx="3" fill="${fill}"/>`;
    }

    const topY = baseY - blocks * (bh + bgap) - 10;
    const numBucket = Math.min(BUCKETS - 1, i * 3 + blocks);
    towersSvg += `<text class="p${numBucket}" x="${cx}" y="${topY}" text-anchor="middle" font-size="18" fill="${c.text}">${esc(numStr)}</text>`;
    towersSvg += `<text x="${cx}" y="282" text-anchor="middle" font-size="14" fill="${c.secondary}">${esc(label)}</text>`;
  });

  const sampleSvg = isSample
    ? `<rect x="492" y="30" width="106" height="24" rx="6" fill="${c.squares[0]}" stroke="${c.border}"/><text x="545" y="46" text-anchor="middle" font-size="11" fill="${c.secondary}">Sample data</text>`
    : "";

  const body = `<text x="34" y="50" font-size="20" fill="${c.text}">${title}</text>${sampleSvg}${towersSvg}`;
  return cardShell(630, 320, body, theme, usedText, dropCss);
}

// --- 5. Languages Card (630x320) ---
async function renderLanguages(theme) {
  const c = C[theme];
  const langs = (data.languages || []).slice(0, 6);
  const total = langs.reduce((a, b) => a + Number(b.size || 0), 0) || 1;
  const title = "LANGUAGES";
  const sampleLabel = isSample ? "Sample data" : "";
  let usedText = title + sampleLabel;

  const cellsColor = [];
  langs.forEach((l, idx) => {
    const count = Math.round((Number(l.size || 0) / total) * 100);
    const col = l.color || c.squares[(idx % 4) + 1];
    for (let k = 0; k < count && cellsColor.length < 100; k++) cellsColor.push(col);
  });
  while (cellsColor.length < 100) cellsColor.push(c.squares[0]);

  const gridSvg = cellsColor
    .map((fill, i) => {
      const gx = 38 + (i % 10) * 22;
      const gy = 76 + Math.floor(i / 10) * 22;
      const bucket = Math.min(BUCKETS - 1, Math.floor((i / 100) * BUCKETS));
      return `<rect class="p${bucket}" x="${gx}" y="${gy}" width="17" height="17" rx="3" fill="${fill}"/>`;
    })
    .join("");

  const legendSvg = langs
    .map((l, i) => {
      const pct = `${Number(l.percentage || 0).toFixed(1)}%`;
      const rowText = `${l.name} ${pct}`;
      usedText += rowText;
      const ly = 96 + i * 34;
      const col = l.color || c.squares[(i % 4) + 1];
      const bucket = Math.min(BUCKETS - 1, i * 3 + 2);
      return `<g class="p${bucket}">
        <rect x="292" y="${ly - 12}" width="14" height="14" rx="3" fill="${col}"/>
        <text x="316" y="${ly}" font-size="14" fill="${c.text}">${esc(l.name)}</text>
        <text x="592" y="${ly}" text-anchor="end" font-size="14" fill="${c.secondary}">${esc(pct)}</text>
      </g>`;
    })
    .join("");

  const sampleSvg = isSample
    ? `<rect x="492" y="30" width="106" height="24" rx="6" fill="${c.squares[0]}" stroke="${c.border}"/><text x="545" y="46" text-anchor="middle" font-size="11" fill="${c.secondary}">Sample data</text>`
    : "";

  const body = `<text x="34" y="50" font-size="20" fill="${c.text}">${title}</text>${sampleSvg}${gridSvg}${legendSvg}`;
  return cardShell(630, 320, body, theme, usedText);
}

// --- 6. Streak Card (1280x310) ---
async function renderStreak(theme) {
  const c = C[theme];
  const days = (data.contributions?.days || []).slice(-364);
  const title = "CONTRIBUTION STREAK";
  const sampleLabel = isSample ? "Sample data" : "";
  const st = data.streak || {};
  const totalStr = fmt(data.contributions?.total || 0);
  const curStr = `${fmt(st.current || 0)} days`;
  const longStr = `${fmt(st.longest || 0)} days`;
  const longDates =
    st.longestStreakStart && st.longestStreakEnd
      ? `${st.longestStreakStart} -> ${st.longestStreakEnd}`
      : st.longestStreakEnd || "—";
  const curDates =
    st.current > 0 && st.currentStreakStart && st.currentStreakEnd
      ? `${st.currentStreakStart} -> ${st.currentStreakEnd}`
      : "No active streak";
  const yearRange =
    days.length > 0 ? `${days[0].date} -> ${days[days.length - 1].date}` : "Last 12 months";

  let usedText =
    title + sampleLabel + "Total" + totalStr + yearRange + "Current" + curStr + curDates + "Longest" + longStr + longDates;

  let streakCss = "";
  let streakStep = 0;

  const cellsSvg = days
    .map((d, i) => {
      const col = Math.floor(i / 7);
      const row = i % 7;
      const x = 44 + col * 16;
      const y = 94 + row * 18;
      const count = Number(d.contributionCount || 0);
      const shadeIdx = count === 0 ? 0 : count < 3 ? 1 : count < 6 ? 2 : count < 10 ? 3 : 4;
      const inLongest =
        st.longestStreakStart &&
        st.longestStreakEnd &&
        d.date >= st.longestStreakStart &&
        d.date <= st.longestStreakEnd;

      if (inLongest) {
        const t0 = (13 + streakStep * 1.1).toFixed(2);
        const t1 = (Number(t0) + 2).toFixed(2);
        const cls = `ls_${streakStep}`;
        streakStep++;
        streakCss += `@keyframes ${cls}{0%,${t0}%{fill:${c.squares[1]};stroke:none;opacity:.45} ${t1}%,88%{fill:${c.squares[4]};stroke:${c.text};stroke-width:1.4;opacity:1} 94%,100%{fill:${c.squares[1]};stroke:none;opacity:.45}}.${cls}{animation:${cls} 12s ease-in-out infinite}`;
        return `<rect class="${cls}" x="${x}" y="${y}" width="13" height="13" rx="2.5" fill="${c.squares[4]}"/>`;
      }
      const bucket = Math.min(BUCKETS - 1, Math.floor((col / 52) * 12));
      return `<rect class="p${bucket}" x="${x}" y="${y}" width="13" height="13" rx="2.5" fill="${c.squares[shadeIdx]}"/>`;
    })
    .join("");

  const statsX = 918;
  const sideStats = `
    <g class="p14">
      <rect x="${statsX}" y="82" width="318" height="60" rx="10" fill="${c.card}" stroke="${c.border}"/>
      <text x="${statsX + 16}" y="106" font-size="12" fill="${c.secondary}">Total</text>
      <text x="${statsX + 16}" y="130" font-size="20" fill="${c.text}">${esc(totalStr)}</text>
      <text x="${statsX + 302}" y="122" text-anchor="end" font-size="11" fill="${c.secondary}">${esc(yearRange)}</text>
    </g>
    <g class="p16">
      <rect x="${statsX}" y="152" width="318" height="60" rx="10" fill="${c.card}" stroke="${c.border}"/>
      <text x="${statsX + 16}" y="176" font-size="12" fill="${c.secondary}">Current</text>
      <text x="${statsX + 16}" y="200" font-size="20" fill="${c.text}">${esc(curStr)}</text>
      <text x="${statsX + 302}" y="192" text-anchor="end" font-size="11" fill="${c.secondary}">${esc(curDates)}</text>
    </g>
    <g class="p18">
      <rect x="${statsX}" y="222" width="318" height="60" rx="10" fill="${c.card}" stroke="${c.squares[3]}"/>
      <text x="${statsX + 16}" y="246" font-size="12" fill="${c.squares[4]}">Longest</text>
      <text x="${statsX + 16}" y="270" font-size="20" fill="${c.text}">${esc(longStr)}</text>
      <text x="${statsX + 302}" y="262" text-anchor="end" font-size="11" fill="${c.secondary}">${esc(longDates)}</text>
    </g>
  `;

  const sampleSvg = isSample
    ? `<rect x="1130" y="30" width="106" height="24" rx="6" fill="${c.squares[0]}" stroke="${c.border}"/><text x="1183" y="46" text-anchor="middle" font-size="11" fill="${c.secondary}">Sample data</text>`
    : "";

  const body = `<text x="44" y="54" font-size="22" fill="${c.text}">${title}</text>${sampleSvg}${cellsSvg}${sideStats}`;
  return cardShell(1280, 310, body, theme, usedText, streakCss);
}

// --- 7. Projects Heading + 6 Public Repository Cards ---
async function renderProjectsHeading(theme) {
  const c = C[theme];
  const title = "BEHIND THE BUILDS";
  const subtitle = "Ideas turned into code. Experiments turned into projects.";
  const squares = Array.from({ length: 8 }, (_, i) => {
    const col = i % 4;
    const row = Math.floor(i / 4);
    return `<rect class="p${i * 2}" x="${44 + col * 18}" y="${30 + row * 18}" width="13" height="13" rx="3" fill="${c.squares[1 + (i % 4)]}"/>`;
  }).join("");
  const rightSquares = Array.from({ length: 4 }, (_, i) =>
    `<rect class="p${12 + i * 2}" x="${1146 + i * 22}" y="42" width="14" height="14" rx="3" fill="${c.squares[i + 1]}"/>`
  ).join("");
  const body = `${squares}
    <text class="p2" x="134" y="46" font-size="24" fill="${c.text}">${title}</text>
    <text class="p6" x="134" y="74" font-size="14" fill="${c.secondary}">${subtitle}</text>
    ${rightSquares}`;
  return cardShell(1280, 102, body, theme, title + subtitle);
}

const LANG_COLORS = {
  Java: "#b07219",
  JavaScript: "#f1e05a",
  Python: "#3572A5",
  TypeScript: "#3178c6"
};

const excludeSet = new Set((config.excludeRepos || []).map((n) => n.toLowerCase()));
const includeForks = Boolean(config.includeForks);
const featuredOrder = new Map((config.featuredRepos || []).map((n, idx) => [n.toLowerCase(), idx]));

function discoverProjects() {
  const seen = new Set();
  const discovered = [];
  for (const r of data.repositories || []) {
    const key = String(r.name || "").toLowerCase();
    if (!key || seen.has(key)) continue;
    if (excludeSet.has(key)) continue;
    if (!includeForks && (r.isFork || key === "first-contributions")) continue;
    seen.add(key);

    const tags = (r.topics && r.topics.length ? r.topics : (r.languages || []).filter((l) => l !== r.language)).slice(0, 3);
    const desc = r.description || r.readmeExcerpt || "Public GitHub repository.";
    discovered.push({
      name: r.name,
      repo: r.url || `https://github.com/${config.username}/${r.name}`,
      description: desc,
      language: r.language || "",
      languageColor: r.languageColor || LANG_COLORS[r.language] || "",
      tags
    });
  }

  if (featuredOrder.size > 0) {
    discovered.sort((a, b) => {
      const ia = featuredOrder.has(a.name.toLowerCase()) ? featuredOrder.get(a.name.toLowerCase()) : 9999;
      const ib = featuredOrder.has(b.name.toLowerCase()) ? featuredOrder.get(b.name.toLowerCase()) : 9999;
      return ia - ib;
    });
  }
  return discovered;
}

function resolveProjectMeta(project) {
  return {
    name: project.name,
    repo: project.repo || "",
    description: project.description || "",
    language: project.language || "",
    languageColor: project.languageColor || LANG_COLORS[project.language] || "",
    tags: (project.tags || []).slice(0, 3)
  };
}

async function renderProjectCard(rawProject, theme, idx) {
  const c = C[theme];
  const p = resolveProjectMeta(rawProject);
  const descLines = wrapText(p.description, 52).slice(0, 3);
  const tags = p.tags;
  const publicBadge = "Public";
  const arrow = p.repo ? "↗" : "";
  const usedText = p.name + publicBadge + arrow + descLines.join("") + p.language + tags.join("");

  // Recognizable repository book icon (24x24 scaled to 18x18)
  const repoIcon = `<g transform="translate(34,29) scale(0.78)">
    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20M4 19.5V5A2.5 2.5 0 0 1 6.5 2.5H20v19H6.5A2.5 2.5 0 0 1 4 19.5z" fill="none" stroke="${c.squares[3]}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  </g>`;

  const descSvg = descLines
    .map((ln, li) => `<text class="p${(idx * 2 + 4) % BUCKETS}" x="34" y="${120 + li * 21}" font-size="14" fill="${c.secondary}">${esc(ln)}</text>`)
    .join("");

  const langSvg = p.language
    ? `<g class="p${(idx * 2 + 6) % BUCKETS}">
        <circle cx="41" cy="226" r="6" fill="${p.languageColor || c.squares[3]}"/>
        <text x="55" y="231" font-size="14" fill="${c.text}">${esc(p.language)}</text>
      </g>`
    : "";

  const tagsStartX = p.language ? 170 : 34;
  const tagsSvg = tags
    .map((t, ti) => {
      const tx = tagsStartX + ti * 144;
      return `<g class="p${Math.min(BUCKETS - 1, idx * 2 + 8 + ti * 2)}">
        <rect x="${tx}" y="210" width="134" height="30" rx="8" fill="${c.squares[0]}" stroke="${c.border}"/>
        <text x="${tx + 67}" y="230" text-anchor="middle" font-size="12" fill="${c.text}">${esc(t)}</text>
      </g>`;
    })
    .join("");

  const body = `
    <g class="p${(idx * 2) % BUCKETS}">
      ${repoIcon}
      <rect x="64" y="28" width="66" height="22" rx="6" fill="${c.squares[0]}" stroke="${c.border}"/>
      <text x="97" y="43" text-anchor="middle" font-size="11" fill="${c.secondary}">${publicBadge}</text>
      <text x="594" y="46" text-anchor="end" font-size="20" fill="${c.squares[3]}">${arrow}</text>
    </g>
    <text class="p${(idx * 2 + 2) % BUCKETS}" x="34" y="86" font-size="22" fill="${c.text}">${esc(p.name)}</text>
    ${descSvg}
    ${langSvg}
    ${tagsSvg}
  `;
  return cardShell(630, 266, body, theme, usedText);
}

// --- 8. Links (4 individual button cards with larger brand-colored logos) ---
async function renderLinkCard(label, url, theme, idx) {
  const c = C[theme];
  const active = Boolean(url);
  const sub = active ? (label === "GitHub" ? `@${config.username}` : "Open profile") : "Not linked";
  const arrow = active ? "↗" : "";
  const usedText = label + sub + arrow;
  const bucket = Math.min(BUCKETS - 1, idx * 4 + 2);
  const body = `
    <g class="p${bucket}">
      ${renderIcon(label, 22, 34, 42, theme)}
      <text x="80" y="50" font-size="19" fill="${c.text}">${esc(label)}</text>
      <text x="80" y="74" font-size="13" fill="${c.secondary}">${esc(sub)}</text>
      <text x="282" y="44" text-anchor="end" font-size="16" fill="${active ? c.squares[3] : c.secondary}">${arrow}</text>
      <rect x="272" y="70" width="10" height="10" rx="2.5" fill="${active ? c.squares[3] : c.squares[0]}"/>
    </g>
  `;
  return cardShell(305, 112, body, theme, usedText);
}

// --- 9. Footer Card (1280x150) ---
async function renderFooter(theme) {
  const c = C[theme];
  const cmd = "$ node profile/render.mjs";
  const doneText = "Profile cards ready";
  const usedText = cmd + doneText;

  const totalBars = 36;
  const barsSvg = Array.from({ length: totalBars }, (_, i) => {
    const bx = 46 + i * 24;
    const bucket = Math.min(BUCKETS - 1, Math.floor((i / totalBars) * 18));
    return `<rect class="p${bucket}" x="${bx}" y="78" width="18" height="18" rx="3" fill="${c.squares[Math.min(4, 1 + Math.floor((i / totalBars) * 4))]}"/>`;
  }).join("");

  const body = `
    <text class="p0" x="46" y="52" font-size="20" fill="${c.text}">${esc(cmd)}</text>
    ${barsSvg}
    <text class="p20" x="934" y="93" font-size="18" fill="${c.squares[4]}">${esc(doneText)}</text>
  `;
  return cardShell(1280, 150, body, theme, usedText);
}

// --- Render All Cards ---
await writePair(path.join(OUT, "header.svg"), await renderHeader("light"), await renderHeader("dark"));
await writePair(path.join(OUT, "about.svg"), await renderAbout("light"), await renderAbout("dark"));
await writePair(path.join(OUT, "stack.svg"), await renderStack("light"), await renderStack("dark"));
await writePair(path.join(OUT, "stats.svg"), await renderStats("light"), await renderStats("dark"));
await writePair(path.join(OUT, "languages.svg"), await renderLanguages("light"), await renderLanguages("dark"));
await writePair(path.join(OUT, "streak.svg"), await renderStreak("light"), await renderStreak("dark"));
await writePair(path.join(OUT, "projects-heading.svg"), await renderProjectsHeading("light"), await renderProjectsHeading("dark"));
await writePair(path.join(OUT, "footer.svg"), await renderFooter("light"), await renderFooter("dark"));

// Remove stale project cards before writing current 6
for (const f of await fs.readdir(PROJECT_OUT)) {
  if (f.endsWith(".svg")) await fs.unlink(path.join(PROJECT_OUT, f));
}

const projects = discoverProjects();
for (let i = 0; i < projects.length; i++) {
  const p = projects[i];
  await writePair(
    path.join(PROJECT_OUT, `${safe(p.name)}.svg`),
    await renderProjectCard(p, "light", i),
    await renderProjectCard(p, "dark", i)
  );
}

// Remove stale link cards before writing active ones
for (const f of await fs.readdir(LINK_OUT)) {
  if (f.endsWith(".svg")) await fs.unlink(path.join(LINK_OUT, f));
}

const linkDefs = [
  ["Instagram", config.links?.instagram || ""],
  ["GitHub", config.links?.github || ""],
  ["LinkedIn", config.links?.linkedin || ""],
  ["Email", config.links?.email ? `mailto:${config.links.email}` : ""]
].filter(([, url]) => Boolean(url));

for (let i = 0; i < linkDefs.length; i++) {
  const [label, url] = linkDefs[i];
  await writePair(
    path.join(LINK_OUT, `${safe(label)}.svg`),
    await renderLinkCard(label, url, "light", i),
    await renderLinkCard(label, url, "dark", i)
  );
}

// --- Write README.md ---
const picture = (rel, alt, width) => `<picture>
  <source media="(prefers-color-scheme: dark)" srcset="profile/cards/${rel.replace(".svg", ".dark.svg")}">
  <img src="profile/cards/${rel}" width="${width}" alt="${esc(alt)}" />
</picture>`;

const projectHtml = projects
  .map((raw) => {
    const p = resolveProjectMeta(raw);
    const rel = `projects/${safe(p.name)}.svg`;
    const pic = picture(rel, `${p.name} — ${p.description}`, "49%");
    return p.repo ? `<a href="${esc(p.repo)}">\n  ${pic}\n</a>` : pic;
  })
  .join("\n");

const linksHtml = linkDefs
  .map(([label, url]) => {
    const rel = `links/${safe(label)}.svg`;
    const pic = picture(rel, `${label} link button`, "23%");
    return url ? `<a href="${esc(url)}">\n  ${pic}\n</a>` : pic;
  })
  .join("\n");

const readme = `<!-- Generated by profile/render.mjs. Edit profile/config.json instead. -->

${picture("header.svg", "Aditya pixel portrait and animated header", "100%")}

${picture("about.svg", "About me as a git log graph", "100%")}

${picture("stack.svg", "Technology stack tiles", "100%")}

<p align="center">
${picture("stats.svg", "GitHub activity statistics", "49%")}
${picture("languages.svg", "Programming languages distribution", "49%")}
</p>

${picture("streak.svg", "GitHub contribution calendar and streak", "100%")}

${picture("projects-heading.svg", "Behind the Builds — projects heading", "100%")}

<p align="left">
${projectHtml}
</p>

<p align="center">
${linksHtml}
</p>

${picture("footer.svg", "Profile cards generator terminal footer", "100%")}
`;

await fs.writeFile(path.join(ROOT, "README.md"), readme, "utf8");
console.log(`Rendered all cards (${isSample ? "Sample data" : "Live GitHub data"}) and updated README.md.`);
