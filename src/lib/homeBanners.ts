// Home Page Banner (Kyle 2026-12-09): the bars across the top of the home page — "little ads for reasons to sign up or
// check out the h2h", built like the Daily Challenge winner bar (a bold lead, the rest of the line, a link, its colors).
// Boys and girls each have their own; the live ones take turns, one per visit. Client-safe (no server imports).

export type Audience = 'all' | 'signed_out' | 'signed_in'
export type HomeBanner = {
  id: string; name: string; lead: string | null; body: string | null; link_text: string | null; link_href: string | null
  bg_color: string; border_color: string; text_color: string; audience: Audience; active: boolean; sort_order: number
  starts_on: string | null; ends_on: string | null; updated_at?: string; updated_by?: string | null
}
/** what a visitor's page needs */
export type LiveBanner = Pick<HomeBanner, 'id' | 'lead' | 'body' | 'link_text' | 'link_href' | 'bg_color' | 'border_color' | 'text_color' | 'audience'>

// the site's bar colors to start from: the two Daily Challenge winner bars, navy, the girls' rose, powder blue
export const BANNER_PRESETS: { label: string; bg: string; border: string; text: string }[] = [
  { label: 'Challenge red', bg: '#d4192a', border: '#a3111f', text: '#ffffff' },
  { label: 'Draw blue', bg: '#0080c6', border: '#005f94', text: '#ffffff' },
  { label: 'Navy', bg: '#16284A', border: '#0b1f3f', text: '#ffffff' },
  { label: 'Girls rose', bg: '#881337', border: '#6b0f2b', text: '#ffffff' },
  { label: 'Powder blue', bg: '#8cc8f2', border: '#5fa9dc', text: '#0b1f3f' },
  { label: 'Gold', bg: '#fde047', border: '#eab308', text: '#0f172a' },
]
export const AUDIENCE_LABEL: Record<Audience, string> = { all: 'Everyone', signed_out: 'Signed-out visitors (sign-up ads)', signed_in: 'Signed-in fans' }

export const HEX = /^#[0-9a-f]{6}$/i
/** a link the bar may carry: a page on the site ("/h2h") or a web address */
export function cleanHref(h: unknown): string | null | undefined {
  const s = String(h ?? '').trim()
  if (!s) return null
  if (s.startsWith('/') && !s.startsWith('//')) return s
  try { const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : undefined } catch { return undefined }
}
/** live today (Eastern): switched on and inside its days */
export const liveOn = (b: Pick<HomeBanner, 'active' | 'starts_on' | 'ends_on'>, day: string) => b.active && (!b.starts_on || b.starts_on <= day) && (!b.ends_on || b.ends_on >= day)
