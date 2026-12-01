# Changelog

## 0.8.0 — Unreleased

- Add `parseByteRecord` for reading decoded fixed-width records while preserving padding. Results distinguish parsed fields, encoding issues, length mismatches, and boundaries inside a character.
- Add a record reading example alongside the fixed-width formatting demo.

## 0.7.0 — Unreleased

- Add `formatByteRecord` for assembling fixed-width fields in order, with planned byte offsets and all field diagnostics.
- Add a two-field record example to the demo.

## 0.6.0 — Unreleased

- Add `formatByteField` with full-input encoding validation, byte-width padding, and opt-in truncation. Field results report formatting, truncation, overflow, or an encoding issue.
- Add an opt-in truncation control and the combined formatting result to the fixed-width demo.

## 0.5.0 — Unreleased

- Add `padToByteLength` and `PadOptions` for padding either end of a string to an exact byte width with a single round-trip byte.
- Add a fixed-width padding preview to the demo.

## 0.4.0 — Unreleased

- Add `checkByteLimit` and `CheckByteLimitResult` for fixed-width fields. The result distinguishes input that fits, a truncated candidate with its byte length, and a position-aware encoding error.
- Show the original byte count and the byte limit result separately in the demo.

## 0.3.0 — Unreleased

- Add opt-in `validation: "prefix"` to `truncateByBytes` for fixed-width fields. It stops validating once the byte limit is reached or the next encodable character exceeds the limit. The default still validates the full input.
- Add a demo control for prefix validation and document how it interacts with grapheme boundaries.

## 0.2.0

- Report `basis: "width_variant"` for the `¥` → `￥` replacement and label it as a fullwidth yen sign in the demo. Consumers that branch on `ReplacementCandidate.basis` should handle the new value.
- Show the Shift_JIS and CP932 backslash byte counts in both READMEs and the demo. Document how `truncateByBytes` reports unsupported characters beyond the byte limit.

## 0.1.1

- Link all seven related projects to their public repositories and live demos from the Japanese and English READMEs and the demo.
- Link the published ja-char-check demo from both READMEs and update the CDN examples for 0.1.1.

## 0.1.0

- Add Unicode, UTF-8, Shift_JIS, CP932 / Windows-31J and JIS X 0208 checks with UTF-16 and code-point positions.
- Classify CP932 extension areas, private-use code points, controls, invisible characters, variation selectors, combining marks and compatibility ideographs. Allow custom character policies.
- Count UTF-16 code units, code points, grapheme clusters and encoded bytes. Truncate at grapheme or code-point boundaries and report the first encoding failure.
- Offer mapping-based replacement candidates with per-occurrence approval.
- Include reproducible mapping generation, an interactive GitHub Pages demo and an npm tarball consumer check.
