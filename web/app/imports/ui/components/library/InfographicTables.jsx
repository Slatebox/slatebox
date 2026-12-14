// An infographic's tables on a phone (A10): under the picture, each comparison table as stacked rows, the row's label
// then each column's label and value, so they read at 390 without a tap and wrap in the page's width (a long word
// breaks; nothing is wider than the page). The words come from infographicTablesModel.mjs.
import React from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'

export const TABLES_WORDS = Object.freeze({ heading: 'The tables, row by row', table: 'Table' })

// every box may shrink below its words' width, and a long word breaks inside it
const FITS = { minWidth: 0, maxWidth: '100%', overflowWrap: 'anywhere', wordBreak: 'break-word' }

export default function InfographicTables({ tables = [] }) {
  if (!tables.length) return null
  return (
    <Box component="section" aria-labelledby="ig-tables-heading" data-infographic-tables="" sx={{ mt: 2.5, ...FITS }}>
      <Typography id="ig-tables-heading" variant="h6" component="h2" sx={{ fontSize: '1rem', mb: 1 }}>{TABLES_WORDS.heading}</Typography>
      {tables.map((table) => (
        <Box key={table.id} data-infographic-table={table.id} sx={{ mb: 2, ...FITS }}>
          <Typography component="h3" variant="subtitle1" sx={{ fontWeight: 700, mb: 0.5, ...FITS }}>{table.heading || TABLES_WORDS.table}</Typography>
          {table.rows.map((row, r) => (
            <Box key={r} data-infographic-table-row="" sx={{ py: 1, borderTop: 1, borderColor: 'divider', ...FITS }}>
              <Typography component="p" variant="body2" sx={{ fontWeight: 700, m: 0, mb: 0.5, ...FITS }}>{row.label}</Typography>
              <Box component="dl" sx={{ m: 0, display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 3fr)', columnGap: 1.5, rowGap: 0.5, ...FITS }}>
                {table.columns.map((column, c) => (
                  <React.Fragment key={c}>
                    <Typography
                      component="dt"
                      variant="body2"
                      sx={[{
                        color: "text.secondary"
                      }, ...(Array.isArray(FITS) ? FITS : [FITS])]}>{column}</Typography>
                    <Typography component="dd" variant="body2" sx={{ m: 0, ...FITS }}>{row.cells[c]}</Typography>
                  </React.Fragment>
                ))}
              </Box>
            </Box>
          ))}
        </Box>
      ))}
    </Box>
  );
}
