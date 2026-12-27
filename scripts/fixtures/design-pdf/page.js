// The app's own download of a design's pages, for design-pdf-words.spec.mjs: nothing here but what the browser's Download runs.
import '@app/imports/api/client/hostFonts.mjs'
import { downloadPages } from '@app/imports/ui/components/design/pageDownload.mjs'
import { deckPdfBytes, slatePdfBytes } from '@app/imports/ui/components/slate/slatePdf.js'
import { readPages } from '@app/imports/api/common/design/pages.mjs'
import { hideInFiles } from '@app/imports/ui/common/hiddenNotes.mjs'
window.kit = { deckPdfBytes, downloadPages, hideInFiles, readPages, slatePdfBytes }
