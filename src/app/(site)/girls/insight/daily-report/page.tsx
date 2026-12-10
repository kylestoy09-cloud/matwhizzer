import { DailyReport } from '@/components/insight/DailyReport'

// Insight → Daily Report: the 7 Things (?date= the day an edition was published; the newest by default) and the Weekly
// Report (?view=weekly&tab=upcoming|week&week= any day of the week)
export default async function Page({ searchParams }: { searchParams: Promise<{ date?: string; view?: string; tab?: string; week?: string }> }) {
  const { date, view, tab, week } = await searchParams
  return <DailyReport side="girls" date={date} view={view} tab={tab} week={week} />
}
