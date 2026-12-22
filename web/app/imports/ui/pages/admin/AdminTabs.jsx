import React from 'react'
import Tabs from '@mui/material/Tabs'

// Local views within an admin page. Keep these visually distinct from the
// page links and expose scroll controls when a long list doesn't fit.
export default function AdminTabs({ children, ...props }) {
  return (
    <Tabs variant="scrollable" allowScrollButtonsMobile {...props} sx={{
      borderBottom: 1, borderColor: 'divider', minHeight: 44, mb: 2,
      '& .MuiTabs-flexContainer': { gap: 0.5 },
      '& .MuiTab-root': { minHeight: 44, minWidth: 0, maxWidth: 'none', flexShrink: 0, whiteSpace: 'nowrap', px: 1.5 },
      '& .MuiTab-root.MuiTab-textColorPrimary.Mui-selected': { bgcolor: 'transparent', color: 'primary.main', fontWeight: 750 },
      '& .MuiTabs-scrollButtons': { width: 44, color: 'text.primary' },
      '& .MuiTabs-scrollButtons.Mui-disabled': { display: 'none' },
      '&:has(.MuiTabs-scrollButtons:last-child:not(.Mui-disabled)):not(:focus-within) .MuiTabs-scroller': {
        maskImage: 'linear-gradient(to left, transparent, black 32px)',
      },
      '& .MuiTab-root:hover': { bgcolor: 'action.hover' },
      '& .MuiTab-root:focus-visible': { outline: '2px solid currentColor', outlineOffset: -3 },
      '& .MuiTabs-indicator': { height: 3, borderRadius: '3px 3px 0 0' },
    }}>
      {children}
    </Tabs>
  )
}
