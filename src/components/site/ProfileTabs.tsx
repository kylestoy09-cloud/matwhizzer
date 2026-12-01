'use client'
// Wrestler profile tabs (Kyle 2026-11-30): NJSIAA | College | World, each the same layout (table at top, medal bin,
// then records). Only the tabs with data exist. All panels are rendered on the server (the page stays cached); this
// only switches which one shows. Standard tab row: src/components/site/SiteTabs.tsx.
import { useState, type ReactNode } from 'react'
import { SiteTabs } from '@/components/site/SiteTabs'

export function ProfileTabs({ tabs }: { tabs: { key: string; label: string; panel: ReactNode }[] }) {
  const [active, setActive] = useState(tabs[0]?.key ?? '')
  return (
    <div>
      <div className="mb-5"><SiteTabs items={tabs.map(t => ({ key: t.key, label: t.label, onClick: () => setActive(t.key) }))} active={active} /></div>
      {tabs.map(t => <div key={t.key} hidden={t.key !== active}>{t.panel}</div>)}
    </div>
  )
}
