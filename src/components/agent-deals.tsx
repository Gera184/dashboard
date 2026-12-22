"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { X } from "lucide-react";
import type { Store } from "@/lib/types";
import { agentSales, formatDate, monthLabel, monthOf } from "@/lib/data";
import { formatILS } from "@/lib/format";
import { deleteSale } from "@/lib/actions";
import { DeleteButton } from "./forms";
import { Progress } from "./widgets";

/** Query string for the current page with ?agent= set (or removed when id is null). */
export function useAgentHref() {
  const pathname = usePathname();
  const params = useSearchParams();
  return (id: string | null) => {
    const q = new URLSearchParams(params.toString());
    if (id) q.set("agent", id);
    else q.delete("agent");
    const s = q.toString();
    return s ? `${pathname}?${s}` : pathname;
  };
}

/** The agent's name as a button that opens their deals. */
export function AgentButton({ id, name, count }: { id: string; name: string; count?: number }) {
  const router = useRouter();
  const href = useAgentHref();
  return (
    <button type="button" className="agent-btn" onClick={() => router.replace(href(id), { scroll: false })} aria-haspopup="dialog" title={`העסקאות של ${name}`}>
      <span className="agent-name">{name}</span>
      {count !== undefined && <span className="agent-count num">{count === 1 ? "עסקה אחת" : `${count} עסקאות`}</span>}
    </button>
  );
}

/** Side sheet with one agent's deals. Opens when the URL has ?agent=<id>. */
export function AgentDeals({ store, month }: { store: Store; month: string }) {
  const params = useSearchParams();
  const router = useRouter();
  const href = useAgentHref();
  const id = params.get("agent");
  const agent = id ? store.employees.find((e) => e.id === id) : undefined;
  const ref = useRef<HTMLDialogElement>(null);
  const [scope, setScope] = useState<"month" | "all">("month");

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (agent && !d.open) { setScope("month"); d.showModal(); }
    if (!agent && d.open) d.close();
  }, [agent]);

  const close = () => router.replace(href(null), { scroll: false });

  const deals = agent ? agentSales(store, agent.id, scope === "month" ? month : undefined) : [];
  const total = deals.reduce((s, x) => s + x.amount, 0);
  const rate = agent?.commissionRate ?? 0;
  const commission = Math.round(total * rate) / 100;
  const monthTotal = agent ? agentSales(store, agent.id, month).reduce((s, x) => s + x.amount, 0) : 0;

  // Month subtotals for the "all" view.
  const byMonth = new Map<string, number>();
  if (scope === "all") for (const d of deals) byMonth.set(monthOf(d.date), (byMonth.get(monthOf(d.date)) ?? 0) + d.amount);

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby="agent-deals-t"
      onClose={() => { if (params.get("agent")) close(); }}
      onClick={(e) => { if (e.target === e.currentTarget) ref.current?.close(); }}
    >
      {agent && (
        <div className="sheet-body">
          <header className="sheet-head">
            <div>
              <h2 id="agent-deals-t">{agent.name}{agent.archived && <small className="muted"> · בארכיון</small>}</h2>
              <p className="muted">
                עמלה <span className="num">{rate}%</span>
                {agent.target > 0 && <> · יעד חודשי <span className="num">{formatILS(agent.target)}</span></>}
              </p>
            </div>
            <button type="button" className="icon-btn" onClick={() => ref.current?.close()} aria-label="סגירה" autoFocus>
              <X size={18} aria-hidden />
            </button>
          </header>

          <div className="seg" role="radiogroup" aria-label="תקופה">
            <button type="button" role="radio" aria-checked={scope === "month"} onClick={() => setScope("month")}>{monthLabel(month)}</button>
            <button type="button" role="radio" aria-checked={scope === "all"} onClick={() => setScope("all")}>כל התקופה</button>
          </div>

          <dl className="sheet-stats">
            <div><dt>מכירות</dt><dd className="num">{formatILS(total)}</dd></div>
            <div><dt>עמלה</dt><dd className="num">{formatILS(commission)}</dd></div>
            <div><dt>עסקאות</dt><dd className="num">{deals.length}</dd></div>
          </dl>
          {scope === "month" && agent.target > 0 && (
            <div className="sheet-progress"><span className="muted">עמידה ביעד</span><Progress value={monthTotal / agent.target} /></div>
          )}

          {deals.length === 0 ? (
            <div className="empty"><p>{scope === "month" ? `אין ל${agent.name} עסקאות ב${monthLabel(month)}.` : `עדיין לא נרשמו עסקאות ל${agent.name}.`}</p></div>
          ) : (
            <ul className="deal-list">
              {deals.map((d, i) => {
                const m = monthOf(d.date);
                const newMonth = scope === "all" && (i === 0 || monthOf(deals[i - 1].date) !== m);
                return (
                  <li key={d.id} className={newMonth ? "with-month" : undefined}>
                    {newMonth && (
                      <div className="deal-month">
                        <span>{monthLabel(m)}</span>
                        <span className="num">{formatILS(byMonth.get(m) ?? 0)}</span>
                      </div>
                    )}
                    <div className="deal">
                      <div className="deal-main">
                        <strong className="num">{formatILS(d.amount)}</strong>
                        <span className="muted num">{formatDate(d.date)}</span>
                      </div>
                      <div className="deal-sub">
                        <span className="deal-note">{d.note || <span className="faint">ללא הערה</span>}</span>
                        <span className="muted">עמלה <span className="num">{formatILS(Math.round(d.amount * rate) / 100)}</span></span>
                      </div>
                      <DeleteButton action={deleteSale} id={d.id} confirmText={`למחוק את העסקה על סך ${formatILS(d.amount)}?`} label="מחיקת עסקה" />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </dialog>
  );
}
