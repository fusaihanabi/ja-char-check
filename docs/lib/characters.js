export function* iterateCharacters(value) {
    let utf16Index = 0;
    let codePointIndex = 0;
    for (const character of value) {
        yield { character, codePoint: character.codePointAt(0), utf16Index, codePointIndex };
        utf16Index += character.length;
        codePointIndex++;
    }
}
export function isSurrogate(codePoint) {
    return codePoint >= 0xd800 && codePoint <= 0xdfff;
}
export function segmentGraphemes(value) {
    if (typeof Intl === "undefined" || typeof Intl.Segmenter !== "function") {
        throw new Error("Grapheme segmentation requires Intl.Segmenter");
    }
    return new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(value);
}
