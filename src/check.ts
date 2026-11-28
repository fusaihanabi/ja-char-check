import { isSurrogate, iterateCharacters, type CharacterPosition } from "./characters.js"
import { encodingIssue, getLegacyFlags, measureCharacter, validateEncoding } from "./encoding.js"
import type { CharacterEncoding, EncodingIssue } from "./encoding.js"
import { legacyFlags } from "./legacy-data.js"

export type CharacterCategory =
  | "control" | "invisible" | "variation_selector" | "combining_mark"
  | "vendor_extension" | "private_use" | "halfwidth_kana" | "compatibility_ideograph"
export type Cp932Extension = "nec_special" | "nec_selected_ibm" | "ibm" | "user_defined" | "microsoft_single_byte"

export interface CharacterClassification {
  character: string
  codePoint: number
  isUnicodeScalar: boolean
  categories: CharacterCategory[]
  cp932Extensions: Cp932Extension[]
}

const cp932Areas = [
  [legacyFlags.necSpecial, "nec_special"],
  [legacyFlags.necSelectedIbm, "nec_selected_ibm"],
  [legacyFlags.ibm, "ibm"],
  [legacyFlags.userDefined, "user_defined"],
  [legacyFlags.microsoftSingle, "microsoft_single_byte"],
] as const

function classify(position: Pick<CharacterPosition, "character" | "codePoint">): CharacterClassification {
  const { character, codePoint } = position
  const categories: CharacterCategory[] = []
  if (/\p{Cc}/u.test(character)) categories.push("control")
  if (/[\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029]/u.test(character)) categories.push("invisible")
  if (/\p{Variation_Selector}/u.test(character)) categories.push("variation_selector")
  if (/\p{M}/u.test(character)) categories.push("combining_mark")
  if (/\p{Co}/u.test(character)) categories.push("private_use")
  if (codePoint >= 0xff61 && codePoint <= 0xff9f) categories.push("halfwidth_kana")
  if (/\p{Assigned}/u.test(character) && (
    codePoint >= 0xf900 && codePoint <= 0xfaff || codePoint >= 0x2f800 && codePoint <= 0x2fa1f
  )) categories.push("compatibility_ideograph")

  const flags = getLegacyFlags(codePoint)
  if (flags & legacyFlags.vendorExtension) categories.push("vendor_extension")
  const cp932Extensions: Cp932Extension[] = []
  for (const [flag, area] of cp932Areas) {
    if (flags & flag) cp932Extensions.push(area)
  }
  return { character, codePoint, isUnicodeScalar: !isSurrogate(codePoint), categories, cp932Extensions }
}

export function classifyCharacter(character: string): CharacterClassification {
  const codePoint = character.codePointAt(0)
  if (codePoint === undefined || character.length !== (codePoint > 0xffff ? 2 : 1)) {
    throw new RangeError("Expected exactly one code point or lone UTF-16 surrogate")
  }
  return classify({ character, codePoint })
}

export type AllowedCharacters = string | ReadonlySet<string> | ((position: Readonly<CharacterPosition>) => boolean)

export interface CheckCharactersOptions {
  encoding?: CharacterEncoding
  allowedCharacters?: AllowedCharacters
  reportCategories?: readonly CharacterCategory[]
  rejectCategories?: readonly CharacterCategory[]
}

export interface DisallowedCharacterIssue extends CharacterPosition {
  reason: "disallowed_character"
  severity: "error"
  encoding: CharacterEncoding
}

export interface CharacterCategoryIssue extends CharacterPosition {
  reason: CharacterCategory
  severity: "warning" | "error"
  encoding: CharacterEncoding
  cp932Extensions: Cp932Extension[]
}

export type CharacterIssue = EncodingIssue | DisallowedCharacterIssue | CharacterCategoryIssue

export interface CheckCharactersResult {
  ok: boolean
  encodable: boolean
  encoding: CharacterEncoding
  issues: CharacterIssue[]
}

export function checkCharacters(value: string, options: CheckCharactersOptions = {}): CheckCharactersResult {
  const { encoding = "unicode", allowedCharacters, reportCategories, rejectCategories } = options
  validateEncoding(encoding)
  const allowed = typeof allowedCharacters === "string" ? new Set(allowedCharacters) : allowedCharacters
  const issues: CharacterIssue[] = []
  let encodable = true

  for (const position of iterateCharacters(value)) {
    const result = measureCharacter(position.codePoint, encoding)
    if (typeof result !== "number") {
      issues.push(encodingIssue(position, encoding, result))
      encodable = false
      if (result === "invalid_surrogate") continue
    }
    const isAllowed = typeof allowed === "function" ? allowed({ ...position }) : allowed?.has(position.character)
    if (isAllowed === false) {
      issues.push({ ...position, encoding, reason: "disallowed_character", severity: "error" })
    }
    if (reportCategories?.length === 0 && !rejectCategories?.length) continue
    const { categories, cp932Extensions } = classify(position)
    for (const reason of categories) {
      const rejected = rejectCategories?.includes(reason)
      if (rejected || !reportCategories || reportCategories.includes(reason)) {
        issues.push({ ...position, reason, encoding, cp932Extensions: [...cp932Extensions],
          severity: rejected ? "error" : "warning" })
      }
    }
  }
  return { ok: !issues.some((issue) => issue.severity === "error"), encodable, encoding, issues }
}
