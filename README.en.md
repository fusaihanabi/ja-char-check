# ja-char-check

[日本語](README.md) · [Live demo](https://fusaihanabi.github.io/ja-char-check/) · [API](docs/api.md) · [Related libraries](#related-libraries) · [Mapping sources and profiles](docs/mappings.md) · [Changelog](CHANGELOG.md)

TypeScript checks for Japanese character repertoires, encoding compatibility, and byte limits in forms, CSV exports, and legacy integrations. Part of the Fusai Hanabi OSS series. The package provides ES modules and type declarations for browsers and Node.js with zero runtime dependencies.

## Installation

Install a published version with `npm install ja-char-check`. To try an unreleased version from this repository, run `npm ci`, `npm run build`, and `npm pack`, then install the resulting `.tgz` in your project.

Once 0.8.0 is published to npm, a browser can import the ESM build from `https://unpkg.com/ja-char-check@0.8.0/dist/index.js` or `https://cdn.jsdelivr.net/npm/ja-char-check@0.8.0/dist/index.js` in a `type="module"` script. Pin the published version you use in the URL.

## Usage

```ts
import {
  checkByteLimit, checkCharacters, formatByteField, formatByteRecord,
  getByteLength, isEncodable, padToByteLength, parseByteRecord, truncateByBytes,
  suggestReplacements, applyReplacements,
} from "ja-char-check"

isEncodable("髙橋", "shift_jis") // false
isEncodable("髙橋", "cp932")     // true
getByteLength("A髙橋", "cp932")  // 5
truncateByBytes("A髙橋", 4, "cp932") // "A髙"

const check = checkCharacters("受付\n①", {
  encoding: "windows-31j",
  rejectCategories: ["control"],
})
// check.encodable is true; check.ok is false.

const input = "1日〜3日 𠮷田"
const options = { encoding: "cp932" } as const
const suggestions = suggestReplacements(input, options)
// Offers "～" for "〜" and explains the source mapping.

// After the user approves the candidate at this position:
const index = suggestions[0].utf16Index
applyReplacements(input, options, (item) => item.utf16Index === index ? "～" : undefined)
// "1日～3日 𠮷田"
```

`unicode` checks Unicode scalar values. `jis-x-0208` checks character-set membership. The byte APIs accept `utf-8`, `shift_jis`, `cp932`, and `windows-31j` (an alias of `cp932`). Each legacy profile requires an exact code-point round trip. Byte measurement throws `CharacterEncodingError` for lossy mappings, unsupported characters, or lone surrogates. Truncation respects grapheme clusters by default. Grapheme counting and truncation at a grapheme boundary use `Intl.Segmenter`.

The backslash `\` (U+005C) takes two bytes under this library's `shift_jis` profile and one byte under `cp932`. Choose a profile that matches your output encoder's mapping. [Mapping sources and profiles](docs/mappings.md)

For a fixed-width field, set `validation: "prefix"` to stop checking when the byte limit is reached or the next encodable character would exceed it. The default, `validation: "all"`, checks the entire input. [Byte APIs](docs/api.md#文字数バイト数)

```ts
truncateByBytes("A𠮷", 1, "cp932", { validation: "prefix" }) // "A"
```

Use `checkByteLimit` to preview the output before applying a truncation. The result has a `status` of `fits`, `truncated`, or `encoding_error`. [Result details](docs/api.md#文字数バイト数)

```ts
checkByteLimit("A漢", 2, "cp932")
// { status: "truncated", value: "A", byteLength: 1 }
```

Use `padToByteLength` to produce a string of an exact byte width. It defaults to padding the end with ASCII spaces and throws `RangeError` when the input exceeds the target width. [Fill and error details](docs/api.md#固定バイト幅に揃える)

```ts
padToByteLength("A漢", 4, "cp932") // "A漢 "
padToByteLength("42", 6, "cp932", { side: "start", fill: "0" }) // "000042"
```

Use `formatByteField` to validate and format a fixed-width field in one call. It reports `overflow` by default when the input is too wide. Set `overflow: "truncate"` to allow truncation. [Fixed-width field details](docs/api.md#固定長フィールドを整形する)

```ts
formatByteField("A漢", 2, "cp932", { overflow: "truncate" })
// { status: "truncated", value: "A ", inputByteLength: 3, paddingBytes: 1 }
```

Use `formatByteRecord` for ordered fixed-width fields. It reports their starting byte offsets and individual results. When every field reaches its target width, it also returns the record string. [Fixed-width record details](docs/api.md#固定長レコードを整形する)

```ts
const record = formatByteRecord([
  { name: "name", value: "A漢", targetBytes: 4 },
  { name: "number", value: "42", targetBytes: 4, options: { side: "start", fill: "0" } },
], "cp932")

if (record.status === "formatted") console.log(record.value) // "A漢 0042"
```

Use `parseByteRecord` to split a decoded fixed-width record. It checks the total byte width and field boundaries and preserves spaces and zeros used for padding. [Fixed-width parsing details](docs/api.md#固定長レコードを読み取る)

```ts
const parsed = parseByteRecord("A漢 0042", [
  { name: "name", targetBytes: 4 }, { name: "number", targetBytes: 4 },
], "cp932")

if (parsed.status === "parsed") console.log(parsed.fields.map(({ value }) => value)) // ["A漢 ", "0042"]
```

Character positions are zero-based UTF-16 offsets and code-point indices. Replacements require per-occurrence approval and are limited to documented legacy mapping variants and selected Unicode compatibility forms. Name and place-name ideographs are preserved.

## Related libraries

For Japanese forms, normalize the input and validate each field, then use `ja-char-check` to check encoding compatibility and byte limits before saving or exporting to CSV.

| Library | Use it for | Links |
| --- | --- | --- |
| `normalize-ja-input` | Normalize character width, spaces, hyphens, and other input variants | [GitHub](https://github.com/fusaihanabi/normalize-ja-input) · [Live demo](https://fusaihanabi.github.io/normalize-ja-input/) |
| `ja-form-validators` | Validate Japanese postal codes, phone numbers, and furigana | [GitHub](https://github.com/fusaihanabi/ja-form-validators) · [Live demo](https://fusaihanabi.github.io/ja-form-validators/) |
| `tiny-ja-date` | Format Japanese dates and relative dates and calculate business days | [GitHub](https://github.com/fusaihanabi/tiny-ja-date) · [Live demo](https://fusaihanabi.github.io/tiny-ja-date/) |
| `ja-ime-utils` | Distinguish IME confirmation from form submission and process committed input | [GitHub](https://github.com/fusaihanabi/ja-ime-utils) · [Live demo](https://fusaihanabi.github.io/ja-ime-utils/) |
| `ja-input-mask` | Format postal codes, phone numbers, and dates as users type, with Japanese IME support | [GitHub](https://github.com/fusaihanabi/ja-input-mask) · [Live demo](https://fusaihanabi.github.io/ja-input-mask/) |
| `tiny-ja-money` | Parse and format whole yen and calculate tax and allocations | [GitHub](https://github.com/fusaihanabi/tiny-ja-money) · [Live demo](https://fusaihanabi.github.io/tiny-ja-money/) |
| `ja-zengin-utils` | Validate Zengin kana and read or write 120-byte fixed-width bulk transfer files | [GitHub](https://github.com/fusaihanabi/ja-zengin-utils) · [Live demo](https://fusaihanabi.github.io/ja-zengin-utils/) |

[Fusai Hanabi OSS](https://dl.fusai-hanabi.com/)

## Demo and release checks

Run `npm ci`, `npm run typecheck`, `npm test`, `npm run build:demo`, and `npm run check:package`. The package check packs and installs a real tarball in an offline temporary consumer, then checks its ESM entry point and TypeScript declarations.

Serve `docs/` over HTTP to use the interactive demo. For example, run `python -m http.server 8000 --bind 127.0.0.1 --directory docs` and open `http://127.0.0.1:8000/`. The same directory is ready for GitHub Pages. Rebuild and check the generated browser modules with `npm run build:demo` and `npm run check:demo`.

## License

Library and demo code use the [MIT License](LICENSE). Generated mapping data uses the [Unicode License v3](LICENSE-Unicode.txt). See the [mapping sources and generation instructions](docs/mappings.md).
