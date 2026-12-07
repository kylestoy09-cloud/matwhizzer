'use client'
// Social graphics (Kyle 2026-12-06: "load a blank template and my social media guy can go in, select a ranking list,
// and generate a social media image using the template and the updated rankings ... just show the top 7 ... start in the
// aesthetic tool"). The template (1080×1080, public/social/) is drawn on a canvas; over its open space go the list's
// title and its top 7 in the site's look — red numbered squares, white names, grey second lines, school logos on team
// lists — then Download saves the PNG. Data: the public rankings feed (/api/rankings/insight), the newest published week
// or the preseason edition. Once the look is approved it moves to the Articles menu.
import { useEffect, useRef, useState } from 'react'
import { createSupabaseBrowser } from '@/lib/supabase/client'
import { LOOK_FONTS, fontStack } from '@/lib/siteLook'

const RED = '#d4192a'
const SIZE = 1080
// the open space inside the template's red frame (Graphic Template.png): left of x 975, below the Jersey logo's height
// for the rows, and above the notch at the bottom right where the MAT WHIZZER logo sits
// the title block is centred in the space right of the Jersey logo; the list starts further in so the names sit nearer
// the middle (Kyle 2026-12-06)
const BOX = { left: 200, right: 950, titleLeft: 255, titleRight: 955, titleTop: 128, rowsTop: 326, rowsBottom: 905 }
// each template: its open space and its colors (Kyle 2026-12-06: a second template). Template 2 is a light salmon field
// with blue corners top right and bottom left and the logo bar along the bottom: navy text and number squares read on
// it, and the list sits clear of the bottom-left corner
type Box = typeof BOX
type Colors = { kicker: string; heading: string; date: string; name: string; sub: string; square: string; num: string; rule: string; line: string }
const DARK: Colors = { kicker: RED, heading: '#ffffff', date: 'rgba(255,255,255,0.65)', name: '#ffffff', sub: 'rgba(255,255,255,0.65)', square: RED, num: '#ffffff', rule: RED, line: 'rgba(255,255,255,0.10)' }
const NAVY = '#0b1f3f'
const LIGHT: Colors = { kicker: '#ffffff', heading: NAVY, date: 'rgba(11,31,63,0.75)', name: NAVY, sub: 'rgba(11,31,63,0.75)', square: NAVY, num: '#ffffff', rule: NAVY, line: 'rgba(11,31,63,0.15)' }
// the girls' templates (Kyle 2026-12-07: "girl themed graphic templates"): the same layouts on a crimson field with a navy
// frame (1) and a pink field with crimson corners (2) — red squares would vanish there, so navy squares, white text
const BOX2 = { left: 250, right: 1000, titleLeft: 80, titleRight: 800, titleTop: 48, rowsTop: 262, rowsBottom: 888 }
// the Whiz Rank line light blue (Kyle 2026-12-07)
const GIRLS: Colors = { kicker: '#8cc8f2', heading: '#ffffff', date: 'rgba(255,255,255,0.8)', name: '#ffffff', sub: 'rgba(255,255,255,0.8)', square: NAVY, num: '#ffffff', rule: NAVY, line: 'rgba(255,255,255,0.18)' }
export const SOCIAL_TEMPLATES: { key: string; label: string; src: string; box: Box; colors: Colors; gender: 'M' | 'F' }[] = [
  { key: 'template-1', label: 'Template 1', src: '/social/template-1.png', box: BOX, colors: DARK, gender: 'M' },
  { key: 'template-2', label: 'Template 2', src: '/social/template-2.png', box: BOX2, colors: LIGHT, gender: 'M' },
  { key: 'girls-template-1', label: 'Template 1', src: '/social/girls-template-1.png', box: BOX, colors: GIRLS, gender: 'F' },
  { key: 'girls-template-2', label: 'Template 2', src: '/social/girls-template-2.png', box: BOX2, colors: GIRLS, gender: 'F' },
]
/** a side's templates — boys and girls never mixed */
export const templatesFor = (g: 'M' | 'F') => SOCIAL_TEMPLATES.filter(t => t.gender === g)

type Line = { key: string; title: string; sub?: string | null }
type Meta = { weeks: { id: number; week_number: number; week_date: string }[]; lists: { team: string[]; individual: Record<string, string[]>; weights: number[]; preseasonTeams: string[] }; preseason: { id: number; published: boolean } | null }

