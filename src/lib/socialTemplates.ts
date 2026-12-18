// The social media templates (Kyle 2026-12-06 / 12-08), 1080×1080 PNGs in public/social/. Each one: its side (boys,
// girls, or either — boys and girls templates never mixed), where it's used (every tab, or only the 7 Things tab), the
// open space for text (clear of the bottom MAT WHIZZER bar and the Jersey badge), and the colors that read on it. A photo
// background (brick wall, mat) gets a panel behind the text so it reads.
// Each has a tall copy for Social Media → Create: public/social/story/ (1080×1920) and public/social/portrait/ (1080×1350),
// made by scripts/make_tall_templates.py — rerun it after adding or changing a template here.
// The first four keep the ranking layout they were set up with (the title block beside the frame's Jersey logo).
export type SocialColors = { kicker: string; heading: string; date: string; name: string; sub: string; square: string; num: string; rule: string; line: string; panel?: string }
export type RankBox = { left: number; right: number; titleLeft: number; titleRight: number; titleTop: number; rowsTop: number; rowsBottom: number }
export type SocialTemplate = {
  key: string; label: string; src: string
  gender: 'M' | 'F' | 'both'
  use: 'all' | 'seven'                       // 'seven': the 7 Things tab only
  area: { left: number; right: number; top: number; bottom: number }   // the open space
  rank?: RankBox                              // a hand-set ranking layout (the original four)
  colors: SocialColors
  rankPanel?: false                           // the ranking graphics leave the panel off (the mats, Kyle 2026-12-08)
}

const RED = '#d4192a', NAVY = '#0b1f3f', POWDER = '#8cc8f2'
// on a dark field (navy, slate): white type, red squares
const ON_NAVY: SocialColors = { kicker: RED, heading: '#ffffff', date: 'rgba(255,255,255,0.7)', name: '#ffffff', sub: 'rgba(255,255,255,0.7)', square: RED, num: '#ffffff', rule: RED, line: 'rgba(255,255,255,0.12)' }
// on crimson: white type, navy squares, light-blue line
const ON_CRIMSON: SocialColors = { kicker: POWDER, heading: '#ffffff', date: 'rgba(255,255,255,0.8)', name: '#ffffff', sub: 'rgba(255,255,255,0.8)', square: NAVY, num: '#ffffff', rule: NAVY, line: 'rgba(255,255,255,0.18)' }
// on white: navy type, navy squares, red line
const ON_WHITE: SocialColors = { kicker: RED, heading: NAVY, date: 'rgba(11,31,63,0.7)', name: NAVY, sub: 'rgba(11,31,63,0.7)', square: NAVY, num: '#ffffff', rule: RED, line: 'rgba(11,31,63,0.14)' }
// on a photo: the text on a dark panel
const ON_BRICK: SocialColors = { ...ON_NAVY, panel: 'rgba(11,23,41,0.86)' }
// the mats: navy type straight on the mat, no box (Kyle 2026-12-08: "the mat images can permanently lose the white box")
const ON_MAT: SocialColors = { ...ON_WHITE }

// open spaces (the bar starts near y 905; a badge takes ~250px in its corner)
const BAR = 868
const FULL = { left: 70, right: 1010, top: 70, bottom: BAR }
const BADGE_TR = { left: 70, right: 1010, top: 300, bottom: BAR }      // badge top right: start under it
const BADGE_TL = { left: 70, right: 1010, top: 300, bottom: BAR }      // badge top left
const BADGE_BR = { left: 70, right: 1010, top: 70, bottom: 780 }       // badge bottom right: stop above it

// the 7 Things templates' open space: under the header band, above the hat / badge
const SEVEN = { left: 70, right: 1010, top: 290, bottom: 770 }

const LEGACY_1: RankBox = { left: 200, right: 950, titleLeft: 255, titleRight: 955, titleTop: 128, rowsTop: 326, rowsBottom: 905 }
const LEGACY_2: RankBox = { left: 250, right: 1000, titleLeft: 80, titleRight: 800, titleTop: 48, rowsTop: 262, rowsBottom: 888 }
const LEGACY_LIGHT: SocialColors = { kicker: '#ffffff', heading: NAVY, date: 'rgba(11,31,63,0.75)', name: NAVY, sub: 'rgba(11,31,63,0.75)', square: NAVY, num: '#ffffff', rule: NAVY, line: 'rgba(11,31,63,0.15)' }
const LEGACY_GIRLS: SocialColors = { kicker: POWDER, heading: '#ffffff', date: 'rgba(255,255,255,0.8)', name: '#ffffff', sub: 'rgba(255,255,255,0.8)', square: NAVY, num: '#ffffff', rule: NAVY, line: 'rgba(255,255,255,0.18)' }

