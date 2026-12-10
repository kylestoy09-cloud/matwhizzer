'use client'
// Social Media → 7 Things (Kyle 2026-12-08: "let my guys pick a 7 things article and pick one of the items to put on a
// graphic to download and share"). An edition (published ones, newest first, and the draft), one of its tabs (State or a
// section) and one of its seven items, on a 7 Things template (those two are only used here): the date and the item's
// number in the top right (as the article's header has them), its words under the header, and a line to the rest of the
// article along the bottom.
import { useEffect, useRef, useState } from 'react'
import { SOCIAL_SIZE as SIZE, downloadCanvas, fitWrapped, loadImage, templatesFor } from '@/lib/socialTemplates'
import { fontStack } from '@/lib/siteLook'

// each 7 Things template's fonts, its bottom line's spot and size and the line's words — set and locked by Kyle
// 2026-12-08 (social_template_placements); "you can remove the editing features … just give the option to choose the 7
// things selections", so here they're only read
type Fonts = { text?: string; date?: string; number?: string; footer?: string }
type Line = { x: number; y: number; size: number }
// lines: the line's two lines of words, when Kyle has edited them (the same on every 7 Things template)
type Rec = { fonts: Fonts; footer?: Line; locked: boolean; lines?: string[] }
// two lines, one block (Kyle 2026-12-08: "put from 6 onward on a second line. keep it all attached and glued to the font
// sizer"): they move together and Line size sizes both; x / y = the first line's start
const LINES = ['Go to matwhizzer.com for the other', '6 things that happened yesterday']
const GAP = 1.22   // the second line, this many sizes below the first
const START_LINE: Line = { x: 70, y: 990, size: 26 }

