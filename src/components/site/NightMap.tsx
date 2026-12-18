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

export function NightMap({ data, mobile }: { data: Data; mobile?: boolean }) {
  const [open, setOpen] = useState<string | null>(null)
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
  const side = (
    <div className="min-w-0 space-y-2">
      {point
        ? <>
            {point.events.length > 1 && <p className="text-[11px] font-bold uppercase tracking-widest text-slate-500">{point.events.length} here</p>}
            {point.events.map(e => <EventCard key={e.id} e={e} />)}
          </>
        : <p className="border-2 border-dashed border-slate-300 px-3 py-6 text-center text-[13px] text-slate-500">Tap a hat to see the match-up and each team&apos;s highest rated wrestlers.</p>}
      {data.unplaced.length > 0 && (
        <details className="text-[12px] text-slate-600">
          <summary className="cursor-pointer font-semibold">Also on the schedule, site not on the map ({data.unplaced.length})</summary>
          <div className="mt-2 space-y-2">{data.unplaced.map(e => <EventCard key={e.id} e={e} />)}</div>
        </details>
      )}
    </div>
  )
  return (
    <section style={{ fontFamily: TEXT }}>
      <style>{fontsCss(['Stardos Stencil', 'Roboto Condensed'])}</style>
      <div className="mb-2 flex flex-wrap items-baseline justify-center gap-x-3 text-center">
        <h2 className="text-2xl uppercase leading-none text-slate-900" style={{ fontFamily: HEAD }}>Tonight in Jersey</h2>
        <span className="text-[13px] text-slate-600">{dayLabel(data.date)} · {data.total} {data.total === 1 ? 'event' : 'events'}</span>
      </div>
      {data.total === 0
        ? <p className="border-2 border-dashed border-slate-300 px-3 py-8 text-center text-sm text-slate-500">Nothing on the schedule this night.</p>
        // stacked on a phone (and in the Aesthetic Tool's Mobile view), the state beside the cards on a wider screen
        : <div className={mobile ? 'space-y-3' : 'grid grid-cols-1 items-start gap-3 md:grid-cols-[minmax(0,340px)_minmax(0,1fr)] md:gap-6'}>
            <div className={mobile ? 'mx-auto max-w-[300px]' : 'mx-auto w-full max-w-[300px] md:max-w-none'}>{stateSvg}</div>
            {side}
          </div>}
      <p className="mt-2 text-[11px] text-slate-500">A hat is a place with wrestling that night. A filled hat with a number is that many close together.</p>
    </section>
  )
}
