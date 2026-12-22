"use client";

import { Download } from "lucide-react";
import { downloadRaw, previousCopy, replaceStore } from "@/lib/local-store";
import { todayISO } from "@/lib/data";

/** Last line of defence: if a page crashes, the data can still be saved and the previous copy brought back. */
export default function DashboardError({ reset }: { error: Error; reset: () => void }) {
  const prev = typeof window === "undefined" ? null : previousCopy();
  const restore = () => {
    if (!prev || !confirm(`לשחזר את העותק הקודם (${prev.total - prev.dropped} רשומות)? מומלץ להוריד קודם את הנתונים הנוכחיים.`)) return;
    try { replaceStore(prev.store); reset(); } catch (err) { alert(err instanceof Error ? err.message : "השחזור נכשל."); }
  };
  return (
    <div className="card error-screen" role="alert">
      <h2>משהו השתבש בהצגת העמוד</h2>
      <p>הנתונים שלכם לא נמחקו. כדאי להוריד עותק שלהם לפני כל פעולה אחרת.</p>
      <div className="storage-actions">
        <button className="btn-secondary" type="button" onClick={() => downloadRaw(`finance-backup-${todayISO()}.json`)}><Download size={15} aria-hidden /> הורדת הנתונים</button>
        {prev && <button className="btn-secondary" type="button" onClick={restore}>שחזור העותק הקודם</button>}
        <button className="btn-primary" type="button" onClick={reset}>ניסיון נוסף</button>
      </div>
    </div>
  );
}
