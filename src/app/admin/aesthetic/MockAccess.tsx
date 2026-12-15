'use client'
// Sign-ups, approvals and prizes, as they are live (Kyle 2026-12-14: "i need to see all of this on the aesthetic tool").
// What a person gets and sees at each step: the emails, the sign-in pop-ups, the menu demo, the course graduate pop-up
// and the prize form. Copies of the live pieces, filled with the wording saved right now (Approval Center and Daily
// Challenge → Prize form & messages), so an edit there shows here on reload. Sample people; nothing is sent from here.
//   School access: src/components/site/SchoolAccessWelcome.tsx, HeaderNav account menu, src/lib/approvalMessages.ts
//   Parent scoring: src/components/site/ScoringCoursePopup.tsx, src/app/whizzer-scoring-101/ScoreCourse.tsx
//   Prizes: src/components/challenge/WinnerNotice.tsx, ClaimForm
import { Fragment, useEffect, useState } from 'react'
import { MediaContactBox } from '@/components/site/MediaContactAsk'
import { JOIN_CLASS, JoinLabel, LiveScoringJoinStyle, LiveScoringJoinNote } from '@/components/site/LiveScoringJoin'
import { APPROVAL_TEMPLATES, buttonAfter, fillTemplate, type Template, type TemplateKey } from '@/lib/approvalTemplates'
import { CHALLENGE_MESSAGES, type ChallengeMessageKey } from '@/lib/challenge'
import { ClaimForm } from '@/components/challenge/ChallengeExtras'

const label = 'text-[11px] font-bold uppercase tracking-wide text-slate-500'
const WHO = { name: 'Pat Sample', school: 'Collingswood', team: 'boys' }
type Msgs = Record<ChallengeMessageKey, { subject: string; body: string }>

function Step({ n, title, note, children }: { n: number; title: string; note: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <div><p className={label}>Step {n}</p><h3 className="text-lg font-bold text-slate-900">{title}</h3><p className="text-sm text-slate-500">{note}</p></div>
      <div className="max-w-3xl">{children}</div>
    </section>
  )
}
/** an email as it arrives: from, subject, words, and the button it ends with */
function Email({ subject, body, button, href }: { subject: string; body: string; button?: string; href?: string }) {
  const pars = body.split(/\n{2,}/), at = button && href ? buttonAfter(pars, href) : -1
  const btn = button ? <p><span className="inline-block rounded bg-slate-800 px-5 py-2.5 text-white">{button}</span></p> : null
  return (
    <div className="max-w-xl border border-slate-300 bg-white">
      <div className="border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-500">From <b className="text-slate-700">Mat Whizzer</b> &lt;noreply@matwhizzer.com&gt;<div className="mt-0.5 text-sm font-semibold text-slate-900">{subject}</div></div>
      <div className="space-y-3 px-4 py-3 text-sm text-slate-800">
        {pars.map((p, i) => <Fragment key={i}><p className="whitespace-pre-wrap">{p}</p>{i === at && btn}</Fragment>)}
        {at < 0 && btn}
      </div>
    </div>
  )
}
/** a sign-in pop-up, on a dimmed page */
function Popup({ children }: { children: React.ReactNode }) {
  return <div className="flex justify-center bg-black/40 p-6"><div className="w-full max-w-md border border-slate-300 bg-white shadow-xl"><div className="bg-slate-900 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-white">Message from Mat Whizzer</div>{children}</div></div>
}

