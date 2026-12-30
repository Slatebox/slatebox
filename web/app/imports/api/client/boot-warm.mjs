// What client/boot.js evaluates in slices before client/main.jsx (imports/api/client/boot-slices.mjs): the modules of the
// app's first load that cost the most to evaluate, in the order client/main.jsx reaches them. Requiring one evaluates it
// and whatever it imports that has not run yet, so the list need not name every module: client/main.jsx runs the rest.
//
// Made from a CPU profile of the start of a production build (/courses at 4x CPU, 2026-12-11): every module of the first
// load whose own evaluation took 1.5 ms or more there. A module the code no longer has is skipped at start, and a new one
// is evaluated by client/main.jsx as before, so a list behind the code costs a little speed, never a start.
// scripts/boot-slices.test.mjs checks: the app's own files exist, are reached by client/main.jsx's static imports, and
// reach neither a stylesheet nor the shell itself (their order on the page stays as it was).
// 2026-12-13: the account menu, the pay sheet's host and the registration sheet left the first load (they load for a
// session, or when opened), and with them their entries here.
// 2026-12-14 (r9 /new TBT): Send feedback (when opened), the growth beacon, the self-host Move to Cloud parts, the
// gallery's words and the agent pass-through left the first load too.
// 2026-12-15: React Router's whole production build left the first load for a copy of what the app imports.
// 2026-12-17: the start page's jobs and plans (first-slate.mjs), the LMS launch pages (lti.jsx), the confirm dialog and the
// video guides (with the MUI parts only they used: Checkbox, Chip, FormControlLabel) left the first load.
// 2026-12-18 (perf/eager-headroom-1218): the sign-in page's single sign-on form (with the text field and its inputs) and
// the account pages' parts (with the tabs) left the first load, and with them their entries here; the routes read Cloud
// Connect's flag from connect-on.mjs, without the protocol.
// 2026-12-24: the bell, the header's team menu and what Help and support opens left the first load too, with the MUI parts only
// they used (Menu, MenuItem, Popover, Badge).
// 2026-12-25: the translation file is gone. What this device keeps offline is named instead: 4.9 ms on /courses and 4.7 on /new
// (the middle of three), the most of any file of ours outside the shell that was not here, and it ran in one step with signOut.js.
// eslint-disable-next-line import/prefer-default-export
export const BOOT_WARM = Object.freeze([
  '/node_modules/react-dom/client.js',
  '/node_modules/react-dom/cjs/react-dom-client.production.js',
  '/node_modules/scheduler/cjs/scheduler.production.js',
  '/imports/ui/router.browser.js',
  // (React Router's cut-down copy, imports/ui/router.vendor.mjs, evaluates with router.browser.js above)
  // (the larger parts of @mui/system's index before the index: in one step it was 20 ms, a long task on a phone; 2026-12-22)
  '/node_modules/@mui/styled-engine/index.js',
  '/node_modules/@mui/system/esm/styleFunctionSx/styleFunctionSx.js',
  '/node_modules/@mui/system/esm/createTheme/createTheme.js',
  '/node_modules/@mui/system/esm/GlobalStyles/GlobalStyles.js',
  '/node_modules/@mui/system/esm/ThemeProvider/ThemeProvider.js',
  '/node_modules/@mui/system/esm/Container/index.js',
  '/node_modules/@mui/system/esm/index.js',
  '/node_modules/@emotion/react/dist/emotion-react.esm.js',
  '/node_modules/@emotion/react/dist/emotion-element-d59e098f.esm.js',
  '/node_modules/@emotion/cache/dist/emotion-cache.esm.js',
  '/node_modules/@emotion/styled/dist/emotion-styled.esm.js',
  '/node_modules/@mui/styled-engine/StyledEngineProvider/StyledEngineProvider.js',
  '/node_modules/@mui/system/esm/spacing/spacing.js',
  '/node_modules/@mui/system/esm/borders/borders.js',
  '/node_modules/@mui/system/esm/cssGrid/index.js',
  '/node_modules/@mui/system/esm/cssGrid/cssGrid.js',
  '/node_modules/@mui/system/esm/sizing/sizing.js',
  '/node_modules/@mui/system/esm/useTheme/useTheme.js',
  '/node_modules/@mui/system/esm/flexbox/flexbox.js',
  '/node_modules/@mui/system/esm/getThemeValue/getThemeValue.js',
  '/node_modules/@mui/system/esm/colorManipulator/colorManipulator.js',
  '/node_modules/@mui/utils/esm/index.js',
  '/node_modules/@mui/system/esm/cssVars/createCssVarsProvider.js',
  '/node_modules/@mui/system/esm/Grid/createGrid.js',
  '/node_modules/@mui/material/styles/index.js',
  '/node_modules/@mui/material/styles/createPalette.js',
  '/node_modules/@mui/material/styles/createThemeWithVars.js',
  '/node_modules/@mui/material/styles/defaultTheme.js',
  '/node_modules/@mui/material/styles/ThemeProvider.js',
  '/node_modules/@mui/material/CssBaseline/CssBaseline.js',
  '/node_modules/@mui/material/Snackbar/Snackbar.js',
  '/node_modules/@mui/material/Grow/Grow.js',
  '/node_modules/react-transition-group/esm/CSSTransition.js',
  '/node_modules/@mui/material/SnackbarContent/SnackbarContent.js',
  '/node_modules/@mui/material/Paper/Paper.js',
  '/node_modules/@mui/material/Alert/Alert.js',
  '/node_modules/@mui/material/IconButton/IconButton.js',
  '/node_modules/@mui/material/ButtonBase/ButtonBase.js',
  '/node_modules/@mui/material/ButtonBase/TouchRipple.js',
  '/node_modules/@mui/material/Box/Box.js',
  '/imports/ui/common/muiThemes.js',
  '/node_modules/@mui/material/SwipeableDrawer/index.js',
  '/node_modules/@mui/material/SwipeableDrawer/SwipeableDrawer.js',
  '/node_modules/@mui/material/Typography/typographyClasses.js',
  '/node_modules/@mui/material/ListItemButton/ListItemButton.js',
  '/node_modules/@mui/material/Tooltip/Tooltip.js',
  '/node_modules/@mui/material/Popper/Popper.js',
  '/node_modules/@popperjs/core/lib/index.js',
  '/imports/ui/jotai/atoms.js',
  '/imports/ui/components/MessageListener.jsx',
  '/imports/api/common/models.js',
  '/imports/api/client/offlineDevice.js',
  '/imports/api/client/signOut.js',
  '/imports/ui/social/SocialSignInReturn.jsx',
  '/imports/ui/pages/GetStarted.jsx',
  '/imports/api/common/first-slate-route.mjs',
])
