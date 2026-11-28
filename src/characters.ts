export interface CharacterPosition {
  character: string
  codePoint: number
  utf16Index: number
  codePointIndex: number
}

export function* iterateCharacters(value: string): IterableIterator<CharacterPosition> {
  let utf16Index = 0
  let codePointIndex = 0
  for (const character of value) {
    yield { character, codePoint: character.codePointAt(0)!, utf16Index, codePointIndex }
    utf16Index += character.length
    codePointIndex++
  }
}

export function isSurrogate(codePoint: number): boolean {
  return codePoint >= 0xd800 && codePoint <= 0xdfff
}

interface GraphemeSegments extends Iterable<{ index: number }> {
  containing(index: number): { index: number } | undefined
}

export function segmentGraphemes(value: string): GraphemeSegments {
  if (typeof Intl === "undefined" || typeof Intl.Segmenter !== "function") {
    throw new Error("Grapheme segmentation requires Intl.Segmenter")
  }
  return new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(value)
}
