import { useRef } from "react";
import { motion, useScroll, useTransform } from "motion/react";
import { PageHero, SecHead } from "../components/Kit";
import { rise, settle } from "../components/Motion";
import { Payload } from "../components/Payload";
import { E2 } from "../lib/code";
import { TEMPLATE_80, VERIFY_ORDER } from "../content";
import { More, NextPage, REPO, useHref } from "../site";

/** The reason a verifier returns when each check fails (thesis, Appendix A.3). */
const REJECT: Record<string, string> = {
  "Length and structure": "REJECT_LENGTH · REJECT_FORMAT",
  Checksum: "REJECT_CRC",
  "Signed at all": "REJECT_UNSIGNED",
  "Known key": "REJECT_UNKNOWN_KID",
  Signature: "REJECT_SIGNATURE",
  Fields: "REJECT_FORMAT · REJECT_AMOUNT",
  Expiry: "REJECT_EXPIRED",
};

const ROUTES = [
  {
    n: "01",
    title: "Our wallet, over a payment API",
    body: "The app verifies the code and the server collects from the customer's MTN or Airtel wallet, today through MarzPay. This is the route the implementation takes.",
    tag: "Built",
  },
  {
    n: "02",
    title: "A verifier inside operator apps",
    body: "MTN MoMo or Airtel Money add the check to their scanner with the provider's key set. Their parser already reads the code; only the check and the confirm screen are new.",
    tag: "Proposed",
  },
  {
    n: "03",
    title: "The whole scheme signs",
    body: "A national switch or Bank of Uganda adopts signed codes for every merchant QR payment, as Brazil did for Pix dynamic codes.",
    tag: "Proposed",
  },
];

function Timeline() {
  const ref = useRef<HTMLOListElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.7", "end 0.6"] });
  const fill = useTransform(scrollYProgress, [0, 1], [0, 1]);
  return (
    <ol className="vline" ref={ref}>
      <span className="vline-track" aria-hidden="true">
        <motion.span className="vline-fill" style={{ scaleY: fill }} />
      </span>
      {VERIFY_ORDER.map(([name, body], i) => (
        <motion.li key={name} {...rise(0, 18)}>
          <span className="vline-node" aria-hidden="true">
            {i + 1}
          </span>
          <div>
            <h3>{name}</h3>
            <p>{body}</p>
            <p className="vline-reject">
              <span>On failure</span>
              <code>{REJECT[name]}</code>
            </p>
          </div>
        </motion.li>
      ))}
    </ol>
  );
}

export function Protocol() {
  const href = useHref();
  return (
    <>
      <PageHero
        stage
        centered
        eyebrow="Protocol · profile E, version 1"
        title="Two extra tags. Nothing else changes."
        id="protocol-title"
        sub={
          <p>
            SMQR keeps the EMVCo merchant-presented format your systems already parse, and adds two data objects in the
            unreserved range, just before the checksum.
          </p>
        }
      >
        <motion.figure
          className="specimen"
          initial={{ opacity: 0, y: 40, scale: 0.97, filter: "blur(10px)" }}
          animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
          transition={{ ...settle, delay: 0.7 }}
        >
          <figcaption className="specimen-head">
            <span>Test vector E2</span>
            <span className="specimen-meta">
              <span>306 characters</span>
              <span>QR version 12</span>
              <span>UGX 15,000</span>
            </span>
          </figcaption>
          <Payload payload={E2} labelled className="payload-stage" />
          <p className="specimen-key">
            <span className="key-dot key-plain" /> Standard EMVCo
            <span className="key-dot key-meta" /> 80 security template
            <span className="key-dot key-sig" /> 81 signature
          </p>
        </motion.figure>
      </PageHero>

      <section className="band" aria-labelledby="tags-title">
        <div className="wrap">
          <SecHead
            eyebrow="The two templates"
            id="tags-title"
            title="Signed by the provider, checked by anyone."
            intro={
              <p>
                The payment provider signs with Ed25519 and keeps its keys in a hardware security module. Any wallet checks
                the code offline with the published public key. The merchant never holds a signing key, so a merchant's
                phone can't be turned into a forger.
              </p>
            }
          />
          <div className="bento bento-tags">
            <motion.article className="bento-tile tag-card" {...rise(0)}>
              <header className="tag-card-head">
                <span className="tag-badge tag-badge-meta">80</span>
                <div>
                  <h3>Security template</h3>
                  <p>Who signed, until when, which sale, and where the till is.</p>
                </div>
              </header>
              <dl className="kv">
                {TEMPLATE_80.map(([id, val, what]) => (
                  <div key={id}>
                    <dt>{id}</dt>
                    <dd>
                      <code>{val}</code>
                      <span>{what}</span>
                    </dd>
                  </div>
                ))}
              </dl>
            </motion.article>
            <motion.article className="bento-tile tag-card" {...rise(0.08)}>
              <header className="tag-card-head">
                <span className="tag-badge tag-badge-sig">81</span>
                <div>
                  <h3>Signature</h3>
                  <p>64 bytes of Ed25519 over everything before it.</p>
                </div>
              </header>
              <dl className="kv">
                <div>
                  <dt>00</dt>
                  <dd>
                    <code>ug.qpay</code>
                    <span>Scheme identifier</span>
                  </dd>
                </div>
                <div>
                  <dt>01</dt>
                  <dd>
                    <code>80 characters</code>
                    <span>The signature in Z85</span>
                  </dd>
                </div>
              </dl>
              <p className="tag-note">
                Why Z85: base64 needs 86 characters, which would push the template past EMVCo's 99-character limit. Z85
                needs 80, so the whole template is 95.
              </p>
              <More href={`${REPO}/tree/main/packages/smqr`}>Read the verifier</More>
            </motion.article>
          </div>
        </div>
      </section>

      <section className="band band-soft" aria-labelledby="order-title">
        <div className="wrap split-sticky">
          <div className="split-sticky-head">
            <SecHead
              eyebrow="Verification"
              id="order-title"
              title="Checked in this order. Nothing is trusted early."
              intro={
                <p>
                  The wallet stops at the first failure and never offers to continue. The signature is checked before any
                  field is acted on, so an unsigned field can't steer the app.
                </p>
              }
            />
          </div>
          <Timeline />
        </div>
      </section>

      <section className="band" aria-labelledby="adopt-title">
        <div className="wrap">
          <SecHead
            eyebrow="Adoption"
            id="adopt-title"
            title="Nothing breaks. Protection needs the wallet."
            intro={
              <p>
                A wallet that ignores tag 81 still reads the code as ordinary EMVCo. It also protects nobody. Three routes
                bring the check to customers, in order of how much the operators must change.
              </p>
            }
          />
          <ol className="routes">
            {ROUTES.map((r, i) => (
              <motion.li key={r.n} className="route" {...rise(i * 0.08)}>
                <p className="route-top">
                  <span className="route-n">{r.n}</span>
                  <span className={`route-tag${r.tag === "Built" ? " route-tag-on" : ""}`}>{r.tag}</span>
                </p>
                <h3>{r.title}</h3>
                <p>{r.body}</p>
              </motion.li>
            ))}
          </ol>
          <motion.p className="sec-foot" {...rise(0.1, 10)}>
            The byte-level rules, signing and both verification algorithms are in the docs.{" "}
            <a href={`${href("docs")}#/code-format`}>Read the specification</a>
          </motion.p>
        </div>
      </section>

      <NextPage id="research" line="What was measured, and what was not." />
    </>
  );
}
