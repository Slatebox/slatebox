// file-keys-001: every document that may name a stored file is stamped with the keys it names (fileKeys, multikey
// indexed), so the upload-removal check is one indexed query per collection (common/file-keys.mjs). One time, under the
// start-up lease (server/startup-migrations.mjs); done when no collection failed. Until it is done, the check answers
// that every key is used and the removal sweep waits. A document changed while it ran stays unstamped: the check reads
// it whole and stamps it later, so the flag never depends on a quiet database.
// Paced (common/paced.mjs) with a progress line. A rerun is cheap: with the flag set the step is skipped
// (startup-migrations.mjs); without it (a run cut short by a rollout) it reads only documents still unstamped, by the
// fileKeys index, in the referencing collections (collaboration and aiContent are not among them since 2026-12-14).
export { FILE_KEYS_001 } from '../common/file-keys.mjs'

/** references: createFileKeyReferences(). → { stamped, unchanged, failed: [collection names] } */
export const backfillFileKeys = ({ references }) => references.backfill()