type Listed = { id: string; title: string; covers_date: string | null; publish_at: string | null; issue: number | null; status: string }
type Tab = { key: string; label: string; on: boolean; things: string[] }
const plainText = (html: string) => html.replace(/<br\s*\/?>/gi, ' ').replace(/<\/(p|div)>/gi, ' ').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&rsquo;|&lsquo;/g, '’').replace(/&quot;|&ldquo;|&rdquo;/g, '"').replace(/#(?=[A-Za-zÀ-ÿ])/g, '').replace(/\s+/g, ' ').trim()   // a #tag shows as the name (Kyle 2026-12-09)
const dayText = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const easternDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' })

export function SevenThingsGraphic({ gender0, bodyFont, titleFont }: { gender0: 'M' | 'F'; bodyFont: string; titleFont?: string }) {
  const [gender, setGender] = useState<'M' | 'F'>(gender0)
  const [list, setList] = useState<Listed[] | null>(null)
  const [id, setId] = useState('')
  const [ed, setEd] = useState<{ issue: number | null; publish_at: string | null; covers_date: string | null; tabs: Tab[] } | null>(null)
  const [tabKey, setTabKey] = useState('')
  const [item, setItem] = useState(0)
  const [tpl, setTpl] = useState('seven-things-1')
  const [err, setErr] = useState<string | null>(null)
  const [recs, setRecs] = useState<Record<string, Rec>>({})
  const canvas = useRef<HTMLCanvasElement>(null)
  const templates = templatesFor(gender, 'seven')
  const t = templates.find(x => x.key === tpl) ?? templates[0]

  useEffect(() => {
    fetch('/api/admin/social-placements').then(r => r.json()).then(j => {
      if (j.error) return
      setRecs(Object.fromEntries(Object.entries(j.placements as Record<string, { placement: { fonts?: Fonts; footer?: Line; lines?: string[] }; locked: boolean }>).map(([k, v]) => [k, { fonts: v.placement?.fonts ?? {}, footer: v.placement?.footer, locked: v.locked, lines: v.placement?.lines }])))
    }).catch(() => {})
  }, [])
  useEffect(() => {
    setList(null); setId(''); setEd(null)
    fetch(`/api/admin/seven-things?gender=${gender}`).then(r => r.json()).then(j => {
      if (j.error) { setErr(j.error); return }
      const all: Listed[] = [...(j.draft ? [{ ...j.draft, status: 'draft' }] : []), ...(j.editions ?? [])]
      setList(all); setId(all.find(e => e.status !== 'draft')?.id ?? all[0]?.id ?? '')
    }).catch(e => setErr(String(e)))
  }, [gender])
  useEffect(() => {
    if (!id) return
    setEd(null)
    fetch(`/api/admin/seven-things?gender=${gender}&id=${id}`).then(r => r.json()).then(j => {
      if (j.error) { setErr(j.error); return }
      setEd(j.edition)
      const first = (j.edition.tabs as Tab[]).find(x => x.on && x.things.some(h => plainText(h)))
      setTabKey(first?.key ?? ''); setItem(0)
    }).catch(e => setErr(String(e)))
  }, [gender, id])
  const tab = ed?.tabs.find(x => x.key === tabKey)
  const items = (tab?.things ?? []).map((h, i) => ({ n: i + 1, text: plainText(h) })).filter(x => x.text)
  const cur = items.find(x => x.n === item) ?? items[0]
  const day = ed?.publish_at ? easternDay(ed.publish_at) : ed?.covers_date ?? null
  const rec: Rec = (t && recs[t.key]) || { fonts: {}, locked: false }
  const line: Line = rec.footer ?? START_LINE
  const words = rec.lines ?? LINES
  // the item's words can be dragged before downloading (Kyle 2026-12-08) — this graphic only, not saved
  const [nudge, setNudge] = useState({ dx: 0, dy: 0 })
  const tRect = useRef<{ x: number; y: number; w: number; h: number } | null>(null)
  const dragT = useRef<{ px: number; py: number; dx: number; dy: number } | null>(null)

  useEffect(() => {
    const c = canvas.current
    if (!c || !cur || !t) return
    let stop = false
    ;(async () => {
      const bg = await loadImage(t.src)
      const F = rec.fonts
      const head = fontStack(F.number) ?? titleFont ?? bodyFont, dateF = fontStack(F.date) ?? bodyFont, textF = fontStack(F.text) ?? bodyFont, lineF = fontStack(F.footer) ?? bodyFont
      await Promise.all([document.fonts.load(`800 40px ${head}`), document.fonts.load(`600 30px ${dateF}`), document.fonts.load(`700 30px ${textF}`), document.fonts.load(`600 30px ${lineF}`)]).catch(() => {})
      if (stop) return
      const x = c.getContext('2d')!
      const A = t.area, C = t.colors
      x.clearRect(0, 0, SIZE, SIZE); x.drawImage(bg, 0, 0, SIZE, SIZE)
      x.textBaseline = 'alphabetic'; x.textAlign = 'left'
      // the top right, as the article's header has it (Kyle 2026-12-08: "make the date look like the date on the actual
      // article. put the number box where the article has the edition number and don't include the edition number"):
      // the date in white, and under it the red box — here with the item's number
      const R = A.right
      x.textAlign = 'right'; x.fillStyle = '#ffffff'; x.font = `600 34px ${dateF}`
      if (day) x.fillText(dayText(day), R, 92)
      const box = 112, boxTop = 116
      x.fillStyle = '#d4192a'; x.fillRect(R - box, boxTop, box, box)
      x.fillStyle = '#ffffff'; x.textAlign = 'center'; x.font = `800 76px ${head}`
      x.fillText(String(cur.n), R - box / 2, boxTop + box * 0.74)
      x.textAlign = 'left'
      // the item's words, the full width under the header, as big as they fit
      const ty = A.top + 10, tw = A.right - A.left
      const bottom = line.y > (A.top + A.bottom) / 2 ? Math.min(A.bottom, line.y - line.size - 28) : A.bottom   // clear of the line
      const f = fitWrapped(x, cur.text, p => `700 ${p}px ${textF}`, 64, tw, Math.max(80, bottom - ty), 1.22, 22)
      x.fillStyle = C.name; x.font = `700 ${f.size}px ${textF}`
      const tx0 = A.left + nudge.dx, ty0 = ty + nudge.dy
      f.lines.forEach((l, i) => x.fillText(l, tx0, ty0 + f.size * 0.85 + i * f.size * 1.22))
      tRect.current = { x: tx0, y: ty0, w: Math.max(...f.lines.map(l => x.measureText(l).width)), h: f.lines.length * f.size * 1.22 }
      // the line to the rest of the article
      x.fillStyle = C.name; x.font = `600 ${line.size}px ${lineF}`   // the template's text color (navy on the white ones)
      words.forEach((l, i) => x.fillText(l, line.x, line.y + i * line.size * GAP))
    })().catch(e => setErr(String(e)))
    return () => { stop = true }
  }, [cur, t, ed, tab, day, gender, bodyFont, titleFont, rec, line, words, nudge])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setNudge({ dx: 0, dy: 0 }) }, [t?.key, id, tabKey, cur?.n])
  const at = (e: React.PointerEvent<HTMLCanvasElement>) => { const r = e.currentTarget.getBoundingClientRect(); return { px: (e.clientX - r.left) * (SIZE / r.width), py: (e.clientY - r.top) * (SIZE / r.height) } }
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const R = tRect.current; if (!R) return
    const { px, py } = at(e)
    if (px < R.x - 10 || px > R.x + R.w + 10 || py < R.y - 10 || py > R.y + R.h + 10) return
    dragT.current = { px, py, dx: nudge.dx, dy: nudge.dy }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragT.current; if (!d) return
    const { px, py } = at(e)
    setNudge({ dx: Math.round(d.dx + px - d.px), dy: Math.round(d.dy + py - d.py) })
  }
  const onUp = () => { dragT.current = null }

  const sel = 'border border-slate-300 bg-white px-2 py-1 text-sm'
  return (
    <div className="space-y-3 border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <select value={gender} onChange={e => setGender(e.target.value as 'M' | 'F')} className={sel}><option value="M">Boys</option><option value="F">Girls</option></select>
        <select value={id} onChange={e => setId(e.target.value)} className={sel}>
          {(list ?? []).map(e => <option key={e.id} value={e.id}>{e.status === 'draft' ? 'Draft' : `No. ${e.issue}`} · {e.title || '7 Things'}{e.publish_at ? ` · ${dayText(easternDay(e.publish_at))}` : e.covers_date ? ` · ${dayText(e.covers_date)}` : ''}</option>)}
        </select>
        <select value={tabKey} onChange={e => { setTabKey(e.target.value); setItem(0) }} className={sel}>
          {(ed?.tabs ?? []).filter(x => x.on && x.things.some(h => plainText(h))).map(x => <option key={x.key} value={x.key}>{x.label}</option>)}
        </select>
        <select value={cur?.n ?? 0} onChange={e => setItem(Number(e.target.value))} className={sel}>
          {items.map(x => <option key={x.n} value={x.n}>{x.n}. {x.text.slice(0, 60)}{x.text.length > 60 ? '…' : ''}</option>)}
        </select>
        <select value={t?.key} onChange={e => setTpl(e.target.value)} className={sel}>{templates.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}</select>
        <button onClick={() => canvas.current && cur && downloadCanvas(canvas.current, `7-things-${gender === 'F' ? 'girls' : 'boys'}-no-${ed?.issue ?? 'draft'}-${tab?.label ?? ''}-${cur.n}`)} disabled={!cur} className="ml-auto bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">Download PNG</button>
      </div>
      {err && <p className="text-xs text-red-600">{err}</p>}
      {!list ? <p className="text-sm text-slate-500">Loading the editions…</p> : !list.length ? <p className="text-sm text-slate-500">No 7 Things editions yet.</p> : !ed ? <p className="text-sm text-slate-500">Loading…</p> : !cur ? <p className="text-sm text-slate-500">This edition has nothing written yet.</p> : null}
      <canvas ref={canvas} width={SIZE} height={SIZE} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        className="block w-full max-w-[640px] cursor-move touch-none border border-slate-200" />
      <p className="text-xs text-slate-500">Drag the item&apos;s words to move them on this graphic{nudge.dx || nudge.dy ? <> · <button onClick={() => setNudge({ dx: 0, dy: 0 })} className="underline">put them back</button></> : null}.</p>
      <p className="text-xs text-slate-500">1080 × 1080. The 7 Things templates are only used here.</p>
    </div>
  )
}
