'use client'
// Insight → 7 Things (Kyle 2026-12-08): the edition as the home card draws it; its date (above the No. box) opens a
// calendar — the day picked shows the article published that day (?date=).
import { useRouter } from 'next/navigation'
import { SevenThingsCard } from '@/components/site/rankings/SevenThingsCard'
import type { PublicEdition } from '@/lib/sevenThingsShared'

export function InsightSevenThings({ gender, base, edition, value, min, max }: { gender: 'M' | 'F'; base: string; edition: PublicEdition | null; value: string; min?: string; max?: string }) {
  const router = useRouter()
  return <SevenThingsCard gender={gender} edition={edition} key={`7-${edition?.id ?? 'pre'}`}
    datePick={{ value, min, max, onPick: d => router.push(`${base}?date=${d}`) }} />
}
