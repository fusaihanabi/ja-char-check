import { segmentGraphemes } from "./characters.js"

export interface CharacterCounts {
  codePointCount: number
  utf16CodeUnitCount: number
}

export function getCharacterCounts(value: string): CharacterCounts {
  let codePointCount = 0
  for (const _ of value) codePointCount++
  return { codePointCount, utf16CodeUnitCount: value.length }
}

export function countGraphemeClusters(value: string): number {
  let count = 0
  for (const _ of segmentGraphemes(value)) count++
  return count
}
