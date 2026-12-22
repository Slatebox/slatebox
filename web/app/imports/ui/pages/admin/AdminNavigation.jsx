import React, { useLayoutEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import GridViewRounded from '@mui/icons-material/GridViewRounded'
import ExpandMore from '@mui/icons-material/ExpandMore'
import { Link as RouterLink, useLocation } from '../../router'
import { PAGE_SPACE } from '../../common/AppPage'
import { adminLayout, adminSections } from './admin-navigation.mjs'
import { sectionLabel } from './feedback-view.mjs'

const itemSx = {
  flexShrink: 0, borderRadius: '9px', minHeight: 44, px: 1.5, whiteSpace: 'nowrap',
  color: 'text.secondary', '&:hover': { bgcolor: 'action.hover', color: 'text.primary' },
  '&[aria-current], &[data-active]': { bgcolor: 'primary.main', color: 'primary.contrastText' },
  '&:focus-visible': { outline: '2px solid currentColor', outlineOffset: -4 },
}

export default function AdminNavigation({ feedbackNew = 0 }) {
  const { pathname } = useLocation()
  const nav = useRef(null)
  const [width, setWidth] = useState(0)
  const [anchor, setAnchor] = useState(null)
  useLayoutEffect(() => {
    const measure = () => {
      setWidth(nav.current.clientWidth)
      setAnchor(null)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(nav.current)
    return () => observer.disconnect()
  }, [])

  const { active, primary, more } = adminLayout(adminSections(Meteor.settings), pathname.replace(/\/$/, ''), width)
  const inMenu = more.includes(active)
  const menuLabel = primary.length === 1 ? 'Sections' : 'More'
  const label = section => {
    if (section.id === 'overview') return 'Overview'
    if (section.id !== 'feedback' || !feedbackNew) return section.title
    return <>
      {section.title}
      <Box component="span" sx={{ ml: 0.75, px: 0.75, borderRadius: 2, bgcolor: '#f9d690', color: '#253c2f', fontSize: 12, fontWeight: 750 }}>
        {feedbackNew} new
      </Box>
    </>
  }
  const link = section => ({
    component: RouterLink, to: section.to, 'data-admin-section': section.id,
    'aria-label': section.id === 'feedback' ? sectionLabel(section.title, feedbackNew) : undefined,
    'aria-current': active === section ? 'page' : undefined,
  })

  return (
    <Box component="nav" ref={nav} aria-label="Admin sections" data-admin-sections=""
      sx={{ mb: PAGE_SPACE.header, display: 'flex', alignItems: 'center', gap: 0.5, p: 0.5,
        border: 1, borderColor: 'divider', borderRadius: '14px', bgcolor: 'background.paper', overflowX: 'auto' }}>
      {primary.map(section => (
        <Button key={section.id} {...link(section)} sx={{ ...itemSx, ...(more.length === 0 && { flexGrow: 1 }) }}
          startIcon={section.id === 'overview' && width >= 400 ? <GridViewRounded /> : undefined}>
          {label(section)}
        </Button>
      ))}
      {more.length > 0 && (
        <>
          <Button id="admin-more" aria-current={inMenu && !anchor ? 'page' : undefined} aria-haspopup="menu" aria-expanded={Boolean(anchor)} aria-controls={anchor ? 'admin-menu' : undefined}
            data-active={inMenu ? '' : undefined} onClick={event => setAnchor(event.currentTarget)}
            sx={{ ...itemSx, ml: 'auto', minWidth: 0, flexShrink: 1 }} endIcon={<ExpandMore />}>
            <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {inMenu ? active.title : menuLabel}
            </Box>
          </Button>
          <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}
            anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}
            MenuListProps={{ id: 'admin-menu', 'aria-labelledby': 'admin-more' }}>
            {more.map(section => (
              <MenuItem key={section.id} {...link(section)} selected={section === active}
                onClick={() => setAnchor(null)} sx={{ minWidth: 204, minHeight: 44, fontSize: 14 }}>
                {label(section)}
              </MenuItem>
            ))}
          </Menu>
        </>
      )}
    </Box>
  )
}
