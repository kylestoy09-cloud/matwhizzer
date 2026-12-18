// The free-form social post (Kyle 2026-12-18: "my guys need to be able to create posts in our aesthetic, from blank
// slates, controlling text size, font, different text boxes, add stickers … transparency so that they can make things
// look lighter"). One design = a canvas size, a background, and layers drawn bottom to top. Shared by the editor
// (Social Media → Create) and the save route.
export const POST_SIZES = {
  square: { label: 'Square (feed)', w: 1080, h: 1080 },
  portrait: { label: 'Portrait (feed)', w: 1080, h: 1350 },
  story: { label: 'Story / Reel', w: 1080, h: 1920 },
} as const
export type PostSize = keyof typeof POST_SIZES

// x, y: the layer's center in canvas px; rot in degrees; opacity 0–1 (the see-through slider); lock: can't be picked or
// dragged on the canvas (a frame covers the whole post, so it starts locked)
type Base = { id: string; x: number; y: number; rot: number; opacity: number; lock?: boolean }
export type TextLayer = Base & { kind: 'text'; text: string; font: string; size: number; color: string; align: 'left' | 'center' | 'right'; width: number; outlineOn: boolean; outline: string; outlineW: number; box: string | null }
export type ImageLayer = Base & { kind: 'image'; role: 'photo' | 'sticker' | 'frame'; src: string; w: number; h: number; label: string }
export type ShapeLayer = Base & { kind: 'shape'; shape: 'rect' | 'ellipse'; w: number; h: number; fill: string }
export type Layer = TextLayer | ImageLayer | ShapeLayer
export type Design = { size: PostSize; bg: { color: string; template: string | null }; layers: Layer[] }

// our colors (the templates' navy / red / light blue, the map's light blue and crimson, the girls pink)
export const PALETTE = ['#0b1f3f', '#d4192a', '#a50036', '#8cc8f2', '#2ad1f0', '#db99b0', '#ffffff', '#f1f5f9', '#94a3b8', '#334155', '#000000', '#f5c518']
export const DESIGN_BUCKET = 'social-designs'
export const MAX_LAYERS = 60

// the art that ships with the site; uploaded stickers and frames come from /api/admin/social-frames
export const BUILT_IN_STICKERS = [
  { label: 'Headgear (navy)', src: '/mw-headgear.png' },
  { label: 'Headgear (white)', src: '/mw-headgear-white.png' },
  { label: 'Headgear (red)', src: '/images/night-hat.png' },
  { label: 'Headgear (solid red)', src: '/images/night-hat-solid.png' },
  { label: 'Logo', src: '/images/Mat Whizzer Logo w Outline.png' },
  { label: 'Logo (navy)', src: '/images/Mat Whizzer Logo Navy - No Outline.png' },
  { label: 'Logo (navy, white outline)', src: '/images/Mat Whizzer Logo Navy w White Outline.png' },
  { label: 'Logo (white)', src: '/images/Mat Whizzer Logo White - no Outline.png' },
  { label: 'Word mark', src: '/images/mat-whizzer2.png' },
  { label: 'Logo Tuesday', src: '/images/Logo Tuesday.png' },
  { label: 'Daily Challenge badge', src: '/social/daily-challenge-badge.png' },
]
export const BUILT_IN_FRAMES: Record<'M' | 'F', { label: string; src: string }[]> = {
  M: [{ label: 'Frame 1', src: '/social/frames/frame-1.png' }],
  F: [{ label: 'Frame 1', src: '/social/frames/girls-frame-1.png' }],
}

export const blankDesign = (): Design => ({ size: 'square', bg: { color: '#0b1f3f', template: null }, layers: [] })

const num = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d }
const color = (v: unknown, d: string) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : d)
/** a picture a saved design may point at: the site's own art, or a file in one of our storage buckets */
export const okSrc = (s: unknown): s is string => typeof s === 'string' && s.length < 400 &&
  (/^\/(social|images)\/[A-Za-z0-9 _./-]+\.png$/.test(s) || /^\/mw-headgear(-white)?\.png$/.test(s) ||
    /^https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/(social-frames|social-designs)\/[A-Za-z0-9/_.-]+$/.test(s)) && !s.includes('..')

/** a design as saved: known fields only, numbers in range, pictures from our own places (a photo still on the device is dropped) */
export function cleanDesign(raw: unknown): Design {
  const r = (raw ?? {}) as Partial<Design>
  const size: PostSize = r.size && r.size in POST_SIZES ? r.size : 'square'
  const layers = (Array.isArray(r.layers) ? r.layers : []).slice(0, MAX_LAYERS).flatMap((l: Layer): Layer[] => {
    const base = { id: String(l?.id ?? '').slice(0, 24) || Math.random().toString(36).slice(2, 10), x: num(l?.x, -4000, 6000, 540), y: num(l?.y, -4000, 6000, 540), rot: num(l?.rot, -360, 360, 0), opacity: num(l?.opacity, 0.02, 1, 1), ...(l?.lock ? { lock: true } : {}) }
    if (l?.kind === 'text') return [{ ...base, kind: 'text', text: String(l.text ?? '').slice(0, 1200), font: String(l.font ?? '').slice(0, 40), size: num(l.size, 8, 600, 80), color: color(l.color, '#ffffff'), align: l.align === 'left' || l.align === 'right' ? l.align : 'center', width: num(l.width, 60, 4000, 900), outlineOn: !!l.outlineOn, outline: color(l.outline, '#0b1f3f'), outlineW: num(l.outlineW, 1, 40, 5), box: l.box ? color(l.box, '#0b1f3f') : null }]
    if (l?.kind === 'image') return okSrc(l.src) ? [{ ...base, kind: 'image', role: l.role === 'photo' || l.role === 'frame' ? l.role : 'sticker', src: l.src, w: num(l.w, 4, 8000, 300), h: num(l.h, 4, 8000, 300), label: String(l.label ?? '').slice(0, 60) }] : []
    if (l?.kind === 'shape') return [{ ...base, kind: 'shape', shape: l.shape === 'ellipse' ? 'ellipse' : 'rect', w: num(l.w, 2, 8000, 400), h: num(l.h, 2, 8000, 200), fill: color(l.fill, '#d4192a') }]
    return []
  })
  return { size, bg: { color: color(r.bg?.color, '#0b1f3f'), template: typeof r.bg?.template === 'string' && /^[a-z0-9-]{1,40}$/.test(r.bg.template) ? r.bg.template : null }, layers }
}
