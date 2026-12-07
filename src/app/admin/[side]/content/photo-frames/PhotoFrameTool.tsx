'use client'
// Photo Frames (Kyle 2026-12-06: "a tool where we can import images, and the tool places them inside frames i have and
// will be creating. i want to be able to put images in the frame and then put headlines on the image ... ideally on
// mobile"; drag the text; "an outline color ... sometimes no single color works on multicolor images"; download only).
// A frame is a PNG with a see-through opening; the photo is drawn behind it. Drag the photo to place it, pinch / scroll /
// the slider to zoom; drag each line of text; each line has its font, size, color and outline. Everything happens in the
// browser: the photo never leaves the device. Download = the phone's Share sheet (save to Photos, post) or a PNG file.
import { useCallback, useEffect, useRef, useState } from 'react'
import { LOOK_FONTS, fontStack } from '@/lib/siteLook'
import { useAdminGender } from '@/components/admin/AdminGenderContext'

type Frame = { key: string; label: string; url: string; builtIn?: boolean }
// each side's own frame (Kyle 2026-12-07: the girls frame); uploaded frames are shared
const BUILT_IN: Record<'M' | 'F', Frame[]> = {
  M: [{ key: 'frame-1', label: 'Frame 1', url: '/social/frames/frame-1.png', builtIn: true }],
  F: [{ key: 'girls-frame-1', label: 'Frame 1', url: '/social/frames/girls-frame-1.png', builtIn: true }],
}
// outlineOn: the outline can be turned off; a line break in the text starts a new line (Kyle 2026-12-06: "make the
// headline two lines and should be able to turn outline on and off")
type Layer = { id: 'head' | 'sub'; label: string; text: string; font: string; size: number; color: string; outline: string; outlineW: number; outlineOn: boolean; x: number; y: number }
const FONT_NAMES = Object.keys(LOOK_FONTS)
const MAX_PHOTO = 2400   // big phone photos are shrunk to this first

const load = (src: string, cors = false) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); if (cors) i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = rej; i.src = src })

