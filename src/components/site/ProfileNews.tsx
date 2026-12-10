// A profile's News tab (Kyle 2026-12-09), a running log, newest at the top: the 7 Things items that tag the wrestler or
// school — the edition, its tab and the item's number, the item as the edition shows it (tagged names bold and linked),
// a link to the edition — and each weekly ranking he's on ("16th in the South's 157 rankings", linking to that list).
// Data: src/lib/sevenThingsNews.ts.
import Link from 'next/link'
import type { NewsItem, ProfileNewsItem, RankNews } from '@/lib/sevenThingsNews'

const RED = '#d4192a'
// the card headers, filled (Kyle 2026-12-09): 7 Things navy (boys) / the girls' rose (the girls header, #881337);
// rankings the Daily Challenge red (boys) / its powder blue (girls, dark letters)
const HEAD = {
  M: { seven: { background: '#16284A', color: '#ffffff' }, rank: { background: '#d4192a', color: '#ffffff' } },
  F: { seven: { background: '#881337', color: '#ffffff' }, rank: { background: '#8cc8f2', color: '#0b1f3f' } },
} as const
type G = 'M' | 'F'
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

export function ProfileNews({ items, who = 'wrestler', gender }: { items: ProfileNewsItem[]; who?: 'wrestler' | 'school'; gender: G }) {
  if (!items.length) return <p className="border border-slate-200 bg-white px-4 py-6 text-sm text-slate-500">No news yet. When the 7 Things mentions this {who === 'school' ? 'team' : 'wrestler'} or the weekly rankings list {who === 'school' ? 'it' : 'them'}, it shows up here.</p>
  return (
    <div className="max-w-3xl space-y-3">
      <style>{`.profile-news a.tag-link{color:inherit;text-decoration:underline;text-decoration-color:#94a3b8;text-underline-offset:2px}.profile-news a.tag-link:hover{text-decoration-color:currentColor}.profile-news a.meet-link{color:#1d4ed8;text-decoration:underline;text-underline-offset:2px}.profile-news mark{background:#fde047;padding:0 2px}.profile-news sup.ord{font-size:.6em;vertical-align:super;line-height:0;margin-left:1px}`}</style>
      {items.map(x => x.kind === 'rank' ? <RankCard key={`rank-${x.week}`} r={x} g={gender} /> : <SevenCard key={`${x.editionId}-${x.tab}-${x.place}`} n={x} g={gender} />)}
    </div>
  )
}

function RankCard({ r, g }: { r: RankNews; g: G }) {
  return (
    <article className="border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center gap-x-2 px-4 py-2 text-xs" style={HEAD[g].rank}>
        <span className="font-bold uppercase tracking-wide">{r.team ? 'Team Rankings' : 'Whiz Rank'} · Week {r.week}{r.week === 1 ? ' (preseason)' : ''}</span>
        <span className="ml-auto tabular-nums">{day(r.date)}</span>
      </div>
      <ul className="space-y-1 px-4 py-3 text-sm text-slate-800">
        {r.lines.map(l => <li key={l.href}><Link href={l.href} className="hover:underline">{l.text}</Link></li>)}
      </ul>
    </article>
  )
}

function SevenCard({ n, g }: { n: NewsItem; g: G }) {
  return (
        <article className="border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center gap-x-2 px-4 py-2 text-xs" style={HEAD[g].seven}>
            {/* "7 Things From Yesterday No. 3" (Kyle 2026-12-09) */}
            <span className="font-bold uppercase tracking-wide">{['7 Things', n.title, n.issue ? `No. ${n.issue}` : ''].filter(Boolean).join(' ')}</span>
            <span>· {n.tab}</span>
            <span className="ml-auto tabular-nums">{day(n.date)}</span>
          </div>
          <div className="profile-news flex gap-3 px-4 py-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center text-sm font-bold text-white" style={{ background: RED }}>{n.place}</span>
            <div className="min-w-0 text-sm leading-relaxed text-slate-800" dangerouslySetInnerHTML={{ __html: n.html }} />
          </div>
          <div className="px-4 pb-2.5"><Link href={n.href} className="text-xs font-semibold underline" style={{ color: RED }}>Read the full 7 Things →</Link></div>
        </article>
  )
}
