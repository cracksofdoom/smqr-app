import { useEffect, useState } from "react";
import { api, ApiError } from "../api";
import { href, setQuery, type Route } from "../App";
import { full, num, phone, since, ugx, when } from "../format";
import type { Payment, PaymentDetail, PaymentPage, PaymentStatus } from "../types";
import { Empty, ErrorNote, Field, Pill, Search, Segmented, Sheet, SkeletonRows, useDebounced, useLoad } from "../ui";

type StatusFilter = "all" | PaymentStatus;
const STATUSES: { id: StatusFilter; name: string }[] = [
  { id: "all", name: "All" }, { id: "succeeded", name: "Paid" }, { id: "pending", name: "Waiting" },
  { id: "failed", name: "Failed" }, { id: "held", name: "On hold" }, { id: "reversed", name: "Reversed" },
];
type Range = "today" | "7" | "30" | "all";
const RANGES: { id: Range; name: string }[] = [{ id: "today", name: "Today" }, { id: "7", name: "7 days" }, { id: "30", name: "30 days" }, { id: "all", name: "All time" }];
const PAGE = 50;

export function Payments({ route }: { route: Route }) {
  const status = (route.query.get("status") ?? "all") as StatusFilter;
  const range = (route.query.get("range") ?? "all") as Range;
  const merchantId = route.query.get("merchant");
  const payerUserId = route.query.get("payer");
  const scopeName = route.query.get("scope");
  const open = route.query.get("open");
  const [q, setQ] = useState(route.query.get("q") ?? "");
  const dq = useDebounced(q.trim());
  useEffect(() => { if ((route.query.get("q") ?? "") !== dq) setQuery(route, { q: dq || null }); }, [dq]); // eslint-disable-line react-hooks/exhaustive-deps

  const params = new URLSearchParams({ limit: String(PAGE) });
  if (status !== "all") params.set("status", status);
  if (range !== "all") params.set("from", since(range === "today" ? 1 : Number(range)));
  if (merchantId) params.set("merchantId", merchantId);
  if (payerUserId) params.set("payerUserId", payerUserId);
  if (dq) params.set("q", dq);
  const qs = params.toString();

  const { data, setData, error, loading, reload } = useLoad(() => api<PaymentPage>("GET", `/v1/admin/payments?${qs}`), [qs]);
  const [more, setMore] = useState(false);
  const [moreErr, setMoreErr] = useState<string | null>(null);
  const loadMore = async () => {
    if (!data?.rows.length) return;
    setMore(true); setMoreErr(null);
    try {
      const p = new URLSearchParams(qs);
      p.set("before", data.rows[data.rows.length - 1].createdAt);
      const r = await api<PaymentPage>("GET", `/v1/admin/payments?${p}`);
      setData({ rows: [...data.rows, ...r.rows], totals: data.totals });
    } catch (e) { setMoreErr(e instanceof ApiError ? e.message : String(e)); }
    finally { setMore(false); }
  };
  const rows = data?.rows ?? [];
  const total = data?.totals;
  const hasMore = !!total && rows.length < total.count;

  return (
    <div className="view">
      <header className="view-head">
        <div>
          <h1>Payments</h1>
          <p className="view-sub" aria-live="polite">
            {total ? <>{num(total.count)} {total.count === 1 ? "payment" : "payments"} · <span className="data">{ugx(total.settled)}</span> settled</> : " "}
          </p>
        </div>
      </header>

      <div className="toolbar">
        <Search value={q} onChange={setQ} placeholder="Search phone, shop, merchant code or reference" />
        <Segmented label="Time range" value={range} options={RANGES} onChange={(v) => setQuery(route, { range: v === "all" ? null : v })} />
      </div>
      <div className="toolbar">
        <Segmented label="Status" value={status} options={STATUSES} onChange={(v) => setQuery(route, { status: v === "all" ? null : v })} />
        {(merchantId || payerUserId) && (
          <span className="chip">
            {merchantId ? "Shop" : "Customer"}: {scopeName ?? "selected"}
            <button type="button" aria-label="Remove this filter" onClick={() => setQuery(route, { merchant: null, payer: null, scope: null })}>
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m6 6 8 8M14 6l-8 8" /></svg>
            </button>
          </span>
        )}
      </div>

      {error && <ErrorNote onRetry={reload}>{error}</ErrorNote>}

      <div className="panel panel-flush">
        <table className={`table${loading && data ? " table-busy" : ""}`}>
          <thead>
            <tr><th>Time</th><th>Payer</th><th>Shop</th><th className="hide-md">Code</th><th className="num">Amount</th><th>Status</th></tr>
          </thead>
          <tbody>
            {!data && loading ? <SkeletonRows cols={6} /> : rows.map((p) => <PaymentRow key={p.id} p={p} onOpen={() => setQuery(route, { open: p.id }, true)} />)}
          </tbody>
        </table>
        {data && rows.length === 0 && (
          <Empty title="No payments match">{dq || status !== "all" || range !== "all" ? "Try a wider time range or clear the search." : "Payments appear here the moment a customer pays."}</Empty>
        )}
      </div>
      {moreErr && <ErrorNote onRetry={loadMore}>{moreErr}</ErrorNote>}
      {hasMore && <button type="button" className="btn-quiet more" onClick={loadMore} disabled={more}>{more ? "Loading…" : `Show ${Math.min(PAGE, total!.count - rows.length)} more`}</button>}

      <PaymentSheet id={open} onClose={() => setQuery(route, { open: null })} />
    </div>
  );
}

