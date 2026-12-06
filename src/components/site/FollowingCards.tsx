'use client'
// My Schools / My Wrestlers (Kyle 2026-12-06): under the 7 Things card on the home page. The signed-in fan's school and
// followed schools (State rank, next event, last result) and followed wrestlers (school, weight, Whiz Rank, last bout).
// Signed out: a line to sign in and follow. Data: /api/me/following (src/lib/following.ts).
import Link from 'next/link'
import { useEffect, useState } from 'react'
import type { MySchool, MyWrestler } from '@/lib/following'

const RED = '#d4192a'
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border border-slate-200 bg-white">
      <div className="border-b border-slate-200 px-4 py-2.5"><p className="text-[11px] font-black uppercase tracking-widest" style={{ color: RED }}>{title}</p></div>
      {children}
    </section>
  )
}

export function FollowingCards({ gender, stacked }: { gender: 'M' | 'F'; stacked?: boolean }) {
  const [d, setD] = useState<{ signedIn: boolean; schools?: MySchool[]; wrestlers?: MyWrestler[] } | null>(null)
  useEffect(() => { fetch(`/api/me/following?gender=${gender}`).then(r => r.json()).then(setD).catch(() => setD({ signedIn: false })) }, [gender])
  const side = gender === 'F' ? 'girls' : 'boys'
  if (!d) return null
  if (!d.signedIn) return (
    <section className="border border-slate-200 bg-slate-50 px-4 py-4 text-sm text-slate-600">
      <Link href="/signin" className="font-semibold underline">Sign in</Link> or <Link href="/signup" className="font-semibold underline">sign up</Link> to follow your schools and wrestlers — their next events and latest results show here.
    </section>
  )
  return (
    <div className={stacked ? 'space-y-4' : 'grid gap-4 sm:grid-cols-2'}>
      <Card title="My Schools">
        {!d.schools?.length ? <p className="px-4 py-4 text-sm text-slate-500">Follow a school from its page, or pick your school in <Link href="/settings" className="underline">Settings</Link>.</p> : (
          <ul className="divide-y divide-slate-100">
            {d.schools.map(s => (
              <li key={s.id} className="px-4 py-2.5">
                <div className="flex items-center gap-2">
                  {s.rank != null && <span className="text-xs font-bold tabular-nums text-slate-500">#{s.rank}</span>}
                  <Link href={`/${side}/schools/${s.id}`} className="text-sm font-bold text-slate-900 hover:underline">{s.name}</Link>
                  {s.primary && <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Your school</span>}
                </div>
                <p className="mt-0.5 text-xs text-slate-600">
                  {s.next ? <>Next: {day(s.next.date)} · {s.next.href ? <Link href={s.next.href} className="hover:underline">{s.next.label}</Link> : s.next.label}</> : 'Nothing scheduled yet'}
                </p>
                {s.last && <p className="text-xs text-slate-500">Last: <Link href={s.last.href} className="hover:underline">{s.last.label}</Link> · {day(s.last.date)}</p>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card title="My Wrestlers">
        {!d.wrestlers?.length ? <p className="px-4 py-4 text-sm text-slate-500">Follow a wrestler from his profile.</p> : (
          <ul className="divide-y divide-slate-100">
            {d.wrestlers.map(w => (
              <li key={w.id} className="px-4 py-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <Link href={`/wrestler/${w.id}`} className="text-sm font-bold text-slate-900 hover:underline">{w.name}</Link>
                  {w.rank && <span className="shrink-0 text-[11px] font-semibold text-slate-500">{w.rank}</span>}
                </div>
                <p className="text-xs text-slate-500">{[w.school, w.weight].filter(Boolean).join(' · ')}</p>
                {w.last && <p className="text-xs text-slate-600"><span className="font-bold" style={{ color: w.last.won ? '#15803d' : RED }}>{w.last.won ? 'W' : 'L'}</span> {w.last.how} vs {w.last.opponent} · {day(w.last.date)}</p>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
