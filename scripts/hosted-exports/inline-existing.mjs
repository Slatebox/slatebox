#!/usr/bin/env node
// One-off, run by an operator after the hosted-export change ships: the SVG hosted links made before
// it were stored as downloads (Content-Disposition: attachment) and were never sanitized on the
// server. Each one is read, written again from the allowlist (web/app/imports/api/common/export-svg-sanitize.mjs)
// and stored in place as an export: inline, x-amz-meta-slatebox-kind: export, the same cache rule.
// The metadata alone is never flipped: an old SVG's bytes are whatever a browser sent, so only the
// sanitized bytes ever become inline. One that cannot be read stays a download, as it is.
//
// Which objects: keys at the bucket's root named as utils.getCloudLink names an SVG export,
// <slate id>_<ms>.svg (stored-file-headers.mjs EXPORT_SVG_KEY), with Content-Type image/svg+xml.
// People's uploads live under date folders (2026/11/19/u_...) and an uploaded SVG is stored as a
// PNG (upload-kinds.mjs), so none is touched. PNG hosted links were already inline: left alone.
//
// Dry run by default: lists each key and what would happen. Nothing is written without --apply.
//   node scripts/hosted-exports/inline-existing.mjs --settings <settings.json>            # dry run
//   node scripts/hosted-exports/inline-existing.mjs --settings <settings.json> --apply    # write
//   ... --apply --invalidate   also asks the CDN (aws.cloudFrontDistributionId) to drop its copies
//   ... --limit 20             stop after 20 candidates
// The settings file is the app's (aws.accessKey, aws.secretKey, aws.imageBucket, aws.region,
// aws.cloudUrl, aws.cloudFrontDistributionId); its keys are never printed. Each write is
// conditional on the ETag read (If-Match), so an object changed meanwhile is skipped.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { Buffer } from 'node:buffer'
import { sanitizeExportSvg } from '../../web/app/imports/api/common/export-svg-sanitize.mjs'
import { EXPORT_KIND, EXPORT_SVG_KEY, KIND_METADATA, baseType } from '../../web/app/server/common/stored-file-headers.mjs'
import { UPLOAD_CACHE_CONTROL, cdnPathOf } from '../../web/app/server/common/cdn-invalidation.mjs'

export const MAX_SVG_BYTES = 30 * 1024 * 1024

/**
 * What to do with one listed key, from its head and (when needed) its bytes:
 * { action: 'skip' | 'rewrite' | 'unreadable', reason?, svg?, removed? }.
 */
export function planFor({ key, head, body }) {
  if (!EXPORT_SVG_KEY.test(key)) return { action: 'skip', reason: 'not an export key' }
  if (baseType(head?.ContentType) !== 'image/svg+xml') return { action: 'skip', reason: `content type ${head?.ContentType || 'none'}` }
  if (head?.Metadata?.[KIND_METADATA] === EXPORT_KIND) return { action: 'skip', reason: 'already an export' }
  if (Number(head?.ContentLength) > MAX_SVG_BYTES) return { action: 'unreadable', reason: 'larger than 30 MB' }
  if (body === undefined) return { action: 'read' }
  try {
    const { svg, removed } = sanitizeExportSvg(Buffer.isBuffer(body) ? body.toString('utf8') : String(body))
    return { action: 'rewrite', svg, removed }
  } catch (error) {
    return { action: 'unreadable', reason: error.message }
  }
}

/**
 * Runs over the bucket's root with an S3-shaped client: { listRoot(), head(key), get(key), put(input) }
 * and, for --invalidate, invalidate(paths). Answers the counts and each key's line.
 */
