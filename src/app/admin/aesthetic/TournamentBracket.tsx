'use client'
// Youth tournament mock: brackets, for a division the director set to "Bracket" instead of pools. Kids are grouped by
// weight like pools (up to 4, 8 or 16 to a bracket), seeded in the order the director drags them (best record first
// to start), top seeds get the byes. Championship bracket, a 3rd-place match, and one consolation match for kids who
// lose their first match in a bracket of 5 or more, so nearly every kid wrestles twice. Nothing is saved.
export type Slot = { kid: number } | { key: string; take: 'W' | 'L' }
export type Planned = { key: string; r: number; round: string; col: number; a: Slot; b: Slot }
/** where each seed sits so 1 and 2 can only meet in the final: 1 v 8, 4 v 5, 2 v 7, 3 v 6 … */
const seedOrder = (size: number) => { let o = [1]; while (o.length < size) { const n = o.length * 2 + 1; o = o.flatMap(x => [x, n - x]) } return o }
const roundName = (left: number) => (left === 1 ? 'Final' : left === 2 ? 'Semifinal' : left === 3 ? 'Quarterfinal' : `Round of ${2 ** left}`)

/** a bracket's matches for kids in seed order: r = when it's wrestled (finals last), col = its column in the drawing (-1 = below it) */
export function bracketPlan(ids: number[]): Planned[] {
  const n = ids.length
  if (n < 2) return []
  let size = 2; while (size < n) size *= 2
  const R = Math.log2(size), out: Planned[] = [], firstLosers: Slot[] = [], semiLosers: Slot[] = []
  let slots: (Slot | null)[] = seedOrder(size).map(sd => (sd <= n ? { kid: ids[sd - 1] } : null))
  for (let i = 0; i < R; i++) {
    const next: (Slot | null)[] = []
    for (let j = 0; j < slots.length; j += 2) {
      const a = slots[j], b = slots[j + 1]
      if (a && b) {
        const key = `m${i}-${j / 2}`
        out.push({ key, r: i === R - 1 ? R : i, round: roundName(R - i), col: i, a, b })
        next.push({ key, take: 'W' })
        if (i === 0 && R >= 3) firstLosers.push({ key, take: 'L' })
        if (i === R - 2) semiLosers.push({ key, take: 'L' })
      } else next.push(a ?? b)
    }
    slots = next
  }
  if (semiLosers.length === 2) out.push({ key: 'third', r: R - 1, round: '3rd place', col: -1, a: semiLosers[0], b: semiLosers[1] })
  for (let k = 0; k + 1 < firstLosers.length; k += 2) out.push({ key: `c${k / 2}`, r: 1, round: 'Consolation', col: -1, a: firstLosers[k], b: firstLosers[k + 1] })
  return out
}

/** the part of a match the bracket needs (a day's match fits; 0 = that wrestler isn't known yet) */
export type BB = { id: number; a: number; b: number; winner?: number; how?: string; status?: string; round?: string; col?: number; fromA?: { id: number; take: 'W' | 'L' }; fromB?: { id: number; take: 'W' | 'L' } }
export const sideName = (b: BB, side: 0 | 1, name: (id: number) => string | undefined) => {
  const id = side ? b.b : b.a, f = side ? b.fromB : b.fromA
  return id ? name(id) ?? '?' : f ? `${f.take === 'W' ? 'Winner' : 'Loser'} of ${f.id}` : 'To come'
}
export type Place = { id: number; wins: number; losses: number; pins: number; place: number; tied: boolean }
const BONUS = /Pin|Tech|Forfeit|Injury|Disq/
/** a bracket's finish: the final gives 1st and 2nd, the 3rd-place match 3rd and 4th (three kids: the semifinal loser is 3rd) */
export function bracketPlaces(all: BB[]): Place[] {
  const done = all.filter(b => b.status === 'done' && b.winner)
  const ids = [...new Set(all.flatMap(b => [b.a, b.b]).filter(Boolean))]
  const loser = (b: BB) => (b.winner === b.a ? b.b : b.a)
  const place = new Map<number, number>()
  const fin = done.find(b => b.round === 'Final'), third = all.find(b => b.round === '3rd place')
  if (fin) { place.set(fin.winner!, 1); place.set(loser(fin), 2) }
  if (third?.status === 'done' && third.winner) { place.set(third.winner, 3); place.set(loser(third), 4) }
  else if (!third) { const semi = done.find(b => b.round === 'Semifinal'); if (semi && fin) place.set(loser(semi), 3) }
  return ids.map(id => { const w = done.filter(b => b.winner === id); return { id, wins: w.length, losses: done.filter(b => (b.a === id || b.b === id) && b.winner !== id).length, pins: w.filter(b => BONUS.test(b.how ?? '')).length, place: place.get(id) ?? 0, tied: false } })
    .sort((x, y) => (x.place || 99) - (y.place || 99) || y.wins - x.wins)
}

