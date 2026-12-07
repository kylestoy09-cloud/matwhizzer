// After Kyle saves a ranking list, the public copy of that list is cleared and built again right away (2026-12-06:
// the 7 Things preseason lists were slow on their first click). Runs after the response (next/server after()), so
// the save stays quick. Lists are cached for a day (src/lib/publicRankings.ts).
import { after } from 'next/server'
import { revalidateTag } from 'next/cache'
import { classList, groupList, listTag, rankingLists, teamList } from '@/lib/publicRankings'
import type { GroupKind } from '@/lib/groupRank'
import type { Side } from '@/lib/whizRank'

const quiet = (f: () => Promise<unknown>) => f().catch(() => { /* builds on its first click instead */ })

export function refreshGroupList(g: Side, kind: GroupKind, weight: number) {
  // regions are a public girls list (Kyle 2026-12-07); a boys region list just builds an unused cache entry
  revalidateTag(listTag.group(g, kind, weight), { expire: 0 })
  after(() => quiet(() => groupList(g, kind, weight)))
}
export function refreshClassList(g: Side, grade: string, scope: string, weight: number) {
  revalidateTag(listTag.class(g, grade, scope, weight), { expire: 0 })
  after(() => quiet(() => classList(g, grade, scope, weight)))
}
/** a whole grade (Save all) */
export function refreshClassGrade(g: Side, grade: string) {
  revalidateTag(`pr-class-${g}-${grade}`, { expire: 0 })
  const L = rankingLists(g)
  after(async () => { for (const scope of ['State', ...L.individual.Section]) for (const w of L.weights) await quiet(() => classList(g, grade, scope, w)) })
}
export function refreshTeamList(g: Side, weekId: number, list: string) {
  revalidateTag(listTag.team(g, weekId, list), { expire: 0 })
  after(() => quiet(() => teamList(g, weekId, list)))
}
