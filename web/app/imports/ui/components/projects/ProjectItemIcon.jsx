// The kind icon of a slate in a project (project-items.mjs): a slate, an infographic, a smart component or a deck.
import React from 'react'
import DashboardOutlinedIcon from '@mui/icons-material/DashboardOutlined'
import InsightsOutlinedIcon from '@mui/icons-material/InsightsOutlined'
import ExtensionOutlinedIcon from '@mui/icons-material/ExtensionOutlined'
import SlideshowOutlinedIcon from '@mui/icons-material/SlideshowOutlined'
import { PROJECT_ITEM_WORDS } from '../../../api/common/project-items.mjs'

const ICONS = { slate: DashboardOutlinedIcon, infographic: InsightsOutlinedIcon, component: ExtensionOutlinedIcon, presentation: SlideshowOutlinedIcon }

export default function ProjectItemIcon({ kind, ...props }) {
  const Icon = ICONS[kind] || ICONS.slate
  const words = PROJECT_ITEM_WORDS[kind] || PROJECT_ITEM_WORDS.slate
  return <Icon fontSize="small" titleAccess={words} data-item-kind={kind in ICONS ? kind : 'slate'} {...props} />
}
