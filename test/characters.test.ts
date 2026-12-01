import { describe, expect, it } from "vitest"
import {
  applyReplacements, CharacterEncodingError, checkByteLimit, checkCharacters, classifyCharacter,
  countGraphemeClusters, findUnsupportedChars, formatByteField, formatByteRecord, getByteLength, getCharacterCounts,
  isEncodable, padToByteLength, parseByteRecord, suggestReplacements, truncateByBytes,
} from "../src/index.js"
import type { ByteEncoding, CharacterEncoding, FormatByteFieldOptions, PadOptions, TruncateOptions } from "../src/index.js"

describe("Unicode and Japanese repertoires", () => {
  // JIS0208.TXT and SHIFTJIS.TXT v2.0, CP932.TXT v2.01, and Microsoft's bestfit932.txt.
  it.each([
    ["日",          true,  true,  true],  // 0x93FA
    ["髙",          false, false, true],  // 0xFBFC, also 0xEEE0
    ["﨑",          false, false, true],  // 0xFAB1, also 0xED95
    ["𠮷",         false, false, false], // U+20BB7
    ["①",          false, false, true],  // 0x8740
    ["Ⅰ",          false, false, true],  // 0x8754, also 0xFA4A
    ["ⅰ",          false, false, true],  // 0xFA40, also 0xEEEF
    ["∵",          true,  true,  true],  // 0x81E6, also 0x879A and 0xFA5B
    ["😀",         false, false, false],
    ["ｶﾞ",         false, true,  true],  // 0xB6 0xDE
    ["が",          true,  true,  true],  // 0x82AA
    ["か\u3099",   false, false, false], // U+3099 combining voiced mark
    ["葛\u{E0100}", false, false, false],
    ["A",           false, true,  true],
    ["\u0080",      false, false, true],  // CP932 single-byte extension
    ["\uE000",      false, false, true],  // 0xF040
    ["\uE757",      false, false, true],  // 0xF9FC
    ["\uE758",      false, false, false],
    ["\uF8F0",      false, false, true],  // 0xA0
    ["\uF8F3",      false, false, true],  // 0xFF
    ["\uF8F4",      false, false, false],
  ] as const)("checks %j against JIS X 0208, Shift_JIS and CP932", (value, jis, shiftJis, cp932) => {
    expect(isEncodable(value, "unicode")).toBe(true)
    expect(isEncodable(value, "utf-8")).toBe(true)
    expect(isEncodable(value, "jis-x-0208")).toBe(jis)
    expect(isEncodable(value, "shift_jis")).toBe(shiftJis)
    expect(isEncodable(value, "cp932")).toBe(cp932)
    expect(isEncodable(value, "windows-31j")).toBe(cp932)
  })

  it.each([
    ["〜", "～"], ["‖", "∥"], ["−", "－"], ["¢", "￠"], ["£", "￡"], ["¬", "￢"],
  ] as const)("distinguishes mappings for %s and %s", (jis, windows) => {
    expect(getByteLength(jis, "shift_jis")).toBe(2)
    expect(isEncodable(jis, "cp932")).toBe(false)
    expect(getByteLength(windows, "cp932")).toBe(2)
    expect(isEncodable(windows, "shift_jis")).toBe(false)
  })

  it("distinguishes 0x5C, 0x7E and 0x815F and reports Microsoft best-fit mappings", () => {
    expect(getByteLength("¥‾", "shift_jis")).toBe(2)
    expect(getByteLength("\\", "shift_jis")).toBe(2)
    expect(isEncodable("~", "shift_jis")).toBe(false)
    expect(isEncodable("＼", "jis-x-0208")).toBe(false)
    expect(getByteLength("\\", "cp932")).toBe(1)
    expect(getByteLength("\\~＼", "cp932")).toBe(4)
    expect(findUnsupportedChars("¥ü〜", "windows-31j").map(({ reason }) => reason)).toEqual([
      "non_round_trip", "non_round_trip", "unsupported_character",
    ])
  })

  it("matches the documented repertoire totals", () => {
    const allBmp = Array.from({ length: 0x10000 }, (_, cp) => String.fromCharCode(cp))
      // Exclude UTF-16 surrogate code units from the BMP scalar values.
      .map((character) => /[\uD800-\uDFFF]/u.test(character) ? "" : character).join("")
    const count = (encoding: CharacterEncoding) => allBmp.length - findUnsupportedChars(allBmp, encoding).length
    expect(count("jis-x-0208")).toBe(6879)
    expect(count("shift_jis")).toBe(7070)
    const windowsIssues = findUnsupportedChars(allBmp, "cp932")
    expect(allBmp.length - windowsIssues.length).toBe(9402)
    expect(windowsIssues.filter(({ reason }) => reason === "non_round_trip")).toHaveLength(84)
  })

  it.each(["unicode", "utf-8", "shift_jis", "cp932", "windows-31j", "jis-x-0208"] as const)(
    "accepts the empty string for %s and rejects lone surrogates", (encoding) => {
      expect(isEncodable("", encoding)).toBe(true)
      expect(checkCharacters("", { encoding })).toEqual({ ok: true, encodable: true, encoding, issues: [] })
      expect(findUnsupportedChars("\uD800A\uDC00", encoding).filter((issue) => issue.reason === "invalid_surrogate"))
        .toEqual([
          { character: "\uD800", codePoint: 0xd800, utf16Index: 0, codePointIndex: 0, encoding, reason: "invalid_surrogate", severity: "error" },
          { character: "\uDC00", codePoint: 0xdc00, utf16Index: 2, codePointIndex: 2, encoding, reason: "invalid_surrogate", severity: "error" },
        ])
    },
  )

  it("reports each unsupported occurrence and both offsets", () => {
    expect(findUnsupportedChars("A𠮷髙𠮷", "cp932")).toEqual([1, 4].map((utf16Index, index) => ({
      character: "𠮷", codePoint: 0x20bb7, utf16Index, codePointIndex: 1 + index * 2,
      encoding: "cp932", reason: "unsupported_character", severity: "error",
    })))
    expect(() => isEncodable("", "unknown" as CharacterEncoding)).toThrow(RangeError)
  })
})

