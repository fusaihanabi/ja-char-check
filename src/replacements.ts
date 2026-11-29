import { findUnsupportedChars, isEncodable } from "./encoding.js"
import type { CharacterEncoding, EncodingIssue } from "./encoding.js"

export type ReplacementCandidate =
  | { replacement: string; kind: "legacy_mapping_variant"; basis: "shared_legacy_code"; legacyCode: number }
  | { replacement: string; kind: "unicode_compatibility"; basis: "unicode_nfkc" | "width_variant" }
export type ReplacementKind = ReplacementCandidate["kind"]

export interface ReplacementOptions {
  encoding: CharacterEncoding
}

export interface ReplacementSuggestion extends EncodingIssue {
  candidates: ReplacementCandidate[]
}

// Same byte positions in the archived Shift_JIS table and Microsoft CP932.
const mappingVariants = [
  [0x815f, "\\", "＼"],
  [0x8160, "〜", "～"],
  [0x8161, "‖", "∥"],
  [0x817c, "−", "－"],
  [0x8191, "¢", "￠"],
  [0x8192, "£", "￡"],
  [0x81ca, "¬", "￢"],
] as const

export function suggestReplacements(value: string, { encoding }: ReplacementOptions): ReplacementSuggestion[] {
  const suggestions: ReplacementSuggestion[] = []
  for (const issue of findUnsupportedChars(value, encoding)) {
    const { character, codePoint } = issue
    const candidates: ReplacementCandidate[] = []
    for (const [legacyCode, strict, windows] of mappingVariants) {
      const replacement = character === strict ? windows : character === windows ? strict : undefined
      if (replacement && isEncodable(replacement, encoding)) {
        candidates.push({ replacement, legacyCode, kind: "legacy_mapping_variant", basis: "shared_legacy_code" })
      }
    }
    if (character === "¥" && isEncodable("￥", encoding)) {
      candidates.push({ replacement: "￥", kind: "unicode_compatibility", basis: "width_variant" })
    }
    if ((codePoint >= 0x2460 && codePoint <= 0x2473) || (codePoint >= 0x2160 && codePoint <= 0x217f) ||
        character === "￥") {
      const replacement = character.normalize("NFKC")
      if (replacement !== character && isEncodable(replacement, encoding)) {
        candidates.push({ replacement, kind: "unicode_compatibility", basis: "unicode_nfkc" })
      }
    }
    if (candidates.length > 0) suggestions.push({ ...issue, candidates })
  }
  return suggestions
}

export type ReplacementSelector = (
  suggestion: Readonly<Omit<ReplacementSuggestion, "candidates">> & { readonly candidates: readonly Readonly<ReplacementCandidate>[] },
) => string | undefined

export function applyReplacements(value: string, options: ReplacementOptions, approve: ReplacementSelector): string {
  if (typeof approve !== "function") throw new TypeError("A replacement approval callback is required")
  const parts: string[] = []
  let from = 0
  for (const suggestion of suggestReplacements(value, options)) {
    const { utf16Index, character, candidates } = suggestion
    const replacement = approve({ ...suggestion, candidates: candidates.map((candidate) => ({ ...candidate })) })
    if (replacement === undefined) continue
    if (!candidates.some((candidate) => candidate.replacement === replacement)) {
      throw new RangeError("The approved replacement must be a candidate for this occurrence")
    }
    parts.push(value.slice(from, utf16Index), replacement)
    from = utf16Index + character.length
  }
  parts.push(value.slice(from))
  return parts.join("")
}
