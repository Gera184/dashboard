"use client";

import { useMonthData } from "@/lib/use-month-data";
import { Loading } from "@/components/loading";
import { campaignTypeSuggestions, campaignsFor, defaultDateFor, formatDate, monthLabel } from "@/lib/data";
import { formatILS } from "@/lib/format";
import { CampaignForm, DeleteButton } from "@/components/forms";
import { Empty } from "@/components/empty";
import { deleteCampaign } from "@/lib/actions";
import { AgentButton, AgentDeals } from "@/components/agent-deals";

export function MarketingView() {
  const { store, month } = useMonthData();
  if (!store) return <Loading />;
  const active = store.employees.filter((e) => !e.archived);
  const rows = campaignsFor(store, month);
  const names = new Map(store.employees.map((e) => [e.id, e.name]));
  const total = rows.reduce((s, r) => s + r.budget, 0);

  return (
    <>
      <section className="card" aria-labelledby="mkt-add-t">
        <div className="card-head">
          <h2 id="mkt-add-t">הוספת תקציב שיווק</h2>
          <span className="muted">התקציב נרשם לנציג ולחודש שנבחרו ומופיע גם בטבלת הנציגים</span>
        </div>
        {active.length === 0 ? (
          <Empty text="קודם הוסיפו נציג, ואז אפשר לתת לו תקציב שיווק." href="/dashboard/employees" cta="לעמוד הנציגים" />
        ) : (
          <CampaignForm employees={active.map((e) => ({ id: e.id, name: e.name }))} types={campaignTypeSuggestions(store)} defaultDate={defaultDateFor(month)} />
        )}
      </section>

      <section className="card" aria-labelledby="mkt-list-t">
        <div className="card-head">
          <h2 id="mkt-list-t">תקציב שיווק ב{monthLabel(month)}</h2>
          <span className="total-pill">סה״כ תקציב <strong className="num">{formatILS(total)}</strong></span>
        </div>
        {rows.length === 0 ? (
          <Empty text="אין תקציבי שיווק רשומים בחודש הזה." />
        ) : (
          <div className="table-scroll">
            <table className="data">
              <thead>
                <tr><th>נציג</th><th className="end">תקציב</th><th>סוג קמפיין</th><th>תאריך</th><th>הערה</th><th><span className="visually-hidden">פעולות</span></th></tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id}>
                    <td>{names.has(c.employeeId) ? <AgentButton id={c.employeeId} name={names.get(c.employeeId)!} /> : <span className="muted">נציג שנמחק</span>}</td>
                    <td className="num end">{formatILS(c.budget)}</td>
                    <td>{c.campaignType}</td>
                    <td className="num muted">{formatDate(c.date)}</td>
                    <td className="wrap muted">{c.note}</td>
                    <td className="end">
                      <DeleteButton action={deleteCampaign} id={c.id} confirmText={`למחוק את התקציב על סך ${formatILS(c.budget)}?`} label="מחיקת תקציב" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <AgentDeals store={store} month={month} />
    </>
  );
}
