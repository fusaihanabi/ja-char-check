import {
  applyReplacements, CharacterEncodingError, checkByteLimit, checkCharacters, countGraphemeClusters,
  formatByteField, formatByteRecord, getByteLength, getCharacterCounts, isEncodable, parseByteRecord, suggestReplacements,
} from "./lib/index.js"

const input = document.querySelector("#input")
const encodingControl = document.querySelector("#encoding")
const limitControl = document.querySelector("#max-bytes")
const form = document.querySelector("#input-form")
const status = document.querySelector("#status")
const prefix = document.querySelector("#prefix")
const prefixNote = document.querySelector("#prefix-note")
const byteField = document.querySelector("#byte-field")
const fieldTruncation = document.querySelector("#field-truncation")
const padSide = document.querySelector("#pad-side")
const padFill = document.querySelector("#pad-fill")
const padded = document.querySelector("#padded")
const paddedNote = document.querySelector("#padded-note")
const rows = document.querySelector("#findings-body")
const allowed = document.querySelector("#allowed")
const rejectControl = document.querySelector("#reject-control")
const codePointBoundary = document.querySelector("#code-point-boundary")
const prefixValidation = document.querySelector("#prefix-validation")
const boundaryHelp = "このブラウザで切り詰めるには「コードポイント境界で切り詰める」を選択してください。"
const recordDemo = document.querySelector("#record-demo")
const recordRows = document.querySelector("#record-fields")
const recordValue = document.querySelector("#record-value")
const recordNote = document.querySelector("#record-note")
const recordInputs = [
  { name: "氏名", input: document.querySelector("#record-name"),
    truncation: document.querySelector("#record-name-truncation"), padding: {} },
  { name: "番号", input: document.querySelector("#record-number"),
    truncation: document.querySelector("#record-number-truncation"), padding: { side: "start", fill: "0" } },
]
const parseDemo = document.querySelector("#parse-demo")
const parseValue = document.querySelector("#parse-value")
const parseRows = document.querySelector("#parse-fields")
const parseNote = document.querySelector("#parse-note")
const parseWidths = [
  { name: "氏名", input: document.querySelector("#parse-name-width") },
  { name: "番号", input: document.querySelector("#parse-number-width") },
]

const examples = {
  legacy: "髙橋・﨑田・𠮷野\n① Ⅰ 〜 ～ ¥ \\ ｶﾞ",
  unicode: "か\u3099 葛\u{E0100} 👩‍💻 A\u200BB\tC",
  limits: "A髙橋ｶﾞ漢字ABC",
}

const reasons = {
  invalid_surrogate: "孤立サロゲート", unsupported_character: "表現不可", non_round_trip: "往復変換不可",
  disallowed_character: "許可文字の範囲外", control: "制御文字", invisible: "不可視文字",
  variation_selector: "異体字セレクタ", combining_mark: "結合文字", vendor_extension: "ベンダー拡張",
  private_use: "私用領域", halfwidth_kana: "半角カナ・約物", compatibility_ideograph: "互換漢字",
}

const areas = {
  nec_special: "NEC特殊", nec_selected_ibm: "NEC選定IBM", ibm: "IBM拡張",
  user_defined: "ユーザー定義", microsoft_single_byte: "Microsoft単バイト",
}

function codeLabel(codePoint) {
  return `U+${codePoint.toString(16).toUpperCase().padStart(4, "0")}`
}

function byteEncodingLabel(encoding) {
  return encoding === "shift_jis" ? "Shift_JIS" : encoding.toUpperCase()
}

function describeCharacter(character, codePoint) {
  const code = codeLabel(codePoint)
  return /[\p{C}\p{Z}]/u.test(character) ? code : `「${character}」（${code}）`
}

function describeByteIssue({ utf16Index, character, codePoint, encoding, reason }) {
  if (reason === "unsupported_character") {
    const label = describeCharacter(character, codePoint)
    return `UTF-16位置 ${utf16Index} の${label}が${byteEncodingLabel(encoding)}で表現できません。`
  }
  return `UTF-16位置 ${utf16Index} の ${codeLabel(codePoint)} が${reasons[reason]}のため計算できません。`
}

function describeFieldOverflow({ inputByteLength, targetBytes }) {
  return `元入力は${inputByteLength}バイトで、指定幅${targetBytes}バイトを超えています。`
}

