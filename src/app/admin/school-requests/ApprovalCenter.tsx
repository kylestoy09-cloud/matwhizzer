'use client'
// Approval Center (Kyle 2026-12-14; was School Requests). Three tabs, each with its own message center:
//   School Requests  what coaches asked for (logos/colors, history disputes, schedule events) + their history uploads
//   Parent Requests  parents asking to live score, and everyone who can
//   School Access    coaches / ADs who reached out for a login, and every school account
// Approving never sends anything by itself: the tab's message box fills with the reply, to edit or send.
// (Parent duals moved to the Dual Result Import: they are a check on that import.)
import { useCallback, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import type { ApprovalTab, Recipient, Template, TemplateKey } from '@/lib/approvalTemplates'
import { MessageCenter, SavedWords, draftFrom, sameWho, EMPTY_DRAFT, type Draft } from './MessageCenter'
import { SchoolRequestsClient } from './SchoolRequestsClient'
import { SchoolUploads } from './SchoolUploads'
import { AccountRequests } from './AccountRequests'
import { ParentScorers } from './ParentScorers'

type Coach = { user_id: string; school_id: number; school: string; program: 'M' | 'F'; access: string; active: boolean; name: string | null; email: string | null; course_done: string | null }
const TABS: [ApprovalTab, string][] = [['requests', 'School Requests'], ['parents', 'Parent Requests'], ['access', 'School Access']]
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '')

/** one tab's draft, with the two ways it gets filled: a reply after an approval, or a person added by hand */
function useDraft(templates: Template[]) {
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT)
  const onReply = (key: TemplateKey, to: Recipient, why: string) => setDraft(draftFrom(templates, key, [to], why))
  const onMessage = (to: Recipient) => setDraft(d => (d.to.some(x => sameWho(x, to)) ? d : { ...d, to: [...d.to, to], why: undefined }))
  return { draft, setDraft, onReply, onMessage }
}

export function ApprovalCenter() {
  const router = useRouter(), sp = useSearchParams()
  const tab = (TABS.find(t => t[0] === sp.get('tab'))?.[0] ?? 'requests') as ApprovalTab
  const [templates, setTemplates] = useState<Template[]>([])
  const [coaches, setCoaches] = useState<Coach[] | null>(null)
  const load = useCallback(() => { fetch('/api/admin/approval-center', { cache: 'no-store' }).then(r => r.json()).then(d => { setTemplates(d.templates ?? []); setCoaches(d.coaches ?? []) }).catch(() => setCoaches([])) }, [])
  useEffect(() => { load() }, [load])
  const req = useDraft(templates), acc = useDraft(templates)
  const coachWho = (c: Coach): Recipient => ({ user_id: c.user_id, email: c.email, name: c.name, school: c.school, team: c.program === 'F' ? 'girls' : 'boys' })
  const td = 'px-3 py-1.5'
  return (
    <div className="max-w-5xl p-6 pb-16">
      <h1 className="text-2xl font-bold">Approval Center</h1>
      <p className="mt-1 text-sm text-slate-600">Everything waiting on a yes or no from you. Approving never sends a message by itself: the reply is put in that tab’s message box for you to edit or send.</p>
      <div className="mt-4 flex border-b border-black text-sm font-bold">
        {TABS.map(([k, label], i) => <button key={k} onClick={() => router.replace(`/admin/school-requests?tab=${k}`, { scroll: false })} className={`px-4 py-2 ${i ? 'border-l border-black' : ''} ${tab === k ? 'bg-black text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>{label}</button>)}
      </div>
      <div className="mt-4">
        {tab === 'requests' && (<>
          <SchoolRequestsClient onReply={req.onReply} onMessage={req.onMessage} />
          <SchoolUploads onReply={req.onReply} onMessage={req.onMessage} />
          <MessageCenter tab="requests" templates={templates} draft={req.draft} setDraft={req.setDraft} reloadTemplates={load} />
        </>)}
        {tab === 'parents' && <ParentScorers templates={templates} reloadTemplates={load} />}
        {tab === 'access' && (<>
          <AccountRequests onReply={(k, to, why) => { acc.onReply(k, to, why); load() }} onMessage={acc.onMessage} />
          <h2 className="mt-6 text-lg font-bold text-slate-900">School accounts {coaches ? `(${coaches.length})` : ''}</h2>
          <p className="text-xs text-slate-500">Every coach, AD and school scorer with a login. Accounts are made and removed on User Profiles.</p>
          {coaches && !coaches.length && <p className="mt-2 text-sm text-slate-400">No school accounts yet.</p>}
          {!!coaches?.length && (
            <table className="mt-2 w-full border border-slate-200 bg-white text-sm">
              <thead><tr className="bg-slate-50 text-left text-xs text-slate-500"><th className={td}>Team</th><th className={td}>Who</th><th className={td}>Access</th><th className={td}>Scoring 101</th><th className={td}></th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {coaches.map(c => (
                  <tr key={`${c.user_id}${c.school_id}${c.program}`} className={c.active ? '' : 'text-slate-400'}>
                    <td className={td}><b>{c.school}</b> <span className="text-slate-500">· {c.program === 'F' ? 'Girls' : 'Boys'}</span></td>
                    <td className={td}>{c.name ?? '—'} <span className="text-xs text-slate-500 [overflow-wrap:anywhere]">{c.email ?? ''}</span></td>
                    <td className={`${td} text-xs`}>{c.access === 'owner' ? 'Head coach / AD' : 'Other user'}{c.active ? '' : ' · off'}</td>
                    <td className={`${td} text-xs`}>{c.course_done ? <span className="text-green-700">done {when(c.course_done)}</span> : <span className="text-amber-700">not taken yet</span>}</td>
                    <td className={`${td} text-right`}><button onClick={() => acc.onMessage(coachWho(c))} className="text-xs text-slate-600 underline">Message</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {(coaches?.length ?? 0) > 1 && <button onClick={() => acc.setDraft({ ...acc.draft, to: [...new Map(coaches!.filter(c => c.active).map(c => [c.user_id, coachWho(c)])).values()], why: undefined })} className="mt-2 text-xs text-slate-600 underline">Message every school account</button>}
          <MessageCenter tab="access" templates={templates} draft={acc.draft} setDraft={acc.setDraft} reloadTemplates={load} />
          {/* what goes out by itself when access is given (Kyle 2026-12-14) */}
          <SavedWords k="access_existing" title="Automatic email: an existing account is given school access" help="Goes out by itself the moment you approve someone who already has a Mat Whizzer account (a brand-new account gets the set-your-password email instead)." templates={templates} reloadTemplates={load} />
          <SavedWords k="access_popup" title="Pop-up: your account now has school access" help="Shown once, the next time they sign in. Its Show me button opens their menu with School Access Panel lit up and a note pointing at it." templates={templates} reloadTemplates={load} />
        </>)}
      </div>
    </div>
  )
}
