'use client'
// Social Media → About (Kyle 2026-12-10: "give me a new social media graphic for our whizzer about page. make it so that i
// can make 4 different graphics, 1 for each paragraph of the about. use the standard image templates"). The Mat Whizzer
// About text (site_content about_matwhizzer, as /about shows it), one paragraph per graphic: pick 1–4, edit the words if
// you like (this graphic only, the About page is unchanged), pick a standard template, Download PNG. Bold words stay bold.
// Over the first paragraph only, centered: "About Whizzer" in white, no number (Kyle 2026-12-10: "the red header you made
// is bad so remove and don't number them" … "only the first slide gets the title - the other get nothing"); navy on the
// white templates, where white wouldn't show. A font to pick ("give me a font selection option as well"); all four
// paragraphs at one size, the largest at which every one of them fits, and each can be dragged around the graphic
// ("make all four paragraphs the same font size but let me move the paragraph around the screen").
import { useEffect, useRef, useState } from 'react'
import { SOCIAL_SIZE as SIZE, downloadCanvas, loadImage, panel, templatesFor } from '@/lib/socialTemplates'
import { LOOK_FONTS, fontStack } from '@/lib/siteLook'

// where the words may start on templates whose "Wrestle like you're from Jersey" badge sits in the top left, inside the
// open space (Kyle 2026-12-10, Template 1: "it needs to be lower than the word jersey"): measured, the badge ends at y 246
const START: Record<string, number> = { 'template-1': 280, 'girls-template-1': 280 }

type Word = { w: string; b: boolean; glue?: boolean }   // glue: no space before it ("**Hamerick**)")
/** "**Mat Whizzer** is …" → words, each bold or not */
const words = (md: string): Word[] => {
  const out: Word[] = []
  let prevEndsSpace = true
  md.split(/(\*\*[^*]+\*\*)/).forEach(part => {
    if (!part) return
    const b = /^\*\*[^*]+\*\*$/.test(part), body = b ? part.slice(2, -2) : part
    body.split(/\s+/).filter(Boolean).forEach((w, i) => out.push({ w, b, ...(i === 0 && out.length && !prevEndsSpace && !/^\s/.test(body) ? { glue: true } : {}) }))
    prevEndsSpace = /\s$/.test(body)
  })
  return out
}
/** wrap mixed bold / plain words into lines no wider than max */
function wrap(x: CanvasRenderingContext2D, ws: Word[], font: (b: boolean) => string, max: number): Word[][] {
  const lines: Word[][] = []; let line: Word[] = []; let width = 0
  x.font = font(false); const space = x.measureText(' ').width
  for (const w of ws) {
    x.font = font(w.b); const ww = x.measureText(w.w).width
    const gap = line.length && !w.glue ? space : 0
    if (line.length && !w.glue && width + gap + ww > max) { lines.push(line); line = []; width = 0 }
    width += (line.length && !w.glue ? space : 0) + ww; line.push(w)
  }
  if (line.length) lines.push(line)
  return lines
}

