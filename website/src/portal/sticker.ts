/**
 * The printed sticker, drawn as one self-contained SVG string: the same markup is the on-screen preview,
 * the print sheet and the downloaded file. Layout matches the app's Sticker component
 * (apps/mobile/src/components/Sticker.tsx). Units are a 100-wide viewBox; print size is set in millimetres.
 */
import QRCode from "qrcode";

export type StickerTemplate = "card" | "poster" | "minimal";
export type StickerColor = "green" | "ink" | "blue" | "red" | "amber" | "purple";
export type StickerSize = "small" | "medium" | "large";
export interface StickerDesign { template: StickerTemplate; color: StickerColor; headline: string; showTill: boolean; size: StickerSize }

export const STICKER_COLORS: { id: StickerColor; hex: string; name: string }[] = [
  { id: "green", hex: "#0B7A4B", name: "Green" },
  { id: "ink", hex: "#1D1D1F", name: "Black" },
  { id: "blue", hex: "#0A58C2", name: "Blue" },
  { id: "red", hex: "#B42318", name: "Red" },
  { id: "amber", hex: "#A35200", name: "Amber" },
  { id: "purple", hex: "#6B3FA0", name: "Purple" },
];
export const TEMPLATES: { id: StickerTemplate; name: string }[] = [
  { id: "card", name: "Card" },
  { id: "poster", name: "Poster" },
  { id: "minimal", name: "Plain" },
];
export const SIZES: { id: StickerSize; name: string; mm: number }[] = [
  { id: "small", name: "Small", mm: 60 },
  { id: "medium", name: "Medium", mm: 100 },
  { id: "large", name: "Large", mm: 148 },
];
export const DEFAULT_DESIGN: StickerDesign = { template: "card", color: "green", headline: "Scan to pay", showTill: true, size: "medium" };
export const SAFETY_LINE = "Your phone shows the shop name before you pay. If it is not this shop, do not pay.";
export const HEADLINE_RE = /^[\p{L}\p{N} .,'!&?-]+$/u;
export const NAME_RE = /^[\p{L}\p{N} .,'&()#/-]+$/u;

export const hexOf = (c: StickerColor) => STICKER_COLORS.find((x) => x.id === c)?.hex ?? "#0B7A4B";
export const mmOf = (s: StickerSize) => SIZES.find((x) => x.id === s)?.mm ?? 100;

// Same density as a signed payload, so an unissued preview looks like the real sticker.
const PREVIEW_PAYLOAD = "00020101021126410012ug.smqr.pay0109MRC0001230202T15204581253038005802UG5917PREVIEW STICKER6007KAMPALA8041000ksmqr-1010917971635000306A1B2C3D48100Z85PREVIEWONLYNOTPAYABLE6304ABCD";

const FONT = `-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Inter Variable', 'Helvetica Neue', Arial, sans-serif`;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Greedy word wrap by an average glyph width. Good enough for short shop names and one fixed sentence. */
function wrap(text: string, size: number, width: number, maxLines: number, avg = 0.56): string[] {
  const perLine = Math.max(4, Math.floor(width / (size * avg)));
  const lines: string[] = [];
  let cur = "";
  for (const word of text.split(/\s+/)) {
    const next = cur ? `${cur} ${word}` : word;
    if (next.length <= perLine || !cur) cur = next;
    else { lines.push(cur); cur = word; }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = kept[maxLines - 1].replace(/.{0,1}$/, "…");
    return kept;
  }
  return lines;
}

/** Font size that fits one line into `width`, never above `max`. */
const fit = (text: string, max: number, width: number, avg = 0.6) => Math.min(max, width / Math.max(1, text.length * avg));

function qrPath(payload: string, x: number, y: number, size: number) {
  const qr = QRCode.create(payload, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const s = size / n;
  let d = "";
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.modules.get(r, c)) d += `M${(x + c * s).toFixed(3)} ${(y + r * s).toFixed(3)}h${s.toFixed(3)}v${s.toFixed(3)}h-${s.toFixed(3)}z`;
    }
  }
  return `<path d="${d}" fill="#111111" shape-rendering="crispEdges"/>`;
}

function textLines(lines: string[], x: number, y: number, size: number, lh: number, attrs: string) {
  return lines.map((l, i) => `<text x="${x}" y="${(y + i * lh).toFixed(2)}" font-size="${size.toFixed(2)}" text-anchor="middle" ${attrs}>${esc(l)}</text>`).join("");
}

export interface StickerInput { design: StickerDesign; shop: string; merchantCode: string; till: string; payload?: string | null }

