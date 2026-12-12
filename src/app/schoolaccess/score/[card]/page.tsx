'use client'
// The demo's scorer (Kyle 2026-12-11: "let users score a match that always resets"): a match not wrestled before today
// starts fresh every time its page opens.
import { useState } from 'react'
import { notFound, useParams } from 'next/navigation'
import { CoachScorer } from '@/components/coach/CoachScore'
import { DemoTour } from '@/components/coach/demo/DemoTour'
import { demoCard, resetDemoCard, DEMO_ME, DEMO_SCHOOL } from '@/lib/demo/demoServer'

export default function Page() {
  const { card } = useParams<{ card: string }>()
  // before the scorer asks for the match's state
  useState(() => { resetDemoCard(card); return true })
  const c = demoCard(card)
  if (!c) notFound()
  return <>
    <CoachScorer schoolId={DEMO_SCHOOL} program="M" side="boys" card={card} me={DEMO_ME} defaultMode="estimate"
      date={c.date} awayId={c.awayId} homeId={c.homeId} awayName={c.awayName} homeName={c.homeName} />
    <DemoTour />
  </>
}
