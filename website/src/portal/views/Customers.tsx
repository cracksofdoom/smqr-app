import { useEffect, useState } from "react";
import { api, ApiError } from "../api";
import { href, setQuery, type Route } from "../App";
import { date, num, phone, ugx, when } from "../format";
import type { CustomerDetail, CustomerRow, PaymentPage } from "../types";
import { Empty, ErrorNote, Field, Pill, Search, Sheet, SkeletonRows, useDebounced, useLoad } from "../ui";

export function Customers({ route }: { route: Route }) {
  const open = route.query.get("open");
  const [q, setQ] = useState(route.query.get("q") ?? "");
  const dq = useDebounced(q.trim());
  const qs = new URLSearchParams({ limit: "200", ...(dq ? { q: dq } : {}) }).toString();
  const { data, error, loading, reload } = useLoad(() => api<CustomerRow[]>("GET", `/v1/admin/customers?${qs}`), [qs]);

  return (
    <div className="view">
      <header className="view-head">
        <div>
          <h1>Customers</h1>
          <p className="view-sub">People who have paid with SMQR, most recent first</p>
        </div>
      </header>
      <div className="toolbar">
        <Search value={q} onChange={setQ} placeholder="Search phone number or name" />
      </div>
      {error && <ErrorNote onRetry={reload}>{error}</ErrorNote>}
      <div className="panel panel-flush">
        <table className={`table${loading && data ? " table-busy" : ""}`}>
          <thead><tr><th>Customer</th><th className="num hide-sm">Payments</th><th className="num">Paid</th><th>Last payment</th><th className="hide-md">Joined</th></tr></thead>
          <tbody>
            {!data && loading ? <SkeletonRows cols={5} /> : data?.map((c) => (
              <tr key={c.id} className="row-link" onClick={() => setQuery(route, { open: c.id }, true)}>
                <td>
                  <button type="button" className="cell-btn" onClick={(e) => { e.stopPropagation(); setQuery(route, { open: c.id }, true); }}>
                    <span className="cell-main">{c.name ?? phone(c.phone)}</span>
                    {c.name && <span className="cell-sub data">{phone(c.phone)}</span>}
                  </button>
                </td>
                <td className="num data hide-sm">{num(c.payments)}</td>
                <td className="num data">{ugx(c.paid)}</td>
                <td className="nowrap">{c.lastPaymentAt ? when(c.lastPaymentAt) : "—"}</td>
                <td className="hide-md nowrap">{date(c.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && data.length === 0 && <Empty title={dq ? "No customer matches" : "No customers yet"}>{dq ? "Search by the last digits of the phone number, or by name." : "A customer appears here after their first payment."}</Empty>}
      </div>
      <CustomerSheet id={open} onClose={() => setQuery(route, { open: null })} />
    </div>
  );
}

function CustomerSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const [c, setC] = useState<CustomerDetail | null>(null);
  const [pays, setPays] = useState<PaymentPage | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!id) return;
    setC(null); setPays(null); setErr(null);
    Promise.all([api<CustomerDetail>("GET", `/v1/admin/customers/${id}`), api<PaymentPage>("GET", `/v1/admin/payments?payerUserId=${id}&limit=15`)])
      .then(([cc, pp]) => { setC(cc); setPays(pp); })
      .catch((e) => setErr(e instanceof ApiError ? e.message : String(e)));
  }, [id]);
  const name = c ? c.name ?? phone(c.phone) : "Customer";
  return (
    <Sheet open={!!id} onClose={onClose} title={name}>
      {err && <ErrorNote>{err}</ErrorNote>}
      {!c && !err && <div className="skeleton skeleton-block" />}
      {c && (
        <>
          <div className="sheet-hero">
            <div>
              <p className="sheet-name">{name}</p>
              <p className="muted data">{phone(c.phone)}</p>
            </div>
            <Pill status={c.status === "active" ? "active" : "suspended"} label={c.status === "active" ? "Active" : "Locked"} />
          </div>
          <dl className="stats">
            <div><dt>Paid</dt><dd className="data">{ugx(c.totals.settled)}</dd><dd className="stats-sub">{num(c.totals.count)} payments</dd></div>
            <div><dt>Reports filed</dt><dd className="data">{num(c.reportsFiled)}</dd></div>
          </dl>
          <section className="sheet-section">
            <h3>Recent payments</h3>
            <ul className="mini-list">
              {pays?.rows.map((p) => (
                <li key={p.id}>
                  <a href={href("/payments", { open: p.id })}>
                    <span><span className="cell-main">{p.merchant.name}</span><span className="cell-sub">{when(p.createdAt)}</span></span>
                    <span className="mini-right"><span className="data">{ugx(p.amount)}</span><Pill status={p.status} /></span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
          <dl className="fields">
            <Field label="Role" value={c.role} />
            <Field label="Joined" value={when(c.createdAt)} />
          </dl>
          <div className="sheet-actions">
            <a className="btn-quiet" href={href("/payments", { payer: c.id, scope: name })}>All payments by {c.name ? c.name.split(" ")[0] : "this customer"}</a>
          </div>
        </>
      )}
    </Sheet>
  );
}
