'use client'
// Create (Kyle 2026-12-18: "my guys need to be able to create posts in our aesthetic, from blank slates, controlling
// text size, font, different text boxes, add stickers, things like that"; "make the social media tab just have
// everything including the photo frame"; "transparency so that they can make things look lighter"). A free-form post:
// a size, a background (one of our colors or a template), then any number of layers — text boxes, photos, stickers,
// frames, boxes and circles — each moved, sized, turned, stacked and made see-through on its own. Drawn on a canvas in
// the browser; Download gives the PNG (the Share sheet on a phone). A photo leaves the device only when a post that
// holds it is saved. The data rules live in src/lib/socialDesign.ts.
import { useCallback, useEffect, useRef, useState } from 'react'
import { LOOK_FONTS, fontStack } from '@/lib/siteLook'
import { templatesFor, wrapLines } from '@/lib/socialTemplates'
import { BUILT_IN_FRAMES, BUILT_IN_STICKERS, MAX_LAYERS, PALETTE, POST_SIZES, blankDesign, type Design, type ImageLayer, type Layer, type PostSize, type TextLayer } from '@/lib/socialDesign'

type Art = { key?: string; label: string; src: string }
type Saved = { id: string; name: string; is_template: boolean; thumb: string | null; updated_by: string | null; updated_at: string }
type Drag = { kind: 'move' | 'size' | 'turn'; id: string; sx: number; sy: number; base: Layer; moved: boolean }
const FONT_NAMES = Object.keys(LOOK_FONTS)
const MAX_PHOTO = 2000   // a big phone photo is shrunk to this first
const HANDLE = 46        // how close (canvas px) a press has to be to a handle
const uid = () => Math.random().toString(36).slice(2, 10)
const fontOf = (l: TextLayer) => `700 ${l.size}px ${fontStack(l.font) ?? 'sans-serif'}`
const rad = (deg: number) => (deg * Math.PI) / 180

// ── pictures: one loaded copy per address; a redraw is asked for when one arrives
const imgs = new Map<string, HTMLImageElement | 'loading' | 'bad'>()
function picture(src: string, onLoad: () => void): HTMLImageElement | null {
  const got = imgs.get(src)
  if (got instanceof HTMLImageElement) return got
  if (got) return null
  imgs.set(src, 'loading')
  const i = new Image()
  if (/^https?:/.test(src)) i.crossOrigin = 'anonymous'
  i.onload = () => { imgs.set(src, i); onLoad() }
  i.onerror = () => { imgs.set(src, 'bad'); onLoad() }
  i.src = src.startsWith('/') ? encodeURI(src) : src
  return null
}
const loadPicture = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const tick = () => { const g = imgs.get(src); if (g instanceof HTMLImageElement) res(g); else if (g === 'bad') rej(new Error('bad')) }; if (picture(src, tick)) tick() })

// ── a text layer's lines and height (blank lines kept)
function textLines(x: CanvasRenderingContext2D, l: TextLayer) {
  x.font = fontOf(l)
  const lines = l.text.split('\n').flatMap(p => (p.trim() ? wrapLines(x, p, l.width) : ['']))
  const lineH = l.size * 1.14
  return { lines, lineH, h: Math.max(1, lines.length) * lineH, widest: Math.max(0, ...lines.map(t => x.measureText(t).width)) }
}
/** a layer's box around its center: w × h, and (text) where its ink sits inside the wrap width */
function boxOf(x: CanvasRenderingContext2D, l: Layer): { w: number; h: number; ink: { cx: number; w: number } } {
  if (l.kind !== 'text') return { w: l.w, h: l.h, ink: { cx: 0, w: l.w } }
  const t = textLines(x, l), w = Math.max(t.widest, l.size)
  return { w: l.width, h: t.h, ink: { cx: l.align === 'left' ? -l.width / 2 + w / 2 : l.align === 'right' ? l.width / 2 - w / 2 : 0, w } }
}