/** Returns the SVG markup and its height in viewBox units (width is always 100). */
export function stickerSvg({ design, shop, merchantCode, till, payload }: StickerInput, opts: { widthAttr?: string; title?: string } = {}) {
  const c = hexOf(design.color);
  const value = payload || PREVIEW_PAYLOAD;
  const tillLine = design.showTill ? `${merchantCode} · Till ${till}` : merchantCode;
  const W = 100;
  const inner = 86;
  let body = "";
  let H = 0;

  if (design.template === "poster") {
    const hs = 9.5;
    const head = wrap(design.headline, hs, inner, 2, 0.6);
    let y = 7 + hs;
    const headSvg = textLines(head, 50, y, hs, hs * 1.08, `font-weight="800" fill="#FFFFFF" letter-spacing="-0.2"`);
    y += (head.length - 1) * hs * 1.08 + 5;
    const panel = 68;
    const panelSvg = `<rect x="${(W - panel) / 2}" y="${y}" width="${panel}" height="${panel}" rx="5" fill="#FFFFFF"/>` + qrPath(value, (W - panel) / 2 + 5, y + 5, panel - 10);
    y += panel + 9;
    const name = wrap(shop, 6.8, inner, 2, 0.58);
    const nameSvg = textLines(name, 50, y, 6.8, 7.6, `font-weight="700" fill="#FFFFFF"`);
    y += (name.length - 1) * 7.6 + 5.4;
    const tillSvg = `<text x="50" y="${y}" font-size="4" text-anchor="middle" font-weight="600" fill="#FFFFFF" fill-opacity="0.82" letter-spacing="0.15">${esc(tillLine)}</text>`;
    y += 7.5;
    const safe = wrap(SAFETY_LINE, 3.4, inner, 3, 0.5);
    const safeSvg = textLines(safe, 50, y, 3.4, 4.8, `fill="#FFFFFF" fill-opacity="0.9"`);
    y += (safe.length - 1) * 4.8 + 7;
    H = y;
    body = `<rect width="${W}" height="${H}" rx="6" fill="${c}"/>` + headSvg + panelSvg + nameSvg + tillSvg + safeSvg;
  } else if (design.template === "minimal") {
    const hs = fit(design.headline, 6, inner);
    let y = 8 + hs;
    const headSvg = `<text x="50" y="${y}" font-size="${hs.toFixed(2)}" text-anchor="middle" font-weight="700" fill="${c}">${esc(design.headline)}</text>`;
    y += 4.5;
    const q = 66;
    const qrSvg = qrPath(value, (W - q) / 2, y, q);
    y += q + 9;
    const name = wrap(shop, 6.8, inner, 2, 0.58);
    const nameSvg = textLines(name, 50, y, 6.8, 7.6, `font-weight="700" fill="#1D1D1F"`);
    y += (name.length - 1) * 7.6 + 5.4;
    const tillSvg = `<text x="50" y="${y}" font-size="4" text-anchor="middle" font-weight="600" fill="#6E6E73" letter-spacing="0.15">${esc(tillLine)}</text>`;
    y += 7.5;
    const safe = wrap(SAFETY_LINE, 3.4, inner, 3, 0.5);
    const safeSvg = textLines(safe, 50, y, 3.4, 4.8, `fill="#6E6E73"`);
    y += (safe.length - 1) * 4.8 + 7;
    H = y;
    body = `<rect x="0.6" y="0.6" width="${W - 1.2}" height="${H - 1.2}" rx="5" fill="#FFFFFF" stroke="${c}" stroke-width="1.2"/>` + headSvg + qrSvg + nameSvg + tillSvg + safeSvg;
  } else {
    const band = 15;
    const hs = fit(design.headline, 8, inner);
    const headSvg = `<text x="50" y="${(band / 2 + hs * 0.36).toFixed(2)}" font-size="${hs.toFixed(2)}" text-anchor="middle" font-weight="800" fill="#FFFFFF" letter-spacing="-0.15">${esc(design.headline)}</text>`;
    let y = band + 6;
    const q = 64;
    const qrSvg = qrPath(value, (W - q) / 2, y, q);
    y += q + 9;
    const name = wrap(shop, 6.8, inner, 2, 0.58);
    const nameSvg = textLines(name, 50, y, 6.8, 7.6, `font-weight="700" fill="#1D1D1F"`);
    y += (name.length - 1) * 7.6 + 5.4;
    const tillSvg = `<text x="50" y="${y}" font-size="4" text-anchor="middle" font-weight="600" fill="#6E6E73" letter-spacing="0.15">${esc(tillLine)}</text>`;
    y += 5;
    const footTop = y;
    const safe = wrap(SAFETY_LINE, 3.4, inner, 3, 0.5);
    const safeSvg = textLines(safe, 50, footTop + 7, 3.4, 4.8, `fill="#3A3A3C"`);
    H = footTop + 7 + (safe.length - 1) * 4.8 + 5;
    body =
      `<defs><clipPath id="k"><rect width="${W}" height="${H}" rx="6"/></clipPath></defs>` +
      `<g clip-path="url(#k)"><rect width="${W}" height="${H}" fill="#FFFFFF"/><rect width="${W}" height="${band}" fill="${c}"/>` +
      `<rect y="${footTop}" width="${W}" height="${H - footTop}" fill="${c}" fill-opacity="0.08"/></g>` +
      `<rect x="0.15" y="0.15" width="${W - 0.3}" height="${H - 0.3}" rx="5.9" fill="none" stroke="#E3E3E8" stroke-width="0.3"/>` +
      headSvg + qrSvg + nameSvg + tillSvg + safeSvg;
  }

  H = Math.ceil(H * 10) / 10;
  const title = opts.title ?? `${design.headline}. ${shop}. ${tillLine}.`;
  const width = opts.widthAttr ? ` width="${opts.widthAttr}" height="${opts.widthAttr.replace(/[\d.]+/, (n) => String((Number(n) * H) / W))}"` : "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"${width} role="img" font-family="${FONT}"><title>${esc(title)}</title>${body}</svg>`;
  return { svg, height: H };
}

/** Download helpers. PNG renders the SVG on a canvas at print resolution (300 dpi for the chosen size). */
export function downloadSvg(input: StickerInput, file: string) {
  const mm = mmOf(input.design.size);
  const { svg } = stickerSvg(input, { widthAttr: `${mm}mm` });
  save(new Blob([svg], { type: "image/svg+xml" }), `${file}.svg`);
}

export async function downloadPng(input: StickerInput, file: string) {
  const mm = mmOf(input.design.size);
  const px = Math.round((mm / 25.4) * 300);
  const { svg, height } = stickerSvg(input);
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = px;
  canvas.height = Math.round((px * height) / 100);
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
  if (blob) save(blob, `${file}.png`);
}

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const fileName = (merchantCode: string, till: string) => `smqr-${merchantCode}-${till}`.toLowerCase().replace(/[^a-z0-9-]/g, "");