// a font for each part (Kyle 2026-12-06: "i need to control different fonts"); '' = the site's
type Part = 'kicker' | 'heading' | 'date' | 'name' | 'sub'
const PARTS: [Part, string][] = [['kicker', 'Whiz Rank line'], ['heading', 'Title'], ['date', 'Date'], ['name', 'Name'], ['sub', 'School / grade']]

// fonts: saved with the look (the Aesthetic tool's Save), so a set stays
// locked: the Articles → Social Media page — the saved fonts, no font picks (the look is set here, in the Aesthetic Tool)
export function SocialGraphicLab({ bodyFont, titleFont, fonts, setFonts, locked = false, gender0 = 'M' }: { bodyFont: string; titleFont?: string; fonts: Record<Part, string>; setFonts?: (f: (prev: Record<Part, string>) => Record<Part, string>) => void; locked?: boolean; gender0?: 'M' | 'F' }) {
  const fontOf = (p: Part) => fontStack(fonts[p]) ?? (p === 'heading' ? titleFont ?? bodyFont : bodyFont)
  const [gender, setGender] = useState<'M' | 'F'>(gender0)
  const [meta, setMeta] = useState<Meta | null>(null)
  const [edition, setEdition] = useState<string>('')          // 'pre' or a week id
  const [kind, setKind] = useState<'team' | 'individual'>('team')
  const [list, setList] = useState('State')
  const [wt, setWt] = useState(0)
  const [template, setTemplate] = useState(templatesFor(gender0)[0].key)
  // the side's template in the picked slot (switching side keeps Template 1 ↔ Template 1)
  const tplKey = (() => { const mine = templatesFor(gender); if (mine.some(x => x.key === template)) return template; const slot = SOCIAL_TEMPLATES.find(x => x.key === template)?.label; return (mine.find(x => x.label === slot) ?? mine[0]).key })()
  const [lines, setLines] = useState<Line[] | null>(null)
  // each school's logo in the circle its profile uses (Kyle 2026-12-06: "the circles for the logos needs to match the school
  // profile"): the school's header background (src/components/SchoolHeader.tsx), lifted by a 10% white tint, logo inset
  const [logos, setLogos] = useState<Map<string, { img: HTMLImageElement; bg: string }>>(new Map())
  const [err, setErr] = useState<string | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    setMeta(null); setLines(null)
    fetch(`/api/rankings/insight?gender=${gender}&mode=meta`).then(r => r.json()).then((m: Meta) => {
      setMeta(m)
      const newest = m.weeks[m.weeks.length - 1]
      setEdition(newest ? String(newest.id) : m.preseason?.published ? 'pre' : '')
    }).catch(() => setErr('Could not load the lists'))
  }, [gender])

  const teamLists = meta ? (edition === 'pre' ? meta.lists.preseasonTeams : meta.lists.team) : []
  const indLists = meta ? (edition === 'pre' ? ['State', ...meta.lists.individual.Section] : Object.values(meta.lists.individual).flat()) : []
  const options = kind === 'team' ? teamLists : indLists
  useEffect(() => { if (options.length && !options.includes(list)) setList(options[0]) }, [options.join('|')])   // eslint-disable-line react-hooks/exhaustive-deps

  // the list's top 7
  useEffect(() => {
    if (!edition || !options.includes(list)) return
    setLines(null); setErr(null)
    const q = edition === 'pre'
      ? `mode=preseason&main=${kind === 'team' ? 'teams' : 'individuals'}&list=${encodeURIComponent(list)}&wt=${kind === 'team' ? 0 : wt}`
      : `mode=season&week=${edition}&kind=${kind}&list=${encodeURIComponent(list)}&wt=${kind === 'team' ? 0 : wt}`
    fetch(`/api/rankings/insight?gender=${gender}&${q}`).then(r => r.json()).then(d => {
      if (d.error) throw new Error(d.error)
      setLines(((d.lines ?? []) as Line[]).slice(0, 7))
    }).catch(e => { setErr(e instanceof Error ? e.message : 'Could not load the list'); setLines([]) })
  }, [gender, edition, kind, list, wt, options.join('|')])   // eslint-disable-line react-hooks/exhaustive-deps

  // team lists: each school's logo (keys are school ids)
  useEffect(() => {
    if (kind !== 'team' || !lines?.length) { setLogos(new Map()); return }
    const ids = lines.map(l => Number(l.key)).filter(Boolean)
    createSupabaseBrowser().from('schools').select('id, logo_url, header_background, color_secondary').in('id', ids).then(async ({ data }) => {
      const m = new Map<string, { img: HTMLImageElement; bg: string }>()
      await Promise.all((data ?? []).filter(s => s.logo_url).map(s => new Promise<void>(res => {
        const img = new Image(); img.crossOrigin = 'anonymous'
        const bg = [s.header_background, s.color_secondary].find(c => typeof c === 'string' && /^#?[0-9a-f]{6}$/i.test(c.trim())) as string | undefined
        img.onload = () => { m.set(String(s.id), { img, bg: bg ? (bg.trim().startsWith('#') ? bg.trim() : `#${bg.trim()}`) : '#ffffff' }); res() }; img.onerror = () => res()
        img.src = s.logo_url as string
      })))
      setLogos(m)
    })
  }, [kind, lines])

  const week = meta?.weeks.find(w => String(w.id) === edition)
  const heading = kind === 'team' ? `${list === 'State' ? 'State' : list} Team Rankings` : `${list} · ${wt ? `${wt} lbs` : 'Pound for Pound'}`
  const kicker = `${gender === 'F' ? 'Girls' : 'Boys'} Whiz Rank · ${edition === 'pre' ? 'Preseason' : week ? `Week ${week.week_number}` : ''}`
  const dateText = week ? new Date(`${week.week_date}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : ''

  // draw
  useEffect(() => {
    const c = canvas.current
    if (!c || !lines) return
    let stop = false
    ;(async () => {
      const tpl = templatesFor(gender).find(t => t.key === tplKey) ?? templatesFor(gender)[0]
      const bg = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = tpl.src })
      const title = titleFont ?? bodyFont
      const F = { kicker: fontOf('kicker'), heading: fontOf('heading'), date: fontOf('date'), name: fontOf('name'), sub: fontOf('sub') }
      await Promise.all([...Object.values(F).flatMap(f => [document.fonts.load(`400 30px ${f}`), document.fonts.load(`700 30px ${f}`), document.fonts.load(`800 30px ${f}`)]), document.fonts.load(`700 40px ${title}`)]).catch(() => {})
      if (stop) return
      const x = c.getContext('2d')!
      x.clearRect(0, 0, SIZE, SIZE)
      x.drawImage(bg, 0, 0, SIZE, SIZE)
      x.textBaseline = 'alphabetic'
      // title block, right of the Jersey logo
      const fit = (text: string, font: (px: number) => string, px: number, max: number) => { let p = px; do { x.font = font(p); if (x.measureText(text).width <= max) break; p -= 2 } while (p > 18); return p }
      const B = tpl.box, C = tpl.colors
      const tw = B.titleRight - B.titleLeft, mid = (B.titleLeft + B.titleRight) / 2
      x.textAlign = 'center'
      x.fillStyle = C.kicker
      fit(kicker.toUpperCase(), p => `800 ${p}px ${F.kicker}`, 36, tw)   // bigger (Kyle 2026-12-06)
      x.fillText(kicker.toUpperCase(), mid, B.titleTop + 34)
      x.fillStyle = C.heading
      fit(heading.toUpperCase(), p => `700 ${p}px ${F.heading}`, 64, tw)
      x.fillText(heading.toUpperCase(), mid, B.titleTop + 108)
      if (dateText) { x.fillStyle = C.date; x.font = `500 32px ${F.date}`; x.fillText(dateText, mid, B.titleTop + 156) }
      x.textAlign = 'left'
      // a thin red rule under the title, centred
      x.fillStyle = C.rule; x.fillRect(mid - 150, B.titleTop + 176, 300, 4)
      // the top 7
      const rowH = (B.rowsBottom - B.rowsTop) / 7
      lines.forEach((l, i) => {
        const y = B.rowsTop + i * rowH, sq = Math.min(64, rowH - 16), cy = y + rowH / 2
        x.fillStyle = C.square; x.fillRect(B.left, cy - sq / 2, sq, sq)
        x.fillStyle = C.num; x.font = `700 ${Math.round(sq * 0.55)}px ${title}`; x.textAlign = 'center'
        x.fillText(String(i + 1), B.left + sq / 2, cy + sq * 0.2); x.textAlign = 'left'
        let tx = B.left + sq + 24
        const lg = logos.get(l.key)
        if (lg) {
          // the profile's circle: header background + 10% white, the logo inside it
          const ls = sq, cx = tx + ls / 2, inner = ls * 0.79, logo = lg.img, r = Math.min(inner / logo.width, inner / logo.height)
          x.fillStyle = lg.bg; x.beginPath(); x.arc(cx, cy, ls / 2, 0, Math.PI * 2); x.fill()
          x.fillStyle = 'rgba(255,255,255,0.10)'; x.beginPath(); x.arc(cx, cy, ls / 2, 0, Math.PI * 2); x.fill()
          x.drawImage(logo, cx - (logo.width * r) / 2, cy - (logo.height * r) / 2, logo.width * r, logo.height * r)
          tx += ls + 18
        }
        const max = B.right - tx
        x.fillStyle = C.name
        const p = fit(l.title, q => `700 ${q}px ${F.name}`, 38, max)
        if (l.sub) {
          x.fillText(l.title, tx, cy - 2)
          x.fillStyle = C.sub; fit(l.sub, q => `400 ${q}px ${F.sub}`, 24, max); x.fillText(l.sub, tx, cy + 28)
        } else x.fillText(l.title, tx, cy + p * 0.35)
        // a faint line between rows
        if (i < 6) { x.fillStyle = C.line; x.fillRect(B.left, y + rowH - 1, B.right - B.left, 1) }
      })
      if (!lines.length) { x.fillStyle = C.name; x.font = `500 30px ${bodyFont}`; x.fillText('No one ranked on this list yet.', B.left, B.rowsTop + 60) }
    })()
    return () => { stop = true }
  }, [lines, logos, tplKey, heading, kicker, dateText, bodyFont, titleFont, fonts])   // eslint-disable-line react-hooks/exhaustive-deps

  function download() {
    const c = canvas.current
    if (!c) return
    try {
      const a = document.createElement('a')
      a.href = c.toDataURL('image/png')
      a.download = `${gender === 'F' ? 'girls' : 'boys'}-${heading.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${edition === 'pre' ? 'preseason' : `week-${week?.week_number ?? ''}`}.png`
      a.click()
    } catch { setErr('Could not save the image (a logo blocked it) — try again') }
  }

  const sel = 'border border-slate-300 bg-white px-2 py-1 text-sm'
  return (
    <div className="space-y-3 border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <select value={gender} onChange={e => setGender(e.target.value as 'M' | 'F')} className={sel}><option value="M">Boys</option><option value="F">Girls</option></select>
        <select value={edition} onChange={e => setEdition(e.target.value)} className={sel}>
          {meta?.preseason?.published && <option value="pre">Preseason</option>}
          {[...(meta?.weeks ?? [])].reverse().map(w => <option key={w.id} value={w.id}>Week {w.week_number} · {w.week_date}</option>)}
        </select>
        <select value={kind} onChange={e => setKind(e.target.value as 'team' | 'individual')} className={sel}><option value="team">Team rankings</option><option value="individual">Individual rankings</option></select>
        <select value={list} onChange={e => setList(e.target.value)} className={sel}>{options.map(o => <option key={o}>{o}</option>)}</select>
        {kind === 'individual' && <select value={wt} onChange={e => setWt(Number(e.target.value))} className={sel}>{(meta?.lists.weights ?? [0]).map(w => <option key={w} value={w}>{w ? `${w} lbs` : 'Pound for Pound'}</option>)}</select>}
        <select value={tplKey} onChange={e => setTemplate(e.target.value)} className={sel}>{templatesFor(gender).map(t => <option key={t.key} value={t.key}>{t.label}</option>)}</select>
        <button onClick={download} disabled={!lines} className="ml-auto bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">Download PNG</button>
      </div>
      {!locked && setFonts && <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
        {PARTS.map(([k, l]) => (
          <label key={k} className="flex items-center gap-1">{l}
            <select value={fonts[k]} onChange={e => setFonts?.(f => ({ ...f, [k]: e.target.value }))} className={sel}>
              <option value="">Site font</option>
              {Object.keys(LOOK_FONTS).map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        ))}
      </div>}
      {err && <p className="text-xs text-red-600">{err}</p>}
      <canvas ref={canvas} width={SIZE} height={SIZE} className="block w-full max-w-[640px] border border-slate-200" />
      <p className="text-xs text-slate-500">1080 × 1080 (Instagram / Facebook square). The newest published rankings; the top 7.</p>
    </div>
  )
}
