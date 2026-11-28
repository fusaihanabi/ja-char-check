import { segmentGraphemes } from "./characters.js";
export function getCharacterCounts(value) {
    let codePointCount = 0;
    for (const _ of value)
        codePointCount++;
    return { codePointCount, utf16CodeUnitCount: value.length };
}
export function countGraphemeClusters(value) {
    let count = 0;
    for (const _ of segmentGraphemes(value))
        count++;
    return count;
}
