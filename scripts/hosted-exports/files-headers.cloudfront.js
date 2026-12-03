// CloudFront Function (runtime cloudfront-js-2.0), viewer response, on the distribution in front of
// the image bucket (files.slatebox.com). S3 cannot store these two headers on an object, so the CDN
// adds them to every file it serves (web/app/server/common/stored-file-headers.mjs is the same rule
// for a self-host's /files/):
//   - X-Content-Type-Options: nosniff on every file;
//   - on an SVG, the export policy: no script, styles only inline, fonts and pictures only data
//     addresses, sandboxed (EXPORT_SVG_CSP);
//   - on anything a browser could treat as a page (HTML, XML, text), no script and sandboxed.
// A picture or a PDF gets no policy (a sandboxed PDF does not open in Chrome's viewer).
// Checked by scripts/hosted-export-inline.test.mjs; deployed by an operator (docs in trains HANDOFF).
// eslint-disable-next-line no-unused-vars
function handler(event) {
  var response = event.response
  var headers = response.headers
  headers['x-content-type-options'] = { value: 'nosniff' }
  var type = headers['content-type'] && headers['content-type'].value ? headers['content-type'].value.split(';')[0].trim().toLowerCase() : ''
  if (type === 'image/svg+xml') {
    headers['content-security-policy'] = { value: "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; sandbox" }
  } else if (type === 'text/html' || type === 'application/xhtml+xml' || type === 'text/xml' || type === 'application/xml' || type.indexOf('text/') === 0) {
    headers['content-security-policy'] = { value: "default-src 'none'; sandbox" }
  }
  return response
}
