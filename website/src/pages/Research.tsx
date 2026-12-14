import { motion, useReducedMotion } from "motion/react";
import { CountUp, rise } from "../components/Motion";
import { PageHero, SecHead } from "../components/Kit";
import { ADVERSARIES, TEAM, TESTS } from "../content";
import { Check, Dash, GitHubMark } from "../components/Marks";
import { REPO, useHref } from "../site";

/** How the design answers each adversary (thesis, Table 5.3). */
const OUTCOME: Record<string, { label: string; tone: "ok" | "part" }> = {
  A1: { label: "Prevented", tone: "ok" },
  A2: { label: "Mitigated and detected", tone: "part" },
  A3: { label: "Prevented", tone: "ok" },
  A4: { label: "Prevented", tone: "ok" },
  A5: { label: "Prevented in SMQR wallets", tone: "ok" },
  A6: { label: "Prevented", tone: "ok" },
  A7: { label: "Limited", tone: "part" },
  A8: { label: "Mitigated", tone: "part" },
};

/** Design Science Research, the six activities (thesis, Table 3.1). */
const METHOD: [string, string][] = [
  ["Identify the problem", "Literature, public warnings, and QR payments observed in Kampala."],
  ["Define objectives", "A threat model with eight adversaries, and the requirements it implies."],
  ["Design and develop", "The SMQR protocol, the system around it, and the implementation."],
  ["Demonstrate", "The prototype running against the MarzPay sandbox."],
  ["Evaluate", "Attack tests, test vectors, timings; a usability study to come."],
  ["Communicate", "The report, the specification and the reference code."],
];

/** The audit of the team's own 2022 prototype (thesis, Appendix C and Table 6.1). */
const AUDIT: { id: string; sev: "Critical" | "High" | "Medium"; finding: string; fix: string }[] = [
  { id: "F1", sev: "Critical", finding: "Database password, MoMo keys and the JWT key committed to a public repository.", fix: "Secrets in a secret manager, all keys rotated." },
  { id: "F2", sev: "Critical", finding: "Any signed-in user could add any amount to their own balance.", fix: "Balances change only through confirmed collections and the ledger." },
  { id: "F3", sev: "Critical", finding: "A negative amount passed the balance check and moved money backwards.", fix: "Amounts must be positive whole shillings, offline and online." },
  { id: "F4", sev: "High", finding: "Codes were encrypted with the merchant's public key, so anyone could make one.", fix: "An Ed25519 signature by the provider over the whole payload." },
  { id: "F5", sev: "High", finding: "The merchant ID travelled outside the protected data.", fix: "Every field before tag 81 is signed." },
  { id: "F7", sev: "High", finding: "Payer and payee were saved in two writes, with no transaction.", fix: "One transaction with an idempotency key." },
  { id: "F6", sev: "Medium", finding: "No nonce or expiry: a code could be paid any number of times.", fix: "A single-use nonce, consumed atomically." },
];

function TestBar() {
  const reduce = useReducedMotion();
  return (
    <div className="testbar" role="img" aria-label="12 attack tests: 10 passed, 2 not run yet">
      {TESTS.map((t, i) => (
        <motion.span
          key={t.id}
          className={t.pass ? "testbar-pass" : "testbar-open"}
          title={`${t.id}: ${t.pass ? "pass" : "not run yet"}`}
          initial={reduce ? false : { opacity: 0, scaleY: 0.3 }}
          whileInView={{ opacity: 1, scaleY: 1 }}
          viewport={{ once: true }}
          transition={{ type: "spring", bounce: 0, duration: 0.5, delay: 0.3 + i * 0.05 }}
        />
      ))}
    </div>
  );
}

