// The Medal Bin table (the profile's: black header bar, a row per season or year, the medals as chips). Shared by the
// profile tabs' College and World panels (Kyle 2026-11-30: each tab "modeled the same with the table at top, medal bin
// and then records").
import type { ReactNode } from 'react'

export function MedalBinTable({ rows, first = 'Year' }: { rows: { key: string | number; label: ReactNode; chips: ReactNode }[]; first?: string }) {
  if (!rows.length) return null
  return (
    <div className="mb-8">
      <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-widest mb-3">Medal Bin</h3>
      <div className="border border-black overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead><tr className="bg-slate-900 text-white"><th className="px-3 py-1 text-left text-xs font-bold uppercase tracking-wide w-24">{first}</th><th className="px-3 py-1 text-left text-xs font-bold uppercase tracking-wide">Medals</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.key} className={`border-t border-slate-100 ${i % 2 ? 'bg-slate-50' : 'bg-white'}`}>
                <td className="px-3 py-1.5 align-top whitespace-nowrap font-semibold tabular-nums text-slate-600">{r.label}</td>
                <td className="px-2 py-1.5"><div className="flex flex-wrap gap-1.5">{r.chips}</div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
