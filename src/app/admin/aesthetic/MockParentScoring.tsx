'use client'
// Parent live scoring, as it is live (Kyle 2026-12-11: "can you show me what this looks like in the aesthetic tool?").
// Sample data (Collingswood boys); copies of the live pieces: the Live Scoring tab's page (src/app/score), the score list
// and its "dual that isn't on the schedule" form (src/components/coach/CoachScore.tsx), the scorer's bar and Submit
// (src/components/matchcard/LiveDual.tsx), sign-up / Settings asks, the coach's Users switch and Admin → Parent duals.
import { useState } from 'react'
import { ParentOnboarding } from './MockAccess'

const label = 'text-[11px] font-bold uppercase tracking-wide text-slate-500'
function Step({ n, title, note, children }: { n: number; title: string; note: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <div><p className={label}>Step {n}</p><h3 className="text-lg font-bold text-slate-900">{title}</h3><p className="text-sm text-slate-500">{note}</p></div>
      <div className="max-w-3xl">{children}</div>
    </section>
  )
}

export function MockParentScoring() {
  const [form, setForm] = useState(true)
  const [submitted, setSubmitted] = useState(false)
  const row = 'flex items-center gap-3 px-3 py-2 text-sm'
  return (
    <div className="space-y-10">
      <div className="border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
        <b>Live now.</b> This is what a parent switched on for scoring sees, with sample data. The <b>Live Scoring</b> tab above shows only for them.
      </div>

      <Step n={1} title="Asking to score" note="At sign-up (after picking a school) or in Settings under their primary school.">
        <div className="border border-slate-200 bg-slate-50 px-3 py-2">
          <p className="text-xs font-medium text-slate-600">Request access to live score for Collingswood?</p>
          <p className="mb-1 text-[11px] text-slate-500">Parents can score matches live from their phone.</p>
          <div className="flex gap-4 text-sm text-slate-700"><label className="flex items-center gap-1.5"><input type="checkbox" defaultChecked />Boys team</label><label className="flex items-center gap-1.5"><input type="checkbox" />Girls team</label></div>
        </div>
      </Step>

      <Step n={2} title="The coach switches them on" note="Coach area → Users → Parents and fans. The head coach flips Scoring. Where the program has no head coach account, you approve instead (step 3). Either way they take Whizzer Scoring 101 before they can score.">
        <div className="divide-y divide-slate-100 border border-slate-200 bg-white text-sm">
          {[['Pappa Ferguson', true, false], ['Linda Carter', false, true], ['Karen Robinson', false, false]].map(([n, on, asked]) => (
            <div key={String(n)} className="flex items-center gap-3 px-3 py-1.5">
              <span className="flex-1">{n}</span>
              <span className="text-xs text-slate-500">Scoring</span>
              <span className={`relative inline-block h-5 w-10 rounded-full ${on ? 'bg-green-600' : 'bg-slate-300'}`}><span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white ${on ? 'left-5' : 'left-0.5'}`} /></span>
              {asked && <span className="rounded bg-blue-100 px-1.5 text-[11px] font-semibold text-blue-800">asked to score</span>}
            </div>
          ))}
        </div>
      </Step>

      {/* Whizzer Scoring 101 (Kyle 2026-12-14): approval, the email, the pop-up, the course, the graduate pop-up and the
          Live Scoring tab joining the menu */}
      <div className="border-l-4 border-emerald-600 pl-4"><ParentOnboarding girls={false} at={3} /></div>

      <Step n={10} title="Live Scoring: their team's matches" note="The Live Scoring tab opens this page (its own header, no coach area).">
        <div className="border border-slate-300 bg-slate-100">
          <div className="flex h-12 items-center gap-3 bg-slate-900 px-4 text-white" style={{ borderBottom: '3px solid #0000FF' }}>
            <div className="flex-1"><b>Collingswood</b> <span className="text-slate-300">· Boys · Live scoring</span></div>
            <span className="text-sm text-slate-300">Back to the site</span>
          </div>
          <div className="space-y-4 p-4">
            <h1 className="text-xl font-bold">Score</h1>
            <p className="text-sm text-slate-600">Pick a match to score it live. Fans following the match see every bout as you score it. When you&apos;re done, Submit sends it to Mat Whizzer, who checks it before it&apos;s the official result.</p>
            {!form ? <button onClick={() => setForm(true)} className="border border-slate-300 bg-white px-3 py-1.5 text-sm">+ Score a dual that isn&apos;t on the schedule</button> : (
              <div className="space-y-2 border border-slate-200 bg-white p-3 text-sm">
                <p className="text-xs text-slate-500">It won&apos;t be live: Mat Whizzer checks it, then puts it on the schedule with your result.</p>
                <div className="flex items-center gap-2">Against <b>Paulsboro</b> <span className="text-xs text-slate-500 underline">change</span></div>
                <div className="flex flex-wrap items-center gap-3"><span className="border border-slate-300 px-2 py-1">12/14/2026</span>{['Home', 'Away', 'Neutral'].map((w, i) => <label key={w} className="flex items-center gap-1"><input type="radio" readOnly checked={i === 1} />{w}</label>)}</div>
                <div className="flex items-center gap-2"><span className="bg-black px-3 py-1 font-semibold text-white">Score it</span><button onClick={() => setForm(false)} className="text-slate-500 underline">Cancel</button></div>
              </div>
            )}
            {[['Today', [['Sat, Dec 12', 'vs. Audubon', 'live', false]]], ['Coming up', [['Wed, Dec 16', '@ Haddon Heights', 'score', false]]], ['Earlier', [['Mon, Dec 14', '@ Paulsboro', 'submitted', true], ['Thu, Dec 10', 'vs. Gloucester City', 'final', false]]]].map(([t, cs]) => (
              <section key={String(t)}>
                <h2 className="mb-1 font-semibold">{String(t)}</h2>
                <div className="divide-y divide-slate-100 border border-slate-200 bg-white">
                  {(cs as [string, string, string, boolean][]).map(([d, l, st, added]) => (
                    <div key={l} className={row}>
                      <span className="w-28 whitespace-nowrap">{d}</span>
                      <span className="flex-1">{l}{added && <span className="ml-2 text-[11px] text-amber-700">not on the schedule · not live</span>}</span>
                      {st === 'live' ? <span className="rounded-full bg-green-600 px-2 text-xs font-bold text-white">Live</span>
                        : st === 'submitted' ? <span className="text-xs text-blue-700">Submitted</span>
                        : st === 'final' ? <span className="text-xs text-emerald-700">Final</span>
                        : <span className="bg-black px-2 py-0.5 text-xs font-bold text-amber-300">Score</span>}
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      </Step>

      <Step n={11} title="Scoring" note="The same scorer the coaches use. A dual on the schedule is live for everyone; one the parent added isn't.">
        <div className="space-y-2 text-xs">
          <div className="rounded-lg border border-green-600 bg-white">
            <div className="flex flex-wrap items-center gap-2 border-b border-green-200 bg-green-50 px-3 py-2">
              <span className="font-semibold text-green-900">● You’re scoring this dual — it’s live for everyone</span>
              <span className="text-slate-600">every weight scored</span>
              <span className="ml-auto border border-slate-400 bg-white px-3 py-1 font-semibold text-slate-700">Stop scoring</span>
              <button onClick={() => setSubmitted(true)} className="bg-emerald-700 px-3 py-1 font-semibold text-white">Submit</button>
            </div>
            <p className="px-3 py-2 text-slate-500">Collingswood 33 – 27 Audubon · the bouts below, as the coach scorer has them</p>
          </div>
          <div className="rounded-lg border border-green-600 bg-white">
            <div className="flex flex-wrap items-center gap-2 border-b border-green-200 bg-green-50 px-3 py-2">
              <span className="font-semibold text-green-900">● You’re scoring this dual. It isn’t live: it’s not on the schedule, so Mat Whizzer checks it first</span>
              <span className="ml-auto border border-slate-400 bg-white px-3 py-1 font-semibold text-slate-700">Stop scoring</span>
              <span className="bg-emerald-700 px-3 py-1 font-semibold text-white">Submit</span>
            </div>
            <p className="px-3 py-2 text-slate-500">Collingswood @ Paulsboro (the dual the parent added)</p>
          </div>
          <p className="text-slate-500">Submit asks: “Submit Audubon 27 – 33 Collingswood? Mat Whizzer checks it, then it&apos;s the official result.” {!submitted && <button onClick={() => setSubmitted(true)} className="underline">Press Submit ↑</button>}</p>
          {submitted && <p className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-blue-900"><b>Submitted</b> (27–33): Mat Whizzer checks a parent&apos;s dual before it&apos;s the official result.</p>}
        </div>
      </Step>

      <Step n={12} title="You check it" note="Admin → Dual Result Import → Parent duals to confirm. Approve = the official dual (a dual the parent added goes on the schedule). Reject = cleared. Coaches' results skip this.">
        <div className="space-y-2">
          {[['Boys · Dec 12', 'Audubon 27 – 33 Collingswood', false], ['Boys · Dec 14', 'Collingswood 30 – 36 Paulsboro', true]].map(([d, s, added]) => (
            <div key={String(s)} className="flex flex-wrap items-center gap-3 border border-slate-200 bg-white px-3 py-2 text-sm">
              <span className="text-slate-500">{d}</span><b>{s}</b>
              {added && <span className="rounded bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-800">not on the schedule</span>}
              <span className="text-xs text-slate-500">by pappa.ferguson@example.com</span>
              <span className="text-xs text-slate-500 underline">bouts ▾</span>
              <span className="ml-auto flex gap-2"><span className="bg-green-700 px-3 py-0.5 text-white">Approve</span><span className="border border-slate-300 px-3 py-0.5">Reject</span></span>
            </div>
          ))}
        </div>
      </Step>
    </div>
  )
}
