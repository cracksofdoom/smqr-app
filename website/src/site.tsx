import { createContext, useContext, useEffect, useId, useRef, useState, type ComponentType, type ReactNode, type SVGProps } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import {
  GitHubMark, Logo, Menu, Close, ChevronRight, ChevronDown, Sun, Moon,
  IconBook, IconCode, IconFlask, IconLayers, IconShield, IconStore, IconSteps,
} from "./components/Marks";
import { setPref, useTheme, type Pref } from "./theme";

export const REPO = "https://github.com/cracksofdoom/smqr-app";

export type PageId = "home" | "how" | "try" | "merchants" | "protocol" | "research" | "docs";

/** Every page, in reading order. `path` is relative to the site root and ends in a slash. */
export const PAGES: { id: PageId; path: string; label: string; title: string }[] = [
  { id: "home", path: "", label: "Overview", title: "SMQR Pay" },
  { id: "how", path: "how-it-works/", label: "How it works", title: "How it works" },
  { id: "try", path: "try/", label: "Try it", title: "Try to forge a code" },
  { id: "merchants", path: "merchants/", label: "Merchants", title: "For merchants" },
  { id: "protocol", path: "protocol/", label: "Protocol", title: "The protocol" },
  { id: "research", path: "research/", label: "Research", title: "Research and results" },
  { id: "docs", path: "docs/", label: "Docs", title: "Documentation" },
];

/** Relative path from the current page back to the site root, so the build works at any host or sub-path. */
const RootContext = createContext("./");
export const useRoot = () => useContext(RootContext);

export function useHref() {
  const root = useRoot();
  return (id: PageId) => `${root}${PAGES.find((p) => p.id === id)!.path}` || "./";
}

/** UI springs: critically damped, no overshoot. */
export const spring = { type: "spring", bounce: 0, duration: 0.4 } as const;

/** Light or dark, from the nav. The new theme is revealed from the button that was pressed. */
export function ThemeToggle() {
  const { theme } = useTheme();
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label={`Switch to ${next} appearance`}
      title={`Switch to ${next} appearance`}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        setPref(next, { x: r.left + r.width / 2, y: r.top + r.height / 2 });
      }}
    >
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={theme}
          className="theme-glyph"
          initial={{ opacity: 0, rotate: -90, scale: 0.6 }}
          animate={{ opacity: 1, rotate: 0, scale: 1 }}
          exit={{ opacity: 0, rotate: 90, scale: 0.6 }}
          transition={spring}
        >
          {theme === "dark" ? <Moon width={18} height={18} /> : <Sun width={18} height={18} />}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}

/** The full choice, in the footer: follow the system, or pin one appearance. */
function Appearance() {
  const { pref } = useTheme();
  const options: { id: Pref; label: string }[] = [
    { id: "auto", label: "Auto" },
    { id: "light", label: "Light" },
    { id: "dark", label: "Dark" },
  ];
  return (
    <div className="appearance" role="group" aria-label="Appearance">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={pref === o.id}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setPref(o.id, { x: r.left + r.width / 2, y: r.top + r.height / 2 });
          }}
        >
          {pref === o.id && <motion.span layoutId="appearance-thumb" className="appearance-thumb" transition={spring} />}
          <span className="appearance-label">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

type MenuItem = { label: string; line: string; href: (h: (id: PageId) => string) => string; icon: ComponentType<SVGProps<SVGSVGElement>> };
type TopItem = { kind: "menu"; id: string; label: string; items: MenuItem[]; foot?: { label: string; page: PageId } } | { kind: "link"; page: PageId };

/** The header's contents. Menus group the pages a first-time reader is choosing between. */
const TOP: TopItem[] = [
  {
    kind: "menu",
    id: "product",
    label: "Product",
    items: [
      { label: "How it works", line: "Five checks between a fake code and your money", href: (h) => h("how"), icon: IconSteps },
      { label: "Try to forge a code", line: "The real verifier, running in your browser", href: (h) => h("try"), icon: IconShield },
      { label: "The protocol", line: "Two extra EMVCo tags, signed with Ed25519", href: (h) => h("protocol"), icon: IconCode },
      { label: "For merchants", line: "Smartphone or basic phone, every sale is signed", href: (h) => h("merchants"), icon: IconStore },
    ],
  },
  { kind: "link", page: "research" },
  {
    kind: "menu",
    id: "docs",
    label: "Docs",
    items: [
      { label: "Introduction", line: "What SMQR is, and the problem it solves", href: (h) => `${h("docs")}#/introduction`, icon: IconBook },
      { label: "Protocol reference", line: "Code format, signing and verification", href: (h) => `${h("docs")}#/code-format`, icon: IconCode },
      { label: "Building the system", line: "Architecture, payments, ledger and webhooks", href: (h) => `${h("docs")}#/architecture`, icon: IconLayers },
      { label: "Testing and results", line: "Test vectors, attack tests and timings", href: (h) => `${h("docs")}#/test-vectors`, icon: IconFlask },
    ],
    foot: { label: "Browse all docs", page: "docs" },
  },
];

