# AtCoder Extension

AtCoderの公式ページとVisual Studio Codeをつなぐ、個人利用を想定した競技プログラミング環境。

普段のブラウザで問題を読み、VS Codeでコードを書き、そのままAtCoderの公式UIから提出する。ブラウザ拡張とVS Code拡張を組み合わせ、既存の環境を活かすことを目指す。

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

Pre-alpha。問題ごとに Python と C++ の編集ファイルを切り替え、VS Code の未保存の編集内容を公式提出欄へ同期できる。残したい問題は VS Code から永続保存できる。

| MVP | 目標 |
| --- | --- |
| 0 | [開発基盤・技術検証](https://github.com/argonomix/atcoder_extension/issues/1) |
| 1 | [問題連携・Pythonコード同期](https://github.com/argonomix/atcoder_extension/issues/2) |
| 2 | [Python / C++切り替え](https://github.com/argonomix/atcoder_extension/issues/3) |
| 3 | [一時保存・永続保存](https://github.com/argonomix/atcoder_extension/issues/4) |
| 4 | [サンプルケース・WSL 内テスト](https://github.com/argonomix/atcoder_extension/issues/5) |
| 5 | [統合検証・初回リリース](https://github.com/argonomix/atcoder_extension/issues/6) |

MVPは開発の目安。実装中の発見や実際の使い勝手に応じて、順序や範囲を調整する。

## ドキュメント

- [ARCHITECTURE.md](./ARCHITECTURE.md) — 現時点の設計案
- [AGENTS.md](./AGENTS.md) — 開発時の判断指針
- [GitHub Issues](https://github.com/argonomix/atcoder_extension/issues) — 開発目標と進捗

## 起動とコード同期

Windows 側にデスクトップ版 VS Code 1.96 以降、VS Code の WSL 拡張、Chrome または Edge 106 以降を用意する。WSL 2 側に Node.js 22 以降と pnpm 12 を用意する。

1. WSL のターミナルからリポジトリのルートで `code .` を実行し、VS Code の左下に `WSL: …` が表示されることを確認する。WSL 側で `pnpm install --frozen-lockfile` と `pnpm build` を実行する。型検査は `pnpm typecheck`。
2. WSL のターミナルで `pnpm browser:copy '/mnt/c/Users/<名前>/AtCoder Extension'` を実行し、ビルド済みのブラウザ拡張を Windows 側にコピーする。コピー先は `'C:\Users\<名前>\AtCoder Extension'` のような Windows パスでも指定できる。Windows の `chrome://extensions` または `edge://extensions` でデベロッパーモードを有効にし、そのフォルダーを「パッケージ化されていない拡張機能を読み込む」で読み込む。表示された拡張機能 ID を控える。更新するときは再ビルドし、同じ場所にコピーしてからブラウザ上で拡張機能を再読み込みする。
3. WSL に接続した VS Code で F5 の **Run AtCoder Extension** を実行する。新しく開いた **Extension Development Host** ウィンドウで F1 を押し、**AtCoder: Start Bridge / Copy Pairing Code** を選んで拡張機能 ID を入力する。
4. Windows のブラウザで [ABC300 A の問題ページ](https://atcoder.jp/contests/abc300/tasks/abc300_a) を開き、拡張機能のアイコンをクリックする。クリップボードのペアリングコードを貼り付けて「接続確認」を押し、問題 ID と接続結果を確認する。接続確認はログイン前でも使える。
5. AtCoder の公式 UI でログインし、過去問で「VS Code で開く」を押す。VS Code で問題別の `main.py` が開く。コードを編集すると、保存前でも表示中の問題ページに反映される。
6. ページ右下の「C++ に切り替え」で、同じ問題の `main.cpp` を開く。提出言語も C++23 (GCC) に切り替わる。「Python に切り替え」で `main.py` に戻れる。
7. ページ右下に「同期済み」と表示されたら、公式の提出欄でコードと言語を確認し、公式ボタンから手動で提出する。

初期モードでは、編集中のファイルを WSL 側の VS Code 拡張ストレージの `practice/<コンテストID>/<問題ID>/` に言語別に作成する。ファイルの自動削除は行わない。

残したい問題のエディタを選択し、F1 から **AtCoder: Archive Current Problem** を実行する。初期設定では C++ のコードを、未保存の編集も含めて永続保存する。初回だけ WSL 内の保存フォルダーを選ぶ。たとえば `backlog` を選ぶと、直下に `abc456_d.cpp` が並ぶ。成功すると保存した言語の同期先が永続ファイルに切り替わる。元のファイルとそのエディタも残る。保存先に別のコードがある場合は両方を残してエラーを表示する。

VS Code の **AtCoder: Archive Languages**（`atcoder.archiveLanguages`）で、C++ のみ（`cpp`）、Python のみ（`python`）、両方（`both`）を選べる。**AtCoder: Set Storage Mode** で **Persistent** を選ぶと、対象言語の新規ファイルは初めから保存フォルダーで編集できる。

永続保存したファイルは同じ問題ページから開ける。保存後にファイルを移動・改名した場合は、移動先から直接開く。フォルダーを変更するには **AtCoder: Select Archive Folder** を使う。変更後も、今開いている問題と言語は現在のファイルで編集を続ける。

提出欄に別のコードがある場合は、元の内容を保持したまま同期と提出を保留する。ページ右下の「VS Code のコードで置き換える」で提出欄を更新して同期を再開できる。「同期を終了」で同期と提出保留を解除できる。ページを再読み込みした場合は「VS Code で開く」を押し直す。

接続を終了するには **AtCoder: Stop Bridge** を実行するか、開発ホストを閉じる。ブリッジを起動し直すと新しいペアリングコードが必要になる。ペアリングコードはブラウザセッション内で再利用できる。ブラウザ拡張を再読み込みすると再入力が必要になる。

開発ホストにコマンドが出ない場合は、元のウィンドウのターミナルで F5 のビルド結果を確認する。接続確認に失敗する場合は、ブリッジの起動と拡張機能 ID を確認する。Windows 側のブラウザからの通信には WSL 2 の localhost 接続を使う。NAT モードでは `.wslconfig` の `localhostForwarding` が有効であることを確認する。 [Microsoft の WSL ネットワーク資料](https://learn.microsoft.com/en-us/windows/wsl/networking#accessing-linux-networking-apps-from-windows-localhost)

連携は問題ページに限定する。提出フォームや選択した言語の処理系が見つからない場合はページ右下に表示する。更新時は Windows 側のブラウザ拡張と WSL 側の VS Code 開発ホストを両方再読み込みする。

## 注意事項

AtCoderの非公式プロジェクト。利用時はAtCoderの利用規約および各コンテストのルールに従うこと。CAPTCHAの回避や自動提出は提供しない。
