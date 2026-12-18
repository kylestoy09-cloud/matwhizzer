'use client'
// Social Media's tabs (Kyle 2026-12-08): Rankings (the ranking graphics), Daily Challenge (a day's question) and 7 Things
// (one item of an edition) — each picks a template and downloads a 1080×1080 PNG.
import { useState, type ReactNode } from 'react'

// about (Kyle 2026-12-10): the Mat Whizzer About page, one graphic per paragraph
// create (Kyle 2026-12-18): the free-form post — blank slate, text boxes, photos, stickers, frames (Photo Frames moved in here)
export function SocialTabs({ create, rankings, challenge, seven, about }: { create: ReactNode; rankings: ReactNode; challenge: ReactNode; seven: ReactNode; about: ReactNode }) {
  const [tab, setTab] = useState<'create' | 'rankings' | 'challenge' | 'seven' | 'about'>('create')
  return (
    <div>
      <div className="mb-3 flex flex-wrap border-b border-slate-200">
        {([['create', 'Create'], ['rankings', 'Rankings'], ['challenge', 'Daily Challenge'], ['seven', '7 Things'], ['about', 'About']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold ${tab === k ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{l}</button>
        ))}
      </div>
      {/* Create stays mounted so a post in progress survives a look at another tab */}
      <div className={tab === 'create' ? '' : 'hidden'}>{create}</div>
      <div className={tab === 'rankings' ? 'max-w-4xl' : 'hidden'}>{rankings}</div>
      <div className="max-w-4xl">
        {tab === 'challenge' && challenge}
        {tab === 'seven' && seven}
        {tab === 'about' && about}
      </div>
    </div>
  )
}
