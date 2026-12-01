import {
  applyReplacements, checkByteLimit, checkCharacters, classifyCharacter, countGraphemeClusters,
  findUnsupportedChars, formatByteField, formatByteRecord, getByteLength, getCharacterCounts,
  isEncodable, padToByteLength, parseByteRecord, suggestReplacements, truncateByBytes, CharacterEncodingError,
} from "ja-char-check"
import type {
  CharacterEncoding, CharacterIssue, CheckByteLimitResult, CheckCharactersResult, EncodingFailureReason,
  FormatByteFieldOptions, FormatByteFieldResult, FormatByteRecordField, FormatByteRecordFieldResult,
  FormatByteRecordResult, PadOptions, ParseByteRecordField, ParsedByteRecordField, ParseByteRecordResult, TruncateOptions,
} from "ja-char-check"

const encoding: CharacterEncoding = "windows-31j"
const result: CheckCharactersResult = checkCharacters("髙吉𠮷", { encoding })
const issue: CharacterIssue | undefined = result.issues.find((item) => item.severity === "error")
const reason: EncodingFailureReason = "unsupported_character"
if (issue?.reason !== reason || issue.utf16Index !== 2) throw new Error("Unexpected validation result")
if (!classifyCharacter("髙").cp932Extensions.includes("ibm")) throw new Error("Missing extension")
if (countGraphemeClusters("か\u3099") !== 1 || getCharacterCounts("𠮷").utf16CodeUnitCount !== 2) {
  throw new Error("Unexpected counts")
}
if (isEncodable("髙", "shift_jis") || findUnsupportedChars("髙", encoding).length !== 0) {
  throw new Error("Unexpected repertoire")
}
if (getByteLength("A髙", encoding) !== 3 || truncateByBytes("A髙", 2, encoding) !== "A") {
  throw new Error("Unexpected byte result")
}
const prefixOptions: TruncateOptions = { validation: "prefix" }
if (truncateByBytes("A𠮷", 1, encoding, prefixOptions) !== "A") throw new Error("Unexpected prefix result")
const byteLimit: CheckByteLimitResult = checkByteLimit("A𠮷", 1, encoding, prefixOptions)
if (byteLimit.status !== "truncated" || byteLimit.value !== "A" || byteLimit.byteLength !== 1) {
  throw new Error("Unexpected byte limit result")
}
const byteIssue: CheckByteLimitResult = checkByteLimit("A𠮷", 1, encoding)
if (byteIssue.status !== "encoding_error" || byteIssue.issue.utf16Index !== 1) {
  throw new Error("Unexpected byte limit issue")
}
const padOptions: PadOptions = { side: "start", fill: "0" }
const padded = padToByteLength("A髙", 5, encoding, padOptions)
if (padded !== "00A髙" || getByteLength(padded, encoding) !== 5) throw new Error("Unexpected padding result")
const fieldOptions: FormatByteFieldOptions = { overflow: "truncate", side: "start", fill: "0" }
const field: FormatByteFieldResult = formatByteField("A髙", 2, encoding, fieldOptions)
if (field.status !== "truncated" || field.value !== "0A" || field.inputByteLength !== 3 || field.paddingBytes !== 1) {
  throw new Error("Unexpected field formatting result")
}
const recordFields: readonly FormatByteRecordField[] = [
  { name: "name", value: "A髙", targetBytes: 4 },
  { name: "number", value: "42", targetBytes: 4, options: padOptions },
]
const record: FormatByteRecordResult = formatByteRecord(recordFields, encoding)
const lastField: FormatByteRecordFieldResult = record.fields[1]
if (record.status !== "formatted" || record.value !== "A髙 0042" || record.byteLength !== 8 || lastField.byteOffset !== 4) {
  throw new Error("Unexpected record formatting result")
}
const layout: readonly ParseByteRecordField[] = recordFields
const parsed: ParseByteRecordResult = parseByteRecord(record.value, layout, encoding)
if (parsed.status !== "parsed" || parsed.byteLength !== 8) throw new Error("Unexpected record parsing result")
const parsedLast: ParsedByteRecordField = parsed.fields[1]
if (parsedLast.byteOffset !== 4 || parsedLast.value !== "0042") throw new Error("Unexpected parsed field")
const replacement = suggestReplacements("〜", { encoding })[0].candidates[0].replacement
if (applyReplacements("〜𠮷", { encoding }, () => replacement) !== "～𠮷") throw new Error("Unexpected replacement")
const yen = suggestReplacements("¥", { encoding })[0]?.candidates[0]
if (yen?.basis !== "width_variant" || yen.replacement !== "￥") throw new Error("Unexpected yen replacement")
try {
  getByteLength("𠮷", encoding)
  throw new Error("Expected CharacterEncodingError")
} catch (error) {
  if (!(error instanceof CharacterEncodingError) || error.issue.reason !== reason) throw error
}

// @ts-expect-error Unicode is a repertoire and has no byte count.
void (() => getByteLength("A", "unicode"))
