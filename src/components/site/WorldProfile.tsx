// The world stage on the site (Kyle 2026-11-30; mock first): an NJSIAA wrestler who represented the US at the senior
// Worlds or Olympics gets a red, white and blue Team USA banner under his school banner and above his college bar(s),
// a World & Olympic section after high school and college (each spot with its researched bouts), and Insight lists
// every NJSIAA wrestler on the world stage. Data: src/lib/world/career.ts.
import Link from 'next/link'
import { Stardos_Stencil } from 'next/font/google'
import { StatsTable } from '@/components/StatsTable'
import { StatBoard, BoardCell } from '@/components/site/StatBoard'
import { MedalBinTable } from '@/components/site/MedalBinTable'
import { worldFacts, worldTotals, type WorldSpot, type WorldRosterRow } from '@/lib/world/career'

const stardos = Stardos_Stencil({ weight: '700', subsets: ['latin'] })
const NAVY = '#0A3161', RED = '#B31942'
const TH = 'text-left px-3 py-1 text-xs font-bold uppercase tracking-wide whitespace-nowrap'
const ord = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 >= 11 && n % 100 <= 13 ? 0 : n % 10 > 3 ? 0 : n % 10] ?? 'th'}`
const TYPE: Record<string, string> = { vsu: 'TF', vfa: 'Fall', vfo: 'Forfeit', dsq: 'DQ', vin: 'Inj.', vca: 'Cautions' }
const finishText = (s: WorldSpot) => (s.place === 1 ? 'Gold' : s.place === 2 ? 'Silver' : s.place === 3 ? 'Bronze' : s.place ? ord(s.place) : /boycott/i.test(s.finish ?? '') ? 'Team (boycott)' : 'Did not place')
const medalBg = (p: number | null) => (p === 1 ? '#D4AF37' : p === 2 ? '#A8A9AD' : p === 3 ? '#B87333' : null)
const eventName = (s: WorldSpot) => (s.event === 'Olympics' ? 'Olympic Games' : s.event === 'Non-Olympic Worlds' ? 'World Championships (non-Olympic weights)' : 'World Championships')

/** The Team USA banner: a thin white line and a red stripe top and bottom, navy between (the school banner's width) */
export function WorldBanner({ spots }: { spots: WorldSpot[] }) {
  if (!spots.length) return null
  const { won, competed } = worldFacts(spots)
  // Kyle 2026-11-30: three stars either side, TEAM USA in red; what he won on the first line, what he competed in on the second
  return (
    <div className="w-full text-white" style={{ background: NAVY, borderTop: `3px solid ${RED}`, borderBottom: `3px solid ${RED}`, boxShadow: 'inset 0 1px 0 #fff, inset 0 -1px 0 #fff' }}>
      <div className="px-4 sm:px-6 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        <span className="flex items-center gap-2 shrink-0">
          <span aria-hidden className="tracking-tighter text-[11px]">★★★</span>
          <span className={`${stardos.className} text-base uppercase tracking-tight leading-none`} style={{ color: RED, textShadow: '0 0 1px #fff, 0 0 1px #fff' }}>Team USA</span>
          <span aria-hidden className="tracking-tighter text-[11px]">★★★</span>
          <span className="opacity-75">Men&apos;s Freestyle</span>
        </span>
        <span className="flex flex-col gap-0.5 min-w-0">
          {won.length > 0 && <span className="font-semibold">{won.join(' · ')}</span>}
          <span className="opacity-85">{competed.join(' · ')}</span>
        </span>
      </div>
    </div>
  )
}

/** World & Olympic: a stats table (one row per spot), then a box per spot with its bouts */
export function WorldSection({ spots, tab = false }: { spots: WorldSpot[]; tab?: boolean }) {
  if (!spots.length) return null
  const t = worldTotals(spots)
  const rows = [...spots].sort((a, b) => b.year - a.year)
  const wl = (s: WorldSpot) => (s.bouts.length ? `${s.bouts.filter(b => b.won).length}-${s.bouts.filter(b => !b.won).length}` : '—')
  const sources = [...new Set(spots.flatMap(s => s.bouts.map(b => b.source ?? '')).join(' · ').split(' · ').filter(Boolean).map(s => (s.startsWith('http') ? new URL(s).hostname.replace(/^www\./, '') : 'Wikipedia')))]
  return (
    <div className={tab ? '' : 'mt-10'}>
      {!tab && <h2 className="mb-2 text-lg font-bold text-slate-900">World &amp; Olympic</h2>}
      <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-widest mb-3">Senior World Championships &amp; Olympic Games — Team USA, Men&apos;s Freestyle</h3>
      <div className="mb-5">
        <StatsTable
          columns={[
            { key: 'year', label: 'Year', align: 'left', numeric: false },
            { key: 'event', label: 'Event', align: 'left', numeric: false },
            { key: 'wt', label: 'Wt', align: 'center', numeric: false },
            { key: 'wl', label: 'W-L', align: 'center', numeric: false },
            { key: 'finish', label: 'Finish', align: 'left', numeric: false },
          ]}
          rows={rows.map(s => ({ year: s.year, event: s.event === 'Non-Olympic Worlds' ? 'Worlds (non-Olympic)' : s.event, wt: s.weight, wl: wl(s), finish: finishText(s) }))}
          footer={rows.length > 1 ? { year: 'Career', event: '', wt: '', wl: t.wins + t.losses ? `${t.wins}-${t.losses}` : '—',
            finish: [t.olympicGold + t.worldGold ? `${t.olympicGold + t.worldGold} gold` : '', t.olympicSilver + t.worldSilver ? `${t.olympicSilver + t.worldSilver} silver` : '', t.olympicBronze + t.worldBronze ? `${t.olympicBronze + t.worldBronze} bronze` : ''].filter(Boolean).join(' · ') } : undefined}
        />
      </div>
      {/* the profile's World tab: its own medal bin under the table (Kyle 2026-11-30) — a chip per Olympic / World
          spot, the medal in its color, the rest by place */}
      {/* only placed finishes (Kyle 2026-11-30: "DNPs aren't medals") */}
      {tab && <MedalBinTable rows={[...new Set(rows.filter(s => s.place != null).map(s => s.year))].map(y => ({ key: y, label: y, chips: <>{rows.filter(s => s.year === y && s.place != null).map(s => (
        <span key={s.entry_id} className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full border" style={medalBg(s.place) ? { background: medalBg(s.place)!, borderColor: medalBg(s.place)!, color: '#0f172a' } : { background: NAVY, borderColor: NAVY, color: '#fff' }}>
          {s.place === 1 ? '\u{1F947}' : s.place === 2 ? '\u{1F948}' : s.place === 3 ? '\u{1F949}' : null}
          <span>{s.event === 'Olympics' ? 'Olympics' : s.event === 'Non-Olympic Worlds' ? 'Worlds*' : 'Worlds'}</span>
          {!medalBg(s.place) && <span className="opacity-75">{ord(s.place!)}</span>}
          <span className="opacity-60">&apos;{String(s.year).slice(2)}</span>
        </span>
      ))}</> }))} />}
      {tab && spots.some(s => s.event === 'Non-Olympic Worlds' && s.place != null) && <p className="-mt-6 mb-8 text-[11px] text-slate-400">* World Championships at the non-Olympic weights (Olympic years).</p>}
      <div>
        {rows.map((s, i) => (
          <div key={s.entry_id} className={`border border-slate-300 overflow-hidden ${i > 0 ? '-mt-px' : ''}`}>
            <div className="px-4 py-2 flex flex-wrap items-center gap-2 text-white" style={{ background: NAVY, borderBottom: `3px solid ${RED}` }}>
              <span className="text-xs font-semibold uppercase tracking-widest">{s.year} {eventName(s)}</span>
              <span className="text-xs opacity-90">— {s.location ? `${s.location} · ` : ''}{s.weight}</span>
              <span className="ml-auto flex items-center gap-2 text-xs font-medium">
                {medalBg(s.place) && <span className="px-1.5 py-0.5 text-[11px] font-bold text-slate-900" style={{ background: medalBg(s.place)! }}>{finishText(s)}</span>}
                {!medalBg(s.place) && <span>{finishText(s)}</span>}
                {s.bouts.length > 0 && <span>{s.bouts.filter(b => b.won).length}W – {s.bouts.filter(b => !b.won).length}L</span>}
              </span>
            </div>
            {s.bouts.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="min-w-max w-full text-[13px]">
                  <thead><tr className="bg-slate-900 text-white">{['Round', 'Res', 'Opponent', 'Country', 'Result'].map(c => <th key={c} className={TH}>{c}</th>)}</tr></thead>
                  <tbody>
                    {s.bouts.map((b, j) => (
                      <tr key={j} className={`border-t border-slate-100 ${j % 2 === 0 ? 'bg-white' : 'bg-slate-50'}`}>
                        <td className="px-3 py-1 whitespace-nowrap text-slate-700 font-medium">{b.round ?? ''}</td>
                        <td className={`px-3 py-1 font-bold ${b.won ? 'text-emerald-700' : 'text-red-600'}`}>{b.won ? 'W' : 'L'}</td>
                        <td className="px-3 py-1 whitespace-nowrap text-slate-800">{b.opponent}</td>
                        <td className="px-3 py-1 whitespace-nowrap text-slate-500">{b.country}</td>
                        <td className="px-3 py-1 whitespace-nowrap tabular-nums text-slate-700">{[b.type && TYPE[b.type] && !/pin|dq|forfeit/i.test(b.score ?? '') ? TYPE[b.type] : null, b.score].filter(Boolean).join(' ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="px-4 py-2 text-xs text-slate-500">{/boycott/i.test(s.finish ?? '') ? 'The United States boycotted the 1980 Olympic Games; the team did not compete.' : 'Bouts not on file.'}</p>
            )}
          </div>
        ))}
      </div>
      {sources.length > 0 && <p className="mt-2 text-xs text-slate-500">Bouts from {sources.join(' and ')}. Rounds where the source names them.</p>}
    </div>
  )
}

/** Insight · World Stage: every NJSIAA wrestler who represented the US */
export function WorldListCore({ rows, embedded = false, live = true }: { rows: WorldRosterRow[]; embedded?: boolean; live?: boolean }) {
  const all = rows.flatMap(r => r.spots.map(s => ({ r, s }))).sort((a, b) => b.s.year - a.s.year || a.r.name.localeCompare(b.r.name))
  const medals = all.filter(x => x.s.place != null && x.s.place <= 3).length
  const link = (r: WorldRosterRow) => (live ? <Link prefetch={false} href={`/wrestler/${r.wrestler_id}`} className="font-medium text-slate-900 hover:underline">{r.name}</Link> : <span className="font-medium text-slate-900">{r.name}</span>)
  return (
    <div className={embedded ? '' : 'max-w-4xl mx-auto px-4 py-10'}>
      <div className="mb-4 border-t-[3px] border-b-[3px] px-4 py-3 text-white" style={{ background: NAVY, borderColor: RED }}>
        <div className={`${stardos.className} text-xl uppercase tracking-tight`}>NJSIAA on the World Stage</div>
        <p className="mt-1 text-xs opacity-90">NJSIAA wrestlers who represented the United States at the senior World Championships and the Olympic Games — Men&apos;s Freestyle.</p>
      </div>
      {/* the numbers as a stats board, like the top of the college page (Kyle 2026-11-30) */}
      <StatBoard cols="grid-cols-3 sm:grid-cols-6">
        <BoardCell label="NJSIAA Wrestlers">{rows.length}</BoardCell>
        <BoardCell label="Spots">{all.length}</BoardCell>
        <BoardCell label="Medals">{medals}</BoardCell>
        <BoardCell label="Gold">{all.filter(x => x.s.place === 1).length}</BoardCell>
        <BoardCell label="Silver">{all.filter(x => x.s.place === 2).length}</BoardCell>
        <BoardCell label="Bronze">{all.filter(x => x.s.place === 3).length}</BoardCell>
      </StatBoard>
      <table className="w-full text-sm border-t border-slate-200">
        <thead><tr className="border-b border-slate-200">{['Wrestler', 'High school', 'Olympics', 'Worlds', 'Medals'].map(h => <th key={h} className="px-3 py-1 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">{h}</th>)}</tr></thead>
        <tbody>
          {rows.map(r => {
            const t = worldTotals(r.spots)
            const chip = (n: number, p: number, label: string) => (n ? <span className="mr-1 px-1.5 py-0.5 text-[11px] font-bold text-slate-900" style={{ background: medalBg(p)! }}>{n}× {label}</span> : null)
            return (
              <tr key={r.wrestler_id} className="border-b border-slate-100 align-top">
                <td className="px-3 py-1">{link(r)}</td>
                <td className="px-3 py-1 text-slate-700">{r.school?.name ?? ''}{r.hsYear ? <span className="text-xs text-slate-400"> · {r.hsYear}</span> : null}</td>
                <td className="px-3 py-1 tabular-nums text-slate-700">{[...t.olympics, ...t.boycott.map(y => `${y}*`)].sort().join(', ')}</td>
                <td className="px-3 py-1 tabular-nums text-slate-700">{t.worlds.join(', ')}</td>
                <td className="px-3 py-1 whitespace-nowrap">{chip(t.olympicGold + t.worldGold, 1, 'Gold')}{chip(t.olympicSilver + t.worldSilver, 2, 'Silver')}{chip(t.olympicBronze + t.worldBronze, 3, 'Bronze')}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="mt-1 text-xs text-slate-500">* 1980 Olympic Team — the United States boycotted the Moscow Games.</p>
      <h3 className="mt-8 mb-2 text-xs font-semibold uppercase tracking-widest text-slate-400">Every spot, newest first</h3>
      <table className="w-full text-sm border-t border-slate-200">
        <thead><tr className="border-b border-slate-200">{['Year', 'Event', 'Wt', 'Wrestler', 'Finish'].map(h => <th key={h} className="px-3 py-1 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">{h}</th>)}</tr></thead>
        <tbody>
          {all.map(({ r, s }) => (
            <tr key={s.entry_id} className="border-b border-slate-100">
              <td className="px-3 py-1 tabular-nums">{s.year}</td>
              <td className="px-3 py-1 text-slate-700">{s.event === 'Non-Olympic Worlds' ? 'Worlds (non-Olympic)' : s.event}{s.location ? <span className="text-xs text-slate-400"> · {s.location}</span> : null}</td>
              <td className="px-3 py-1 whitespace-nowrap">{s.weight}</td>
              <td className="px-3 py-1">{link(r)}</td>
              <td className="px-3 py-1 whitespace-nowrap">{medalBg(s.place) ? <span className="px-1.5 py-0.5 text-[11px] font-bold text-slate-900" style={{ background: medalBg(s.place)! }}>{finishText(s)}</span> : <span className="text-slate-600">{finishText(s)}</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-slate-500">Team lists from the US results at the Olympic Games and World Championships; bouts on each wrestler&apos;s page.</p>
    </div>
  )
}
