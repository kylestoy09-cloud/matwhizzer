// The 7 Things header as an image (Kyle 2026-12-09: the email gets "the header the article has in image form"): the
// site's header — navy, the big 7, THINGS over the red rule, the edition's title, the day it posts and the red No. box —
// at 1200 × 300 (shown 600 wide). GET ?g=M|F&id=<edition>. Only the title, No. and date show, so any edition id may draw.
import { ImageResponse } from 'next/og'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { publicShape, table, type Edition } from '@/lib/sevenThingsShared'

export const runtime = 'nodejs'

const NAVY = '#0c1729', RED = '#d4192a'
// the site's stencil (public/fonts, OFL), read from the deployment's files (next.config outputFileTracingIncludes) —
// not fetched from the site, whose firewall turns away server fetches
let font: Promise<Buffer> | null = null
const stencil = () => (font ??= readFile(path.join(process.cwd(), 'public/fonts/StardosStencil-Bold.ttf')).catch(e => { font = null; throw e }))

export async function GET(req: Request) {
  const u = new URL(req.url)
  const g = u.searchParams.get('g') === 'F' ? 'F' : 'M'
  const id = u.searchParams.get('id') ?? ''
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response('Bad id', { status: 400 })
  const { data } = await createSupabaseAdmin().from(table(g)).select('*').eq('id', id).maybeSingle()
  if (!data) return new Response('Not found', { status: 404 })
  const pub = publicShape(data as Edition, g)
  const date = new Date(`${pub.date}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
  const S = { fontFamily: 'Stencil' }
  return new ImageResponse(
    (
      <div style={{ display: 'flex', width: 1200, height: 300, background: NAVY, alignItems: 'flex-end', justifyContent: 'space-between', padding: '40px 56px' }}>
        <div style={{ display: 'flex', alignItems: 'flex-end' }}>
          <div style={{ ...S, display: 'flex', color: '#fff', fontSize: 224, lineHeight: 0.8 }}>7</div>
          <div style={{ display: 'flex', flexDirection: 'column', marginLeft: 22, paddingBottom: 8 }}>
            <div style={{ ...S, display: 'flex', color: '#fff', fontSize: 104, lineHeight: 1 }}>THINGS</div>
            <div style={{ display: 'flex', height: 6, background: RED, marginTop: 14 }} />
            <div style={{ display: 'flex', color: '#cbd5e1', fontSize: 26, fontWeight: 700, letterSpacing: 6, marginTop: 14, textTransform: 'uppercase' }}>{pub.title || '7 Things'}</div>
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
          <div style={{ display: 'flex', color: '#fff', fontSize: 30, fontWeight: 700 }}>{date}</div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', background: RED, color: '#fff', padding: '10px 18px', marginTop: 16 }}>
            <div style={{ display: 'flex', fontSize: 16, fontWeight: 700, letterSpacing: 4 }}>NO.</div>
            <div style={{ ...S, display: 'flex', fontSize: 60, lineHeight: 1 }}>{pub.issue ?? '—'}</div>
          </div>
        </div>
      </div>
    ),
    { width: 1200, height: 300, fonts: [{ name: 'Stencil', data: await stencil(), weight: 700, style: 'normal' }], headers: { 'Cache-Control': 'public, max-age=300, s-maxage=86400' } },
  )
}
