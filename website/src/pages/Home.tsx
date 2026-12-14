import { useRef } from "react";
import { motion, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
import { E2, rebuild } from "../lib/code";
import { Phone } from "../components/Phone";
import { QrSticker } from "../components/QrSticker";
import { Check, GitHubMark } from "../components/Marks";
import { CountUp, ScrollWords, Title, rise, settle } from "../components/Motion";
import { More, REPO, useHref } from "../site";

const TAMPERED = rebuild(E2, (t, v) => (t === "54" ? "50000" : v));

/** What the phone checked, in the order the verifier checks it. */
const CHECKS = [
  { title: "Signature valid", detail: "Ed25519, by the payment provider" },
  { title: "Location matches", detail: "The shop is where the code says" },
  { title: "Shop shown first", detail: "You confirm it before your PIN" },
];

/**
 * The first screen. A printed sticker, a line from it to the phone, and the phone saying whose shop it is. The
 * sequence plays once on load: the sticker is scanned, the line draws, and the three checks come out of the phone.
 * Scrolling moves the layers at different speeds; a fine pointer tilts the phone a few degrees.
 */
function Hero() {
  const href = useHref();
  const ref = useRef<HTMLElement>(null);
  const reduce = !!useReducedMotion();

  const { scrollYProgress: p } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const still = (a: number) => [a, a];
  const phoneY = useTransform(p, [0, 1], reduce ? still(0) : [0, -140]);
  const stickerY = useTransform(p, [0, 1], reduce ? still(0) : [0, 90]);
  const stickerR = useTransform(p, [0, 1], reduce ? still(-6) : [-6, -13]);
  const checksY = useTransform(p, [0, 1], reduce ? still(0) : [0, -70]);
  const copyY = useTransform(p, [0, 0.6], reduce ? still(0) : [0, 60]);
  const copyFade = useTransform(p, [0, 0.55], reduce ? still(1) : [1, 0]);

  // Pointer tilt, on springs so it follows the hand and can be caught mid-motion.
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const tiltY = useSpring(useTransform(mx, [-0.5, 0.5], [-6, 6]), { bounce: 0, duration: 0.6 });
  const tiltX = useSpring(useTransform(my, [-0.5, 0.5], [4, -4]), { bounce: 0, duration: 0.6 });
  const onMove = (e: React.PointerEvent) => {
    if (reduce || e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    mx.set((e.clientX - r.left) / r.width - 0.5);
    my.set((e.clientY - r.top) / r.height - 0.5);
  };
  const onLeave = () => {
    mx.set(0);
    my.set(0);
  };

  const enter = (delay: number, from: Record<string, number | string>) => ({
    initial: reduce ? { opacity: 0 } : { opacity: 0, ...from },
    animate: { opacity: 1, x: 0, y: 0, scale: 1, rotate: 0, filter: "blur(0px)" },
    transition: { ...settle, delay },
  });

  return (
    <section className="hero" aria-labelledby="hero-title" ref={ref} onPointerMove={onMove} onPointerLeave={onLeave}>
      <motion.div className="wrap hero-copy" style={{ y: copyY, opacity: copyFade }}>
        <motion.p className="eyebrow" {...enter(0, { y: 10 })}>
          Research from Makerere University
        </motion.p>
        <Title id="hero-title" onMount delay={0.08}>
          A QR code that proves whose shop it is.
        </Title>
        <motion.p className="hero-sub" {...enter(0.5, { y: 14, filter: "blur(6px)" })}>
          SMQR Pay signs every merchant code and checks the shop on your phone, before you enter your PIN.
        </motion.p>
        <motion.div className="hero-actions" {...enter(0.62, { y: 14 })}>
          <a className="btn btn-brand" href={REPO} rel="noopener">
            <GitHubMark width={17} height={17} />
            View the source
          </a>
          <More href={href("try")}>Try to forge a code</More>
        </motion.div>
      </motion.div>

      <div className="hero-stage">
        <motion.ul className="hero-checks" style={{ y: checksY }} aria-label="What the phone checked">
          {CHECKS.map((c, i) => (
            <motion.li key={c.title} className="hero-check" {...enter(1.75 + i * 0.12, { x: -28, scale: 0.94, filter: "blur(6px)" })}>
              <span className="hero-check-mark">
                <Check width={14} height={14} />
              </span>
              <span>
                <strong>{c.title}</strong>
                <small>{c.detail}</small>
              </span>
            </motion.li>
          ))}
        </motion.ul>

        <svg className="hero-wire" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <motion.path
            d="M0 70 C 45 70, 55 10, 100 10"
            vectorEffect="non-scaling-stroke"
            initial={{ pathLength: reduce ? 1 : 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ pathLength: { duration: 0.7, ease: [0.22, 1, 0.36, 1], delay: 1.3 }, opacity: { duration: 0.2, delay: 1.3 } }}
          />
        </svg>

        <motion.div className="hero-phone-wrap" style={{ y: phoneY, rotateX: tiltX, rotateY: tiltY }}>
          <motion.div {...enter(0.3, { y: 60, scale: 0.92, filter: "blur(14px)" })}>
            <Phone
              src="confirm-verified"
              alt="Confirm screen asking: Is this the shop in front of you? Kato General Store, verified, location matches, UGX 15,000"
              className="hero-phone"
              eager
              still
            />
          </motion.div>
        </motion.div>

        <motion.div className="hero-sticker-wrap" style={{ y: stickerY, rotate: stickerR }}>
          <motion.div {...enter(0.2, { x: -50, rotate: -10, filter: "blur(10px)" })}>
            <QrSticker payload={E2} label="Kato General Store" sub="UGX 15,000" />
            {!reduce && (
              <motion.span
                className="hero-scan"
                aria-hidden="true"
                initial={{ top: "6%", opacity: 0 }}
                animate={{ top: ["6%", "70%"], opacity: [0, 1, 1, 0] }}
                transition={{ duration: 0.9, delay: 0.75, ease: [0.45, 0, 0.55, 1] }}
              />
            )}
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}

export function Home() {
  const href = useHref();
  return (
    <>
      <Hero />

      <section className="statement" aria-labelledby="statement-title">
        <div className="wrap">
          <ScrollWords
            id="statement-title"
            className="statement-text"
            segments={[
              { text: "A sticker costs nothing to print." },
              {
                text: "Today's QR codes don't say who made them, so a fraudster can cover a shop's code with their own and collect the money.",
                muted: true,
              },
            ]}
          />
          <motion.div {...rise(0.1, 16)}>
            <More href={href("how")}>See how SMQR Pay stops it</More>
          </motion.div>
        </div>
      </section>

      <section className="tiles-section" aria-label="Explore">
        <div className="wrap tiles">
          <motion.a className="tile tile-dark tile-wide" href={href("try")} {...rise(0)}>
            <div className="tile-copy">
              <h2>Try to forge a signed code.</h2>
              <p>Change the amount, the payee or the shop name. The real verifier runs in your browser and refuses it.</p>
              <span className="more">Try it</span>
            </div>
            <div className="tile-forge" aria-hidden="true">
              <QrSticker payload={TAMPERED} label="Kato General Store" sub="UGX 50,000" stamp={{ ok: false, text: "Refused", key: "tile" }} />
            </div>
          </motion.a>

          <motion.a className="tile tile-how" href={href("how")} {...rise(0)}>
            <div className="tile-copy">
              <h2>Five checks between a fake code and your money.</h2>
              <span className="more">How it works</span>
            </div>
            <div className="tile-shot">
              <Phone src="confirm-lookalike" alt="" />
            </div>
          </motion.a>

          <motion.a className="tile tile-merchants" href={href("merchants")} {...rise(0.08)}>
            <div className="tile-copy">
              <h2>For the shop: sell, get told, get paid.</h2>
              <span className="more">For merchants</span>
            </div>
            <div className="tile-shot">
              <Phone src="merchant-home" alt="" />
            </div>
          </motion.a>

          <motion.a className="tile tile-protocol" href={href("protocol")} {...rise(0)}>
            <div className="tile-copy">
              <h2>Two extra tags. Nothing else changes.</h2>
              <p>Standard EMVCo merchant codes, plus a security template and an Ed25519 signature by the provider.</p>
              <span className="more">The protocol</span>
            </div>
            <p className="tile-tags" aria-hidden="true">
              <span className="chip chip-meta">80 security</span>
              <span className="chip chip-sig">81 signature</span>
            </p>
          </motion.a>

          <motion.a className="tile tile-research" href={href("research")} {...rise(0.08)}>
            <div className="tile-copy">
              <p className="tile-figure">
                <CountUp to={10} />
                <span className="tile-of"> of 12</span>
              </p>
              <h2>attack tests automated and passing.</h2>
              <p>The other two need a phone and a deployed server, and have not been run yet.</p>
              <span className="more">Research and results</span>
            </div>
          </motion.a>
        </div>
      </section>

      <section className="closing" aria-labelledby="closing-title">
        <div className="wrap closing-inner">
          <Title as="h2" id="closing-title">
            Open source, from Makerere University.
          </Title>
          <motion.p {...rise(0.15, 16)}>The protocol, the verifier, the API and the app are all in one repository.</motion.p>
          <motion.div {...rise(0.25, 16)}>
            <a className="btn btn-brand" href={REPO} rel="noopener">
              <GitHubMark width={17} height={17} />
              View the source on GitHub
            </a>
          </motion.div>
        </div>
      </section>
    </>
  );
}
