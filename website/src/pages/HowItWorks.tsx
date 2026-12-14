import { useRef, type ComponentType, type SVGProps } from "react";
import { motion, useInView, useReducedMotion, useScroll, useTransform } from "motion/react";
import { ScrollWords, rise, settle } from "../components/Motion";
import { PageHero, SecHead } from "../components/Kit";
import { Phone } from "../components/Phone";
import { QrSticker } from "../components/QrSticker";
import { IconBell, IconClock, IconLock, IconPin, IconStore } from "../components/Marks";
import { E2, rebuild } from "../lib/code";
import { CONTROLS } from "../content";
import { NextPage } from "../site";

/** A printed fake: the shop's details, but no signature template. */
const UNSIGNED = rebuild(E2, (t, v) => (t === "81" || t === "80" ? null : v));
/** A real account with a look-alike name, as on the confirm-lookalike screen. Illustration only. */
const LOOKALIKE = rebuild(E2, (t, v) => (t === "59" ? "Kato Genaral Store" : v));

const STICKERS = [
  {
    key: "genuine",
    payload: E2,
    label: "Kato General Store",
    sub: "Signed, at its till",
    stamp: { ok: true, text: "Verified", key: "g" },
    title: "The real sticker",
    body: "Signed by the provider, and scanned where its till is registered. The app shows the shop and you pay.",
  },
  {
    key: "fake",
    payload: UNSIGNED,
    label: "Kato General Store",
    sub: "Printed at home",
    stamp: { ok: false, text: "Refused", key: "f" },
    title: "A printed fake on top",
    body: "It carries the shop's name but no signature. The wallet refuses it before anything else happens.",
  },
  {
    key: "lookalike",
    payload: LOOKALIKE,
    label: "Kato Genaral Store",
    sub: "Real account, wrong place",
    stamp: { ok: false, warn: true, text: "Warned", key: "l" },
    title: "A real code, wrong counter",
    body: "Signed, because the fraudster registered a real shop. The app shows that shop's name and photo, and says its till is 4.3 km away.",
  },
];

const STEPS = [
  { src: "home", alt: "Home screen with Scan to pay and Pay with code", title: "Scan at the till", body: "Or type the shop's merchant code and sale code if the camera can't read it." },
  { src: "confirm-verified", alt: "Confirm screen for a verified shop", title: "Check the shop", body: "The code is checked on your phone, offline, in a fraction of a millisecond." },
  { src: "receipt-paid", alt: "Receipt showing the payment succeeded", title: "Approve with your PIN", body: "On your MTN or Airtel prompt, as usual. Then show the cashier the receipt." },
  { src: "history", alt: "Payment history list", title: "Wrong shop? Say so", body: "For 30 minutes after paying, one tap freezes the money while it is checked." },
];

const CONTROL_ICONS: ComponentType<SVGProps<SVGSVGElement>>[] = [IconStore, IconPin, IconClock, IconBell, IconLock];

function HeroVisual() {
  const reduce = useReducedMotion();
  const enter = (delay: number, x: number) => ({
    initial: reduce ? { opacity: 0 } : { opacity: 0, y: 50, x, scale: 0.94, filter: "blur(12px)" },
    animate: { opacity: 1, y: 0, x: 0, scale: 1, filter: "blur(0px)" },
    transition: { ...settle, delay },
  });
  return (
    <div className="hw-pair">
      <motion.figure className="hw-shot" {...enter(0.25, 20)}>
        <Phone src="confirm-verified" alt="Confirm screen: Kato General Store, verified, location matches" eager still />
        <figcaption>
          <span className="pill pill-ok">Right shop</span>
          Name, photo, area and a location match.
        </figcaption>
      </motion.figure>
      <motion.figure className="hw-shot hw-shot-low" {...enter(0.45, -20)}>
        <Phone src="confirm-lookalike" alt="Confirm screen warning that the till is registered 4.3 km away" eager still />
        <figcaption>
          <span className="pill pill-warn">Wrong place</span>
          A real account, 4.3 km from its till.
        </figcaption>
      </motion.figure>
    </div>
  );
}

