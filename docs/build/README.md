# 文件產生工具（選用）

`docs/` 內的 Word、PowerPoint 與示意圖都是由本資料夾的 Python 腳本產生，方便日後修改內容後重新輸出。
**玩遊戲、跑測試、部署都不需要 Python**，只有想重新產生文件時才需要。

## 需求

- Python 3.10 以上
- 套件：`python-docx`、`python-pptx`、`Pillow`（Windows 另需「微軟正黑體」字型）

```bash
py -m pip install python-docx python-pptx Pillow
```

## 一鍵重新產生全部文件

```bash
py docs/build/build_all.py
```

會依序執行：

| 腳本 | 產出 |
| --- | --- |
| `make_diagrams.py` | `docs/assets/architecture.png`、`flow.png`、`speed_curve.png` |
| `make_proposal.py` | `docs/01_專案企劃書.docx` |
| `make_report.py` | `docs/02_專案報告.docx` |
| `make_pptx.py` | `docs/03_口頭報告簡報.pptx`（18 頁，含每頁備忘稿） |

`04_口頭報告講稿.md` 與 `05_影片腳本與錄製指南.md` 是純文字檔，直接以編輯器修改即可。

## 檔案說明

| 檔案 | 用途 |
| --- | --- |
| `docx_kit.py` | Word 排版工具（A4 版面、微軟正黑體、表格、程式碼區塊、提示框、圖片、封面、目錄、頁碼） |
| `make_proposal.py` | 產生專案企劃書（約 47 頁） |
| `make_report.py` | 產生專案報告（約 128 頁：摘要、9 章、參考資料、附錄 A–D；43 張圖、47 個表格，含封面與版面表） |
| `make_pptx.py` | 產生口頭報告簡報（16:9、霓虹深色主題、18 頁） |
| `make_diagrams.py` | 以 Pillow 繪製系統架構圖、開發流程圖與速度曲線圖 |

## 修改提示

- 想改封面上的組員、學號、指導老師：直接編輯 Word／PowerPoint 最快；或修改 `make_proposal.py` 與 `make_report.py` 的 `k.cover(...)` 區塊，以及 `make_pptx.py` 的 `slide_cover()`（目前已填入：組員 李侑澂／學號 411206120／指導老師 黃謝璋）。
- 簡報的講稿在每頁的「備忘稿」中，由 `make_pptx.py` 各 `slide_*()` 函式最後的 `notes(s, ...)` 產生。
- 簡報第 1 頁的遊戲 QR Code 來自 `docs/assets/qr-game.png`（指向公開網址 `https://411206120.github.io/ParkourRunner/`，由 `segno` 產生）；若網址變更，重新產生 QR 並覆蓋該檔後執行 `py docs/build/build_all.py`。
- 文件中的截圖來自 `screenshots/`（目前 40 張，對應第十二版金幣漲價、天賦系統與時裝商店：六區專屬障礙＋四種環境陷阱、道具圖示一覽（20-powerups.png）、彈簧鞋＋雙倍金幣（21-buffs-spring-double.png）、衝刺暴走（22-dash-rush.png）、金幣狂熱（23-fever.png）、極限閃避（24-graze.png）、金幣商店（25-shop.png）、GAME OVER 復活按鈕（26-gameover-revive.png）、復活瞬間（27-revive.png）、熔岩火山（28-volcano.png）、雷電雲海（29-storm.png）、不死鳥重生（30-phoenix.png）、誘惑金幣與寶箱（31-bait-chest.png）、地道入口（32-tunnel-gate.png）、寶藏地道（33-treasure-tunnel.png）、金幣雨（34-coin-rain.png）、S 級結算（35-gameover-rank.png）、天花板地道（36-ceiling-tunnel.png）、時裝商店（37-shop-skins.png）、穿上熾焰鳳凰（38-skin-phoenix.png）、天賦分頁（39-talents.png）與復活談判折扣（40-gameover-revive-talent.png））；主選單（01-menu.png）、金幣商店永久升級（25-shop.png）與角色時裝分頁（37-shop-skins.png）亦已更新為第十二版版面／價格；若遊戲畫面有更新，先重新截圖覆蓋，再執行 `py docs/build/build_all.py`。
- 頁碼與表格／圖片編號（`label="表 4-1"`、`label="圖 5-1"` 等）是手動標註的；新增或刪除表格、圖片時請一併檢查編號連續性。`k.page_break()` 採「下一段從新頁開始」的段落屬性設定，避免多出空白頁。