export type Row = { key: string | number; col: number; round: string; a: string; b: string; win?: 0 | 1; id?: number; how?: string; known?: [boolean, boolean] }
export const rowsFromBouts = (bouts: BB[], name: (id: number) => string | undefined): Row[] => bouts.map(b => ({ key: b.id, col: b.col ?? 0, round: b.round ?? '', id: b.id, a: sideName(b, 0, name), b: sideName(b, 1, name), known: [!!b.a, !!b.b], how: b.status === 'done' ? b.how : undefined, win: b.status === 'done' && b.winner ? (b.winner === b.a ? 0 : 1) : undefined }))
export const rowsFromPlan = (plan: Planned[], name: (id: number) => string | undefined, seed: (id: number) => number): Row[] => {
  const side = (s: Slot) => ('kid' in s ? `${seed(s.kid)}. ${name(s.kid) ?? '?'}` : s.take === 'W' ? 'Winner' : 'Loser')
  return plan.map(p => ({ key: p.key, col: p.col, round: p.round, a: side(p.a), b: side(p.b), known: ['kid' in p.a, 'kid' in p.b] }))
}
/** the drawing: one column a round, the 3rd-place and consolation matches underneath */
export function BracketView({ rows, dark }: { rows: Row[]; dark?: boolean }) {
  const cols = [...new Set(rows.filter(r => r.col >= 0).map(r => r.col))].sort((a, b) => a - b)
  const box = (r: Row) => (
    <div key={r.key} className={`border text-[11px] leading-tight ${dark ? 'border-slate-600' : 'border-slate-300 bg-white'}`}>
      {([0, 1] as const).map(s => <p key={s} className={`flex gap-1 px-1.5 py-0.5 ${s ? `border-t ${dark ? 'border-slate-700' : 'border-slate-200'}` : ''} ${r.win === s ? 'font-bold' : r.win != null ? 'opacity-50' : ''} ${r.known && !r.known[s] ? 'italic opacity-60' : ''}`}><span className="flex-1 truncate">{s ? r.b : r.a}</span>{r.win === s && <span>✓</span>}</p>)}
      {(r.id != null || r.how) && <p className={`px-1.5 text-[10px] ${dark ? 'text-slate-400' : 'text-slate-400'}`}>{r.id != null ? `Match ${r.id}` : ''}{r.how ? ` · ${r.how}` : ''}</p>}
    </div>
  )
  const extra = rows.filter(r => r.col < 0)
  return (
    <div className="space-y-2">
      <div className="flex gap-2 overflow-x-auto">
        {cols.map(c => { const rs = rows.filter(r => r.col === c); return (
          <div key={c} className="flex min-w-[128px] flex-1 flex-col gap-1">
            <p className="text-[10px] font-bold uppercase tracking-wide opacity-60">{rs[0]?.round}</p>
            <div className="flex flex-1 flex-col justify-around gap-1">{rs.map(box)}</div>
          </div>
        ) })}
      </div>
      {extra.length > 0 && <div className="flex flex-wrap gap-2">{extra.map(r => <div key={r.key} className="w-[150px]"><p className="text-[10px] font-bold uppercase tracking-wide opacity-60">{r.round}</p>{box(r)}</div>)}</div>}
    </div>
  )
}
