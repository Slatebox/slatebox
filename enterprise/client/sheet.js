// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Inside an integration's side sheet on the Integrations page (IntegrationSheet): the Google, Linear,
// Vanta and compliance tool sections drop their own card, border and logo row (the sheet's title row
// has the vendor), and tell the page when they changed something so its tiles and counts follow.
import { createContext, useContext } from 'react'

export const SheetContext = createContext(null)

/** { bare: true, onChanged } inside a sheet; null anywhere else. */
export const useSheet = () => useContext(SheetContext)

// The section's own card, or nothing inside a sheet.
export const sectionSx = (bare) => (t) => (bare ? {} : { bgcolor: '#fffef8', border: '1px solid #e1e3d6', borderRadius: '14px', p: { xs: 1.75, sm: 2 }, ...t.applyStyles('dark', { bgcolor: '#23362d', borderColor: '#3a5244' }) })
