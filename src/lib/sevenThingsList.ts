// The 7 Things List (Kyle 2026-12-09): signed-in fans get each 7 Things edition by email — boys and girls lists apart,
// either or both — every edition, or only when it mentions their schools / wrestlers, or only when it has their section's
// tab. "Make it crazy easy to unsubscribe": every email has an unsubscribe link at the top and the bottom (one click, no
// sign-in: the row's token) and the mail apps' own Unsubscribe button (List-Unsubscribe one-click); the site's footer has
// one for anyone on a list; Settings turns either list off.
// The email: the article's header as an image (/api/seven-things/header), the whole article as text — every tab — and the
// whole Daily Report at the bottom; one column that fits a phone, and on a phone each report row becomes a short block.
// "This is not a marketing email, it's a daily blog they are signing up for" — never anything else goes to the list.
// Testing (2026-12-09, Kyle: "let's set it up for testing purposes"): only admins can join, and emails go out only from
// the 7 Things Hub's buttons (a test to yourself, or the edition to the list). Tables: {g}_seven_things_list / _sends.
import { Resend } from 'resend'
import type { SupabaseClient } from '@supabase/supabase-js'
import { publicShape, reportTitle, SECTIONS, table, type Edition, type Report, type Side } from '@/lib/sevenThingsShared'

export { LIST_TESTING } from '@/lib/sevenThingsListFlag'
export const SITE = process.env.NEXT_PUBLIC_SITE_URL || 'https://matwhizzer.com'
const FROM = 'Mat Whizzer 7 Things <7things@matwhizzer.com>'

export type ListMode = 'all' | 'mine' | 'section'
export type ListPick = { on: boolean; mode: ListMode; section: string | null }
const sideName = (g: Side) => (g === 'F' ? 'girls' : 'boys')
export const listTable = (g: Side) => `${sideName(g)}_seven_things_list`
export const sendsTable = (g: Side) => `${sideName(g)}_seven_things_sends`
export const listSections = (g: Side) => SECTIONS[g]

/** a fan's two lists */
export async function myLists(db: SupabaseClient, userId: string): Promise<Record<Side, ListPick>> {
  const one = async (g: Side): Promise<ListPick> => {
    const { data, error } = await db.from(listTable(g)).select('mode, section').eq('user_id', userId).maybeSingle()
    if (error) throw new Error(`${listTable(g)}: ${error.message}`)
    return data ? { on: true, mode: data.mode as ListMode, section: (data.section as string | null) ?? null } : { on: false, mode: 'all', section: null }
  }
  const [M, F] = await Promise.all([one('M'), one('F')])
  return { M, F }
}

/** join, change or leave one side's list */
export async function setMyList(db: SupabaseClient, userId: string, g: Side, pick: ListPick): Promise<void> {
  if (!pick.on) {
    const { error } = await db.from(listTable(g)).delete().eq('user_id', userId)
    if (error) throw new Error(error.message)
    return
  }
  const mode: ListMode = pick.mode === 'mine' || pick.mode === 'section' ? pick.mode : 'all'
  const section = mode === 'section' && pick.section && SECTIONS[g].includes(pick.section) ? pick.section : null
  if (mode === 'section' && !section) throw new Error('Pick a section')
  const { error } = await db.from(listTable(g)).upsert({ user_id: userId, mode, section, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
  if (error) throw new Error(error.message)
}

/** the unsubscribe link's one click: the token is the row's own (no sign-in); true when a row was removed */
export async function unsubscribeToken(db: SupabaseClient, g: Side, token: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(token)) return false
  const { data, error } = await db.from(listTable(g)).delete().eq('token', token).select('user_id')
  if (error) throw new Error(error.message)
  return !!data?.length
}

// ── the email ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const esc = (s: string) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const absolute = (html: string) => html.replace(/href="\//g, `href="${SITE}/`)
// the hub's text: bold / underline / strike / highlight / line breaks, and the tag links — inline styles for mail apps
const mailHtml = (html: string) => absolute(html)
  .replace(/<a class="meet-link" /g, '<a style="color:#1d4ed8;text-decoration:underline" ')
  .replace(/<a class="tag-link" /g, '<a style="color:#0f172a;font-weight:700;text-decoration:underline;text-decoration-color:#94a3b8" ')
  .replace(/<mark>/g, '<mark style="background:#fde047;padding:0 2px">')
  .replace(/<sup class="ord">/g, '<sup style="font-size:0.6em">')
const plainText = (html: string) => html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div)>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/[ \t]+/g, ' ').trim()

