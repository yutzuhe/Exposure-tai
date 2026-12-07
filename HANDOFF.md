# 曝險雷達｜交接說明（HANDOFF）

給「之後接手改這個網站的人（或新的對話）」看的。先看這份，再動程式。
網站使用者：Blue（台灣散戶）；網站名稱：終人生財富規劃極曝險雷達網站（Exposure Radar）。
最後更新：2026-11-25。改版計畫 30/30 全部完成（清單在 `曝險雷達改版規劃.xlsx`，由 `build_plan.py` 產生）。

## 1. 這是什麼

純前端靜態網站（沒有後端、沒有建置步驟）：把 `exposure-radar/` 整個資料夾放到任何靜態空間（例如 GitHub Pages）就能用，也能裝成 PWA 離線開。
資料只存在使用者自己的瀏覽器（localStorage）；選擇性備份到「使用者自己部署的 Google Apps Script」（`gas/Code.gs`）。

## 2. 檔案地圖

| 路徑 | 作用 |
|---|---|
| `index.html` | 版面與所有分頁的 HTML；最底下依序載入 `js/*.js`（**順序就是相依順序**，不要隨意換） |
| `css/` | `base`（變數、深淺色）、`layout`、`components`、`widgets`、`print`（列印／存 PDF） |
| `js/schema.js` | 資料版本與遷移（最先載入） |
| `js/state.js`、`utils.js`、`ui.js` | 全域狀態與常數、小工具、提示／對話框／分頁切換 |
| `js/core.js` | 核心計算（淨資產、曝險、維持率、壓力測試…）——純函式 |
| `js/storage.js`、`gas.js`、`backup.js` | 載入／儲存、雲端（GAS）、備份提醒與還原點 |
| `js/lifecycle.js`、`history.js`、`snapshots.js`、`pnl.js` | 年齡導航、走勢圖資料、快照、持股成本與損益 |
| `js/holdings.js`、`charts.js`、`dashboard.js` | 帳戶／負債／持股清單、圖表、首屏與儀表板 |
| `js/report.js` | 匯出報表（CSV／列印） |
| `js/cashflow.js`、`pending.js` | 未來現金流與提醒、「待確認」一鍵入帳／繳款 |
| `js/next-action.js` | 首屏「下一步行動」卡 |
| `js/theme.js`（放 `<head>`）、`pwa.js`、`main.js` | 深淺色、Service Worker 註冊、啟動（最後載入） |
| `sw.js`、`manifest.json`、`icon*.png` | PWA |
| `gas/Code.gs` | 使用者自己部署的雲端備份＋備援查價服務 |
| `tests/` | 全部測試與突變測試（見 `tests/README.md`） |
| `core_test.js` | 舊用法的轉接檔，等於 `node tests/core_test.js` |
| `build_plan.py`、`曝險雷達改版規劃.xlsx` | 改版計畫表（新增功能時順手加一列並重新產生） |

## 3. 程式風格與一定要守的規則

1. **不是 ES modules**：全是一般 `<script>`，共用全域範圍；行內 `onclick` 與測試都靠這一點。新檔案要在 `index.html` 登記、位置依相依順序。
2. **純函式區塊**：能單獨測的邏輯用 `/* XXX-BEGIN */ … /* XXX-END */` 包起來（CORE、PNL、SCHEMA、NEXT-ACTION、THEME、REPORT、CASHFLOW、BACKUP、PENDING、HISTORY、LIFECYCLE、AUTOSNAP）。區塊內不碰 DOM、不碰 `state`、不碰 localStorage、不讀現在時間（時間由參數傳進去）。測試用 `vm` 只抽這一段執行。標記字串不要改名。
3. **不寫行內 `<script>`**（測試會擋）；JS 一律放 `js/`。
4. **不寫死顏色**：只用 CSS 變數（例如 `var(--status-info)`、`rgba(var(--ov), .2)`）；用到的 `var(--x)` 必須有宣告（深淺色兩邊都要）。測試會掃。
5. **新增／刪除／改名 `css/`、`js/` 檔案**：同步改 `sw.js` 的 `OWN_ASSETS`，並把 `CACHE_NAME` 的數字加 1（現在是 `exposure-radar-shell-v10`）。`sw_test.js` 會核對清單與實際檔案。
6. 外部函式庫鎖版本（Chart.js 4.6.1、SortableJS 1.15.7，jsDelivr）。要升版先在 `tests/pk/` 換成對應版本的檔案再跑測試。
7. 介面文字為繁體中文，語氣白話；金額單位預設新台幣（TWD）。

## 4. 資料與儲存

- 主資料：localStorage 鍵 `exposure_radar_v16_18_data`（只是名字，版本以資料內的 `schemaVersion` 為準，現在是 `SCHEMA_VERSION = 1`）。
- **只是新增選填欄位 → 不用升版**（缺的欄位載入時用預設值）。例：負債的 `lastPaidMonth`（'YYYY-MM'）。
  **欄位改名、改單位、拆欄位 → `SCHEMA_VERSION` +1，並在 `SCHEMA_MIGRATIONS` 加一筆**（寫法見 `js/schema.js` 檔頭）。載入、匯入檔、雲端還原三個入口都會經過 `migrateState`；比網頁新的資料會被擋下（`schemaLocked`），避免舊網頁把新資料存壞。
- `loadData` 對頂層欄位有白名單；`migrateState` 會移除未知欄位與 `SECRET_STATE_KEYS`、`META_STATE_KEYS`。
- **每台裝置自己的設定（不進備份、不進雲端、不進報表）**：
  `exposure_radar_gas_token`（GAS 金鑰）、`exposure_radar_theme`、`exposure_radar_backup_meta`（上次備份時間、提醒天數、延後到何時）、`exposure_radar_restore_point`（還原點）、`exposure_radar_pre_migration_backup`（升版前自動留底）；sessionStorage `exposure_radar_pending_toast`（重新整理後要顯示的提示）。

