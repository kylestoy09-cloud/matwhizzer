'use client'
// My Schools / My Wrestlers (Kyle 2026-12-06): under the 7 Things card on the home page. The signed-in fan's school and
// followed schools (State rank, next event, last result) and followed wrestlers (school, weight, Whiz Rank, last bout).
// Signed out: a line to sign in and follow. Data: /api/me/following (src/lib/following.ts).
import Link from 'next/link'
import { useEffect, useState } from 'react'
import type { MySchool, MyWrestler, NextEvent, Foe } from '@/lib/following'
import { schoolBanner } from '@/lib/schoolBanner'

const RED = '#d4192a'
const CHARCOAL = '#36454f'   // the new look's header (Kyle 2026-12-07: "charcoal gray")
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

// fresh (Kyle 2026-12-07, the Aesthetic Tool mock first): a red header with the white title centered (the social
// graphics' stencil), and each row in its school's color with the school's logo in front
function Card({ title, children, fresh }: { title: string; children: React.ReactNode; fresh?: boolean }) {
  return (
    <section className="border border-slate-200 bg-white" style={fresh ? { borderColor: CHARCOAL } : undefined}>
      {fresh
        ? <div className="px-4 py-2 text-center" style={{ background: CHARCOAL }}><p className="text-lg font-bold uppercase tracking-wide text-white" style={{ fontFamily: "'Stardos Stencil', sans-serif" }}>{title}</p></div>
        : <div className="border-b border-slate-200 px-4 py-2.5"><p className="text-[11px] font-black uppercase tracking-widest" style={{ color: RED }}>{title}</p></div>}
      {children}
    </section>
  )
}
// a school's color as a row: the color, and white or dark text that reads on it
const hex = (c: string | null | undefined) => (c && /^#?[0-9a-f]{6}$/i.test(c.trim()) ? (c.trim().startsWith('#') ? c.trim() : `#${c.trim()}`) : null)
// the logo as the school page's header shows it (Kyle 2026-12-09: "these two logos should be the same"): on the banner's
// color under a light white tint; white only for a school with no colors on file
function Badge({ logo, bg }: { logo?: string | null; bg?: string | null }) {
  const b = hex(bg)
  return <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full" style={{ background: b ? `linear-gradient(rgba(255,255,255,0.1), rgba(255,255,255,0.1)), ${b}` : '#ffffff', border: b ? undefined : '1px solid #ffffff' }}>{logo ? <img src={logo} alt="" className="h-5 w-5 object-contain" /> : null}</span>
}
// the row band (Kyle 2026-12-07: "make the line the school is on the schools colors and throw a graphic before the
// school"): the school's banner — the school page header's background and text colors (Kyle 2026-12-09: "should match
// their banner color"), src/lib/schoolBanner.ts — with a stripe down the left in its other color
type Look = { bg?: string | null; color?: string | null; color2?: string | null; color3?: string | null }
const banner = (x: Look) => { const { bg, text } = schoolBanner(hex(x.bg), hex(x.color), hex(x.color2), hex(x.color3)); return { bg, text } }
const hasBanner = (x: Look) => !!(hex(x.bg) ?? hex(x.color2) ?? hex(x.color))   // any colors on file: the banner, as the school page shows it
const band = (x: Look) => {
  const { bg, text } = banner(x)
  const stripe = [hex(x.color2), hex(x.color)].find(c => c && c.toLowerCase() !== bg.toLowerCase()) ?? bg
  return { background: bg, color: text, borderLeft: `5px solid ${stripe}` }
}

// next (Kyle 2026-12-06, mock first): each school's next 3 events (a dual opens a team-score prediction) and each
// wrestler's next 3 likely opponents (each opens the head-to-head)
// signedOut: show it as a signed-out visitor sees it; sample: made-up follows (the Aesthetic Tool's views)
// foePick: each next event with a dropdown of opponents (Kyle 2026-12-09; live on the home page since he approved the mock)
export function FollowingCards({ gender, stacked, next = false, fresh = false, signedOut = false, sample, foePick = false }: { gender: 'M' | 'F'; stacked?: boolean; next?: boolean; fresh?: boolean; signedOut?: boolean; sample?: { schools: MySchool[]; wrestlers: MyWrestler[] } | null; foePick?: boolean }) {
  const [d, setD] = useState<{ signedIn: boolean; schools?: MySchool[]; wrestlers?: MyWrestler[] } | null>(signedOut ? { signedIn: false } : sample ? { signedIn: true, ...sample } : null)
  useEffect(() => { if (signedOut || sample) return; fetch(`/api/me/following?gender=${gender}${next ? '&next=1' : ''}${next && foePick ? '&pick=1' : ''}`).then(r => r.json()).then(setD).catch(() => setD({ signedIn: false })) }, [gender, next, signedOut, sample, foePick])
  const side = gender === 'F' ? 'girls' : 'boys'
  if (!d) return null
  if (!d.signedIn && fresh) return (
    <div className={stacked ? 'space-y-4' : 'grid gap-4 sm:grid-cols-2'}>
      {['My Schools', 'My Wrestlers'].map(t => (
        <Card key={t} title={t} fresh><p className="px-4 py-4 text-sm text-slate-600"><Link href="/signin" className="font-semibold underline">Sign in</Link> or <Link href="/signup" className="font-semibold underline">sign up</Link> to follow {t === 'My Schools' ? 'your schools — their next events and latest results' : 'your wrestlers — their rankings and latest bouts'} show here.</p></Card>
      ))}
    </div>
  )
  if (!d.signedIn) return (
    <section className="border border-slate-200 bg-slate-50 px-4 py-4 text-sm text-slate-600">
      <Link href="/signin" className="font-semibold underline">Sign in</Link> or <Link href="/signup" className="font-semibold underline">sign up</Link> to follow your schools and wrestlers — their next events and latest results show here.
    </section>
  )
  return (
    <div className={stacked ? 'space-y-4' : 'grid gap-4 sm:grid-cols-2'}>
      <Card title="My Schools" fresh={fresh}>
        {!d.schools?.length ? <p className="px-4 py-4 text-sm text-slate-500">Follow a school from its page, or pick your school in <Link href="/settings" className="underline">Settings</Link>.</p> : (
          <ul className="divide-y divide-slate-100">
            {d.schools.map(s => (
              <li key={s.id} className="px-4 py-2.5">
                {fresh && hasBanner(s) ? (
                  <div className="-mx-4 -mt-2.5 mb-1.5 flex items-center gap-2 px-3 py-1.5" style={band(s)}>
                    <Badge logo={s.logo} bg={banner(s).bg} />
                    <Link href={`/${side}/schools/${s.id}`} className="text-sm font-bold hover:underline">{s.name}</Link>
                    {s.primary && <span className="text-[10px] font-semibold uppercase tracking-wide opacity-80">Your school</span>}
                    {s.rankText && <span className="ml-auto shrink-0 text-[11px] font-semibold opacity-85">{s.rankText}</span>}
                  </div>
                ) : (
                <div className="flex items-center gap-2">
                  {fresh && <Badge logo={s.logo} bg={hasBanner(s) ? banner(s).bg : null} />}
                  {s.rank != null && <span className="text-xs font-bold tabular-nums text-slate-500">#{s.rank}</span>}
                  <Link href={`/${side}/schools/${s.id}`} className="text-sm font-bold text-slate-900 hover:underline">{s.name}</Link>
                  {s.primary && <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Your school</span>}
                </div>
                )}
                <p className="mt-0.5 text-xs text-slate-600">
                  {s.next ? <>Next: {day(s.next.date)} · {s.next.href ? <Link href={s.next.href} className="hover:underline">{s.next.label}</Link> : s.next.label}</> : 'Nothing scheduled yet'}
                </p>
                {s.last && <p className="text-xs text-slate-500">Last: <Link href={s.last.href} className="hover:underline">{s.last.label}</Link> · {day(s.last.date)}</p>}
                {next && !!s.events?.length && <ul className="mt-1.5 space-y-1">{s.events.map((e, i) => <EventRow key={i} e={e} gender={gender} />)}</ul>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card title="My Wrestlers" fresh={fresh}>
        {!d.wrestlers?.length ? <p className="px-4 py-4 text-sm text-slate-500">Follow a wrestler from {gender === 'F' ? 'her' : 'his'} profile.</p> : (
          <ul className="divide-y divide-slate-100">
            {d.wrestlers.map(w => (
              <li key={w.id} className="px-4 py-2.5">
                {fresh && hasBanner(w) ? (
                  <div className="-mx-4 -mt-2.5 mb-1.5 flex items-center gap-2 px-3 py-1.5" style={band(w)}>
                    <Badge logo={w.logo} bg={banner(w).bg} />
                    <Link prefetch={false} href={`/wrestler/${w.id}`} className="text-sm font-bold hover:underline">{w.name}</Link>
                    {w.rank && <span className="ml-auto shrink-0 text-[11px] font-semibold opacity-85">{w.rank}</span>}
                  </div>
                ) : (
                <div className="flex items-baseline justify-between gap-2">
                  <Link prefetch={false} href={`/wrestler/${w.id}`} className="text-sm font-bold text-slate-900 hover:underline">{w.name}</Link>
                  {w.rank && <span className="shrink-0 text-[11px] font-semibold text-slate-500">{w.rank}</span>}
                </div>
                )}
                <p className="text-xs text-slate-500">{[w.school, w.weight].filter(Boolean).join(' · ')}</p>
                {w.last && <p className="text-xs text-slate-600"><span className="font-bold" style={{ color: w.last.won ? '#15803d' : RED }}>{w.last.won ? 'W' : 'L'}</span> {w.last.how} vs {w.last.opponent} · {day(w.last.date)}</p>}
                {next && !!w.foes?.length && <><p className="mt-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">Potential next opponents</p><ul className="mt-0.5 space-y-1">{w.foes.map((f, i) => (foePick && f.options?.length ? <FoePickRow key={i} me={w} f={f} gender={gender} /> : <FoeRow key={i} me={w} f={f} gender={gender} />))}</ul></>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

// a bout's predicted team points, as the match card counts them
const boutPts = (label: string) => { const l = label.toLowerCase(); return l.includes('pin') || l.includes('fall') ? 6 : l.includes('tech') ? 5 : l.includes('major') ? 4 : 3 }
type Pred = { favoredWrestler: 'a' | 'b' | 'even'; outcomeLabel: string }
const h2h = (a: string, b: string, gender: 'M' | 'F', weight?: number) =>
  fetch(`/api/h2h?a=${a}&b=${b}&gender=${gender}&edge=b${weight ? `&weight=${weight}` : ''}`).then(r => r.json()).then(d => (d.prediction ?? null) as Pred | null).catch(() => null)

/** one of a school's next events; a dual opens its team-score prediction (each bout's head-to-head, added up), and its
 *  lineup can be changed to see how the score moves (Kyle 2026-12-06): anyone on either roster, or the weight left open
 *  (6 points to the other side). Only on this screen; nothing is saved. */
type Side = { id: string | null; name: string } | null
type Bout = { weight: number; a: Side; b: Side; pa: string; pb: string; pred: Pred | null | 'loading'; touched?: boolean; newcomerA?: boolean; newcomerB?: boolean }
type RosterW = { id: string | null; name: string; weight: number | null; grade: string | null }
function EventRow({ e, gender }: { e: NextEvent; gender: 'M' | 'F' }) {
  const [open, setOpen] = useState(false)
  const [card, setCard] = useState<{ away: { id: number | null; name: string }; home: { id: number | null; name: string } } | null | 'loading' | 'none'>(null)
  const [bouts, setBouts] = useState<Bout[]>([])
  const [edit, setEdit] = useState(false)
  const [rosters, setRosters] = useState<{ a: RosterW[]; b: RosterW[] } | null>(null)
  const predict = (x: Bout) => (x.pa === 'ff' || x.pb === 'ff' || !x.a?.id || !x.b?.id ? Promise.resolve(null) : h2h(x.a.id, x.b.id, gender, x.weight))
  async function run() {
    setOpen(o => !o)
    if (card) return
    setCard('loading')
    const c = await fetch(`/api/card-bouts?id=${e.cardId}&gender=${gender}`).then(r => r.json()).catch(() => null)
    if (!c?.bouts) { setCard('none'); return }
    const bs: Bout[] = (c.bouts as { weight: number; a: Side; b: Side; newcomerA?: boolean; newcomerB?: boolean }[]).map(x => ({ ...x, pa: x.a?.id ?? '', pb: x.b?.id ?? '', pred: 'loading' }))
    setBouts(bs); setCard({ away: c.away, home: c.home })
    const preds = await Promise.all(bs.map(predict))
    setBouts(bs.map((x, k) => ({ ...x, pred: preds[k] })))
  }
  async function openEdit() {
    setEdit(v => !v)
    if (rosters || !card || typeof card !== 'object') return
    const get = (id: number | null) => (id == null ? Promise.resolve([]) : fetch(`/api/school-roster?school_id=${id}&gender=${gender}`).then(r => r.json()).then(d => (d.wrestlers ?? []) as RosterW[]).catch(() => []))
    const [a, b] = await Promise.all([get(card.away.id), get(card.home.id)])
    setRosters({ a, b })
  }
  async function change(k: number, side: 'a' | 'b', v: string) {
    const roster = side === 'a' ? rosters?.a : rosters?.b
    const w = v === 'ff' || v === '' ? null : v.startsWith('np:') ? roster?.[Number(v.slice(3))] : roster?.find(x => x.id === v)
    const pick: Side = v === 'ff' ? null : w ? { id: w.id, name: w.name } : null
    const next = { ...bouts[k], [side]: pick, [side === 'a' ? 'pa' : 'pb']: v, pred: 'loading' as const, touched: true }
    setBouts(bs => bs.map((x, i) => (i === k ? next : x)))
    const pr = await predict(next)
    setBouts(bs => bs.map((x, i) => (i === k && x.pa === next.pa && x.pb === next.pb ? { ...x, pred: pr } : x)))
  }
  // the total, as the match card counts it: an open weight is 6 to the other side; no prediction = a toss-up
  let A = 0, B = 0, tossups = 0
  for (const x of bouts) {
    // a side with nobody — picked open, or nobody projected there — is a forfeit, 6 to the other side (Kyle 2026-12-07:
    // Audubon girls, 3 wrestlers, came out ahead of Collingswood's full lineup when the open weights counted for nobody)
    // (a newcomer with no profile yet, not on the card by name, is a toss-up there — unless the fan picked open)
    const emptyA = x.pa === 'ff' || (!x.a && !(x.newcomerA && !x.touched)), emptyB = x.pb === 'ff' || (!x.b && !(x.newcomerB && !x.touched))
    if (emptyA && emptyB) continue
    if (emptyA) { if (x.b) B += 6; continue }
    if (emptyB) { if (x.a) A += 6; continue }
    if (!x.a || !x.b) continue
    const q = x.pred
    if (!q || q === 'loading' || q.favoredWrestler === 'even') { if (x.a && x.b) tossups++; continue }
    if (q.favoredWrestler === 'a') A += boutPts(q.outcomeLabel); else B += boutPts(q.outcomeLabel)
  }
  const busy = bouts.some(x => x.pred === 'loading')
  const sel = (k: number, side: 'a' | 'b', x: Bout) => {
    const roster = (side === 'a' ? rosters?.a : rosters?.b) ?? []
    const cur = side === 'a' ? x.pa : x.pb
    return (
      <select value={cur} onChange={ev => change(k, side, ev.target.value)} className="w-full min-w-0 border border-slate-200 bg-white px-1 py-0.5 text-[11px] text-slate-800">
        <option value="">{(side === 'a' ? x.a : x.b) && cur === '' ? (side === 'a' ? x.a : x.b)!.name : '— none —'}</option>
        {/* the projected wrestler when he isn't on the roster list (rolled over, rating-picked): shown, not '— none —' (review 2026-12-06) */}
        {cur && cur !== 'ff' && !roster.some((w, i) => (w.id ?? `np:${i}`) === cur) && (side === 'a' ? x.a : x.b) && <option value={cur}>{(side === 'a' ? x.a : x.b)!.name}</option>}
        {roster.map((w, i) => { const v = w.id ?? `np:${i}`; return <option key={v} value={v}>{w.weight ?? '—'} · {w.name}{w.id ? '' : ' (no data)'}</option> })}
        <option value="ff">Open (forfeit)</option>
      </select>
    )
  }
  return (
    <li className="text-xs">
      <div className="flex items-center gap-2">
        <span className="w-12 shrink-0 tabular-nums text-slate-400">{day(e.date)}</span>
        {e.href ? <Link href={e.href} className="min-w-0 flex-1 truncate text-slate-700 hover:underline">{e.label}</Link> : <span className="min-w-0 flex-1 truncate text-slate-700">{e.label}</span>}
        {e.kind === 'dual' && e.cardId && <button onClick={run} className="shrink-0 border border-slate-300 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-50">{open ? 'Hide' : 'Predict ▾'}</button>}
      </div>
      {open && (
        <div className="ml-14 mt-1 border-l-2 pl-2" style={{ borderColor: RED }}>
          {card === 'loading' ? <p className="text-slate-400">Running the prediction…</p>
            : card === 'none' || !card ? <p className="text-slate-400">No lineups to predict yet.</p>
            : <>
                <p className="font-bold text-slate-900">{card.away.name} <span className="tabular-nums">{A}</span> – <span className="tabular-nums">{B}</span> {card.home.name}{busy && <span className="ml-1 font-normal text-slate-400">…</span>}</p>
                <p className="text-[11px] text-slate-500">Whizzer prediction{tossups ? ` · ${tossups} toss-up${tossups === 1 ? '' : 's'}` : ''}</p>
                <div className="flex gap-3">
                  <button onClick={openEdit} className="text-[11px] font-semibold underline" style={{ color: RED }}>{edit ? 'Done editing' : 'Edit lineup'}</button>
                  {e.href && <Link href={e.href} className="text-[11px] font-semibold underline" style={{ color: RED }}>Open the match card →</Link>}
                </div>
                {edit && (
                  !rosters ? <p className="mt-1 text-slate-400">Loading the rosters…</p> : (
                    <table className="mt-1 w-full table-fixed text-[11px]">
                      <thead><tr className="text-slate-400"><th className="px-1 py-0.5 text-left font-semibold">{card.away.name}</th><th className="w-9 px-1 py-0.5 font-semibold">Wt</th><th className="px-1 py-0.5 text-left font-semibold">{card.home.name}</th></tr></thead>
                      <tbody>{bouts.map((x, k) => {
                        const q = x.pred, fav = x.pa === 'ff' || (x.touched && !x.a && x.b) ? 'b' : x.pb === 'ff' || (x.touched && !x.b && x.a) ? 'a' : q && q !== 'loading' ? q.favoredWrestler : null
                        return (
                          <tr key={x.weight} className="border-t border-slate-100">
                            <td className="px-1 py-0.5" style={fav === 'a' ? { boxShadow: 'inset 3px 0 0 #15803d' } : undefined}>{sel(k, 'a', x)}</td>
                            <td className="px-1 py-0.5 text-center tabular-nums text-slate-500">{q === 'loading' ? '…' : x.weight}</td>
                            <td className="px-1 py-0.5" style={fav === 'b' ? { boxShadow: 'inset -3px 0 0 #15803d' } : undefined}>{sel(k, 'b', x)}</td>
                          </tr>
                        )
                      })}</tbody>
                    </table>
                  )
                )}
              </>}
        </div>
      )}
    </li>
  )
}

/** one likely opponent; opens the head-to-head prediction, and the full H2H page */
function FoeRow({ me, f, gender }: { me: MyWrestler; f: Foe; gender: 'M' | 'F' }) {
  const [open, setOpen] = useState(false)
  const [p, setP] = useState<Pred | null | 'loading'>(null)
  async function toggle() {
    setOpen(o => !o)
    if (p) return
    setP('loading')
    setP(await h2h(me.id, f.id, gender, Number(me.weight) || undefined))
  }
  const side = gender === 'F' ? 'girls' : 'boys'
  return (
    <li className="text-xs">
      <button onClick={toggle} className="flex w-full items-center gap-2 text-left hover:bg-slate-50">
        <span className="w-12 shrink-0 tabular-nums text-slate-400">{day(f.date)}</span>
        {/* the event under the name, so a dual reads apart from a tournament (Kyle 2026-12-07) */}
        <span className="min-w-0 flex-1"><span className="block truncate"><span className="font-semibold text-slate-800">{f.name}</span>{f.school ? <span className="text-slate-500"> · {f.school}</span> : null}</span><span className="block truncate text-[10px] text-slate-500">{f.event}</span></span>
        <span className="shrink-0 text-[10px] text-slate-400">{f.kind === 'dual' ? 'dual' : 'tourn.'} {open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div className="ml-14 mt-1 border-l-2 pl-2" style={{ borderColor: RED }}>
          <p className="text-[11px] text-slate-500">{f.event}</p>
          {p === 'loading' ? <p className="text-slate-400">Running the head-to-head…</p>
            : !p ? <p className="text-slate-400">Not enough between them to predict yet.</p>
            : <p className="font-semibold text-slate-800">{p.favoredWrestler === 'even' ? 'Toss-up' : `${p.favoredWrestler === 'a' ? me.name : f.name} favored`}{p.favoredWrestler !== 'even' && p.outcomeLabel ? ` · ${p.outcomeLabel}` : ''}</p>}
          <Link href={`/${side}/h2h?a=${me.id}&b=${f.id}`} className="text-[11px] font-semibold underline" style={{ color: RED }}>Full head-to-head →</Link>
        </div>
      )}
    </li>
  )
}

/** one next event with the opponent he's expected to see, picked in a dropdown of the others he could see there (Kyle
 *  2026-12-09: "list the event out and give us a drop down of who we can expect to see. one guy. but we can change that
 *  guy to other guys on that team or in that tournament"). Opens the head-to-head with whoever is picked. */
function FoePickRow({ me, f, gender }: { me: MyWrestler; f: Foe; gender: 'M' | 'F' }) {
  const opts = f.options ?? []
  const [foeId, setFoeId] = useState(f.id)
  const [open, setOpen] = useState(false)
  const [preds, setPreds] = useState<Record<string, Pred | null | 'loading'>>({})
  const foe = opts.find(o => o.id === foeId) ?? opts[0]
  const p = foe ? preds[foe.id] : undefined
  const load = (id: string) => {
    if (preds[id] !== undefined) return
    setPreds(m => ({ ...m, [id]: 'loading' }))
    h2h(me.id, id, gender, Number(me.weight) || undefined).then(r => setPreds(m => ({ ...m, [id]: r })))
  }
  const side = gender === 'F' ? 'girls' : 'boys'
  return (
    <li className="text-xs">
      <div className="flex items-center gap-2">
        <span className="w-12 shrink-0 tabular-nums text-slate-400">{day(f.date)}</span>
        <span className="min-w-0 flex-1 truncate font-semibold text-slate-700">{f.event}</span>
        <span className="shrink-0 text-[10px] text-slate-400">{f.kind === 'dual' ? 'dual' : 'tourn.'}</span>
      </div>
      <div className="ml-14 mt-0.5 flex items-center gap-1.5">
        <select value={foe?.id ?? ''} onChange={e => { setFoeId(e.target.value); if (open) load(e.target.value) }} className="min-w-0 flex-1 border border-slate-200 bg-white px-1 py-0.5 text-[11px] text-slate-800">
          {opts.map(o => <option key={o.id} value={o.id}>{f.kind === 'dual' ? `${o.weight ?? '—'} · ${o.name}${o.id === f.id ? ' (expected)' : ''}` : `${o.name}${o.school ? ` · ${o.school}` : ''}${o.id === f.id ? ' (top rated)' : ''}`}</option>)}
        </select>
        <button onClick={() => { setOpen(o => !o); if (!open && foe) load(foe.id) }} className="shrink-0 border border-slate-300 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-50">{open ? 'Hide' : 'Predict ▾'}</button>
      </div>
      {open && foe && (
        <div className="ml-14 mt-1 border-l-2 pl-2" style={{ borderColor: RED }}>
          {p === 'loading' || p === undefined ? <p className="text-slate-400">Running the head-to-head…</p>
            : !p ? <p className="text-slate-400">Not enough between them to predict yet.</p>
            : <p className="font-semibold text-slate-800">{p.favoredWrestler === 'even' ? 'Toss-up' : `${p.favoredWrestler === 'a' ? me.name : foe.name} favored`}{p.favoredWrestler !== 'even' && p.outcomeLabel ? ` · ${p.outcomeLabel}` : ''}</p>}
          <Link href={`/${side}/h2h?a=${me.id}&b=${foe.id}`} className="text-[11px] font-semibold underline" style={{ color: RED }}>Full head-to-head →</Link>
        </div>
      )}
    </li>
  )
}
