import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "../api";
import { href, setQuery, type Route } from "../App";
import { date, num, phone, ugx, when } from "../format";
import type { CodeItem, MerchantDetail, MerchantRow, MerchantStatus } from "../types";
import { DayBars, Empty, ErrorNote, Field, Pill, Search, Segmented, Sheet, SkeletonRows, useDebounced, useLoad } from "../ui";

type Filter = "all" | MerchantStatus;
const FILTERS: { id: Filter; name: string }[] = [
  { id: "all", name: "All" }, { id: "active", name: "Active" }, { id: "pending", name: "Waiting" }, { id: "suspended", name: "Suspended" },
];
export const merchantPill = (s: MerchantStatus) => <Pill status={s === "pending" ? "open" : s} label={s === "pending" ? "Waiting for verification" : undefined} />;

export function Merchants({ route }: { route: Route }) {
  const status = (route.query.get("status") ?? "all") as Filter;
  const open = route.query.get("open");
  const [q, setQ] = useState(route.query.get("q") ?? "");
  const dq = useDebounced(q.trim());
  const qs = new URLSearchParams({ status, limit: "200", ...(dq ? { q: dq } : {}) }).toString();
  const { data, error, loading, reload } = useLoad(() => api<MerchantRow[]>("GET", `/v1/admin/merchants?${qs}`), [qs]);

  return (
    <div className="view">
      <header className="view-head">
        <div>
          <h1>Merchants</h1>
          <p className="view-sub">{data ? `${num(data.length)} ${data.length === 1 ? "shop" : "shops"}${data.length === 200 ? " shown, narrow the search to see others" : ""}` : " "}</p>
        </div>
      </header>
      <div className="toolbar">
        <Search value={q} onChange={setQ} placeholder="Search shop name or merchant code" />
        <Segmented label="Status" value={status} options={FILTERS} onChange={(v) => setQuery(route, { status: v === "all" ? null : v })} />
      </div>
      {error && <ErrorNote onRetry={reload}>{error}</ErrorNote>}
      <div className="panel panel-flush">
        <table className={`table${loading && data ? " table-busy" : ""}`}>
          <thead><tr><th>Shop</th><th>Status</th><th className="hide-md">Sticker</th><th className="num hide-sm">Payments</th><th className="num">Received</th><th className="hide-md">Joined</th></tr></thead>
          <tbody>
            {!data && loading ? <SkeletonRows cols={6} /> : data?.map((m) => (
              <tr key={m.id} className="row-link" onClick={() => setQuery(route, { open: m.id }, true)}>
                <td>
                  <button type="button" className="cell-btn" onClick={(e) => { e.stopPropagation(); setQuery(route, { open: m.id }, true); }}>
                    <span className="cell-main">{m.name}</span>
                    <span className="cell-sub data">{m.code}</span>
                  </button>
                </td>
                <td>{merchantPill(m.status)}</td>
                <td className="hide-md">{m.hasSticker ? <span className="dot-label dot-ok">Live</span> : <span className="dot-label">None</span>}</td>
                <td className="num data hide-sm">{num(m.received.count)}</td>
                <td className="num data">{ugx(m.received.total)}</td>
                <td className="hide-md nowrap">{date(m.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && data.length === 0 && <Empty title="No merchants match">{dq ? "Check the spelling, or search by merchant code (MRC…)." : "Shops appear here when they apply in the app."}</Empty>}
      </div>
      <MerchantSheet id={open} onClose={() => setQuery(route, { open: null })} onChanged={reload} />
    </div>
  );
}

function MerchantSheet({ id, onClose, onChanged }: { id: string | null; onClose: () => void; onChanged: () => void }) {
  const [m, setM] = useState<MerchantDetail | null>(null);
  const [codes, setCodes] = useState<CodeItem[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const load = useCallback(() => {
    if (!id) return;
    setErr(null);
    Promise.all([api<MerchantDetail>("GET", `/v1/admin/merchants/${id}`), api<CodeItem[]>("GET", `/v1/admin/codes?merchantId=${id}&kind=static&limit=20`)])
      .then(([mm, cc]) => { setM(mm); setCodes(cc); })
      .catch((e) => setErr(e instanceof ApiError ? e.message : String(e)));
  }, [id]);
  useEffect(() => { setM(null); setConfirm(false); load(); }, [load]);

  const setStatus = async (status: "active" | "suspended") => {
    setBusy(true); setErr(null);
    try { await api("POST", `/v1/admin/merchants/${id}/status`, { status }); setConfirm(false); load(); onChanged(); }
    catch (e) { setErr(e instanceof ApiError ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  return (
    <Sheet open={!!id} onClose={onClose} title={m?.name ?? "Merchant"} wide>
      {err && <ErrorNote>{err}</ErrorNote>}
      {!m && !err && <div className="skeleton skeleton-block" />}
      {m && (
        <>
          <div className="sheet-hero">
            <div>
              <p className="sheet-name">{m.name}</p>
              <p className="muted data">{m.code}{m.legalName ? ` · ${m.legalName}` : ""}</p>
            </div>
            {merchantPill(m.status)}
          </div>

          {m.status === "pending" ? <VerifyForm m={m} onDone={() => { load(); onChanged(); }} /> : (
            <>
              <dl className="stats">
                <div><dt>Received</dt><dd className="data">{ugx(m.totals.settled)}</dd><dd className="stats-sub">{num(m.totals.count)} payments</dd></div>
                <div><dt>Available to withdraw</dt><dd className="data">{ugx(m.balance.available)}</dd>{m.balance.held > 0 && <dd className="stats-sub">{ugx(m.balance.held)} on hold</dd>}</div>
              </dl>
              <DayBars series={m.series} height={120} label={`${m.name}: settled per day, last 14 days`} />
            </>
          )}

          <section className="sheet-section">
            <h3>Tills and stickers</h3>
            {m.tills.length === 0 ? <p className="muted">No till yet. A till is added when the shop is verified.</p> : (
              <ul className="till-list">
                {m.tills.map((t) => {
                  const live = codes.find((c) => c.till.id === t.id && c.state === "issued");
                  return (
                    <li key={t.id}>
                      <div>
                        <p className="cell-main">Till {t.label}</p>
                        <p className="cell-sub">{[t.area, t.city].filter(Boolean).join(", ")} · {live ? `Sticker live since ${date(live.createdAt)}` : "No live sticker"}</p>
                      </div>
                      {m.status === "active" && (
                        <a className="btn-quiet" href={href("/design", { merchant: m.id, till: t.id, ...(live ? { replace: "1" } : {}) })}>{live ? "Replace sticker" : "Design sticker"}</a>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {codes.length > 0 && <a className="chev" href={href("/codes", { merchant: m.id, scope: m.name })}>Sticker history</a>}
          </section>

          <dl className="fields">
            <Field label="Owner" value={<>{m.owner.name ?? "—"}<br /><span className="data">{phone(m.owner.phone)}</span></>} />
            <Field label="Payout number" value={phone(m.payoutPhone)} mono />
            <Field label="Kind" value={`${m.kind === "fixed" ? "Fixed shop" : "Mobile seller"}, ${m.tier} tier`} />
            <Field label="Registration" value={m.registrationNo} mono />
            <Field label="Applied" value={when(m.createdAt)} />
            <Field label="Verified" value={m.verifiedAt ? when(m.verifiedAt) : "Not yet"} />
          </dl>

          <div className="sheet-actions">
            <a className="btn-quiet" href={href("/payments", { merchant: m.id, scope: m.name })}>See payments</a>
            {m.status === "active" && !confirm && <button type="button" className="btn-danger-quiet" onClick={() => setConfirm(true)}>Suspend shop</button>}
            {m.status === "suspended" && <button type="button" className="btn-quiet" onClick={() => setStatus("active")} disabled={busy}>Reactivate shop</button>}
          </div>
          {confirm && (
            <div className="confirm" role="alertdialog" aria-labelledby="suspend-h">
              <p id="suspend-h"><strong>Suspend {m.name}?</strong> Every sticker and code it holds is withdrawn for good, and customers who scan them are told not to pay. If you reactivate it later, issue new stickers.</p>
              <div className="confirm-actions">
                <button type="button" className="btn-danger" onClick={() => setStatus("suspended")} disabled={busy}>{busy ? "Suspending…" : "Suspend"}</button>
                <button type="button" className="btn-quiet" onClick={() => setConfirm(false)}>Cancel</button>
              </div>
            </div>
          )}
        </>
      )}
    </Sheet>
  );
}

/** Field-agent verification: legal name, shop photo and the first till's location. */
function VerifyForm({ m, onDone }: { m: MerchantDetail; onDone: () => void }) {
  const [f, setF] = useState({ legalName: m.legalName ?? "", photoUrl: "", label: "T1", city: "Kampala", area: "", lat: "", lon: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const lat = Number(f.lat), lon = Number(f.lon);
  const ok = f.legalName.trim().length >= 2 && /^https:\/\//.test(f.photoUrl) && /^[A-Za-z0-9-]{1,12}$/.test(f.label) && f.city.trim().length >= 2 && f.lat !== "" && f.lon !== "" && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      await api("POST", `/v1/admin/merchants/${m.id}/verify`, {
        legalName: f.legalName.trim(), photoUrl: f.photoUrl.trim(),
        till: { label: f.label, city: f.city.trim(), ...(f.area.trim() ? { area: f.area.trim() } : {}), lat, lon },
      });
      onDone();
    } catch (x) { setErr(x instanceof ApiError ? x.message : String(x)); }
    finally { setBusy(false); }
  };
  return (
    <form className="sheet-section form" onSubmit={submit}>
      <h3>Verify after the shop visit</h3>
      <p className="muted">Fill this in only once a field agent has seen the shop and its owner's ID.</p>
      <label className="input-label">Legal name<input className="input" value={f.legalName} onChange={set("legalName")} /></label>
      <label className="input-label">Shop photo (https link)<input className="input" value={f.photoUrl} onChange={set("photoUrl")} placeholder="https://" /></label>
      <div className="form-row">
        <label className="input-label">Till<input className="input" value={f.label} onChange={set("label")} /></label>
        <label className="input-label">City<input className="input" value={f.city} onChange={set("city")} /></label>
        <label className="input-label">Area<input className="input" value={f.area} onChange={set("area")} placeholder="Wandegeya" /></label>
      </div>
      <div className="form-row">
        <label className="input-label">Latitude<input className="input data" inputMode="decimal" value={f.lat} onChange={set("lat")} placeholder="0.3310" /></label>
        <label className="input-label">Longitude<input className="input data" inputMode="decimal" value={f.lon} onChange={set("lon")} placeholder="32.5710" /></label>
      </div>
      {err && <ErrorNote>{err}</ErrorNote>}
      <button className="btn-primary" disabled={!ok || busy}>{busy ? "Verifying…" : "Verify and activate"}</button>
    </form>
  );
}