describe("classification and custom policies", () => {
  it("reports vendor extensions, including duplicate byte assignments", () => {
    expect(classifyCharacter("①").cp932Extensions).toEqual(["nec_special"])
    expect(classifyCharacter("髙").cp932Extensions).toEqual(["nec_selected_ibm", "ibm"])
    expect(classifyCharacter("﨑").categories).toEqual(["compatibility_ideograph", "vendor_extension"])
    expect(classifyCharacter("∵")).toMatchObject({ categories: [], cp932Extensions: ["nec_special", "ibm"] })
    expect(classifyCharacter("\uE000")).toMatchObject({ categories: ["private_use"], cp932Extensions: ["user_defined"] })
    expect(classifyCharacter("\u0080")).toMatchObject({ categories: ["control", "vendor_extension"], cp932Extensions: ["microsoft_single_byte"] })
  })

  it.each([
    ["\n", ["control"]],
    ["\u007F", ["control"]],
    ["\u200B", ["invisible"]],
    ["\u200D", ["invisible"]],
    ["\u2028", ["invisible"]],
    ["\uFEFF", ["invisible"]],
    ["\uFE0F", ["invisible", "variation_selector", "combining_mark"]],
    ["\u{E0100}", ["invisible", "variation_selector", "combining_mark"]],
    ["\u180F", ["invisible", "variation_selector", "combining_mark"]],
    ["\u3099", ["combining_mark"]],
    ["ﾞ", ["halfwidth_kana"]],
    ["　", []],
  ] as const)("classifies %j", (value, expected) => {
    expect(classifyCharacter(value).categories).toEqual(expected)
  })

  it("accepts a single emoji or lone surrogate and rejects strings of other lengths", () => {
    expect(classifyCharacter("😀")).toMatchObject({ isUnicodeScalar: true, codePoint: 0x1f600 })
    expect(classifyCharacter("\uD800")).toMatchObject({ isUnicodeScalar: false, codePoint: 0xd800 })
    expect(() => classifyCharacter("")).toThrow(RangeError)
    expect(() => classifyCharacter("か\u3099")).toThrow(RangeError)
  })

  it("supports string, set and position-aware policies independently of encoding", () => {
    expect(checkCharacters("𠮷吉", { allowedCharacters: "𠮷吉" }).ok).toBe(true)
    expect(checkCharacters("吉田", { allowedCharacters: new Set(["吉"]) })).toMatchObject({
      ok: false, encodable: true, issues: [{ reason: "disallowed_character", character: "田", utf16Index: 1 }],
    })
    expect(checkCharacters("𠮷A", { allowedCharacters: ({ utf16Index }) => utf16Index === 2 }).issues)
      .toMatchObject([{ character: "𠮷", reason: "disallowed_character" }])
    expect(checkCharacters("A", { allowedCharacters: "" }).ok).toBe(false)
    const invalid = checkCharacters("\uD800", { allowedCharacters: () => { throw new Error("unexpected callback") } })
    expect(invalid.issues).toHaveLength(1)
  })

  it("makes categories warnings by default, with opt-in rejection and filtering", () => {
    expect(checkCharacters("\n①", { encoding: "cp932" })).toMatchObject({
      ok: true, encodable: true, issues: [{ reason: "control", severity: "warning" },
        { reason: "vendor_extension", severity: "warning", cp932Extensions: ["nec_special"] }],
    })
    expect(checkCharacters("\u200B\n", { reportCategories: [], rejectCategories: ["control"] })).toMatchObject({
      ok: false, encodable: true, issues: [{ reason: "control", severity: "error" }],
    })
    expect(checkCharacters("\u{E0100}", { encoding: "shift_jis", reportCategories: ["variation_selector"] })
      .issues.map(({ reason }) => reason)).toEqual(["unsupported_character", "variation_selector"])
  })
})

