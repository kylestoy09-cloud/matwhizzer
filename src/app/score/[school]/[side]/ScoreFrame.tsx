'use client'
// the coach area's Score pages, under /score (parent live scoring, Kyle 2026-12-11): their links stay here
import { CoachProvider } from '@/components/coach/CoachContext'

export function ScoreFrame({ base, children }: { base: string; children: React.ReactNode }) {
  return <CoachProvider value={{ base, demo: false }}>{children}</CoachProvider>
}
