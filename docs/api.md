# APIリファレンス

[README](../README.md) · [English README](../README.en.md) · [判定プロファイル](mappings.md)

## 型と位置

```ts
type ByteEncoding = "utf-8" | "shift_jis" | "cp932" | "windows-31j"
type CharacterEncoding = ByteEncoding | "unicode" | "jis-x-0208"
type EncodingFailureReason = "invalid_surrogate" | "unsupported_character" | "non_round_trip"

interface CharacterPosition {
  character: string
  codePoint: number
  utf16Index: number
  codePointIndex: number
}
```

どちらの位置も0始まりです。`utf16Index` はJavaScriptの `slice` で使える位置で、補助平面の文字で2進みます。`codePointIndex` は `for...of` と同じ単位で1進みます。孤立サロゲートは位置報告上1単位を占め、`codePoint` にはそのコードユニット値が入ります。

## 文字コードと文字集合

| API | 戻り値と動作 |
| --- | --- |
| `isEncodable(value, encoding)` | 入力全体が指定プロファイルで往復可能か、または指定文字集合に属するかを返す。 |
| `findUnsupportedChars(value, encoding)` | 失敗した出現箇所の `EncodingIssue[]` を入力順に返す。同じ文字の複数出現も個別に返す。 |
| `checkCharacters(value, options?)` | `CheckCharactersResult` を返す。既定の `encoding` は `unicode`。 |
| `classifyCharacter(character)` | `CharacterClassification` を返す。1コードポイントまたは孤立サロゲート1個を受け付け、空文字列や複数コードポイントには `RangeError` が発生する。 |

`EncodingIssue` は `CharacterPosition` に `reason`、`encoding`、`severity: "error"` を加えた型です。`invalid_surrogate` は孤立サロゲート、`unsupported_character` は対応がない文字、`non_round_trip` はMicrosoftの表で変換先から元のコードポイントに戻らない文字を示します。未知の文字コード識別子には `RangeError` が発生します。空文字列はすべてのプロファイルで有効です。

`checkCharacters` の `encodable` は文字コード判定を表します。`ok` は `issues` に `severity: "error"` が一つもない場合に真となります。`issues` は出現順で、同じ位置では文字コードの問題、カスタム文字集合の問題、カテゴリの順です。

| オプション | 動作 |
| --- | --- |
| `allowedCharacters` | 許可文字を並べた文字列、`ReadonlySet<string>`、または `CharacterPosition` を受け取る述語。コードポイントごとに照合し、不一致は `disallowed_character` になる。空集合を指定すると空入力だけが許可される。孤立サロゲートは `invalid_surrogate` となり、述語は呼ばれない。 |
| `reportCategories` | 警告として報告するカテゴリ。省略時は全カテゴリで、空配列で警告を抑制できる。 |
| `rejectCategories` | 指定したカテゴリをエラーとして報告する。`reportCategories` の指定にかかわらずエラーが優先される。 |

### カテゴリと拡張領域

| カテゴリ | 判定条件 |
| --- | --- |
| `control` | Unicode一般カテゴリ `Cc`。改行、タブ、DEL、C1を含む。 |
| `invisible` | `Cf`、`Default_Ignorable_Code_Point`、U+2028、U+2029。 |
| `variation_selector` | Unicode二値プロパティ `Variation_Selector`。補助平面とモンゴル文字のセレクタを含む。 |
| `combining_mark` | Unicode一般カテゴリ `M`。結合濁点や異体字セレクタが該当し、単独で判定される。 |
| `halfwidth_kana` | U+FF61〜U+FF9F。半角カナ、濁点・半濁点と半角約物を含む。 |
| `private_use` | Unicode一般カテゴリ `Co`。CP932のユーザー定義領域はこの分類で検出できる。 |
| `compatibility_ideograph` | UnicodeのCJK互換漢字またはCJK互換漢字補助ブロック内の割り当て済み文字。 |
| `vendor_extension` | CP932の優先Unicode→バイト割り当てがNEC特殊、NEC選定IBM、IBM拡張、またはMicrosoft単バイト拡張に属し、往復可能な文字。 |

`classifyCharacter` の `categories` は複数該当します。`cp932Extensions` は、CP932で往復可能な文字について、重複割り当ても含めてデコード表で確認できる拡張領域を列挙します。値は `nec_special`、`nec_selected_ibm`、`ibm`、`user_defined`、`microsoft_single_byte` です。分類の警告・エラーにも `cp932Extensions` が入ります。Unicodeプロパティ判定は実行環境のUnicodeデータを使います。