describe("character counts and byte boundaries", () => {
  it("distinguishes UTF-16, code points and grapheme clusters", () => {
    const value = "A𠮷か\u3099葛\u{E0100}👩‍💻"
    expect(getCharacterCounts(value)).toEqual({ utf16CodeUnitCount: 13, codePointCount: 9 })
    expect(countGraphemeClusters(value)).toBe(5)
    expect(getCharacterCounts("\uD800")).toEqual({ utf16CodeUnitCount: 1, codePointCount: 1 })
    expect(getCharacterCounts("")).toEqual({ utf16CodeUnitCount: 0, codePointCount: 0 })
    expect(countGraphemeClusters("")).toBe(0)
  })

  it.each([[0, 1], [0x7f, 1], [0x80, 2], [0x7ff, 2], [0x800, 3], [0xd7ff, 3],
    [0xe000, 3], [0xffff, 3], [0x10000, 4], [0x10ffff, 4]])("counts UTF-8 bytes for U+%i", (cp, bytes) => {
    expect(getByteLength(String.fromCodePoint(cp), "utf-8")).toBe(bytes)
  })

  it("counts mixed legacy bytes and empty strings", () => {
    expect(getByteLength("Aｶﾞ漢\\", "shift_jis")).toBe(7)
    expect(getByteLength("Aｶﾞ漢髙\\\uF8F0\uE000", "cp932")).toBe(11)
    expect(getByteLength("", "utf-8")).toBe(0)
    expect(getByteLength("", "shift_jis")).toBe(0)
    expect(getByteLength("", "windows-31j")).toBe(0)
  })

  it("returns the longest whole-cluster prefix under the byte limit", () => {
    expect(truncateByBytes("A漢字", 0, "shift_jis")).toBe("")
    expect(truncateByBytes("A漢字", 2, "shift_jis")).toBe("A")
    expect(truncateByBytes("A漢字", 3, "shift_jis")).toBe("A漢")
    expect(truncateByBytes("A漢字", 5, "shift_jis")).toBe("A漢字")
    expect(truncateByBytes("A👩‍💻B", 11, "utf-8")).toBe("A")
    expect(truncateByBytes("A👩‍💻B", 12, "utf-8")).toBe("A👩‍💻")
    expect(truncateByBytes("Aか\u3099B", 4, "utf-8")).toBe("A")
    expect(truncateByBytes("A葛\u{E0100}B", 4, "utf-8")).toBe("A")
    expect(truncateByBytes("AｶﾞB", 2, "cp932")).toBe("A")
    expect(truncateByBytes("A\r\nB", 2, "utf-8")).toBe("A")
    expect(truncateByBytes("", 0, "utf-8")).toBe("")
  })

  it("can truncate by code point without ever splitting a surrogate pair", () => {
    const boundary = { boundary: "code-point" } as const
    expect(truncateByBytes("A𠮷B", 4, "utf-8", boundary)).toBe("A")
    expect(truncateByBytes("A𠮷B", 5, "utf-8", boundary)).toBe("A𠮷")
    expect(truncateByBytes("Aか\u3099B", 4, "utf-8", boundary)).toBe("Aか")
    expect(truncateByBytes("AｶﾞB", 2, "cp932", boundary)).toBe("Aｶ")
  })

  it("validates the whole input even after the byte limit", () => {
    expect(() => truncateByBytes("A髙😀", 0, "cp932")).toThrow(CharacterEncodingError)
    expect(() => truncateByBytes("A𠮷", 1, "cp932")).toThrow(CharacterEncodingError)
    expect(() => truncateByBytes("A𠮷", 1, "cp932", { validation: "all" })).toThrow(CharacterEncodingError)
    expect(() => truncateByBytes("ABC😀", 2, "cp932")).toThrow(expect.objectContaining({ issue: {
      character: "😀", codePoint: 0x1f600, utf16Index: 3, codePointIndex: 3,
      reason: "unsupported_character", encoding: "cp932", severity: "error",
    } }))
    expect(() => getByteLength("\uD800", "utf-8")).toThrow(expect.objectContaining({
      issue: expect.objectContaining({ reason: "invalid_surrogate" }),
    }))
    expect(() => getByteLength("¥", "cp932")).toThrow(expect.objectContaining({
      issue: expect.objectContaining({ reason: "non_round_trip" }),
    }))
  })

  it("stops prefix validation when the byte limit is reached or the next character cannot fit", () => {
    const options = { validation: "prefix" } as const
    expect(truncateByBytes("A𠮷", 1, "cp932", options)).toBe("A")
    expect(truncateByBytes("A漢𠮷", 2, "cp932", options)).toBe("A")
    expect(truncateByBytes("𠮷", 0, "cp932", options)).toBe("")
    expect(truncateByBytes("漢𠮷", 1, "cp932", options)).toBe("")
    expect(truncateByBytes("A漢", 5, "cp932", options)).toBe("A漢")
  })

  it("reports the original position of an encoding failure before the prefix limit", () => {
    const options = { validation: "prefix" } as const
    expect(() => truncateByBytes("A𠮷", 2, "cp932", options)).toThrow(expect.objectContaining({ issue: {
      character: "𠮷", codePoint: 0x20bb7, utf16Index: 1, codePointIndex: 1,
      reason: "unsupported_character", encoding: "cp932", severity: "error",
    } }))
    expect(truncateByBytes("😀\uD800", 4, "utf-8", options)).toBe("😀")
    expect(() => truncateByBytes("😀\uD800", 5, "utf-8", options)).toThrow(expect.objectContaining({ issue: {
      character: "\uD800", codePoint: 0xd800, utf16Index: 2, codePointIndex: 1,
      reason: "invalid_surrogate", encoding: "utf-8", severity: "error",
    } }))
  })

  it("uses the original grapheme boundaries after prefix validation stops", () => {
    const options = { validation: "prefix" } as const
    const input = "Aか\u3099"
    expect(truncateByBytes(input, 3, "cp932", options)).toBe("A")
    expect(truncateByBytes(input, 3, "cp932", { ...options, boundary: "code-point" })).toBe("Aか")
    expect(() => truncateByBytes(input, 4, "cp932", options)).toThrow(CharacterEncodingError)
  })

  it("validates truncation options even when a zero-byte prefix can be returned", () => {
    expect(() => truncateByBytes("", 0, "utf-8", { validation: "unknown" as TruncateOptions["validation"] }))
      .toThrow(RangeError)
    expect(() => truncateByBytes("", 0, "unicode" as ByteEncoding, { validation: "prefix" })).toThrow(RangeError)
  })

  it.each([-1, 0.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1])("rejects a byte limit of %j", (limit) => {
    expect(() => truncateByBytes("", limit, "utf-8")).toThrow(RangeError)
  })

  it("rejects a repertoire without a concrete byte encoding at runtime", () => {
    expect(() => getByteLength("", "jis-x-0208" as ByteEncoding)).toThrow(RangeError)
  })
})

