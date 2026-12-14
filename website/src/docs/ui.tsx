/** Building blocks for a docs page. Headings get stable ids, so "On this page", search and deep links can find them. */
import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, IconCopy, IconInfo, IconWarn, IconShield } from "../components/Marks";

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");

export function H2({ children }: { children: string }) {
  const id = slugify(children);
  return (
    <h2 id={id} className="doc-h2">
      <a href={`#${id}`} className="doc-anchor" data-section={id} aria-hidden="true" tabIndex={-1}>
        #
      </a>
      {children}
    </h2>
  );
}

export function H3({ children }: { children: string }) {
  return <h3 className="doc-h3">{children}</h3>;
}

export function Lead({ children }: { children: ReactNode }) {
  return <p className="doc-lead">{children}</p>;
}

const TONES = {
  info: { icon: IconInfo, label: "Note" },
  warn: { icon: IconWarn, label: "Watch out" },
  ok: { icon: IconShield, label: "Why it matters" },
} as const;

export function Callout({ tone = "info", title, children }: { tone?: keyof typeof TONES; title?: string; children: ReactNode }) {
  const t = TONES[tone];
  return (
    <aside className={`callout callout-${tone}`}>
      <t.icon width={18} height={18} className="callout-icon" />
      <div>
        <p className="callout-title">{title ?? t.label}</p>
        <div className="callout-body">{children}</div>
      </div>
    </aside>
  );
}

/** A code block with a title bar and a copy button that confirms in place. */
export function Code({ children, title, lang }: { children: string; title?: string; lang?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(children);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      /* clipboard refused: nothing to confirm */
    }
  };
  return (
    <figure className="code">
      <figcaption>
        <span>{title ?? lang ?? "Code"}</span>
        <button type="button" onClick={copy} aria-label={copied ? "Copied" : "Copy code"}>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={copied ? "y" : "n"}
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.7 }}
              transition={{ type: "spring", bounce: 0, duration: 0.3 }}
              className="code-copy"
            >
              {copied ? <Check width={15} height={15} /> : <IconCopy width={15} height={15} />}
              {copied ? "Copied" : "Copy"}
            </motion.span>
          </AnimatePresence>
        </button>
      </figcaption>
      <pre>
        <code>{children}</code>
      </pre>
    </figure>
  );
}

export function Table({ head, rows, caption }: { head: string[]; rows: ReactNode[][]; caption?: string }) {
  return (
    <div className="doc-table">
      <table>
        {caption && <caption>{caption}</caption>}
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A numbered procedure. Each step is a title and a body. */
export function Steps({ items }: { items: [string, ReactNode][] }) {
  return (
    <ol className="steps">
      {items.map(([t, b]) => (
        <li key={t}>
          <p className="steps-title">{t}</p>
          <div className="steps-body">{b}</div>
        </li>
      ))}
    </ol>
  );
}

/** Links to other pages, shown as cards. `to` is a docs slug. */
export function Cards({ items }: { items: { to: string; title: string; line: string }[] }) {
  return (
    <div className="doc-cards">
      {items.map((c) => (
        <a key={c.to} className="doc-card" href={`#/${c.to}`}>
          <strong>{c.title}</strong>
          <span>{c.line}</span>
        </a>
      ))}
    </div>
  );
}

export const C = ({ children }: { children: ReactNode }) => <code className="ic">{children}</code>;
