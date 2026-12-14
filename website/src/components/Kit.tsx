/**
 * Shared layout pieces for the inner pages: an opening hero, section heads, and a basic phone for the USSD
 * flow. One vocabulary across pages, so Merchants, Protocol, Try and Research read as one product.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useInView, useReducedMotion } from "motion/react";
import { Title, rise, settle } from "./Motion";

/** A page's first screen. `stage` sets it on black; `visual` sits beside the copy on wide screens, below it on narrow ones. */
export function PageHero({
  eyebrow,
  title,
  id,
  sub,
  children,
  visual,
  stage = false,
  centered = false,
}: {
  eyebrow: string;
  title: string;
  id: string;
  sub: ReactNode;
  children?: ReactNode;
  visual?: ReactNode;
  stage?: boolean;
  centered?: boolean;
}) {
  return (
    <header className={`ph${stage ? " ph-stage" : ""}${centered ? " ph-centered" : ""}${visual ? " ph-split" : ""}`} aria-labelledby={id}>
      <div className="wrap ph-inner">
        <div className="ph-copy">
          <motion.p className="ph-eyebrow" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={settle}>
            {eyebrow}
          </motion.p>
          <Title id={id} onMount delay={0.06}>
            {title}
          </Title>
          <motion.div
            className="ph-sub"
            initial={{ opacity: 0, y: 12, filter: "blur(6px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            transition={{ ...settle, delay: 0.45 }}
          >
            {sub}
          </motion.div>
          {children && (
            <motion.div className="ph-extra" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...settle, delay: 0.6 }}>
              {children}
            </motion.div>
          )}
        </div>
        {visual && <div className="ph-visual">{visual}</div>}
      </div>
    </header>
  );
}

/** A section's eyebrow, headline and optional intro. The headline reveals word by word. */
export function SecHead({ eyebrow, title, id, intro, center }: { eyebrow: string; title: string; id: string; intro?: ReactNode; center?: boolean }) {
  return (
    <div className={`sec-head${center ? " sec-head-center" : ""}`}>
      <motion.p className="sec-eyebrow" {...rise(0, 10)}>
        {eyebrow}
      </motion.p>
      <Title as="h2" id={id}>
        {title}
      </Title>
      {intro && (
        <motion.div className="sec-intro" {...rise(0.2, 14)}>
          {intro}
        </motion.div>
      )}
    </div>
  );
}

/** A basic feature phone showing a USSD screen: the device most merchants actually use. */
export function FeaturePhone({ lines, label }: { lines: string[]; label: string }) {
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];
  return (
    <figure className="fphone" aria-label={label}>
      <div className="fphone-body">
        <div className="fphone-screen">
          {lines.map((l, i) => (
            <p key={l} className={i === 0 ? "fphone-head" : undefined}>
              {l}
            </p>
          ))}
          <p className="fphone-input">
            Reply<span className="fphone-caret" aria-hidden="true" />
          </p>
        </div>
        <div className="fphone-nav" aria-hidden="true">
          <span />
          <span className="fphone-dpad" />
          <span />
        </div>
        <div className="fphone-keys" aria-hidden="true">
          {keys.map((k) => (
            <span key={k}>{k}</span>
          ))}
        </div>
      </div>
    </figure>
  );
}

export interface Chapter {
  id: string;
  eyebrow: string;
  title: string;
  lead: string;
  body: ReactNode;
  visual: ReactNode;
}

/**
 * Scrollytelling: the text scrolls, the device stays. On wide screens one sticky stage swaps to the visual of the
 * chapter in view. On narrow screens each chapter carries its own visual inline, and the stage is not rendered.
 */
export function Chapters({ items }: { items: Chapter[] }) {
  const [active, setActive] = useState(0);
  const reduce = useReducedMotion();
  return (
    <div className="wrap chapters">
      <div className="chapters-stage">
        <div className="chapters-sticky">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={items[active].id}
              className="chapters-visual"
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 30, scale: 0.95, filter: "blur(10px)" }}
              animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -20, scale: 0.97, filter: "blur(6px)" }}
              transition={settle}
            >
              {items[active].visual}
            </motion.div>
          </AnimatePresence>
          <ol className="chapters-dots" aria-label="Chapters">
            {items.map((c, i) => (
              <li key={c.id}>
                <a href={`#${c.id}`} aria-current={i === active ? "step" : undefined} aria-label={c.eyebrow}>
                  {i === active && <motion.span layoutId="chapter-dot" className="chapters-dot-on" transition={settle} />}
                </a>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <div className="chapters-text">
        {items.map((c, i) => (
          <ChapterBlock key={c.id} chapter={c} onEnter={() => setActive(i)} />
        ))}
      </div>
    </div>
  );
}

function ChapterBlock({ chapter, onEnter }: { chapter: Chapter; onEnter: () => void }) {
  const ref = useRef<HTMLElement>(null);
  const inView = useInView(ref, { margin: "-45% 0px -45% 0px" });
  useEffect(() => {
    if (inView) onEnter();
  }, [inView, onEnter]);
  return (
    <section ref={ref} id={chapter.id} className="chapter" aria-labelledby={`${chapter.id}-title`}>
      <div className="chapter-inline">{chapter.visual}</div>
      <motion.div {...rise(0, 20)}>
        <p className="sec-eyebrow">{chapter.eyebrow}</p>
        <h2 id={`${chapter.id}-title`} className="chapter-title">
          {chapter.title}
        </h2>
        <p className="chapter-lead">{chapter.lead}</p>
        <div className="chapter-body">{chapter.body}</div>
      </motion.div>
    </section>
  );
}
