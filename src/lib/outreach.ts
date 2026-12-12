// Outreach emails from School Contacts (Kyle 2026-12-11): click ✉ next to an email and a Gmail draft opens in the
// admin's own Gmail with the address, subject and body filled from a template; review and send there. Templates live
// in outreach_templates ('coach', 'ad'); until one is saved the defaults below are used.

export type TemplateKey = 'coach' | 'ad'
export type Template = { subject: string; body: string }

// first drafts for Kyle to edit on the page (Email templates)
export const DEFAULT_TEMPLATES: Record<TemplateKey, Template> = {
  coach: {
    subject: '{team} on Mat Whizzer: your free program account',
    body: `I'm Kyle Stoy, founder of Mat Whizzer (matwhizzer.com), covering New Jersey high school wrestling: rankings, results, head-to-heads and program history.

We're giving every NJ program control of its own page for free: your roster, results, all-time lineup and a Message from the Coach tab to keep your fans and families informed. Free scoring tools for your matches are on the way.

Two quick asks:
1. Reply to this email and I'll set up the {team} account, tied to your school email.
2. Add this address to your media list so we get your results.

Thanks, and good luck this season.

Kyle Stoy
Mat Whizzer`,
  },
  ad: {
    subject: '{school} wrestling on Mat Whizzer: your free school account',
    body: `I'm Kyle Stoy, founder of Mat Whizzer (matwhizzer.com), covering New Jersey high school wrestling: rankings, results, head-to-heads and program history.

We're giving every NJ school free control of its wrestling pages: rosters, results, all-time lineups and a Message from the Coach tab, with free scoring tools on the way.

Two quick asks:
1. Reply to this email and I'll set up the {school} account, tied to your school email. Your wrestling coaches can be added too.
2. Add this address to your media contact list so we get your results.

Thank you,

Kyle Stoy
Mat Whizzer`,
  },
}

export type Fill = { name: string | null; school: string; program: 'M' | 'F' | null }

const titles = /^(dr|mr|mrs|ms|coach)\.?\s+/i
export function fillTemplate(t: string, f: Fill): string {
  const name = (f.name ?? '').replace(/\s+/g, ' ').trim()
  const parts = name.replace(titles, '').replace(/,?\s+(jr|sr|ii|iii)\.?$/i, '').split(' ').filter(Boolean)
  const team = `${f.school} ${f.program === 'F' ? 'Girls ' : ''}Wrestling`
  const vals: Record<string, string> = {
    name: name || 'Hello', first: parts[0] ?? '', last: parts[parts.length - 1] ?? '', school: f.school, team,
    program: f.program === 'F' ? 'girls wrestling' : f.program === 'M' ? 'boys wrestling' : 'wrestling',
  }
  return t.replace(/\{(name|first|last|school|team|program)\}/g, (_, k) => vals[k])
}

/** a Gmail compose window in the sender's own account, everything filled in */
export function gmailDraft(o: { from: string | null; to: string; subject: string; body: string }): string {
  // %20, not '+', for spaces: a '+' could show up in the draft as a plus sign
  const q: [string, string][] = [['view', 'cm'], ['fs', '1'], ...(o.from ? [['authuser', o.from] as [string, string]] : []), ['to', o.to], ['su', o.subject], ['body', o.body]]
  return `https://mail.google.com/mail/?${q.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`
}

// the greeting goes on by itself (Kyle 2026-12-11: "coaches get 'Hey Coach [last name],' and the ads get 'Hello [full
// name],'"); a template holds what comes after it. A template saved with its own greeting line has it taken off.
export const GREETING: Record<TemplateKey, string> = { coach: 'Hey Coach {last},', ad: 'Hello {first},  (a doctor: Hello Dr. {last},)' }
const GREETING_LINE = /^\s*(hey|hello|hi|dear|good (morning|afternoon))?[^\n]{0,40}(\{(name|first|last)\}|coach)[^\n]{0,20},\s*\n+/i
export const stripGreeting = (body: string) => body.replace(GREETING_LINE, '')

/** an AD's greeting (Kyle 2026-12-11): the first name only — "Hello Jane," — with any title left off, except a doctor:
 *  "Hello Dr. Smith," (a suffix like Jr. stays out of the doctor form) */
export function adGreeting(name: string): string {
  const doctor = /^\s*dr\.?\s+/i.test(name) || /,\s*(ph\.?\s?d|ed\.?\s?d)\.?\s*$/i.test(name)
  const bare = name.replace(/^\s*(dr|mr|mrs|ms|miss)\.?\s+/i, '').replace(/,\s*[^,]*$/, m => (/,\s*(jr|sr|ii|iii|iv)\.?\s*$/i.test(m) ? m : '')).trim()
  if (!doctor) return `Hello ${bare.split(/\s+/)[0]},`
  const parts = bare.replace(/,.*$/, '').split(/\s+/).filter(x => !/^(jr|sr|ii|iii|iv)\.?$/i.test(x))
  return `Hello Dr. ${parts.at(-1)},`
}

/** websites as full addresses (Kyle 2026-12-11: "hyperlink the websites"): a Gmail draft opened from a link is plain
 *  text, and Gmail makes an address clickable only with https:// (or www.) in front — "matwhizzer.com" →
 *  "https://matwhizzer.com". Email addresses and addresses that already have it are left alone. */
export const linkify = (body: string) =>
  body.replace(/(^|[\s(\[<"'])(?!https?:\/\/)((?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|org|net|edu|us|info|io|gov)(?:\/[^\s)\]>"']*)?)(?=$|[\s).,;:!?\]>"'])/gim,
    (_m, pre: string, url: string) => `${pre}https://${url}`)

/** the email for one contact: the greeting (no name on file: "Hey Coach," / "Hello,") then the template */
export function composeEmail(key: TemplateKey, t: Template, f: Fill): { subject: string; body: string } {
  const greet = key === 'ad' && (f.name ?? '').trim() ? adGreeting(f.name!) : (f.name ?? '').trim() ? fillTemplate(GREETING[key], f) : key === 'coach' ? 'Hey Coach,' : 'Hello,'
  return { subject: fillTemplate(t.subject, f), body: linkify(`${greet}\n\n${fillTemplate(stripGreeting(t.body), f)}`) }
}