describe("byte limit results", () => {
  it("reports the original value and its byte length when it fits", () => {
    expect(checkByteLimit("A漢", 3, "cp932")).toEqual({ status: "fits", value: "A漢", byteLength: 3 })
    expect(checkByteLimit("", 0, "cp932")).toEqual({ status: "fits", value: "", byteLength: 0 })
  })

  it("reports the retained byte length even when the field has room left", () => {
    expect(checkByteLimit("A漢", 2, "cp932")).toEqual({ status: "truncated", value: "A", byteLength: 1 })
    expect(checkByteLimit("漢", 0, "cp932")).toEqual({ status: "truncated", value: "", byteLength: 0 })
    expect(checkByteLimit("𠮷", 0, "cp932", { validation: "prefix" }))
      .toEqual({ status: "truncated", value: "", byteLength: 0 })
  })

  it("measures the result after adjusting to the requested boundary", () => {
    const input = "Aか\u3099"
    expect(checkByteLimit(input, 4, "utf-8")).toEqual({ status: "truncated", value: "A", byteLength: 1 })
    expect(checkByteLimit(input, 4, "utf-8", { boundary: "code-point" }))
      .toEqual({ status: "truncated", value: "Aか", byteLength: 4 })
    expect(checkByteLimit(input, 3, "cp932", { validation: "prefix" }))
      .toEqual({ status: "truncated", value: "A", byteLength: 1 })
  })

  it("reports the first encoding issue within the selected validation range", () => {
    const input = "A𠮷"
    const failure = { status: "encoding_error", issue: {
      character: "𠮷", codePoint: 0x20bb7, utf16Index: 1, codePointIndex: 1,
      reason: "unsupported_character", encoding: "cp932", severity: "error",
    } }
    expect(checkByteLimit(input, 1, "cp932")).toEqual(failure)
    expect(checkByteLimit(input, 1, "cp932", { validation: "prefix" }))
      .toEqual({ status: "truncated", value: "A", byteLength: 1 })
    expect(checkByteLimit(input, 2, "cp932", { validation: "prefix" })).toEqual(failure)
    expect(checkByteLimit("😀\uD800", 5, "utf-8")).toEqual({ status: "encoding_error", issue: {
      character: "\uD800", codePoint: 0xd800, utf16Index: 2, codePointIndex: 1,
      reason: "invalid_surrogate", encoding: "utf-8", severity: "error",
    } })
  })

  it("throws for invalid arguments", () => {
    expect(() => checkByteLimit("", -1, "utf-8")).toThrow(RangeError)
    expect(() => checkByteLimit("", 0, "unicode" as ByteEncoding)).toThrow(RangeError)
    expect(() => checkByteLimit("", 0, "utf-8", { validation: "unknown" as TruncateOptions["validation"] }))
      .toThrow(RangeError)
  })
})

