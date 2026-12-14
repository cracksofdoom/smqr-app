import { mmOf, stickerSvg, type StickerInput } from "../sticker";

/**
 * Prints one sticker at its true size in millimetres. The sheet is a temporary node that the print
 * stylesheet shows on its own; everything else on the page is hidden while printing.
 */
export function printSticker(input: StickerInput, copies = 1) {
  const mm = mmOf(input.design.size);
  const sheet = document.createElement("div");
  sheet.className = "print-sheet";
  const one = stickerSvg(input, { widthAttr: `${mm}mm` }).svg;
  sheet.innerHTML = Array.from({ length: copies }, () => `<div class="print-item">${one}</div>`).join("");
  document.body.appendChild(sheet);
  const done = () => { sheet.remove(); window.removeEventListener("afterprint", done); };
  window.addEventListener("afterprint", done);
  // Let the SVG lay out before the print dialog snapshots the page.
  requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
}
