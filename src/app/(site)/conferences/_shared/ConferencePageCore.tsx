// A conference's page (Kyle 2026-12-04): the school-style header in the conference's colors (no logo), then two tabs —
// Standings (each division; before the season has results everyone is 0-0 in last season's order) and Leaderboards
// (this season and last season, held to the conference's schools). Conferences have no History tab.
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { conferenceFromSlug } from '@/lib/conferences'
import { conferenceColors } from '@/lib/conferenceColors'
import { getConferenceStandings, divisionLabel } from '@/lib/conferenceStandings'
import { getActiveSeason } from '@/lib/get-season'
import { OrgHeader } from '@/components/site/OrgHeader'
import { SiteTabs } from '@/components/site/SiteTabs'
import { SchoolLogoBadge } from '@/components/SchoolLogoBadge'
import { ScopedLeaders } from '@/app/(site)/_leaderboards/ScopedLeaders'

type Raw = Record<string, string | string[] | undefined>
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? ''

export async function ConferencePageCore({ slug, raw, path, keep = {} }: { slug: string; raw: Raw; path: string; keep?: Record<string, string> }) {
  const name = conferenceFromSlug(slug)
  if (!name) notFound()
  const gender = one(raw.gender) === 'girls' ? 'girls' : 'boys'
  const g = gender === 'girls' ? 'F' : 'M'
  const tab = one(raw.tab) === 'leaders' ? 'leaders' : 'standings'
  const season = await getActiveSeason(g)
  const st = await getConferenceStandings(slug, g, season)
  const { bg, fg } = conferenceColors(slug)
  const href = (t: string, gd = gender) => `${path}?${new URLSearchParams({ ...keep, gender: gd, ...(t === 'standings' ? {} : { tab: t }) }).toString()}`

  return (
    <div>
      <OrgHeader name={name} subtitle={`${st.count} team${st.count === 1 ? '' : 's'} · ${gender === 'girls' ? 'Girls' : 'Boys'} Wrestling`}
        bg={bg} fg={fg} gender={gender} season={season} otherHref={href(tab, gender === 'boys' ? 'girls' : 'boys')}
        back={{ href: `/${gender}/standings?view=conference`, label: 'All Conferences' }} />

      <div className="max-w-5xl mx-auto px-4 pt-4 pb-10">
        <div className="mb-6">
          <SiteTabs items={[{ key: 'standings', label: 'Standings', href: href('standings') }, { key: 'leaders', label: 'Leaderboards', href: href('leaders') }]} active={tab} />
        </div>

        {tab === 'leaders' ? (
          <ScopedLeaders gender={g} raw={raw} path={path} keep={{ ...keep, gender, tab: 'leaders' }} scope={{ conf: [name, slug] }} />
        ) : (
          <>
            {st.fromPrior && st.count > 0 && (
              <p className="text-xs text-slate-500 mb-4">No conference results yet this season: every team is 0-0, listed in the order they finished last season.</p>
            )}
            {st.fromResults && (
              <p className="text-xs text-slate-500 mb-4">Records are counted from the dual results on file this season. They are not the conference&apos;s official standings.</p>
            )}
            {st.count === 0 && (
              <div className="border border-black rounded-none bg-white px-6 py-10 text-center text-slate-500 text-sm">No teams on file for this conference.</div>
            )}
            <div className="space-y-8">
              {st.divisions.map(d => (
                <div key={d.name || 'all'} className="border border-black rounded-none overflow-hidden shadow-none bg-white">
                  <div className="px-4 py-2.5 border-b border-slate-200" style={{ backgroundColor: bg }}>
                    <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: fg }}>{divisionLabel(d.name)}</h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="min-w-[520px] w-full text-sm">
                      <thead className="bg-slate-50 border-b border-slate-200">
                        <tr>
                          <th className="text-center px-3 py-1 font-medium text-slate-500 w-10">#</th>
                          <th className="text-left px-3 py-1 font-medium text-slate-500">School</th>
                          <th className="text-center px-3 py-1 font-medium text-slate-500 w-20">Overall</th>
                          <th className="text-center px-3 py-1 font-medium text-slate-500 w-16">Div</th>
                          <th className="text-center px-3 py-1 font-medium text-slate-500 w-16">PF</th>
                          <th className="text-center px-3 py-1 font-medium text-slate-500 w-16">PA</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {d.rows.map((r, i) => (
                          <tr key={r.key} className="hover:bg-slate-50">
                            <td className="px-3 py-1 text-center text-slate-400 text-xs font-medium">{i + 1}</td>
                            <td className="px-3 py-1 font-medium text-slate-800">
                              <div className="flex items-center gap-2">
                                <SchoolLogoBadge logoUrl={r.school?.logo_url ?? null} bgColor={r.school?.header_background ?? null} />
                                {r.school_id ? <Link href={`/${gender}/schools/${r.school_id}`} className="hover:text-blue-600 transition-colors">{r.school?.display_name ?? 'TBD'}</Link> : 'TBD'}
                              </div>
                            </td>
                            <td className="px-3 py-1 text-center text-slate-600 tabular-nums">{r.overall_wins}-{r.overall_losses}</td>
                            <td className="px-3 py-1 text-center font-semibold text-slate-800 tabular-nums">{r.div_wins}-{r.div_losses}</td>
                            <td className="px-3 py-1 text-center text-slate-500 tabular-nums">{r.pf}</td>
                            <td className="px-3 py-1 text-center text-slate-500 tabular-nums">{r.pa}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
