'use client'

// The night map (Kyle 2026-12-17; live on the boys and girls home pages above 7 Things, and in the Aesthetic Tool's Home): the state as Kyle drew it for "Wrestle like you're
// from Jersey", without the words, and a point wherever there is wrestling that night. A point opens the match-up and
// each team's highest rated wrestlers; a numbered point holds several close together. Data: src/lib/nightMap.ts.
import { useState } from 'react'
import Link from 'next/link'
import map from '@/data/njMap.json'
import { fontsCss } from '@/lib/siteLook'
import type { MapEvent, MapPoint, NightMap as Data } from '@/lib/nightMap'

const RED = '#d4192a', NAVY = '#0b1f3f'
// the girls' state is a lighter shade of the hats' red in place of the light blue (Kyle 2026-12-17)
const GIRLS_STATE = '#db99b0'
const HEAD = "'Stardos Stencil', sans-serif", TEXT = "'Roboto Condensed', sans-serif"
const KIND: Record<MapEvent['kind'], string> = { dual: 'Dual', tri: 'Tri', quad: 'Quad', dual_tournament: 'Dual tournament', tournament: 'Tournament' }
const big = (e: MapEvent) => e.kind === 'tournament' || e.kind === 'dual_tournament'
const clock = (t: string | null) => { const m = /^(\d{1,2}):(\d{2})/.exec(t ?? ''); if (!m) return null; const h = +m[1]; return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}` }
const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })

// The heading by day (Kyle 2026-12-18): "Tonight in Jersey" ("Today in Jersey" on a Saturday or Sunday); the day before "Yesterday in Jersey", the day after
// "Tomorrow in Jersey"; any other day its date, "Dec. 12th in Jersey".
const MONTHS = ['Jan.', 'Feb.', 'March', 'April', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.']
const nth = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
function heading(date: string, today: string | null): string {
  const days = today ? Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86400000) : 0
  // weekends are daytime wrestling: "on saturdays don't say tonight in jersey, say today same for sundays" (Kyle 2026-12-18)
  if (days === 0) return [0, 6].includes(new Date(`${date}T12:00:00Z`).getUTCDay()) ? 'Today in Jersey' : 'Tonight in Jersey'
  if (days === -1) return 'Yesterday in Jersey'
  if (days === 1) return 'Tomorrow in Jersey'
  const [, m, d] = date.split('-').map(Number)
  return `${MONTHS[m - 1]} ${nth(d)} in Jersey`
}

function Wrestlers({ list }: { list: MapEvent['field'] }) {
  if (!list.length) return <p className="text-[11px] text-slate-400">No rated wrestlers yet</p>
  return (
    <ul className="text-[12px] leading-snug text-slate-800">
      {list.map(w => (
        <li key={w.id + w.name} className="flex items-baseline gap-1.5">
          <span className="w-7 shrink-0 text-right tabular-nums text-slate-500">{w.weight ?? ''}</span>
          <Link prefetch={false} href={`/wrestler/${w.id}`} className="min-w-0 flex-1 truncate hover:underline">{w.name}</Link>
          <span className="shrink-0 tabular-nums font-semibold" style={{ color: NAVY }}>{w.rating.toFixed(1)}</span>
        </li>
      ))}
    </ul>
  )
}

function EventCard({ e }: { e: MapEvent }) {
  return (
    <div className="border-2 border-black bg-white">
      <div className="flex items-baseline justify-between gap-2 px-2.5 py-1 text-white" style={{ background: big(e) ? NAVY : RED, fontFamily: TEXT }}>
        <span className="text-[11px] font-bold uppercase tracking-widest">{KIND[e.kind]}</span>
        <span className="text-[11px]">{clock(e.time) ?? ''}</span>
      </div>
      <div className="px-2.5 py-2">
        <p className="text-[15px] font-bold leading-tight text-slate-900">{e.title}</p>
        {e.score && <p className="text-[12px] font-semibold text-emerald-700">Final: {e.score}</p>}
        {big(e)
          ? <>
              <p className="mb-1.5 text-[11px] text-slate-500">{e.host ? `at ${e.host}` : ''}{e.host && e.teamCount ? ' · ' : ''}{e.teamCount ? `${e.teamCount} NJ teams listed` : ''}</p>
              {e.field.length > 0 && <><p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Highest rated in the field</p><Wrestlers list={e.field} /></>}
            </>
          : <div className={`mt-1.5 grid gap-x-3 gap-y-2 ${e.teams.length === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {e.teams.map(t => (
                <div key={t.id} className="min-w-0">
                  <Link prefetch={false} href={`/schools/${t.id}`} className="mb-0.5 flex items-center gap-1.5 hover:underline">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {t.logo && <img src={t.logo} alt="" className="h-5 w-5 shrink-0 object-contain" />}
                    <span className="truncate text-[12px] font-bold text-slate-900">{t.name}</span>
                  </Link>
                  <Wrestlers list={t.top} />
                </div>
              ))}
            </div>}
        {e.href && <Link prefetch={false} href={e.href} className="mt-2 inline-block text-[12px] font-semibold underline" style={{ color: NAVY }}>{e.kind === 'dual' ? 'Match card' : 'Tournament page'} →</Link>}
      </div>
    </div>
  )
}

