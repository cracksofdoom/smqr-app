/**
 * The docs reader: a GitBook-style three-column layout. Grouped navigation on the left, the page in the middle,
 * "On this page" on the right, and ⌘K search over every section of every page. Routes live in the hash
 * (#/slug or #/slug/section), so the build stays a static file that works on any host.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";
import { ChevronDown, ChevronLeft, ChevronRight, Close, GitHubMark, IconSidebar, Logo, Search } from "../components/Marks";
import { REPO, ThemeToggle, spring } from "../site";
import { DOCS, GROUPS, type DocPage } from "./content";

function parse(): { slug: string; section?: string } {
  const [slug, section] = window.location.hash.replace(/^#\/?/, "").split("/");
  return { slug: DOCS.some((d) => d.slug === slug) ? slug : DOCS[0].slug, section: section || undefined };
}

function useRoute() {
  const [route, setRoute] = useState(parse);
  useEffect(() => {
    const on = () => setRoute(parse());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

export function DocsApp() {
  const { slug, section } = useRoute();
  const index = DOCS.findIndex((d) => d.slug === slug);
  const page = DOCS[index];
  const prev = DOCS[index - 1];
  const next = DOCS[index + 1];
  const [searching, setSearching] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const articleRef = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    document.title = `${page.title} · SMQR Pay Docs`;
    setDrawer(false);
  }, [page]);

  // Scroll to the section named in the route once the page has rendered, else to the top.
  useEffect(() => {
    const id = window.setTimeout(() => {
      const el = section ? document.getElementById(section) : null;
      if (el) el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      else window.scrollTo({ top: 0 });
    }, 60);
    return () => window.clearTimeout(id);
  }, [slug, section, reduce]);

  // ⌘K / Ctrl K and "/" open search.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest("input, textarea");
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        setSearching(true);
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  // Heading anchors inside the article keep the page in the route: #/slug/section.
  const onArticleClick = (e: React.MouseEvent) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a[data-section]");
    if (!a) return;
    e.preventDefault();
    window.location.hash = `#/${slug}/${a.dataset.section}`;
  };

  return (
    <MotionConfig reducedMotion="user">
      <a className="skip" href="#doc-main">
        Skip to content
      </a>
      <header className="docs-top">
        <div className="docs-top-bar">
          <button type="button" className="docs-icon-btn docs-drawer-btn" aria-label="Open navigation" onClick={() => setDrawer(true)}>
            <IconSidebar width={20} height={20} />
          </button>
          <a className="brand" href="../">
            <Logo width={24} height={24} />
            <span>SMQR Pay</span>
          </a>
          <span className="docs-badge">Docs</span>
          <button type="button" className="docs-search-btn" onClick={() => setSearching(true)}>
            <Search width={16} height={16} />
            <span>Search the docs</span>
            <kbd>{isMac ? "⌘" : "Ctrl"} K</kbd>
          </button>
          <nav className="docs-top-links" aria-label="Site">
            <a href="../">Website</a>
            <a href="../try/">Try it</a>
          </nav>
          <div className="docs-top-end">
            <button type="button" className="docs-icon-btn docs-search-icon" aria-label="Search the docs" onClick={() => setSearching(true)}>
              <Search width={19} height={19} />
            </button>
            <ThemeToggle />
            <a className="nav-ghost" href={REPO} rel="noopener" aria-label="Source on GitHub">
              <GitHubMark width={17} height={17} />
            </a>
          </div>
        </div>
      </header>

      <div className="docs-shell">
        <aside className="docs-side" aria-label="Documentation">
          <SideNav current={slug} />
        </aside>

        <main id="doc-main" className="docs-main">
          <AnimatePresence mode="wait" initial={false}>
            <motion.article
              key={slug}
              ref={articleRef}
              className="doc"
              onClick={onArticleClick}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6, transition: { duration: 0.12 } }}
              transition={spring}
            >
              <p className="doc-crumbs">
                <span>{page.group}</span>
                <ChevronRight width={13} height={13} aria-hidden="true" />
                <span aria-current="page">{page.title}</span>
              </p>
              <h1>{page.title}</h1>
              <p className="doc-desc">{page.description}</p>
              <div className="doc-body">{page.body()}</div>
              <p className="doc-source">From the project report: {page.source}.</p>
              <nav className="doc-pager" aria-label="Previous and next">
                {prev ? (
                  <a href={`#/${prev.slug}`} className="doc-pager-link">
                    <small>
                      <ChevronLeft width={14} height={14} /> Previous
                    </small>
                    <strong>{prev.title}</strong>
                  </a>
                ) : (
                  <span />
                )}
                {next && (
                  <a href={`#/${next.slug}`} className="doc-pager-link doc-pager-next">
                    <small>
                      Next <ChevronRight width={14} height={14} />
                    </small>
                    <strong>{next.title}</strong>
                  </a>
                )}
              </nav>
            </motion.article>
          </AnimatePresence>
        </main>

        <aside className="docs-toc" aria-label="On this page">
          <Toc slug={slug} articleRef={articleRef} />
        </aside>
      </div>

      <AnimatePresence>
        {drawer && (
          <>
            <motion.div className="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setDrawer(false)} />
            <motion.aside
              className="docs-drawer"
              aria-label="Documentation"
              role="dialog"
              aria-modal="true"
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={spring}
            >
              <div className="docs-drawer-head">
                <span className="docs-badge">Docs</span>
                <button type="button" className="docs-icon-btn" aria-label="Close navigation" onClick={() => setDrawer(false)} autoFocus>
                  <Close width={20} height={20} />
                </button>
              </div>
              <SideNav current={slug} idPrefix="drawer" />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <AnimatePresence>{searching && <SearchDialog onClose={() => setSearching(false)} />}</AnimatePresence>
    </MotionConfig>
  );
}

/* ------------------------------------------------------------------ Sidebar */

