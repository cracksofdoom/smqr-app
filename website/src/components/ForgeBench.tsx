import { useId, useMemo, useState } from "react";
import { motion } from "motion/react";
import { E2, ISSUED_AT, VERDICT, rebuild, verify } from "../lib/code";
import { spring } from "../site";
import { QrSticker } from "./QrSticker";
import { Payload } from "./Payload";
import { Check, Cross } from "./Marks";

interface Attack {
  id: string;
  label: string;
  attacker: string;
  payload: string;
  live?: boolean;
}

const ATTACKS: Attack[] = [
  { id: "genuine", label: "Genuine", attacker: "As the provider signed it", payload: E2 },
  {
    id: "amount",
    label: "Raise the amount",
    attacker: "A3, tamperer: UGX 15,000 becomes 50,000",
    payload: rebuild(E2, (t, v) => (t === "54" ? "50000" : v)),
  },
  {
    id: "payee",
    label: "Change the payee",
    attacker: "A3, tamperer: pays merchant MRC000999 instead",
    payload: rebuild(E2, (t, v) => (t === "26" ? v.replace("MRC000123", "MRC000999") : v)),
  },
  {
    id: "name",
    label: "Rename the shop",
    attacker: "A3, tamperer: \"Kato General Stores\"",
    payload: rebuild(E2, (t, v) => (t === "59" ? "Kato General Stores" : v)),
  },
  {
    id: "strip",
    label: "No signature",
    attacker: "A1, sticker forger: a plain EMVCo code",
    payload: rebuild(E2, (t, v) => (t === "81" ? null : v)),
  },
  { id: "replay", label: "Old photo", attacker: "A4, replayer: the same code, scanned today", payload: E2, live: true },
];

/** What a forger does with a hand edit: recompute the checksum. Leaves unparseable text alone. */
function fixChecksum(s: string): string {
  try {
    return rebuild(s, (_t, v) => v);
  } catch {
    return s;
  }
}

const fmtUgx = (n: number) => `UGX ${n.toLocaleString("en-UG")}`;
const fmtTime = (s: number) =>
  new Date(s * 1000).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Kampala" });

export function ForgeBench() {
  const [attackId, setAttackId] = useState("genuine");
  const [text, setText] = useState(E2);
  const [fixCrc, setFixCrc] = useState(true);
  const [live, setLive] = useState(false);
  const [edits, setEdits] = useState(0);
  const ids = { text: useId(), crc: useId(), clock: useId(), verdict: useId(), seg: useId() };

  const checked = useMemo(() => (fixCrc ? fixChecksum(text) : text), [text, fixCrc]);
  const now = live ? Math.floor(Date.now() / 1000) : ISSUED_AT;
  const outcome = useMemo(() => verify(checked, now), [checked, now]);
  const v = VERDICT[outcome.result];
  const code = outcome.code;
  const attack = ATTACKS.find((a) => a.id === attackId);

  function choose(a: Attack) {
    setAttackId(a.id);
    setText(a.payload);
    setLive(Boolean(a.live));
    setEdits((n) => n + 1);
  }

  return (
    <div className="bench">
      <div className="segmented" role="group" aria-label="Choose an attack">
        {ATTACKS.map((a) => (
          <button key={a.id} type="button" aria-pressed={attackId === a.id} onClick={() => choose(a)}>
            {attackId === a.id && <motion.span layoutId={ids.seg} className="segmented-thumb" transition={spring} />}
            <span className="segmented-label">{a.label}</span>
          </button>
        ))}
      </div>
      <p className="bench-attacker" aria-live="polite">
        {attack ? attack.attacker : "Your own edit"}
      </p>

      <div className="bench-grid">
        <div className="bench-result">
          <QrSticker
            payload={checked.length <= 512 ? checked : E2}
            label={code?.name ?? "Unverified code"}
            sub={code?.amount ? fmtUgx(code.amount) : undefined}
            stamp={{ ok: v.ok, text: v.ok ? "Verified" : "Refused", key: `${outcome.result}-${edits}` }}
            className="sticker-bench"
          />
          <div id={ids.verdict} className={`verdict ${v.ok ? "verdict-ok" : "verdict-bad"}`} role="status" aria-live="polite">
            <p className="verdict-title">
              {v.ok ? <Check width={22} height={22} /> : <Cross width={22} height={22} />}
              {v.title}
            </p>
            <p className="verdict-detail">{v.detail}</p>
          </div>
        </div>

        <div className="bench-editor">
          <label htmlFor={ids.text} className="bench-heading">
            The code as text. Edit anything.
          </label>
          <textarea
            id={ids.text}
            className="bench-text"
            value={text}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            rows={5}
            aria-describedby={ids.verdict}
            onChange={(e) => {
              setText(e.target.value);
              setAttackId("");
            }}
          />
          <div className="bench-options">
            <label htmlFor={ids.crc} className="switch">
              <input id={ids.crc} type="checkbox" role="switch" checked={fixCrc} onChange={(e) => setFixCrc(e.target.checked)} />
              <span className="switch-track" aria-hidden="true" />
              <span>Fix the checksum, as a forger would</span>
            </label>
            <label htmlFor={ids.clock} className="switch">
              <input id={ids.clock} type="checkbox" role="switch" checked={live} onChange={(e) => setLive(e.target.checked)} />
              <span className="switch-track" aria-hidden="true" />
              <span>Check against today's clock</span>
            </label>
          </div>
          <div className="bench-checked">
            <span className="bench-heading">What the wallet checks</span>
            <Payload payload={checked} />
          </div>
          {code && (
            <dl className="decoded">
              <dt>Merchant</dt>
              <dd>
                {code.name}, {code.city} ({code.merchantId})
              </dd>
              {code.amount !== undefined && (
                <>
                  <dt>Amount</dt>
                  <dd>{fmtUgx(code.amount)}</dd>
                </>
              )}
              {code.reference && (
                <>
                  <dt>Sale</dt>
                  <dd>{code.reference}</dd>
                </>
              )}
              <dt>Expires</dt>
              <dd>{fmtTime(code.exp)}, Kampala</dd>
              <dt>Till location</dt>
              <dd>geohash {code.geohash}</dd>
            </dl>
          )}
        </div>
      </div>
    </div>
  );
}
