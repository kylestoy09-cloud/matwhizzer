'use client'

import { usePathname } from 'next/navigation'
import { SevenListFooter } from '@/components/site/SevenThingsList'

// our social accounts (Kyle 2026-12-06, each checked against the live profile): the footer's top row on every page
const SOCIAL = [
  { label: 'Instagram', href: 'https://www.instagram.com/matwhizzer/', path: 'M12 2.2c3.2 0 3.6 0 4.8.1 3.3.1 4.8 1.7 4.9 4.9.1 1.3.1 1.6.1 4.8s0 3.6-.1 4.8c-.1 3.2-1.7 4.8-4.9 4.9-1.3.1-1.6.1-4.8.1s-3.6 0-4.8-.1c-3.3-.1-4.8-1.7-4.9-4.9C2.2 15.6 2.2 15.2 2.2 12s0-3.6.1-4.8C2.4 3.9 3.9 2.4 7.2 2.3 8.4 2.2 8.8 2.2 12 2.2zM12 0C8.7 0 8.3 0 7.1.1 2.7.3.3 2.7.1 7.1 0 8.3 0 8.7 0 12s0 3.7.1 4.9c.2 4.4 2.6 6.8 7 7 1.2.1 1.6.1 4.9.1s3.7 0 4.9-.1c4.4-.2 6.8-2.6 7-7 .1-1.2.1-1.6.1-4.9s0-3.7-.1-4.9c-.2-4.4-2.6-6.8-7-7C15.7 0 15.3 0 12 0zm0 5.8a6.2 6.2 0 100 12.4 6.2 6.2 0 000-12.4zM12 16a4 4 0 110-8 4 4 0 010 8zm6.4-11.8a1.4 1.4 0 100 2.9 1.4 1.4 0 000-2.9z' },
  { label: 'Facebook', href: 'https://www.facebook.com/profile.php?id=61588554634295', path: 'M24 12.07C24 5.41 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.04V9.41c0-3.02 1.8-4.7 4.54-4.7 1.31 0 2.68.24 2.68.24v2.97h-1.5c-1.5 0-1.96.93-1.96 1.89v2.26h3.32l-.53 3.5h-2.8V24C19.62 23.1 24 18.1 24 12.07z' },
  { label: 'TikTok', href: 'https://www.tiktok.com/@matwhizzer', path: 'M12.53.02C13.84 0 15.14.01 16.44 0c.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z' },
  { label: 'X', href: 'https://x.com/matwhizzer', path: 'M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.66l-5.21-6.82-5.97 6.82H1.68l7.73-8.84L1.25 2.25h6.83l4.71 6.23 5.45-6.23zm-1.16 17.52h1.83L7.08 4.13H5.12l11.96 15.64z' },
]

export function Footer() {
  const pathname = usePathname()
  const isGirls = pathname.startsWith('/girls')
  const bg = isGirls ? 'bg-rose-900' : 'bg-slate-900'

  return (
    // the social links on top, then three centered lines (Kyle 2026-12-06): the copyright, then "See something? Say
    // something!", then Feedback
    <footer className={`${bg} text-slate-400 text-xs text-center py-4 flex flex-col items-center gap-1`}>
      <div className="mb-2 flex items-center gap-5">
        {SOCIAL.map(s => (
          <a key={s.label} href={s.href} target="_blank" rel="noopener noreferrer" aria-label={`Mat Whizzer on ${s.label}`} title={s.label}
            className="text-slate-300 hover:text-white transition-colors">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden><path d={s.path} /></svg>
          </a>
        ))}
      </div>
      <span>&copy; 2026 Mat Whizzer LLC. All rights reserved.</span>
      <span>See something? Say something!</span>
      <a href="/feedback" className="hover:text-slate-200 transition-colors underline underline-offset-2">Feedback</a>
      {/* on the 7 Things List: one click off, on every page (Kyle 2026-12-09) */}
      <SevenListFooter />
    </footer>
  )
}
