import { useState } from "react";
import { api, ApiError } from "../api";
import { href, setQuery, type Route } from "../App";
import { date, num, ugx, when } from "../format";
import { DEFAULT_DESIGN, downloadPng, downloadSvg, fileName, stickerSvg } from "../sticker";
import type { CodeItem } from "../types";
import { Empty, ErrorNote, Pill, Segmented, Sheet, SkeletonRows, useLoad } from "../ui";
import { printSticker } from "./print";

type Kind = "static" | "dynamic";
type State = "all" | "issued" | "revoked" | "consumed" | "expired";
const KINDS: { id: Kind; name: string }[] = [{ id: "static", name: "Printed stickers" }, { id: "dynamic", name: "Sale codes" }];
const STATES: { id: State; name: string }[] = [{ id: "all", name: "All" }, { id: "issued", name: "Live" }, { id: "revoked", name: "Withdrawn" }, { id: "consumed", name: "Used" }, { id: "expired", name: "Expired" }];

export function Codes({ route }: { route: Route }) {
  const kind = (route.query.get("kind") ?? "static") as Kind;
  const state = (route.query.get("state") ?? "all") as State;
  const merchantId = route.query.get("merchant");
  const open = route.query.get("open");
  const qs = new URLSearchParams({ kind, limit: "100", ...(state !== "all" ? { state } : {}), ...(merchantId ? { merchantId } : {}) }).toString();
  const { data, error, loading, reload } = useLoad(() => api<CodeItem[]>("GET", `/v1/admin/codes?${qs}`), [qs]);
  const selected = data?.find((c) => c.id === open) ?? null;

  return (
    <div className="view">
      <header className="view-head">
        <div>
          <h1>QR codes</h1>
          <p className="view-sub">Printed stickers stay at a till until withdrawn. Sale codes work once, for two minutes.</p>
        </div>
        <a className="btn-primary" href={href("/design")}>New sticker</a>
      </header>
      <div className="toolbar">
        <Segmented label="Kind" value={kind} options={KINDS} onChange={(v) => setQuery(route, { kind: v === "static" ? null : v, state: null })} />
        <Segmented label="State" value={state} options={kind === "static" ? STATES.filter((s) => s.id !== "consumed") : STATES} onChange={(v) => setQuery(route, { state: v === "all" ? null : v })} />
        {merchantId && (
          <span className="chip">
            Shop: {route.query.get("scope") ?? "selected"}
            <button type="button" aria-label="Remove this filter" onClick={() => setQuery(route, { merchant: null, scope: null })}>
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m6 6 8 8M14 6l-8 8" /></svg>
            </button>
          </span>
        )}
      </div>
      {error && <ErrorNote onRetry={reload}>{error}</ErrorNote>}
      <div className="panel panel-flush">
        <table className={`table${loading && data ? " table-busy" : ""}`}>
          <thead>
            <tr>
              <th>{kind === "static" ? "Sticker" : "Amount"}</th><th>Shop</th><th>State</th>
              <th className="num hide-sm">Payments</th><th className="num hide-sm">Received</th><th className="hide-md">Issued</th>
            </tr>
          </thead>
          <tbody>
            {!data && loading ? <SkeletonRows cols={6} /> : data?.map((c) => (
              <tr key={c.id} className="row-link" onClick={() => setQuery(route, { open: c.id }, true)}>
                <td>
                  <button type="button" className="cell-btn" onClick={(e) => { e.stopPropagation(); setQuery(route, { open: c.id }, true); }}>
                    {kind === "static" ? (
                      <span className="code-cell">
                        <span className="swatch" style={{ background: `var(--st-${(c.design ?? DEFAULT_DESIGN).color})` }} aria-hidden="true" />
                        <span><span className="cell-main">{c.name ?? `Till ${c.till.label} sticker`}</span><span className="cell-sub">{(c.design ?? DEFAULT_DESIGN).headline}</span></span>
                      </span>
                    ) : (
                      <><span className="cell-main data">{ugx(c.amount ?? 0)}</span><span className="cell-sub data">Ref {c.reference}</span></>
                    )}
                  </button>
                </td>
                <td><span className="cell-main">{c.merchant.name}</span><span className="cell-sub">{c.merchant.code} · Till {c.till.label}</span></td>
                <td><Pill status={c.state} /></td>
                <td className="num data hide-sm">{num(c.payments.count)}</td>
                <td className="num data hide-sm">{ugx(c.payments.total)}</td>
                <td className="hide-md nowrap">{when(c.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && data.length === 0 && (
          <Empty title={kind === "static" ? "No stickers here" : "No sale codes here"}>
            {kind === "static" ? <>Issue one from <a href={href("/design")}>New sticker</a>, or a merchant can issue their own in the app.</> : "Merchants make sale codes in the app, one per sale."}
          </Empty>
        )}
      </div>
      <CodeSheet code={selected} loaded={!!data} open={!!open} onClose={() => setQuery(route, { open: null })} onChanged={reload} />
    </div>
  );
}

function CodeSheet({ code: c, loaded, open, onClose, onChanged }: { code: CodeItem | null; loaded: boolean; open: boolean; onClose: () => void; onChanged: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const close = () => { setConfirm(false); setErr(null); onClose(); };

  const withdraw = async () => {
    if (!c) return;
    setBusy(true); setErr(null);
    try { await api("POST", `/v1/admin/codes/${c.id}/revoke`, {}); setConfirm(false); onChanged(); }
    catch (e) { setErr(e instanceof ApiError ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  const design = c?.design ?? DEFAULT_DESIGN;
  const input = c ? { design, shop: c.merchant.name, merchantCode: c.merchant.code, till: c.till.label, payload: c.payload } : null;

  return (
    <Sheet open={open} onClose={close} title={c ? (c.kind === "static" ? c.name ?? "Sticker" : `Sale code ${c.reference}`) : "Code"}>
      {!c && (loaded ? <p className="muted">This code is not in the list above. Clear the filters and open it again.</p> : <div className="skeleton skeleton-block" />)}
      {c && input && (
        <>
          <div className="sheet-hero">
            <div>
              <p className="sheet-name">{c.kind === "static" ? c.name ?? `Till ${c.till.label} sticker` : ugx(c.amount ?? 0)}</p>
              <p className="muted">{c.merchant.name} · Till {c.till.label}</p>
            </div>
            <Pill status={c.state} />
          </div>

          {c.kind === "static" && c.payload && (
            <div className="sticker-stage" dangerouslySetInnerHTML={{ __html: stickerSvg(input).svg }} />
          )}
          {c.kind === "static" && !c.payload && (
            <p className="muted">This sticker no longer works, so its code is not shown. Anyone who scans the printed copy is told not to pay.</p>
          )}

          <dl className="stats">
            <div><dt>Payments</dt><dd className="data">{num(c.payments.count)}</dd></div>
            <div><dt>Received</dt><dd className="data">{ugx(c.payments.total)}</dd></div>
          </dl>
          <dl className="fields">
            <div className="field"><dt>Issued</dt><dd>{when(c.createdAt)}</dd></div>
            {c.revokedAt && <div className="field"><dt>Withdrawn</dt><dd>{when(c.revokedAt)}</dd></div>}
            <div className="field"><dt>{c.state === "issued" ? "Valid until" : "Expiry"}</dt><dd>{c.kind === "static" ? date(c.expiresAt) : when(c.expiresAt)}</dd></div>
            <div className="field"><dt>Code ID</dt><dd className="data">{c.id}</dd></div>
          </dl>

          {err && <ErrorNote>{err}</ErrorNote>}
          {c.kind === "static" && c.state === "issued" && c.payload && (
            <div className="sheet-actions">
              <button type="button" className="btn-primary" onClick={() => printSticker(input)}>Print</button>
              <button type="button" className="btn-quiet" onClick={() => downloadPng(input, fileName(c.merchant.code, c.till.label))}>PNG</button>
              <button type="button" className="btn-quiet" onClick={() => downloadSvg(input, fileName(c.merchant.code, c.till.label))}>SVG</button>
              <a className="btn-quiet" href={href("/design", { merchant: c.merchant.id, till: c.till.id, code: c.id })}>Change the look</a>
              {!confirm && <button type="button" className="btn-danger-quiet" onClick={() => setConfirm(true)}>Withdraw</button>}
            </div>
          )}
          {c.kind === "dynamic" && c.state === "issued" && !confirm && (
            <div className="sheet-actions"><button type="button" className="btn-danger-quiet" onClick={() => setConfirm(true)}>Cancel this code</button></div>
          )}
          {confirm && (
            <div className="confirm" role="alertdialog" aria-labelledby="withdraw-h">
              <p id="withdraw-h"><strong>{c.kind === "static" ? "Withdraw this sticker?" : "Cancel this sale code?"}</strong> It stops working now. Customers who scan it are told not to pay.{c.kind === "static" ? " Tell the merchant to take the printed copy off the till." : ""}</p>
              <div className="confirm-actions">
                <button type="button" className="btn-danger" onClick={withdraw} disabled={busy}>{busy ? "Withdrawing…" : "Withdraw"}</button>
                <button type="button" className="btn-quiet" onClick={() => setConfirm(false)}>Keep it</button>
              </div>
            </div>
          )}
        </>
      )}
    </Sheet>
  );
}
