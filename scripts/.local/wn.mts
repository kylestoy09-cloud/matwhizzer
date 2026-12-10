import { weekNumber, weekStart } from '../../src/lib/challenge'
for (const d of ['2026-12-07', '2026-12-13', '2026-12-14', '2026-12-21']) console.log(d, 'weekStart', weekStart(d), 'week', weekNumber(weekStart(d)))
