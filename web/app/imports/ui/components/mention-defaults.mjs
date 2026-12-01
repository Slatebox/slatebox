// react-mentions 4.4 gives <Mention> its markup, trigger, displayTransform and callbacks through
// defaultProps, and MentionsInput reads them off the child's props. React 19's JSX runtime no longer
// applies defaultProps to function components (only the legacy createElement path still does), so
// every <Mention> spreads the library's own defaults and works whichever JSX transform built it
// (scripts/test-dependency-contracts.mjs renders one through the JSX runtime to hold this).
import { Mention } from 'react-mentions'

export const MENTION_DEFAULTS = Object.freeze({ ...Mention.defaultProps })