describe("fixed byte width padding", () => {
  it("pads either side to the exact byte width", () => {
    expect(padToByteLength("A漢", 4, "cp932")).toBe("A漢 ")
    expect(padToByteLength("42", 6, "cp932", { side: "start", fill: "0" })).toBe("000042")
    const padded = padToByteLength("😀", 6, "utf-8", { fill: "0" })
    expect(padded).toBe("😀00")
    expect(getByteLength(padded, "utf-8")).toBe(6)
  })

  it("accepts empty input and preserves input already at the target", () => {
    expect(padToByteLength("", 0, "cp932")).toBe("")
    expect(padToByteLength("", 3, "cp932")).toBe("   ")
    expect(padToByteLength("A漢 ", 4, "cp932", { side: "start", fill: "0" })).toBe("A漢 ")
  })

  it("checks that the fill is one round-trip byte in the selected encoding", () => {
    expect(padToByteLength("A", 3, "cp932", { fill: "ｱ" })).toBe("Aｱｱ")
    expect(() => padToByteLength("A", 3, "utf-8", { fill: "ｱ" })).toThrow(RangeError)
    expect(padToByteLength("A", 2, "shift_jis", { fill: "¥" })).toBe("A¥")
    expect(() => padToByteLength("A", 2, "cp932", { fill: "¥" })).toThrow(RangeError)
    expect(padToByteLength("A", 2, "utf-8", { fill: "\t" })).toBe("A\t")
  })

  it.each(["", "00", "漢", "😀", "\uD800"])("rejects an invalid fill %j even without padding", (fill) => {
    expect(() => padToByteLength("A", 1, "cp932", { fill })).toThrow(RangeError)
  })

  it.each([-1, 0.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1])("rejects an invalid target of %j", (target) => {
    expect(() => padToByteLength("", target, "utf-8")).toThrow(RangeError)
  })

  it("validates encoding and options before measuring the input", () => {
    expect(() => padToByteLength("", 0, "jis-x-0208" as ByteEncoding)).toThrow(RangeError)
    expect(() => padToByteLength("", 0, "cp932", { side: "middle" as PadOptions["side"] })).toThrow(RangeError)
    expect(() => padToByteLength("𠮷", 0, "cp932", { fill: "漢" })).toThrow(RangeError)
  })

  it("reports encoding issues before checking whether the input is too wide", () => {
    expect(() => padToByteLength("A𠮷", 0, "cp932")).toThrow(CharacterEncodingError)
    expect(() => padToByteLength("😀\uD800", 1, "utf-8")).toThrow(expect.objectContaining({ issue: {
      character: "\uD800", codePoint: 0xd800, utf16Index: 2, codePointIndex: 1,
      reason: "invalid_surrogate", encoding: "utf-8", severity: "error",
    } }))
    expect(() => padToByteLength("A漢", 2, "cp932")).toThrow(/3 bytes.*targetBytes \(2\)/)
  })
})

