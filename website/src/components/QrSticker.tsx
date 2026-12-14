import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { motion } from "motion/react";

interface Props {
  payload: string;
  label: string;
  sub?: string;
  stamp?: { ok: boolean; text: string; key: string; warn?: boolean };
  className?: string;
}

/** A merchant QR sticker: white printed card, the real code, the shop name under it. */
export function QrSticker({ payload, label, sub, stamp, className }: Props) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    let live = true;
    QRCode.toString(payload, { type: "svg", errorCorrectionLevel: "M", margin: 0, color: { dark: "#1d1d1f", light: "#0000" } })
      .then((s) => live && setSvg(s))
      .catch(() => live && setSvg(""));
    return () => {
      live = false;
    };
  }, [payload]);

  return (
    <figure className={`sticker ${className ?? ""}`}>
      <div className="sticker-code" role="img" aria-label={`QR code for ${label}`} dangerouslySetInnerHTML={{ __html: svg }} />
      <figcaption>
        <span className="sticker-label">{label}</span>
        {sub && <span className="sticker-sub">{sub}</span>}
      </figcaption>
      {stamp && (
        <motion.span
          key={stamp.key}
          className={`stamp ${stamp.warn ? "stamp-warn" : stamp.ok ? "stamp-ok" : "stamp-bad"}`}
          aria-hidden="true"
          initial={{ opacity: 0, scale: 1.5, filter: "blur(6px)" }}
          animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
          transition={{ type: "spring", bounce: 0, duration: 0.45 }}
        >
          {stamp.text}
        </motion.span>
      )}
    </figure>
  );
}
