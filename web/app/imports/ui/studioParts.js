// The design studio's part of the pages that are there for everybody, fetched only where the studio is on (withStudio.mjs) and
// handed to them (api/common/design/held.mjs): what Ask Slatebox reads and says of a design, and where its bars stand.
import { holdParts } from '../api/common/design/held.mjs'
import { DOOR } from '../api/common/make/list.mjs'
import { firstAsk, paneMessage, paneNext } from '../api/common/make/pane.mjs'
import { wordsLostLine } from '../api/common/design/words-lost.mjs'
import { besideBoard } from '../api/common/design/beside-board.mjs'
import settledDesign from '../api/common/design/settled.mjs'
import useMakeTurn from './components/make/useMakeTurn.mjs'
import Newest from './components/design/Newest'
import { followRun } from './components/design/followRun.mjs'
import useDesignTalk from './components/design/useDesignTalk'
import useSheetView, { useTalkView } from './components/design/useSheetView'
import Fonts from './components/design/fonts/Fonts'
import { besideControls, offPage, wordsOnPage } from '../api/common/design/bar-place.mjs'
import { offPagesOf } from '../api/common/design/off-pages.mjs'
import { altOf, altPackage, takesPicture } from '../api/common/photos/photo-note.mjs'
import '../api/common/drawings.mjs'
import '../api/common/chat-intents/studio-rows.mjs'

holdParts({ ask: { DOOR, Newest, besideBoard, firstAsk, followRun, paneMessage, paneNext, settledDesign, useDesignTalk, useMakeTurn, wordsLostLine },
  bar: { Fonts, altOf, altPackage, besideControls, offPage, offPages: offPagesOf, takesPicture, useSheetView, useTalkView, wordsOnPage } })