export const SOCIAL_TEMPLATES: SocialTemplate[] = [
  // the original four (2026-12-06 / 12-07)
  { key: 'template-1', label: 'Template 1', src: '/social/template-1.png', gender: 'M', use: 'all', area: { left: 200, right: 950, top: 128, bottom: 880 }, rank: LEGACY_1, colors: { ...ON_NAVY, date: 'rgba(255,255,255,0.65)', sub: 'rgba(255,255,255,0.65)', line: 'rgba(255,255,255,0.10)' } },
  { key: 'template-2', label: 'Template 2', src: '/social/template-2.png', gender: 'M', use: 'all', area: { left: 80, right: 1000, top: 48, bottom: 880 }, rank: LEGACY_2, colors: LEGACY_LIGHT },
  { key: 'girls-template-1', label: 'Template 1', src: '/social/girls-template-1.png', gender: 'F', use: 'all', area: { left: 200, right: 950, top: 128, bottom: 880 }, rank: LEGACY_1, colors: LEGACY_GIRLS },
  { key: 'girls-template-2', label: 'Template 2', src: '/social/girls-template-2.png', gender: 'F', use: 'all', area: { left: 80, right: 1000, top: 48, bottom: 880 }, rank: LEGACY_2, colors: LEGACY_GIRLS },
  // 2026-12-08: the new templates
  { key: 'boys-generic', label: 'Generic (white)', src: '/social/boys-generic.png', gender: 'M', use: 'all', area: FULL, colors: ON_WHITE },
  { key: 'girls-generic', label: 'Generic (white)', src: '/social/girls-generic.png', gender: 'F', use: 'all', area: FULL, colors: ON_WHITE },
  { key: 'boys-trivia', label: 'Trivia', src: '/social/boys-trivia.png', gender: 'M', use: 'all', area: BADGE_TL, colors: ON_NAVY },
  { key: 'girls-trivia', label: 'Trivia', src: '/social/girls-trivia.png', gender: 'F', use: 'all', area: BADGE_TL, colors: ON_CRIMSON },
  { key: 'boys-brick', label: 'Brick wall', src: '/social/boys-brick.png', gender: 'M', use: 'all', area: BADGE_TR, colors: ON_BRICK },
  { key: 'girls-brick', label: 'Brick wall', src: '/social/girls-brick.png', gender: 'F', use: 'all', area: BADGE_TR, colors: ON_BRICK },
  { key: 'boys-mat-1', label: 'Mat 1', src: '/social/boys-mat-1.png', gender: 'M', use: 'all', area: BADGE_TR, colors: ON_MAT },
  { key: 'girls-mat-1', label: 'Mat 1', src: '/social/girls-mat-1.png', gender: 'F', use: 'all', area: BADGE_TR, colors: ON_MAT },
  { key: 'boys-mat-2', label: 'Mat 2', src: '/social/boys-mat-2.png', gender: 'M', use: 'all', area: BADGE_BR, colors: ON_MAT },
  { key: 'girls-mat-2', label: 'Mat 2', src: '/social/girls-mat-2.png', gender: 'F', use: 'all', area: BADGE_BR, colors: ON_MAT },
  { key: 'generic-1', label: 'Generic 1 (crimson)', src: '/social/generic-1.png', gender: 'both', use: 'all', area: BADGE_BR, colors: ON_CRIMSON },
  { key: 'generic-2', label: 'Generic 2 (navy)', src: '/social/generic-2.png', gender: 'both', use: 'all', area: BADGE_BR, colors: ON_NAVY },
  { key: 'generic-3', label: 'Generic 3 (white, crimson bar)', src: '/social/generic-3.png', gender: 'both', use: 'all', area: BADGE_BR, colors: ON_WHITE },
  { key: 'generic-4', label: 'Generic 4 (white, navy bar)', src: '/social/generic-4.png', gender: 'both', use: 'all', area: BADGE_BR, colors: ON_WHITE },
  { key: 'generic-5', label: 'Generic 5 (navy, crimson hat)', src: '/social/generic-5.png', gender: 'both', use: 'all', area: BADGE_BR, colors: ON_NAVY },
  { key: 'generic-6', label: 'Generic 6 (crimson, navy hat)', src: '/social/generic-6.png', gender: 'both', use: 'all', area: BADGE_BR, colors: ON_CRIMSON },
  // 2026-12-08: the MAT WHIZZER bar across the top, the badge bottom right — the open space between them
  { key: 'generic-7', label: 'Generic 7 (crimson, bar on top)', src: '/social/generic-7.png', gender: 'both', use: 'all', area: { left: 70, right: 1010, top: 205, bottom: 710 }, colors: ON_CRIMSON },
  // the 7 Things tab only: the 7 THINGS / FROM YESTERDAY header (a navy band) across the top, a hat or the badge bottom right
  { key: 'seven-things-1', label: '7 Things 1 (navy, hat)', src: '/social/seven-things-1.png', gender: 'both', use: 'seven', area: SEVEN, colors: ON_NAVY },
  { key: 'seven-things-2', label: '7 Things 2 (navy, badge)', src: '/social/seven-things-2.png', gender: 'both', use: 'seven', area: SEVEN, colors: ON_NAVY },
  // 2026-12-08: the same layout in white and crimson (the navy header band stays: the date and number box sit in it)
  { key: 'seven-things-3', label: '7 Things 3 (white, badge)', src: '/social/seven-things-3.png', gender: 'both', use: 'seven', area: SEVEN, colors: ON_WHITE },
  { key: 'seven-things-4', label: '7 Things 4 (white, hat)', src: '/social/seven-things-4.png', gender: 'both', use: 'seven', area: SEVEN, colors: ON_WHITE },
  { key: 'seven-things-5', label: '7 Things 5 (crimson, hat)', src: '/social/seven-things-5.png', gender: 'both', use: 'seven', area: SEVEN, colors: ON_CRIMSON },
  { key: 'seven-things-6', label: '7 Things 6 (crimson, badge)', src: '/social/seven-things-6.png', gender: 'both', use: 'seven', area: SEVEN, colors: ON_CRIMSON },
]