const NAVY = '#0c1729', RED = '#d4192a'
const fmtDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

export type EditionEmail = { subject: string; html: string; text: string; unsubscribe: string | null }

/** one edition as an email. token: the fan's unsubscribe token (null in a preview / test: the links go to Settings) */
export function editionEmail(e: Edition, g: Side, token: string | null, opts: { test?: boolean } = {}): EditionEmail {
  const pub = publicShape(e, g)
  const side = sideName(g), label = g === 'F' ? 'Girls' : 'Boys'
  const name = ['7 Things', pub.title, pub.issue ? `No. ${pub.issue}` : ''].filter(Boolean).join(' ')
  const subject = `${opts.test ? '[Test] ' : ''}${name} · ${label}`
  const unsub = token ? `${SITE}/7-things-list/unsubscribe?g=${g}&t=${token}` : `${SITE}/settings#seven-things-list`
  const settings = `${SITE}/settings#seven-things-list`
  const read = `${SITE}/${side}/insight/daily-report?date=${pub.date}`
  const header = `${SITE}/api/seven-things/header?g=${g}&id=${e.id}`
  const tabs = pub.tabs.filter(t => t.things.length || t.report?.tables.length)
  const multi = tabs.length > 1

  const tabBar = (txt: string) => `<tr><td style="background:${NAVY};color:#ffffff;font:700 13px/1.2 Arial,sans-serif;letter-spacing:1px;text-transform:uppercase;padding:10px 20px" class="pad">${esc(txt)}</td></tr>`
  const items = tabs.map(t => `${multi ? tabBar(t.label) : ''}${t.things.map((h, i) => `
    <tr><td style="padding:14px 20px;border-bottom:1px solid #e2e8f0" class="pad">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr>
        <td width="34" valign="top" style="width:34px"><div style="width:28px;height:28px;background:${RED};color:#ffffff;font:700 15px/28px Arial,sans-serif;text-align:center">${i + 1}</div></td>
        <td valign="top" style="word-wrap:break-word;overflow-wrap:anywhere;font:16px/1.5 Georgia,'Times New Roman',serif;color:#0f172a">${mailHtml(h)}</td>
      </tr></table>
    </td></tr>`).join('')}`).join('')

  const reportTabs = tabs.filter(t => t.report?.tables.length)
  const reportHtml = (r: Report) => r.tables.map(tb => {
    const title = reportTitle(tb.panel)
    const desk = `<table role="presentation" class="d" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;font:12px/1.4 Arial,sans-serif;color:#0f172a">
      <tr>${tb.headers.map(h => `<th align="left" style="padding:4px 6px;background:#f1f5f9;color:#64748b;font-size:10px;text-transform:uppercase;letter-spacing:0.5px;border-bottom:1px solid #e2e8f0">${esc(h)}</th>`).join('')}</tr>
      ${tb.rows.map(r => `<tr>${r.map(c => `<td style="padding:4px 6px;border-bottom:1px solid #f1f5f9">${esc(c || '—')}</td>`).join('')}</tr>`).join('')}
    </table>`
    // on a phone: each row a short block, "Header value · Header value", so nothing runs off the screen
    const phone = `<div class="m" style="display:none;max-height:0;overflow:hidden;mso-hide:all">${tb.rows.map(r => `<div style="padding:6px 0;border-bottom:1px solid #f1f5f9;font:13px/1.45 Arial,sans-serif;color:#0f172a">${r.map((c, j) => (c ? `${tb.headers[j] ? `<span style="color:#64748b">${esc(tb.headers[j])}</span> ` : ''}${j < 3 ? `<b>${esc(c)}</b>` : esc(c)}` : '')).filter(Boolean).join(' &middot; ')}</div>`).join('')}</div>`
    return `<tr><td style="padding:12px 20px 4px" class="pad"><div style="font:700 13px/1.3 Arial,sans-serif;color:${NAVY};text-transform:uppercase;letter-spacing:0.5px;border-left:3px solid ${RED};padding-left:8px">${esc(title)}</div></td></tr>
      <tr><td style="padding:4px 20px 8px" class="pad">${desk}${phone}</td></tr>`
  }).join('')
  const report = reportTabs.length ? `<tr><td style="padding:22px 20px 6px;font:700 18px/1.2 Arial,sans-serif;color:${NAVY};text-transform:uppercase;letter-spacing:1px;border-top:3px solid ${NAVY}" class="pad">Daily Report</td></tr>
    ${reportTabs.map(t => `${multi ? tabBar(t.label) : ''}${reportHtml(t.report!)}`).join('')}` : ''

  const unsubLine = (big: boolean) => big
    ? `<a href="${unsub}" style="display:inline-block;border:2px solid #0f172a;color:#0f172a;font:700 14px/1 Arial,sans-serif;padding:12px 18px;text-decoration:none">Unsubscribe from the 7 Things List</a>`
    : `<a href="${unsub}" style="color:#475569;text-decoration:underline">Unsubscribe</a>`

  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(name)}</title>