describe("fixed byte field formatting", () => {
  it("pads a field that fits and reports how many bytes were added", () => {
    expect(formatByteField("A漢", 4, "cp932")).toEqual({
      status: "formatted", value: "A漢 ", inputByteLength: 3, paddingBytes: 1,
    })
    expect(formatByteField("A漢", 3, "cp932")).toEqual({
      status: "formatted", value: "A漢", inputByteLength: 3, paddingBytes: 0,
    })
  })

  it("returns an overflow result unless truncation is opted in", () => {
    expect(formatByteField("A漢", 2, "cp932")).toEqual({ status: "overflow", inputByteLength: 3, targetBytes: 2 })
    expect(formatByteField("A漢", 2, "cp932", { overflow: "truncate" })).toEqual({
      status: "truncated", value: "A ", inputByteLength: 3, paddingBytes: 1,
    })
    expect(formatByteField("A漢", 2, "cp932", { overflow: "truncate", side: "start", fill: "0" })).toEqual({
      status: "truncated", value: "0A", inputByteLength: 3, paddingBytes: 1,
    })
  })

  it("computes padding after adjusting the truncation boundary", () => {
    const input = "Aか\u3099"
    expect(formatByteField(input, 4, "utf-8", { overflow: "truncate" })).toEqual({
      status: "truncated", value: "A   ", inputByteLength: 7, paddingBytes: 3,
    })
    expect(formatByteField(input, 4, "utf-8", { overflow: "truncate", boundary: "code-point" })).toEqual({
      status: "truncated", value: "Aか", inputByteLength: 7, paddingBytes: 0,
    })
  })

  it("classifies an empty field and both overflow modes at width zero", () => {
    expect(formatByteField("", 0, "cp932")).toEqual({
      status: "formatted", value: "", inputByteLength: 0, paddingBytes: 0,
    })
    expect(formatByteField("漢", 0, "cp932")).toEqual({ status: "overflow", inputByteLength: 2, targetBytes: 0 })
    expect(formatByteField("漢", 0, "cp932", { overflow: "truncate" })).toEqual({
      status: "truncated", value: "", inputByteLength: 2, paddingBytes: 0,
    })
  })

  it("returns the first encoding issue before applying any overflow policy", () => {
    const issue = findUnsupportedChars("A𠮷", "cp932")[0]
    expect(formatByteField("A𠮷", 1, "cp932")).toEqual({ status: "encoding_error", issue })
    expect(formatByteField("A𠮷", 1, "cp932", { overflow: "truncate" })).toEqual({ status: "encoding_error", issue })
    expect(formatByteField("😀\uD800", 0, "utf-8", { overflow: "truncate" })).toMatchObject({
      status: "encoding_error", issue: { reason: "invalid_surrogate", utf16Index: 2, codePointIndex: 1 },
    })
  })

  it("validates all options before checking the field contents", () => {
    expect(() => formatByteField("", 0, "unicode" as ByteEncoding)).toThrow(RangeError)
    expect(() => formatByteField("", -1, "utf-8")).toThrow(RangeError)
    expect(() => formatByteField("𠮷", 0, "cp932", { fill: "漢" })).toThrow(RangeError)
    expect(() => formatByteField("", 0, "cp932", { side: "left" as PadOptions["side"] })).toThrow(RangeError)
    expect(() => formatByteField("", 0, "cp932", { overflow: "ignore" as FormatByteFieldOptions["overflow"] }))
      .toThrow(RangeError)
    expect(() => formatByteField("", 0, "cp932", { boundary: "word" as FormatByteFieldOptions["boundary"] }))
      .toThrow(RangeError)
  })
})

describe("fixed byte record formatting", () => {
  it("joins fields in order and uses their encoded widths for offsets", () => {
    const record = formatByteRecord([
      { name: "name", value: "A漢", targetBytes: 4 },
      { name: "number", value: "42", targetBytes: 4, options: { side: "start", fill: "0" } },
    ], "cp932")
    expect(record).toEqual({ status: "formatted", value: "A漢 0042", byteLength: 8, fields: [
      { name: "name", fieldIndex: 0, byteOffset: 0, targetBytes: 4,
        result: { status: "formatted", value: "A漢 ", inputByteLength: 3, paddingBytes: 1 } },
      { name: "number", fieldIndex: 1, byteOffset: 4, targetBytes: 4,
        result: { status: "formatted", value: "0042", inputByteLength: 2, paddingBytes: 2 } },
    ] })
  })

  it("reports truncation when at least one field opts in and is shortened", () => {
    expect(formatByteRecord([
      { name: "name", value: "A漢", targetBytes: 2, options: { overflow: "truncate" } },
      { name: "number", value: "42", targetBytes: 2 },
    ], "cp932")).toEqual({ status: "truncated", value: "A 42", byteLength: 4, fields: [
      { name: "name", fieldIndex: 0, byteOffset: 0, targetBytes: 2,
        result: { status: "truncated", value: "A ", inputByteLength: 3, paddingBytes: 1 } },
      { name: "number", fieldIndex: 1, byteOffset: 2, targetBytes: 2,
        result: { status: "formatted", value: "42", inputByteLength: 2, paddingBytes: 0 } },
    ] })
  })

  it("collects errors and later successful results at their planned offsets", () => {
    const encodingIssue = findUnsupportedChars("A𠮷", "cp932")[0]
    expect(formatByteRecord([
      { name: "field", value: "A漢", targetBytes: 2 },
      { name: "field", value: "A𠮷", targetBytes: 4, options: { overflow: "truncate" } },
      { name: "field", value: "123", targetBytes: 2, options: { overflow: "truncate" } },
    ], "cp932")).toEqual({ status: "field_error", targetBytes: 8, fields: [
      { name: "field", fieldIndex: 0, byteOffset: 0, targetBytes: 2,
        result: { status: "overflow", inputByteLength: 3, targetBytes: 2 } },
      { name: "field", fieldIndex: 1, byteOffset: 2, targetBytes: 4,
        result: { status: "encoding_error", issue: encodingIssue } },
      { name: "field", fieldIndex: 2, byteOffset: 6, targetBytes: 2,
        result: { status: "truncated", value: "12", inputByteLength: 3, paddingBytes: 0 } },
    ] })
  })

  it("accepts an empty record and a field of width zero", () => {
    expect(formatByteRecord([], "utf-8")).toEqual({ status: "formatted", value: "", byteLength: 0, fields: [] })
    const record = formatByteRecord([
      { name: "discard", value: "A", targetBytes: 0, options: { overflow: "truncate" } },
      { name: "next", value: "漢", targetBytes: 3 },
    ], "utf-8")
    expect(record).toMatchObject({ status: "truncated", value: "漢", byteLength: 3 })
    expect(record.fields.map(({ byteOffset }) => byteOffset)).toEqual([0, 0])
  })

  it("rejects layouts whose combined width exceeds the safe integer limit before formatting", () => {
    const huge = { name: "huge", value: "", targetBytes: Number.MAX_SAFE_INTEGER }
    expect(() => formatByteRecord([huge, { name: "more", value: "A", targetBytes: 1 }], "cp932"))
      .toThrow("Total record width must be a safe integer")
    const record = formatByteRecord([
      { ...huge, value: "𠮷" }, { name: "empty", value: "", targetBytes: 0 },
    ], "cp932")
    expect(record).toMatchObject({ status: "field_error", targetBytes: Number.MAX_SAFE_INTEGER })
    expect(record.fields[1].byteOffset).toBe(Number.MAX_SAFE_INTEGER)
  })

  it("throws for invalid field settings and invalid encodings", () => {
    expect(() => formatByteRecord([], "unicode" as ByteEncoding)).toThrow(RangeError)
    expect(() => formatByteRecord([{ name: "bad", value: "A", targetBytes: -1 }], "utf-8")).toThrow(RangeError)
    expect(() => formatByteRecord([
      { name: "overflow", value: "A", targetBytes: 0 },
      { name: "bad fill", value: "", targetBytes: 0, options: { fill: "漢" } },
    ], "utf-8")).toThrow(RangeError)
    expect(() => Reflect.apply(formatByteRecord, undefined, [[{ name: "bad", value: 7, targetBytes: 1 }], "utf-8"]))
      .toThrow(RangeError)
  })
})

