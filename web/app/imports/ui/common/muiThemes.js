import { createTheme } from '@mui/material/styles'
import { CARD } from '../../api/common/card-tokens.mjs'

// On a phone (a touch screen under 600px wide) every button and icon button is at least 44px each way, Apple's
// guideline. The PH phone walk on PROD (2026-12-05) measured Slate settings and Send feedback at 30x30, Print, Export
// PDF and Outcomes 30 tall, Make the plan now and Send 30 tall, the share dialog's Dismiss 30x30 and the cookie Got it
// 32 tall (arrival-friction-2). min-width and min-height win over a smaller width or height set on one button.
export const PHONE_TAP = '@media (pointer: coarse) and (max-width:599.95px)'
export const PHONE_TAP_MIN = 44
/** For something drawn smaller than a finger on a touch phone: the finger's target around its middle, with nothing moved. */
export const fingerRoom = {
  position: 'relative', overflow: 'visible',
  '&::after': { content: '""', position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', height: PHONE_TAP_MIN, width: '100%', minWidth: PHONE_TAP_MIN },
}

const sbTheme = createTheme({
  shape: { borderRadius: 10 },
  typography: {
    fontSize: 14,
    fontFamily: '"Manrope", system-ui, sans-serif',
    button: { textTransform: 'none', fontWeight: 650 },
  },
  colorSchemes: {
    light: {
      palette: {
        text: { primary: '#213d32', secondary: '#53685b' },
        background: { default: '#f8f7ef', paper: '#fffef8' },
        divider: '#d3d7c9',
        primary: { main: '#254b3b', dark: '#193529', contrastText: '#ffffff' },
        secondary: { main: '#39604c', contrastText: '#ffffff' },
        thematic: { main: '#39583e', contrastText: '#ffffff', boxShadow: '0 3px 14px #203d321c', borderColor: '#819786' },
        shell: { surface: '#fffef8', ink: '#193c2f', secondaryInk: '#486351', border: '#c6d1bf', selected: '#dce9ce', selectedInk: '#183d28', appBar: '#223e32', main: '#223e32', offset: '#edf0e5', background: '#f8f7ef' },
      },
    },
    dark: {
      palette: {
        text: { primary: '#f5f3e9', secondary: '#bdcdbd' },
        background: { default: '#17251f', paper: '#23362d' },
        divider: '#475e50',
        primary: { main: '#f2ce8b', dark: '#d2aa62', text: '#f2ce8b', contrastText: '#17251f' },
        secondary: { main: '#bed7b5', contrastText: '#17251f' },
        thematic: { main: '#efcf8c', contrastText: '#17251f', boxShadow: '0 3px 14px #11191155', borderColor: '#a8bcaa' },
        shell: { surface: '#1e3027', ink: '#f6f4e8', secondaryInk: '#b9cbb9', border: '#496151', selected: '#3c5344', selectedInk: '#ffe0a4', appBar: '#172b22', main: '#172b22', offset: '#2c4338', background: '#17251f' },
      },
    },
  },
  components: {
    // 'Archivo Narrow Wait' stands in while Archivo Narrow loads: Arial Bold at 82%, its letters as wide (0.8200 measured on
    // the alphabet), so the same words take the same lines and nothing moves when the real face arrives.
    // A plain link in the page's words (an <a> with no style of its own) takes the theme's link color, as MUI's Link does.
    // The browser's own blue can't be read on the dark theme's greens. :where gives it no weight, so any other style wins.
    MuiCssBaseline: {
      styleOverrides: (theme) => `
        :where(.MuiTypography-root a:not([class]), .MuiTableCell-root a:not([class])) { color: ${theme.palette.primary.main}; }
        @font-face { font-family: 'Archivo Narrow'; font-weight: 700; font-style: normal; src: url('/brand/ArchivoNarrow-Bold.ttf') format('truetype'); font-display: swap; }
        @font-face { font-family: 'Archivo Narrow Wait'; font-weight: 700; font-style: normal; src: local('Arial Bold'), local('Arial-BoldMT'), local('Liberation Sans Bold'), local('LiberationSans-Bold'); size-adjust: 82%; }
      `,
    },
    MuiButton: { styleOverrides: { root: { borderRadius: 24, [PHONE_TAP]: { minHeight: PHONE_TAP_MIN } }, contained: { boxShadow: 'none' } } },
    MuiIconButton: { styleOverrides: { root: { [PHONE_TAP]: { minWidth: PHONE_TAP_MIN, minHeight: PHONE_TAP_MIN } } } },
    // The card scale (api/common/card-tokens.mjs, owner 2026-12-17 "ensure all cards are well balanced"): every MUI card and
    // dialog takes the one card radius; a dialog's buttons keep the words' right edge (24 px, not MUI's 8) and stand as far
    // above its foot as its title stands below its top (16 px), so the dialog is as balanced as the cards.
    MuiCard: { styleOverrides: { root: { borderRadius: CARD.radius } } },
    MuiDialog: { styleOverrides: { paper: ({ ownerState }) => (ownerState.fullScreen ? {} : { borderRadius: CARD.radius }) } },
    MuiDialogActions: { styleOverrides: { root: { padding: `8px ${CARD.dialogPad}px ${CARD.dialogFoot}px` } } },
    MuiToggleButton: { styleOverrides: { root: { [PHONE_TAP]: { minHeight: PHONE_TAP_MIN } } } },
    MuiAppBar: { styleOverrides: { root: { backgroundImage: 'none', backgroundColor: '#223e32', color: '#fffef8' } } },
    MuiTab: {
      styleOverrides: {
        root: ({ theme }) => ({
          '&.MuiTab-textColorPrimary.Mui-selected': {
            ...(theme.palette.mode === 'light' ? {
              color: theme.palette.primary.dark,
              backgroundColor: '#fde6c673',
              fontWeight: 'bold',
            } : {
              color: theme.palette.primary.main,
              backgroundColor: '#f4c37d59',
              fontWeight: 'bold',
            }),
          },
          '&.MuiTab-textColorSecondary.Mui-selected': {
            backgroundColor: '#c8ddf05c',
          },
        }),
      },
    },
    MuiMenuItem: {  
      styleOverrides: {
        root: ({ theme }) => ({
          '&.Mui-selected': {
            ...(theme.palette.mode === 'light' ? {
              backgroundColor: '#d9e1e7',
            } : {
              backgroundColor: '#4e6277',
            }),
          },
          '&.Mui-selected:hover': {
            ...(theme.palette.mode === 'light' ? {
              backgroundColor: '#d0dee9',
            } : {
              backgroundColor: '#435b75',
            }),
          },
        }),
      },
    },
    MuiCheckbox: {
      styleOverrides: {
        root: ({ theme }) => ({
          '&.MuiCheckbox-colorPrimary': {
            ...(theme.palette.mode === 'light' && {
              color: theme.palette.primary.dark,
            }),
          },
        }),
      },
    },
    MuiTextField: {
      defaultProps: {
        color: 'secondary',
      },
    },
    MuiSelect: {
      defaultProps: {
        color: 'secondary',
      },
    },
    MuiFormLabel: {
      defaultProps: {
        color: 'secondary',
      },
      styleOverrides: {
        root: ({ theme }) => ({
          '&.MuiFormLabel-colorPrimary.MuiInputLabel-shrink.Mui-focused': {
            ...(theme.palette.mode === 'light' && {
              color: theme.palette.primary.dark,
              fontWeight: 'bold',
            }),
          },
        }),
      },
    },
  },
})

export default sbTheme