```ts
import { checkCharacters } from "ja-char-check"

checkCharacters("受付1", { allowedCharacters: "受付0123456789" }).ok // true
checkCharacters("A\t", { encoding: "cp932", reportCategories: [], rejectCategories: ["control"] }).ok // false
```

## 文字数・バイト数

| API | 戻り値と動作 |
| --- | --- |
| `getCharacterCounts(value)` | `{ codePointCount, utf16CodeUnitCount }`。孤立サロゲートをJavaScriptの文字列イテレーターと同じく1単位として数える。 |
| `countGraphemeClusters(value)` | `Intl.Segmenter` による書記素クラスタ数。結合濁点やZWJで連結した絵文字は1クラスタになり得る。 |
| `getByteLength(value, encoding)` | `ByteEncoding` でのバイト数。BOMや終端の追加分は含めない。 |
| `truncateByBytes(value, maxBytes, encoding, options?)` | 上限内に収まる最長の接頭辞。`maxBytes` は0以上の安全な整数。`boundary: "grapheme"` が既定で、`"code-point"` を指定するとコードポイント境界で切り詰める。 |
| `checkByteLimit(value, maxBytes, encoding, options?)` | `CheckByteLimitResult`。`truncateByBytes` と同じ上限・境界・検証範囲で判定し、出力候補とバイト数、または変換不可箇所を返す。 |
| `padToByteLength(value, targetBytes, encoding, options?)` | 指定のバイト幅まで埋めた文字列。`options` の型は `PadOptions`。 |
| `formatByteField(value, targetBytes, encoding, options?)` | `FormatByteFieldResult`。入力全体を検証し、指定幅への整形結果、幅超過、変換不可箇所のいずれかを返す。 |
| `formatByteRecord(fields, encoding)` | `FormatByteRecordResult`。各項目の開始バイト位置と整形結果を返す。全項目が指定幅に揃うと連結したレコード文字列も返す。 |
| `parseByteRecord(value, fields, encoding)` | `ParseByteRecordResult`。デコード済みの固定長レコードを分割し、項目値または変換不可・幅不一致・文字境界の診断を返す。 |

`getByteLength` と、既定の `validation: "all"` での `truncateByBytes` は入力全体を検証します。切り捨てる範囲の文字も含め、最初の変換不可位置は `CharacterEncodingError.issue` で確認できます。

`truncateByBytes` に `validation: "prefix"` を指定すると、上限に達した時点、または次の変換可能な文字を加えると上限を超えると分かった時点で検証を終了します。残り容量があるうちに変換不可の文字に出会うと `CharacterEncodingError` が発生します。上限が `0` の場合は空文字列を返します。

`boundary: "grapheme"` では、切り詰め位置が元の入力の書記素クラスタの途中にある場合、そのクラスタの先頭まで戻します。分割には実行環境の `Intl.Segmenter` が必要です。暫定の切り詰め位置が入力の先頭や末尾なら分割は発生しません。`unicode` と `jis-x-0208` をバイト系APIに指定した場合や、`boundary` や `validation` に未知の値を指定した場合は `RangeError` になります。

```ts
import { CharacterEncodingError, truncateByBytes } from "ja-char-check"

truncateByBytes("Aか\u3099", 4, "utf-8") // "A"
truncateByBytes("Aか\u3099", 4, "utf-8", { boundary: "code-point" }) // "Aか"
truncateByBytes("A𠮷", 1, "cp932", { validation: "prefix" }) // "A"
truncateByBytes("Aか\u3099", 3, "cp932", { validation: "prefix" }) // "A"

try {
  truncateByBytes("A𠮷", 1, "cp932") // 上限外の「𠮷」で例外
} catch (error) {
  if (error instanceof CharacterEncodingError) console.log(error.issue.utf16Index) // 1
}
```

`CheckByteLimitResult` は `status` で絞り込めます。

| `status` | フィールド |
| --- | --- |
| `fits` | 入力全体の `value` と `byteLength`。空の入力も含む。 |
| `truncated` | 切り詰め後の `value` とその `byteLength`。入力があり、結果が空文字列になる場合も含む。 |
| `encoding_error` | 検証範囲内の最初の `EncodingIssue` を `issue` に格納。位置は元の入力上の値。 |

