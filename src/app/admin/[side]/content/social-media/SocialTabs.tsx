'use client'
// Social Media, organized (Kyle 2026-12-18: "this is a little chaotic so we need to figure out a way to rein it in a
// bit and organize"). Three doors:
//   Create         a post from a blank slate (text boxes, photos, stickers, frames)
//   From the site  graphics made from our own data: Tonight in Jersey map, night schedule, Daily Report, tournament
//   Templates      the fill-in templates: Rankings, Daily Challenge, 7 Things, About
// Anything made in From the site can be sent to Create to put text and stickers over it.
import { useEffect, useState, type ReactNode } from 'react'

type Door = 'create' | 'site' | 'templates'
type Tpl = 'rankings' | 'challenge' | 'seven' | 'about'
export function SocialTabs({ create, site, rankings, challenge, seven, about, start }: { create: ReactNode; site: ReactNode; rankings: ReactNode; challenge: ReactNode; seven: ReactNode; about: ReactNode; start?: Door }) {
  const [door, setDoor] = useState<Door>(start ?? 'create')
  const [tpl, setTpl] = useState<Tpl>('rankings')
  // a graphic sent from From the site lands in Create
  useEffect(() => { const go = () => setDoor('create'); window.addEventListener('mw-social-add', go); return () => window.removeEventListener('mw-social-add', go) }, [])
  const doors: [Door, string, string][] = [['create', 'Create', 'A post from scratch'], ['site', 'From the site', 'Map, schedule, Daily Report, tournaments'], ['templates', 'Templates', 'Rankings, Daily Challenge, 7 Things, About']]
  return (
    <div>
      <div className="mb-3 grid gap-2 sm:grid-cols-3">
        {doors.map(([k, l, d]) => (
          <button key={k} onClick={() => setDoor(k)} className={`border px-3 py-2 text-left ${door === k ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-800 hover:border-slate-900'}`}>
            <span className="block text-sm font-bold">{l}</span><span className={`block text-xs ${door === k ? 'text-slate-300' : 'text-slate-500'}`}>{d}</span>
          </button>
        ))}
      </div>
      {/* Create and From the site stay mounted so work in progress survives a look elsewhere */}
      <div className={door === 'create' ? '' : 'hidden'}>{create}</div>
      <div className={door === 'site' ? '' : 'hidden'}>{site}</div>
      <div className={door === 'templates' ? 'max-w-4xl' : 'hidden'}>
        <div className="mb-3 flex flex-wrap border-b border-slate-200">
          {([['rankings', 'Rankings'], ['challenge', 'Daily Challenge'], ['seven', '7 Things'], ['about', 'About']] as const).map(([k, l]) => (
            <button key={k} onClick={() => setTpl(k)} className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold ${tpl === k ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{l}</button>
          ))}
        </div>
        <div className={tpl === 'rankings' ? '' : 'hidden'}>{rankings}</div>
        {tpl === 'challenge' && challenge}
        {tpl === 'seven' && seven}
        {tpl === 'about' && about}
      </div>
    </div>
  )
}