function renderByteField(value, encoding, limit, boundary) {
  const side = padSide.value
  const fill = padFill.value
  const overflow = fieldTruncation.checked ? "truncate" : "error"
  let result
  try {
    result = formatByteField(value, limit, encoding, { side, fill, boundary, overflow })
  } catch (error) {
    if (error instanceof RangeError) {
      const validFill = fill.length === 1 && isEncodable(fill, encoding) && getByteLength(fill, encoding) === 1
      paddedNote.textContent = validFill ? "指定幅の文字列をこのブラウザで作成できません。"
        : `${byteEncodingLabel(encoding)}で1バイトとして往復できる文字を1つ指定してください。`
    } else if (overflow === "truncate" && boundary === "grapheme" && typeof Intl.Segmenter !== "function") {
      paddedNote.textContent = boundaryHelp
    } else {
      throw error
    }
    return
  }
  if (result.status === "encoding_error") {
    paddedNote.textContent = describeByteIssue(result.issue)
    return
  }
  if (result.status === "overflow") {
    paddedNote.textContent = describeFieldOverflow(result)
    return
  }

  padded.value = result.value
  const truncated = result.status === "truncated"
  if (result.paddingBytes === 0) {
    const label = truncated ? "切り詰めのみ" : "埋めなし"
    paddedNote.textContent = `${limit} / ${limit} バイト（${label}）`
    return
  }
  const sideLabel = side === "start" ? "先頭" : "末尾"
  const fillLabel = fill === " " ? "半角スペース" : codeLabel(fill.codePointAt(0))
  const action = truncated ? "切り詰め後、" : ""
  paddedNote.textContent = `${limit} / ${limit} バイト（${action}${sideLabel}に${fillLabel}を${result.paddingBytes}個追加）`
}

function renderBytes(value, encoding) {
  const byteOutput = document.querySelector("#bytes")
  const membershipOnly = encoding === "unicode" || encoding === "jis-x-0208"
  limitControl.disabled = membershipOnly
  codePointBoundary.disabled = membershipOnly
  prefixValidation.disabled = membershipOnly
  fieldTruncation.disabled = membershipOnly
  padSide.disabled = membershipOnly
  padFill.disabled = membershipOnly
  byteOutput.textContent = "—"
  prefix.value = ""
  padded.value = ""
  if (membershipOnly) {
    prefixNote.textContent = "バイト数を計算するにはUTF-8、Shift_JIS、CP932のいずれかを選択してください。"
    paddedNote.textContent = prefixNote.textContent
    return
  }
  const validation = prefixValidation.checked ? "prefix" : "all"
  try {
    byteOutput.textContent = getByteLength(value, encoding)
  } catch (error) {
    if (!(error instanceof CharacterEncodingError)) throw error
  }
  const limit = limitControl.valueAsNumber
  if (!Number.isSafeInteger(limit) || limit < 0) {
    prefixNote.textContent = "バイト上限に0以上の整数を入力してください。"
    paddedNote.textContent = prefixNote.textContent
    return
  }
  const boundary = codePointBoundary.checked ? "code-point" : "grapheme"
  renderByteField(value, encoding, limit, boundary)
  if (boundary === "grapheme" && typeof Intl.Segmenter !== "function") {
    prefixNote.textContent = boundaryHelp
    return
  }
  const result = checkByteLimit(value, limit, encoding, { boundary, validation })
  if (result.status === "encoding_error") {
    prefixNote.textContent = describeByteIssue(result.issue)
    return
  }
  prefix.value = result.value
  const label = result.status === "fits" ? "上限内" : "切り詰め"
  prefixNote.textContent = `${result.byteLength} / ${limit} バイト（${label}）`
}

function appendRecordRow(fragment, { name, targetBytes, byteOffset }) {
  const row = fragment.appendChild(document.createElement("tr"))
  const title = row.appendChild(document.createElement("th"))
  title.scope = "row"
  title.textContent = name
  row.insertCell().textContent = targetBytes
  row.insertCell().textContent = byteOffset
  return row.insertCell()
}

