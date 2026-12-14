// When two different first names may be the same wrestler (Kyle 2026-12-14, after "Luca Pallies" was filed on his
// brother Landon's profile at the Ron Mazzola tournament: same last name, same first initial, one profile at the
// school). A first initial is not enough. The names must plausibly be one name: one starts the other (Nick / Nicholas),
// they share their first three letters (Gabe / Gabriel, Vinny / Vincent), they are one keystroke apart (Aiden / Aidan,
// Raegan / Reagan), or they are a known nickname pair (Joey / Joseph, Tom / Thomas).
const n = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '')
const NICK: [string, string[]][] = [
  ['joseph', ['joe', 'joey']], ['thomas', ['tom', 'tommy']], ['james', ['jim', 'jimmy', 'jamie']], ['william', ['bill', 'billy', 'will', 'liam']],
  ['robert', ['bob', 'bobby', 'rob', 'robbie']], ['richard', ['rich', 'rick', 'ricky', 'dick']], ['john', ['jack', 'johnny', 'jon']], ['jason', ['jay']], ['jacob', ['jake']],
  ['anthony', ['tony', 'ant']], ['michael', ['mike', 'mikey']], ['edward', ['ed', 'eddie', 'ted']], ['charles', ['charlie', 'chuck', 'chaz']], ['henry', ['hank']],
  ['alexander', ['alex', 'xander']], ['andrew', ['drew', 'andy']], ['zachary', ['zach', 'zack']], ['patrick', ['pat', 'paddy']], ['padraig', ['paddy']],
  ['katherine', ['kate', 'katie', 'kat']], ['elizabeth', ['liz', 'lizzie', 'beth', 'ellie', 'eliza']], ['margaret', ['maggie', 'meg']], ['abigail', ['abby', 'abbie', 'ally']],
  ['isabella', ['bella', 'izzy']], ['gabriella', ['gabby', 'ella']], ['samantha', ['sam', 'sammy']], ['alexandra', ['alex', 'lexi', 'allie']],
]
/** Damerau distance of at most 1 (one letter added, dropped, changed, or two swapped) */
function oneOff(a: string, b: string): boolean {
  if (a === b) return true
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
  const [s, l] = a.length < b.length ? [a, b] : [b, a]
  return s.slice(i) === l.slice(i + 1)
}
export function firstNamesAgree(x: string, y: string): boolean {
  const a = n(x), b = n(y)
  if (!a || !b) return false
  if (a === b || a.startsWith(b) || b.startsWith(a)) return true
  if (a.length >= 3 && b.length >= 3 && a.slice(0, 3) === b.slice(0, 3)) return true
  if (Math.min(a.length, b.length) >= 4 && oneOff(a, b)) return true
  return NICK.some(([full, nicks]) => (a === full && nicks.includes(b)) || (b === full && nicks.includes(a)) || (nicks.includes(a) && nicks.includes(b)))
}
