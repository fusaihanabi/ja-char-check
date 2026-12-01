import { iterateCharacters, segmentGraphemes } from "./characters.js"
import type { CharacterPosition } from "./characters.js"
import { encodingIssue, measureCharacter, validateEncoding } from "./encoding.js"
import type { ByteEncoding, CharacterEncoding, EncodingIssue } from "./encoding.js"

export class CharacterEncodingError extends Error {
  readonly issue: EncodingIssue

  constructor(issue: EncodingIssue) {
    const code = issue.codePoint.toString(16).toUpperCase().padStart(4, "0")
    super(`${issue.encoding}: ${issue.reason} at UTF-16 index ${issue.utf16Index} (U+${code})`)
    this.name = "CharacterEncodingError"
    this.issue = issue
  }
}

function validateByteEncoding(encoding: CharacterEncoding): void {
  validateEncoding(encoding)
  if (encoding === "unicode" || encoding === "jis-x-0208") {
    throw new RangeError(`Byte measurement requires a concrete encoding: ${encoding}`)
  }
}

function measureValue(value: string, encoding: ByteEncoding, maxBytes: number, stopAtLimit = false) {
  let byteLength = 0
  let prefixEnd = 0
  let prefixByteLength = 0
  for (const position of iterateCharacters(value)) {
    const size = measureCharacter(position.codePoint, encoding)
    if (typeof size !== "number") throw new CharacterEncodingError(encodingIssue(position, encoding, size))
    byteLength += size
    if (byteLength <= maxBytes) {
      prefixEnd = position.utf16Index + position.character.length
      prefixByteLength = byteLength
    }
    if (stopAtLimit && byteLength >= maxBytes) break
  }
  return { byteLength, prefixEnd, prefixByteLength }
}

export function getByteLength(value: string, encoding: ByteEncoding): number {
  validateByteEncoding(encoding)
  return measureValue(value, encoding, Infinity).byteLength
}

export interface TruncateOptions {
  boundary?: "grapheme" | "code-point"
  validation?: "all" | "prefix"
}

interface MeasuredPrefix {
  prefixEnd: number
  prefixByteLength: number
}

function validateBoundary(boundary: TruncateOptions["boundary"]): void {
  if (boundary !== "grapheme" && boundary !== "code-point") throw new RangeError(`Unknown boundary: ${boundary}`)
}

function prefixAtBoundary(
  value: string, { prefixEnd, prefixByteLength }: MeasuredPrefix, boundary: TruncateOptions["boundary"],
) {
  let end = prefixEnd
  if (boundary === "grapheme" && prefixEnd > 0 && prefixEnd < value.length) {
    end = segmentGraphemes(value).containing(prefixEnd)!.index
  }
  return { end, prefixEnd, prefixByteLength }
}

function getRetainedByteLength(
  value: string, encoding: ByteEncoding, { end, prefixEnd, prefixByteLength }: MeasuredPrefix & { end: number },
): number {
  if (end === prefixEnd) return prefixByteLength
  // Subtract the measured part of the last cluster without rescanning the retained prefix.
  return prefixByteLength - getByteLength(value.slice(end, prefixEnd), encoding)
}

function findBytePrefix(value: string, maxBytes: number, encoding: ByteEncoding, options: TruncateOptions) {
  validateByteEncoding(encoding)
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
    throw new RangeError("maxBytes must be a non-negative safe integer")
  }
  const { boundary = "grapheme", validation = "all" } = options
  validateBoundary(boundary)
  if (validation !== "all" && validation !== "prefix") throw new RangeError(`Unknown validation: ${validation}`)
  if (validation === "prefix" && maxBytes === 0) return { end: 0, prefixEnd: 0, prefixByteLength: 0 }

  const measured = measureValue(value, encoding, maxBytes, validation === "prefix")
  return prefixAtBoundary(value, measured, boundary)
}

export function truncateByBytes(
  value: string, maxBytes: number, encoding: ByteEncoding, options: TruncateOptions = {},
): string {
  const { end } = findBytePrefix(value, maxBytes, encoding, options)
  return value.slice(0, end)
}

export type CheckByteLimitResult =
  | { status: "fits"; value: string; byteLength: number }
  | { status: "truncated"; value: string; byteLength: number }
  | { status: "encoding_error"; issue: EncodingIssue }

export function checkByteLimit(
  value: string, maxBytes: number, encoding: ByteEncoding, options: TruncateOptions = {},
): CheckByteLimitResult {
  try {
    const prefix = findBytePrefix(value, maxBytes, encoding, options)
    const byteLength = getRetainedByteLength(value, encoding, prefix)
    const { end } = prefix
    return { status: end === value.length ? "fits" : "truncated", value: value.slice(0, end), byteLength }
  } catch (error) {
    if (!(error instanceof CharacterEncodingError)) throw error
    return { status: "encoding_error", issue: error.issue }
  }
}

