# AtCoder Extension

AtCoderの公式ページとVisual Studio Codeをつなぐ、個人利用を想定した競技プログラミング環境。

普段のブラウザで問題を読み、VS Codeでコードを書き、そのままAtCoderの公式UIから提出する。ブラウザ拡張とVS Code拡張を組み合わせ、既存の環境を活かすことを目指す。

## 目指す体験

1. AtCoderの問題ページからVS Codeで編集を開始する。
2. 保存操作を意識せず、編集内容がAtCoderの提出欄に反映される。
3. Python / C++をワンクリックで切り替え、それぞれのコードを保持する。
4. 普段は一時保存で演習し、残したい問題だけ永続保存する。常に永続保存する使い方も選べる。
5. サンプルケースをローカルで実行し、公式ページから手動で提出する。

## 開発方針

- 公式UI・通常のログインセッション・CAPTCHAをそのまま利用する。
- VS Codeの標準編集機能を活用し、独自エディタや認証・提出機構を作らない。
- ローカルファースト。コードの編集・保存・実行は手元で完結する。
- 個人開発として、使いやすさと開発速度を重視する。必要になったときに設計を育てる。
- 初期の対象はChrome / EdgeなどのChromium系ブラウザとデスクトップ版VS Code。言語はPythonとC++。

## 開発状況

Pre-alpha / 設計段階。上記は実装予定の機能であり、現時点で利用可能であることを意味しない。

| MVP | 目標 |
| --- | --- |
| 0 | [開発基盤・技術検証](https://github.com/argonomix/atcoder_extention/issues/1) |
| 1 | [問題連携・Pythonコード同期](https://github.com/argonomix/atcoder_extention/issues/2) |
| 2 | [Python / C++切り替え](https://github.com/argonomix/atcoder_extention/issues/3) |
| 3 | [一時保存・永続保存](https://github.com/argonomix/atcoder_extention/issues/4) |
| 4 | [サンプルケース・ローカルテスト](https://github.com/argonomix/atcoder_extention/issues/5) |
| 5 | [統合検証・初回リリース](https://github.com/argonomix/atcoder_extention/issues/6) |

MVPは開発の目安。実装中の発見や実際の使い勝手に応じて、順序や範囲を調整する。

## ドキュメント

- [ARCHITECTURE.md](./ARCHITECTURE.md) — 現時点の設計案
- [AGENTS.md](./AGENTS.md) — 開発時の判断指針
- [GitHub Issues](https://github.com/argonomix/atcoder_extention/issues) — 開発目標と進捗

環境構築・利用手順は、動作する実装に合わせて追記する。

## 注意事項

AtCoderの非公式プロジェクト。利用時はAtCoderの利用規約および各コンテストのルールに従うこと。CAPTCHAの回避や自動提出は提供しない。
