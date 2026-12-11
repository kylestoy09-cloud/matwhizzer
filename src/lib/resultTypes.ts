// The results a coach can pick when changing a saved dual bout (coach area → Results; src/lib/resultEdit.ts). Browser-safe.
// what a coach picks → team points (NJSIAA dual scoring) and whether a score / time goes with it
export const RESULT_TYPES: { type: string; label: string; points: number; score?: boolean; time?: boolean }[] = [
  { type: 'Fall', label: 'Fall', points: 6, time: true }, { type: 'TF', label: 'Tech fall', points: 5, score: true, time: true },
  { type: 'MD', label: 'Major', points: 4, score: true }, { type: 'Dec', label: 'Decision', points: 3, score: true },
  { type: 'SV-1', label: 'Sudden victory', points: 3, score: true }, { type: 'TB-1', label: 'Tiebreaker', points: 3, score: true },
  { type: 'UTB', label: 'Ultimate tiebreaker', points: 3, score: true }, { type: 'For', label: 'Forfeit', points: 6 },
  { type: 'Inj. [time]', label: 'Injury default', points: 6, time: true }, { type: 'DQ', label: 'DQ', points: 6 },
  { type: 'Def.', label: 'Default', points: 6 }, { type: 'Double Forfeit', label: 'Double forfeit', points: 0 },
]
