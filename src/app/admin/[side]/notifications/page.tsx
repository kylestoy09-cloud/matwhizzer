// Notifications (Kyle 2026-12-13): everything waiting on us for this side, each with a link to where it is handled.
// The bell under the wrench in the panel shows how many. src/lib/adminNotifications.ts.
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { isAdminSide } from '@/lib/admin-side'
import { adminNotifications } from '@/lib/adminNotifications'

export const dynamic = 'force-dynamic'

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '')

export default async function Page({ params }: { params: Promise<{ side: string }> }) {
  const { side } = await params
  if (!isAdminSide(side)) notFound()
  if (!await getAdminUser()) redirect('/admin/login')
  const items = await adminNotifications(side === 'girls' ? 'F' : 'M', createSupabaseAdmin())
  return (
    <div className="max-w-4xl space-y-3 p-4 sm:p-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">{side === 'girls' ? 'Girls' : 'Boys'} Notifications{items.length ? ` (${items.length})` : ''}</h1>
        <p className="text-sm text-slate-500">Everything waiting on us for the {side} side, newest first. Each one leaves this list when it is handled.</p>
      </div>
      {!items.length ? <p className="border border-slate-200 bg-slate-50 px-3 py-4 text-sm text-slate-600">Nothing waiting.</p> : (
        <div className="overflow-x-auto border border-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-3 py-1 text-left text-xs font-semibold uppercase text-slate-500">When</th>
                <th className="px-3 py-1 text-left text-xs font-semibold uppercase text-slate-500">Type</th>
                <th className="px-3 py-1 text-left text-xs font-semibold uppercase text-slate-500">What</th>
                <th className="px-3 py-1" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((n, i) => (
                <tr key={i}>
                  <td className="whitespace-nowrap px-3 py-1 text-slate-500">{when(n.at)}</td>
                  <td className="whitespace-nowrap px-3 py-1 font-medium text-slate-700">{n.kind}</td>
                  <td className="px-3 py-1 text-slate-900">{n.title}{n.detail ? <div className="text-xs text-slate-500">{n.detail}</div> : null}</td>
                  <td className="whitespace-nowrap px-3 py-1 text-right"><Link href={n.href} className="font-semibold text-blue-700 underline">Open →</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