`checkByteLimit` の `validation` は既定で `"all"` です。`"prefix"` を指定すると `truncateByBytes` と同じ条件で検証が終了します。不正な引数には `RangeError` が発生します。

```ts
import { checkByteLimit } from "ja-char-check"

const result = checkByteLimit("A𠮷", 1, "cp932")
if (result.status === "encoding_error") console.log(result.issue.utf16Index) // 1

checkByteLimit("A𠮷", 1, "cp932", { validation: "prefix" })
// { status: "truncated", value: "A", byteLength: 1 }
```

### 固定バイト幅に揃える

`padToByteLength` の `targetBytes` は0以上の安全な整数です。`encoding` には `utf-8`、`shift_jis`、`cp932`、`windows-31j` を指定できます。

| `PadOptions` | 既定値 | 指定できる値 |
| --- | --- | --- |
| `side` | `"end"` | `"start"` で先頭、`"end"` で末尾を埋める。 |
| `fill` | `" "`（U+0020） | 対象の文字コードで1バイトとして往復できるUnicodeスカラー値1個。 |

たとえば `ｱ` はCP932では1バイトなので指定できます。UTF-8では3バイトなので `RangeError` になります。制御文字も1バイトで往復できれば指定できます。項目ごとの許可文字を検査するには `checkCharacters` を使えます。

文字コード、幅、埋める側、埋め文字を先に検証し、無効な値には `RangeError` が発生します。次に入力全体を計測し、変換不可の文字があれば `CharacterEncodingError.issue` に最初の問題箇所を格納します。入力が指定幅を超えた場合は、実際のバイト数と指定幅を含む `RangeError` が発生します。幅が一致していれば入力をそのまま返し、空の入力を幅0に揃えた結果は空文字列です。

```ts
import { padToByteLength } from "ja-char-check"

padToByteLength("A漢", 4, "cp932") // "A漢 "
padToByteLength("42", 6, "cp932", { side: "start", fill: "0" }) // "000042"
```

### 固定長フィールドを整形する

`formatByteField` は、バイト幅、文字コード、オプションを検証してから元入力全体を計測します。引数が無効なら `RangeError` が発生します。変換不可の文字があれば、元入力上の位置を含む `encoding_error` を返します。幅超過時に切り詰めを許可した場合も入力全体を検証します。

`FormatByteFieldOptions` では `PadOptions` と同じ `side` と `fill` を指定できます。`overflow` の既定は `"error"` です。`"truncate"` を指定した場合は、既定の書記素クラスタ境界か、`boundary: "code-point"` で指定したコードポイント境界で切り詰めます。切り詰めで空いた幅も埋めます。

| `FormatByteFieldResult.status` | フィールド |
| --- | --- |
| `formatted` | 指定幅の `value`、元入力の `inputByteLength`、追加した `paddingBytes`。入力全体を保持。 |
| `truncated` | 指定幅の `value`、元入力の `inputByteLength`、追加した `paddingBytes`。入力の一部を切り詰めた結果。 |
| `overflow` | 元入力の `inputByteLength` と指定幅 `targetBytes`。 |
| `encoding_error` | 最初の変換不可箇所を示す `EncodingIssue` を `issue` に格納。 |

```ts
import { formatByteField } from "ja-char-check"

formatByteField("A漢", 2, "cp932")
// { status: "overflow", inputByteLength: 3, targetBytes: 2 }

formatByteField("A漢", 2, "cp932", { overflow: "truncate" })
// { status: "truncated", value: "A ", inputByteLength: 3, paddingBytes: 1 }
```

### 固定長レコードを整形する

`formatByteRecord` は、`FormatByteRecordField` の配列を受け取ります。各項目には `name`、`value`、`targetBytes` を指定し、必要なら `options` に `FormatByteFieldOptions` を渡します。配列順に、レコード全体で同じ `ByteEncoding` を使って整形します。

| `FormatByteRecordResult.status` | フィールド |
| --- | --- |
| `formatted` | レコード文字列 `value`、その `byteLength`、全項目の `fields`。切り詰めなし。 |
| `truncated` | レコード文字列 `value`、その `byteLength`、全項目の `fields`。1項目以上を切り詰めた結果。 |
| `field_error` | 指定幅の合計 `targetBytes` と、成功した項目も含めた全項目の `fields`。少なくとも1項目が `overflow` または `encoding_error`。 |

