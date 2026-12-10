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
import { SOCIAL_SIZE, SOCIAL_TEMPLATES, panel, rankBox, templatesFor } from '@/lib/socialTemplates'

// the templates (and their open space and colors) are in src/lib/socialTemplates.ts (Kyle 2026-12-08: every template in
// the social media folder is an option on every tab; the 7 Things ones only on the 7 Things tab)
const SIZE = SOCIAL_SIZE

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
  // each template's Rankings layout: how far the header block and the list are moved from its set layout (Kyle 2026-12-08:
  // "let me move to the correct spot for the header and rankings list") — saved per template for everyone
  type Off = { dx: number; dy: number }
  type Layout = { title: Off; rows: Off; scale?: number }   // scale: the list's size, 1 = as set
  const ZERO: Layout = { title: { dx: 0, dy: 0 }, rows: { dx: 0, dy: 0 }, scale: 1 }
  const [layouts, setLayouts] = useState<Record<string, Layout>>({})
  const [editing, setEditing] = useState<Layout | null>(null)
  // where the header's words and the list's rows were last drawn — tight boxes for dragging (Kyle 2026-12-08: "it needs
  // to be tight on the words in the header")
  type Box = { x: number; y: number; w: number; h: number }
  const titleRect = useRef<Box | null>(null), rowsRect = useRef<Box | null>(null)
  const dragL = useRef<{ what: 'title' | 'rows'; px: number; py: number; o: Off } | null>(null)
  useEffect(() => {
    fetch('/api/admin/social-placements').then(r => r.json()).then(j => {
      if (j.error) return
      setLayouts(Object.fromEntries(Object.entries(j.placements as Record<string, { placement: { rank?: Layout } }>).filter(([, v]) => v.placement?.rank).map(([k, v]) => [k, v.placement.rank!])))
    }).catch(() => {})
  }, [])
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
      const B0 = rankBox(tpl), C = tpl.colors
      const L = editing ?? layouts[tpl.key] ?? ZERO
      const B = { ...B0, titleLeft: B0.titleLeft + L.title.dx, titleRight: B0.titleRight + L.title.dx, titleTop: B0.titleTop + L.title.dy,
        left: B0.left + L.rows.dx, right: B0.right + L.rows.dx, rowsTop: B0.rowsTop + L.rows.dy, rowsBottom: B0.rowsTop + L.rows.dy + (B0.rowsBottom - B0.rowsTop) * (L.scale ?? 1) }
      const K = L.scale ?? 1   // the list's size (Kyle 2026-12-08: "make the list a little bigger")
      // a photo template (brick, mat): the title and rows on a panel so they read
      const tw = B.titleRight - B.titleLeft, mid = (B.titleLeft + B.titleRight) / 2
      // the header's words measured first, so its box (and a photo template's panel) hugs them
      const kp = fit(kicker.toUpperCase(), p => `800 ${p}px ${F.kicker}`, 36, tw), kw = x.measureText(kicker.toUpperCase()).width   // bigger (Kyle 2026-12-06)
      const hp = fit(heading.toUpperCase(), p => `700 ${p}px ${F.heading}`, 64, tw), hw = x.measureText(heading.toUpperCase()).width
      x.font = `500 32px ${F.date}`; const dw = dateText ? x.measureText(dateText).width : 0
      const hW = Math.max(kw, hw, dw, 300), hTop = B.titleTop + 34 - kp * 0.8
      titleRect.current = { x: mid - hW / 2, y: hTop, w: hW, h: B.titleTop + 180 - hTop }
      rowsRect.current = { x: B.left, y: B.rowsTop, w: B.right - B.left, h: B.rowsBottom - B.rowsTop }
      // a photo template (brick): the header and the list each on their own panel, so they move apart
      if (C.panel && tpl.rankPanel !== false) {
        const T = titleRect.current, R = rowsRect.current
        panel(x, C.panel, T.x - 20, T.y - 16, T.w + 40, T.h + 28)
        panel(x, C.panel, R.x - 20, R.y - 12, R.w + 40, R.h + 24)
      }
      x.textAlign = 'center'
      x.fillStyle = C.kicker; x.font = `800 ${kp}px ${F.kicker}`
      x.fillText(kicker.toUpperCase(), mid, B.titleTop + 34)
      x.fillStyle = C.heading; x.font = `700 ${hp}px ${F.heading}`
      x.fillText(heading.toUpperCase(), mid, B.titleTop + 108)
      if (dateText) { x.fillStyle = C.date; x.font = `500 32px ${F.date}`; x.fillText(dateText, mid, B.titleTop + 156) }
      x.textAlign = 'left'
      // a thin red rule under the title, centred
      x.fillStyle = C.rule; x.fillRect(mid - 150, B.titleTop + 176, 300, 4)
      // the top 7
      const rowH = (B.rowsBottom - B.rowsTop) / 7
      lines.forEach((l, i) => {
        const y = B.rowsTop + i * rowH, sq = Math.min(64 * K, rowH - 16), cy = y + rowH / 2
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
        const p = fit(l.title, q => `700 ${q}px ${F.name}`, Math.round(38 * K), max)
        if (l.sub) {
          x.fillText(l.title, tx, cy - 2 * K)
          x.fillStyle = C.sub; fit(l.sub, q => `400 ${q}px ${F.sub}`, Math.round(24 * K), max); x.fillText(l.sub, tx, cy + 28 * K)
        } else x.fillText(l.title, tx, cy + p * 0.35)
        // a faint line between rows
        if (i < 6) { x.fillStyle = C.line; x.fillRect(B.left, y + rowH - 1, B.right - B.left, 1) }
      })
      if (!lines.length) { x.fillStyle = C.name; x.font = `500 30px ${bodyFont}`; x.fillText('No one ranked on this list yet.', B.left, B.rowsTop + 60) }
      // while adjusting: outline the two blocks that can be dragged
      if (editing) {
        x.save(); x.setLineDash([10, 8]); x.lineWidth = 3; x.strokeStyle = '#facc15'
        for (const R of [titleRect.current, rowsRect.current]) if (R) x.strokeRect(R.x - 6, R.y - 6, R.w + 12, R.h + 12)
        x.restore()
      }
    })()
    return () => { stop = true }
  }, [lines, logos, tplKey, heading, kicker, dateText, bodyFont, titleFont, fonts, layouts, editing])   // eslint-disable-line react-hooks/exhaustive-deps

  // dragging the header block or the list while adjusting (the canvas is shown smaller than 1080: points scaled back up)
  const at = (e: React.PointerEvent<HTMLCanvasElement>) => { const r = e.currentTarget.getBoundingClientRect(); return { px: (e.clientX - r.left) * (SIZE / r.width), py: (e.clientY - r.top) * (SIZE / r.height) } }
  const curTpl = () => templatesFor(gender).find(t => t.key === tplKey) ?? templatesFor(gender)[0]
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!editing) return
    const { px, py } = at(e), L = editing
    const hit = (R: Box | null) => !!R && px >= R.x - 6 && px <= R.x + R.w + 6 && py >= R.y - 6 && py <= R.y + R.h + 6
    const inTitle = hit(titleRect.current), inRows = hit(rowsRect.current)
    if (!inTitle && !inRows) return
    const what = inTitle ? 'title' : 'rows'
    dragL.current = { what, px, py, o: L[what] }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragL.current; if (!d || !editing) return
    const { px, py } = at(e)
    setEditing(E => (E ? { ...E, [d.what]: { dx: Math.round(d.o.dx + px - d.px), dy: Math.round(d.o.dy + py - d.py) } } : E))
  }
  const onUp = () => { dragL.current = null }
  const saveLayout = async () => {
    if (!editing) return
    const key = curTpl().key
    const r = await fetch('/api/admin/social-placements', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ template: key, rank: editing }) }).then(x => x.json()).catch(e => ({ error: String(e) }))
    if (r.error) { setErr(r.error); return }
    setLayouts(m => ({ ...m, [key]: editing })); setEditing(null)
  }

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
        <button onClick={download} disabled={!lines || !!editing} title={editing ? "Save or cancel the layout first" : undefined} className="ml-auto bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">Download PNG</button>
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
      {locked && (
        <div className={`flex flex-wrap items-center gap-2 text-sm ${editing ? 'border border-amber-300 bg-amber-50 px-3 py-2' : ''}`}>
          {editing ? <>
            <span className="font-semibold text-amber-900">Drag the header and the list to where they belong on this template</span>
            <label className="flex items-center gap-1 text-xs text-slate-700">List size <input type="range" min={0.6} max={2} step={0.05} value={editing.scale ?? 1} onChange={e => setEditing({ ...editing, scale: Number(e.target.value) })} /> {Math.round((editing.scale ?? 1) * 100)}%</label>
            <button onClick={() => setEditing({ ...ZERO })} className="text-xs text-slate-600 underline">back to the start</button>
            <button onClick={() => setEditing(null)} className="ml-auto border border-slate-300 bg-white px-3 py-1 text-xs font-semibold">Cancel</button>
            <button onClick={saveLayout} className="border border-blue-700 bg-blue-600 px-3 py-1 text-xs font-semibold text-white">Save layout</button>
          </> : <button onClick={() => setEditing(layouts[curTpl().key] ?? { ...ZERO })} className="border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50">Adjust layout</button>}
        </div>
      )}
      <canvas ref={canvas} width={SIZE} height={SIZE} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        className={`block w-full max-w-[640px] touch-none border border-slate-200 ${editing ? 'cursor-move' : ''}`} />
      <p className="text-xs text-slate-500">1080 × 1080 (Instagram / Facebook square). The newest published rankings; the top 7.</p>
    </div>
  )
}
