import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { DEFAULT_TIMEZONE } from "@/lib/time";
import { requireViewer } from "@/modules/auth/session";
import { getStudentRecords } from "@/modules/fulfilment/queries";
import { getCurrentMarket } from "@/modules/markets/queries";
import { dayLabel, formatClock } from "@/modules/runs/logic";

export const metadata: Metadata = { title: "Student records" };

const COLUMNS = [
  ["suborders", "Orders (one per shop)"],
  ["collectedOriginal", "Collected in original slot"],
  ["collectedAfterReschedule", "Collected after reschedule"],
  ["reschedules", "Rescheduled"],
  ["cancelFree", "Free cancels"],
  ["cancelLate", "Late cancels (1 per checkout)"],
  ["cancelAfterOrderBy", "After order-by"],
  ["cancelNoReschedule", "No reschedule possible"],
  ["cancelAfterReschedule", "After reschedule"],
  ["noFault", "No-fault"],
  ["noShows", "Verified no-shows"],
] as const;

/**
 * Behaviour record during the pilot (R12.1–R12.3): counts only, no score and no consequence.
 * Admins only; sellers never see it. Test accounts are left out.
 */
export default async function StudentRecordsPage({ searchParams }: PageProps<"/admin/students">) {
  await connection();
  await requireViewer("/admin/students");
  const market = await getCurrentMarket();
  if (!market) return null;
  const sp = await searchParams;
  const days = sp.days === "30" ? 30 : null;
  const rows = await getStudentRecords(market.id, days);
  const tz = market.timezone ?? DEFAULT_TIMEZONE;
  const now = new Date();

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Student records</h1>
        <p className="text-sm text-muted">
          Observation only during the pilot: no score, no penalty, no restriction. Used to calibrate
          rules after the pilot review. Shops never see this page.
        </p>
      </div>
      <div className="flex gap-2">
        {[
          [null, "All time"],
          [30, "Last 30 days"],
        ].map(([d, label]) => (
          <Link
            key={String(label)}
            href={d ? "/admin/students?days=30" : "/admin/students"}
            aria-current={days === d ? "page" : undefined}
            className={
              "flex min-h-11 items-center rounded-xl px-4 text-sm font-semibold " +
              (days === d ? "bg-[#172918] text-white" : "border border-line bg-white")
            }
          >
            {label}
          </Link>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="rounded-2xl border border-line bg-white p-4 text-sm text-muted">
          No orders from students yet.
        </p>
      ) : (
        <>
          {/* Phones: one card per student, key numbers first, everything else on tap. */}
          <ul className="space-y-2 md:hidden">
            {rows.map((r) => {
              const cancelled =
                r.cancelFree +
                r.cancelLate +
                r.cancelAfterOrderBy +
                r.cancelNoReschedule +
                r.cancelAfterReschedule;
              return (
                <li
                  key={r.studentId}
                  className="rounded-2xl border border-line bg-white p-4 text-sm"
                >
                  <p className="font-semibold">{r.fullName ?? r.email.split("@")[0]}</p>
                  <p className="text-xs text-muted">
                    {r.email}
                    {r.lastOrderAt
                      ? ` · last order ${dayLabel(r.lastOrderAt, now, tz) || "today"} ${formatClock(r.lastOrderAt, tz)}`
                      : ""}
                  </p>
                  <dl className="mt-2 grid grid-cols-4 gap-2 text-center">
                    {[
                      ["Orders", r.suborders],
                      ["Collected", r.collectedOriginal + r.collectedAfterReschedule],
                      ["Cancelled", cancelled],
                      ["No-shows", r.noShows],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-xl bg-surface px-1 py-2">
                        <dd className="text-lg font-bold tabular-nums">{value}</dd>
                        <dt className="text-xs text-muted">{label}</dt>
                      </div>
                    ))}
                  </dl>
                  <details className="mt-2">
                    <summary className="cursor-pointer font-semibold text-action">
                      All numbers
                    </summary>
                    <dl className="mt-1 divide-y divide-line">
                      {COLUMNS.map(([key, label]) => (
                        <div key={key} className="flex justify-between gap-3 py-1">
                          <dt className="text-muted">{label}</dt>
                          <dd className="tabular-nums">{r[key]}</dd>
                        </div>
                      ))}
                    </dl>
                  </details>
                </li>
              );
            })}
          </ul>
          <div className="hidden overflow-x-auto rounded-2xl border border-line bg-white md:block">
            <table className="min-w-full text-sm">
              <thead className="bg-surface text-left">
                <tr>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Student
                  </th>
                  {COLUMNS.map(([, label]) => (
                    <th key={label} scope="col" className="px-3 py-2 text-right font-semibold">
                      {label}
                    </th>
                  ))}
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Last order
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <tr key={r.studentId}>
                    <th scope="row" className="whitespace-nowrap px-3 py-2 text-left font-normal">
                      <span className="font-semibold">{r.fullName ?? r.email.split("@")[0]}</span>
                      <span className="block text-xs text-muted">{r.email}</span>
                    </th>
                    {COLUMNS.map(([key]) => (
                      <td key={key} className="px-3 py-2 text-right tabular-nums">
                        {r[key]}
                      </td>
                    ))}
                    <td className="whitespace-nowrap px-3 py-2 text-muted">
                      {r.lastOrderAt
                        ? `${dayLabel(r.lastOrderAt, now, tz) || "Today"} ${formatClock(r.lastOrderAt, tz)}`
                        : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
