'use client'
// Youth tournament mock, steps 3 and 4: weigh-ins, then groups (Kyle 2026-12-12). Kids are grouped by ACTUAL weight
// into pools (Madison): sorted by weight and split so each pool is the size the director set and inside the weight-spread
// limit, teammates apart when it costs nothing. The director has the last word on everything (Kyle: "give the director
// more functionality than less when something is in question"): drag a kid to another pool, change the limit, turn
// teammate-splitting off, regroup. Sample kids only; nothing is saved. docs/plans/youth_tournament_software.md
import { useMemo, useState } from 'react'
import { BracketView, bracketPlan, rowsFromPlan } from './TournamentBracket'

export type FieldKid = { id: number; name: string; team: string; division: string; novice: boolean; listed: number; wins: number; losses: number }
export type GroupDivision = { name: string; split: boolean; format: 'pools' | 'bracket'; poolSize: number }

const TEAMS = ['Collingswood Youth', 'Audubon Jr. Wave', 'Haddon Heights Youth', 'Paulsboro Jr. Raiders', 'Gloucester City Jr. Lions']
const FIRST = ['Mateo', 'Wyatt', 'Elena', 'Jaxon', 'Samir', 'Owen', 'Priya', 'Caleb', 'Marcus', 'Dominic', 'Chidi', 'Anders', 'Luca', 'Declan', 'Tobi', 'Nora', 'Felix', 'Rhys', 'Zane', 'Milo', 'Gia', 'Theo', 'Kai', 'Ezra', 'Ronan', 'Silas', 'Amara', 'Jude', 'Cruz', 'Beau']
const LAST = ['Rivera', 'Kowalski', 'Petrova', 'Whitfield', 'Haddad', 'Gallagher', 'Nair', 'Thornton', 'Bellamy', 'Ferraro', 'Okafor', 'Lindqvist', 'Marchetti', 'Brennan', 'Adeyemi', 'Castellano', 'Voss', 'Delgado', 'Pruitt', 'Yamada', 'Oyelaran', 'Sandoval', 'Keane', 'Abbott', 'Mercer', 'Dunleavy', 'Rosario', 'Lachance', 'Ibarra', 'Stroud']
/** a made-up field: about 16 kids a division, heavier as the divisions go up (the same every time) */
export function sampleField(divisions: string[]): FieldKid[] {
  let seed = 7
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
  const out: FieldKid[] = []
  divisions.forEach((division, d) => {
    const n = 14 + Math.floor(rnd() * 5), base = 40 + d * 17
    for (let i = 0; i < n; i++) {
      out.push({ id: out.length + 1, name: `${FIRST[Math.floor(rnd() * FIRST.length)]} ${LAST[Math.floor(rnd() * LAST.length)]}`, team: TEAMS[Math.floor(rnd() * TEAMS.length)], division, novice: rnd() < 0.4, listed: Math.round(base + rnd() * rnd() * (30 + d * 14)), wins: ((out.length + 1) * 7) % 12, losses: ((out.length + 1) * 5) % 6 })
    }
  })
  return out
}

const th = 'px-3 py-1 text-left text-xs font-bold uppercase tracking-wide whitespace-nowrap'
const td = 'px-3 py-1'
const sel = 'border border-slate-300 bg-white px-1.5 py-0.5 text-sm'

