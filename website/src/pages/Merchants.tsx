import { motion, useReducedMotion } from "motion/react";
import { Phone } from "../components/Phone";
import { Chapters, FeaturePhone, PageHero, SecHead, type Chapter } from "../components/Kit";
import { rise, settle } from "../components/Motion";
import { Check, Logo } from "../components/Marks";
import { NextPage, useHref } from "../site";

/** The merchant USSD menu, as apps/api/src/modules/ussd.ts writes it. */
const USSD = ["Kato General Store (MRC000123)", "1. New sale", "2. Customer paid, I got nothing", "3. Balance"];

const CHAPTERS: Chapter[] = [
  {
    id: "sale",
    eyebrow: "Sell",
    title: "A fresh code for every sale.",
    lead: "Type the amount, then turn your screen to the customer.",
    body: (
      <p>
        Each code works once and expires after two minutes. A sticker can't imitate it, and a photo of an old one is
        refused.
      </p>
    ),
    visual: <Phone src="sell" alt="New sale screen: type the amount, then show the payment code" still eager />,
  },
  {
    id: "alert",
    eyebrow: "Get told",
    title: "An alert for every payment.",
    lead: "By push or by SMS, the moment money lands.",
    body: (
      <>
        <p>
          No alert after a sale means something is wrong, and you know at once, not at the end of the week. Your balance
          and every payment, with its sale reference, are on the home screen.
        </p>
        <p>If a customer says they paid and you got nothing, report it from the app. It goes to review with the sale it belongs to.</p>
      </>
    ),
    visual: <Phone src="merchant-home" alt="Merchant home with balance and recent payments" still />,
  },
  {
    id: "ussd",
    eyebrow: "Basic phone",
    title: "No smartphone? USSD works.",
    lead: "Dial in and enter the amount.",
    body: (
      <p>
        You get a six-digit sale code on screen and by SMS. The customer types your merchant code and that sale code, in
        the app or by USSD, and sees your verified name before paying.
      </p>
    ),
    visual: <FeaturePhone lines={USSD} label="The merchant USSD menu, as the server sends it" />,
  },
  {
    id: "join",
    eyebrow: "Join",
    title: "Joining starts with a visit.",
    lead: "Apply in the app, then a field agent comes to your shop.",
    body: (
      <>
        <p>
          The agent photographs the shopfront and records its location. That photo and place are what customers see
          before they pay, so nobody can pose as you somewhere else.
        </p>
        <p>New merchants start with payouts held for review and lower daily limits.</p>
      </>
    ),
    visual: <Phone src="register-shop" alt="Form to register a shop" still />,
  },
];

/** The rules that protect a shop, from the implementation (thesis, section 6.5). */
const RULES: { figure: string; unit?: string; title: string; body: string; wide?: boolean }[] = [
  { figure: "2", unit: "min", title: "Every sale code expires", body: "A per-sale code works once and lapses after 120 seconds, so a photo of it is worthless.", wide: true },
  { figure: "1", unit: "alert", title: "For every payment", body: "Push for a smartphone, SMS for a basic phone." },
  { figure: "6", unit: "digits", title: "USSD sale codes", body: "Sent by SMS, valid for 5 minutes, usable once." },
  { figure: "24", unit: "h", title: "Hold for new shops", body: "In the first 30 days, a payment can be withdrawn 24 hours after it settles." },
  { figure: "365", unit: "days", title: "Printed stickers", body: "A sticker carries no amount and expires after a year. A new one revokes the old." },
];

function HeroVisual() {
  const reduce = useReducedMotion();
  const from = (x: number, y: number) => (reduce ? { opacity: 0 } : { opacity: 0, x, y, scale: 0.94, filter: "blur(8px)" });
  const to = { opacity: 1, x: 0, y: 0, scale: 1, filter: "blur(0px)" };
  return (
    <div className="mh-stage">
      <motion.div className="mh-phone" initial={reduce ? { opacity: 0 } : { opacity: 0, y: 50, scale: 0.94, filter: "blur(12px)" }} animate={to} transition={{ ...settle, delay: 0.25 }}>
        <Phone src="merchant-home" alt="Merchant home: Kato General Store, balance and recent payments" eager still />
      </motion.div>
      <motion.div className="float-card mh-alert" initial={from(30, -10)} animate={to} transition={{ ...settle, delay: 1 }} aria-hidden="true">
        <Logo width={34} height={34} />
        <div>
          <p className="float-row">
            <strong>Payment received</strong>
            <span>now</span>
          </p>
          <p>UGX 15,000 · Ref T1-0042</p>
        </div>
      </motion.div>
      <motion.div className="float-card mh-code" initial={from(-30, 10)} animate={to} transition={{ ...settle, delay: 1.2 }} aria-hidden="true">
        <svg viewBox="0 0 40 40" width="40" height="40" className="mh-ring">
          <circle cx="20" cy="20" r="16" className="mh-ring-track" />
          <motion.circle
            cx="20"
            cy="20"
            r="16"
            className="mh-ring-fill"
            initial={{ pathLength: 1 }}
            animate={{ pathLength: reduce ? 1 : 0.72 }}
            transition={{ duration: 2.4, delay: 1.5, ease: "linear" }}
          />
        </svg>
        <div>
          <strong>Sale code</strong>
          <p>Works once · expires in 2 min</p>
        </div>
      </motion.div>
    </div>
  );
}

export function Merchants() {
  const href = useHref();
  return (
    <>
      <PageHero
        eyebrow="For merchants"
        title="Sell, get told, get paid."
        id="merchants-title"
        sub={<p>Smartphone or basic phone, every sale gets a code only your provider could have made, and every payment tells you it arrived.</p>}
        visual={<HeroVisual />}
      >
        <ul className="ph-checks">
          {["No signing keys to look after", "Works on any phone", "Alerts by push or SMS"].map((t) => (
            <li key={t}>
              <Check width={16} height={16} />
              {t}
            </li>
          ))}
        </ul>
      </PageHero>

      <section className="band band-soft chapters-band" aria-label="How a shop uses SMQR Pay">
        <Chapters items={CHAPTERS} />
      </section>

      <section className="band" aria-labelledby="rules-title">
        <div className="wrap">
          <SecHead
            eyebrow="Built in"
            id="rules-title"
            title="Rules that protect your till."
            intro={<p>Nothing to configure. These limits apply to every shop, and they are what make a swapped sticker expensive and short-lived.</p>}
          />
          <div className="bento bento-rules">
            {RULES.map((r, i) => (
              <motion.article key={r.title} className={`bento-tile${r.wide ? " bento-wide" : ""}`} {...rise(i * 0.06)}>
                <p className="bento-figure">
                  {r.figure}
                  {r.unit && <span className="unit">{r.unit}</span>}
                </p>
                <h3>{r.title}</h3>
                <p>{r.body}</p>
              </motion.article>
            ))}
          </div>
          <motion.p className="sec-foot" {...rise(0.1, 10)}>
            The 120-second expiry and the limits are design estimates the project will tune with field data.{" "}
            <a href={`${href("docs")}#/merchant-binding`}>Why each one exists</a>
          </motion.p>
        </div>
      </section>

      <NextPage id="protocol" line="What is inside a signed code, for payment providers." />
    </>
  );
}
