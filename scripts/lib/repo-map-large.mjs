// Repositories at the limits of what /map reads (6,000 files, 40 MB, 150,000 paths), each made to cost its reader the most
// it can in one place. scripts/repo-map-hostile.test.mjs reads each in a process with the memory the server's reader has:
//
//   node --max-old-space-size=256 scripts/lib/repo-map-large.mjs '<name of the case>'
import { planMap } from '../../web/app/imports/api/common/repo-map/map.mjs'

// (each text in one piece, as one that was downloaded is: pieces joined on demand take many times its size)
const whole = (parts) => Buffer.from(parts.join('')).toString('latin1')
const times = (n, make) => whole(Array.from({ length: n }, (_, i) => make(i)))
const upTo = (size, make) => { const out = []; for (let i = 0, n = 0; n < size; i++) n += out[out.push(make(i)) - 1].length; return whole(out) }
const refers = (dir) => `<ProjectReference Include="..\\${dir}\\x.csproj" />\n`
export const LARGE = {
  'projects that refer to thousands of folders that are not there': () => crowdOf(200, (i) => [[`p${i}/x.csproj`, refers(`p${(i + 1) % 200}`) + times(3500, (k) => refers(`g${i}_${k}`))], [`p${i}/A.cs`, `class Tq${i} {}\nTq${(i + 7) % 200} x;\n`]]),
  'names that a thousand C# files declare': () => ({ ...crowdOf(880, (i) => [[`p${i}/x.csproj`, refers('p0')]]), ...crowdOf(1450, (i) => [[`q/d${i}/A.cs`, times(400, (k) => `class N${k} {}\n`)], [`p${i % 880}/B${i}.cs`, times(40, (l) => `${times(10, (k) => `N${l * 10 + k} `)}\n`)]]) }),
  'more C# names than a program has': () => ({ ...crowdOf(880, (i) => [[`p${i}/x.csproj`, refers(`p${(i + 1) % 880}`)]]), ...crowdOf(2900, (i) => [[`p${i % 880}/B${i}.cs`, upTo(13000, (k) => `class N${i}_${k} {}\n`)]]) }),
  'a million and a half different imports': () => ({ 'package.json': '{"name":"x"}', ...crowdOf(5900, (i) => [[`src/d${i % 100}/m${i}.js`, upTo(6500, (k) => `import 'p${i}_${k}'\n`)]]) }),
  'imports that hundreds of Go modules may hold': () => ({ ...crowdOf(880, (i) => [[`g${i}/go.mod`, `module ex.com/g${i}\n`]]), ...crowdOf(4500, (i) => [[`g${i % 880}/a${i}.go`, `package a\nimport (\n${upTo(8000, (k) => `"q.com/${i}_${k}"\n`)})\n`]]) }),
  'imports that hundreds of Python roots may hold': () => ({ ...crowdOf(880, (i) => [[`r${i}/pyproject.toml`, `[project]\nname = "r${i}"\n`]]), ...crowdOf(4500, (i) => [[`r${i % 880}/a${i}.py`, upTo(8000, (k) => `import q${i}_${k}\n`)]]) }),
  'imports by an alias from thirty folders down': () => crowdOf(4000, (i) => [[`src/${'e/'.repeat(34)}y${i % 20}/m${i}.js`, upTo(9000, (k) => `import '@/q${i}_${k}'\n`)]]),
  'PHP names that thousands of folders may hold': () => ({ 'composer.json': JSON.stringify({ name: 'a/b', autoload: { 'psr-4': Object.fromEntries(Array.from({ length: 20000 }, (_, k) => [`N${k}\\`, `s${k}/`])) } }), ...crowdOf(4000, (i) => [[`src/d${i % 20}/b${i}.php`, `<?php\n${upTo(9000, (k) => `use Q${i}\\B${k};\n`)}`]]) }),
  'Gradle projects that are not there, beside a great deal of code': () => ({ ...crowdOf(850, (i) => [[`m${i}/build.gradle`, upTo(40000, (k) => `api project(":g${i}:${k}")\n`)]]), ...crowdOf(140000, (i) => [[`z/d${i % 2000}/f${i}.js`, 'x']]) }),
  'Procfiles of thousands of programs': () => ({ ...crowdOf(350, (i) => [[`d${i}/Procfile`, upTo(110000, (k) => `a:node a/b/c/d/e/f/g/x${k}.js\n`)]]), ...crowdOf(3000, (i) => [[`d${i % 350}/s${i}.js`, 'x']]) }),
  'manifests of tens of thousands of packages': () => crowdOf(38, (i) => [[`m${i}/package.json`, `{"name":"m${i}","dependencies":{${upTo(480000, (k) => `"p${k}":"1",`)}"z":"1"},"peerDependencies":{${upTo(480000, (k) => `"q${k}":"1",`)}"z":"1"}}`]]),
  'thousands of lists of all that is needed': () => ({ 'a/b.go': 'package b', ...crowdOf(870, (i) => [[`m${i}/go.mod`, `module x.y/m${i}\n${times(2000, (k) => `x.y/z${i}q${k} v1\n`)}`]]) }),
  'compose files of nothing but values': () => crowdOf(36, (q) => [[`${q ? `d${q}/` : ''}docker-compose.yml`, `services:\n${times(60, (i) => `  s${q}x${i}:\n    image: x\n    depends_on: [${times(60, (k) => `s${q}x${k},`)}]\n`)}${times(1700, () => `value: ${'value: '.repeat(80)}\n`)}`]]),
}
function crowdOf(n, make) { return Object.fromEntries(Array.from({ length: n }, (_, i) => make(i)).flat()) }
if (/repo-map-large\.mjs$/.test(process.argv[1] || '') && process.argv[2]) {
  const files = { 'src/a.js': 'x', 'src/b.go': 'package a\n', ...LARGE[process.argv[2]]() }
  for (const p of Object.keys(files)) files[p] = whole([files[p]])
  const from = performance.now()
  const plan = planMap({ repo: 'a/b', sha: 'a'.repeat(40), paths: Object.keys(files) })
  const map = plan.finish(new Map(plan.read.filter((p) => files[p] !== undefined).map((p) => [p, files[p]])))
  console.log(JSON.stringify({ ms: performance.now() - from, boxes: map.boxes.length, truncated: map.truncated }))
  process.exit(0)
}
