// The server's 3D threads: their files in the bundle (private/solid, scripts/solid-files.mjs).
import { createSolidRunner } from '../common/solid-worker.mjs'

export const solidRunner = createSolidRunner({ file: Assets.absoluteFilePath('solid/worker.cjs'), wasm: Assets.absoluteFilePath('solid/manifold.wasm') })