function PaymentRow({ p, onOpen }: { p: Payment; onOpen: () => void }) {
  return (
    <tr className="row-link" onClick={onOpen}>
      <td className="nowrap">{when(p.createdAt)}</td>
      <td>
        <button type="button" className="cell-btn" onClick={(e) => { e.stopPropagation(); onOpen(); }}>
          <span className="cell-main">{p.payer.name ?? phone(p.payer.phone)}</span>
          {p.payer.name && <span className="cell-sub data">{phone(p.payer.phone)}</span>}
        </button>
      </td>
      <td><span className="cell-main">{p.merchant.name}</span><span className="cell-sub">{p.merchant.code} · Till {p.till.label}</span></td>
      <td className="hide-md"><span className="cell-sub-only">{p.code.kind === "static" ? (p.code.name ?? "Sticker") : p.code.kind === "dynamic" ? `Sale ${p.reference ?? ""}` : "USSD code"}</span></td>
      <td className="num data">{ugx(p.amount)}</td>
      <td><Pill status={p.status} /></td>
    </tr>
  );
}

export function PaymentSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const [p, setP] = useState<PaymentDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!id) return;
    setP(null); setErr(null);
    api<PaymentDetail>("GET", `/v1/admin/payments/${id}`).then(setP).catch((e) => setErr(e instanceof ApiError ? e.message : String(e)));
  }, [id]);
  return (
    <Sheet open={!!id} onClose={onClose} title="Payment">
      {err && <ErrorNote>{err}</ErrorNote>}
      {!p && !err && <div className="skeleton skeleton-block" />}
      {p && (
        <>
          <div className="sheet-hero">
            <p className="sheet-amount data">{ugx(p.amount)}</p>
            <Pill status={p.status} />
          </div>
          <p className="muted">{p.payer.name ?? "A customer"} paid {p.merchant.name}, {full(p.createdAt)}.</p>
          {p.failureReason && <div className="note note-bad"><span>{p.failureReason}</span></div>}
          <dl className="fields">
            <Field label="Payer" value={<>{p.payer.name ?? "—"}<br /><span className="data">{phone(p.payer.phone)}</span></>} />
            <Field label="Shop" value={<>{p.merchant.name}<br /><span className="data">{p.merchant.code} · Till {p.till.label}</span></>} />
            <Field label="Paid with" value={p.code.kind === "static" ? `Printed sticker${p.code.name ? `: ${p.code.name}` : ""}` : p.code.kind === "dynamic" ? "One-time sale code" : "USSD one-time code"} />
            <Field label="Reference" value={p.reference} mono />
            <Field label="Fee" value={ugx(p.fee)} mono />
            <Field label="Location check" value={p.locationCheck.replace(/_/g, " ")} />
            <Field label="Provider" value={p.provider} />
            <Field label="Completed" value={p.completedAt ? full(p.completedAt) : "Not yet"} />
            <Field label="Payment ID" value={p.id} mono />
          </dl>
          {p.reports.length > 0 && (
            <section className="sheet-section">
              <h3>Reports</h3>
              <ul className="report-list">
                {p.reports.map((r) => (
                  <li key={r.id}><Pill status={r.status} /> <strong>{r.kind.replace(/_/g, " ")}</strong> · {when(r.createdAt)}{r.details && <p className="muted">{r.details}</p>}</li>
                ))}
              </ul>
            </section>
          )}
          <div className="sheet-actions">
            <a className="btn-quiet" href={href("/payments", { merchant: p.merchant.id, scope: p.merchant.name })}>All payments to this shop</a>
            {p.payer.userId && <a className="btn-quiet" href={href("/payments", { payer: p.payer.userId, scope: p.payer.name ?? phone(p.payer.phone) })}>All from this payer</a>}
          </div>
        </>
      )}
    </Sheet>
  );
}