export function PhotoFrameTool() {
  const { gender } = useAdminGender()
  const [frames, setFrames] = useState<Frame[]>(BUILT_IN[gender])
  const [note, setNote] = useState<string | null>(null)
  const [frameKey, setFrameKey] = useState(BUILT_IN[gender][0].key)
  const [frameImg, setFrameImg] = useState<HTMLImageElement | null>(null)
  const [photo, setPhoto] = useState<HTMLImageElement | HTMLCanvasElement | null>(null)
  const [view, setView] = useState({ zoom: 1, dx: 0, dy: 0 })   // the photo: zoom over "fills the frame", offset in frame px
  const [layers, setLayers] = useState<Layer[]>([
    { id: 'head', label: 'Headline', text: '', font: FONT_NAMES[0], size: 84, color: '#ffffff', outline: '#0b1f3f', outlineW: 5, outlineOn: true, x: 0.5, y: 0.78 },
    { id: 'sub', label: 'Second line', text: '', font: FONT_NAMES[0], size: 44, color: '#ffffff', outline: '#0b1f3f', outlineW: 4, outlineOn: true, x: 0.5, y: 0.87 },
  ])
  const [busy, setBusy] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const boxes = useRef<Record<string, { x0: number; y0: number; x1: number; y1: number }>>({})

  // frames: the built-in ones, then the uploaded ones
  const loadFrames = useCallback(() => {
    fetch('/api/admin/social-frames').then(r => r.json()).then(d => { setFrames([...BUILT_IN[gender], ...(d.frames ?? [])]); setNote(d.note ?? null) }).catch(() => {})
    setFrameKey(k => (k.startsWith('frame-') || k.startsWith('girls-frame-') ? BUILT_IN[gender][0].key : k))
  }, [gender])
  useEffect(() => { loadFrames() }, [loadFrames])
  const frame = frames.find(f => f.key === frameKey) ?? frames[0]
  useEffect(() => { setFrameImg(null); load(frame.url, !frame.builtIn).then(setFrameImg).catch(() => setNote('Could not load that frame')) }, [frame.url, frame.builtIn])
  useEffect(() => { const fs = [...new Set(layers.map(l => l.font))]; Promise.all(fs.map(f => document.fonts.load(`700 40px ${fontStack(f)}`))).catch(() => {}) }, [layers])

  const W = frameImg?.naturalWidth ?? 1080, H = frameImg?.naturalHeight ?? 1080

  // draw: the photo (filling the frame at zoom 1), the frame over it, then the text
  useEffect(() => {
    const c = canvas.current
    if (!c) return
    let stop = false
    ;(async () => {
      await Promise.all(layers.map(l => document.fonts.load(`700 ${l.size}px ${fontStack(l.font)}`))).catch(() => {})
      if (stop) return
      c.width = W; c.height = H
      const x = c.getContext('2d')!
      x.fillStyle = '#e2e8f0'; x.fillRect(0, 0, W, H)
      if (photo) {
        const pw = photo.width, ph = photo.height, base = Math.max(W / pw, H / ph), s = base * view.zoom
        x.drawImage(photo, W / 2 - (pw * s) / 2 + view.dx, H / 2 - (ph * s) / 2 + view.dy, pw * s, ph * s)
      } else {
        x.fillStyle = '#64748b'; x.font = `600 ${Math.round(W / 30)}px sans-serif`; x.textAlign = 'center'
        x.fillText('Add a photo', W / 2, H / 2); x.textAlign = 'left'
      }
      if (frameImg) x.drawImage(frameImg, 0, 0, W, H)
      for (const l of layers) {
        if (!l.text.trim()) { delete boxes.current[l.id]; continue }
        x.font = `700 ${l.size}px ${fontStack(l.font)}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'
        // wrap to 90% of the width
        // the lines typed (Enter = a new line), each wrapped to 90% of the width
        const lines: string[] = []
        for (const para of l.text.split('\n')) {
          let cur = ''
          for (const w of para.split(/\s+/).filter(Boolean)) { const t = cur ? `${cur} ${w}` : w; if (x.measureText(t).width > W * 0.9 && cur) { lines.push(cur); cur = w } else cur = t }
          lines.push(cur)
        }
        const lh = l.size * 1.08, cx = l.x * W, top = l.y * H - ((lines.length - 1) * lh) / 2
        let wMax = 0
        lines.forEach((ln, i) => {
          const y = top + i * lh
          if (l.outlineOn && l.outlineW > 0) { x.strokeStyle = l.outline; x.lineWidth = l.outlineW * 2; x.strokeText(ln, cx, y) }
          x.fillStyle = l.color; x.fillText(ln, cx, y)
          wMax = Math.max(wMax, x.measureText(ln).width)
        })
        boxes.current[l.id] = { x0: cx - wMax / 2 - 20, x1: cx + wMax / 2 + 20, y0: top - lh / 2 - 10, y1: top + (lines.length - 0.5) * lh + 10 }
        x.textAlign = 'left'; x.textBaseline = 'alphabetic'
      }
    })()
    return () => { stop = true }
  }, [photo, frameImg, view, layers, W, H])

  // a photo from the camera roll or a file: shrunk if it's huge
  async function pickPhoto(f: File | undefined) {
    if (!f) return
    const url = URL.createObjectURL(f)
    try {
      const img = await load(url)
      const s = Math.min(1, MAX_PHOTO / Math.max(img.width, img.height))
      if (s < 1) { const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); setPhoto(c) }
      else setPhoto(img)
      setView({ zoom: 1, dx: 0, dy: 0 })
    } catch { setNote('Could not open that photo') } finally { URL.revokeObjectURL(url) }
  }

  // drag: a line of text if the press lands on it, else the photo; two fingers pinch-zoom the photo
  const pts = useRef(new Map<number, { x: number; y: number }>())
  const drag = useRef<{ what: 'photo' | Layer['id']; sx: number; sy: number; ox: number; oy: number } | null>(null)
  const pinch = useRef<{ d: number; zoom: number } | null>(null)
  const toFrame = (e: React.PointerEvent) => { const r = canvas.current!.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H } }
  function down(e: React.PointerEvent) {
    canvas.current!.setPointerCapture(e.pointerId)
    const p = toFrame(e); pts.current.set(e.pointerId, p)
    if (pts.current.size === 2) { const [a, b] = [...pts.current.values()]; pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), zoom: view.zoom }; drag.current = null; return }
    const hit = (['head', 'sub'] as const).find(id => { const bx = boxes.current[id]; return bx && p.x >= bx.x0 && p.x <= bx.x1 && p.y >= bx.y0 && p.y <= bx.y1 })
    if (hit) { const l = layers.find(z => z.id === hit)!; drag.current = { what: hit, sx: p.x, sy: p.y, ox: l.x, oy: l.y } }
    else drag.current = { what: 'photo', sx: p.x, sy: p.y, ox: view.dx, oy: view.dy }
  }
  function move(e: React.PointerEvent) {
    if (!pts.current.has(e.pointerId)) return
    const p = toFrame(e); pts.current.set(e.pointerId, p)
    if (pinch.current && pts.current.size === 2) { const [a, b] = [...pts.current.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); setView(v => ({ ...v, zoom: Math.min(5, Math.max(0.3, pinch.current!.zoom * (d / pinch.current!.d))) })); return }
    const g = drag.current
    if (!g) return
    if (g.what === 'photo') setView(v => ({ ...v, dx: g.ox + (p.x - g.sx), dy: g.oy + (p.y - g.sy) }))
    else setLayers(ls => ls.map(l => (l.id === g.what ? { ...l, x: g.ox + (p.x - g.sx) / W, y: g.oy + (p.y - g.sy) / H } : l)))
  }
  function up(e: React.PointerEvent) { pts.current.delete(e.pointerId); if (pts.current.size < 2) pinch.current = null; if (!pts.current.size) drag.current = null }
  function wheel(e: React.WheelEvent) { if (!photo) return; setView(v => ({ ...v, zoom: Math.min(5, Math.max(0.3, v.zoom * (e.deltaY < 0 ? 1.06 : 1 / 1.06))) })) }

  async function download() {
    const c = canvas.current
    if (!c || !photo) return
    setBusy(true)
    try {
      const blob = await new Promise<Blob | null>(res => c.toBlob(res, 'image/png'))
      if (!blob) throw new Error('no image')
      const name = `mat-whizzer-${(layers[0].text || 'photo').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}.png`
      const file = new File([blob], name, { type: 'image/png' })
      // a phone: the Share sheet (save to Photos, post); a computer: the file
      if (navigator.canShare?.({ files: [file] }) && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) await navigator.share({ files: [file] }).catch(() => {})
      else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000) }
    } catch { setNote('Could not make the image — try again') } finally { setBusy(false) }
  }

  async function uploadFrame(f: File | undefined) {
    if (!f) return
    const name = prompt('Name for this frame', f.name.replace(/\.png$/i, '')) ?? ''
    const fd = new FormData(); fd.set('file', f); fd.set('name', name)
    setBusy(true)
    const d = await fetch('/api/admin/social-frames', { method: 'POST', body: fd }).then(r => r.json()).catch(() => ({ error: 'Upload failed' }))
    setBusy(false)
    if (d.error) { setNote(d.error); return }
    setNote(null); loadFrames(); setFrameKey(d.frame.key)
  }
  async function removeFrame() {
    if (frame.builtIn || !confirm(`Remove the frame "${frame.label}"?`)) return
    await fetch(`/api/admin/social-frames?key=${encodeURIComponent(frame.key)}`, { method: 'DELETE' })
    setFrameKey(BUILT_IN[gender][0].key); loadFrames()
  }

  const set = (id: Layer['id'], patch: Partial<Layer>) => setLayers(ls => ls.map(l => (l.id === id ? { ...l, ...patch } : l)))
  const input = 'border border-slate-300 bg-white px-2 py-1.5 text-sm'
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,560px)_1fr]">
      <div className="space-y-2">
        <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onWheel={wheel}
          className="block w-full border border-slate-300 bg-slate-100" style={{ touchAction: 'none', aspectRatio: `${W} / ${H}` }} />
        <p className="text-xs text-slate-500">Drag the photo to place it; pinch or scroll to zoom. Drag a line of text to move it.</p>
        {photo && (
          <label className="flex items-center gap-2 text-xs text-slate-600">Zoom
            <input type="range" min={0.3} max={5} step={0.01} value={view.zoom} onChange={e => setView(v => ({ ...v, zoom: Number(e.target.value) }))} className="flex-1" />
            <button onClick={() => setView({ zoom: 1, dx: 0, dy: 0 })} className="border border-slate-300 px-2 py-1">Reset</button>
          </label>
        )}
      </div>

      <div className="space-y-4">
        <section className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Frame</p>
          <div className="flex flex-wrap items-center gap-2">
            <select value={frame.key} onChange={e => setFrameKey(e.target.value)} className={input}>{frames.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}</select>
            <label className="cursor-pointer border border-slate-300 px-2 py-1.5 text-sm">Upload frame<input type="file" accept="image/png" className="hidden" onChange={e => { uploadFrame(e.target.files?.[0]); e.target.value = '' }} /></label>
            {!frame.builtIn && <button onClick={removeFrame} className="text-xs text-slate-400 hover:text-red-600">Remove</button>}
          </div>
        </section>

        <section className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Photo</p>
          <label className="inline-block cursor-pointer bg-slate-900 px-3 py-2 text-sm font-semibold text-white">{photo ? 'Change photo' : 'Add a photo'}<input type="file" accept="image/*" className="hidden" onChange={e => { pickPhoto(e.target.files?.[0]); e.target.value = '' }} /></label>
        </section>

        {layers.map(l => (
          <section key={l.id} className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{l.label}</p>
            <textarea value={l.text} onChange={e => set(l.id, { text: e.target.value })} rows={l.id === 'head' ? 2 : 1} placeholder={l.id === 'head' ? 'Headline (Enter for a second line)' : 'Optional'} className={`${input} w-full resize-y`} />
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
              <select value={l.font} onChange={e => set(l.id, { font: e.target.value })} className={input}>{FONT_NAMES.map(n => <option key={n}>{n}</option>)}</select>
              <label className="flex items-center gap-1">Size<input type="range" min={20} max={200} value={l.size} onChange={e => set(l.id, { size: Number(e.target.value) })} /></label>
              <label className="flex items-center gap-1">Color<input type="color" value={l.color} onChange={e => set(l.id, { color: e.target.value })} className="h-7 w-9" /></label>
              <label className="flex items-center gap-1"><input type="checkbox" checked={l.outlineOn} onChange={e => set(l.id, { outlineOn: e.target.checked })} />Outline</label>
              {l.outlineOn && <>
                <input type="color" value={l.outline} onChange={e => set(l.id, { outline: e.target.value })} className="h-7 w-9" title="Outline color" />
                <label className="flex items-center gap-1">Width<input type="range" min={1} max={16} value={l.outlineW} onChange={e => set(l.id, { outlineW: Number(e.target.value) })} /></label>
              </>}
            </div>
          </section>
        ))}

        <button onClick={download} disabled={!photo || busy} className="w-full bg-[#d4192a] px-4 py-3 text-base font-bold text-white disabled:opacity-40 sm:w-auto">Download</button>
        {note && <p className="text-xs text-red-600">{note}</p>}
      </div>
    </div>
  )
}
