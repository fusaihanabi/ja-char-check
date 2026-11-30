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
function validateBoundary(boundary) {
    if (boundary !== "grapheme" && boundary !== "code-point")
        throw new RangeError(`Unknown boundary: ${boundary}`);
}
function prefixAtBoundary(value, { prefixEnd, prefixByteLength }, boundary) {
    let end = prefixEnd;
    if (boundary === "grapheme" && prefixEnd > 0 && prefixEnd < value.length) {
        end = segmentGraphemes(value).containing(prefixEnd).index;
    }
    return { end, prefixEnd, prefixByteLength };
}
function getRetainedByteLength(value, encoding, { end, prefixEnd, prefixByteLength }) {
    if (end === prefixEnd)
        return prefixByteLength;
    // Subtract the measured part of the last cluster without rescanning the retained prefix.
    return prefixByteLength - getByteLength(value.slice(end, prefixEnd), encoding);
}
function findBytePrefix(value, maxBytes, encoding, options) {
    validateByteEncoding(encoding);
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
        throw new RangeError("maxBytes must be a non-negative safe integer");
    }
    const { boundary = "grapheme", validation = "all" } = options;
    validateBoundary(boundary);
    if (validation !== "all" && validation !== "prefix")
        throw new RangeError(`Unknown validation: ${validation}`);
    if (validation === "prefix" && maxBytes === 0)
        return { end: 0, prefixEnd: 0, prefixByteLength: 0 };
    const measured = measureValue(value, encoding, maxBytes, validation === "prefix");
    return prefixAtBoundary(value, measured, boundary);
}
export function truncateByBytes(value, maxBytes, encoding, options = {}) {
    const { end } = findBytePrefix(value, maxBytes, encoding, options);
    return value.slice(0, end);
}
export function checkByteLimit(value, maxBytes, encoding, options = {}) {
    try {
        const prefix = findBytePrefix(value, maxBytes, encoding, options);
        const byteLength = getRetainedByteLength(value, encoding, prefix);
        const { end } = prefix;
        return { status: end === value.length ? "fits" : "truncated", value: value.slice(0, end), byteLength };
    }
    catch (error) {
        if (!(error instanceof CharacterEncodingError))
            throw error;
        return { status: "encoding_error", issue: error.issue };
    }
}
function validateTargetBytes(targetBytes) {
    if (!Number.isSafeInteger(targetBytes) || targetBytes < 0) {
        throw new RangeError("targetBytes must be a non-negative safe integer");
    }
}
function validatePaddingOptions(options, encoding) {
    const { side = "end", fill = " " } = options;
    if (side !== "start" && side !== "end")
        throw new RangeError(`Unknown padding side: ${side}`);
    // Single-byte characters in the supported encodings occupy one UTF-16 code unit.
    if (typeof fill !== "string" || fill.length !== 1 || measureCharacter(fill.charCodeAt(0), encoding) !== 1) {
        throw new RangeError(`fill must be one character that round-trips as one byte in ${encoding}`);
    }
    return { side, fill };
}
function addPadding(value, paddingBytes, { side, fill }) {
    const padding = fill.repeat(paddingBytes);
    return side === "start" ? padding + value : value + padding;
}
export function padToByteLength(value, targetBytes, encoding, options = {}) {
    validateByteEncoding(encoding);
    validateTargetBytes(targetBytes);
    const padding = validatePaddingOptions(options, encoding);
    const { byteLength } = measureValue(value, encoding, Infinity);
    if (byteLength > targetBytes) {
        throw new RangeError(`Input is ${byteLength} bytes and exceeds targetBytes (${targetBytes})`);
    }
    return addPadding(value, targetBytes - byteLength, padding);
}
export function formatByteField(value, targetBytes, encoding, options = {}) {
    validateByteEncoding(encoding);
    validateTargetBytes(targetBytes);
    const { overflow = "error", boundary = "grapheme" } = options;
    if (overflow !== "error" && overflow !== "truncate")
        throw new RangeError(`Unknown overflow: ${overflow}`);
    validateBoundary(boundary);
    const padding = validatePaddingOptions(options, encoding);
    try {
        const measured = measureValue(value, encoding, targetBytes);
        const { byteLength: inputByteLength } = measured;
        if (inputByteLength > targetBytes && overflow === "error") {
            return { status: "overflow", inputByteLength, targetBytes };
        }
        const prefix = prefixAtBoundary(value, measured, boundary);
        const paddingBytes = targetBytes - getRetainedByteLength(value, encoding, prefix);
        return {
            status: prefix.end === value.length ? "formatted" : "truncated",
            value: addPadding(value.slice(0, prefix.end), paddingBytes, padding),
            inputByteLength,
            paddingBytes,
        };
    }
    catch (error) {
        if (!(error instanceof CharacterEncodingError))
            throw error;
        return { status: "encoding_error", issue: error.issue };
    }
}
export function formatByteRecord(fields, encoding) {
    validateByteEncoding(encoding);
    if (!Array.isArray(fields))
        throw new RangeError("fields must be an array");
    // Validate the layout before formatting any fields or allocating padding.
    let totalBytes = 0;
    for (const field of fields) {
        if (!field || typeof field.name !== "string" || typeof field.value !== "string") {
            throw new RangeError("Each field must have a string name and value");
        }
        validateTargetBytes(field.targetBytes);
        const { options } = field;
        if (options !== undefined && (options === null || typeof options !== "object" || Array.isArray(options))) {
            throw new RangeError("Field options must be an object");
        }
        totalBytes += field.targetBytes;
        if (!Number.isSafeInteger(totalBytes))
            throw new RangeError("Total record width must be a safe integer");
    }
    const fieldResults = [];
    const parts = [];
    let byteOffset = 0;
    let status = "formatted";
    for (const [fieldIndex, { name, value, targetBytes, options }] of fields.entries()) {
        const result = formatByteField(value, targetBytes, encoding, options);
        fieldResults.push({ name, fieldIndex, byteOffset, targetBytes, result });
        byteOffset += targetBytes;
        if (result.status === "overflow" || result.status === "encoding_error") {
            status = "field_error";
            continue;
        }
        parts.push(result.value);
        if (result.status === "truncated" && status === "formatted")
            status = "truncated";
    }
    if (status === "field_error")
        return { status, targetBytes: totalBytes, fields: fieldResults };
    return { status, value: parts.join(""), byteLength: totalBytes, fields: fieldResults };
}
