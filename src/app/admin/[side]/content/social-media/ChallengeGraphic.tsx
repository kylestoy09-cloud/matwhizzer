'use client'
// Social Media → Daily Challenge (Kyle 2026-12-08: "quickly make and download a graphic with the previous day's question on
// it … pick a template and fill with question to download"; "just question"; "i made a daily challenge badge … let me go
// through each template and resize/move this badge as i see fit. let me move the play today's challenge text as well. no
// need for date, just always retrieve yesterday. once i set the placement … they are locked in").
// Today's question (ET), on any of this side's templates: Kyle's Daily Challenge badge
// (public/social/daily-challenge-badge.png) and the "Play today's Daily Challenge at matwhizzer.com" line where he placed
// and locked them on each template, in his fonts (social_template_placements). The question fills the open space around
// them, as big as it fits. Kyle 2026-12-08: "lock in all the templates and you can remove the editing features … daily
// challenges just gets a template selector" — so here it's a template and Download.
// Kyle 2026-12-09: "for the social media daily challenge, use the current day's question." — today's (ET), not yesterday's.
import { useEffect, useRef, useState } from 'react'
import { SOCIAL_SIZE as SIZE, downloadCanvas, fitWrapped, loadImage, panel, templatesFor, type SocialTemplate } from '@/lib/socialTemplates'
import { fontStack } from '@/lib/siteLook'

type Q = { challenge_date: string; question: string }
// fonts: the question's and the line's (Kyle 2026-12-08), '' or unset = the site's font
type Placement = { badge: { x: number; y: number; w: number }; footer: { x: number; y: number; size: number }; fonts?: { question?: string; footer?: string } }
const BADGE_SRC = '/social/daily-challenge-badge.png', BADGE_RATIO = 348 / 783
const FOOTER = "Play today's Daily Challenge at matwhizzer.com"
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
const dayText = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' })
/** before a template is placed: the badge across the top of its open space, the line along the bottom */
const startingPlacement = (t: SocialTemplate): Placement => ({ badge: { x: t.area.left, y: t.area.top, w: Math.min(560, t.area.right - t.area.left) }, footer: { x: t.area.left, y: t.area.bottom, size: 26 } })

