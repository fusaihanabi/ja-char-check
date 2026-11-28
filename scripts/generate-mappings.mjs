import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"

const sources = {
  "JIS0208.TXT": ["OBSOLETE/EASTASIA/JIS", "1c571870457f19c97720631fa83ee491549a96ba1436da1296786a67d8632e87"],
  "SHIFTJIS.TXT": ["OBSOLETE/EASTASIA/JIS", "52d6467329db0753c4a658591a3b2b2efdf9bef39ea11d6d1c0c4187917a2368"],
  "CP932.TXT": ["VENDORS/MICSFT/WINDOWS", "c9bc0b0cd42e0fbcb82a09635bb5abed86afbdd4abc9e76fa5716638217cb59f"],
  "bestfit932.txt": ["VENDORS/MICSFT/WindowsBestFit", "2614cfea35c3c86c41d33198793a84ca44edee3cf0ee0013a61a43fba4ece331"],
}

const flags = {
  jis0208: 1,
  shiftJisSingle: 2,
  cp932Single: 4,
  cp932Double: 8,
  cp932BestFit: 16,
  vendorExtension: 32,
  necSpecial: 64,
  necSelectedIbm: 128,
  ibm: 256,
  userDefined: 512,
  microsoftSingle: 1024,
}

const args = new Set(process.argv.slice(2))
for (const arg of args) assert(["--download", "--check"].includes(arg), `Unknown argument ${arg}`)
const cache = new URL("../.mapping-sources/", import.meta.url)
const output = new URL("../src/legacy-data.ts", import.meta.url)