export function MockAccess({ girls }: { girls: boolean }) {
  const [tab, setTab] = useState<'school' | 'parent' | 'prize'>('school')
  const [t, setT] = useState<Template[]>(APPROVAL_TEMPLATES)
  const [m, setM] = useState<Msgs>(CHALLENGE_MESSAGES)
  useEffect(() => {
    fetch('/api/admin/approval-center', { cache: 'no-store' }).then(r => r.json()).then(d => { if (d.templates?.length) setT(d.templates) }).catch(() => {})
    fetch('/api/admin/challenge-winners', { cache: 'no-store' }).then(r => r.json()).then(d => { if (d.messages) setM(d.messages) }).catch(() => {})
  }, [])
  const who = { ...WHO, team: girls ? 'girls' : 'boys' }
  const tp = (k: TemplateKey) => { const x = t.find(y => y.key === k) ?? APPROVAL_TEMPLATES.find(y => y.key === k)!; return { subject: fillTemplate(x.subject, who), body: fillTemplate(x.body, who), button: x.link?.text, href: x.link?.href, saved: !!x.saved } }
  const draft = (k: TemplateKey) => (tp(k).saved ? '' : ' (starting words: not saved yet)')
  const cm = (k: ChallengeMessageKey) => ({ subject: m[k].subject.replace(/\{name\}/g, who.name).replace(/\{week\}/g, 'Week 1'), body: m[k].body.replace(/\{name\}/g, who.name).replace(/\{week\}/g, 'Week 1') })
  // the school access menu demo
  const [menu, setMenu] = useState(false), [demo, setDemo] = useState(false), [seen, setSeen] = useState(false)
  const [prize, setPrize] = useState<'first' | 'random'>('first')
  const [got, setGot] = useState<string | null>(null)
  const dd = girls ? 'bg-rose-800 border-rose-700' : 'bg-slate-800 border-slate-700'
  const item = 'block w-full px-4 py-3 text-left text-sm text-slate-100'
  return (
    <div className="space-y-8">
      <div className="border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
        <b>Live now.</b> What a person gets and sees after you approve them or send a prize message, with a sample person. The wording is what is saved right now; change it on the Approval Center or on Daily Challenge → Prize form &amp; messages and reload.
      </div>
      <div className="flex border-b border-black text-sm font-bold">
        {([['school', 'School access'], ['parent', 'Parent scoring'], ['prize', 'Daily Challenge prize']] as const).map(([k, l], i) => <button key={k} onClick={() => setTab(k)} className={`px-4 py-2 ${i ? 'border-l border-black' : ''} ${tab === k ? 'bg-black text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>{l}</button>)}
      </div>

      {tab === 'school' && (<div className="space-y-10">
        <Step n={1} title="You approve" note="Approval Center → School Access → Approve. Two things go out by themselves, depending on the account; your own reply waits in the message box.">
          <div className="border border-slate-200 bg-white px-3 py-2 text-sm"><b>{who.name}</b> <span title="This email already has a Mat Whizzer account" className="font-bold text-green-700">✓</span> <span className="text-slate-600">pat@example.com</span> · Head coach · {girls ? 'Girls' : 'Boys'} · <b>{who.school}</b> <span className="ml-2 bg-green-700 px-3 py-0.5 text-xs font-semibold text-white">Approve…</span></div>
          <p className="mt-1 text-xs text-slate-500">The green ✓ between the name and the email means that email already has a Mat Whizzer account. No ✓: a new account is made.</p>
        </Step>
        <Step n={2} title="Automatic email: they already had an account" note={`Goes out the moment you approve. Worded on Approval Center → School Access${draft('access_existing')}.`}>
          <Email {...tp('access_existing')} />
        </Step>
        <Step n={3} title="Automatic email: a brand-new account" note="Instead of the one above. This one is the site’s set-your-password email; its wording isn’t on the Approval Center.">
          <Email subject="You're invited to Mat Whizzer" body={`Your Mat Whizzer coach account for ${who.school} ${who.team} wrestling is ready. Set your password to get started.`} button="Set your password" />
        </Step>
        <Step n={4} title="Your approval reply" note={`Only if you press Send in the message box. The same words also pop up on the site for them${draft('access_on')}.`}>
          <Email {...tp('access_on')} />
        </Step>
        <Step n={5} title="Pop-up the next time they sign in" note={`Shown once. Press Show me to run the demo they get${draft('access_popup')}.`}>
          {seen && !menu ? <button onClick={() => { setSeen(false); setDemo(false) }} className="border border-slate-300 px-3 py-1 text-sm">Show the pop-up again</button> : !seen ? (
            <Popup>
              <div className="px-4 py-3">
                <h2 className="text-lg font-bold text-slate-900">{tp('access_popup').subject}</h2>
                <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{tp('access_popup').body}</p>
                <div className="mt-4 flex items-center gap-3">
                  <button onClick={() => { setSeen(true); setMenu(true); setDemo(true) }} className="bg-emerald-700 px-4 py-1.5 text-sm font-semibold text-white">Show me where it is →</button>
                  <button onClick={() => setSeen(true)} className="ml-auto text-sm text-slate-500 underline">Got it</button>
                </div>
              </div>
            </Popup>
          ) : null}
        </Step>
        <Step n={6} title="The demo: their menu opens by itself" note="The account menu at the top of the site, with School Access Panel lit up and a note pointing at it. It stays in their menu from then on and opens their School Profile.">
          <div className={`flex min-h-64 items-start justify-end gap-2 p-3 ${girls ? 'bg-rose-900' : 'bg-slate-900'}`}>
            {menu && demo && (
              <div className="mt-[68px] w-56 border border-emerald-700 bg-white p-3 text-left shadow-xl">
                <p className="text-sm font-bold text-slate-900">This is new</p>
                <p className="mt-1 text-xs text-slate-700">School Access Panel is in this menu whenever you’re signed in. It opens your School Profile.</p>
                <button onClick={() => setDemo(false)} className="mt-2 bg-black px-3 py-1 text-xs font-semibold text-white">Got it</button>
              </div>
            )}
            <div>
              <div className="flex justify-end"><button onClick={() => { setMenu(v => !v); setDemo(false) }} className="flex items-center gap-1.5 px-2 py-1 text-sm text-slate-300 hover:bg-white/10"><span className="flex h-7 w-7 items-center justify-center bg-white/20"><svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" /></svg></span>patsample</button></div>
              {menu && (
                <div className={`mt-1 w-44 border border-black ${dd}`}>
                  <div className="border-b border-white/10 px-4 py-2"><p className="text-xs text-slate-400">Signed in as</p><p className="truncate text-sm font-medium text-white">patsample</p></div>
                  <span className={`${item} font-semibold text-white ${demo ? 'animate-pulse bg-emerald-600 outline outline-2 outline-emerald-300' : ''}`}>School Access Panel</span>
                  <span className={item}>Settings</span>
                  <span className={item}>Sign Out</span>
                </div>
              )}
            </div>
          </div>
          {!menu && <p className="mt-1 text-xs text-slate-500">Press Show me in step 5, or the menu button here.</p>}
        </Step>
        <Step n={7} title="Media contact pop-up" note="Once a day when they come to the site signed in, until they press Yes or it has been asked 10 times. It stops for good once you tick Media contact for the program in School Contacts, or once the program live scores a match with our score tool.">
          <MediaDemo school={`${who.school} ${girls ? 'girls' : 'boys'}`} />
        </Step>
        <Step n={8} title="Help, in their School Profile" note="A new Help item under Downloads in the side bar. The form emails info@matwhizzer.com (replying answers the coach) and shows in your notifications.">
          <div className="max-w-md border border-slate-300 bg-white p-4 text-sm">
            <b className="text-base">Help</b>
            <p className="mt-1 text-slate-600">Something not working, or a question? Send it here. It goes to info@matwhizzer.com with your name and school, and we answer by email.</p>
            <div className="mt-2 border border-slate-300 px-2 py-1.5 text-slate-400">What’s it about? Roster, schedule, scoring, an import…</div>
            <div className="mt-2 h-20 border border-slate-300 px-2 py-1.5 text-slate-400">Your message</div>
            <span className="mt-2 inline-block bg-emerald-700 px-5 py-1.5 font-semibold text-white">Send</span>
          </div>
        </Step>
        <Step n={9} title="On your side" note="Their account moves from the Users tab to the Schools tab on User Profiles, and shows under School accounts on the Approval Center.">
          <div className="border border-slate-200 bg-white px-3 py-1.5 text-sm"><b>{who.school}</b> <span className="text-slate-500">· {girls ? 'Girls' : 'Boys'}</span> &nbsp; {who.name} <span className="text-xs text-slate-500">pat@example.com</span> &nbsp; <span className="text-xs">Head coach / AD</span></div>
        </Step>
      </div>)}

      {tab === 'parent' && <ParentOnboarding girls={girls} />}

      {tab === 'prize' && (<div className="space-y-10">
        <div className="flex items-center gap-1.5 text-xs"><b>Winner:</b>{(['first', 'random'] as const).map(k => <button key={k} onClick={() => setPrize(k)} className={`border px-2.5 py-0.5 font-medium ${prize === k ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 text-slate-600'}`}>{k === 'first' ? 'First place' : 'Random winner'}</button>)}</div>
        <Step n={1} title="Your message, as an email" note="Daily Challenge → Leaderboard → Message first place, or Send random winner message on any player."><Email {...cm(prize)} button="Sign in to claim your prize" /></Step>
        <Step n={2} title="Pop-up the next time they sign in" note="Your message, then the prize form. A working copy: fill it in and press Submit to see what they see next.">
          <div className="bg-black/40 p-4"><div className="mx-auto w-full max-w-lg border border-slate-300 bg-white shadow-xl"><div className="flex items-center bg-slate-900 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-white">Message from Mat Whizzer<span className="ml-auto font-normal normal-case underline">Later</span></div><div className="border-b border-slate-200 px-4 py-3"><h2 className="text-lg font-bold text-slate-900">{cm(prize).subject}</h2><p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{cm(prize).body}</p></div><ClaimForm key={prize} demo={prize === 'first' ? 'top' : 'random'} words={m.form} /></div></div>
        </Step>
        <Step n={3} title="You mail it" note="Their size and address show on the Winners tab (and a Prize to mail notification). You tick Mailed."><div className="border border-slate-200 bg-white px-3 py-2 text-xs"><b className="text-sm">{who.name}</b> &nbsp; Pat Sample · size L · 12 Main St, Collingswood 08108 &nbsp; <label className="ml-2"><input type="checkbox" readOnly checked /> Mailed</label></div></Step>
        <Step n={4} title="A week later: did it arrive?" note="Pops up the next time they sign in, 7 days after Mailed. Yes deletes their name, size and address. Not yet sends you a notification. No answer: deleted by itself 45 days after mailing.">
          <Popup><div className="px-4 py-4">{got ? <><p className="text-sm text-slate-800">{got}</p><button onClick={() => setGot(null)} className="mt-4 bg-black px-4 py-1.5 text-sm font-semibold text-white">Close</button></> : <><h2 className="text-lg font-bold text-slate-900">Did your Daily Challenge prize arrive?</h2><p className="mt-2 text-sm text-slate-700">We mailed your Week 1 prize on December 15. Once you tell us it arrived, we delete your name, size and address.</p><div className="mt-4 flex flex-wrap items-center gap-3"><button onClick={() => setGot('Great! Your name, size and address have been deleted.')} className="bg-emerald-700 px-4 py-1.5 text-sm font-semibold text-white">Yes, I got it</button><button onClick={() => setGot('Thanks for telling us. We’ll look into it.')} className="border border-slate-400 px-4 py-1.5 text-sm font-semibold text-slate-700">Not yet</button></div></>}</div></Popup>
        </Step>
      </div>)}
    </div>
  )
}

/** the parent's steps from approval to the Live Scoring tab; `at` = the first step's number (also on the "A parent who
 *  scores" page, src/app/admin/aesthetic/MockParentScoring.tsx) */
export function ParentOnboarding({ girls, at = 1 }: { girls: boolean; at?: number }) {
  const [t, setT] = useState<Template[]>(APPROVAL_TEMPLATES)
  useEffect(() => { fetch('/api/admin/approval-center', { cache: 'no-store' }).then(r => r.json()).then(d => { if (d.templates?.length) setT(d.templates) }).catch(() => {}) }, [])
  const who = { ...WHO, team: girls ? 'girls' : 'boys' }
  const tp = (k: TemplateKey) => { const x = t.find(y => y.key === k) ?? APPROVAL_TEMPLATES.find(y => y.key === k)!; return { subject: fillTemplate(x.subject, who), body: fillTemplate(x.body, who), button: x.link?.text, href: x.link?.href, saved: !!x.saved } }
  const draft = (k: TemplateKey) => (tp(k).saved ? '' : ' (starting words: not saved yet)')
  const [grad, setGrad] = useState(false)
  const [join, setJoin] = useState(0), [note, setNote] = useState(true)
  return (
    <div className="space-y-10">
        <Step n={at + 0} title="You approve" note="Approval Center → Parent Requests → Approve (asks to confirm). Nothing goes out by itself: the reply below is put in the message box.">
          <div className="border border-slate-200 bg-white px-3 py-2 text-sm"><b>{who.school}</b> <span className="text-slate-500">· {girls ? 'Girls' : 'Boys'}</span> &nbsp; {who.name} <span className="ml-2 bg-green-700 px-3 py-0.5 text-xs font-semibold text-white">Approve</span></div>
        </Step>
        <Step n={at + 1} title="Your approval email" note={`Sent when you press Send${draft('scoring_on')}.`}><Email {...tp('scoring_on')} /></Step>
        <Step n={at + 2} title="Pop-up on every visit until the course is done" note={`Later hides it for that visit${draft('scoring_course')}.`}>
          <Popup><div className="px-4 py-3"><h2 className="text-lg font-bold text-slate-900">{tp('scoring_course').subject}</h2><p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{tp('scoring_course').body}</p><div className="mt-4 flex items-center gap-3"><a href="/whizzer-scoring-101" target="_blank" rel="noreferrer" className="bg-emerald-700 px-4 py-1.5 text-sm font-semibold text-white">Take Whizzer Scoring 101 →</a><span className="ml-auto text-sm text-slate-500 underline">Later</span></div></div></Popup>
        </Step>
        <Step n={at + 3} title="The course" note="Five lessons on the real score tool, then a practice bout. Opens the live course in a new tab.">
          <a href="/whizzer-scoring-101" target="_blank" rel="noreferrer" className="inline-block border border-slate-900 px-3 py-1.5 text-sm font-semibold">Open Whizzer Scoring 101 →</a>
        </Step>
        <Step n={at + 4} title="Graduate pop-up" note="After the last lesson and the practice bout. Accept sends them to the home page, and Live Scoring is in their header from then on. (This wording is in the code: tell me what it should say.)">
          {grad ? <button onClick={() => setGrad(false)} className="border border-slate-300 px-3 py-1 text-sm">Show it again</button> : (
            <div className="flex justify-center bg-black/50 p-6"><div className="w-full max-w-md border border-slate-300 bg-white shadow-xl"><div className="bg-slate-900 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-amber-300">Whizzer Scoring 101</div><div className="px-5 py-5 text-center"><div className="text-4xl">🎓</div><h2 className="mt-2 text-xl font-bold text-slate-900">Congrats, scoring grad!</h2><p className="mt-2 text-sm text-slate-700">You finished every lesson and scored your practice bout. Accept scoring access and Live Scoring opens on your account.</p><button onClick={() => { setGrad(true); setJoin(n => n + 1) }} className="mt-4 bg-emerald-700 px-5 py-2 text-sm font-bold text-white">Accept scoring access</button></div></div></div>
          )}
        </Step>
        <Step n={at + 5} title="Live Scoring joins their menu" note="They land on the home page and the Live Scoring tab pushes its way into the front of the header row: two arms shove the rest of the menu over in three heaves, it pops, then glows, with a line saying it’s new. Played once. Press Accept in the step above, or Replay.">
          <div key={join}>
            {join > 0 && <LiveScoringJoinStyle />}
            <div className={girls ? 'bg-rose-900' : 'bg-slate-900'}>
              {join > 0 && note && <LiveScoringJoinNote onClose={() => setNote(false)} />}
              <div className={`${girls ? 'bg-rose-800' : 'bg-slate-800'} overflow-x-auto border-b border-black`}>
                <div className="flex items-center gap-0.5 whitespace-nowrap px-3 py-1.5">
                  {join > 0 && <span className={`px-3 py-1 text-sm text-white/70 ${JOIN_CLASS}`}><JoinLabel on>Live Scoring</JoinLabel></span>}
                  {['Home', 'Schedule', 'Standings', 'Leaderboards', 'Tournaments', 'Post Season', 'H2H', 'Insight'].map((l, n) => <span key={l} className={`px-3 py-1 text-sm ${n === 0 ? 'font-semibold text-white underline underline-offset-4' : 'text-white/70'}`}>{l}</span>)}
                </div>
              </div>
            </div>
          </div>
          <button onClick={() => { setNote(true); setJoin(n => n + 1) }} className="mt-2 border border-slate-900 px-3 py-1 text-sm font-semibold">{join ? 'Replay' : 'Play it'}</button>
        </Step>
        <Step n={at + 6} title="If you turn scoring off" note={`Turn off asks to confirm; this note is put in the message box to send or not${draft('scoring_off')}.`}><Email {...tp('scoring_off')} /></Step>
    </div>
  )
}

/** The parent click-through's first two screens (Kyle 2026-12-14: "the demo is not click through like we discuss"):
 *  their inbox with the approval email, then the site with the take-the-course pop-up. Each is clicked to go on, as the
 *  parent would. The course, the graduate pop-up and the tab joining the menu follow in MockSite. */
export function ParentFlowOverlay({ step, girls, onNext, onClose }: { step: 'email' | 'popup'; girls: boolean; onNext: () => void; onClose: () => void }) {
  const [t, setT] = useState<Template[]>(APPROVAL_TEMPLATES)
  useEffect(() => { fetch('/api/admin/approval-center', { cache: 'no-store' }).then(r => r.json()).then(d => { if (d.templates?.length) setT(d.templates) }).catch(() => {}) }, [])
  const who = { ...WHO, team: girls ? 'girls' : 'boys' }
  const tp = (k: TemplateKey) => { const x = t.find(y => y.key === k) ?? APPROVAL_TEMPLATES.find(y => y.key === k)!; return { subject: fillTemplate(x.subject, who), body: fillTemplate(x.body, who), button: x.link?.text ?? 'Take Whizzer Scoring 101', href: x.link?.href ?? '/whizzer-scoring-101' } }
  if (step === 'email') {
    const e = tp('scoring_on'), pars = e.body.split(/\n{2,}/), at = buttonAfter(pars, e.href)
    const btn = <p><button onClick={onNext} className="rounded bg-slate-800 px-5 py-2.5 text-white ring-4 ring-emerald-300">{e.button}</button></p>
    return (
      <div className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-slate-700/80 p-4" role="dialog" aria-modal="true">
        <div className="my-8 w-full max-w-xl bg-white shadow-2xl">
          <div className="flex items-center bg-slate-200 px-4 py-2 text-xs font-semibold text-slate-600">Their inbox<button onClick={onClose} className="ml-auto underline">Close the click-through</button></div>
          <div className="border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-500">From <b className="text-slate-700">Mat Whizzer</b> &lt;noreply@matwhizzer.com&gt;<div className="mt-0.5 text-sm font-semibold text-slate-900">{e.subject}</div></div>
          <div className="space-y-3 px-4 py-3 text-sm text-slate-800">
            {pars.map((p, i) => <Fragment key={i}><p className="whitespace-pre-wrap">{p}</p>{i === at && btn}</Fragment>)}
            {at < 0 && btn}
          </div>
        </div>
      </div>
    )
  }
  const p = tp('scoring_course')
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-md border border-slate-300 bg-white shadow-xl">
        <div className="bg-slate-900 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-white">Message from Mat Whizzer</div>
        <div className="px-4 py-3">
          <h2 className="text-lg font-bold text-slate-900">{p.subject}</h2>
          <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{p.body}</p>
          <div className="mt-4 flex items-center gap-3">
            <button onClick={onNext} className="bg-emerald-700 px-4 py-1.5 text-sm font-semibold text-white">{p.button} →</button>
            <button onClick={onClose} className="ml-auto text-sm text-slate-500 underline">Later</button>
          </div>
        </div>
      </div>
    </div>
  )
}

/** both media contact pop-ups, with what each answer does */
function MediaDemo({ school }: { school: string }) {
  const [said, setSaid] = useState<Record<string, string>>({})
  const rows = [
    ['ask', 'The question', { yes: 'Yes, added: not asked again. If they then wrestle a dual and you still haven’t ticked Media contact, they get the second pop-up.', no: 'Not yet: asked again the next day they visit, up to 10 times.' }],
    ['missing', 'After a Yes, when they have wrestled and no results reached us', { yes: 'Yes, we’re listed: the watch starts over from today.', no: 'I’ll check: back to the daily question.' }],
  ] as const
  return (
    <div className="grid gap-6 md:grid-cols-2">
      {rows.map(([k, title, what]) => (
        <div key={k}>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</p>
          <MediaContactBox inline show={k} schools={[school]} onAnswer={a => setSaid({ ...said, [k]: what[a] })} />
          <p className="mt-1 min-h-[2.5rem] text-xs text-emerald-800">{said[k] ?? 'Press a button to see what happens.'}</p>
        </div>
      ))}
    </div>
  )
}
