# 判定プロファイルとマッピングデータ

## 判定の定義

`isEncodable` は、プロファイルの文字集合への所属、またはそのプロファイルでコードポイントをバイト列に変換して元のコードポイントへ戻せることを検査します。バイト系APIはこの同じ定義で測定します。照合は入力に含まれる各コードポイント単位で行い、正規化や文字列の合成は行いません。

| 識別子 | 判定内容 | バイト数 |
| --- | --- | --- |
| `unicode` | U+0000〜U+10FFFFのうちサロゲートを除くUnicodeスカラー値。未割り当て、非文字、私用領域もスカラー値に含まれる。 | — |
| `utf-8` | Unicodeスカラー値をRFC 3629のUTF-8で往復できること。 | 1〜4 |
| `jis-x-0208` | Unicodeのアーカイブ表 `JIS0208.TXT` v2.0が示すJIS X 0208:1990の6,879文字。 | — |
| `shift_jis` | `SHIFTJIS.TXT` v2.0のJIS X 0201・0208対応と、同じ値の1バイトとして保持するC0制御文字とDEL。7,070コードポイント。 | 1〜2 |
| `cp932` / `windows-31j` | Microsoft `bestfit932.txt` のUnicode→バイト (`WCTABLE`) とバイト→Unicode (`MBTABLE`、`DBCSTABLE`) が一致する9,402コードポイント。`CP932.TXT` v2.01との共通バイト割り当ても照合。 | 1〜2 |

JIS X 0208は文字集合です。`jis-x-0208` はJIS X 0201のローマ字・半角カナを含まず、JIS X 0208に収録される全角ラテン文字や、採用した表で区点1-32に対応する U+005C は所属します。JISの区点やShift_JISのバイト列を返すAPIは設けていません。`shift_jis` は上記のアーカイブ表に固定したプロファイルです。特にU+005Cが2バイトになるため、ASCII互換のShift_JIS実装や、Webブラウザで `shift_jis` と `windows-31j` が同じデコーダーを指すWHATWG Encodingの定義とは結果が異なります。

