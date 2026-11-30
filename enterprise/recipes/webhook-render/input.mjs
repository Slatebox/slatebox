// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A posted payload, checked before anything is drawn (enterprise/recipes/_shared/render-input.mjs):
// the same check answers the inbound hook (400 bad_payload, 413 too_big) and recipes.run.
export { checkRenderInput, RenderInputError } from '../_shared/render-input.mjs'