async function loadSource(name) {
  const [path, sha256] = sources[name]
  const file = new URL(name, cache)
  let bytes
  if (args.has("--download")) {
    const response = await fetch(`https://www.unicode.org/Public/MAPPINGS/${path}/${name}`, {
      signal: AbortSignal.timeout(30_000),
    })
    if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`)
    bytes = Buffer.from(await response.arrayBuffer())
  } else {
    bytes = await readFile(file)
  }
  assert.equal(createHash("sha256").update(bytes).digest("hex"), sha256, `${name}: unexpected SHA-256`)
  if (args.has("--download")) {
    await mkdir(cache, { recursive: true })
    await writeFile(file, bytes)
  }
  return bytes.toString("latin1").split(/\r?\n/)
}

function mappingRows(lines, columns) {
  return lines.flatMap((line) => {
    const fields = line.split("#", 1)[0].trim().split(/\s+/)
    if (fields.length !== columns || !fields.every((field) => /^0x[0-9a-f]+$/i.test(field))) return []
    return [fields.map(Number)]
  })
}

function parseWindowsTables(lines) {
  const decode = new Map()
  const encode = new Map()
  for (const [index, line] of lines.entries()) {
    const header = /^(MBTABLE|DBCSTABLE|WCTABLE)\s+(\d+)(?:\s*;LeadByte = (0x[0-9a-f]+))?/i.exec(line)
    if (!header) continue

    const [, section, count, lead] = header
    const table = section === "WCTABLE" ? encode : decode
    const start = lead === undefined ? 0 : Number(lead) * 256
    let cursor = index + 1
    while (lines[cursor]?.trim() === "") cursor++
    for (let row = 0; row < Number(count); row++) {
      const fields = /^(0x[0-9a-f]+)\s+(0x[0-9a-f]+)\b/i.exec(lines[cursor + row] ?? "")
      assert(fields, `Invalid ${section} row at line ${cursor + row + 1}`)
      const key = start + Number(fields[1])
      assert(!table.has(key), `Duplicate ${section} row ${key.toString(16)}`)
      table.set(key, Number(fields[2]))
    }
  }
  return { decode, encode }
}

function windowsArea(bytes) {
  const lead = bytes >> 8
  if (lead === 0x87) return flags.necSpecial
  if (lead === 0xed || lead === 0xee) return flags.necSelectedIbm
  if (lead >= 0xfa && lead <= 0xfc) return flags.ibm
  if (lead >= 0xf0 && lead <= 0xf9 || bytes === 0xa0 || bytes >= 0xfd && bytes <= 0xff) return flags.userDefined
  if (bytes === 0x80) return flags.microsoftSingle
  return 0
}

const [jisLines, shiftLines, cp932Lines, windowsLines] = await Promise.all(Object.keys(sources).map(loadSource))
const jis = new Map(mappingRows(jisLines, 3).map(([shift, , cp]) => [shift, cp]))
const shiftJis = new Map(mappingRows(shiftLines, 2))
const cp932 = new Map(mappingRows(cp932Lines, 2))
const windows = parseWindowsTables(windowsLines)
assert.equal(jis.size, 6879)
assert.equal(shiftJis.size, 7037)
assert.equal(cp932.size, 7915)
assert.equal(windows.encode.size, 9486)
assert.deepEqual(new Map([...shiftJis].filter(([bytes]) => bytes > 255)), jis)
for (const [bytes, cp] of cp932) assert.equal(windows.decode.get(bytes), cp)

const properties = new Uint16Array(0x10000)
function mark(cp, mask) {
  assert(cp >= 0 && cp <= 0xffff && (cp < 0xd800 || cp > 0xdfff))
  properties[cp] |= mask
}

for (const cp of jis.values()) mark(cp, flags.jis0208)
for (const [bytes, cp] of shiftJis) {
  if (bytes <= 255) mark(cp, flags.shiftJisSingle)
}
// SHIFTJIS.TXT omits C0 controls and DEL. This profile preserves them byte-for-byte.
for (let cp = 0; cp < 0x20; cp++) mark(cp, flags.shiftJisSingle)
mark(0x7f, flags.shiftJisSingle)

for (const [cp, bytes] of windows.encode) {
  assert(windows.decode.has(bytes), `Missing Windows reverse mapping for U+${cp.toString(16)}`)
  if (windows.decode.get(bytes) !== cp) {
    mark(cp, flags.cp932BestFit)
    continue
  }
  mark(cp, bytes <= 255 ? flags.cp932Single : flags.cp932Double)
  const area = windowsArea(bytes)
  if (area && area !== flags.userDefined) mark(cp, flags.vendorExtension)
}
for (const [bytes, cp] of windows.decode) {
  if (properties[cp] & (flags.cp932Single | flags.cp932Double)) mark(cp, windowsArea(bytes))
}

const runs = []
let previousEnd = -1
for (let start = 0; start < properties.length;) {
  const mask = properties[start]
  let end = start
  while (properties[end + 1] === mask) end++
  if (mask) {
    const gap = start - previousEnd - 1
    assert(Math.max(gap, end - start, mask) <= 0xffff - 0x30, "Mapping run exceeds its storage range")
    runs.push(String.fromCharCode(0x30 + gap, 0x30 + end - start, 0x30 + mask))
    previousEnd = end
  }
  start = end + 1
}

const chunks = []
for (let i = 0; i < runs.length; i += 16) {
  chunks.push(JSON.stringify(runs.slice(i, i + 16).join("")).replace(/[\u2028\u2029]/g,
    (character) => `\\u${character.charCodeAt(0).toString(16)}`))
}
const generated = `// Generated by scripts/generate-mappings.mjs. See docs/mappings.md and LICENSE-Unicode.txt.\n` +
  `// Each run stores a gap from the previous run, length minus one, and flags, offset by 0x30.\n` +
  `export const legacyFlags = ${JSON.stringify(flags, null, 2).replace(/"(\w+)":/g, "$1:")} as const\n\n` +
  `export const packedLegacyRuns =\n  ${chunks.join(" +\n  ")}\n`

if (args.has("--check")) {
  assert.equal((await readFile(output, "utf8")).replace(/\r\n/g, "\n"), generated, "Regenerate src/legacy-data.ts")
} else {
  await mkdir(new URL("../src/", import.meta.url), { recursive: true })
  await writeFile(output, generated)
}
console.log(`Verified four mapping sources and ${runs.length} generated runs.`)
