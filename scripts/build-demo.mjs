import assert from "node:assert/strict"
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises"

const root = new URL("../", import.meta.url)
const directory = new URL("docs/lib/", root)
const check = process.argv.includes("--check")
const sources = (await readdir(new URL("src/", root))).filter((name) => name.endsWith(".ts"))
const modules = sources.map((name) => name.replace(/\.ts$/, ".js")).sort()

if (check) {
  assert.deepEqual((await readdir(directory)).sort(), modules, "Rebuild the demo modules in docs/lib")
} else {
  await Promise.all([mkdir(directory, { recursive: true }), mkdir(new URL("docs/legal/", root), { recursive: true })])
}

for (const [source, destination] of [
  ...modules.map((name) => [`dist/${name}`, `docs/lib/${name}`]),
  ["LICENSE", "docs/legal/mit.txt"],
  ["LICENSE-Unicode.txt", "docs/legal/unicode.txt"],
]) {
  const text = await readFile(new URL(source, root), "utf8")
  const normalized = text.replace(/\r\n/g, "\n")
  const file = new URL(destination, root)
  if (check) {
    assert.equal((await readFile(file, "utf8")).replace(/\r\n/g, "\n"), normalized, `Refresh ${destination}`)
  } else {
    await writeFile(file, normalized)
  }
}
console.log(check ? "GitHub Pages assets match the library build." : "Updated GitHub Pages assets in docs/.")
