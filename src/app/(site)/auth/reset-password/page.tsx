'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createSupabaseBrowser } from '@/lib/supabase/client'
import Link from 'next/link'

export default function ResetPasswordPage() {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const router = useRouter()
  // signed in by the emailed link (/auth/confirm)? If not, the link was used, expired or never opened
  const [linkOk, setLinkOk] = useState<boolean | null>(null)
  useEffect(() => {
    const expired = new URLSearchParams(window.location.search).has('expired')
    ;(expired ? Promise.resolve(false) : createSupabaseBrowser().auth.getUser().then(({ data }) => !!data.user)).then(setLinkOk)
  }, [])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')

    if (password !== confirm) { setError('Passwords do not match'); return }
    if (password.length < 6) { setError('Password must be at least 6 characters'); return }

    setLoading(true)
    const supabase = createSupabaseBrowser()
    const { error: updateError } = await supabase.auth.updateUser({ password })

    if (updateError) {
      setError(updateError.message)
      setLoading(false)
      return
    }

    // already signed in by the link; a school (coach) account goes to its coach area (2026-12-11)
    const { data: { user } } = await supabase.auth.getUser()
    const { data: app } = user ? await supabase.from('app_users').select('role').eq('id', user.id).maybeSingle() : { data: null }
    router.push(app?.role === 'school' ? '/coach' : '/')
  }

  if (linkOk === false) {
    return (
      <div className="max-w-sm mx-auto px-4 py-20 text-center">
        <h1 className="text-xl font-bold text-slate-900 mb-4">This link has expired</h1>
        <p className="text-sm text-slate-600 mb-6">Password links work once and expire after a while. Request a new one and use the newest email.</p>
        <Link href="/forgot-password" className="inline-block bg-slate-900 text-white px-5 py-2.5 text-sm font-medium hover:bg-slate-800">Send a new link</Link>
      </div>
    )
  }

  return (
    <div className="max-w-sm mx-auto px-4 py-20">
      <h1 className="text-xl font-bold text-slate-900 mb-6 text-center">Set New Password</h1>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">New Password</label>
          <input
            type="password"
            required
            value={password}
            onChange={e => setPassword(e.target.value)}
            className="w-full border border-slate-300 rounded-none px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Confirm Password</label>
          <input
            type="password"
            required
            value={confirm}
            onChange={e => setConfirm(e.target.value)}
            className="w-full border border-slate-300 rounded-none px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {error && (
          <p className="text-sm text-red-600 bg-red-50 rounded-none px-3 py-2">{error}</p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full bg-slate-900 text-white rounded-none py-2.5 text-sm font-medium hover:bg-slate-800 disabled:opacity-50 transition-colors"
        >
          {loading ? 'Updating...' : 'Update Password'}
        </button>
      </form>

      <p className="text-center text-sm text-slate-500 mt-6">
        <Link href="/signin" className="text-blue-600 hover:underline">Back to Sign In</Link>
      </p>
    </div>
  )
}