<style>@media (max-width:620px){.wrap{width:100%!important}.pad{padding-left:14px!important;padding-right:14px!important}.d{display:none!important}.m{display:block!important;max-height:none!important;overflow:visible!important}}</style></head>
<body style="margin:0;padding:0;background:#e2e8f0">
<div style="display:none;max-height:0;overflow:hidden">${esc(plainText(tabs[0]?.things[0] ?? '').slice(0, 140))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#e2e8f0"><tr><td align="center" style="padding:16px 8px">
<table role="presentation" class="wrap" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#ffffff;table-layout:fixed">
  <tr><td style="padding:8px 20px;font:12px/1.4 Arial,sans-serif;color:#475569;background:#f8fafc" class="pad">${opts.test ? '<b style="color:#d4192a">TEST — only you got this.</b> ' : ''}You're on the ${label} 7 Things List. ${unsubLine(false)} · <a href="${settings}" style="color:#475569;text-decoration:underline">Choose what you get</a></td></tr>
  <tr><td><a href="${read}"><img src="${header}" width="600" alt="${esc(name)} — ${esc(fmtDay(pub.date))}" style="display:block;width:100%;max-width:600px;height:auto;border:0"></a></td></tr>
  ${items}
  <tr><td align="center" style="padding:18px 20px" class="pad"><a href="${read}" style="display:inline-block;background:${RED};color:#ffffff;font:700 14px/1 Arial,sans-serif;padding:12px 18px;text-decoration:none">Read it on Mat Whizzer</a></td></tr>
  ${report}
  <tr><td align="center" style="padding:26px 20px 10px;border-top:1px solid #e2e8f0" class="pad">${unsubLine(true)}</td></tr>
  <tr><td align="center" style="padding:6px 20px 22px;font:12px/1.5 Arial,sans-serif;color:#64748b" class="pad">One click and you're off — no sign-in. Or <a href="${settings}" style="color:#64748b;text-decoration:underline">change what you get</a> (boys, girls, only your teams and wrestlers, or only your section).<br>Mat Whizzer · <a href="${SITE}" style="color:#64748b">matwhizzer.com</a></td></tr>
</table></td></tr></table></body></html>`

  const text = [
    `${name} — ${fmtDay(pub.date)}`, `Unsubscribe: ${unsub}`, '',
    ...tabs.flatMap(t => [...(multi ? [`== ${t.label} ==`] : []), ...t.things.map((h, i) => `${i + 1}. ${plainText(h)}`), '']),
    `Read it on Mat Whizzer: ${read}`, '',
    ...(reportTabs.length ? ['DAILY REPORT', ...reportTabs.flatMap(t => [...(multi ? [`== ${t.label} ==`] : []), ...t.report!.tables.flatMap(tb => [reportTitle(tb.panel), ...tb.rows.map(r => r.map((c, j) => (c ? `${tb.headers[j] ? `${tb.headers[j]} ` : ''}${c}` : '')).filter(Boolean).join(' · ')), ''])])] : []),
    `Unsubscribe from the 7 Things List (one click): ${unsub}`, `Change what you get: ${settings}`,
  ].join('\n')
  return { subject, html, text, unsubscribe: token ? `${SITE}/api/seven-things-list/unsubscribe?g=${g}&t=${token}` : null }
}

// ── who gets it ──────────────────────────────────────────────────────────────────────────────────────────────────────
type Row = { user_id: string; mode: ListMode; section: string | null; token: string }

/** the fans on the list this edition goes to, by their choice: every edition; only when it tags a school or wrestler
 *  they follow (or their own school); only when it has their section's tab */
export async function recipients(db: SupabaseClient, g: Side, e: Edition): Promise<Row[]> {
  const { data, error } = await db.from(listTable(g)).select('user_id, mode, section, token')
  if (error) throw new Error(`${listTable(g)}: ${error.message}`)
  const rows = (data ?? []) as Row[]
  const pub = publicShape(e, g)
  const sectionsIn = new Set(pub.tabs.filter(t => t.things.length && t.key.startsWith('section:')).map(t => t.key.slice(8)))
  const mine = rows.filter(r => r.mode === 'mine')
  let tagged = { schools: new Set<number>(), wrestlers: new Set<string>() }
  const follows = new Map<string, { schools: number[]; wrestlers: string[] }>()
  if (mine.length) {
    const { data: tags } = await db.from(`${sideName(g)}_seven_things_tags`).select('kind, school_id, wrestler_id, tab_key').eq('edition_id', e.id)
    const on = new Set(pub.tabs.map(t => t.key))
    const live = (tags ?? []).filter(t => on.has(t.tab_key as string))
    tagged = { schools: new Set(live.filter(t => t.school_id != null).map(t => Number(t.school_id))), wrestlers: new Set(live.filter(t => t.wrestler_id).map(t => String(t.wrestler_id))) }
    const { data: us } = await db.from('users').select('id, primary_school_id, followed_school_ids, followed_wrestler_ids').in('id', mine.map(r => r.user_id))
    for (const u of us ?? []) follows.set(u.id as string, {
      schools: [...((u.followed_school_ids ?? []) as number[]), ...(u.primary_school_id != null ? [Number(u.primary_school_id)] : [])].map(Number),
      wrestlers: ((u.followed_wrestler_ids ?? []) as string[]).map(String),
    })
  }
  return rows.filter(r => r.mode === 'all'
    || (r.mode === 'section' && !!r.section && sectionsIn.has(r.section))
    || (r.mode === 'mine' && (() => { const f = follows.get(r.user_id); return !!f && (f.schools.some(s => tagged.schools.has(s)) || f.wrestlers.some(w => tagged.wrestlers.has(w))) })()))
}

async function emailsOf(db: SupabaseClient, ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  for (let i = 0; i < ids.length; i += 20) {
    const got = await Promise.all(ids.slice(i, i + 20).map(id => db.auth.admin.getUserById(id).then(r => [id, r.data.user?.email ?? null] as const)))
    for (const [id, em] of got) if (em) out.set(id, em)
  }
  return out
}

export async function loadEdition(db: SupabaseClient, g: Side, id: string): Promise<Edition | null> {
  const { data } = await db.from(table(g)).select('*').eq('id', id).maybeSingle()
  return (data as Edition | null) ?? null
}

const resend = () => new Resend(process.env.RESEND_API_KEY)
const headersFor = (m: EditionEmail) => (m.unsubscribe ? { 'List-Unsubscribe': `<${m.unsubscribe}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : undefined)