describe("fixed byte record parsing", () => {
  it("splits a CP932 record in byte order and keeps padding", () => {
    const fields = [{ name: "name", targetBytes: 4 }, { name: "number", targetBytes: 4 }]
    expect(parseByteRecord("A漢 0042", fields, "cp932")).toEqual({ status: "parsed", byteLength: 8, fields: [
      { ...fields[0], fieldIndex: 0, byteOffset: 0, value: "A漢 " },
      { ...fields[1], fieldIndex: 1, byteOffset: 4, value: "0042" },
    ] })
  })

  it("reports the first field end inside a multibyte character", () => {
    const fields = [{ name: "first", targetBytes: 2 }, { name: "second", targetBytes: 1 }]
    const expected = {
      status: "split_character", fieldIndex: 0, byteOffset: 2, characterByteOffset: 1, characterByteLength: 2,
      position: { character: "漢", codePoint: 0x6f22, utf16Index: 1, codePointIndex: 1 },
    }
    expect(parseByteRecord("A漢", fields, "cp932")).toEqual(expected)
    expect(parseByteRecord("A漢", [fields[0], { name: "empty", targetBytes: 0 }, fields[1]], "cp932")).toEqual(expected)
  })

  it("gives length mismatches priority over split boundaries", () => {
    const fields = [{ name: "first", targetBytes: 2 }, { name: "second", targetBytes: 2 }]
    expect(parseByteRecord("A漢", fields, "cp932")).toEqual({ status: "length_mismatch", byteLength: 3, targetBytes: 4 })
    expect(parseByteRecord("A漢", fields.slice(0, 1), "cp932"))
      .toEqual({ status: "length_mismatch", byteLength: 3, targetBytes: 2 })
  })

  it("checks the entire input for encoding issues before reporting layout errors", () => {
    const fields = [{ name: "first", targetBytes: 2 }, { name: "second", targetBytes: 2 }]
    for (const value of ["A𠮷", "A漢𠮷"]) {
      expect(parseByteRecord(value, fields, "cp932")).toEqual({
        status: "encoding_error", issue: findUnsupportedChars(value, "cp932")[0],
      })
    }
    expect(parseByteRecord("😀\uD800", [], "utf-8")).toMatchObject({
      status: "encoding_error", issue: { reason: "invalid_surrogate", utf16Index: 2, codePointIndex: 1 },
    })
  })

  it("handles zero-width fields before, between, and after characters", () => {
    expect(parseByteRecord("", [], "utf-8")).toEqual({ status: "parsed", byteLength: 0, fields: [] })
    const fields = [0, 1, 0, 2, 0, 0].map((targetBytes) => ({ name: "field", targetBytes }))
    expect(parseByteRecord("A漢", fields, "cp932")).toEqual({ status: "parsed", byteLength: 3, fields: [
      { ...fields[0], fieldIndex: 0, byteOffset: 0, value: "" },
      { ...fields[1], fieldIndex: 1, byteOffset: 0, value: "A" },
      { ...fields[2], fieldIndex: 2, byteOffset: 1, value: "" },
      { ...fields[3], fieldIndex: 3, byteOffset: 1, value: "漢" },
      { ...fields[4], fieldIndex: 4, byteOffset: 3, value: "" },
      { ...fields[5], fieldIndex: 5, byteOffset: 3, value: "" },
    ] })
  })

  it("splits only at Unicode code point boundaries", () => {
    const fields = [4, 3, 3].map((targetBytes) => ({ name: "part", targetBytes }))
    const result = parseByteRecord("😀か\u3099", fields, "utf-8")
    expect(result).toMatchObject({ status: "parsed", byteLength: 10 })
    if (result.status !== "parsed") throw new Error("Expected parsed fields")
    expect(result.fields.map(({ value }) => value)).toEqual(["😀", "か", "\u3099"])
    expect(parseByteRecord("A😀Z", [2, 4].map((targetBytes) => ({ name: "part", targetBytes })), "utf-8")).toEqual({
      status: "split_character", fieldIndex: 0, byteOffset: 2, characterByteOffset: 1, characterByteLength: 4,
      position: { character: "😀", codePoint: 0x1f600, utf16Index: 1, codePointIndex: 1 },
    })
  })

  it("reads records produced by formatByteRecord", () => {
    const fields = [
      { name: "name", value: "A漢", targetBytes: 2, options: { overflow: "truncate" } },
      { name: "number", value: "42", targetBytes: 4, options: { side: "start", fill: "0" } },
    ] as const
    const record = formatByteRecord(fields, "windows-31j")
    if (record.status === "field_error") throw new Error("Expected a formatted record")
    expect(parseByteRecord(record.value, fields, "windows-31j")).toEqual({ status: "parsed", byteLength: 6, fields: [
      { name: "name", targetBytes: 2, fieldIndex: 0, byteOffset: 0, value: "A " },
      { name: "number", targetBytes: 4, fieldIndex: 1, byteOffset: 2, value: "0042" },
    ] })
  })

  it("rejects invalid layouts before reading and accepts the maximum safe width", () => {
    const huge = { name: "huge", targetBytes: Number.MAX_SAFE_INTEGER }
    expect(() => parseByteRecord("𠮷", [huge, { name: "more", targetBytes: 1 }], "cp932")).toThrow(RangeError)
    expect(parseByteRecord("", [huge], "cp932")).toEqual({
      status: "length_mismatch", byteLength: 0, targetBytes: Number.MAX_SAFE_INTEGER,
    })
    expect(() => parseByteRecord("", [{ name: "bad", targetBytes: -1 }], "utf-8")).toThrow(RangeError)
    expect(() => parseByteRecord("", [], "unicode" as ByteEncoding)).toThrow(RangeError)
  })
})