export function AboutGraphic({ gender0, about, bodyFont, titleFont }: { gender0: 'M' | 'F'; about: string; bodyFont: string; titleFont?: string }) {
  const paras = about.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean)
  const [gender, setGender] = useState<'M' | 'F'>(gender0)
  const [n, setN] = useState(0)
  // each paragraph's words (edits kept per paragraph, this tool only) and where it was dragged to
  const [texts, setTexts] = useState<string[]>(paras)
  const [nudges, setNudges] = useState<{ dx: number; dy: number }[]>(paras.map(() => ({ dx: 0, dy: 0 })))
  const text = texts[n] ?? ''
  const nudge = nudges[n] ?? { dx: 0, dy: 0 }
  const setText = (v: string) => setTexts(ts => ts.map((x, i) => (i === n ? v : x)))
  const setNudge = (v: { dx: number; dy: number }) => setNudges(ns => ns.map((x, i) => (i === n ? v : x)))
  const [font, setFont] = useState('')   // '' = the site's body font
  const templates = templatesFor(gender)
  const [tpl, setTpl] = useState(templates[0]?.key ?? '')
  const t = templates.find(x => x.key === tpl) ?? templates[0]
  const [err, setErr] = useState<string | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const block = useRef<{ x: number; y: number; w: number; h: number } | null>(null)
  const drag = useRef<{ px: number; py: number; dx: number; dy: number } | null>(null)

  useEffect(() => {
    const c = canvas.current
    if (!c || !t) return
    let stop = false
    ;(async () => {
      const bg = await loadImage(t.src)
      const face = fontStack(font) ?? bodyFont
      const head = font ? face : titleFont ?? bodyFont
      await Promise.all([document.fonts.load(`800 40px ${head}`), document.fonts.load(`500 30px ${face}`), document.fonts.load(`800 30px ${face}`)]).catch(() => {})
      if (stop) return
      const x = c.getContext('2d')!
      const A = t.area, C = t.colors
      x.clearRect(0, 0, SIZE, SIZE); x.drawImage(bg, 0, 0, SIZE, SIZE)
      x.textBaseline = 'alphabetic'; x.textAlign = 'left'
      const pad = C.panel ? 28 : 0
      const L = A.left + pad, W = A.right - A.left - pad * 2
      const kickSize = 44, top = Math.max(A.top, START[t.key] ?? 0) + pad
      // every paragraph starts where the first one's words start (under the title), so the four line up
      const bodyTop = top + kickSize + 26, bottom = A.bottom - pad
      const fontAt = (p: number) => (b: boolean) => `${b ? 800 : 500} ${p}px ${face}`
      // one size for all four: the largest at which each of them fits
      let size = 60
      for (; size > 20; size -= 1) if (texts.every(tx => wrap(x, words(tx), fontAt(size), W).length * size * 1.28 <= bottom - bodyTop)) break
      const lines = wrap(x, words(text), fontAt(size), W)
      const dx = nudge.dx, dy = nudge.dy
      const titled = n === 0
      const blockTop = (titled ? top : bodyTop) + dy, blockBottom = bodyTop + lines.length * size * 1.28 + dy
      if (C.panel) panel(x, C.panel, A.left + dx, blockTop - pad, A.right - A.left, blockBottom + pad - (blockTop - pad))
      if (titled) {
        x.fillStyle = C.heading; x.font = `800 ${kickSize}px ${head}`; x.textAlign = 'center'
        x.fillText('About Whizzer', L + W / 2 + dx, top + kickSize * 0.85 + dy)
        x.textAlign = 'left'
      }
      let widest = 0
      lines.forEach((line, i) => {
        let cx = L + dx
        const y = bodyTop + size * 0.9 + i * size * 1.28 + dy
        line.forEach((w, j) => {
          if (j && !w.glue) { x.font = fontAt(size)(false); cx += x.measureText(' ').width }
          x.font = fontAt(size)(w.b); x.fillStyle = w.b ? C.heading : C.name
          x.fillText(w.w, cx, y); cx += x.measureText(w.w).width
        })
        widest = Math.max(widest, cx - (L + dx))
      })
      block.current = { x: L + dx, y: blockTop, w: Math.max(widest, titled ? W : 0), h: blockBottom - blockTop }
    })().catch(e => setErr(String(e)))
    return () => { stop = true }
  }, [t, text, texts, n, nudge, font, bodyFont, titleFont])

  const at = (e: React.PointerEvent<HTMLCanvasElement>) => { const r = e.currentTarget.getBoundingClientRect(); return { px: (e.clientX - r.left) * (SIZE / r.width), py: (e.clientY - r.top) * (SIZE / r.height) } }
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const R = block.current; if (!R) return
    const { px, py } = at(e)
    if (px < R.x - 10 || px > R.x + R.w + 10 || py < R.y - 10 || py > R.y + R.h + 10) return
    drag.current = { px, py, dx: nudge.dx, dy: nudge.dy }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current; if (!d) return
    const { px, py } = at(e)
    setNudge({ dx: Math.round(d.dx + px - d.px), dy: Math.round(d.dy + py - d.py) })
  }
  const onUp = () => { drag.current = null }

  const sel = 'border border-slate-300 bg-white px-2 py-1 text-sm'
  if (!paras.length) return <p className="text-sm text-slate-500">The About page has no Mat Whizzer text yet.</p>
  return (
    <div className="space-y-3 border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex">{paras.map((_, i) => (
          <button key={i} onClick={() => setN(i)} className={`border px-3 py-1 text-sm font-semibold ${i === n ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700'}`}>Paragraph {i + 1}</button>
        ))}</div>
        <select value={gender} onChange={e => { setGender(e.target.value as 'M' | 'F'); setTpl('') }} className={sel}><option value="M">Boys templates</option><option value="F">Girls templates</option></select>
        <select value={t?.key} onChange={e => setTpl(e.target.value)} className={sel}>{templates.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}</select>
        <select value={font} onChange={e => setFont(e.target.value)} className={sel} title="Font">
          <option value="">Font: site font</option>
          {Object.keys(LOOK_FONTS).map(f => <option key={f} value={f} style={{ fontFamily: `'${f}'` }}>{f}</option>)}
        </select>
        <button onClick={() => canvas.current && downloadCanvas(canvas.current, `about-mat-whizzer-${n + 1}-of-${paras.length}`)} className="ml-auto bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white">Download PNG</button>
      </div>
      <textarea value={text} onChange={e => setText(e.target.value)} rows={5} className="w-full border border-slate-300 p-2 text-sm" />
      <p className="text-xs text-slate-500">Edit the words for this graphic (the About page doesn&apos;t change). <b>**Bold**</b> words stay bold. <button onClick={() => setText(paras[n] ?? '')} className="underline">Back to the About text</button></p>
      {err && <p className="text-xs text-red-600">{err}</p>}
      <canvas ref={canvas} width={SIZE} height={SIZE} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        className="block w-full max-w-[640px] cursor-move touch-none border border-slate-200" />
      <p className="text-xs text-slate-500">Drag the paragraph to move it on this graphic{nudge.dx || nudge.dy ? <> · <button onClick={() => setNudge({ dx: 0, dy: 0 })} className="underline">put it back</button></> : null}. All four paragraphs use the same size. 1080 × 1080.</p>
    </div>
  )
}