function renderByteRecord(encoding) {
  const membershipOnly = encoding === "unicode" || encoding === "jis-x-0208"
  for (const { input, truncation } of recordInputs) {
    input.disabled = membershipOnly
    truncation.disabled = membershipOnly
  }
  recordRows.replaceChildren()
  recordValue.value = ""
  if (membershipOnly) {
    recordNote.textContent = "レコードの整形にはUTF-8、Shift_JIS、CP932のいずれかを選択してください。"
    return
  }

  const boundary = codePointBoundary.checked ? "code-point" : "grapheme"
  const fields = recordInputs.map(({ name, input, truncation, padding }) => ({
    name, value: input.value, targetBytes: 4,
    options: { ...padding, boundary, overflow: truncation.checked ? "truncate" : "error" },
  }))
  let record
  try {
    record = formatByteRecord(fields, encoding)
  } catch (error) {
    if (boundary !== "grapheme" || typeof Intl.Segmenter === "function") throw error
    recordNote.textContent = boundaryHelp
    return
  }

  const fragment = document.createDocumentFragment()
  for (const field of record.fields) {
    const output = appendRecordRow(fragment, field)
    const { result } = field
    if (result.status === "encoding_error") {
      output.textContent = describeByteIssue(result.issue)
    } else if (result.status === "overflow") {
      output.textContent = describeFieldOverflow(result)
    } else {
      output.appendChild(document.createElement("code")).textContent = result.value
      if (result.status === "truncated") output.append("（切り詰め）")
    }
  }
  recordRows.replaceChildren(fragment)
  if (record.status === "field_error") {
    recordNote.textContent = `指定幅 ${record.targetBytes} バイト。整形できない項目があります。`
    return
  }
  recordValue.value = record.value
  recordNote.textContent = record.status === "truncated"
    ? `${record.byteLength} バイト（切り詰めあり）` : `${record.byteLength} バイト`
}

function renderParsedRecord(encoding) {
  const membershipOnly = encoding === "unicode" || encoding === "jis-x-0208"
  parseValue.disabled = membershipOnly
  for (const { input } of parseWidths) input.disabled = membershipOnly
  parseRows.replaceChildren()
  if (membershipOnly) {
    parseNote.textContent = "レコードの読み取りにはUTF-8、Shift_JIS、CP932のいずれかを選択してください。"
    return
  }

  const fields = parseWidths.map(({ name, input }) => ({ name, targetBytes: input.valueAsNumber }))
  const totalBytes = fields.reduce((total, { targetBytes }) => total + targetBytes, 0)
  if (fields.some(({ targetBytes }) => !Number.isSafeInteger(targetBytes) || targetBytes < 0) ||
      !Number.isSafeInteger(totalBytes)) {
    parseNote.textContent = "各項目の幅に0以上の整数を指定し、合計を安全な整数の範囲に収めてください。"
    return
  }

  const result = parseByteRecord(parseValue.value, fields, encoding)
  if (result.status === "encoding_error") {
    parseNote.textContent = describeByteIssue(result.issue)
    return
  }
  if (result.status === "length_mismatch") {
    const difference = result.byteLength - result.targetBytes
    const detail = difference > 0 ? `${difference} バイト超過` : `${-difference} バイト不足`
    parseNote.textContent = `入力は ${result.byteLength} バイト、指定幅は ${result.targetBytes} バイトです（${detail}）。`
    return
  }
  if (result.status === "split_character") {
    const { character, codePoint } = result.position
    const fieldName = fields[result.fieldIndex].name
    parseNote.textContent = `${fieldName}の終了位置（${result.byteOffset} バイト）が${describeCharacter(character, codePoint)}の途中です。文字は位置 ${result.characterByteOffset} から ${result.characterByteLength} バイトです。`
    return
  }

  const fragment = document.createDocumentFragment()
  for (const field of result.fields) {
    const output = appendRecordRow(fragment, field)
    output.appendChild(document.createElement("code")).textContent = field.value
  }
  parseRows.replaceChildren(fragment)
  parseNote.textContent = `${result.byteLength} バイト · ${result.fields.length} 項目`
}

