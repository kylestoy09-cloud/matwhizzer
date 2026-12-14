// A by-team paste of an out-of-state event is our schools' wrestlers and their matches, nothing else (Kyle 2026-12-13,
// Escape the Rock: "list out the jersey schools and list all their wrestler's matches in that tournament and call
// that the event"). When such a paste also carries other states' team pages, a bout with no New Jersey side is left
// out, and so is a placement for an out-of-state school. A full-bracket paste is untouched: there every bout is
// kept (Kyle 2026-11-21: "let's start storing all bout info moving forward").
export const njSidesOnly = (tournamentType: string | undefined, sourceFormat: string | undefined) => tournamentType === 'outside' && sourceFormat === 'school_tracking'

/** not one of ours: an out-of-state school, or one marked to skip. An unmatched school may still be ours: kept. */
export const awaySchool = (confidence: string | undefined) => confidence === 'oos' || confidence === 'skip'

export function keepNjBouts<B extends { wrestler1_school: string; wrestler2_school: string }>(bouts: B[], conf: (raw: string) => string | undefined): { kept: B[]; leftOut: number } {
  const kept = bouts.filter(b => !awaySchool(conf(b.wrestler1_school)) || !awaySchool(conf(b.wrestler2_school)))
  return { kept, leftOut: bouts.length - kept.length }
}
