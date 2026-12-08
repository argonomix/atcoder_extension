# AtCoder Extension

AtCoderの公式ページとVisual Studio Codeをつなぐ、個人利用を想定した競技プログラミング環境。

普段のブラウザで問題を読み、VS Codeでコードを書き、そのままAtCoderの公式UIから提出する。ブラウザ拡張とVS Code拡張を組み合わせ、既存の環境を活かすことを目指す。

対象環境は Windows の Chrome / Edge と、WSL 2 に接続した VS Code。[GitHub Releases](https://github.com/argonomix/atcoder_extension/releases) から同じバージョンの ZIP と VSIX を取得する。

## 目指す体験

1. AtCoderの問題ページからVS Codeで編集を開始する。
2. 保存操作を意識せず、編集内容がAtCoderの提出欄に反映される。
3. Python / C++をワンクリックで切り替え、それぞれのコードを保持する。
4. 普段は一時保存で演習し、残したい問題だけ永続保存する。常に永続保存する使い方も選べる。
5. WSL 内で Python を実行し、C++ をコンパイル・実行してサンプルを確認する。提出は公式ページから手動で行う。

## 開発方針

- 公式UI・通常のログインセッション・CAPTCHAをそのまま利用する。
- VS Codeの標準編集機能を活用し、独自エディタや認証・提出機構を作らない。
- ローカルファースト。コードの編集・保存・実行は手元で完結する。
- 個人開発として、使いやすさと開発速度を重視する。必要になったときに設計を育てる。
- 主な対象は Windows 上の Chrome / Edge と、WSL 2 に接続したデスクトップ版 VS Code。ファイル操作と Python / C++ の処理系は同じ WSL ディストリビューションに置く。

## 開発状況

`v0.1.0` で問題連携、一時／永続保存、WSL 内でのサンプル実行に対応した。`v0.2.0` では VS Code からの言語切り替えと提出準備を追加した。一時ファイルの自動整理も設定で有効にできる。

| MVP | 目標 |
| --- | --- |
| 0 | [開発基盤・技術検証](https://github.com/argonomix/atcoder_extension/issues/1) |
| 1 | [問題連携・Pythonコード同期](https://github.com/argonomix/atcoder_extension/issues/2) |
| 2 | [Python / C++切り替え](https://github.com/argonomix/atcoder_extension/issues/3) |
| 3 | [一時保存・永続保存](https://github.com/argonomix/atcoder_extension/issues/4) |
| 4 | [サンプルケース・WSL 内テスト](https://github.com/argonomix/atcoder_extension/issues/5) |
| 5 | [統合検証・初回リリース](https://github.com/argonomix/atcoder_extension/issues/6) |

MVPは開発の目安。実装中の発見や実際の使い勝手に応じて、順序や範囲を調整する。

## 今後の改善候補

| 優先度 | 改善 |
| --- | --- |
| High | [#8 公式提出ボタンの委譲を検討](https://github.com/argonomix/atcoder_extension/issues/8) |
| High | [#9 自作ライブラリ利用環境](https://github.com/argonomix/atcoder_extension/issues/9) |
| High | [#10 バンドラの技術調査・導入](https://github.com/argonomix/atcoder_extension/issues/10) |
| Low / Nice to have | [#11 Learning Backlog の構造化](https://github.com/argonomix/atcoder_extension/issues/11) |
| Low / Nice to have | [#12 ランダム生成と愚直解によるストレステスト](https://github.com/argonomix/atcoder_extension/issues/12) |

リアルタイム同期は必須の機能ではなく、現状の使い勝手と今後の提出・バンドラ連携に応じて見直す。普段の演習は一時保存とし、価値のあるコードだけ Archive に残す。構造化された学習記録は必要になってから整える。

## ドキュメント

- [ARCHITECTURE.md](./ARCHITECTURE.md) — 現在の実装と次の設計
- [AGENTS.md](./AGENTS.md) — 開発時の判断指針
- [GitHub Issues](https://github.com/argonomix/atcoder_extension/issues) — 開発目標と進捗

## 導入と更新

Windows 側にデスクトップ版 VS Code 1.96 以降、VS Code の WSL 拡張、Chrome または Edge 116 以降を用意する。サンプルを実行する場合は、WSL 2 側に選んだ言語の処理系（`python3` または C++23 対応の `g++`）と `/usr/bin/prlimit` を用意する。

1. `atcoder-browser-extension-0.2.0.zip` を Windows 側の固定フォルダーに展開する。`chrome://extensions` または `edge://extensions` でデベロッパーモードを有効にし、「パッケージ化されていない拡張機能を読み込む」で `manifest.json` があるフォルダーを選ぶ。表示された拡張機能 ID を控える。
2. VS Code を WSL に接続し、左下に `WSL: …` が表示されることを確認する。F1 から **Extensions: Install from VSIX...** を選び、`atcoder-vscode-extension-0.2.0.vsix` を指定する。拡張機能一覧の WSL 側に **AtCoder Extension** が表示されることを確認する。
3. 更新時は、同じリリースの ZIP と VSIX をセットで入れ替える。ブラウザ側は元のフォルダーに展開して拡張機能を再読み込みし、VS Code 側は WSL ウィンドウで新しい VSIX をインストールしてウィンドウを再読み込みする。再読み込み後はペアリングをやり直す。`v0.1.0` と `v0.2.0` の拡張を混在させると接続できない。

### ソースから配布物を作る

WSL 側に Node.js 22 以降、pnpm 12、`python3` を用意し、リポジトリのルートで実行する。初回のパッケージ化では npm レジストリから VSIX 作成ツールを取得する。

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm package
```

ZIP と VSIX は `dist/release/` に出力される。開発時は `pnpm build` のあと `pnpm browser:copy '/mnt/c/Users/<名前>/AtCoder Extension'` でブラウザ拡張をコピーできる。VS Code 拡張は WSL 接続中に F5 の **Run AtCoder Extension** で起動できる。

## 起動とコード同期

1. WSL の VS Code ウィンドウで F1 を押し、**AtCoder: Start Bridge / Copy Pairing Code** を選んでブラウザ拡張の ID を入力する。
2. Windows のブラウザで [ABC300 A の問題ページ](https://atcoder.jp/contests/abc300/tasks/abc300_a) を開き、拡張機能のアイコンをクリックする。クリップボードのペアリングコードを貼り付けて「接続確認」を押し、問題 ID と接続結果を確認する。接続確認はログイン前でも使える。
3. AtCoder の公式 UI でログインし、問題ページの公式言語欄で Python (CPython) または C++23 (GCC) を選ぶ。言語欄のそばの「VS Code で開く」で、選んだ言語の問題ファイルを開く。保存前の編集も表示中の問題ページに反映される。
4. 途中で言語を変えるには、VS Code で **AtCoder: Switch Language** を実行するか、問題ページの公式言語欄で選び直して「VS Code で開く」を押す。各言語の未保存編集も別々に保持される。
5. VS Code で **AtCoder: Prepare Submission** を実行すると、選択中のファイルの未保存内容と言語が公式フォームに反映される。**AtCoder: Prepare and Focus Submission Tab** は同じ準備をして対象タブを前面に出す。公式フォームで内容を確認して提出し、CAPTCHA やログインが求められた場合はブラウザで操作する。表示中のページで「同期済み」なら、コマンドを使わず公式ボタンからも提出できる。

提出準備後はその時点の内容をフォームに保持する。「同期を再開」でリアルタイム同期に戻る。提出欄に別のコードがある場合は、元の内容を保持したまま反映を保留し、確認後に「VS Code のコードで置き換える」で反映できる。「同期を終了」で提出欄を手動編集できる。複数のタブで同じ問題を開いているとき、VS Code からの操作は最後に「VS Code で開く」を押したタブに届く。ページを再読み込みした場合はそのボタンを押し直す。

接続を終了するには **AtCoder: Stop Bridge** を実行するか、VS Code ウィンドウを閉じる。ブリッジを起動し直すと新しいペアリングコードが必要になる。ペアリングコードはブラウザセッション内で再利用できる。ブラウザ拡張を再読み込みすると再入力が必要になる。

## コードを保存する

初期モードは **Temporary**。一時ファイルは WSL 側の VS Code 拡張ストレージの `practice/<コンテストID>/<問題ID>/` に `main.py`、`main.cpp` として作られる。

残したい問題のタブを選び、F1 から **AtCoder: Archive Current Problem** を実行する。最初に一度、WSL 内の保存フォルダーを選ぶ。たとえば `backlog` を選ぶと、直下に `abc456_d.cpp` のような名前で並ぶ。初期設定は **C++ のみ**。同じ問題の C++ コードがあれば、Python のタブからでも未保存の C++ の編集を含めて保存できる。

保存に成功すると、保存した言語の同期先が永続ファイルに切り替わる。元のファイルとタブは残る。保存先に別のコードがある場合は、両方を残してエラーを表示する。

| 設定・コマンド | 選べること |
| --- | --- |
| `atcoder.archiveLanguages` | 永続保存の対象。C++ のみ（`cpp`、既定）、Python のみ（`python`）、両方（`both`）。手動保存と Persistent モードの両方に適用される。 |
| **AtCoder: Set Storage Mode** | **Temporary** または **Persistent**。Persistent では対象言語の新規ファイルを保存フォルダーに作る。既存の一時ファイルは現在の編集先として再利用する。 |
| **AtCoder: Select Archive Folder** | 保存フォルダーの変更。現在の編集先は引き継ぎ、以降の保存先には新しいフォルダーを使う。 |

永続ファイルは同じ問題ページから再び開ける。設定で保存対象の言語を変えた後も、保存済みのファイルを利用できる。タグや分類はファイルの管理に任せ、移動・改名したファイルは移動先から直接開く。

### 一時ファイルを自動整理する

自動整理の初期値はオフ。VS Code の `atcoder.cleanupTemporaryFiles` を有効にし、ウィンドウを再読み込みすると、以下の条件で起動時に一度だけ整理する。

- 最後に開いた時刻とファイルの最終更新時刻のうち、新しい方から7日以上経った一時ファイルを完全削除する。Python と C++ は個別に判定する。ブラウザが同期中にコードを読み取るだけでは、保持期間は延びない。
- 利用履歴がないファイルには初回検出から7日間の猶予がある。開いているタブ、未保存のバッファがあるファイル、永続保存先は対象から外す。
- 別の拡張ホストが同じストレージを使用中の場合や、WSL で `flock` が使えない場合は、その回の整理を見送る。結果は VS Code の **出力 → AtCoder** で確認できる。

## サンプルを実行する

AtCoder の問題ページで「VS Code で開く」を押し、解答のタブを選んで F1 から **AtCoder: Run Samples** を実行する。未保存の編集も使い、結果は **出力 → AtCoder Samples** に表示する。進捗通知から実行を中断できる。Python と C++ は同じ問題のサンプルを共有する。サンプルは VS Code の拡張ホストが動いている間使える。VS Code を再起動したら、問題ページから開き直す。

実行には WSL 側の `/usr/bin/prlimit`（util-linux）と、選んだ言語の処理系が必要。VS Code の WSL 側のユーザー設定で、次の項目を変更できる。

| 設定 | 既定の動作 |
| --- | --- |
| `atcoder.pythonExecutable` | `python3` を使う。実行ファイル名か WSL 内の絶対パスを指定できる。 |
| `atcoder.cppCompiler` | `g++` で C++23 としてコンパイルする。実行ファイル名か WSL 内の絶対パスを指定できる。 |
| `atcoder.sampleTimeoutMs` | `0` で公式ページの時間制限を使う。取得できなければ各ケース3000 ms。正の整数で上書きできる。 |
| `atcoder.sampleMemoryLimitMiB` | `0` で公式ページのメモリ制限を使う。取得できなければ各プロセス1024 MiB。正の値で上書きできる。 |

各ケースの時間は実経過時間、メモリはプロセスごとの仮想メモリで制限する。C++ のコンパイルは30秒、標準出力と標準エラーはプロセスごとに合計256 KiBまで。出力は空白で区切った文字列の並びで比較する。数値誤差の許容、特殊ジャッジ、対話型の動作は再現せず、サンプル通過と公式ジャッジの結果は異なる場合がある。

## トラブルシューティング

コマンドが出ない場合は、VS Code が WSL に接続し、拡張機能が WSL 側で有効になっていることを確認する。接続確認に失敗する場合は、ブリッジの起動と拡張機能 ID を確認する。Windows 側のブラウザからの通信には WSL 2 の localhost 接続を使う。NAT モードでは `.wslconfig` の `localhostForwarding` が有効であることを確認する。 [Microsoft の WSL ネットワーク資料](https://learn.microsoft.com/en-us/windows/wsl/networking#accessing-linux-networking-apps-from-windows-localhost)

連携は問題ページに限定する。提出フォームや選択した言語が見つからない場合は問題ページに案内を表示する。サンプル実行で WSL の処理系が見つからない場合は **出力 → AtCoder Samples** に表示する。

## 注意事項

AtCoder の非公式プロジェクト。利用時は [AtCoder の利用規約](https://atcoder.jp/tos) および各コンテストのルールに従うこと。提出はブラウザの公式ボタンから行う。

## ライセンス

本プロジェクトは [MIT License](LICENSE) の下で公開しています。サードパーティのライブラリにはそれぞれのライセンスが適用されます。VS Code 拡張の配布物には `THIRD_PARTY_NOTICES.txt` として `ws` のライセンスを同梱しています。
