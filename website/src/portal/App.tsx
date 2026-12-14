/**
 * SMQR admin portal. One page, hash routes (#/payments?status=failed), so it deploys as a static file
 * beside the marketing site with no server rewrites. Admins sign in with the same phone code as the app.
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { MotionConfig } from "motion/react";
import { ApiError, API_URL, normalizePhone, requestCode, resume, setSignedOutHandler, signOut, verifyCode, type Me } from "./api";
import { phone as fmtPhone } from "./format";
import { Overview } from "./views/Overview";
import { Payments } from "./views/Payments";
import { Merchants } from "./views/Merchants";
import { Customers } from "./views/Customers";
import { Codes } from "./views/Codes";
import { Designer } from "./views/Designer";

// ---------- routing ----------
export interface Route { path: string; query: URLSearchParams }
function readRoute(): Route {
  const raw = location.hash.replace(/^#/, "") || "/overview";
  const [path, qs] = raw.split("?");
  return { path: path || "/overview", query: new URLSearchParams(qs ?? "") };
}
export function href(path: string, query?: Record<string, string | undefined | null>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) if (v) q.set(k, v);
  const s = q.toString();
  return `#${path}${s ? `?${s}` : ""}`;
}
export function go(path: string, query?: Record<string, string | undefined | null>, replace = false) {
  const next = href(path, query);
  if (replace) history.replaceState(null, "", next), window.dispatchEvent(new HashChangeEvent("hashchange"));
  else location.hash = next;
}
/** Merge into the current query string (null removes a key). Replaces history for filter changes. */
export function setQuery(route: Route, patch: Record<string, string | null | undefined>, push = false) {
  const q: Record<string, string> = Object.fromEntries(route.query);
  for (const [k, v] of Object.entries(patch)) if (v) q[k] = v; else delete q[k];
  go(route.path, q, !push);
}
function useRoute() {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const on = () => setRoute(readRoute());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}

const NAV: { path: string; name: string; icon: ReactNode }[] = [
  { path: "/overview", name: "Overview", icon: <path d="M3 10.5 10 4l7 6.5M5 9v7h10V9" /> },
  { path: "/payments", name: "Payments", icon: <><rect x="2.5" y="5" width="15" height="10" rx="2" /><path d="M2.5 8.5h15M6 12h3" /></> },
  { path: "/merchants", name: "Merchants", icon: <><path d="M3.5 4h13l1 4h-15l1-4z" /><path d="M4.5 8v8h11V8M8.5 16v-4h3v4" /></> },
  { path: "/customers", name: "Customers", icon: <><circle cx="10" cy="7" r="3" /><path d="M4 16.5c.8-3 3.2-4.5 6-4.5s5.2 1.5 6 4.5" /></> },
  { path: "/codes", name: "QR codes", icon: <><rect x="3" y="3" width="5.5" height="5.5" rx="1" /><rect x="11.5" y="3" width="5.5" height="5.5" rx="1" /><rect x="3" y="11.5" width="5.5" height="5.5" rx="1" /><path d="M11.5 11.5h2.5V14M17 11.5v.01M11.5 17h.01M14 17h3v-3" /></> },
  { path: "/design", name: "New sticker", icon: <><path d="M10 4v12M4 10h12" /></> },
];

export function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [booting, setBooting] = useState(true);
  useEffect(() => {
    setSignedOutHandler(() => setMe(null));
    resume().then((m) => setMe(m && m.role === "admin" ? m : null)).finally(() => setBooting(false));
  }, []);
  return (
    <MotionConfig reducedMotion="user">
      {booting ? <div className="boot" aria-busy="true" /> : me ? <Shell me={me} onSignOut={() => signOut().then(() => setMe(null))} /> : <SignIn onSignedIn={setMe} />}
    </MotionConfig>
  );
}

