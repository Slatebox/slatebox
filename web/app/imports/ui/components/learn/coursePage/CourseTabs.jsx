import React from 'react'
import Box from '@mui/material/Box'
import Tabs from '@mui/material/Tabs'
import Tab from '@mui/material/Tab'
import { COURSE_TABS, tabA11y } from './coursePageModel.mjs'

/**
 * The course page's tabs: Overview, Path and About. MUI Tabs is the WAI-ARIA tabs pattern (role tablist and tab,
 * aria-selected, one tab in the Tab order, Left and Right arrows move between tabs, Home and End go to the first and
 * last); selection follows focus, and each tab names the panel it controls. The open tab lives in the URL hash
 * (coursePageModel.mjs tabHash), so a link, a reload or Back opens the same tab.
 */
export function CourseTabList({ value, onChange, look }) {
  const accent = look.eras[0]?.palette.accent || look.neutral.palette.accent
  return (
    <Box sx={{ borderBottom: 1, borderColor: 'divider', mt: { xs: 2.5, md: 4 } }}>
      <Tabs
        value={value}
        onChange={(_e, key) => onChange(key)}
        selectionFollowsFocus
        aria-label="Course"
        data-course-tabs=""
        slotProps={{
          indicator: { sx: { height: 3, borderRadius: 3, background: `linear-gradient(90deg, ${look.hero.stops.join(', ')})` } }
        }}
      >
        {COURSE_TABS.map((tab) => {
          const { tabId, panelId } = tabA11y(tab.key)
          return (
            <Tab
              key={tab.key}
              value={tab.key}
              label={tab.label}
              id={tabId}
              aria-controls={panelId}
              data-course-tab={tab.key}
              sx={{
                fontFamily: look.fonts.display, fontWeight: 700, fontSize: { xs: 17, md: 20 }, textTransform: 'none', letterSpacing: '-0.01em',
                minWidth: { xs: 0, sm: 120 }, px: { xs: 2, md: 3 }, '&.Mui-selected': { color: 'text.primary' },
                '&.Mui-focusVisible': { outline: `2px solid ${accent}`, outlineOffset: -2, borderRadius: 1 },
              }}
            />
          )
        })}
      </Tabs>
    </Box>
  );
}

/** One tab's panel: always in the page (aria-controls points at it), shown when its tab is open. */
export function CourseTabPanel({ tab, value, children }) {
  const { tabId, panelId } = tabA11y(tab)
  const open = value === tab
  return (
    <Box role="tabpanel" id={panelId} aria-labelledby={tabId} hidden={!open} tabIndex={0} data-course-panel={tab} sx={{ pt: { xs: 2.5, md: 4 }, outline: 'none' }}>
      {open && children}
    </Box>
  )
}
