import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { copyFile, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = await realpath(fileURLToPath(new URL("../", import.meta.url)))
const npm = process.env.npm_execpath
if (!npm) throw new Error("Run this check with npm run check:package")
const consumer = await realpath(await mkdtemp(join(root, ".check-package-")))
if (dirname(consumer) !== root) throw new Error("Package check directory escaped the repository")

try {
  // A publish dry run still needs a real tarball and install in this temporary directory.
  const pack = execFileSync(process.execPath, [npm, "pack", "--no-dry-run", "--offline", "--ignore-scripts", "--json",
    "--pack-destination", consumer], { cwd: root, encoding: "utf8" })
  const [manifest] = JSON.parse(pack)
  const paths = manifest.files.map(({ path }) => path)
  for (const path of ["dist/index.js", "dist/index.d.ts", "dist/legacy-data.js"]) {
    assert(paths.includes(path), `Missing package file ${path}`)
  }
  assert.deepEqual(paths.filter((path) => !path.startsWith("dist/")).sort(), ["README.md", "README.en.md",
    "CHANGELOG.md", "LICENSE", "LICENSE-Unicode.txt", "docs/api.md", "docs/mappings.md", "package.json"].sort())

  await writeFile(join(consumer, "package.json"), JSON.stringify({ name: "package-consumer", private: true }))
  await copyFile(new URL("../test/package-consumer.mts", import.meta.url), join(consumer, "consumer.mts"))
  const runOptions = { cwd: consumer, stdio: "inherit" }
  execFileSync(process.execPath, [npm, "install", "--no-dry-run", "--offline", "--ignore-scripts", "--no-audit", "--no-fund",
    join(consumer, manifest.filename)], runOptions)
  const installed = JSON.parse(await readFile(join(consumer, "node_modules", manifest.name, "package.json"), "utf8"))
  assert.equal(installed.sideEffects, false)
  assert.deepEqual(installed.dependencies ?? {}, {})

  const tsc = join(root, "node_modules", "typescript", "bin", "tsc")
  execFileSync(process.execPath, [tsc, "--module", "NodeNext", "--target", "ES2020", "--strict", "consumer.mts"], runOptions)
  execFileSync(process.execPath, ["consumer.mjs"], runOptions)
  console.log(`${manifest.filename}: ${manifest.size} bytes packed, ${manifest.unpackedSize} bytes unpacked. ESM and types passed.`)
} finally {
  await rm(consumer, { recursive: true, force: true, maxRetries: 3 })
}
