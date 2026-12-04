'use client'
// The dashboards' frame. The workspace has tabs (Kyle 2026-12-04): School List is always there and always first; a
// dashboard's own page (e.g. the postseason status) next; each task you open gets its own tab, kept open (and kept as
// you left it) until you close it with ×. Clicking a task opens or brings forward its tab.
import { Suspense, useEffect, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { createSupabaseBrowser } from '@/lib/supabase/client'
import { useAdminGender } from '@/components/admin/AdminGenderContext'
import { GlobalTaskPanel } from './GlobalTaskPanel'
import { Workspace } from './Workspace'
import { SchoolDirectoryWorkspace } from './tools/SchoolDirectoryWorkspace'
import { SchoolDirectoryWorkspaceGirls } from './tools/SchoolDirectoryWorkspaceGirls'
import type { Task } from './GlobalTaskPanel'

type Props = {
  dashboard: 'preseason' | 'season' | 'postseason' | 'offseason' | 'calendar'
  header: React.ReactNode
  /** the dashboard's own page, a tab after School List */
  defaultContent?: React.ReactNode
  defaultLabel?: string
}

function SchoolListTab() {
  const { gender } = useAdminGender()
  const [s, setS] = useState<{ M: number; F: number; coach: number } | null>(null)
  useEffect(() => { fetch('/api/admin/dashboard-seasons').then(r => r.json()).then(d => { if (!d.error) setS(d) }).catch(() => {}) }, [])
  if (!s) return <p className="p-6 text-sm text-slate-400">Loading the school list…</p>
  return gender === 'F'
    ? <SchoolDirectoryWorkspaceGirls key="F" seasonId={s.F} coachSeasonId={s.coach} />
    : <SchoolDirectoryWorkspace key="M" seasonId={s.M} coachSeasonId={s.coach} />
}

function DashboardShellInner({ dashboard, header, defaultContent, defaultLabel = 'Overview' }: Props) {
  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const taskId = searchParams.get('task')

  const [openTasks, setOpenTasks] = useState<Task[]>([])
  const [active, setActive] = useState<string>(taskId ?? 'schools')   // 'schools' | 'own' | a task id
  const [currentUser, setCurrentUser] = useState('')
  const supabase = createSupabaseBrowser()

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setCurrentUser(data.user?.email ?? ''))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // a task picked in the task panel (?task=) opens its tab, or brings it forward
  useEffect(() => {
    if (!taskId) return
    setActive(taskId)
    if (openTasks.some(t => t.id === taskId)) return
    supabase.from('admin_tasks').select('*').eq('id', taskId).single()
      .then(({ data }) => { if (data) setOpenTasks(ts => ts.some(t => t.id === taskId) ? ts : [...ts, data as Task]) })
  }, [taskId]) // eslint-disable-line react-hooks/exhaustive-deps

  const show = (key: string) => {
    setActive(key)
    // the address follows the tab, so a reload comes back to it
    router.replace(key === 'schools' || key === 'own' ? pathname : `${pathname}?task=${key}`, { scroll: false })
  }
  const close = (id: string) => {
    setOpenTasks(ts => ts.filter(t => t.id !== id))
    if (active === id) show('schools')
  }
  const activeTask = openTasks.find(t => t.id === active) ?? null
  const tab = (on: boolean) => `flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${on ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-400 hover:text-slate-700'}`

  return (
    <div className="p-4 flex flex-col gap-4" style={{ minHeight: 'calc(100vh - 3rem)', minWidth: 1400 }}>

      {/* Header card */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {header}
      </div>

      {/* Body: task card + workspace card */}
      <div className="flex gap-4 flex-1">

        {/* Task card — global task panel */}
        <div className="w-72 shrink-0 bg-white rounded-xl border border-slate-200 shadow-sm flex flex-col overflow-hidden" style={{ minHeight: 400 }}>
          {currentUser && <GlobalTaskPanel currentUser={currentUser} dashboard={dashboard} />}
        </div>

        {/* Workspace card: tabs */}
        <div className="flex-1 min-w-0 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col" style={{ minHeight: 400 }}>
          <div className="flex shrink-0 items-end gap-1 overflow-x-auto border-b border-slate-200 px-2">
            <button onClick={() => show('schools')} className={tab(active === 'schools')}>School List</button>
            {defaultContent && <button onClick={() => show('own')} className={tab(active === 'own')}>{defaultLabel}</button>}
            {openTasks.map(t => (
              <span key={t.id} className={tab(active === t.id)}>
                <button onClick={() => show(t.id)} className="max-w-[220px] truncate">{t.title}</button>
                <button onClick={() => close(t.id)} aria-label={`Close ${t.title}`} className="text-slate-300 hover:text-red-600">×</button>
              </span>
            ))}
          </div>
          {activeTask?.description && (
            <p className="shrink-0 border-b border-slate-100 px-4 py-2 text-xs text-slate-400">{activeTask.description}</p>
          )}
          {/* every open tab stays mounted (hidden when not shown), so switching back keeps your place */}
          <div className="flex-1 overflow-auto">
            <div hidden={active !== 'schools'} className="p-6"><SchoolListTab /></div>
            {defaultContent && <div hidden={active !== 'own'} className="p-6">{defaultContent}</div>}
            {openTasks.map(t => <div key={t.id} hidden={active !== t.id} className="h-full"><Workspace task={t} /></div>)}
          </div>
        </div>

      </div>
    </div>
  )
}

export function DashboardShell(props: Props) {
  return (
    <Suspense fallback={null}>
      <DashboardShellInner {...props} />
    </Suspense>
  )
}