export function NightMap({ data: first, mobile }: { data: Data; mobile?: boolean }) {
  const [open, setOpen] = useState<string | null>(null)
  // The arrows each side of the date (Kyle 2026-12-18): the nearest earlier / later day with something on the schedule
  // — an earlier day's cards carry the results. `end` remembers a direction with nothing further that way.
  const [data, setData] = useState<Data>(first)
  const [busy, setBusy] = useState(false), [end, setEnd] = useState<{ prev?: string; next?: string }>({})
  const today = first.today ?? data.today ?? null
  const go = async (query: string, dir?: 'prev' | 'next') => {
    if (busy) return
    setBusy(true)
    try {
      const d = await fetch(`/api/night-map?gender=${first.gender}&${query}`).then(r => r.json())
      if (d.map) { setData(d.map); setOpen(null) } else if (dir && !d.error) setEnd(e => ({ ...e, [dir]: data.date }))
    } catch { /* stays on the day shown */ }
    setBusy(false)
  }
  const arrow = (dir: 'prev' | 'next') => (
    <button type="button" onClick={() => go(`from=${data.date}&dir=${dir}`, dir)} disabled={busy || end[dir] === data.date}
      aria-label={dir === 'prev' ? 'The day before' : 'The day after'} className="border-2 border-black bg-white px-2.5 py-0.5 text-base font-bold leading-none text-slate-900 disabled:opacity-30">{dir === 'prev' ? '‹' : '›'}</button>
  )
  const point = data.points.find(p => p.key === open) ?? null
  // Each place is a Mat Whizzer hat in red on a light blue state (Kyle 2026-12-17: "the background light blue and the hats red"); several close together
  // are one hat filled in whole, with the count in it ("just fill in the entire hat and put the number in it")
  const HAT = map.hat as { w: number; h: number; blue: string }
  const mark = (p: MapPoint) => {
    const n = p.events.length, on = p.key === open
    const w = (n > 1 ? 50 : 36) * (on ? 1.25 : 1), h = w * HAT.h / HAT.w
    return (
      <g key={p.key} transform={`translate(${p.x} ${p.y})`} onClick={() => setOpen(on ? null : p.key)} className="cursor-pointer" role="button" aria-label={p.events.map(e => e.title).join('; ')}>
        <circle r={26} fill={on ? '#fff' : 'transparent'} fillOpacity={on ? 0.35 : 0} />{/* a finger-sized target; lit when open */}
        <image href={n > 1 ? '/images/night-hat-solid.png?v=2' : '/images/night-hat.png?v=2'} x={-w / 2} y={-h / 2} width={w} height={h} />
        {n > 1 && <text textAnchor="middle" x={-w * 0.03} y={h * 0.27} fontSize={w * 0.36} fontWeight={700} fill="#fff" style={{ fontFamily: TEXT, pointerEvents: 'none' }}>{n}</text>}
      </g>
    )
  }
  const stateSvg = (
    <svg viewBox="150 70 570 1075" className="block h-auto w-full select-none" role="img" aria-label="New Jersey, with a hat for each place there is wrestling">
      {/* Kyle's own drawing of the state with its counties (Graphics/NJ w- Counties.svg, 2026-12-17), exactly as the file has it */}
      {(map.paths as { d: string; fill: string; rule: string }[]).map((q, i) => <path key={i} d={q.d} fill={data.gender === 'F' && q.fill === HAT.blue ? GIRLS_STATE : q.fill} fillRule={q.rule as 'nonzero' | 'evenodd'} />)}
      {[...data.points].sort((a, b) => a.events.length - b.events.length).map(mark)}
    </svg>
  )
  // The cards open right at the hat (Kyle 2026-12-17: "can we have that popup right there and then you can x out"):
  // under it in the top of the state, over it in the bottom, kept inside the section's width; × (or Esc) closes it.
  const MW = mobile ? 'min(100%, 300px)' : 'min(100%, 380px)', PW = 'min(100%, 360px)'
  const popup = point && (() => {
    const fx = (point.x - 150) / 570, fy = (point.y - 70) / 1075, up = fy > 0.55
    return (
      <div role="dialog" aria-label={point.events.map(e => e.title).join('; ')} className="absolute z-20 shadow-xl"
        style={{ width: PW, left: `clamp(0px, calc((100% - ${MW}) / 2 + ${MW} * ${fx.toFixed(4)} - ${PW} / 2), calc(100% - ${PW}))`, ...(up ? { bottom: `calc(${((1 - fy) * 100).toFixed(2)}% + 16px)` } : { top: `calc(${(fy * 100).toFixed(2)}% + 16px)` }) }}>
        <div className="flex items-center justify-between bg-black px-2.5 py-1 text-white">
          <span className="text-[11px] font-bold uppercase tracking-widest">{point.events.length > 1 ? `${point.events.length} here` : 'Tonight'}</span>
          <button type="button" onClick={() => setOpen(null)} aria-label="Close" className="-mr-1 px-2 text-lg leading-none">×</button>
        </div>
        <div className="max-h-[70vh] space-y-2 overflow-y-auto bg-white">
          {point.events.map(e => <EventCard key={e.id} e={e} />)}
        </div>
      </div>
    )
  })()
  return (
    <section style={{ fontFamily: TEXT }}>
      <style>{fontsCss(['Stardos Stencil', 'Roboto Condensed'])}</style>
      <div className="mb-2 text-center">
        <h2 className="text-2xl uppercase leading-none text-slate-900" style={{ fontFamily: HEAD }}>{heading(data.date, today)}</h2>
        <div className="mt-1.5 flex items-center justify-center gap-2.5">
          {arrow('prev')}
          <span className={`min-w-[190px] text-[13px] text-slate-700 ${busy ? 'opacity-50' : ''}`}>{dayLabel(data.date)} · {data.total} {data.total === 1 ? 'event' : 'events'}</span>
          {arrow('next')}
        </div>
        {today && data.date !== today && <button type="button" onClick={() => go(`date=${today}`)} className="mt-1 text-[12px] font-semibold underline" style={{ color: NAVY }}>{[0, 6].includes(new Date(`${today}T12:00:00Z`).getUTCDay()) ? 'Back to today' : 'Back to tonight'}</button>}
      </div>
      {data.total === 0
        ? <p className="border-2 border-dashed border-slate-300 px-3 py-8 text-center text-sm text-slate-500">Nothing on the schedule this night.</p>
        : <>
            <div className="relative" onKeyDown={e => { if (e.key === 'Escape') setOpen(null) }}>
              <div className="mx-auto" style={{ width: MW }}>{stateSvg}</div>
              {popup}
            </div>
            {data.unplaced.length > 0 && (
              <details className="mx-auto mt-2 max-w-md text-[12px] text-slate-600">
                <summary className="cursor-pointer text-center font-semibold">Also on the schedule, site not on the map ({data.unplaced.length})</summary>
                <div className="mt-2 space-y-2">{data.unplaced.map(e => <EventCard key={e.id} e={e} />)}</div>
              </details>
            )}
          </>}
      <p className="mt-2 text-center text-[11px] text-slate-500">Tap a hat to see the match-up and each team&apos;s highest rated wrestlers. A filled hat with a number is that many close together.</p>
    </section>
  )
}