## 5. 雲端（GAS）與金鑰——不能破的規矩

- **金鑰（token）絕不能出現在**：備份檔、`state`、雲端 JSON、報表、網址、log。只存在 `exposure_radar_gas_token`。
- **不要覆蓋使用者原有的 GAS 部署**：`gas/Code.gs` 檔頭寫的是「建立新專案」；沒有使用者明確同意，不要叫他改舊專案。
- Apps Script 讀不到 HTTP 標頭，所以金鑰放在 POST 內容裡。沒設定金鑰時 GAS 一律拒絕。
- 上傳成功 → `markBackupDone('cloud')`；下載備份檔 → `markBackupDone('file')`。

## 6. 功能備忘（5-1 ～ 5-6）與已知限制

- **5-1 信貸還款進度同步**：信貸的剩餘期數／餘額會跟資產負債表同步；負債的 `progress` 為 `'auto'`（依首期日自動算已還期數）或手動（用 `paid` 記已還期數）。
- **5-2 深淺色**：`theme.js` 在 `<head>` 先套上，避免閃一下；偏好只存這台裝置。
- **5-3 匯出報表**：CSV（Excel／Google 試算表）與列印／PDF；只收白名單欄位，不含金鑰、備註、成就。
- **5-4 現金流提醒**：`buildCashflow` 把已知的股利、質押／信貸還款依日期排出來並推算各日現金；導覽列圓點分 alert／watch／todo。
- **5-5 備份提醒與還原**：`#bk-banner` 在頁首（每個分頁都看得到）；提醒條件＝有資料且天數到且沒延後（沒備份過就從第一次看到算起）；匯入檔前先預覽「備份 vs 目前」；每次匯入／還原前自動留還原點，可一鍵換回。沙盒（體驗）模式不提醒。
- **5-6 待確認一鍵入帳／繳款**：股利日（`divDate` 永遠是「下一次未確認」）到了就列出，確認後調整所選台幣帳戶、加進累計股利並把日期往後滾（一次性股利則清掉日期）；借款只有「有明確繳款日」才列（質押 `payDay`；信貸手動 `payDay`／首期日；信貸自動依首期日的日子且在期數內），本月已確認（`lastPaidMonth`）就不再列、現金流預報也跳過。可略過、可撤銷一次（記憶體內）。沙盒與 `schemaLocked` 時不能確認。
- **（已移除）6-1 期貨專區**：2026-11-19 依 Blue 的需求做過「微型臺指期貨獨立專區」（只做多、獨立算槓桿與風險、不併入總曝險），2026-11-25 Blue 試用後覺得不好用（要手動輸入的欄位太多），要求整個拿掉，程式、畫面與測試都已移除。舊備份檔裡若還有 `futures` 欄位，匯入時會被丟掉（`schema.js` 的 `LEGACY_STATE_KEYS`，有測試）。日後若要重做，先問 Blue 想怎麼用；當時討論過的省事方向：用證交所 openapi 自動抓加權指數、每週對帳一頁式畫面、直接貼上券商庫存。`sw.js` 快取版本因此從 v8 → v9（加入）→ v10（移除），版本號只增不減，確保舊用戶端會重抓。
- **已知限制**：
  - 撤銷只有一層，重新整理後就沒了（要回頭靠還原點或備份檔）。
  - 股價／匯率靠外部服務（證交所、櫃買、open.er-api.com、使用者自己的 GAS），沒網路時用上次的值。
  - 還沒在真的 iPhone 上驗證（PWA 安裝、列印存 PDF 的版面）；目前瀏覽器測試用的是 Chromium 模擬。
  - 沒有多人／多裝置自動合併；多裝置靠「上傳備份／下載還原」手動同步。

## 7. 怎麼測

詳見 `tests/README.md`。最短版：

```bash
bash tests/run-all.sh node      # 單元測試，幾秒
bash tests/run-all.sh           # 全部（含瀏覽器檢查，約 2～4 分鐘；要 python3＋playwright＋chromium）
```

- 改了某功能，先跑對應的測試；交付前跑全部。
- 新功能比照做法：純函式 → `tests/xxx_test.js`（預期值手算，不要把函式輸出抄成預期）；畫面行為 → `tests/checkNN.py`（Playwright，固定時鐘）；最後可用 `tests/mutation/` 的突變測試檢查測試有沒有真的抓得到錯。
- `check11` 的「H 滑鼠停在上面時不消失」偶爾是計時誤報，單獨重跑會過。
- 執行時看到 `open.er-api.com` 連線被拒的訊息是沙箱沒對外網路造成的雜訊，不是錯誤。

## 8. 交付習慣（Blue 的偏好）

- 回覆用繁體中文，結尾簡短講：改了什麼、要注意什麼、下一步建議一件事。
- 交付＝整個網站資料夾打成 zip（資料夾名 `exposure-radar/`）＋最新的 `曝險雷達改版規劃.xlsx`。
- 打包前先解壓到全新資料夾，在那裡實際跑測試。
- 沒有明確同意，不做不可復原的事（刪資料、覆蓋 GAS 部署、改金鑰）。

## 9. 接下來可以做（尚未動工）

1. 實機（iPhone）驗收一輪：安裝 PWA、離線開、列印存 PDF、備份／還原。
2. 單檔 HTML 版本（把 css/js 內嵌，方便直接丟給別人）。
3. 先實際使用 1～2 週，再依真實使用回饋排下一批功能。