function StickerCard({ s, i }: { s: (typeof STICKERS)[number]; i: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.6 });
  return (
    <motion.li className="swap-card" {...rise(i * 0.1, 24)}>
      <div ref={ref} className="swap-sticker" aria-hidden="true">
        <QrSticker payload={s.payload} label={s.label} sub={s.sub} stamp={seen ? s.stamp : undefined} />
      </div>
      <p className="swap-n">{String(i + 1).padStart(2, "0")}</p>
      <h3>{s.title}</h3>
      <p>{s.body}</p>
    </motion.li>
  );
}

function Walk() {
  const ref = useRef<HTMLOListElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.8", "end 0.7"] });
  const fill = useTransform(scrollYProgress, [0, 1], [0, 1]);
  return (
    <div className="hw-walk-wrap">
      <span className="hline" aria-hidden="true">
        <motion.span className="hline-fill" style={{ scaleX: fill }} />
      </span>
      <ol className="hw-walk" ref={ref}>
        {STEPS.map((s, i) => (
          <motion.li key={s.title} {...rise(i * 0.08, 24)}>
            <span className="hline-node" aria-hidden="true">
              {i + 1}
            </span>
            <h3>{s.title}</h3>
            <p>{s.body}</p>
            <Phone src={s.src} alt={s.alt} />
          </motion.li>
        ))}
      </ol>
    </div>
  );
}

export function HowItWorks() {
  return (
    <>
      <PageHero
        eyebrow="How it works"
        title="How SMQR Pay stops a swapped code."
        id="how-title"
        sub={<p>A signature stops the printed fake. Showing you the shop, and where it should be, stops the rest.</p>}
        visual={<HeroVisual />}
      />

      <section className="band band-soft" aria-labelledby="swap-title">
        <div className="wrap">
          <SecHead
            eyebrow="The swap"
            id="swap-title"
            title="Three stickers on one counter."
            intro={
              <p>
                A QR code on a counter tells your wallet where to send money, and nothing in today's codes says who made
                it. Anyone can print a new one, stick it over the real one and wait. Here is what SMQR Pay does with each.
              </p>
            }
          />
          <ol className="swap">
            {STICKERS.map((s, i) => (
              <StickerCard key={s.key} s={s} i={i} />
            ))}
          </ol>
        </div>
      </section>

      <section className="band" aria-labelledby="walk-title">
        <div className="wrap">
          <SecHead
            eyebrow="Paying"
            id="walk-title"
            title="The same four steps it always took."
            intro={<p>The protection happens in step two, on your phone, before you're asked for your PIN.</p>}
          />
          <Walk />
        </div>
      </section>

      <section className="band band-soft" aria-labelledby="controls-title">
        <div className="wrap">
          <SecHead
            eyebrow="Defence in layers"
            id="controls-title"
            title="Five checks between a fake code and your money."
            intro={<p>The signature handles forgers. These five handle the fraudster with a real merchant account.</p>}
          />
          <div className="bento hw-controls">
            {CONTROLS.map((c, i) => {
              const Icon = CONTROL_ICONS[i];
              return (
                <motion.article key={c.name} className={`bento-tile${i < 2 ? " hw-control-lead" : ""}`} {...rise((i % 3) * 0.06)}>
                  <span className="hw-icon">
                    <Icon width={22} height={22} />
                  </span>
                  <h3>{c.name}</h3>
                  <p>{c.body}</p>
                </motion.article>
              );
            })}
          </div>
        </div>
      </section>

      <section className="band hw-coda" aria-labelledby="coda-title">
        <div className="wrap">
          <ScrollWords
            id="coda-title"
            className="statement-text"
            segments={[
              { text: "Together they turn a silent theft that repeats for days into a noisy one." },
              { text: "It needs a verified identity and a till near the victim, and it is likely to be caught at the first sale.", muted: true },
            ]}
          />
        </div>
      </section>

      <NextPage id="try" line="Try to forge a signed code yourself." />
    </>
  );
}
