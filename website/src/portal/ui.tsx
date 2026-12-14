/** Shared portal pieces. One vocabulary on every view: pills, segmented controls, search, sheets, tables. */
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ApiError } from "./api";
import { shortDay, statusLabel, statusTone, ugx, weekday } from "./format";
import type { DayPoint } from "./types";

export const spring = { type: "spring", bounce: 0, duration: 0.4 } as const;

/** Load data for a view; reloads when `deps` change. Keeps the last good data while reloading. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const run = useCallback(() => {
    const n = ++seq.current;
    setLoading(true);
    fn()
      .then((d) => { if (n === seq.current) { setData(d); setError(null); } })
      .catch((e) => { if (n === seq.current) setError(e instanceof ApiError ? e.message : String(e)); })
      .finally(() => { if (n === seq.current) setLoading(false); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(run, [run]);
  return { data, setData, error, loading, reload: run };
}

export function useDebounced<T>(value: T, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => { const id = setTimeout(() => setV(value), ms); return () => clearTimeout(id); }, [value, ms]);
  return v;
}

export function Pill({ status, label }: { status: string; label?: string }) {
  return <span className={`pill pill-${statusTone[status] ?? "quiet"}`}>{label ?? statusLabel[status] ?? status}</span>;
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; name: string }[]; onChange: (v: T) => void; label: string }) {
  const id = useId();
  return (
    <div className="seg-ctl" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} onClick={() => onChange(o.id)}>
          {value === o.id && <motion.span layoutId={`${id}-thumb`} className="seg-thumb" transition={spring} />}
          <span className="seg-text">{o.name}</span>
        </button>
      ))}
    </div>
  );
}

export function Search({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="search">
      <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" /><path d="m13 13 4 4" /></svg>
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
      {value && (
        <button type="button" className="search-clear" onClick={() => onChange("")} aria-label="Clear search">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m6 6 8 8M14 6l-8 8" /></svg>
        </button>
      )}
    </label>
  );
}

/**
 * A detail panel that slides in from the right edge and leaves the same way. The list behind stays visible,
 * dimmed only slightly, so the admin keeps their place. Escape or the scrim closes it.
 */
export function Sheet({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    requestAnimationFrame(() => ref.current?.focus());
    return () => { window.removeEventListener("keydown", onKey); prev?.focus?.(); };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} />
          <motion.aside
            ref={ref}
            tabIndex={-1}
            className={`sheet${wide ? " sheet-wide" : ""}`}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={spring}
          >
            <header className="sheet-head">
              <h2>{title}</h2>
              <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
                <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m6 6 8 8M14 6l-8 8" /></svg>
              </button>
            </header>
            <div className="sheet-body">{children}</div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

export function Field({ label, value, mono }: { label: string; value: ReactNode; mono?: boolean }) {
  return (
    <div className="field">
      <dt>{label}</dt>
      <dd className={mono ? "data" : undefined}>{value ?? "—"}</dd>
    </div>
  );
}

export function ErrorNote({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div className="note note-bad" role="alert">
      <span>{children}</span>
      {onRetry && <button type="button" className="link-btn" onClick={onRetry}>Try again</button>}
    </div>
  );
}

/** Placeholder rows in the table's own shape while the first page loads. */
export function SkeletonRows({ cols, rows = 8 }: { cols: number; rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, r) => (
        <tr key={r} className="skeleton-row" aria-hidden="true">
          {Array.from({ length: cols }, (_, c) => <td key={c}><span className="skeleton" style={{ width: `${40 + ((r * 7 + c * 13) % 45)}%` }} /></td>)}
        </tr>
      ))}
    </>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      {children && <p className="empty-text">{children}</p>}
    </div>
  );
}

/**
 * Settled money per day. One series, so one hue and no legend; the hover tooltip and a hidden table carry
 * the exact numbers. Bars are anchored to the baseline with 4px rounded tops and a 2px gap.
 */
export function DayBars({ series, height = 180, label }: { series: DayPoint[]; height?: number; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(700);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(200, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const max = Math.max(1, ...series.map((d) => d.total));
  const nice = niceMax(max);
  const padL = 0;
  const padB = 22;
  const H = height;
  const plotH = H - padB - 8;
  const slot = (W - padL) / series.length;
  const bw = Math.max(4, slot - 2);
  const y = (v: number) => 8 + plotH - (v / nice) * plotH;
  const h = hover !== null ? series[hover] : null;
  return (
    <figure className="bars">
      <div className="bars-plot" ref={box}>
        <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={label} onMouseLeave={() => setHover(null)}>
          {[0.5, 1].map((f) => (
            <g key={f}>
              <line x1={0} x2={W} y1={y(nice * f)} y2={y(nice * f)} className="bars-grid" />
              <text x={W} y={y(nice * f) - 5} textAnchor="end" className="bars-scale-label">{compact(nice * f)}</text>
            </g>
          ))}
          <line x1={0} x2={W} y1={y(0)} y2={y(0)} className="bars-base" />
          {series.map((d, i) => {
            const x = padL + i * slot + 1;
            const top = y(d.total);
            const bh = Math.max(d.total ? 2 : 0, y(0) - top);
            const r = Math.min(4, bh, bw / 2);
            return (
              <g key={d.day}>
                {bh > 0 && (
                  <path
                    className={`bar${hover === i ? " bar-on" : ""}${i === series.length - 1 ? " bar-today" : ""}`}
                    d={`M${x},${y(0)} V${y(0) - bh + r} Q${x},${y(0) - bh} ${x + r},${y(0) - bh} H${x + bw - r} Q${x + bw},${y(0) - bh} ${x + bw},${y(0) - bh + r} V${y(0)} Z`}
                  />
                )}
                <rect x={padL + i * slot} y={0} width={slot} height={H - padB} fill="transparent" onMouseEnter={() => setHover(i)} />
              </g>
            );
          })}
        </svg>
        {h && hover !== null && (
          <div className="bars-tip" style={{ left: `${((hover + 0.5) / series.length) * 100}%` }} role="status">
            <span className="bars-tip-day">{weekday(h.day)} {shortDay(h.day)}</span>
            <span className="bars-tip-val data">{ugx(h.total)}</span>
            <span className="bars-tip-sub">{h.count} {h.count === 1 ? "payment" : "payments"}</span>
          </div>
        )}
      </div>
      <div className="bars-axis" aria-hidden="true">
        {series.map((d, i) => (
          <span key={d.day} className={i % 2 === (series.length - 1) % 2 ? "" : "bars-axis-skip"}>{i === series.length - 1 ? "Today" : shortDay(d.day)}</span>
        ))}
      </div>
      <table className="sr-only">
        <caption>{label}</caption>
        <thead><tr><th>Day</th><th>Settled</th><th>Payments</th></tr></thead>
        <tbody>{series.map((d) => <tr key={d.day}><td>{shortDay(d.day)}</td><td>{ugx(d.total)}</td><td>{d.count}</td></tr>)}</tbody>
      </table>
    </figure>
  );
}

function niceMax(v: number) {
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}
function compact(v: number) {
  if (v >= 1e6) return `${+(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `${+(v / 1e3).toFixed(0)}k`;
  return String(v);
}