`fields` の各 `FormatByteRecordFieldResult` には `name`、0始まりの `fieldIndex` と `byteOffset`、指定幅 `targetBytes`、その項目の `FormatByteFieldResult` を含む `result` が入ります。`byteOffset` は、先行する項目の指定幅の合計です。先行項目にエラーがあっても、後続項目の予定位置を返します。項目名の重複は許容し、各項目の変換不可位置はその項目の元入力を基準にします。

無効な引数や、安全な整数の範囲を超える合計幅には `RangeError` が発生します。幅0の処理は `formatByteField` と共通です。空配列は `value: ""`、`byteLength: 0`、`fields: []` の `formatted` になります。

```ts
import { formatByteRecord } from "ja-char-check"

const record = formatByteRecord([
  { name: "氏名", value: "A漢", targetBytes: 4 },
  { name: "番号", value: "42", targetBytes: 4, options: { side: "start", fill: "0" } },
], "cp932")

if (record.status === "formatted") console.log(record.value, record.byteLength) // "A漢 0042", 8
console.log(record.fields[1].byteOffset) // 4
```

### 固定長レコードを読み取る

`parseByteRecord` はデコード済みの1レコード分の文字列を受け取ります。`fields` には `ParseByteRecordField` の配列を渡し、各項目の `name` と `targetBytes` を指定します。配列順に文字列を分割し、空白、ゼロ、改行を含め、入力に含まれる文字を保持します。無効な文字コードや幅、合計幅が安全な整数の範囲を超える場合は `RangeError` が発生します。

| `ParseByteRecordResult.status` | フィールド |
| --- | --- |
| `parsed` | 全体の `byteLength` と、項目ごとの `fields`。各 `ParsedByteRecordField` は `name`、`targetBytes`、`fieldIndex`、開始位置 `byteOffset`、項目文字列 `value` を持つ。 |
| `length_mismatch` | 実際の `byteLength` と、指定幅の合計 `targetBytes`。 |
| `split_character` | 文字の途中に入った項目の `fieldIndex` と終了位置 `byteOffset`、文字の開始位置 `characterByteOffset` と幅 `characterByteLength`、元レコード上の `CharacterPosition` を含む `position`。 |
| `encoding_error` | 最初の変換不可箇所を示す `EncodingIssue` を `issue` に格納。 |

位置はすべて0始まりです。入力全体の変換可否を先に確認し、次に合計幅を比較します。幅が一致した場合は、最初に文字の途中に入った項目境界を報告します。項目境界がコードポイントの切れ目なら、書記素クラスタ内でも分割できます。幅0の項目は空文字列で、後続項目の開始位置は進みません。空入力と空の項目配列は0バイトの `parsed` になります。

```ts
import { parseByteRecord } from "ja-char-check"

const result = parseByteRecord("A漢 0042", [
  { name: "氏名", targetBytes: 4 }, { name: "番号", targetBytes: 4 },
], "cp932")

if (result.status === "parsed") {
  console.log(result.fields.map(({ value }) => value)) // ["A漢 ", "0042"]
  console.log(result.fields[1].byteOffset) // 4
}
```

## 置換支援

`suggestReplacements(value, { encoding })` は候補のある変換不可箇所の `ReplacementSuggestion[]` を返します。各要素は `EncodingIssue` と `candidates` を持ちます。各候補の `replacement` は対象プロファイルで表現できます。

| `kind` | `basis` | 根拠 |
| --- | --- | --- |
| `legacy_mapping_variant` | `shared_legacy_code` | Shift_JISとCP932で同じバイト位置に割り当てられた異なる文字。`legacyCode` がその位置を示す。 |
| `unicode_compatibility` | `unicode_nfkc` | NFKCによる互換分解。例では `①` から `1`、`Ⅻ` から `XII`。 |
| `unicode_compatibility` | `width_variant` | 円記号の幅違い。`¥`（U+00A5）に対して `￥`（U+FFE5）を提案。 |

`applyReplacements(value, { encoding }, approve)` は各出現箇所の候補を `approve` に渡します。コールバックはその出現箇所で承認した候補の文字列を返します。`undefined` は元の文字をそのまま使います。候補外の値には `RangeError`、コールバック省略には `TypeError` が発生します。位置は元入力上の値です。候補を持たない文字や未承認の文字は保持されるため、変換先への出力可否は置換後に `isEncodable` などで確認できます。
