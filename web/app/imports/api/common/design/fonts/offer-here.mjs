// Imported first by whatever writes the fonts out as it loads (server/actions/slate-schemas.mjs): where the design
// studio is on, its fonts are in the engine's list before anything reads it.
import { designHere } from '../flag.mjs'
import { offerDesignFonts } from './offer.mjs'

if (designHere()) offerDesignFonts()
