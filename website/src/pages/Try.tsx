import { motion } from "motion/react";
import { Title, rise, settle } from "../components/Motion";
import { SecHead } from "../components/Kit";
import { ForgeBench } from "../components/ForgeBench";
import { Payload, TAG_NAMES } from "../components/Payload";
import { E2 } from "../lib/code";
import { NextPage } from "../site";

/** Top-level tags in the order they appear in the code. */
const TAG_ORDER = ["00", "01", "26", "52", "53", "54", "58", "59", "60", "62", "80", "81", "63"];

/** Each attack on the bench, the adversary it plays, and the check that stops it. */
const STOPS = [
  { attack: "Raise the amount", who: "A3 tamperer", stop: "Signature", why: "The amount is inside the signed bytes. Recomputing the checksum doesn't help." },
  { attack: "Change the payee", who: "A3 tamperer", stop: "Signature", why: "The merchant ID is signed too. There is no unsigned field to swap." },
  { attack: "Rename the shop", who: "A3 tamperer", stop: "Signature", why: "One extra letter in the name changes the bytes, so the signature no longer matches." },
  { attack: "No signature", who: "A1 sticker forger", stop: "Signed at all", why: "A plain EMVCo code has no tag 81. The wallet refuses it before reading anything else." },
  { attack: "Old photo", who: "A4 replayer", stop: "Expiry", why: "A per-sale code lapses after two minutes, and the provider accepts its nonce only once." },
];

export function Try() {
  return (
    <>
      <section className="stage stage-forge" aria-labelledby="forge-title">
        <div className="wrap">
          <header className="stage-head">
            <motion.p className="ph-eyebrow" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={settle}>
              Live verifier
            </motion.p>
            <Title id="forge-title" onMount delay={0.06}>
              Try to forge it.
            </Title>
            <motion.p initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...settle, delay: 0.4 }}>
              This page runs the app's own verifier, in your browser, on a real signed code. Change anything a fraudster
              would change.
            </motion.p>
            <motion.ul className="trust" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...settle, delay: 0.55 }}>
              <li>The app's own verifier</li>
              <li>Runs in your browser</li>
              <li>Nothing is sent anywhere</li>
            </motion.ul>
          </header>
          <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ ...settle, delay: 0.7 }}>
            <ForgeBench />
          </motion.div>
        </div>
      </section>

      <section className="band" aria-labelledby="stops-title">
        <div className="wrap">
          <SecHead
            eyebrow="Where each attack stops"
            id="stops-title"
            title="Five attacks. Three checks catch all of them."
            intro={<p>Every option above is a real adversary from the threat model. This is the check that refuses each one.</p>}
          />
          <ol className="stops">
            {STOPS.map((s, i) => (
              <motion.li key={s.attack} {...rise(i * 0.05, 16)}>
                <p className="stops-attack">
                  <strong>{s.attack}</strong>
                  <span>{s.who}</span>
                </p>
                <p className="stops-check">
                  <span className="stops-arrow" aria-hidden="true" />
                  Stopped at <strong>{s.stop}</strong>
                </p>
                <p className="stops-why">{s.why}</p>
              </motion.li>
            ))}
          </ol>
        </div>
      </section>

      <section className="band band-soft" aria-labelledby="anatomy-title">
        <div className="wrap">
          <SecHead
            eyebrow="Anatomy"
            id="anatomy-title"
            title="What you are editing."
            intro={
              <p>
                Test vector E2, one of eleven published with the project. It expired in December 2026, so the bench checks
                it at its own issue time, as the test suite does. Switch on today's clock to see it refused.
              </p>
            }
          />
          <motion.div className="specimen specimen-light" {...rise(0)}>
            <Payload payload={E2} labelled className="payload-light" />
          </motion.div>
          <dl className="tag-grid">
            {TAG_ORDER.map((tag, i) => (
              <motion.div key={tag} className={tag === "80" || tag === "81" ? "tag-grid-smqr" : undefined} {...rise(i * 0.025, 10)}>
                <dt className={tag === "80" ? "chip chip-meta" : tag === "81" ? "chip chip-sig" : "chip"}>{tag}</dt>
                <dd>{TAG_NAMES[tag]}</dd>
              </motion.div>
            ))}
          </dl>
        </div>
      </section>

      <NextPage id="merchants" line="What the shop sees, with or without a smartphone." />
    </>
  );
}