function SideNav({ current, idPrefix = "side" }: { current: string; idPrefix?: string }) {
  const currentGroup = DOCS.find((d) => d.slug === current)!.group;
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  return (
    <nav className="side-nav">
      {GROUPS.map((g) => {
        const pages = DOCS.filter((d) => d.group === g);
        const isOpen = !closed[g] || g === currentGroup;
        const listId = `${idPrefix}-${g.replace(/\W+/g, "-")}`;
        return (
          <div key={g} className="side-group">
            <button
              type="button"
              className="side-group-btn"
              aria-expanded={isOpen}
              aria-controls={listId}
              onClick={() => setClosed((c) => ({ ...c, [g]: isOpen }))}
            >
              {g}
              <ChevronDown width={14} height={14} className="side-caret" />
            </button>
            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.ul
                  id={listId}
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={spring}
                >
                  {pages.map((p) => (
                    <li key={p.slug}>
                      <a href={`#/${p.slug}`} className="side-link" aria-current={p.slug === current ? "page" : undefined}>
                        {p.slug === current && (
                          <motion.span layoutId={`${idPrefix}-active`} className="side-active" transition={spring} />
                        )}
                        <span className="side-label">{p.title}</span>
                      </a>
                    </li>
                  ))}
                </motion.ul>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </nav>
  );
}

/* ------------------------------------------------------------------ On this page */

function Toc({ slug, articleRef }: { slug: string; articleRef: React.RefObject<HTMLElement | null> }) {
  const [heads, setHeads] = useState<{ id: string; text: string }[]>([]);
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    // Wait for the entering article before reading its headings.
    const t = window.setTimeout(() => {
      const els = Array.from(articleRef.current?.querySelectorAll<HTMLHeadingElement>("h2[id]") ?? []);
      setHeads(els.map((h) => ({ id: h.id, text: h.textContent?.replace(/^#/, "") ?? "" })));
      setActive(els[0]?.id ?? null);
    }, 80);
    return () => window.clearTimeout(t);
  }, [slug, articleRef]);

  useEffect(() => {
    if (!heads.length) return;
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        let cur = heads[0].id;
        for (const h of heads) {
          const el = document.getElementById(h.id);
          if (el && el.getBoundingClientRect().top < 140) cur = h.id;
        }
        if (window.innerHeight + window.scrollY >= document.body.scrollHeight - 4) cur = heads[heads.length - 1].id;
        setActive(cur);
      });
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", on);
    };
  }, [heads]);

  if (!heads.length) return null;
  return (
    <div className="toc">
      <p className="toc-title">On this page</p>
      <ul>
        {heads.map((h) => (
          <li key={h.id}>
            <a href={`#/${slug}/${h.id}`} className="toc-link" aria-current={active === h.id ? "location" : undefined}>
              {active === h.id && <motion.span layoutId="toc-active" className="toc-active" transition={spring} />}
              {h.text}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------------ Search */

interface Entry {
  page: DocPage;
  section?: { id: string; title: string };
  text: string;
}

/** Renders every page once, off screen, and splits it at its headings. Built on first open, then kept. */
let built: Promise<Entry[]> | null = null;
function buildIndex(): Promise<Entry[]> {
  built ??= import("react-dom/server").then(({ renderToStaticMarkup }) => {
    const out: Entry[] = [];
    const parser = new DOMParser();
    for (const page of DOCS) {
      const doc = parser.parseFromString(`<div>${renderToStaticMarkup(<>{page.body()}</>)}</div>`, "text/html");
      doc.querySelectorAll(".doc-anchor").forEach((a) => a.remove());
      // Separate table cells, list items and blocks, so their words don't run together in snippets.
      doc.querySelectorAll("td, th, li, p, div, figcaption, strong").forEach((e) => e.append(" "));
      let cur: Entry = { page, text: `${page.description} ` };
      for (const node of Array.from(doc.body.firstElementChild!.children)) {
        if (node.tagName === "H2") {
          out.push(cur);
          cur = { page, section: { id: node.id, title: node.textContent ?? "" }, text: "" };
        } else cur.text += `${(node.textContent ?? "").replace(/\s+/g, " ")} `;
      }
      out.push(cur);
    }
    return out;
  });
  return built;
}

function snippet(text: string, terms: string[]) {
  const lower = text.toLowerCase();
  const at = Math.max(0, Math.min(...terms.map((t) => lower.indexOf(t)).filter((i) => i >= 0)));
  const start = Math.max(0, at - 50);
  return (start > 0 ? "…" : "") + text.slice(start, start + 150).trim() + (start + 150 < text.length ? "…" : "");
}

function SearchDialog({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState("");
  const [index, setIndex] = useState<Entry[] | null>(null);
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const opener = useRef<Element | null>(document.activeElement);

  useEffect(() => {
    input.current?.focus();
    buildIndex().then(setIndex);
    const prev = opener.current;
    return () => (prev as HTMLElement | null)?.focus?.();
  }, []);

  const results = useMemo(() => {
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) {
      return DOCS.slice(0, 6).map((page) => ({ page, section: undefined, text: page.description, score: 0 }));
    }
    if (!index) return [];
    return index
      .map((e) => {
        const title = e.page.title.toLowerCase();
        const head = e.section?.title.toLowerCase() ?? "";
        const body = e.text.toLowerCase();
        let score = 0;
        for (const t of terms) {
          if (title.includes(t)) score += e.section ? 2 : 6;
          else if (head.includes(t)) score += 5;
          else if (body.includes(t)) score += 1;
          else return null;
        }
        return { ...e, text: snippet(e.text, terms), score };
      })
      .filter((x): x is Entry & { score: number } => !!x)
      .sort((a, b) => b.score - a.score)
      .slice(0, 12);
  }, [q, index]);

  useEffect(() => setSel(0), [q]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  const go = useCallback(
    (r: { page: DocPage; section?: { id: string } }) => {
      window.location.hash = `#/${r.page.slug}${r.section ? `/${r.section.id}` : ""}`;
      onClose();
    },
    [onClose],
  );

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") onClose();
    else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSel((s) => Math.min(s + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSel((s) => Math.max(s - 1, 0));
    } else if (e.key === "Enter" && results[sel]) go(results[sel]);
  };

  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  return (
    <>
      <motion.div className="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.div
        className="search"
        role="dialog"
        aria-modal="true"
        aria-label="Search the docs"
        onKeyDown={onKey}
        initial={{ opacity: 0, scale: 0.96, y: -8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: -8 }}
        transition={spring}
      >
        <div className="search-field">
          <Search width={18} height={18} />
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search the docs"
            aria-label="Search the docs"
            aria-controls="search-results"
            aria-activedescendant={results[sel] ? `sr-${sel}` : undefined}
            role="combobox"
            aria-expanded="true"
            autoComplete="off"
            spellCheck={false}
          />
          <kbd>Esc</kbd>
        </div>
        <ul ref={list} id="search-results" role="listbox" className="search-results">
          {!q && <li className="search-hint">Start here</li>}
          {results.map((r, i) => (
            <li
              key={`${r.page.slug}-${r.section?.id ?? ""}`}
              id={`sr-${i}`}
              data-i={i}
              role="option"
              aria-selected={i === sel}
              className="search-result"
              onPointerMove={() => setSel(i)}
              onClick={() => go(r)}
            >
              <span className="search-path">
                {r.page.group}
                {r.section && (
                  <>
                    <ChevronRight width={11} height={11} /> {r.page.title}
                  </>
                )}
              </span>
              <strong>
                <Mark text={r.section?.title ?? r.page.title} terms={terms} />
              </strong>
              <span className="search-snippet">
                <Mark text={r.text} terms={terms} />
              </span>
            </li>
          ))}
          {q && index && !results.length && <li className="search-empty">No results for “{q}”. Try fewer or shorter words.</li>}
          {q && !index && <li className="search-empty">Preparing the index…</li>}
        </ul>
        <p className="search-foot">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> to move
          </span>
          <span>
            <kbd>↵</kbd> to open
          </span>
        </p>
      </motion.div>
    </>
  );
}

function Mark({ text, terms }: { text: string; terms: string[] }) {
  if (!terms.length) return <>{text}</>;
  const re = new RegExp(`(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return (
    <>
      {text.split(re).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))}
    </>
  );
}
