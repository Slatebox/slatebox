// Sections match the gated routes in SBRoutes. The shared navigation is rendered
// only inside AdminRoute. Neither visibility nor active state grants access.
import { ADMIN_SECTIONS, CLOUD_SECTIONS, INSTALLS_SECTION, SELF_HOST_SECTIONS, installStatsOn, selfHostedServer } from '../../../api/common/server-admin.mjs'
import { growthOn } from '../../../api/common/growth-on.mjs'
import { installConnectOn } from '../../../api/common/connect-on.mjs'
import { upgradeOn } from '../../../api/common/selfhost-upgrade.mjs'

export function adminSections(settings) {
  const sections = [...ADMIN_SECTIONS]
  if (growthOn(settings)) sections.push(...CLOUD_SECTIONS)
  if (installStatsOn(settings)) sections.push(INSTALLS_SECTION)
  if (selfHostedServer(settings)) sections.push(...SELF_HOST_SECTIONS)
  if (installConnectOn(settings) || upgradeOn(settings)) {
    sections.push({ id: 'cloud-connect', title: 'Cloud Connect', to: '/admin/cloud-connect' })
  }
  return sections
}

// Use the width inside the app shell. A pinned sidebar can leave a desktop
// window with only tablet space. Never split links across two uneven rows.
export function adminLayout(sections, pathname, width) {
  const active = sections.find(({ id, to }) => pathname === to || (id !== 'overview' && pathname.startsWith(`${to}/`)))
  const primary = width >= 1160 + 124 * (sections.length - 10) ? sections : sections.filter(s =>
    s.id === 'overview' || (width >= 760 && ['ai', 'library', 'feedback', 'growth', 'updates'].includes(s.id)))
  return { active, primary, more: sections.filter(s => !primary.includes(s)) }
}