export async function run({ s3, bucket, apply = false, invalidate = false, limit = Infinity, cloudUrl = '', log = console.log }) {
  const counts = { listed: 0, candidates: 0, rewritten: 0, wouldRewrite: 0, skipped: 0, unreadable: 0, failed: 0 }
  const written = []
  for await (const key of s3.listRoot()) {
    counts.listed += 1
    if (!EXPORT_SVG_KEY.test(key)) continue
    if (counts.candidates >= limit) break
    counts.candidates += 1
    const head = await s3.head(key)
    let plan = planFor({ key, head })
    if (plan.action === 'read') plan = planFor({ key, head, body: await s3.get(key) })
    if (plan.action === 'skip') {
      counts.skipped += 1
      log(`skip       ${key}  (${plan.reason})`)
      continue
    }
    if (plan.action === 'unreadable') {
      counts.unreadable += 1
      log(`keep       ${key}  stays a download: ${plan.reason}`)
      continue
    }
    const detail = `${head.ContentLength} -> ${Buffer.byteLength(plan.svg)} bytes, removed ${plan.removed.elements} elements, ${plan.removed.attributes} attributes`
    if (!apply) {
      counts.wouldRewrite += 1
      log(`would-fix  ${key}  ${detail}`)
      continue
    }
    try {
      await s3.put({
        Bucket: bucket,
        Key: key,
        Body: Buffer.from(plan.svg, 'utf8'),
        ContentType: 'image/svg+xml',
        ContentDisposition: 'inline',
        CacheControl: UPLOAD_CACHE_CONTROL,
        Metadata: { [KIND_METADATA]: EXPORT_KIND },
        ...(head.ServerSideEncryption && { ServerSideEncryption: head.ServerSideEncryption }),
        ...(head.ETag && { IfMatch: head.ETag }),
      })
      counts.rewritten += 1
      written.push(key)
      log(`fixed      ${key}  ${detail}`)
    } catch (error) {
      counts.failed += 1
      log(`failed     ${key}  ${error?.name || 'Error'}`)
    }
  }
  if (apply && invalidate && written.length && s3.invalidate) {
    const paths = written.map((key) => cdnPathOf(key, cloudUrl))
    for (let at = 0; at < paths.length; at += 1000) await s3.invalidate(paths.slice(at, at + 1000))
    log(`asked the CDN to drop ${paths.length} cached copies`)
  }
  log(JSON.stringify({ apply, ...counts }))
  return { counts, written }
}

function arg(name) {
  const at = process.argv.indexOf(name)
  return at === -1 ? undefined : process.argv[at + 1]
}

async function main() {
  const settingsPath = arg('--settings')
  if (!settingsPath) throw new Error('Pass --settings <the app settings.json> (aws.*).')
  const aws = JSON.parse(readFileSync(settingsPath, 'utf8')).aws || {}
  if (!aws.imageBucket) throw new Error('The settings name no aws.imageBucket.')
  const apply = process.argv.includes('--apply')
  const invalidate = process.argv.includes('--invalidate')
  const limit = arg('--limit') ? Number(arg('--limit')) : Infinity
  const { S3Client, ListObjectsV2Command, HeadObjectCommand, GetObjectCommand, PutObjectCommand } = await import('@aws-sdk/client-s3')
  const credentials = aws.accessKey ? { accessKeyId: aws.accessKey, secretAccessKey: aws.secretKey } : undefined
  const client = new S3Client({ region: aws.region || 'us-east-1', ...(credentials && { credentials }) })
  const Bucket = aws.imageBucket
  const s3 = {
    async* listRoot() {
      let ContinuationToken
      do {
        // eslint-disable-next-line no-await-in-loop
        const page = await client.send(new ListObjectsV2Command({ Bucket, Delimiter: '/', ContinuationToken }))
        for (const item of page.Contents || []) yield item.Key
        ContinuationToken = page.IsTruncated ? page.NextContinuationToken : undefined
      } while (ContinuationToken)
    },
    head: (Key) => client.send(new HeadObjectCommand({ Bucket, Key })),
    async get(Key) {
      const result = await client.send(new GetObjectCommand({ Bucket, Key }))
      return Buffer.from(await result.Body.transformToByteArray())
    },
    put: (input) => client.send(new PutObjectCommand(input)),
  }
  const distributionId = aws.cloudFrontDistributionId
  if (invalidate && distributionId) {
    const { CloudFrontClient, CreateInvalidationCommand } = await import('@aws-sdk/client-cloudfront')
    const cdn = new CloudFrontClient({ region: 'us-east-1', ...(credentials && { credentials }) })
    s3.invalidate = (Items) => cdn.send(new CreateInvalidationCommand({
      DistributionId: distributionId,
      InvalidationBatch: { CallerReference: `slatebox-hosted-exports-${Date.now()}-${Items.length}`, Paths: { Quantity: Items.length, Items } },
    }))
  }
  console.log(apply ? `Writing in bucket ${Bucket}.` : `Dry run over bucket ${Bucket}: nothing is written (pass --apply).`)
  await run({ s3, bucket: Bucket, apply, invalidate, limit, cloudUrl: aws.cloudUrl })
  client.destroy()
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main().catch((error) => {
    console.error(error.message)
    process.exit(1)
  })
}
