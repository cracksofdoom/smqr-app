/**
 * The site's motion primitives. Every one is a critically damped spring or a scroll-linked value, every one
 * reads the same way in reverse, and every one collapses to a plain fade (or nothing) under reduced motion.
 */
import { Fragment, useEffect, useRef, type ReactNode } from "react";
import {
  animate,
  motion,
  useInView,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useTransform,
  type MotionValue,
} from "motion/react";

/** Entrance spring: no overshoot, settles in about half a second. */
export const settle = { type: "spring", bounce: 0, duration: 0.7 } as const;

/** Props for anything that rises into place the first time it scrolls into view. */
export function rise(delay = 0, distance = 28) {
  return {
    initial: { opacity: 0, y: distance, filter: "blur(8px)" },
    whileInView: { opacity: 1, y: 0, filter: "blur(0px)" },
    viewport: { once: true, amount: 0.25 },
    transition: { ...settle, delay },
  } as const;
}

type Heading = "h1" | "h2" | "p";

/**
 * A heading whose words arrive one after another, each lifting out of a soft blur. Screen readers get the whole
 * sentence once, from the label; the animated words are hidden from them.
 */
export function Title({
  as = "h1",
  children,
  className,
  id,
  delay = 0,
  onMount = false,
}: {
  as?: Heading;
  children: string;
  className?: string;
  id?: string;
  delay?: number;
  /** Play on load rather than when scrolled into view (for the first screen). */
  onMount?: boolean;
}) {
  const Tag = motion[as];
  const reduce = useReducedMotion();
  const words = children.split(" ");
  const shown = { opacity: 1, y: "0em", filter: "blur(0px)" };
  const hidden = reduce ? { opacity: 0 } : { opacity: 0, y: "0.35em", filter: "blur(10px)" };
  const play = onMount ? { animate: "shown" } : { whileInView: "shown", viewport: { once: true, amount: 0.6 } };
  return (
    <Tag id={id} className={className} aria-label={children} initial="hidden" {...play}>
      {words.map((w, i) => (
        <Fragment key={i}>
          <span aria-hidden="true" className="word-clip">
            <motion.span className="word" variants={{ hidden, shown }} transition={{ ...settle, delay: delay + i * 0.06 }}>
              {w}
            </motion.span>
          </span>
          {i < words.length - 1 && " "}
        </Fragment>
      ))}
    </Tag>
  );
}

/**
 * Text that fills in word by word as it is scrolled through, then stays. Each segment keeps its own final colour,
 * so the muted second sentence of a statement ends muted.
 */
export function ScrollWords({ segments, className, id }: { segments: { text: string; muted?: boolean }[]; className?: string; id?: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.9", "end 0.55"] });
  const all = segments.flatMap((s) => s.text.split(" ").map((w) => ({ w, muted: !!s.muted })));
  const label = segments.map((s) => s.text).join(" ");
  return (
    <h2 ref={ref} id={id} className={className} aria-label={label}>
      {all.map(({ w, muted }, i) => (
        <Word key={i} progress={scrollYProgress} range={[i / all.length, (i + 1) / all.length]} muted={muted} still={!!reduce}>
          {w}
        </Word>
      ))}
    </h2>
  );
}

function Word({ children, progress, range, muted, still }: { children: string; progress: MotionValue<number>; range: [number, number]; muted: boolean; still: boolean }) {
  const opacity = useTransform(progress, range, [0.3, 1]);
  return (
    <>
      <motion.span aria-hidden="true" className={muted ? "muted" : undefined} style={still ? undefined : { opacity }}>
        {children}
      </motion.span>{" "}
    </>
  );
}

/** A number that counts up to its value the first time it is seen. */
export function CountUp({ to, duration = 1.2 }: { to: number; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.6 });
  const reduce = useReducedMotion();
  const value = useMotionValue(reduce ? to : 0);
  const text = useTransform(value, (v) => Math.round(v).toLocaleString("en-US"));
  useEffect(() => {
    if (!inView || reduce) return;
    const c = animate(value, to, { duration, ease: [0.22, 1, 0.36, 1] });
    return () => c.stop();
  }, [inView, reduce, to, duration, value]);
  return (
    <>
      <motion.span ref={ref} aria-hidden="true">
        {text}
      </motion.span>
      <span className="sr-only">{to.toLocaleString("en-US")}</span>
    </>
  );
}

/** A block that rises into place on first view. */
export function Reveal({ children, delay, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div className={className} {...rise(delay)}>
      {children}
    </motion.div>
  );
}