export function Research() {
  const href = useHref();
  return (
    <>
      <PageHero
        eyebrow="Research · group CS22-3, Makerere University"
        title="Measured, not promised."
        id="research-title"
        sub={
          <p>
            From <i>Securing QR Code Payment Systems Against Phishing Attacks</i>: what was tested, how fast it runs, and
            what has not been measured yet.
          </p>
        }
      />

      <section className="band band-flush" aria-label="Results">
        <div className="wrap bento bento-results">
          <motion.article className="bento-tile bento-tests" {...rise(0)}>
            <p className="bento-label">Attack tests</p>
            <p className="bento-figure bento-figure-xl">
              <CountUp to={10} />
              <span className="unit">of 12</span>
            </p>
            <p>Automated and passing against real PostgreSQL and Redis, one test per adversary.</p>
            <TestBar />
            <p className="testbar-key">
              <span>
                <i className="testbar-pass" /> Pass
              </span>
              <span>
                <i className="testbar-open" /> Not run yet: T8 and T9 need a phone and a deployed TLS server
              </span>
            </p>
          </motion.article>
          <motion.article className="bento-tile" {...rise(0.06)}>
            <p className="bento-label">Offline check</p>
            <p className="bento-figure">
              0.11<span className="unit">ms</span>
            </p>
            <p>Per code, Node.js 22 on one 2.3 GHz Xeon core. Python 3.13 takes 0.28 ms.</p>
          </motion.article>
          <motion.article className="bento-tile" {...rise(0.12)}>
            <p className="bento-label">Throughput</p>
            <p className="bento-figure">
              <CountUp to={9000} duration={1.4} />
              <span className="unit">/ s</span>
            </p>
            <p>Codes a second per core. Signature checks will never be the slow part.</p>
          </motion.article>
          <motion.article className="bento-tile" {...rise(0.06)}>
            <p className="bento-label">Test vectors</p>
            <p className="bento-figure">
              <CountUp to={11} />
              <span className="unit">of 11</span>
            </p>
            <p>Two verifiers, written separately in Python and Node.js, agree on every case.</p>
          </motion.article>
          <motion.article className="bento-tile" {...rise(0.12)}>
            <p className="bento-label">Code size</p>
            <p className="bento-figure">
              <CountUp to={306} />
              <span className="unit">chars</span>
            </p>
            <p>A per-sale code; 282 for a printed one. Both fit QR version 12, legible at about 3 cm.</p>
          </motion.article>
          <motion.article className="bento-tile bento-pending" {...rise(0.18)}>
            <p className="bento-label">Not measured yet</p>
            <ul>
              <li>Verification time on a low-end Android phone</li>
              <li>A usability study with customers</li>
              <li>Payments against the live MarzPay sandbox</li>
            </ul>
          </motion.article>
        </div>
      </section>

      <section className="band" aria-labelledby="method-title">
        <div className="wrap">
          <SecHead
            eyebrow="Method"
            id="method-title"
            title="Build the thing, then try to break it."
            intro={<p>The project follows Design Science Research: an artefact made to solve a practical problem, then evaluated against it.</p>}
          />
          <ol className="method">
            {METHOD.map(([t, b], i) => (
              <motion.li key={t} {...rise(i * 0.05, 14)}>
                <span className="method-n">{String(i + 1).padStart(2, "0")}</span>
                <h3>{t}</h3>
                <p>{b}</p>
              </motion.li>
            ))}
          </ol>
        </div>
      </section>

      <section className="band band-soft" aria-labelledby="threat-title">
        <div className="wrap">
          <SecHead
            eyebrow="Threat model"
            id="threat-title"
            title="Eight kinds of attacker, and what stops each."
            intro={<p>A signature alone stops forgers and tamperers. The look-alike merchant holds a real signed code, so it takes the merchant-binding controls to catch them.</p>}
          />
          <div className="adv-grid">
            {ADVERSARIES.map(([id, name, what], i) => (
              <motion.article key={id} className="adv" {...rise((i % 4) * 0.05, 16)}>
                <p className="adv-id">{id}</p>
                <h3>{name}</h3>
                <p>{what}</p>
                <p className={`adv-out adv-out-${OUTCOME[id].tone}`}>
                  {OUTCOME[id].tone === "ok" ? <Check width={14} height={14} /> : <Dash width={14} height={14} />}
                  {OUTCOME[id].label}
                </p>
              </motion.article>
            ))}
          </div>
        </div>
      </section>

      <section className="band" aria-labelledby="tests-title">
        <div className="wrap">
          <SecHead
            eyebrow="Evaluation"
            id="tests-title"
            title="One attack test per adversary."
            intro={<p>Ten are automated integration tests on real PostgreSQL and Redis, with a MarzPay test double that follows the published API.</p>}
          />
          <motion.div className="results" {...rise(0)}>
            <div className="table-scroll">
              <table className="tests">
                <caption className="sr-only">Attack tests, what was expected, and the result</caption>
                <thead>
                  <tr>
                    <th scope="col">Test</th>
                    <th scope="col">Attack</th>
                    <th scope="col">Expected</th>
                    <th scope="col">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {TESTS.map((t) => (
                    <tr key={t.id}>
                      <td>
                        <span className="test-id">{t.id}</span>
                      </td>
                      <td>
                        <span className="who">{t.who}</span>
                        {t.attempt}
                      </td>
                      <td>{t.expect}</td>
                      <td>
                        <span className={`pill ${t.pass ? "pill-ok" : "pill-open"}`}>
                          {t.pass ? <Check width={13} height={13} /> : <Dash width={13} height={13} />}
                          {t.pass ? "Pass" : "Not run"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </motion.div>
          <motion.p className="sec-foot" {...rise(0.1, 10)}>
            The tests also found a real defect: a reused refresh token's revocation was rolled back with the failed request.
            It was fixed, and the test passes.
          </motion.p>
        </div>
      </section>

      <section className="band band-soft" aria-labelledby="audit-title">
        <div className="wrap split-sticky">
          <div className="split-sticky-head">
            <SecHead
              eyebrow="Audit"
              id="audit-title"
              title="We broke our own first prototype."
              intro={
                <p>
                  The team audited its 2022 code and found ten problems. They are reported openly, because each one is the
                  reason a rule in the protocol exists.
                </p>
              }
            />
          </div>
          <ol className="audit">
            {AUDIT.map((a) => (
              <motion.li key={a.id} {...rise(0, 14)}>
                <p className="audit-top">
                  <span className="audit-id">{a.id}</span>
                  <span className={`sev sev-${a.sev.toLowerCase()}`}>{a.sev}</span>
                </p>
                <p className="audit-finding">{a.finding}</p>
                <p className="audit-fix">
                  <Check width={14} height={14} />
                  {a.fix}
                </p>
              </motion.li>
            ))}
            <li className="audit-more">
              <a href={`${href("docs")}#/prototype-audit`}>All ten findings and their fixes</a>
            </li>
          </ol>
        </div>
      </section>

      <section className="band" aria-labelledby="team-title">
        <div className="wrap team-band">
          <SecHead
            eyebrow="The team"
            id="team-title"
            title="Group CS22-3."
            intro={
              <p>
                Department of Computer Science, College of Computing and Information Sciences, Makerere University. A
                research prototype, not a licensed payment service.
              </p>
            }
          />
          <ul className="people">
            {TEAM.map((n, i) => (
              <motion.li key={n} {...rise(i * 0.05, 12)}>
                <span className="avatar" aria-hidden="true">
                  {n
                    .split(" ")
                    .slice(0, 2)
                    .map((w) => w[0])
                    .join("")}
                </span>
                <span>
                  <strong>{n}</strong>
                  <small>Student</small>
                </span>
              </motion.li>
            ))}
            <motion.li {...rise(0.2, 12)}>
              <span className="avatar avatar-brand" aria-hidden="true">
                RN
              </span>
              <span>
                <strong>Dr. Rose Nakibuule</strong>
                <small>Supervisor</small>
              </span>
            </motion.li>
          </ul>
          <motion.div className="team-actions" {...rise(0.2, 12)}>
            <a className="btn btn-brand" href={`${href("docs")}`}>
              Read how it was built
            </a>
            <a className="btn btn-quiet" href={REPO} rel="noopener">
              <GitHubMark width={17} height={17} />
              Source on GitHub
            </a>
          </motion.div>
        </div>
      </section>
    </>
  );
}
