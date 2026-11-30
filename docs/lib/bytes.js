import { iterateCharacters, segmentGraphemes } from "./characters.js";
import { encodingIssue, measureCharacter, validateEncoding } from "./encoding.js";
export class CharacterEncodingError extends Error {
    constructor(issue) {
        const code = issue.codePoint.toString(16).toUpperCase().padStart(4, "0");
        super(`${issue.encoding}: ${issue.reason} at UTF-16 index ${issue.utf16Index} (U+${code})`);
        this.name = "CharacterEncodingError";
        this.issue = issue;
    }
}
function validateByteEncoding(encoding) {
    validateEncoding(encoding);
    if (encoding === "unicode" || encoding === "jis-x-0208") {
        throw new RangeError(`Byte measurement requires a concrete encoding: ${encoding}`);
    }
}
function measureValue(value, encoding, maxBytes, stopAtLimit = false) {
    let byteLength = 0;
    let prefixEnd = 0;
    let prefixByteLength = 0;
    for (const position of iterateCharacters(value)) {
        const size = measureCharacter(position.codePoint, encoding);
        if (typeof size !== "number")
            throw new CharacterEncodingError(encodingIssue(position, encoding, size));
        byteLength += size;
        if (byteLength <= maxBytes) {
            prefixEnd = position.utf16Index + position.character.length;
            prefixByteLength = byteLength;
        }
        if (stopAtLimit && byteLength >= maxBytes)
            break;
    }
    return { byteLength, prefixEnd, prefixByteLength };
}
export function getByteLength(value, encoding) {
    validateByteEncoding(encoding);
    return measureValue(value, encoding, Infinity).byteLength;
}
function findBytePrefix(value, maxBytes, encoding, options) {
    validateByteEncoding(encoding);
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
        throw new RangeError("maxBytes must be a non-negative safe integer");
    }
    const { boundary = "grapheme", validation = "all" } = options;
    if (boundary !== "grapheme" && boundary !== "code-point")
        throw new RangeError(`Unknown boundary: ${boundary}`);
    if (validation !== "all" && validation !== "prefix")
        throw new RangeError(`Unknown validation: ${validation}`);
    if (validation === "prefix" && maxBytes === 0)
        return { end: 0, prefixEnd: 0, prefixByteLength: 0 };
    const { prefixEnd, prefixByteLength } = measureValue(value, encoding, maxBytes, validation === "prefix");
    let end = prefixEnd;
    if (boundary === "grapheme" && prefixEnd > 0 && prefixEnd < value.length) {
        end = segmentGraphemes(value).containing(prefixEnd).index;
    }
    return { end, prefixEnd, prefixByteLength };
}
export function truncateByBytes(value, maxBytes, encoding, options = {}) {
    const { end } = findBytePrefix(value, maxBytes, encoding, options);
    return value.slice(0, end);
}
export function checkByteLimit(value, maxBytes, encoding, options = {}) {
    try {
        const { end, prefixEnd, prefixByteLength } = findBytePrefix(value, maxBytes, encoding, options);
        let byteLength = prefixByteLength;
        if (end < prefixEnd) {
            // Subtract the measured part of the last cluster without rescanning the retained prefix.
            byteLength -= getByteLength(value.slice(end, prefixEnd), encoding);
        }
        return { status: end === value.length ? "fits" : "truncated", value: value.slice(0, end), byteLength };
    }
    catch (error) {
        if (!(error instanceof CharacterEncodingError))
            throw error;
        return { status: "encoding_error", issue: error.issue };
    }
}
