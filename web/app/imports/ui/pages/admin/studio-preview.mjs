// Only the explicitly requested unpublished Studio sample has inline artwork.
// The server checks the three GIF digests and scrubs the sample before returning it.
// Keep this document separate from the archive and give it no access to /tips/ URLs.
export function studioPreviewDocument(previewKey, message) {
  if (previewKey !== 'studio' || message.id != null || message.privateStudio !== true || !message.html) return null
  const images = "default-src 'none'; style-src 'unsafe-inline'; img-src data: https://app.slatebox.com/brand/; base-uri 'none'; form-action 'none'"
  return '<!doctype html><meta http-equiv="Content-Security-Policy" content="' + images + '">' + message.html
}