describe("replacement suggestions and approval", () => {
  it("provides evidence for selected mappings and excludes name variants", () => {
    expect(suggestReplacements("𠮷髙﨑神〜¥", { encoding: "cp932" })).toMatchObject([
      { character: "〜", utf16Index: 5, codePointIndex: 4, candidates: [
        { replacement: "～", kind: "legacy_mapping_variant", basis: "shared_legacy_code", legacyCode: 0x8160 },
      ] },
      { character: "¥", reason: "non_round_trip", candidates: [
        { replacement: "￥", kind: "unicode_compatibility", basis: "width_variant" },
      ] },
    ])
    expect(suggestReplacements("①Ⅰ", { encoding: "shift_jis" }).map(({ candidates }) => candidates[0])).toEqual([
      { replacement: "1", kind: "unicode_compatibility", basis: "unicode_nfkc" },
      { replacement: "I", kind: "unicode_compatibility", basis: "unicode_nfkc" },
    ])
    expect(suggestReplacements("①Ⅰ〜", { encoding: "utf-8" })).toEqual([])
    expect(suggestReplacements("①", { encoding: "jis-x-0208" })).toEqual([])
  })

  it.each(["windows-31j", "jis-x-0208"] as const)("reports the yen width variant for %s", (encoding) => {
    expect(suggestReplacements("¥", { encoding })[0]?.candidates).toEqual([
      { replacement: "￥", kind: "unicode_compatibility", basis: "width_variant" },
    ])
  })

  it("applies approved occurrences once and preserves the other input", () => {
    const encoding = { encoding: "shift_jis" } as const
    const input = "𠮷①①Ⅻ\uD800"
    expect(applyReplacements(input, encoding, () => undefined)).toBe(input)
    expect(applyReplacements(input, encoding, ({ utf16Index, candidates }) =>
      utf16Index >= 3 ? candidates[0].replacement : undefined)).toBe("𠮷①1XII\uD800")
    expect(() => applyReplacements(input, encoding, () => "2")).toThrow(RangeError)
    expect(() => Reflect.apply(applyReplacements, undefined, [input, encoding])).toThrow(TypeError)
  })
})