function renderFindings(result, value, encoding) {
  const positions = new Map()
  for (const issue of result.issues) {
    if (!positions.has(issue.utf16Index)) positions.set(issue.utf16Index, [])
    positions.get(issue.utf16Index).push(issue)
  }
  const suggestions = new Map(suggestReplacements(value, { encoding })
    .map(({ utf16Index, candidates }) => [utf16Index, candidates]))
  const fragment = document.createDocumentFragment()
  for (const issues of positions.values()) {
    const { character, codePoint, utf16Index, codePointIndex } = issues[0]
    const row = fragment.appendChild(document.createElement("tr"))
    row.setAttribute("role", "row")
    const hiddenCharacter = issues.some(({ reason }) => ["control", "invisible", "invalid_surrogate"].includes(reason))
    row.insertCell().textContent = hiddenCharacter ? "—" : character
    for (const item of [codeLabel(codePoint), utf16Index, codePointIndex]) {
      const cell = row.insertCell()
      cell.className = "numeric"
      cell.textContent = item
    }
    const diagnoses = row.insertCell()
    const extensions = new Set()
    for (const issue of issues) {
      const item = diagnoses.appendChild(document.createElement("div"))
      item.className = "issue"
      item.dataset.severity = issue.severity
      item.textContent = `${issue.severity === "error" ? "エラー" : "注意"}・${reasons[issue.reason]}`
      for (const area of issue.cp932Extensions ?? []) extensions.add(areas[area])
    }
    if (extensions.size) {
      const text = diagnoses.appendChild(document.createElement("div"))
      text.className = "extensions"
      text.textContent = Array.from(extensions).join(" / ")
    }
    const replacements = row.insertCell()
    for (const candidate of suggestions.get(utf16Index) ?? []) {
      const item = replacements.appendChild(document.createElement("div"))
      item.className = "candidate"
      const button = item.appendChild(document.createElement("button"))
      button.type = "button"
      button.textContent = `「${candidate.replacement}」に置換`
      button.setAttribute("aria-label", `UTF-16位置 ${utf16Index} を「${candidate.replacement}」に置換`)
      const basis = item.appendChild(document.createElement("small"))
      if (candidate.basis === "shared_legacy_code") {
        basis.textContent = `同じバイト位置 0x${candidate.legacyCode.toString(16).toUpperCase()}`
      } else if (candidate.basis === "width_variant") {
        basis.textContent = "円記号の全角形"
      } else {
        basis.textContent = "Unicode互換形（NFKC）"
      }
      button.addEventListener("click", () => {
        input.value = applyReplacements(value, { encoding }, (issue) =>
          issue.utf16Index === utf16Index ? candidate.replacement : undefined)
        render()
        input.focus()
        input.setSelectionRange(utf16Index, utf16Index + candidate.replacement.length)
      })
    }
    if (!replacements.childElementCount) {
      replacements.textContent = "—"
      replacements.className = "no-candidate"
    }
    for (const cell of row.cells) cell.setAttribute("role", "cell")
  }
  rows.replaceChildren(fragment)
  document.querySelector("#table-region").hidden = positions.size === 0
  document.querySelector("#empty-findings").hidden = positions.size !== 0
}

function render() {
  const value = input.value
  const encoding = encodingControl.value
  const result = checkCharacters(value, {
    encoding,
    allowedCharacters: allowed.value || undefined,
    rejectCategories: rejectControl.checked ? ["control"] : [],
  })
  const errors = result.issues.filter(({ severity }) => severity === "error").length
  const warnings = result.issues.length - errors
  status.dataset.state = result.ok ? "valid" : "invalid"
  status.textContent = errors ? `エラー ${errors}件・注意 ${warnings}件` : `検査を通過・注意 ${warnings}件`

  const counts = getCharacterCounts(value)
  document.querySelector("#points").textContent = counts.codePointCount
  document.querySelector("#units").textContent = counts.utf16CodeUnitCount
  document.querySelector("#graphemes").textContent = typeof Intl.Segmenter === "function" ? countGraphemeClusters(value) : "—"
  renderBytes(value, encoding)
  renderFindings(result, value, encoding)
  renderByteRecord(encoding)
  renderParsedRecord(encoding)
}

form.addEventListener("input", render)
form.addEventListener("submit", (event) => event.preventDefault())
byteField.addEventListener("input", render)
recordDemo.addEventListener("input", () => renderByteRecord(encodingControl.value))
parseDemo.addEventListener("input", () => renderParsedRecord(encodingControl.value))
for (const button of document.querySelectorAll("[data-sample]")) {
  button.addEventListener("click", () => {
    input.value = examples[button.dataset.sample]
    render()
    input.focus()
  })
}

const copyStatus = document.querySelector("#copy-status")
for (const button of document.querySelectorAll("[data-copy]")) {
  if (!navigator.clipboard?.writeText) continue
  const code = document.getElementById(button.dataset.copy)
  button.hidden = false
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(code.textContent)
      button.textContent = "コピーしました"
      copyStatus.textContent = "クリップボードにコピーしました。"
    } catch {
      const range = document.createRange()
      range.selectNodeContents(code)
      const selection = window.getSelection()
      selection.removeAllRanges()
      selection.addRange(range)
      button.textContent = "選択しました"
      copyStatus.textContent = "自動でコピーできなかったため、コードを選択しました。"
    }
  })
}
render()
