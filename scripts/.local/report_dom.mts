// renders the Daily Report's Snap Shot (boys State, Dec 7) with Kyle's checked lines; lists those it never sees
import { createRequire } from 'module'
const req = createRequire('/private/tmp/claude-501/-Users-thebrain/2aacf534-d9c7-4250-b65a-67b9befaca80/scratchpad/domtest/package.json')
const { JSDOM } = req('jsdom')
const dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true })
const g: any = globalThis
g.window = dom.window; g.document = dom.window.document; g.HTMLElement = dom.window.HTMLElement; g.Element = dom.window.Element; g.Node = dom.window.Node
Object.defineProperty(dom.window.HTMLElement.prototype, 'innerText', { get() { return this.textContent } })
g.IS_REACT_ACT_ENVIRONMENT = true
const React = await import('react'); const { createRoot } = await import('react-dom/client'); const { act } = await import('react')
const { createClient } = await import('@supabase/supabase-js')
const { computeSnapshot } = await import('../../src/lib/snapshot/compute')
const { snapshotTotals } = await import('../../src/lib/snapshot/totals')
const { PickableSection } = await import('../../src/app/admin/[side]/snapshot/SnapshotClient')
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const p: any = (await computeSnapshot('2026-12-07', '2026-27', 2027, db as never)).payload
const totals = await snapshotTotals(db as never, 'M', 2027, '2026-12-07')
const { data } = await db.from('boys_seven_things').select('tabs').eq('id', '4fe87865-ef3c-49e7-ab04-84ccee4b766d').single()
const picks = (data!.tabs as any[]).find(t => t.key === 'state').picks
g.fetch = async () => ({ ok: true, json: async () => ({ dual_ids: [] }) })
const seen = new Set<string>()
const root = createRoot(document.getElementById('root')!)
await act(async () => { root.render(React.createElement(PickableSection as any, { data: p.state, totals, highs: null, tournaments: p.tournaments, picked: new Set(picks.map((x: any) => x.id)), onToggle: () => {}, onSeen: (id: string) => seen.add(id), gender: 'M', date: '2026-12-07' })) })
await act(async () => { await new Promise(r => setTimeout(r, 300)) })
console.log('lines seen', seen.size)
for (const x of picks) if (!seen.has(x.id)) console.log('NOT SEEN:', x.id.slice(0, 80))
process.exit(0)