function Mark() {
  return (
    <svg viewBox="0 0 28 28" className="mark" aria-hidden="true">
      <rect width="28" height="28" rx="7" fill="#0b7a4b" />
      <path d="M8 8h5v5H8zM15 8h5v5h-5zM8 15h5v5H8z" fill="#fff" />
      <path d="M15.5 17.5l2 2 3.5-4" stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Shell({ me, onSignOut }: { me: Me; onSignOut: () => void }) {
  const route = useRoute();
  const [menu, setMenu] = useState(false);
  useEffect(() => setMenu(false), [route.path]);
  const section = "/" + route.path.split("/")[1];
  useEffect(() => {
    const n = NAV.find((x) => x.path === section)?.name ?? "Portal";
    document.title = `${n} · SMQR admin`;
  }, [section]);

  let view: ReactNode;
  switch (section) {
    case "/payments": view = <Payments route={route} />; break;
    case "/merchants": view = <Merchants route={route} />; break;
    case "/customers": view = <Customers route={route} />; break;
    case "/codes": view = <Codes route={route} />; break;
    case "/design": view = <Designer route={route} />; break;
    default: view = <Overview />;
  }

  return (
    <div className={`shell${menu ? " shell-menu" : ""}`}>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>Skip to content</a>
      <aside className="side" aria-label="Portal">
        <div className="side-brand">
          <Mark />
          <span>SMQR <span className="side-brand-sub">Admin</span></span>
          <button type="button" className="icon-btn side-toggle" aria-expanded={menu} aria-controls="side-nav" aria-label={menu ? "Close menu" : "Open menu"} onClick={() => setMenu((m) => !m)}>
            <svg viewBox="0 0 20 20" aria-hidden="true">{menu ? <path d="m6 6 8 8M14 6l-8 8" /> : <path d="M3.5 6.5h13M3.5 13.5h13" />}</svg>
          </button>
        </div>
        <nav id="side-nav" className="side-nav">
          {NAV.map((n) => (
            <a key={n.path} href={href(n.path)} className={`side-link${n.path === "/design" ? " side-link-action" : ""}`} aria-current={section === n.path ? "page" : undefined}>
              <svg viewBox="0 0 20 20" aria-hidden="true">{n.icon}</svg>
              {n.name}
            </a>
          ))}
        </nav>
        <div className="side-foot">
          <div className="side-user">
            <span className="side-user-name">{me.display_name ?? "Admin"}</span>
            <span className="side-user-phone">{fmtPhone(me.phone)}</span>
          </div>
          <button type="button" className="link-btn" onClick={onSignOut}>Sign out</button>
        </div>
      </aside>
      <main id="main" className="main" tabIndex={-1}>{view}</main>
    </div>
  );
}

function SignIn({ onSignedIn }: { onSignedIn: (m: Me) => void }) {
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [phoneInput, setPhoneInput] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const e164 = normalizePhone(phoneInput);

  const send = useCallback(async (ev?: React.FormEvent) => {
    ev?.preventDefault();
    if (!e164) { setErr("Enter a Ugandan mobile number, like 0772 123 456."); return; }
    setBusy(true); setErr(null);
    try { await requestCode(e164); setStep("code"); setCode(""); }
    catch (e) { setErr(e instanceof ApiError ? e.message : String(e)); }
    finally { setBusy(false); }
  }, [e164]);

  const verify = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!e164 || !/^\d{6}$/.test(code)) { setErr("Enter the 6-digit code from the text message."); return; }
    setBusy(true); setErr(null);
    try { onSignedIn(await verifyCode(e164, code)); }
    catch (e) { setErr(e instanceof ApiError ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  return (
    <main className="signin">
      <div className="signin-panel">
        <Mark />
        <h1>SMQR admin</h1>
        <p className="signin-lede">Payments, merchants and QR stickers. For SMQR staff only.</p>
        {step === "phone" ? (
          <form onSubmit={send} className="signin-form" noValidate>
            <label className="input-label" htmlFor="phone">Admin phone number</label>
            <input id="phone" className="input" inputMode="tel" autoComplete="tel" placeholder="0772 123 456" value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)} aria-invalid={!!err} aria-describedby={err ? "signin-err" : undefined} autoFocus />
            <button className="btn-primary" disabled={busy || !phoneInput}>{busy ? "Sending…" : "Send sign-in code"}</button>
          </form>
        ) : (
          <form onSubmit={verify} className="signin-form" noValidate>
            <label className="input-label" htmlFor="code">Code sent to {e164 && fmtPhone(e164)}</label>
            <input id="code" className="input input-code data" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} aria-invalid={!!err} aria-describedby={err ? "signin-err" : undefined} autoFocus />
            <button className="btn-primary" disabled={busy || code.length !== 6}>{busy ? "Checking…" : "Sign in"}</button>
            <div className="signin-alt">
              <button type="button" className="link-btn" onClick={() => { setStep("phone"); setErr(null); }}>Use another number</button>
              <button type="button" className="link-btn" onClick={() => send()} disabled={busy}>Send a new code</button>
            </div>
          </form>
        )}
        {err && <p id="signin-err" className="signin-err" role="alert">{err}</p>}
      </div>
      <p className="signin-foot">Connected to <span className="data">{API_URL}</span> · <a href="../">SMQR Pay website</a></p>
    </main>
  );
}