export interface PadOptions {
  side?: "start" | "end"
  fill?: string
}

function validateTargetBytes(targetBytes: number): void {
  if (!Number.isSafeInteger(targetBytes) || targetBytes < 0) {
    throw new RangeError("targetBytes must be a non-negative safe integer")
  }
}

function validatePaddingOptions(options: PadOptions, encoding: ByteEncoding): Required<PadOptions> {
  const { side = "end", fill = " " } = options
  if (side !== "start" && side !== "end") throw new RangeError(`Unknown padding side: ${side}`)
  // Single-byte characters in the supported encodings occupy one UTF-16 code unit.
  if (typeof fill !== "string" || fill.length !== 1 || measureCharacter(fill.charCodeAt(0), encoding) !== 1) {
    throw new RangeError(`fill must be one character that round-trips as one byte in ${encoding}`)
  }
  return { side, fill }
}

function addPadding(value: string, paddingBytes: number, { side, fill }: Required<PadOptions>): string {
  const padding = fill.repeat(paddingBytes)
  return side === "start" ? padding + value : value + padding
}

export function padToByteLength(
  value: string, targetBytes: number, encoding: ByteEncoding, options: PadOptions = {},
): string {
  validateByteEncoding(encoding)
  validateTargetBytes(targetBytes)
  const padding = validatePaddingOptions(options, encoding)
  const { byteLength } = measureValue(value, encoding, Infinity)
  if (byteLength > targetBytes) {
    throw new RangeError(`Input is ${byteLength} bytes and exceeds targetBytes (${targetBytes})`)
  }
  return addPadding(value, targetBytes - byteLength, padding)
}

export interface FormatByteFieldOptions extends PadOptions {
  overflow?: "error" | "truncate"
  boundary?: TruncateOptions["boundary"]
}

export type FormatByteFieldResult =
  | { status: "formatted"; value: string; inputByteLength: number; paddingBytes: number }
  | { status: "truncated"; value: string; inputByteLength: number; paddingBytes: number }
  | { status: "overflow"; inputByteLength: number; targetBytes: number }
  | { status: "encoding_error"; issue: EncodingIssue }

export function formatByteField(
  value: string, targetBytes: number, encoding: ByteEncoding, options: FormatByteFieldOptions = {},
): FormatByteFieldResult {
  validateByteEncoding(encoding)
  validateTargetBytes(targetBytes)
  const { overflow = "error", boundary = "grapheme" } = options
  if (overflow !== "error" && overflow !== "truncate") throw new RangeError(`Unknown overflow: ${overflow}`)
  validateBoundary(boundary)
  const padding = validatePaddingOptions(options, encoding)

  try {
    const measured = measureValue(value, encoding, targetBytes)
    const { byteLength: inputByteLength } = measured
    if (inputByteLength > targetBytes && overflow === "error") {
      return { status: "overflow", inputByteLength, targetBytes }
    }

    const prefix = prefixAtBoundary(value, measured, boundary)
    const paddingBytes = targetBytes - getRetainedByteLength(value, encoding, prefix)
    return {
      status: prefix.end === value.length ? "formatted" : "truncated",
      value: addPadding(value.slice(0, prefix.end), paddingBytes, padding),
      inputByteLength,
      paddingBytes,
    }
  } catch (error) {
    if (!(error instanceof CharacterEncodingError)) throw error
    return { status: "encoding_error", issue: error.issue }
  }
}

export interface FormatByteRecordField {
  name: string
  value: string
  targetBytes: number
  options?: FormatByteFieldOptions
}

export interface FormatByteRecordFieldResult {
  name: string
  fieldIndex: number
  byteOffset: number
  targetBytes: number
  result: FormatByteFieldResult
}

export type FormatByteRecordResult =
  | { status: "formatted"; value: string; byteLength: number; fields: FormatByteRecordFieldResult[] }
  | { status: "truncated"; value: string; byteLength: number; fields: FormatByteRecordFieldResult[] }
  | { status: "field_error"; targetBytes: number; fields: FormatByteRecordFieldResult[] }

function addRecordWidth(totalBytes: number, fieldBytes: number): number {
  const sum = totalBytes + fieldBytes
  if (!Number.isSafeInteger(sum)) throw new RangeError("Total record width must be a safe integer")
  return sum
}

