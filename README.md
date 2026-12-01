# ja-char-check

[English](README.en.md) · [ライブデモ](https://fusaihanabi.github.io/ja-char-check/) · [API](docs/api.md) · [関連ライブラリ](#関連ライブラリ) · [文字コードとマッピング](docs/mappings.md) · [変更履歴](CHANGELOG.md)

日本語フォームやCSV、レガシーシステム連携向けの、文字集合・文字コード互換性とバイト数を検査するTypeScriptライブラリです。Fusai Hanabi OSSシリーズの一つです。ブラウザとNode.jsで利用でき、ESM、型定義、ランタイム依存ゼロに対応します。

## インストール

公開版は `npm install ja-char-check` で導入できます。このリポジトリの未公開版を試す場合は、`npm ci`、`npm run build`、`npm pack` を実行し、利用側のプロジェクトで生成された `.tgz` をインストールしてください。

ブラウザで直接読み込む場合は、0.8.0のnpm公開後に `https://unpkg.com/ja-char-check@0.8.0/dist/index.js` または `https://cdn.jsdelivr.net/npm/ja-char-check@0.8.0/dist/index.js` を、`type="module"` のスクリプトからインポートできます。URLのバージョンは利用する公開版に合わせてください。

## 使い方

```ts
import {
  checkByteLimit, checkCharacters, findUnsupportedChars, formatByteField, formatByteRecord,
  getByteLength, isEncodable, padToByteLength, parseByteRecord, truncateByBytes,
} from "ja-char-check"

isEncodable("髙橋", "shift_jis") // false
isEncodable("髙橋", "cp932")     // true
getByteLength("A髙橋", "cp932")  // 5
truncateByBytes("A髙橋", 4, "cp932") // "A髙"

findUnsupportedChars("A𠮷", "cp932")[0]
// { character: "𠮷", codePoint: 0x20BB7, utf16Index: 1, codePointIndex: 1,
//   encoding: "cp932", reason: "unsupported_character", severity: "error" }

const result = checkCharacters("受付\n①", {
  encoding: "windows-31j",
  rejectCategories: ["control"],
})
// result.encodable === true、result.ok === false
```

`unicode` はUnicodeスカラー値、`jis-x-0208` は文字集合への所属を確認します。`utf-8`、`shift_jis`、`cp932`（別名 `windows-31j`）ではバイト数も計算できます。Shift_JISとCP932は別のマッピングを使います。判定では元のコードポイントへの往復を要求し、未対応文字や不正なサロゲートを含む入力のバイト測定では `CharacterEncodingError` が発生します。切り詰めは既定で書記素クラスタ境界を使います。書記素クラスタを扱う機能には `Intl.Segmenter` が必要です。

バックスラッシュ `\`（U+005C）は、このライブラリの `shift_jis` では2バイト、`cp932` では1バイトです。連携先のエンコーダーが使うマッピングに合わせて判定プロファイルを選んでください。 [文字コードとマッピング](docs/mappings.md)

固定長ファイルの項目に収まる先頭部分を取り出すには、`validation: "prefix"` を指定できます。上限に達するか、次の文字が収まらないと分かった時点で検証を打ち切ります。既定の `validation: "all"` は、切り捨てる範囲も検証します。 [バイト数のAPI](docs/api.md#文字数バイト数)

```ts
truncateByBytes("A𠮷", 1, "cp932", { validation: "prefix" }) // "A"
```

切り詰めを適用する前に出力候補を確認するには、`checkByteLimit` を使います。結果の `status` は `fits`（上限内）、`truncated`（切り詰め）、`encoding_error`（変換不可）のいずれかです。 [戻り値の仕様](docs/api.md#文字数バイト数)

```ts
checkByteLimit("A漢", 2, "cp932")
// { status: "truncated", value: "A", byteLength: 1 }
```

`padToByteLength` は文字列を指定のバイト幅に揃えます。既定では末尾を半角スペースで埋め、指定幅を超える入力には `RangeError` が発生します。 [埋め文字とエラーの仕様](docs/api.md#固定バイト幅に揃える)

```ts
padToByteLength("A漢", 4, "cp932") // "A漢 "
padToByteLength("42", 6, "cp932", { side: "start", fill: "0" }) // "000042"
```

検証と固定長フィールドへの整形をまとめて行うには、`formatByteField` を使います。既定では幅超過を `overflow` として返します。切り詰めを許可する場合だけ `overflow: "truncate"` を指定します。 [固定長フィールドの仕様](docs/api.md#固定長フィールドを整形する)

```ts
formatByteField("A漢", 2, "cp932", { overflow: "truncate" })
// { status: "truncated", value: "A ", inputByteLength: 3, paddingBytes: 1 }
```

`formatByteRecord` は、固定長フィールドを定義した順に整形します。各項目の開始バイト位置と診断を返し、全項目が指定幅に揃うとレコード文字列も返します。 [固定長レコードの仕様](docs/api.md#固定長レコードを整形する)

```ts
const record = formatByteRecord([
  { name: "氏名", value: "A漢", targetBytes: 4 },
  { name: "番号", value: "42", targetBytes: 4, options: { side: "start", fill: "0" } },
], "cp932")

if (record.status === "formatted") console.log(record.value) // "A漢 0042"
```

`parseByteRecord` は、デコード済みの固定長レコードを指定のバイト幅で分割します。幅と文字境界を確認し、埋めに使った空白やゼロを保持します。 [固定長レコードの読み取り仕様](docs/api.md#固定長レコードを読み取る)

```ts
const parsed = parseByteRecord("A漢 0042", [
  { name: "氏名", targetBytes: 4 }, { name: "番号", targetBytes: 4 },
], "cp932")

if (parsed.status === "parsed") console.log(parsed.fields.map(({ value }) => value)) // ["A漢 ", "0042"]
```

## 置換候補を表示して承認する

```ts
import { applyReplacements, suggestReplacements } from "ja-char-check"

const input = "納期は1日〜3日、担当は𠮷田"
const options = { encoding: "cp932" } as const
const suggestions = suggestReplacements(input, options)
// 「〜」に「～」を提案。候補には根拠と元の文字位置が付く。

// 利用者がこの位置で「～」を選んだ場合
const selectedIndex = suggestions[0].utf16Index
const edited = applyReplacements(input, options, ({ utf16Index }) =>
  utf16Index === selectedIndex ? "～" : undefined,
)
// "納期は1日～3日、担当は𠮷田"
```

候補はマッピング差分と一部のUnicode互換分解に限ります。人名・地名の異体字を候補に加えることはありません。置換後の文字列も、必要に応じて再検査できます。

## 関連ライブラリ

日本語フォームでは、入力の表記を整え、項目の形式を検証したうえで、保存やCSV出力の前に `ja-char-check` で文字コードとバイト数を確認できます。

| ライブラリ | 用途 | リンク |
| --- | --- | --- |
| `normalize-ja-input` | 全角・半角、スペース、ハイフンなどの表記ゆれを正規化 | [GitHub](https://github.com/fusaihanabi/normalize-ja-input) · [ライブデモ](https://fusaihanabi.github.io/normalize-ja-input/) |
| `ja-form-validators` | 郵便番号・電話番号・フリガナなど、日本向けフォームの項目を検証 | [GitHub](https://github.com/fusaihanabi/ja-form-validators) · [ライブデモ](https://fusaihanabi.github.io/ja-form-validators/) |
| `tiny-ja-date` | 日本語の日付表示、相対日付、営業日計算 | [GitHub](https://github.com/fusaihanabi/tiny-ja-date) · [ライブデモ](https://fusaihanabi.github.io/tiny-ja-date/) |
| `ja-ime-utils` | 日本語IMEの変換確定とフォーム送信を区別し、確定した入力を処理 | [GitHub](https://github.com/fusaihanabi/ja-ime-utils) · [ライブデモ](https://fusaihanabi.github.io/ja-ime-utils/) |
| `ja-input-mask` | IMEを考慮しながら郵便番号、電話番号、日付などを入力欄で整形 | [GitHub](https://github.com/fusaihanabi/ja-input-mask) · [ライブデモ](https://fusaihanabi.github.io/ja-input-mask/) |
| `tiny-ja-money` | 円額の読み取り・表示、税額や按分の計算 | [GitHub](https://github.com/fusaihanabi/tiny-ja-money) · [ライブデモ](https://fusaihanabi.github.io/tiny-ja-money/) |
| `ja-zengin-utils` | 全銀カナの検証、総合振込の120バイト固定長ファイルの生成・解析 | [GitHub](https://github.com/fusaihanabi/ja-zengin-utils) · [ライブデモ](https://fusaihanabi.github.io/ja-zengin-utils/) |

[Fusai Hanabi OSS公式サイト](https://dl.fusai-hanabi.com/)

## デモと開発

```sh
npm ci
npm run typecheck
npm test
npm run build:demo
npm run check:demo
npm run check:package
```

`docs/` を静的HTTPサーバーで開くと、文字コードやバイト上限を切り替え、文字位置、分類、置換候補を確認できます。Pythonが使える環境では、リポジトリのルートから `python -m http.server 8000 --bind 127.0.0.1 --directory docs` を実行し、ブラウザで `http://127.0.0.1:8000/` を開きます。GitHub Pagesでは `main` ブランチの `/docs` を公開元に指定できます。ライブラリ変更時は `npm run build:demo` で配下の配信用モジュールを更新します。

`check:package` は `npm pack` で実物のtarballを生成し、オフラインで一時プロジェクトへインストールして、パッケージ名からのESM読み込みとTypeScript型解決を検証します。GitHub Actionsの確認対象はWindows・Ubuntu上のNode.js 22、24、26です。

## ライセンス

ライブラリとデモのコードは [MIT](LICENSE)、生成マッピングデータは [Unicode License v3](LICENSE-Unicode.txt) です。出典と再生成手順は [文字コードとマッピング](docs/mappings.md) を参照してください。
