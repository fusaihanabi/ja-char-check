# Changelog

## 0.1.1 — Unreleased

- Link all seven related projects to their public repositories and live demos from the Japanese and English READMEs and the demo.
- Link the published ja-char-check demo from both READMEs and update the CDN examples for 0.1.1.

## 0.1.0

- Add Unicode, UTF-8, Shift_JIS, CP932 / Windows-31J and JIS X 0208 checks with UTF-16 and code-point positions.
- Classify CP932 extension areas, private-use code points, controls, invisible characters, variation selectors, combining marks and compatibility ideographs. Allow custom character policies.
- Count UTF-16 code units, code points, grapheme clusters and encoded bytes. Truncate at grapheme or code-point boundaries and report the first encoding failure.
- Offer mapping-based replacement candidates with per-occurrence approval.
- Include reproducible mapping generation, an interactive GitHub Pages demo and an npm tarball consumer check.