/**
 * A floating header. At the top of the page it is part of the page; once the page scrolls it lifts into a
 * translucent pill. Menus open on hover with a short intent delay, on click or on Enter, and close on Escape.
 * One panel serves every menu and slides between triggers, so moving across the bar never flickers.
 */
function Nav({ current }: { current: PageId }) {
  const href = useHref();
  const [sheet, setSheet] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [anchor, setAnchor] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  const menuId = useId();
  const barRef = useRef<HTMLElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const triggers = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!open && !sheet) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (open) triggers.current[open]?.focus();
      setOpen(null);
      setSheet(false);
    };
    const onDown = (e: PointerEvent) => {
      if (open && barRef.current && !barRef.current.contains(e.target as Node)) setOpen(null);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open, sheet]);

  const place = (id: string) => {
    const t = triggers.current[id];
    const bar = barRef.current;
    if (t && bar) setAnchor(t.getBoundingClientRect().left - bar.getBoundingClientRect().left - 12);
  };
  const show = (id: string, now = false) => {
    window.clearTimeout(timer.current);
    const go = () => {
      place(id);
      setOpen(id);
    };
    if (now || open) go();
    else timer.current = window.setTimeout(go, 90);
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(null), 140);
  };
  const active = TOP.find((t): t is Extract<TopItem, { kind: "menu" }> => t.kind === "menu" && t.id === open);
  const inGroup = (t: TopItem) => t.kind === "menu" && t.items.some((i) => i.href(href).startsWith(href(current)) && current !== "home");

  return (
    <header className={`nav${scrolled ? " is-scrolled" : ""}`}>
      <div className="nav-shell">
        <a className="brand" href={href("home")} aria-current={current === "home" ? "page" : undefined}>
          <Logo width={26} height={26} />
          <span>SMQR Pay</span>
        </a>
        <nav aria-label="Main" className="nav-menu" ref={barRef} onPointerLeave={() => { hide(); setHover(null); }}>
          <ul className="nav-items">
            {TOP.map((t) => {
              const key = t.kind === "menu" ? t.id : t.page;
              const pill = hover === key && (
                <motion.span layoutId="nav-hover" className="nav-hover" transition={spring} aria-hidden="true" />
              );
              if (t.kind === "link") {
                const page = PAGES.find((p) => p.id === t.page)!;
                return (
                  <li key={key} onPointerEnter={() => { setHover(key); hide(); }}>
                    {pill}
                    <a className="nav-item" href={href(t.page)} aria-current={current === t.page ? "page" : undefined}>
                      {page.label}
                    </a>
                  </li>
                );
              }
              return (
                <li key={key} onPointerEnter={(e) => { setHover(key); if (e.pointerType === "mouse") show(t.id); }}>
                  {pill}
                  <button
                    ref={(el) => { triggers.current[t.id] = el; }}
                    type="button"
                    className={`nav-item${inGroup(t) ? " is-current" : ""}`}
                    aria-expanded={open === t.id}
                    aria-controls={`${menuId}-panel`}
                    onClick={() => (open === t.id ? setOpen(null) : show(t.id, true))}
                  >
                    {t.label}
                    <ChevronDown className="nav-caret" width={14} height={14} />
                  </button>
                </li>
              );
            })}
          </ul>
          <AnimatePresence>
            {active && (
              <motion.div
                id={`${menuId}-panel`}
                className="nav-panel"
                initial={{ opacity: 0, y: -6, scale: 0.97, x: anchor }}
                animate={{ opacity: 1, y: 0, scale: 1, x: anchor }}
                exit={{ opacity: 0, y: -6, scale: 0.97 }}
                transition={spring}
                onPointerEnter={() => window.clearTimeout(timer.current)}
              >
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.div
                    key={active.id}
                    className="nav-panel-body"
                    initial={{ opacity: 0, filter: "blur(4px)" }}
                    animate={{ opacity: 1, filter: "blur(0px)" }}
                    exit={{ opacity: 0, filter: "blur(4px)" }}
                    transition={{ duration: 0.18 }}
                  >
                    <ul>
                      {active.items.map((i) => (
                        <li key={i.label}>
                          <a className="nav-card" href={i.href(href)} onClick={() => setOpen(null)}>
                            <span className="nav-card-icon">
                              <i.icon width={18} height={18} />
                            </span>
                            <span>
                              <strong>{i.label}</strong>
                              <small>{i.line}</small>
                            </span>
                          </a>
                        </li>
                      ))}
                    </ul>
                    {active.foot && (
                      <a className="nav-panel-foot" href={href(active.foot.page)}>
                        {active.foot.label}
                        <ChevronRight width={14} height={14} />
                      </a>
                    )}
                  </motion.div>
                </AnimatePresence>
              </motion.div>
            )}
          </AnimatePresence>
        </nav>
        <div className="nav-end">
          <ThemeToggle />
          <a className="nav-ghost nav-wide" href={REPO} rel="noopener" aria-label="Source on GitHub">
            <GitHubMark width={17} height={17} />
          </a>
          <a className="btn btn-sm btn-ink nav-wide" href={href("docs")}>
            Read the docs
          </a>
          <button
            type="button"
            className="nav-toggle"
            aria-expanded={sheet}
            aria-controls={`${menuId}-sheet`}
            aria-label={sheet ? "Close menu" : "Open menu"}
            onClick={() => setSheet((o) => !o)}
          >
            {sheet ? <Close width={22} height={22} /> : <Menu width={22} height={22} />}
          </button>
        </div>
      </div>
      <AnimatePresence initial={false}>
        {sheet && (
          <motion.nav
            id={`${menuId}-sheet`}
            aria-label="Pages"
            className="nav-sheet"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={spring}
          >
            <div className="wrap nav-sheet-inner">
              {TOP.map((t) =>
                t.kind === "link" ? (
                  <a key={t.page} className="nav-sheet-top" href={href(t.page)} aria-current={current === t.page ? "page" : undefined}>
                    {PAGES.find((p) => p.id === t.page)!.label}
                  </a>
                ) : (
                  <div key={t.id} className="nav-sheet-group">
                    <p>{t.label}</p>
                    {t.items.map((i) => (
                      <a key={i.label} href={i.href(href)}>
                        {i.label}
                      </a>
                    ))}
                  </div>
                ),
              )}
              <a className="nav-sheet-top" href={REPO} rel="noopener">
                Source on GitHub
              </a>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}

function Footer() {
  const href = useHref();
  return (
    <footer className="foot">
      <div className="wrap">
        <div className="foot-grid">
          <div className="foot-about">
            <span className="brand">
              <Logo width={22} height={22} />
              SMQR Pay
            </span>
            <p>
              Signed Merchant QR. A final-year research project, group CS22-3, Makerere University. Not a licensed payment
              service.
            </p>
          </div>
          <nav aria-label="Site map" className="foot-links">
            {PAGES.map((p) => (
              <a key={p.id} href={href(p.id)}>
                {p.label}
              </a>
            ))}
          </nav>
          <div className="foot-links">
            <a href={REPO} rel="noopener">
              Source code
            </a>
            <a href={`${REPO}/tree/main/packages/smqr`} rel="noopener">
              The verifier
            </a>
            <a href={`${REPO}/tree/main/docs`} rel="noopener">
              Documentation
            </a>
          </div>
        </div>
        <div className="foot-bottom">
          <p className="foot-legal">EMV® is a registered trademark of EMVCo, LLC. App screens show sample data.</p>
          <Appearance />
        </div>
      </div>
    </footer>
  );
}

/** The link at the bottom of an inner page to the next one in reading order. */
export function NextPage({ id, line }: { id: PageId; line: string }) {
  const href = useHref();
  const page = PAGES.find((p) => p.id === id)!;
  return (
    <section className="next" aria-label="Next page">
      <a className="wrap next-link" href={href(id)}>
        <span className="next-label">Next: {page.label}</span>
        <span className="next-line">{line}</span>
        <ChevronRight className="next-chev" width={34} height={34} />
      </a>
    </section>
  );
}

/** A plain chevron link, the site's secondary action. */
export function More({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  const external = href.startsWith("http");
  return (
    <a className={`more ${className ?? ""}`} href={href} rel={external ? "noopener" : undefined}>
      {children}
      <ChevronRight width={16} height={16} />
    </a>
  );
}

export function Layout({ current, root, children }: { current: PageId; root: string; children: ReactNode }) {
  return (
    <RootContext.Provider value={root}>
      <MotionConfig reducedMotion="user">
        <a className="skip" href="#main">
          Skip to content
        </a>
        <Nav current={current} />
        <main id="main">{children}</main>
        <Footer />
      </MotionConfig>
    </RootContext.Provider>
  );
}