| バイト位置 | `shift_jis` | `cp932` |
| --- | --- | --- |
| `0x5C` | ¥ U+00A5 | `\` U+005C |
| `0x7E` | ‾ U+203E | ~ U+007E |
| `0x815F` | `\` U+005C | ＼ U+FF3C |
| `0x8160` | 〜 U+301C | ～ U+FF5E |
| `0x8161` | ‖ U+2016 | ∥ U+2225 |
| `0x817C` | − U+2212 | － U+FF0D |
| `0x8191` | ¢ U+00A2 | ￠ U+FFE0 |
| `0x8192` | £ U+00A3 | ￡ U+FFE1 |
| `0x81CA` | ¬ U+00AC | ￢ U+FFE2 |

Microsoft表に片方向の割り当てがある84文字は `non_round_trip` です。たとえば U+00A5 は `0x5C` に写せますが、CP932でデコードすると U+005C になります。U+301C は同じ表の `WCTABLE` に割り当てがなく、`unsupported_character` です。一部のエンコーダーは U+301C を `0x8160` に写すなど独自の片方向割り当てを持つため、連携先ではこのプロファイルと実際のエンコーダーを照合してください。未割り当てバイトへの既定文字フォールバック、ベストフィット、合成、UTF-8 BOMの自動付加はバイト数に含めません。

CP932のバイト領域は、NEC特殊 `0x87xx`、NEC選定IBM `0xEDxx`〜`0xEExx`、IBM拡張 `0xFAxx`〜`0xFCxx`、ユーザー定義 `0xF0xx`〜`0xF9xx` と単バイト `0xA0`、`0xFD`〜`0xFF`、Microsoft単バイト `0x80` として、表に存在する割り当てを分類します。たとえば `髙` には `0xEEE0` と `0xFBFC` があり、どちらも分類に反映されます。`∵` の優先割り当ては標準領域の `0x81E6` なので、拡張領域にも割り当てがあるものの `vendor_extension` の警告は出ません。ユーザー定義領域のU+E000〜U+E757、U+F8F0〜U+F8F3は往復でき、`private_use` として検出できます。私用領域のコードポイントから字形やシステム間の対応を推定することはできません。

[IANA Character Sets](https://www.iana.org/assignments/character-sets/) · [WHATWG Encoding Standard](https://encoding.spec.whatwg.org/#shift_jis) · [RFC 3629](https://www.rfc-editor.org/rfc/rfc3629) · [Microsoft WindowsBestFitの仕様](https://www.unicode.org/Public/MAPPINGS/VENDORS/MICSFT/WindowsBestFit/readme.txt) · [WideCharToMultiByte](https://learn.microsoft.com/en-us/windows/win32/api/stringapiset/nf-stringapiset-widechartomultibyte) · [UAX #29](https://www.unicode.org/reports/tr29/)

## 出典・ライセンス

| データ | 用途 |
| --- | --- |
| [Unicode `JIS0208.TXT` v2.0](https://www.unicode.org/Public/MAPPINGS/OBSOLETE/EASTASIA/JIS/JIS0208.TXT) | JIS X 0208:1990のUnicode対応。区点とShift_JIS 2バイトの対応も記載。 |
| [Unicode `SHIFTJIS.TXT` v2.0](https://www.unicode.org/Public/MAPPINGS/OBSOLETE/EASTASIA/JIS/SHIFTJIS.TXT) | 厳密プロファイルの本体。2バイト部分が `JIS0208.TXT` と同一であることを確認。 |
| [Microsoft `CP932.TXT` v2.01](https://www.unicode.org/Public/MAPPINGS/VENDORS/MICSFT/WINDOWS/CP932.TXT) | CP932の共通割り当てとベンダー拡張を照合。 |
| [Microsoft `bestfit932.txt`](https://www.unicode.org/Public/MAPPINGS/VENDORS/MICSFT/WindowsBestFit/bestfit932.txt) | CP932の厳密な往復、片方向マッピング、ユーザー定義領域。 |

Unicode掲載の両JIS表には `© 2015 Unicode, Inc.` とUnicode利用規約への参照があります。Microsoftの両データファイルとWindowsBestFitの形式説明には別途の配布条件が記載されていません。Unicode利用規約が `/Public/` 以下のデータに適用するUnicode License v3を同梱し、ライブラリコードのMITライセンスと併記しています。npmのSPDX表記は `MIT AND Unicode-3.0` です。 [Unicode Terms of Use](https://www.unicode.org/copyright.html) · [Unicode License v3](../LICENSE-Unicode.txt)

## 再生成と検証

```sh
npm run generate:mappings -- --download
npm run generate:mappings -- --check
npm test
npm run build:demo
```

`--download` は生成時だけネットワークを使用し、`.mapping-sources/` に4ファイルを置きます。同じファイルが手元にある場合は、そのディレクトリに配置して `npm run generate:mappings` を実行できます。各入力のSHA-256は生成スクリプトで固定しています。一致しないファイルではビルド用コードを更新しません。変換結果は同じ分類フラグを持つ連続範囲にまとめ、範囲間の差分をUTF-16コードユニットで表した `src/legacy-data.ts` に出力します。実行時は最初のマッピング参照時に範囲を展開し、二分探索します。通常のビルド、npm配布物、ブラウザデモは生成済みデータを使います。

テストは公式表のバイト割り当てを根拠に、レパートリーの総数、7つの異なるマッピング、拡張の重複割り当て、ユーザー定義領域の境界を確認します。UTF-8の境界と、孤立サロゲート、結合濁点、異体字セレクタ、ZWJ絵文字の切り詰めも検証します。Unicodeのカテゴリと分割は実行環境のUnicodeデータに従います。 [UAX #44](https://www.unicode.org/reports/tr44/) · [UAX #15](https://www.unicode.org/reports/tr15/)

## シリーズと周辺ライブラリの調査

ローカルのREADME、公開型・実装、テスト、ビルド設定、デモ、ライセンス、配布手順を調査しました。各HEADが公開GitHubの `main` と一致することを確認しました。

| リポジトリ | 調査時のHEADと取り入れた点 |
| --- | --- |
| [normalize-ja-input](https://github.com/fusaihanabi/normalize-ja-input) | `45415cc`。ESM、純粋な関数、加工と明細のAPI、MIT、`docs/` デモ、Windows・UbuntuでのGitHub Actions。`npm pack` した実物を一時利用側で検証。 |
| [ja-form-validators](https://github.com/fusaihanabi/ja-form-validators) | `0960f87`。真偽値と理由付き結果、文字位置、Vitest、生成データの出典とライセンス併記、`docs/` デモ。READMEに配布チェックを記載。現行ツリーに `.github/workflows` はなかった。 |
| [tiny-ja-date](https://github.com/fusaihanabi/tiny-ja-date) | `63f314d`。TypeScriptを `src/`、Vitestを `test/`、静的デモを `docs/` に配置。MIT、NodeNextでのtarballのオフライン利用検証。現行ツリーに `.github/workflows` はなかった。 |

`iconv-lite` は多くの文字コードを変換し、`encoding-japanese` は変換と検出を提供します。後者の `SJIS` はCP932拡張を含みます。本ライブラリではフォーム入力時の診断、往復判定、位置付きエラー、バイト制限を公開APIにしています。EUC-JPはJIS X 0212やシフト指定の扱い、ISO-2022-JPは状態遷移を含むバイト計算、JIS X 0213は追加マッピングと複数コードポイントの対応が必要です。これらは初回の対応範囲から外しました。 [iconv-lite](https://github.com/pillarjs/iconv-lite) · [encoding-japanese](https://github.com/polygonplanet/encoding.js) · [WHATWG Encoding Standard](https://encoding.spec.whatwg.org/)
