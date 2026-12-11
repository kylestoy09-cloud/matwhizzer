import { redirect } from 'next/navigation'

// Admin Profiles is User Profiles since 2026-12-11 (three levels: admin, school, user)
export default function Page() { redirect('/admin/user-profiles') }
