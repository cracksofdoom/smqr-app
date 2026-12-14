import { motion, useReducedMotion } from "motion/react";
import { useRoot } from "../site";
import { settle } from "./Motion";

/** Screens that were also captured in the app's dark appearance. */
const DARK = new Set(["confirm-verified", "home", "merchant-home"]);

interface Props {
  src: string;
  alt: string;
  caption?: React.ReactNode;
  className?: string;
  eager?: boolean;
  /** Skip the scroll-in arrival (the hero animates its own phone). */
  still?: boolean;
}

/**
 * A real app screenshot in a thin device bezel. Where the app was also captured in dark mode, the screen follows
 * the site's theme. The device arrives the first time it is seen: a small scale-up out of a soft blur.
 */
export function Phone({ src, alt, caption, className, eager, still }: Props) {
  const root = useRoot();
  const reduce = useReducedMotion();
  const img = (name: string, cls?: string) => (
    <img
      className={cls}
      src={`${root}screenshots/${name}.jpg`}
      alt={alt}
      width={720}
      height={1565}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
    />
  );
  const arrive =
    still || reduce
      ? {}
      : {
          initial: { opacity: 0, scale: 0.94, filter: "blur(12px)" },
          whileInView: { opacity: 1, scale: 1, filter: "blur(0px)" },
          viewport: { once: true, amount: 0.2 },
          transition: settle,
        };
  return (
    <figure className={`phone ${className ?? ""}`}>
      <motion.div className={`phone-body${DARK.has(src) ? " has-dark" : ""}`} {...arrive}>
        {DARK.has(src) ? (
          <>
            {img(src, "shot-light")}
            {img(`${src}-dark`, "shot-dark")}
          </>
        ) : (
          img(src)
        )}
      </motion.div>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}