// ── step 3: weigh-ins ────────────────────────────────────────────────────────────────────────────────────────────────
export function WeighIns({ field, actual, setActual, out, setOut }: {
  field: FieldKid[]; actual: Record<number, number>; setActual: (f: (a: Record<number, number>) => Record<number, number>) => void
  out: Set<number>; setOut: (f: (s: Set<number>) => Set<number>) => void
}) {
  const [team, setTeam] = useState(TEAMS[0])
  const kids = field.filter(k => k.team === team)
  const here = field.filter(k => !out.has(k.id))
  const weighed = here.filter(k => actual[k.id] != null).length
  // sample: most kids a pound or two off what the coach listed, a few no-shows
  const fill = () => {
    setActual(() => Object.fromEntries(field.map(k => [k.id, Math.round((k.listed + ((k.id * 37) % 7) - 3) * 10) / 10])))
    setOut(() => new Set(field.filter(k => k.id % 17 === 0).map(k => k.id)))
  }
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold text-slate-900">3. Weigh-ins</h2>
      <p className="max-w-3xl text-sm text-slate-600">Enter each kid&apos;s real weight as they step on the scale, one team at a time. A kid who doesn&apos;t show is marked out. The weights here make the groups in the next step.</p>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <select value={team} onChange={e => setTeam(e.target.value)} className={sel}>{TEAMS.map(t => <option key={t}>{t}</option>)}</select>
        <span><b>{weighed} of {here.length}</b> weighed in · {out.size} out</span>
        <button onClick={fill} className="border border-slate-300 bg-white px-3 py-1 text-xs hover:bg-slate-50">Fill in sample weights (mock)</button>
        <span className="text-xs text-slate-400">Print a weigh-in sheet per team (in the real thing)</span>
      </div>
      <div className="max-w-3xl overflow-x-auto border border-black">
        <table className="w-full text-[13px]">
          <thead><tr className="bg-slate-900 text-white"><th className={th}>Kid</th><th className={th}>Division</th><th className={th}>Listed</th><th className={th}>Actual weight</th><th className={th}>Not here</th></tr></thead>
          <tbody>
            {kids.map((k, i) => (
              <tr key={k.id} className={`${i % 2 ? 'bg-slate-50' : 'bg-white'} ${out.has(k.id) ? 'text-slate-400 line-through' : ''}`}>
                <td className={`${td} font-semibold`}>{k.name}</td>
                <td className={td}>{k.division}</td>
                <td className={`${td} text-slate-500`}>{k.listed}</td>
                <td className={td}><input type="number" step="0.1" disabled={out.has(k.id)} value={actual[k.id] ?? ''} onChange={e => setActual(a => { const n = { ...a }; if (e.target.value === '') delete n[k.id]; else n[k.id] = Number(e.target.value); return n })} className="w-20 border border-slate-300 px-1.5 py-0.5" /></td>
                <td className={td}><input type="checkbox" checked={out.has(k.id)} onChange={e => setOut(s => { const n = new Set(s); if (e.target.checked) n.add(k.id); else n.delete(k.id); return n })} aria-label={`${k.name} not here`} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ── step 4: groups ───────────────────────────────────────────────────────────────────────────────────────────────────
export type Spread = 'sliding' | 10 | 12 | 15 | 20
/** the most the heaviest kid in a pool may outweigh the lightest: grows with weight unless the director fixes it */
const limitFor = (lightest: number, s: Spread) => (s !== 'sliding' ? s / 100 : lightest < 50 ? 0.10 : lightest < 75 ? 0.11 : lightest < 105 ? 0.12 : lightest < 135 ? 0.135 : 0.15)
type W = FieldKid & { w: number; weighed: boolean }

/** kids (sorted by weight) → pools of about `size`, inside the spread limit where possible */
export function makePools(kids: W[], size: number, spread: Spread, splitTeams: boolean): number[][] {
  const s = [...kids].sort((a, b) => a.w - b.w), n = s.length
  if (!n) return []
  const cost = (i: number, j: number) => {   // kids i..j inclusive as one pool
    const k = j - i + 1, sp = (s[j].w - s[i].w) / s[i].w, over = Math.max(0, sp - limitFor(s[i].w, spread))
    return Math.abs(k - size) + (k === 2 ? 6 : 0) + (k === 1 ? 50 : 0) + over * 200 + sp * 2
  }
  const best = Array<number>(n + 1).fill(Infinity), from = Array<number>(n + 1).fill(0)
  best[0] = 0
  for (let j = 1; j <= n; j++) for (let k = 1; k <= Math.min(j, size + 1); k++) {
    const c = best[j - k] + cost(j - k, j - 1)
    if (c < best[j]) { best[j] = c; from[j] = k }
  }
  const pools: W[][] = []
  for (let j = n; j > 0; j -= from[j]) pools.unshift(s.slice(j - from[j], j))
  // teammates apart when it costs nothing: swap the kids at the edge of two neighboring pools if that leaves fewer
  // teammates together and neither pool goes over its limit
  if (splitTeams) {
    const dup = (p: W[]) => p.length - new Set(p.map(k => k.team)).size
    const ok = (p: W[]) => { const ws = p.map(k => k.w); const lo = Math.min(...ws); return (Math.max(...ws) - lo) / lo <= limitFor(lo, spread) + 1e-9 }
    for (let i = 0; i + 1 < pools.length; i++) {
      const a = pools[i], b = pools[i + 1]
      if (!dup(a) && !dup(b)) continue
      const a2 = [...a.slice(0, -1), b[0]], b2 = [a[a.length - 1], ...b.slice(1)]
      if (dup(a2) + dup(b2) < dup(a) + dup(b) && (ok(a2) || !ok(a)) && (ok(b2) || !ok(b))) { pools[i] = a2; pools[i + 1] = b2 }
    }
  }
  return pools.map(p => p.map(k => k.id))
}

/** the director's grouping choices and hand moves: kept by the shell so the mats, phones, parents and results all use them */
export type GroupSet = { size: Record<string, number>; spread: Spread; splitTeams: boolean; edited: Record<string, number[][]> }
export const GROUP_DEFAULT: GroupSet = { size: {}, spread: 'sliding', splitTeams: true, edited: {} }
/** one division's (or one novice / open half's) pools: the director's own if they moved anyone, else the automatic ones */
export function poolsFor(field: FieldKid[], div: GroupDivision, novice: boolean | null, actual: Record<number, number>, out: Set<number>, gs: GroupSet) {
  const kids: W[] = field.filter(k => k.division === div.name && !out.has(k.id) && (novice == null || k.novice === novice)).map(k => ({ ...k, w: actual[k.id] ?? k.listed, weighed: actual[k.id] != null }))
  const bracket = div.format === 'bracket'
  const poolSize = gs.size[div.name] ?? (bracket ? 8 : div.poolSize)
  const key = `${div.name}|${div.format}|${novice == null ? '' : novice ? 'novice' : 'open'}|${poolSize}|${gs.spread}|${gs.splitTeams}`
  const ids = new Set(kids.map(k => k.id))
  // the director's pools, minus anyone since marked out, plus anyone new in a pool of their own
  const mine = gs.edited[key]?.map(p => p.filter(id => ids.has(id))).filter(p => p.length)
  // a bracket's order is its seeding: best record first to start, then whatever the director drags
  const pct = (id: number) => { const k = kids.find(x => x.id === id)!; return k.wins / Math.max(1, k.wins + k.losses) }
  const auto = () => { const p = makePools(kids, poolSize, gs.spread, bracket ? false : gs.splitTeams); return bracket ? p.map(g => [...g].sort((a, b) => pct(b) - pct(a))) : p }
  const pools = mine ? [...mine, ...kids.filter(k => !mine.flat().includes(k.id)).map(k => [k.id])] : auto()
  return { kids, pools, key, mine: !!mine }
}

export function Groups({ field, divisions, actual, out, onPublish, published, gs, setGs }: {
  field: FieldKid[]; divisions: GroupDivision[]; actual: Record<number, number>; out: Set<number>; onPublish: () => void; published: boolean
  gs: GroupSet; setGs: (f: (g: GroupSet) => GroupSet) => void
}) {
  const [divName, setDivName] = useState(divisions[0]?.name ?? '')
  const div = divisions.find(d => d.name === divName) ?? divisions[0]
  const [level, setLevel] = useState<'novice' | 'open'>('novice')
  const { size, spread, splitTeams } = gs
  const setSize = (f: (x: Record<string, number>) => Record<string, number>) => setGs(g => ({ ...g, size: f(g.size) }))
  const setSpread = (v: Spread) => setGs(g => ({ ...g, spread: v }))
  const setSplitTeams = (v: boolean) => setGs(g => ({ ...g, splitTeams: v }))
  const setEdited = (f: (x: Record<string, number[][]>) => Record<string, number[][]>) => setGs(g => ({ ...g, edited: f(g.edited) }))
  const [drag, setDrag] = useState<number | null>(null)
  const got = useMemo(() => (div ? poolsFor(field, div, div.split ? level === 'novice' : null, actual, out, gs) : null), [field, div, level, actual, out, gs])
  if (!div || !got) return <p className="text-sm text-slate-500">Add a division first.</p>
  const { kids, pools, key, mine } = got
  const byId = new Map(kids.map(k => [k.id, k]))
  const bracket = div.format === 'bracket'
  const poolSize = size[div.name] ?? (bracket ? 8 : div.poolSize)
  // pools stay sorted by weight; in a bracket the order is the seeding, so a kid dropped on another kid goes in above them
  const move = (id: number, to: number, before?: number) => {
    if (id === before) return
    const next = pools.map(p => p.filter(x => x !== id))
    if (to >= next.length) next.push([id])
    else { const at = before != null ? next[to].indexOf(before) : -1; if (at >= 0) next[to].splice(at, 0, id); else next[to] = [...next[to], id] }
    setEdited(e => ({ ...e, [key]: next.filter(p => p.length).map(p => (bracket ? p : [...p].sort((a, b) => byId.get(a)!.w - byId.get(b)!.w))) }))
  }
  const word = bracket ? 'bracket' : 'pool', Word = bracket ? 'Bracket' : 'Pool'
  const notWeighed = kids.filter(k => !k.weighed).length

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold text-slate-900">4. Groups &amp; seeding</h2>
      <p className="max-w-3xl text-sm text-slate-600">{bracket
        ? <>Kids are grouped by the weight from weigh-ins, then seeded: best record first to start. <b>The order in each box is the seeding</b>: drag a kid onto another kid to seed them above, or into another bracket. Top seeds get the byes.</>
        : <>Kids are sorted by the weight from weigh-ins and put in pools. Every kid in a pool wrestles every other kid in it. Drag a kid to another pool if you know better.</>} Nothing is public until you publish.</p>
      <div className="flex flex-wrap items-end gap-x-5 gap-y-2 text-sm">
        <label className="text-xs font-bold uppercase tracking-wide text-slate-500">Division<br /><select value={div.name} onChange={e => setDivName(e.target.value)} className={sel}>{divisions.map(d => <option key={d.name}>{d.name}</option>)}</select></label>
        {div.split && (
          <div className="inline-flex border border-slate-300 text-xs font-semibold">
            <button onClick={() => setLevel('novice')} className={`px-3 py-1 ${level === 'novice' ? 'bg-slate-900 text-white' : 'text-slate-700'}`}>Novice</button>
            <button onClick={() => setLevel('open')} className={`border-l border-slate-300 px-3 py-1 ${level === 'open' ? 'bg-slate-900 text-white' : 'text-slate-700'}`}>Open</button>
          </div>
        )}
        <>
          <label className="text-xs font-bold uppercase tracking-wide text-slate-500">Kids per {word}<br /><select value={poolSize} onChange={e => setSize(s => ({ ...s, [div.name]: Number(e.target.value) }))} className={sel}>{(bracket ? [4, 8, 16] : [3, 4, 5, 6]).map(n => <option key={n}>{n}</option>)}</select></label>
          <label className="text-xs font-bold uppercase tracking-wide text-slate-500">Weight gap allowed<br />
            <select value={spread} onChange={e => setSpread(e.target.value === 'sliding' ? 'sliding' : Number(e.target.value) as Spread)} className={sel}>
              <option value="sliding">Standard (10% light kids → 15% heavy)</option><option value={10}>10% for everyone</option><option value={12}>12% for everyone</option><option value={15}>15% for everyone</option><option value={20}>20% for everyone</option>
            </select>
          </label>
          {!bracket && <label className="flex items-center gap-1.5 pb-0.5"><input type="checkbox" checked={splitTeams} onChange={e => setSplitTeams(e.target.checked)} />Keep teammates apart when possible</label>}
          {mine && <button onClick={() => setEdited(e => { const n = { ...e }; delete n[key]; return n })} className="border border-slate-300 bg-white px-3 py-1 text-xs hover:bg-slate-50">Undo my moves ({bracket ? 'reseed' : 'regroup'})</button>}
        </>
      </div>

      {(
        <>
          <p className="text-sm text-slate-700"><b>{kids.length}</b> kids in <b>{pools.length}</b> {word}s{notWeighed > 0 && <span className="text-amber-700"> · {notWeighed} not weighed in yet (using the weight their coach listed)</span>}</p>
          <div className={`grid gap-3 ${bracket ? 'lg:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3'}`}>
            {pools.map((p, i) => {
              const ks = p.map(id => byId.get(id)!).filter(Boolean)
              const lo = Math.min(...ks.map(k => k.w)), hi = Math.max(...ks.map(k => k.w))
              const sp = (hi - lo) / lo, over = sp > limitFor(lo, spread) + 1e-9
              const mates = ks.length - new Set(ks.map(k => k.team)).size
              const plan = bracket ? bracketPlan(p) : []
              const clash = plan.filter(x => x.col === 0 && 'kid' in x.a && 'kid' in x.b && byId.get(x.a.kid)?.team === byId.get(x.b.kid)?.team).length
              return (
                <div key={i} onDragOver={e => e.preventDefault()} onDrop={() => { if (drag != null) move(drag, i); setDrag(null) }} className={`border bg-white ${over ? 'border-red-500' : 'border-slate-300'}`}>
                  <div className="flex items-center justify-between bg-slate-900 px-3 py-1 text-xs text-white">
                    <b>{Word} {i + 1}</b><span>{lo === hi ? `${lo} lb` : `${lo} – ${hi} lb`} · {Math.round(sp * 100)}% apart</span>
                  </div>
                  {ks.map((k, n) => (
                    <div key={k.id} draggable onDragStart={() => setDrag(k.id)} onDragEnd={() => setDrag(null)} onDragOver={e => e.preventDefault()} onDrop={e => { if (bracket && drag != null) { e.stopPropagation(); move(drag, i, k.id); setDrag(null) } }} className={`flex cursor-grab items-center gap-2 border-t border-slate-100 px-3 py-1 text-[13px] ${drag === k.id ? 'opacity-40' : ''}`}>
                      <span className="w-4 text-slate-400">{bracket ? n + 1 : '⠿'}</span>
                      <span className="flex-1 font-semibold">{k.name}<span className="ml-1.5 font-normal text-slate-500">{k.team}{bracket ? ` · ${k.wins}-${k.losses}` : ''}</span></span>
                      <span className={`tabular-nums ${k.weighed ? '' : 'text-amber-700'}`}>{k.w}</span>
                    </div>
                  ))}
                  <div className="space-y-0.5 border-t border-slate-100 px-3 py-1 text-[11px]">
                    {over && <p className="font-semibold text-red-700">Over the weight gap allowed ({Math.round(limitFor(lo, spread) * 100)}%)</p>}
                    {!bracket && mates > 0 && <p className="text-amber-700">{mates === 1 ? 'Two teammates' : 'Teammates'} in this pool</p>}
                    {bracket && clash > 0 && <p className="text-amber-700">Teammates meet in the first round: reseed to split them</p>}
                    {ks.length === 1 && <p className="font-semibold text-red-700">Alone: drag them into a {word}</p>}
                    {!bracket && ks.length === 2 && <p className="text-slate-500">Two kids: they wrestle best 2 of 3</p>}
                    {!bracket && ks.length > 2 && <p className="text-slate-400">{(ks.length * (ks.length - 1)) / 2} matches · {ks.length - 1} each</p>}
                    {bracket && ks.length > 1 && <p className="text-slate-400">{plan.length} matches · record shown is the season so far</p>}
                  </div>
                  {bracket && ks.length > 1 && <div className="border-t border-slate-100 bg-slate-50 p-2"><BracketView rows={rowsFromPlan(plan, id => byId.get(id)?.name, id => p.indexOf(id) + 1)} /></div>}
                </div>
              )
            })}
            <div onDragOver={e => e.preventDefault()} onDrop={() => { if (drag != null) move(drag, pools.length); setDrag(null) }} className="flex min-h-24 items-center justify-center border border-dashed border-slate-300 text-xs text-slate-400">Drop a kid here to start a new {word}</div>
          </div>
          <p className="text-xs text-slate-500">Red and amber are warnings, not blocks: you can publish with them.{bracket ? ' A bracket has a 3rd-place match, and in a bracket of 5 or more a kid who loses their first match gets one consolation match.' : ''}</p>
        </>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 pt-3">
        <button onClick={onPublish} disabled={published} className="bg-slate-900 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40">{published ? 'Published' : 'Publish all divisions'}</button>
        <span className="text-xs text-slate-500">{published ? 'Pools are public and every match has its number. Next: step 5, Run the mats. (In the mock, moving a kid after this starts the day over.)' : 'Publishing shows the pools to coaches and parents and gives every match a number that never changes.'}</span>
      </div>
    </div>
  )
}
