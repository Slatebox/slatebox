// What a paper or a picture says never depends on the ones made before it: thirty names set one after the other in one process,
// each compared with the same name set in a process of its own. (Found 2026-12-28: once "Ánna" had been drawn, "Anna" lost her A in
// every later PDF of that server, as the font library had kept an A that knew of no letter.)
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const root = fileURLToPath(new URL('..', import.meta.url))
const NAMES = ['Örn Éva Ångström', 'Anna Orn Eva', 'ÁÉÍÓÚÝ ÑÇ ÄËÏÖÜ ÅÊÔÛ', 'AEIOUY NC AOUS', 'Čeněk Šťastný', 'Cenek Stastny', 'Łukasz Żółć', 'Lukasz Zolc', 'Şule Ğüneş İpek', 'Sule Gunes Ipek', 'Đorđe Ćirić', 'Dorde Ciric',
  'Nguyễn Thị Ánh', 'Nguyen Thi Anh', 'Йосип Їжак', 'Иосип Іван', 'Ήλιος Άννα', 'Ηλιος Αννα', 'office affluent', 'ﬁn ﬂy', 'Ωμέγα', 'Ω ohm', '½ ¼ ⅓ 1/2', 'דִּנָּה כהן', 'दिवि प्रिया शर्मा', 'प र य श म', 'Ōtani Ūmi', 'Otani Umi', 'Zoë Aaron', '王小明 Ana']
const PAPERS = ['certificate', 'sign-off paper', 'training report']
const run = async (names) => JSON.parse((await promisify(execFile)(process.execPath, ['--import', './scripts/one-engine.mjs', '--import', './scripts/enterprise-resolve.mjs', 'scripts/same-letters-each-time.mjs', JSON.stringify(names)], { cwd: root, maxBuffer: 64e6 })).stdout.trim().split('\n').at(-1))

test('thirty names, one after the other, are each set as in a process of their own', { timeout: 240_000 }, async () => {
  const together = await run(NAMES)
  assert.equal(together.length, 30)
  const left = NAMES.map((name, i) => [name, i])
  const alone = []
  const next = async () => { for (let one = left.shift(); one; one = left.shift()) [alone[one[1]]] = await run([one[0]]) }
  await Promise.all(Array.from({ length: 5 }, next))
  for (const [i, name] of NAMES.entries()) assert.deepEqual(together[i], alone[i], name)
  // and each paper says the whole name, a letter for a letter
  for (const [i, name] of NAMES.entries()) if (!/[\u0590-\u08ffﬁ王⅓]/u.test(name)) for (const paper of PAPERS) assert.ok(together[i][paper].includes(name.normalize('NFC').replaceAll(' ', '')), `${paper}: ${name}: ${together[i][paper].slice(0, 200)}`)
})