/** a test of one edition to one address (the admin's own) */
export async function sendTest(g: Side, e: Edition, to: string, token: string | null): Promise<void> {
  const m = editionEmail(e, g, token, { test: true })
  const { error } = await resend().emails.send({ from: FROM, to, subject: m.subject, html: m.html, text: m.text, headers: headersFor(m) })
  if (error) throw new Error(error.message)
}

/** the edition to its list: everyone it goes to who hasn't had it, 100 to a batch; each one logged */
export async function sendToList(db: SupabaseClient, g: Side, e: Edition): Promise<{ sent: number; failed: number; skipped: number }> {
  const who = await recipients(db, g, e)
  const { data: done } = await db.from(sendsTable(g)).select('user_id').eq('edition_id', e.id).eq('status', 'sent')
  const had = new Set((done ?? []).map(r => r.user_id as string))
  const todo = who.filter(r => !had.has(r.user_id))
  const emails = await emailsOf(db, todo.map(r => r.user_id))
  let sent = 0, failed = 0
  const ready = todo.filter(r => emails.has(r.user_id))
  for (let i = 0; i < ready.length; i += 100) {
    const chunk = ready.slice(i, i + 100)
    const msgs = chunk.map(r => { const m = editionEmail(e, g, r.token); return { from: FROM, to: emails.get(r.user_id)!, subject: m.subject, html: m.html, text: m.text, headers: headersFor(m) } })
    const { error } = await resend().batch.send(msgs)
    const rows = chunk.map(r => ({ edition_id: e.id, user_id: r.user_id, email: emails.get(r.user_id)!, status: error ? 'failed' : 'sent', error: error?.message ?? null, sent_at: new Date().toISOString() }))
    await db.from(sendsTable(g)).upsert(rows, { onConflict: 'edition_id,user_id' })
    if (error) failed += chunk.length; else sent += chunk.length
  }
  return { sent, failed, skipped: who.length - todo.length }
}