/** a side's templates for a tab — its own and the either-side ones; the 7 Things ones only on the 7 Things tab */
export const templatesFor = (g: 'M' | 'F', use: 'all' | 'seven' = 'all') =>
  SOCIAL_TEMPLATES.filter(t => (t.gender === g || t.gender === 'both') && t.use === use)

/** a ranking layout for any template: its hand-set one, else from its open space (title on top, seven rows below) */
export function rankBox(t: SocialTemplate): RankBox {
  if (t.rank) return t.rank
  const a = t.area
  return { left: a.left + 20, right: a.right - 20, titleLeft: a.left, titleRight: a.right, titleTop: a.top, rowsTop: a.top + 205, rowsBottom: a.bottom }
}

// the fonts Kyle can set on the Daily Challenge graphic (Kyle 2026-12-08: "the standard option the aesthetic tool was giving
// - no stencil stuff"): the Aesthetic Tool's list without the stencil and stencil-style faces; '' = the site's font
export const PLAIN_FONTS = ['Oswald', 'Bebas Neue', 'Barlow Condensed', 'Archivo Black', 'Roboto Condensed'] as const

// ── drawing helpers shared by the tabs ──
export const SOCIAL_SIZE = 1080
export const loadImage = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = rej; i.src = src })

/** the text broken into lines that fit `max` wide at the font */
export function wrapLines(x: CanvasRenderingContext2D, text: string, max: number): string[] {
  const out: string[] = []
  for (const para of text.split(/\n+/)) {
    let line = ''
    for (const w of para.split(/\s+/).filter(Boolean)) {
      const t = line ? `${line} ${w}` : w
      if (x.measureText(t).width <= max || !line) line = t
      else { out.push(line); line = w }
    }
    if (line) out.push(line)
  }
  return out
}

/** the largest font size (from `px` down) at which the text wraps into `maxLines` lines inside `max` × `height` */
export function fitWrapped(x: CanvasRenderingContext2D, text: string, font: (px: number) => string, px: number, max: number, height: number, lineHeight = 1.18, min = 22): { size: number; lines: string[] } {
  for (let p = px; p >= min; p -= 2) {
    x.font = font(p)
    const lines = wrapLines(x, text, max)
    if (lines.length * p * lineHeight <= height) return { size: p, lines }
  }
  x.font = font(min)
  return { size: min, lines: wrapLines(x, text, max) }
}

/** a rounded panel (photo templates) */
export function panel(x: CanvasRenderingContext2D, color: string, l: number, t: number, w: number, h: number, r = 18) {
  x.fillStyle = color
  x.beginPath(); x.moveTo(l + r, t); x.arcTo(l + w, t, l + w, t + h, r); x.arcTo(l + w, t + h, l, t + h, r); x.arcTo(l, t + h, l, t, r); x.arcTo(l, t, l + w, t, r); x.closePath(); x.fill()
}

/** save the canvas as a PNG */
export function downloadCanvas(c: HTMLCanvasElement, name: string) {
  const a = document.createElement('a')
  a.href = c.toDataURL('image/png')
  a.download = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.png`
  a.click()
}