function drawDesign(x: CanvasRenderingContext2D, d: Design, gender: 'M' | 'F', redraw: () => void, sel?: string | null, guides?: { v: boolean; h: boolean }) {
  const { w: W, h: H } = POST_SIZES[d.size]
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1
  x.fillStyle = d.bg.color; x.fillRect(0, 0, W, H)
  const tpl = d.bg.template ? templatesFor(gender).find(t => t.key === d.bg.template) : null
  // the tall sizes use the template's tall copy (public/social/story, /portrait — scripts/make_tall_templates.py)
  if (tpl) { const im = picture(d.size === 'square' ? tpl.src : tpl.src.replace('/social/', `/social/${d.size}/`), redraw); if (im) { const s = Math.max(W / im.width, H / im.height); x.drawImage(im, (W - im.width * s) / 2, (H - im.height * s) / 2, im.width * s, im.height * s) } }
  for (const l of d.layers) {
    x.save(); x.translate(l.x, l.y); x.rotate(rad(l.rot)); x.globalAlpha = l.opacity
    if (l.kind === 'shape') {
      x.fillStyle = l.fill
      if (l.shape === 'ellipse') { x.beginPath(); x.ellipse(0, 0, l.w / 2, l.h / 2, 0, 0, Math.PI * 2); x.fill() } else x.fillRect(-l.w / 2, -l.h / 2, l.w, l.h)
    } else if (l.kind === 'image') {
      const im = picture(l.src, redraw)
      if (im) x.drawImage(im, -l.w / 2, -l.h / 2, l.w, l.h)
      else { x.fillStyle = 'rgba(148,163,184,0.5)'; x.fillRect(-l.w / 2, -l.h / 2, l.w, l.h) }
    } else {
      const t = textLines(x, l), b = boxOf(x, l)
      if (l.box && l.text.trim()) { const pad = l.size * 0.28; x.fillStyle = l.box; x.fillRect(b.ink.cx - b.ink.w / 2 - pad, -t.h / 2 - pad * 0.6, b.ink.w + pad * 2, t.h + pad * 1.2) }
      x.textBaseline = 'middle'; x.textAlign = l.align; x.lineJoin = 'round'
      const tx = l.align === 'left' ? -l.width / 2 : l.align === 'right' ? l.width / 2 : 0
      t.lines.forEach((line, i) => {
        const ty = -t.h / 2 + t.lineH * (i + 0.5)
        if (l.outlineOn) { x.strokeStyle = l.outline; x.lineWidth = l.outlineW * 2; x.strokeText(line, tx, ty) }
        x.fillStyle = l.color; x.fillText(line, tx, ty)
      })
    }
    x.restore()
  }
  // the editor's marks (never in the download)
  if (sel !== undefined && d.size === 'story') {   // Instagram covers a story's top and bottom with its own buttons
    x.fillStyle = 'rgba(255,0,255,0.10)'; x.fillRect(0, 0, W, 250); x.fillRect(0, H - 70, W, 70)
    x.fillStyle = '#f0f'; x.fillRect(0, 249, W, 2); x.fillRect(0, H - 71, W, 2)
    x.font = '600 26px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('Instagram covers this strip', W / 2, 225); x.fillText('Keep clear', W / 2, H - 35)
  }
  if (guides?.v) { x.fillStyle = '#f0f'; x.fillRect(W / 2 - 1, 0, 2, H) }
  if (guides?.h) { x.fillStyle = '#f0f'; x.fillRect(0, H / 2 - 1, W, 2) }
  const s = sel ? d.layers.find(l => l.id === sel) : null
  if (s) {
    const b = boxOf(x, s)
    x.save(); x.translate(s.x, s.y); x.rotate(rad(s.rot)); x.globalAlpha = 1
    x.setLineDash([14, 10]); x.lineWidth = 4; x.strokeStyle = '#fff'; x.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h)
    x.lineDashOffset = 12; x.strokeStyle = '#0ea5e9'; x.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h); x.setLineDash([]); x.lineDashOffset = 0
    if (!s.lock) {
      x.fillStyle = '#0ea5e9'; x.strokeStyle = '#fff'; x.lineWidth = 4
      x.fillRect(b.w / 2 - 16, b.h / 2 - 16, 32, 32); x.strokeRect(b.w / 2 - 16, b.h / 2 - 16, 32, 32)
      x.beginPath(); x.moveTo(0, -b.h / 2); x.lineTo(0, -b.h / 2 - 60); x.strokeStyle = '#0ea5e9'; x.stroke()
      x.beginPath(); x.arc(0, -b.h / 2 - 60, 18, 0, Math.PI * 2); x.fill(); x.strokeStyle = '#fff'; x.stroke()
    }
    x.restore()
  }
}

/** one of our colors, or any other (tucked behind "other") */
function ColorPick({ value, onChange, label }: { value: string; onChange: (c: string) => void; label?: string }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {label && <span className="mr-1 text-xs text-slate-600">{label}</span>}
      {PALETTE.map(c => <button key={c} type="button" title={c} aria-label={`Color ${c}`} onClick={() => onChange(c)} className={`h-6 w-6 border ${value.toLowerCase() === c ? 'ring-2 ring-sky-500 ring-offset-1' : ''} border-slate-400`} style={{ background: c }} />)}
      <label className="ml-1 flex items-center gap-1 text-[11px] text-slate-500">other<input type="color" value={value} onChange={e => onChange(e.target.value)} className="h-6 w-7" /></label>
    </span>
  )
}

