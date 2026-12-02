import { connection } from "next/server";
import { requireUserId } from "@/lib/auth";
import { monthlyHistory } from "@/lib/data/history";
import { monthOf } from "@/lib/data/usage";
import { formatMonth } from "@/lib/plan-dates";
import { panel } from "./panel";

/** The last 12 months with any activity (plan 13). */
export async function HistoryPanel() {
  const userId = await requireUserId();
  const rows = await monthlyHistory(userId);
  await connection();
  const thisMonth = monthOf(new Date()).getTime();

  if (rows.length === 0) {
    return <p className={`${panel} px-5 py-6 text-md text-ink-muted md:px-8`}>No activity yet. Your months show up here.</p>;
  }
  return (
    <div className={`${panel} overflow-hidden`}>
      <table className="w-full text-left text-md">
        <caption className="sr-only">Generations used and chats started per month</caption>
        <thead className="border-b border-line font-display text-sm uppercase tracking-label text-ink-muted">
          <tr>
            <th scope="col" className="px-5 py-3 font-medium md:px-8">Month</th>
            <th scope="col" className="px-3 py-3 text-right font-medium">Generations</th>
            <th scope="col" className="px-5 py-3 text-right font-medium md:px-8">Chats</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line-soft">
          {rows.map(({ month, used, chats }) => (
            <tr key={month.toISOString()}>
              <th scope="row" className="px-5 py-3 font-medium md:px-8">
                {formatMonth(month)}
                {month.getTime() === thisMonth && <span className="ml-2 text-sm text-ink-muted">(this month)</span>}
              </th>
              <td className="px-3 py-3 text-right tabular-nums">{used}</td>
              <td className="px-5 py-3 text-right tabular-nums md:px-8">{chats}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