export function formatByteRecord(fields: readonly FormatByteRecordField[], encoding: ByteEncoding): FormatByteRecordResult {
  validateByteEncoding(encoding)
  if (!Array.isArray(fields)) throw new RangeError("fields must be an array")

  // Validate the layout before formatting any fields or allocating padding.
  let totalBytes = 0
  for (const field of fields) {
    if (!field || typeof field.name !== "string" || typeof field.value !== "string") {
      throw new RangeError("Each field must have a string name and value")
    }
    validateTargetBytes(field.targetBytes)
    const { options } = field
    if (options !== undefined && (options === null || typeof options !== "object" || Array.isArray(options))) {
      throw new RangeError("Field options must be an object")
    }
    totalBytes = addRecordWidth(totalBytes, field.targetBytes)
  }

  const fieldResults: FormatByteRecordFieldResult[] = []
  const parts: string[] = []
  let byteOffset = 0
  let status: FormatByteRecordResult["status"] = "formatted"
  for (const [fieldIndex, { name, value, targetBytes, options }] of fields.entries()) {
    const result = formatByteField(value, targetBytes, encoding, options)
    fieldResults.push({ name, fieldIndex, byteOffset, targetBytes, result })
    byteOffset += targetBytes

    if (result.status === "overflow" || result.status === "encoding_error") {
      status = "field_error"
      continue
    }
    parts.push(result.value)
    if (result.status === "truncated" && status === "formatted") status = "truncated"
  }

  if (status === "field_error") return { status, targetBytes: totalBytes, fields: fieldResults }
  return { status, value: parts.join(""), byteLength: totalBytes, fields: fieldResults }
}

export interface ParseByteRecordField {
  name: string
  targetBytes: number
}

export interface ParsedByteRecordField extends ParseByteRecordField {
  fieldIndex: number
  byteOffset: number
  value: string
}

type SplitCharacter = {
  status: "split_character"
  fieldIndex: number
  byteOffset: number
  characterByteOffset: number
  characterByteLength: number
  position: CharacterPosition
}

export type ParseByteRecordResult =
  | { status: "parsed"; byteLength: number; fields: ParsedByteRecordField[] }
  | { status: "length_mismatch"; byteLength: number; targetBytes: number }
  | SplitCharacter
  | { status: "encoding_error"; issue: EncodingIssue }

export function parseByteRecord(
  value: string, fields: readonly ParseByteRecordField[], encoding: ByteEncoding,
): ParseByteRecordResult {
  validateByteEncoding(encoding)
  if (typeof value !== "string") throw new RangeError("value must be a string")
  if (!Array.isArray(fields)) throw new RangeError("fields must be an array")

  let targetBytes = 0
  for (const field of fields) {
    if (!field || typeof field.name !== "string") throw new RangeError("Each field must have a string name")
    validateTargetBytes(field.targetBytes)
    targetBytes = addRecordWidth(targetBytes, field.targetBytes)
  }

  const utf16Ends: number[] = []
  let fieldEndBytes = fields[0]?.targetBytes ?? 0
  let byteLength = 0
  let split: SplitCharacter | undefined
  for (const position of iterateCharacters(value)) {
    const size = measureCharacter(position.codePoint, encoding)
    if (typeof size !== "number") return { status: "encoding_error", issue: encodingIssue(position, encoding, size) }
    // A later encoding issue or a length mismatch takes precedence over this boundary.
    if (!split) {
      while (utf16Ends.length < fields.length && fieldEndBytes === byteLength) {
        utf16Ends.push(position.utf16Index)
        fieldEndBytes += fields[utf16Ends.length]?.targetBytes ?? 0
      }
      if (utf16Ends.length < fields.length && fieldEndBytes < byteLength + size) {
        split = {
          status: "split_character", fieldIndex: utf16Ends.length, byteOffset: fieldEndBytes,
          characterByteOffset: byteLength, characterByteLength: size, position,
        }
      }
    }
    byteLength += size
  }
  if (byteLength !== targetBytes) return { status: "length_mismatch", byteLength, targetBytes }
  if (split) return split

  let byteOffset = 0
  let utf16Start = 0
  const parsed = fields.map(({ name, targetBytes }, fieldIndex): ParsedByteRecordField => {
    // The last field and any zero-width fields at the end share the input's final boundary.
    const utf16End = utf16Ends[fieldIndex] ?? value.length
    const field = { name, fieldIndex, byteOffset, targetBytes, value: value.slice(utf16Start, utf16End) }
    byteOffset += targetBytes
    utf16Start = utf16End
    return field
  })
  return { status: "parsed", byteLength, fields: parsed }
}