export function PostEditor({ gender }: { gender: 'M' | 'F' }) {
  const [design, setDesignState] = useState<Design>(blankDesign)
  const [sel, setSel] = useState<string | null>(null)
  const [, bump] = useState(0)
  const [note, setNoteState] = useState<{ text: string; bad: boolean } | null>(null)
  const setNote = (text: string | null, bad = true) => setNoteState(text ? { text, bad } : null)
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState('')
  const [savedId, setSavedId] = useState<string | null>(null)
  const [asTemplate, setAsTemplate] = useState(false)
  const [saved, setSaved] = useState<Saved[]>([])
  const [savedNote, setSavedNote] = useState<string | null>(null)
  const [stickers, setStickers] = useState<Art[]>([])
  const [frames, setFrames] = useState<Art[]>([])
  const [tray, setTray] = useState<'stickers' | 'frames' | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const ref = useRef(design)
  const hist = useRef<{ undo: Design[]; redo: Design[]; at: number }>({ undo: [], redo: [], at: 0 })
  const drag = useRef<Drag | null>(null)
  const pts = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ d0: number; base: Layer } | null>(null)
  const guides = useRef({ v: false, h: false })
  const redraw = useCallback(() => bump(n => n + 1), [])
  const { w: W, h: H } = POST_SIZES[design.size]

  // ── every change goes through here: `keep` = remember the old state for Undo (typing and sliders are grouped)
  const put = useCallback((f: (d: Design) => Design, keep: 'yes' | 'group' | 'no' = 'yes') => {
    const now = Date.now(), h = hist.current
    if (keep === 'yes' || (keep === 'group' && now - h.at > 800)) { h.undo.push(ref.current); if (h.undo.length > 80) h.undo.shift(); h.redo = [] }
    if (keep !== 'no') h.at = now
    ref.current = f(ref.current); setDesignState(ref.current)
  }, [])
  const undo = () => { const h = hist.current, d = h.undo.pop(); if (!d) return; h.redo.push(ref.current); ref.current = d; setDesignState(d) }
  const redo = () => { const h = hist.current, d = h.redo.pop(); if (!d) return; h.undo.push(ref.current); ref.current = d; setDesignState(d) }
  const patch = (id: string, p: Partial<TextLayer> & Partial<ImageLayer> & { fill?: string; shape?: 'rect' | 'ellipse' }, keep: 'yes' | 'group' | 'no' = 'group') =>
    put(d => ({ ...d, layers: d.layers.map(l => (l.id === id ? ({ ...l, ...p } as Layer) : l)) }), keep)
  const add = (l: Layer, where: 'top' | 'bottom' | 'frame' = 'top') => {
    if (ref.current.layers.length >= MAX_LAYERS) { setNote(`A post holds up to ${MAX_LAYERS} pieces`); return }
    put(d => {
      const ls = [...d.layers]
      const at = where === 'top' ? ls.length : where === 'bottom' ? 0 : ls.reduce((n, x, i) => (x.kind === 'shape' || (x.kind === 'image' && x.role !== 'sticker') ? i + 1 : n), 0)   // a frame: over photos and boxes, under text and stickers
      ls.splice(at, 0, l); return { ...d, layers: ls }
    })
    setSel(l.id)
  }
  const selected = design.layers.find(l => l.id === sel) ?? null

  // ── the trays and the saved posts
  const loadArt = useCallback(() => {
    fetch('/api/admin/social-frames?kind=sticker').then(r => r.json()).then(d => setStickers((d.frames ?? []).map((f: { key: string; label: string; url: string }) => ({ key: f.key, label: f.label, src: f.url })))).catch(() => {})
    fetch('/api/admin/social-frames').then(r => r.json()).then(d => setFrames((d.frames ?? []).map((f: { key: string; label: string; url: string }) => ({ key: f.key, label: f.label, src: f.url })))).catch(() => {})
  }, [])
  const loadSaved = useCallback(() => {
    fetch(`/api/admin/social-designs?gender=${gender}`).then(r => r.json()).then(d => { setSaved(d.designs ?? []); setSavedNote(d.note ?? null) }).catch(() => {})
  }, [gender])
  useEffect(() => { loadArt(); loadSaved() }, [loadArt, loadSaved])
  // a graphic sent over from From the site: the post takes its size and the graphic goes in at the back
  useEffect(() => {
    const take = (e: Event) => {
      const d = (e as CustomEvent<{ src: string; label: string; size: PostSize }>).detail, sz = POST_SIZES[d.size]
      loadPicture(d.src).then(() => {
        put(cur => ({ ...cur, size: d.size, layers: [{ id: uid(), kind: 'image', role: 'photo', src: d.src, label: d.label.slice(0, 40), x: sz.w / 2, y: sz.h / 2, rot: 0, opacity: 1, w: sz.w, h: sz.h, lock: true }, ...cur.layers.map(l => ({ ...l, x: l.x + (sz.w - POST_SIZES[cur.size].w) / 2, y: l.y + (sz.h - POST_SIZES[cur.size].h) / 2 }))] }))
        setNoteState({ text: 'The graphic is in at the back, locked. Add text and stickers over it.', bad: false })
      }).catch(() => {})
    }
    window.addEventListener('mw-social-add', take); return () => window.removeEventListener('mw-social-add', take)
  }, [put])

  // ── draw (the fonts in use are loaded first, then drawn again)
  const fontsUsed = [...new Set(design.layers.flatMap(l => (l.kind === 'text' ? [l.font] : [])))].join('|')
  useEffect(() => { Promise.all(fontsUsed.split('|').filter(Boolean).map(f => document.fonts.load(`700 40px ${fontStack(f) ?? 'sans-serif'}`))).then(redraw).catch(() => {}) }, [fontsUsed, redraw])
  useEffect(() => {
    const c = canvas.current; if (!c) return
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H }
    drawDesign(c.getContext('2d')!, design, gender, redraw, sel, guides.current)
  })

  // ── the pointer: press a piece to pick it, drag to move; the square corner sizes it, the round knob turns it
  const at = (e: React.PointerEvent) => { const r = canvas.current!.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H } }
  const local = (l: Layer, p: { x: number; y: number }) => { const dx = p.x - l.x, dy = p.y - l.y, a = rad(-l.rot); return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) } }
  const ctx = () => canvas.current!.getContext('2d')!
  function down(e: React.PointerEvent) {
    canvas.current!.setPointerCapture(e.pointerId); canvas.current!.focus({ preventScroll: true })
    const p = at(e); pts.current.set(e.pointerId, p)
    const cur = ref.current.layers.find(l => l.id === sel)
    if (pts.current.size === 2 && cur && !cur.lock) { const [a, b] = [...pts.current.values()]; pinch.current = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, base: cur }; drag.current = null; hist.current.undo.push(ref.current); hist.current.redo = []; return }
    if (cur && !cur.lock) {
      const b = boxOf(ctx(), cur), q = local(cur, p)
      const grab = Math.hypot(q.x - b.w / 2, q.y - b.h / 2) < HANDLE ? 'size' : Math.hypot(q.x, q.y + b.h / 2 + 60) < HANDLE ? 'turn' : null
      if (grab) { drag.current = { kind: grab, id: cur.id, sx: p.x, sy: p.y, base: cur, moved: false }; hist.current.undo.push(ref.current); hist.current.redo = []; return }
    }
    const hit = [...ref.current.layers].reverse().find(l => { if (l.lock) return false; const b = boxOf(ctx(), l), q = local(l, p); return Math.abs(q.x - b.ink.cx) <= b.ink.w / 2 + 8 && Math.abs(q.y) <= b.h / 2 + 8 })
    setSel(hit?.id ?? null)
    if (hit) { drag.current = { kind: 'move', id: hit.id, sx: p.x, sy: p.y, base: hit, moved: false }; hist.current.undo.push(ref.current); hist.current.redo = [] }
  }
  const scaled = (base: Layer, f: number): Partial<TextLayer> & Partial<ImageLayer> => base.kind === 'text'
    ? { size: Math.min(600, Math.max(8, Math.round(base.size * f))), width: Math.min(4000, Math.max(60, Math.round(base.width * f))) }
    : { w: Math.max(8, Math.round(base.w * f)), h: Math.max(8, Math.round(base.h * f)) }
  function move(e: React.PointerEvent) {
    if (!pts.current.has(e.pointerId)) return
    const p = at(e); pts.current.set(e.pointerId, p)
    if (pinch.current && pts.current.size >= 2) { const [a, b] = [...pts.current.values()]; patch(pinch.current.base.id, scaled(pinch.current.base, Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.d0), 'no'); return }
    const g = drag.current; if (!g) return
    g.moved = true
    const b0 = g.base
    if (g.kind === 'move') {
      let x = b0.x + p.x - g.sx, y = b0.y + p.y - g.sy
      const v = Math.abs(x - W / 2) < 12, h = Math.abs(y - H / 2) < 12   // snaps to the middle
      if (v) x = W / 2; if (h) y = H / 2
      guides.current = { v, h }; patch(g.id, { x, y }, 'no')
    } else if (g.kind === 'size') {
      if (b0.kind === 'shape') { const q = local(b0, p); patch(g.id, { w: Math.max(8, Math.round(Math.abs(q.x) * 2)), h: Math.max(8, Math.round(Math.abs(q.y) * 2)) }, 'no') }
      else patch(g.id, scaled(b0, Math.hypot(p.x - b0.x, p.y - b0.y) / (Math.hypot(g.sx - b0.x, g.sy - b0.y) || 1)), 'no')
    } else {
      let deg = (Math.atan2(p.y - b0.y, p.x - b0.x) * 180) / Math.PI + 90
      const near = Math.round(deg / 45) * 45; if (Math.abs(deg - near) < 4) deg = near   // snaps to straight and 45°
      patch(g.id, { rot: ((Math.round(deg) + 540) % 360) - 180 }, 'no')
    }
  }
  function up(e: React.PointerEvent) {
    pts.current.delete(e.pointerId)
    if (pts.current.size < 2) pinch.current = null
    if (!pts.current.size) { if (drag.current && !drag.current.moved) hist.current.undo.pop(); drag.current = null; if (guides.current.v || guides.current.h) { guides.current = { v: false, h: false }; redraw() } }
  }
  function key(e: React.KeyboardEvent) {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return }
    if (!selected) return
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(selected.id) }
    const step = e.shiftKey ? 10 : 1, d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key]
    if (d && !selected.lock) { e.preventDefault(); patch(selected.id, { x: selected.x + d[0], y: selected.y + d[1] }) }
  }

  // ── adding pieces
  // new text starts in the color that reads on the background: the template's own heading color, or navy on a light color
  const startColor = () => { const h = templatesFor(gender).find(t => t.key === design.bg.template)?.colors.heading; return h && /^#[0-9a-f]{6}$/i.test(h) ? h : ['#ffffff', '#f1f5f9', '#8cc8f2', '#2ad1f0', '#db99b0', '#f5c518'].includes(design.bg.color) ? '#0b1f3f' : '#ffffff' }
  const addText = () => add({ id: uid(), kind: 'text', x: W / 2, y: H / 2, rot: 0, opacity: 1, text: 'Your text', font: FONT_NAMES[0], size: 96, color: startColor(), align: 'center', width: Math.round(W * 0.84), outlineOn: false, outline: '#0b1f3f', outlineW: 5, box: null })
  const addShape = (shape: 'rect' | 'ellipse') => add({ id: uid(), kind: 'shape', shape, x: W / 2, y: H / 2, rot: 0, opacity: 1, w: shape === 'rect' ? Math.round(W * 0.8) : 320, h: shape === 'rect' ? 140 : 320, fill: '#d4192a' })
  async function addArt(a: Art, role: 'sticker' | 'frame') {
    try {
      const im = await loadPicture(a.src)
      const w = role === 'frame' ? W : Math.min(360, im.width), h = Math.round((w * im.height) / im.width)
      add({ id: uid(), kind: 'image', role, src: a.src, label: a.label, x: W / 2, y: H / 2, rot: 0, opacity: 1, w, h, ...(role === 'frame' ? { lock: true } : {}) }, role === 'frame' ? 'frame' : 'top')
      setTray(null)
      if (role === 'frame') setNote('The frame is on, and locked so you can press the photo under it. Pick it from the Pieces list to change it.', false)
    } catch { setNote('Could not load that picture') }
  }
  async function addPhoto(f: File | undefined) {
    if (!f) return
    setBusy(true)
    try {
      const url0 = URL.createObjectURL(f)
      const im = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url0 })
      const s = Math.min(1, MAX_PHOTO / Math.max(im.width, im.height))
      const c = document.createElement('canvas'); c.width = Math.round(im.width * s); c.height = Math.round(im.height * s)
      c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url0)
      const blob = await new Promise<Blob | null>(res => c.toBlob(res, f.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.9))
      if (!blob) throw new Error('no image')
      const src = URL.createObjectURL(blob)
      await loadPicture(src)
      const k = Math.max(W / c.width, H / c.height)   // fills the post; it goes behind everything
      add({ id: uid(), kind: 'image', role: 'photo', src, label: f.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 40) || 'Photo', x: W / 2, y: H / 2, rot: 0, opacity: 1, w: Math.round(c.width * k), h: Math.round(c.height * k) }, 'bottom')
    } catch { setNote('Could not read that photo') } finally { setBusy(false) }
  }
  async function uploadArt(f: File | undefined, kind: 'sticker' | 'frame') {
    if (!f) return
    const label = prompt(`Name for this ${kind}`, f.name.replace(/\.png$/i, '')) ?? ''
    const fd = new FormData(); fd.set('file', f); fd.set('name', label); if (kind === 'sticker') fd.set('kind', 'sticker')
    setBusy(true)
    const d = await fetch('/api/admin/social-frames', { method: 'POST', body: fd }).then(r => r.json()).catch(() => ({ error: 'Upload failed' }))
    setBusy(false)
    if (d.error) { setNote(d.error); return }
    setNote(null); loadArt()
  }
  async function removeArt(a: Art, kind: 'sticker' | 'frame') {
    if (!a.key || !confirm(`Remove the ${kind} "${a.label}" for everyone? Saved posts that use it will show a grey box.`)) return
    await fetch(`/api/admin/social-frames?key=${encodeURIComponent(a.key)}${kind === 'sticker' ? '&kind=sticker' : ''}`, { method: 'DELETE' })
    loadArt()
  }

  // ── stacking, copying, removing
  const remove = (id: string) => { put(d => ({ ...d, layers: d.layers.filter(l => l.id !== id) })); setSel(null) }
  const restack = (id: string, to: 'top' | 'up' | 'down' | 'bottom') => put(d => {
    const ls = [...d.layers], i = ls.findIndex(l => l.id === id); if (i < 0) return d
    const j = to === 'top' ? ls.length - 1 : to === 'bottom' ? 0 : Math.min(ls.length - 1, Math.max(0, i + (to === 'up' ? 1 : -1)))
    const [l] = ls.splice(i, 1); ls.splice(j, 0, l); return { ...d, layers: ls }
  })
  const copy = (l: Layer) => add({ ...l, id: uid(), x: l.x + 40, y: l.y + 40, lock: undefined })
  const setSize = (size: PostSize) => put(d => {
    const a = POST_SIZES[d.size], b = POST_SIZES[size]   // pieces keep their place relative to the middle
    return { ...d, size, layers: d.layers.map(l => ({ ...l, x: l.x + (b.w - a.w) / 2, y: l.y + (b.h - a.h) / 2 })) }
  })

  // ── the finished picture (no editor marks)
  function render(scale = 1) {
    const c = document.createElement('canvas'); c.width = W * scale; c.height = H * scale
    const x = c.getContext('2d')!
    if (scale !== 1) { const full = render(1); x.drawImage(full, 0, 0, c.width, c.height); return c }
    drawDesign(x, ref.current, gender, () => {}); return c
  }
  async function download() {
    setBusy(true)
    try {
      const blob = await new Promise<Blob | null>(res => render().toBlob(res, 'image/png'))
      if (!blob) throw new Error('no image')
      const file = new File([blob], `mat-whizzer-${(name || 'post').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'post'}.png`, { type: 'image/png' })
      // a phone: the Share sheet (save to Photos, post); a computer: the file
      if (navigator.canShare?.({ files: [file] }) && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) await navigator.share({ files: [file] }).catch(() => {})
      else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000) }
    } catch { setNote('Could not make the picture. If a sticker or frame is a grey box, remove it and try again.') } finally { setBusy(false) }
  }

  // ── saving: photos still on the device are sent up first, then the post
  async function save(asNew: boolean) {
    if (!name.trim()) { setNote('Give the post a name first'); return }
    setBusy(true); setNote(null)
    try {
      const moved = new Map<string, string>()
      for (const l of ref.current.layers) {
        if (l.kind !== 'image' || !l.src.startsWith('blob:') || moved.has(l.src)) continue
        let blob = await fetch(l.src).then(r => r.blob())
        if (blob.size > 3.8 * 1024 * 1024) { const im = await loadPicture(l.src), c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d')!.drawImage(im, 0, 0); blob = (await new Promise<Blob | null>(res => c.toBlob(res, 'image/jpeg', 0.85))) ?? blob }
        const fd = new FormData(); fd.set('file', new File([blob], blob.type === 'image/png' ? 'photo.png' : 'photo.jpg', { type: blob.type }))
        const d = await fetch('/api/admin/social-designs/photo', { method: 'POST', body: fd }).then(r => r.json())
        if (d.error) throw new Error(d.error)
        const im = imgs.get(l.src); if (im) imgs.set(d.url, im)
        moved.set(l.src, d.url)
      }
      if (moved.size) put(d => ({ ...d, layers: d.layers.map(l => (l.kind === 'image' && moved.has(l.src) ? { ...l, src: moved.get(l.src)! } : l)) }), 'no')
      const thumb = render(240 / W).toDataURL('image/jpeg', 0.7)
      const d = await fetch('/api/admin/social-designs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gender, id: asNew ? null : savedId, name, is_template: asTemplate, design: ref.current, thumb }) }).then(r => r.json())
      if (d.error) throw new Error(d.error)
      setSavedId(d.id); setNote('Saved', false); loadSaved()
    } catch (e) { setNote(e instanceof Error ? e.message : 'Could not save') } finally { setBusy(false) }
  }
  async function open(s: Saved) {
    if (ref.current.layers.length && !confirm(`Open "${s.name}"? What's on the canvas now is replaced (Undo brings it back).`)) return
    const d = await fetch(`/api/admin/social-designs?id=${s.id}`).then(r => r.json()).catch(() => ({ error: 'Could not open it' }))
    if (d.error) { setNote(d.error); return }
    put(() => d.design.design as Design); setSel(null)
    // a starting point opens as a new post; a saved post opens as itself
    if (s.is_template) { setSavedId(null); setName(''); setAsTemplate(false) } else { setSavedId(s.id); setName(s.name); setAsTemplate(false) }
    setNote(s.is_template ? `Started from "${s.name}". Name it and Save to keep your version.` : null, false)
  }
  async function removeSaved(s: Saved) {
    if (!confirm(`Delete "${s.name}"${s.is_template ? ' (a starting point for everyone)' : ''}? This can't be undone.`)) return
    await fetch(`/api/admin/social-designs?id=${s.id}`, { method: 'DELETE' })
    if (savedId === s.id) setSavedId(null)
    loadSaved()
  }
  const startBlank = () => { if (ref.current.layers.length && !confirm('Start a blank post? What\'s on the canvas now is cleared (Undo brings it back).')) return; put(() => ({ ...blankDesign(), size: ref.current.size })); setSel(null); setSavedId(null); setName(''); setAsTemplate(false); setNote(null) }

  const input = 'border border-slate-300 bg-white px-2 py-1.5 text-sm'
  const btn = 'border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-semibold text-slate-800 hover:border-slate-900 disabled:opacity-40'
  const head = 'text-xs font-bold uppercase tracking-wide text-slate-500'
  const nameOf = (l: Layer) => (l.kind === 'text' ? `Text: ${l.text.replace(/\s+/g, ' ').slice(0, 24) || '(empty)'}` : l.kind === 'shape' ? (l.shape === 'rect' ? 'Box' : 'Circle') : `${l.role === 'photo' ? 'Photo' : l.role === 'frame' ? 'Frame' : 'Sticker'}: ${l.label}`)
  const templates = templatesFor(gender)
  const trayItems: Art[] = tray === 'stickers' ? [...BUILT_IN_STICKERS, ...stickers] : tray === 'frames' ? [...BUILT_IN_FRAMES[gender], ...frames] : []
  const slider = (label: string, value: number, min: number, max: number, on: (n: number) => void, step = 1, show?: string) => (
    <label className="flex items-center gap-2 text-xs text-slate-600"><span className="w-20 shrink-0">{label}</span><input type="range" min={min} max={max} step={step} value={value} onChange={e => on(Number(e.target.value))} className="min-w-0 flex-1" /><span className="w-12 text-right font-mono">{show ?? value}</span></label>
  )

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,560px)_minmax(0,1fr)]">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={addText} className={btn}>+ Text</button>
          <label className={`${btn} cursor-pointer`}>+ Photo<input type="file" accept="image/*" className="hidden" onChange={e => { addPhoto(e.target.files?.[0]); e.target.value = '' }} /></label>
          <button onClick={() => setTray(t => (t === 'stickers' ? null : 'stickers'))} className={`${btn} ${tray === 'stickers' ? 'border-slate-900 bg-slate-100' : ''}`}>Stickers</button>
          <button onClick={() => setTray(t => (t === 'frames' ? null : 'frames'))} className={`${btn} ${tray === 'frames' ? 'border-slate-900 bg-slate-100' : ''}`}>Frames</button>
          <button onClick={() => addShape('rect')} className={btn}>+ Box</button>
          <button onClick={() => addShape('ellipse')} className={btn}>+ Circle</button>
          <span className="ml-auto flex gap-1">
            <button onClick={undo} disabled={!hist.current.undo.length} className={btn} title="Undo">↶ Undo</button>
            <button onClick={redo} disabled={!hist.current.redo.length} className={btn} title="Redo">↷</button>
          </span>
        </div>
        {tray && (
          <div className="border border-slate-300 bg-slate-50 p-2">
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
              {trayItems.map(a => (
                <div key={a.src} className="relative">
                  <button onClick={() => addArt(a, tray === 'frames' ? 'frame' : 'sticker')} title={a.label} className="flex aspect-square w-full items-center justify-center border border-slate-300 bg-slate-400 p-1 hover:border-slate-900">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={a.src.startsWith('/') ? encodeURI(a.src) : a.src} alt={a.label} className="max-h-full max-w-full object-contain" />
                  </button>
                  {a.key && <button onClick={() => removeArt(a, tray === 'frames' ? 'frame' : 'sticker')} title="Remove for everyone" className="absolute right-0 top-0 bg-white px-1 text-xs leading-4 text-slate-500 hover:text-red-600">×</button>}
                  <p className="truncate text-[10px] text-slate-500">{a.label}</p>
                </div>
              ))}
            </div>
            <label className="mt-2 inline-block cursor-pointer text-xs text-slate-600 underline">Upload a {tray === 'frames' ? 'frame (a PNG with a see-through opening)' : 'sticker (a PNG)'}<input type="file" accept="image/png" className="hidden" onChange={e => { uploadArt(e.target.files?.[0], tray === 'frames' ? 'frame' : 'sticker'); e.target.value = '' }} /></label>
          </div>
        )}
        <div style={{ width: `min(100%, calc(74vh * ${W} / ${H}))` }}>
          <canvas ref={canvas} tabIndex={0} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}
            className="block w-full border border-slate-300 bg-slate-100 outline-none" style={{ touchAction: 'none', aspectRatio: `${W} / ${H}` }} />
        </div>
        {design.size === 'story' && <p className="text-xs text-fuchsia-700">The pink strip at the top is where Instagram puts its own buttons on a story; the thin one at the bottom is a small buffer. They are not in the download; keep words and logos between them.</p>}
        <p className="text-xs text-slate-500">Press a piece to pick it, drag to move it (it catches on the middle). The square corner sizes it, the round knob turns it. Two fingers size it on a phone.</p>
      </div>

      <div className="min-w-0 space-y-4">
        <section className="space-y-2">
          <p className={head}>Post</p>
          <div className="flex flex-wrap items-center gap-2">
            <select value={design.size} onChange={e => setSize(e.target.value as PostSize)} className={input}>{Object.entries(POST_SIZES).map(([k, v]) => <option key={k} value={k}>{v.label} {v.w}×{v.h}</option>)}</select>
            <select value={design.bg.template ?? ''} onChange={e => put(d => ({ ...d, bg: { ...d.bg, template: e.target.value || null } }))} className={input}>
              <option value="">No template (a color)</option>
              {templates.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
          </div>
          <ColorPick label="Background" value={design.bg.color} onChange={c => put(d => ({ ...d, bg: { ...d.bg, color: c } }), 'group')} />
        </section>

        {selected ? (
          <section className="space-y-2 border border-sky-300 bg-sky-50/40 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <p className={head}>{nameOf(selected)}</p>
              <span className="ml-auto flex flex-wrap gap-1">
                <button onClick={() => copy(selected)} className={btn}>Copy</button>
                <button onClick={() => patch(selected.id, { lock: !selected.lock }, 'yes')} className={btn}>{selected.lock ? 'Unlock' : 'Lock'}</button>
                <button onClick={() => remove(selected.id)} className={`${btn} text-red-700`}>Delete</button>
              </span>
            </div>
            {selected.kind === 'text' && <>
              <textarea value={selected.text} onChange={e => patch(selected.id, { text: e.target.value })} rows={3} placeholder="Type here (Enter starts a new line)" className={`${input} w-full resize-y`} />
              <div className="flex flex-wrap items-center gap-2">
                <select value={selected.font} onChange={e => patch(selected.id, { font: e.target.value }, 'yes')} className={input}>{FONT_NAMES.map(n => <option key={n}>{n}</option>)}</select>
                <span className="flex">{(['left', 'center', 'right'] as const).map(a => <button key={a} onClick={() => patch(selected.id, { align: a }, 'yes')} className={`${btn} ${selected.align === a ? 'border-slate-900 bg-slate-100' : ''}`}>{a[0].toUpperCase() + a.slice(1)}</button>)}</span>
              </div>
              {slider('Text size', selected.size, 12, 400, n => patch(selected.id, { size: n }))}
              {slider('Box width', selected.width, 100, W * 1.2, n => patch(selected.id, { width: n }))}
              <ColorPick label="Color" value={selected.color} onChange={c => patch(selected.id, { color: c })} />
              <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={selected.outlineOn} onChange={e => patch(selected.id, { outlineOn: e.target.checked }, 'yes')} />Outline around the letters</label>
              {selected.outlineOn && <><ColorPick label="Outline" value={selected.outline} onChange={c => patch(selected.id, { outline: c })} />{slider('Outline width', selected.outlineW, 1, 24, n => patch(selected.id, { outlineW: n }))}</>}
              <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={!!selected.box} onChange={e => patch(selected.id, { box: e.target.checked ? '#0b1f3f' : null }, 'yes')} />Color bar behind the words</label>
              {selected.box && <ColorPick label="Bar" value={selected.box} onChange={c => patch(selected.id, { box: c })} />}
            </>}
            {selected.kind === 'image' && <>
              {slider('Size', Math.round(selected.w), 20, W * 3, n => patch(selected.id, { w: n, h: Math.round((n * selected.h) / selected.w) }))}
              <div className="flex flex-wrap gap-1">
                <button onClick={() => { const k = Math.max(W / selected.w, H / selected.h); patch(selected.id, { w: Math.round(selected.w * k), h: Math.round(selected.h * k), x: W / 2, y: H / 2, rot: 0 }, 'yes') }} className={btn}>Fill the post</button>
                <button onClick={() => { const k = Math.min(W / selected.w, H / selected.h); patch(selected.id, { w: Math.round(selected.w * k), h: Math.round(selected.h * k), x: W / 2, y: H / 2, rot: 0 }, 'yes') }} className={btn}>Fit inside</button>
              </div>
            </>}
            {selected.kind === 'shape' && <>
              {slider('Width', Math.round(selected.w), 4, W * 1.5, n => patch(selected.id, { w: n }))}
              {slider('Height', Math.round(selected.h), 4, H * 1.5, n => patch(selected.id, { h: n }))}
              <ColorPick label="Color" value={selected.fill} onChange={c => patch(selected.id, { fill: c })} />
            </>}
            {slider('See-through', Math.round((1 - selected.opacity) * 100), 0, 95, n => patch(selected.id, { opacity: 1 - n / 100 }), 5, `${Math.round((1 - selected.opacity) * 100)}%`)}
            {slider('Turn', selected.rot, -180, 180, n => patch(selected.id, { rot: n }), 1, `${selected.rot}°`)}
            <div className="flex flex-wrap gap-1">
              <button onClick={() => patch(selected.id, { x: W / 2 }, 'yes')} className={btn}>Center ↔</button>
              <button onClick={() => patch(selected.id, { y: H / 2 }, 'yes')} className={btn}>Center ↕</button>
              <button onClick={() => restack(selected.id, 'top')} className={btn}>To front</button>
              <button onClick={() => restack(selected.id, 'up')} className={btn}>Forward</button>
              <button onClick={() => restack(selected.id, 'down')} className={btn}>Back</button>
              <button onClick={() => restack(selected.id, 'bottom')} className={btn}>To back</button>
            </div>
          </section>
        ) : <p className="border border-dashed border-slate-300 p-3 text-sm text-slate-500">{design.layers.length ? 'Press a piece on the post, or pick one from the list below, to change it.' : 'A blank post. Add text, a photo, a sticker, a frame or a box with the buttons above the post.'}</p>}

        {design.layers.length > 0 && (
          <section className="space-y-1">
            <p className={head}>Pieces (front first)</p>
            {[...design.layers].reverse().map(l => (
              <button key={l.id} onClick={() => setSel(l.id)} className={`flex w-full items-center gap-2 border px-2 py-1 text-left text-sm ${l.id === sel ? 'border-sky-500 bg-sky-50' : 'border-slate-200 bg-white hover:border-slate-400'}`}>
                <span className="min-w-0 flex-1 truncate">{nameOf(l)}</span>
                {l.opacity < 1 && <span className="text-[10px] text-slate-500">{Math.round((1 - l.opacity) * 100)}% see-through</span>}
                {l.lock && <span className="text-[10px] font-semibold uppercase text-slate-500">locked</span>}
              </button>
            ))}
          </section>
        )}

        <section className="space-y-2">
          <p className={head}>Finish</p>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={download} disabled={busy} className="bg-[#d4192a] px-4 py-2 text-sm font-bold text-white disabled:opacity-40">Download</button>
            <button onClick={startBlank} className={btn}>New blank post</button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input value={name} onChange={e => setName(e.target.value)} placeholder="Name to save it under" maxLength={80} className={`${input} min-w-0 flex-1`} />
            <button onClick={() => save(false)} disabled={busy} className={btn}>{savedId ? 'Save' : 'Save post'}</button>
            {savedId && <button onClick={() => save(true)} disabled={busy} className={btn}>Save as a new one</button>}
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={asTemplate} onChange={e => setAsTemplate(e.target.checked)} />Save it as a starting point every admin can begin from</label>
          {note && <p className={`text-xs ${note.bad ? 'text-red-600' : 'text-slate-600'}`}>{note.text}</p>}
        </section>

        <section className="space-y-2">
          <p className={head}>Saved</p>
          {savedNote && <p className="text-xs text-amber-700">{savedNote}</p>}
          {!savedNote && !saved.length && <p className="text-xs text-slate-500">Nothing saved yet.</p>}
          {([['Starting points', true], ['Saved posts', false]] as const).map(([title, tpl]) => saved.some(s => s.is_template === tpl) && (
            <div key={title}>
              <p className="mb-1 text-xs font-semibold text-slate-700">{title}</p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {saved.filter(s => s.is_template === tpl).map(s => (
                  <div key={s.id} className="relative">
                    <button onClick={() => open(s)} className={`block w-full border bg-slate-100 ${s.id === savedId ? 'border-sky-500' : 'border-slate-300 hover:border-slate-900'}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {s.thumb ? <img src={s.thumb} alt={s.name} className="block w-full" /> : <span className="block aspect-square" />}
                    </button>
                    <button onClick={() => removeSaved(s)} title="Delete" className="absolute right-0 top-0 bg-white px-1 text-xs leading-4 text-slate-500 hover:text-red-600">×</button>
                    <p className="truncate text-[11px] text-slate-600">{s.name}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </section>
      </div>
    </div>
  )
}
