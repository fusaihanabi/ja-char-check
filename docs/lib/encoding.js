import { isSurrogate, iterateCharacters } from "./characters.js";
import { legacyFlags, packedLegacyRuns } from "./legacy-data.js";
let legacyRuns;
function unpackLegacyRuns() {
    const runs = new Uint16Array(packedLegacyRuns.length);
    let end = -1;
    for (let index = 0; index < runs.length; index += 3) {
        const start = end + 1 + packedLegacyRuns.charCodeAt(index) - 0x30;
        end = start + packedLegacyRuns.charCodeAt(index + 1) - 0x30;
        runs[index] = start;
        runs[index + 1] = end;
        runs[index + 2] = packedLegacyRuns.charCodeAt(index + 2) - 0x30;
    }
    return runs;
}
export function getLegacyFlags(codePoint) {
    if (codePoint > 0xffff)
        return 0;
    const runs = legacyRuns ?? (legacyRuns = unpackLegacyRuns());
    let low = 0;
    let high = runs.length / 3 - 1;
    while (low <= high) {
        const middle = (low + high) >>> 1;
        const index = middle * 3;
        if (codePoint < runs[index]) {
            high = middle - 1;
        }
        else if (codePoint > runs[index + 1]) {
            low = middle + 1;
        }
        else {
            return runs[index + 2];
        }
    }
    return 0;
}
export function validateEncoding(encoding) {
    switch (encoding) {
        case "utf-8":
        case "shift_jis":
        case "cp932":
        case "windows-31j":
        case "unicode":
        case "jis-x-0208":
            return;
    }
    throw new RangeError(`Unknown character encoding: ${encoding}`);
}
// Unicode and JIS X 0208 have membership checks only and return 0 for members.
export function measureCharacter(codePoint, encoding) {
    if (isSurrogate(codePoint))
        return "invalid_surrogate";
    if (encoding === "unicode")
        return 0;
    if (encoding === "utf-8") {
        if (codePoint <= 0x7f)
            return 1;
        if (codePoint <= 0x7ff)
            return 2;
        if (codePoint <= 0xffff)
            return 3;
        return 4;
    }
    const flags = getLegacyFlags(codePoint);
    if (encoding === "jis-x-0208")
        return flags & legacyFlags.jis0208 ? 0 : "unsupported_character";
    if (encoding === "shift_jis") {
        if (flags & legacyFlags.shiftJisSingle)
            return 1;
        return flags & legacyFlags.jis0208 ? 2 : "unsupported_character";
    }
    if (flags & legacyFlags.cp932Single)
        return 1;
    if (flags & legacyFlags.cp932Double)
        return 2;
    return flags & legacyFlags.cp932BestFit ? "non_round_trip" : "unsupported_character";
}
export function encodingIssue(position, encoding, reason) {
    return { ...position, encoding, reason, severity: "error" };
}
export function isEncodable(value, encoding) {
    validateEncoding(encoding);
    for (const character of value) {
        if (typeof measureCharacter(character.codePointAt(0), encoding) !== "number")
            return false;
    }
    return true;
}
export function findUnsupportedChars(value, encoding) {
    validateEncoding(encoding);
    const issues = [];
    for (const position of iterateCharacters(value)) {
        const result = measureCharacter(position.codePoint, encoding);
        if (typeof result !== "number")
            issues.push(encodingIssue(position, encoding, result));
    }
    return issues;
}