export function ChallengeGraphic({ gender0, bodyFont, titleFont }: { gender0: 'M' | 'F'; bodyFont: string; titleFont?: string }) {
  const gender = gender0
  const [rows, setRows] = useState<Q[] | null>(null)
  const [tpl, setTpl] = useState(gender0 === 'F' ? 'girls-trivia' : 'boys-trivia')
  const [question, setQuestion] = useState<string | null>(null)
  // the question can be dragged before downloading (Kyle 2026-12-08: "make it so that the questions … can be moved
  // around before downloaded") — this graphic only, not saved; it starts where the template puts it
  const [nudge, setNudge] = useState({ dx: 0, dy: 0 })
  const qRect = useRef<{ x: number; y: number; w: number; h: number } | null>(null)
  const dragQ = useRef<{ px: number; py: number; dx: number; dy: number } | null>(null)
  const [saved, setSaved] = useState<Record<string, { placement: Placement; locked: boolean }> | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const templates = templatesFor(gender)
  const t = templates.find(x => x.key === tpl) ?? templates[0]
  const day = today()

  useEffect(() => {
    fetch('/api/admin/daily-challenge').then(r => r.json()).then(j => { if (j.error) setErr(j.error); else setRows(j.rows as Q[]) }).catch(e => setErr(String(e)))
    fetch('/api/admin/social-placements').then(r => r.json()).then(j => { if (j.error) { setErr(j.error); setSaved({}) } else setSaved(j.placements) }).catch(e => setErr(String(e)))
  }, [])
  const q = rows?.find(r => r.challenge_date === day) ?? null
  useEffect(() => { setQuestion(q ? q.question : null) }, [q?.challenge_date, rows])   // eslint-disable-line react-hooks/exhaustive-deps
  // the template's locked placement (a start if it was never placed)
  const sp = saved?.[t.key]?.placement
  const place: Placement = sp?.badge && sp?.footer ? sp : startingPlacement(t)   // a row may hold only a Rankings layout

  // the question's space: the template's open space, clear of the badge and the line
  const questionBox = (P: Placement) => {
    const A = t.area, bh = P.badge.w * BADGE_RATIO
    let top = A.top, bottom = A.bottom
    const mid = (A.top + A.bottom) / 2
    if (P.badge.y + bh / 2 < mid) top = Math.max(top, P.badge.y + bh + 30); else bottom = Math.min(bottom, P.badge.y - 30)
    if (P.footer.y > mid) bottom = Math.min(bottom, P.footer.y - P.footer.size - 24); else top = Math.max(top, P.footer.y + 24)
    return { left: A.left, right: A.right, top, bottom: Math.max(bottom, top + 80) }
  }

  useEffect(() => {
    const c = canvas.current
    if (!c || !question) return
    let stop = false
    ;(async () => {
      const [bg, badge] = await Promise.all([loadImage(t.src), loadImage(BADGE_SRC)])
      const head = fontStack(place.fonts?.question) ?? titleFont ?? bodyFont, line = fontStack(place.fonts?.footer) ?? bodyFont
      await Promise.all([document.fonts.load(`700 40px ${head}`), document.fonts.load(`600 30px ${line}`)]).catch(() => {})
      if (stop) return
      const x = c.getContext('2d')!
      const C = t.colors, P = place, bh = P.badge.w * BADGE_RATIO
      x.clearRect(0, 0, SIZE, SIZE); x.drawImage(bg, 0, 0, SIZE, SIZE)
      const Q = questionBox(P)
      x.textBaseline = 'alphabetic'; x.textAlign = 'left'
      // the question, as big as it fits in its space, from the top of it (Kyle 2026-12-08: "put the question closer to the
      // top of the question space")
      const W = Q.right - Q.left
      const fq = fitWrapped(x, question, p => `700 ${p}px ${head}`, 96, W, Q.bottom - Q.top, 1.14, 28)
      x.font = `700 ${fq.size}px ${head}`
      const startY = Q.top + nudge.dy, startX = Q.left + nudge.dx
      qRect.current = { x: startX, y: startY, w: Math.max(...fq.lines.map(l => x.measureText(l).width)), h: fq.lines.length * fq.size * 1.14 }
      // a photo template (brick): the panel hugs the question's words and moves with them (Kyle 2026-12-08: "keep the
      // area tight to the words")
      if (C.panel) { const R = qRect.current; panel(x, C.panel, R.x - 22, R.y - 10, R.w + 44, R.h + 26) }
      x.fillStyle = C.heading
      fq.lines.forEach((l, i) => x.fillText(l, startX, startY + fq.size * 0.9 + i * fq.size * 1.14))
      // the badge and the line where they're placed
      x.drawImage(badge, P.badge.x, P.badge.y, P.badge.w, bh)
      x.fillStyle = C.panel ? '#ffffff' : C.sub; x.font = `600 ${P.footer.size}px ${line}`
      x.fillText(FOOTER, P.footer.x, P.footer.y)
    })().catch(e => setErr(String(e)))
    return () => { stop = true }
  }, [question, t, place, bodyFont, titleFont, nudge])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setNudge({ dx: 0, dy: 0 }) }, [t.key, q?.challenge_date])
  // dragging the question (the canvas is shown smaller than 1080: points are scaled back up)
  const at = (e: React.PointerEvent<HTMLCanvasElement>) => { const r = e.currentTarget.getBoundingClientRect(); return { px: (e.clientX - r.left) * (SIZE / r.width), py: (e.clientY - r.top) * (SIZE / r.height) } }
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const R = qRect.current; if (!R) return
    const { px, py } = at(e)
    if (px < R.x - 10 || px > R.x + R.w + 10 || py < R.y - 10 || py > R.y + R.h + 10) return
    dragQ.current = { px, py, dx: nudge.dx, dy: nudge.dy }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragQ.current; if (!d) return
    const { px, py } = at(e)
    setNudge({ dx: Math.round(d.dx + px - d.px), dy: Math.round(d.dy + py - d.py) })
  }
  const onUp = () => { dragQ.current = null }

  const sel = 'border border-slate-300 bg-white px-2 py-1 text-sm'
  return (
    <div className="space-y-3 border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <select value={t.key} onChange={e => setTpl(e.target.value)} className={sel}>{templates.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}</select>
        <span className="text-sm text-slate-600">Today&apos;s question · {dayText(day)}</span>
        <button onClick={() => canvas.current && downloadCanvas(canvas.current, `daily-challenge-${day}`)} disabled={!question} className="ml-auto bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">Download PNG</button>
      </div>
      {err && <p className="text-xs text-red-600">{err}</p>}
      {!rows ? <p className="text-sm text-slate-500">Loading today&apos;s question…</p> : !q ? <p className="text-sm text-slate-500">No Daily Challenge question today ({dayText(day)}).</p> : null}
      <canvas ref={canvas} width={SIZE} height={SIZE} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        className="block w-full max-w-[640px] cursor-move touch-none border border-slate-200" />
      <p className="text-xs text-slate-500">Drag the question to move it on this graphic{nudge.dx || nudge.dy ? <> · <button onClick={() => setNudge({ dx: 0, dy: 0 })} className="underline">put it back</button></> : null}.</p>
      <p className="text-xs text-slate-500">1080 × 1080.</p>
    </div>
  )
}
