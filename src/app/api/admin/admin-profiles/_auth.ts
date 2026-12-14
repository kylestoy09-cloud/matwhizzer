// User Profiles: any admin (Kyle 2026-12-14: "admins have the same access as me - just the admins - there should be
// one admin setting"). There is one admin level; nothing on the admin side is kept to a single account.
import { getAdminUser } from '@/lib/auth/isAdminUser'

export async function checkSuperAdmin() {
  return await getAdminUser()
}
