import math
import datetime
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.formatting.rule import CellIsRule

FONT = "Microsoft JhengHei"
NAVY = "1E293B"
ACCENT = "0369A1"
INPUT_FILL = PatternFill("solid", start_color="FFF2CC")
HEADER_FILL = PatternFill("solid", start_color=NAVY)
SECTION_FILL = PatternFill("solid", start_color="E0F2FE")
TOTAL_FILL = PatternFill("solid", start_color="F1F5F9")
thin = Side(style="thin", color="CBD5E1")
BORDER = Border(left=thin, right=thin, top=thin, bottom=thin)


def f(bold=False, color="000000", size=10):
    return Font(name=FONT, bold=bold, color=color, size=size)


def est_lines(text, width):
    # CJK characters take roughly two character widths
    w = sum(2 if ord(c) > 127 else 1 for c in str(text))
    return max(1, math.ceil(w / max(1, width - 1)))


PHASES = [
    ("階段1", "必修修正", "修正語意、隱私、模型口徑、無障礙與相依穩定性（改動小、風險低）"),
    ("階段2", "首屏重設計與命名整理", "回答「現在安全嗎／離目標多遠／下一步做什麼」，並整理命名與資訊分層"),
    ("階段3", "終身規劃功能", "生命週期導航、成本與損益、張數輸入、走勢圖"),
    ("階段4", "拆檔與測試", "拆檔、計算邏輯純函式化、PWA 檔案與資料遷移"),
    ("階段5", "新功能", "改版完成後依實際使用需求新增的功能"),
]

# (編號, 階段, 類別, 項目, 做法/說明, 優先級, 工作量)
TASKS = [
    ("1-1", "階段1", "視覺語意", "漲跌色與風險色分離",
     "漲跌維持台股慣例紅漲綠跌並加 ▲▼；風險狀態改用琥珀（注意）／洋紅（危險）加圖示，避免同一個紅色有兩種意思。", "高", "M"),
    ("1-2", "階段1", "資料安全", "股價查詢改走自有代理",
     "移除 corsproxy.io、allorigins 等第三方代理，改用自己的 GAS 或 Cloudflare Worker，避免外洩持有的股票代碼。", "高", "M"),
    ("1-3", "階段1", "資料安全", "GAS 加上 token 驗證",
     "若 GAS 部署為「任何人可存取」，網址就是唯一保護；加一組自訂 token 並在請求時驗證。", "高", "S"),
    ("1-4", "階段1", "資料安全", "清除原始碼中的個人預設金額",
     "移除 state.cash 預設值 1909350 等真實金額，放到公開 repo 前必做。", "高", "S"),
    ("1-5", "階段1", "模型正確性", "統一壓力測試口徑",
     "質押維持率對槓桿部位也套用額外損失，與災後淨值的算法一致，避免維持率偏樂觀。", "高", "M"),
    ("1-6", "階段1", "模型正確性", "重新命名「破產機率」",
     "實際定義是資產跌至起始值 20% 以下的機率，標籤改為如實描述。", "中", "S"),
    ("1-7", "階段1", "無障礙", "導覽改用 button",
     "分頁與底部導覽由 div onclick 改為 button，讓鍵盤可操作並有焦點樣式。", "高", "S"),
    ("1-8", "階段1", "無障礙", "開放縮放",
     "移除 viewport 的 user-scalable=no 與 maximum-scale=1。", "中", "S"),
    ("1-9", "階段1", "無障礙", "alert／confirm／prompt 改 toast 或 dialog",
     "沿用現有 dialog 做法，統一提示與確認的互動方式。", "中", "M"),
    ("1-10", "階段1", "相依穩定性", "鎖定 CDN 版本",
     "chart.js、sortablejs@latest 改固定版號，並同步更新 sw.js 的快取清單。", "高", "S"),

    ("2-1", "階段2", "首屏", "曝險比率改為量表",
     "以「目標線＋容忍帶」的橫向量表取代單一大數字，一眼看出偏離多少。", "高", "M"),
    ("2-2", "階段2", "首屏", "質押維持率上移到首屏",
     "維持率是風險最高的數字，放到首屏。", "高", "S"),
    ("2-3", "階段2", "首屏", "新增「下一步行動」卡",
     "合併再平衡、補活水、發薪日部署為單一建議。", "高", "L"),
    ("2-4", "階段2", "命名", "白話主標＋科幻副標",
     "例如「持倉總覽 · 雷達陣列」，新用戶不必猜名稱的意思。", "中", "S"),
    ("2-5", "階段2", "資訊分層", "遊戲化元素僅在詳細模式顯示",
     "艦隊階級、徽章與 confetti 只在詳細模式出現，簡潔模式維持專業感。", "中", "S"),

    ("3-1", "階段3", "生命週期", "導航改以年齡／剩餘工作年限為軸",
     "目前依淨資產達標進度線性降槓桿；新增年齡、預計退休年、每月儲蓄，算出建議曝險區間。", "高", "L"),
    ("3-2", "階段3", "持倉資料", "新增成本價與損益",
     "持倉目前只有股數×現價；加入成本價以顯示未實現損益與股息。", "高", "L"),
    ("3-3", "階段3", "持倉資料", "支援以「張」輸入",
     "1 張 = 1,000 股，零股另計，符合台股習慣。", "中", "M"),
    ("3-4", "階段3", "走勢圖", "淨值與曝險雙軸走勢圖",
     "同一張圖呈現淨值與曝險比率的變化。", "中", "M"),
    ("3-5", "階段3", "快照", "可選擇自動記錄快照",
     "提供開關，自動記錄資產快照。", "低", "M"),

    ("4-1", "階段4", "架構", "拆檔",
     "拆成 index.html + css/ + js/，不需框架。實作時改用「多個一般 script／CSS 檔」而不是 ES modules：網頁有 87 個行內 onclick、大量共用全域變數，且 ES modules 直接雙擊開啟（file://）會被瀏覽器擋掉。", "中", "L"),
    ("4-2", "階段4", "品質", "計算邏輯純函式化並加測試",
     "把曝險、維持率、壓力測試等計算抽成純函式，加簡單單元測試。", "中", "L"),
    ("4-3", "階段4", "PWA", "sw.js 與 manifest.json 直接放進 repo",
     "不再靠頁面內下載產生，GitHub Pages 部署更單純。", "中", "S"),
    ("4-4", "階段4", "資料", "加上 schemaVersion 與遷移函式",
     "目前儲存 key 仍為 v16_18，之後改版較不易出錯。", "中", "M"),

    ("5-1", "階段5", "負債", "信貸還款進度同步到資產負債表",
     "信貸原本只存「貸款金額」，還了幾期之後資產負債表仍當成全額在欠。新增「還款進度」：可手動填已還期數，或填第一期繳款日讓網頁依今天日期自動算已還幾期；剩餘本金（等額本息公式）取代原本全額計入負債、淨資產、平均利率與現金流量，月付額維持不變；還清後不再計入負債與每月支出。", "高", "M"),
    ("5-2", "階段5", "外觀", "深色／淺色背景切換鈕",
     "原本只有深色背景。右上角新增「淺色／深色」按鈕，一按就換，圖表（圓餅、走勢、凱利、蒙地卡羅）顏色跟著換；選擇記在這台裝置（手機與電腦可各選各的），下次打開直接是上次的樣子、不會先閃一下深色；不進備份、不進雲端同步。淺色版文字對比度達 WCAG AA。", "中", "M"),
    ("5-3", "階段5", "功能", "匯出報表（CSV／PDF）",
     "設定頁新增「匯出報表」卡：①下載完整報表 .csv（總覽、帳戶、負債、持股、基金、歷史快照；Excel／Google 試算表直接開，中文不亂碼，金額是純數字可直接計算）；②只下載歷史快照 .csv（純表格，方便畫圖）；③列印／存成 PDF（A4 直式，含重點卡、淨資產走勢圖、各表格與損益紅綠；固定白底黑字，不論目前是深色或淺色主題）。盲視模式下匯出前會先確認；報表不含 GAS 網址與金鑰。", "高", "M"),
    ("5-4", "階段5", "功能", "股利與現金流提醒",
     "每筆借款可填「每月扣款日」（質押＝付息日、信貸＝繳款日），每檔持股可填「預計股利」（發放日、每股股利、頻率：只這一次／每月／每季／每半年／每年…）。「現金流量」分頁新增「未來現金流時間表」：可切換 30／60／90 天，依日期逐筆列出質押利息、信貸月付、生活費、預計股利與每月固定收入（選填），並累計每筆之後的現金、標出哪天最緊；首頁「下一步行動」顯示近 7 天要扣款或入帳的款項，預計現金不夠付或會低於安全水位時排進建議（不夠付且有填收入＝優先處理），上方導覽的「現金流量」會出現紅／橘小圓點。純站內提醒（網頁沒有後端，不會推播）；預計股利為稅前；舊資料沒有新欄位照常運作。", "高", "M"),
    ("5-5", "階段5", "功能", "備份提醒與還原介面",
     "太久沒備份時，首頁最上方出現提醒橫幅（可「立即下載備份」或「3 天後再提醒」），導覽「備份與成長」多一顆小圓點；預設每 14 天提醒一次，設定頁可改成每 7／14／30 天或不要提醒；設定頁會寫「上次備份：幾天前（下載檔／雲端）」。匯入備份檔前先預覽「備份檔 vs 目前這台」的帳戶、持股、負債、基金、快照筆數與最新快照日期，備份檔比目前少、或快照比較舊時直接寫出警告；覆蓋前自動留還原點，設定頁多一顆「還原到這個還原點」按鈕，還原前同樣預覽，還原時把現在的資料留成新的還原點，可以來回切換。", "高", "M"),
    ("5-6", "階段5", "功能", "已入帳／已繳款一鍵確認",
     "現金流量分頁新增「待確認」卡：持股的預計股利發放日、借款的每月扣款日到了、但還沒記進現金的款項，列出來一鍵「已入帳／已繳款」（金額可改成實際收到／繳的，預設＝預計金額）：自動更新所選的台幣帳戶餘額（也可選「不調整帳戶餘額」）、股利加進累計股利並把發放日往後推、手動信貸已還期數 +1；已經自己改過餘額的按「略過」。按完可立刻「復原」。首頁近期提醒會多一句「待確認 N 筆」，現金流量導覽多一顆藍色小圓點（現金會不夠的紅／橘點優先）。沒設定扣款日、股利的人完全不會被打擾。", "高", "M"),
]

wb = Workbook()

# ------------------------------------------------------------------ 待辦清單
ws = wb.active
ws.title = "待辦清單"
headers = ["編號", "階段", "類別", "項目", "做法／說明", "優先級", "工作量", "狀態", "完成日期", "備註"]
widths = [8, 9, 13, 30, 62, 9, 9, 11, 13, 26]
for i, (h, w) in enumerate(zip(headers, widths), start=1):
    c = ws.cell(row=1, column=i, value=h)
    c.font = f(True, "FFFFFF")
    c.fill = HEADER_FILL
    c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    c.border = BORDER
    ws.column_dimensions[chr(64 + i)].width = w
ws.row_dimensions[1].height = 26

# 已完成項目：(完成日期, 備註)
DONE = {
    "1-1": (datetime.date(2026, 11, 5), "已在瀏覽器驗證"),
    "1-2": (datetime.date(2026, 11, 7), "需部署 gas/Code.gs 後才生效"),
    "1-3": (datetime.date(2026, 11, 7), "需部署 gas/Code.gs 後才生效"),
    "1-4": (datetime.date(2026, 11, 6), None),
    "1-5": (datetime.date(2026, 11, 6), "已驗證新舊算法差異"),
    "1-6": (datetime.date(2026, 11, 6), None),
    "1-7": (datetime.date(2026, 11, 5), None),
    "1-8": (datetime.date(2026, 11, 6), None),
    "1-9": (datetime.date(2026, 11, 7), "48 項互動檢查通過"),
    "1-10": (datetime.date(2026, 11, 6), "需重新下載 sw.js"),
    "2-1": (datetime.date(2026, 11, 7), "量表沿用容忍區判斷；55 項檢查通過"),
    "2-2": (datetime.date(2026, 11, 7), "手機版一併壓縮財務總覽，使維持率進第一屏"),
    "2-3": (datetime.date(2026, 11, 7), "依風險排序只給一個主建議；其餘收進「其他提醒」；與發薪日工具共用同一分配函式"),
    "2-4": (datetime.date(2026, 11, 7), "導覽列與 14 個區塊標題改白話主標＋灰色科幻副標"),
    "2-5": (datetime.date(2026, 11, 7), "成就卡／彩帶／解鎖通知僅詳細模式；彩帶尊重減少動態效果"),
    "3-3": (datetime.date(2026, 11, 8), "可用張／股輸入並顯示換算；儲存值仍為股，舊資料與雲端備份相容"),
    "3-2": (datetime.date(2026, 11, 8), "每檔選填均價與累計股利；單檔與合計未實現損益（紅賺綠賠）；含股利報酬僅詳細模式；舊資料相容"),
    "3-1": (datetime.date(2026, 11, 8), "填年齡／退休年齡／每月可投入，算出建議曝險與區間；自動降槓桿可選依據（淨資產／年齡／取低），預設沿用舊做法"),
    "3-4": (datetime.date(2026, 11, 8), "淨資產（左軸）與曝險（右軸）雙軸走勢圖；x 軸依實際日期等比例；附文字摘要；修正舊提示框數值錯誤"),
    "3-5": (datetime.date(2026, 11, 8), "備份成長頁新增「每天自動記錄一筆快照」開關（預設關）；打開／切回網頁時若今天沒快照就記，有持股先更新股價、有美元帳戶先取即時匯率（抓不到就不記）；不覆蓋既有快照、標示🤖自動記錄；順手修：降槓桿／阻尼開關重載後狀態不同步、結束沙盤後快照清單換回真實資料、走勢圖橫軸日期不再疊字"),
    "4-1": (datetime.date(2026, 11, 10), "index.html 只剩版面標記（約 900 行）；樣式拆成 css/ 4 個檔、程式拆成 js/ 17 個檔，依原順序用一般 script 載入（不用 ES modules，雙擊開啟與行內 onclick 都照常）；拆開接回與原檔逐字相同（247 個程式單元、137 則註解、CSS）；sw.js 的離線快取清單加入全部 css／js 並改為 v3；測試改成讀多個檔，新增「引用的檔案都存在、sw.js 清單與網頁一致、沒有殘留行內 script／style」檢查"),
    "4-2": (datetime.date(2026, 11, 9), "曝險／維持率／淨資產、壓力測試、活水水位、回撤、財富自由時間、階級與成就、曝險狀態與量表、再平衡、圓餅圖歸戶、凱利、蒙地卡羅全部抽進 CORE 純函式區（不碰畫面與 state、亂數由外部傳入）；updateTotals 等只負責餵資料與畫面；重構前後 82 個畫面情境＋9 組蒙地卡羅／凱利數值逐位相同；core_test.js 197 項測試，108 個故意改壞的版本全被抓到"),
    "4-4": (datetime.date(2026, 11, 9), "資料加上 schemaVersion（目前 v1），載入／匯入備份／雲端還原三個入口統一走 migrateState 遷移；舊資料升版前自動另存原始備份；金鑰欄位一律清除；比網頁還新的資料→只讀保護（不存檔、不上傳）；儲存 key 名稱刻意不改（版本看 schemaVersion）"),
    "5-1": (datetime.date(2026, 11, 10), "信貸卡片新增「還款進度」（手動已還期數／依第一期繳款日自動算，到期日當天算已繳、月底自動處理）；剩餘本金與每月月付額即時同步到資產負債、現金流量、淨資產與平均利率；舊資料沒填進度時數字與改版前完全相同；質押不受影響；不新增檔案、不動 schemaVersion"),
    "5-6": (datetime.date(2026, 11, 13), "新增 js/pending.js（純函式區 PENDING-BEGIN/END：待確認股利與借款、確認／略過要改哪些欄位、套用與復原）；借款新增選填欄位 lastPaidMonth（'YYYY-MM'，這個月已確認或略過），不動 schemaVersion、會跟著備份／匯入走；股利靠「發放日往後推」記帳，所以 divDate 永遠是下一筆還沒確認的（只這一次的確認後清掉發放日與每股股利）；只有填了扣款日／股利發放日的才會出現（信貸自動計算者用第一期繳款日的日），只看「這個月」不累積舊的；現金流預報同步修正：這個月已確認的扣款不再排進預報（不然今天到期的會算兩次）；首頁近期提醒多一句、導覽加藍色小圓點（現金會不夠的紅／橘點優先）；沙盤推演與「資料較新只能看」時不能確認；「復原」只活在這次開啟（重新整理就沒有）；已知限制：每月重複的股利若發放日是 29～31 日，往後推幾次後會漂到 28 日；股利金額是稅前預計值（可在確認時改成實際收到的）；sw.js 快取改為 v8"),
    "5-5": (datetime.date(2026, 11, 13), "新增 js/backup.js（純函式區 BACKUP-BEGIN/END：提醒規則、狀態文字、備份檔 vs 目前資料的預覽與警告、還原點說明）；「上次備份」「第一次看到資料」「稍後再提醒」「提醒天數」存在這台裝置自己的 localStorage 鍵（不進備份檔、不上雲端、不放 state，所以還原備份不會蓋掉）；下載備份檔與雲端上傳成功才算備份；全新（沒有資料）的網頁與沙盤推演中不提醒；從來沒備份過的，從第一次看到資料算起；匯入備份檔改成先預覽再確認並自動留還原點，原本只有雲端還原有；雲端還原的確認視窗維持原樣；還原點按鈕可來回切換；已知限制：提醒只在網頁打開時出現（沒有推播）、每台裝置各自計時、不能保證使用者真的有把檔案存到安全的地方"),
    "5-4": (datetime.date(2026, 11, 12), "新增 js/cashflow.js（純函式區 CASHFLOW-BEGIN/END：整數日期運算、每月扣款日與月底規則、股利計畫、現金流預報、警示等級與提醒文字）；借款新增 payDay（每月扣款日，1～31，亂填當作沒填）、持股新增 divDate／divPerShare／divEvery，全是選填欄位，不動 schemaVersion，會跟著備份／匯入走；信貸選「依繳款日自動計算」時排期完全沿用還款進度的算法（第 k 期＝第一期繳款日起第 k 個月），扣款日欄位固定顯示該日期；現金流量分頁新增時間表卡片（30／60／90 天、流出／進帳／期末現金／最低現金、逐筆餘額、近 7 天標示、預報設定：預設扣款日、每月收入、入帳日）；首頁「下一步行動」新增 cash-gap（預計現金不夠付）、cash-dip（預計低於安全水位）兩種建議與「近 7 天」一句話，現金偏緊時不建議加碼或佈署閒置活水；沒填收入的見底只給橘色提醒（不確定一定不夠）、全新空白網頁不亮警示；導覽小圓點紅／橘；sw.js 快取升為 v6。限制：只是頁面內提醒，不會推播；預計股利為稅前、未扣二代健保補充保費與匯費；未填扣款日的項目暫以每月 1 日計；今天到期的項目視為還沒扣款或入帳；不含買賣股票與薪資以外的收入；iPhone 主畫面 App 未在實機驗證"),
    "5-3": (datetime.date(2026, 11, 11), "新增 js/report.js（純函式區 REPORT-BEGIN/END：整理資料、CSV 編碼、列印版面 HTML、淨資產走勢 SVG）與 css/print.css（只印報表、A4、白底黑字、表頭每頁重複）；CSV：UTF-8 BOM＋CRLF、文字欄位防公式注入（= + - @ 開頭補單引號）、金額整數元／百分比兩位小數；信貸還款進度與資產負債表同步；沙盤資料會標明並加檔名前綴；盲視模式匯出前確認；歷史快照另有純表格 CSV；PDF 的歷史快照只列最近 12 筆、完整請看 CSV；PDF 不用外部函式庫（用瀏覽器列印→另存為 PDF）；sw.js 快取升為 v5。限制：iPhone 主畫面 App 的列印／分享流程未在實機驗證；備註與成就不在報表內"),
    "5-2": (datetime.date(2026, 11, 11), "右上角新增「淺色／深色」切換鈕：所有顏色改走 CSS 變數（深色為預設，約 280 處寫死顏色改成變數，深色畫面與改版前逐像素相同、僅多一顆按鈕）；淺色版另一組配色並逐項檢查文字對比度（AA）；圖表、提示框、走勢圖雙軸顏色跟著換；偏好存在這台裝置的獨立 localStorage 鍵（不進備份／雲端／schemaVersion），在 <head> 先套用所以重新整理不會閃深色；兩個分頁會同步；系統設定「減少動態效果」時不做淡入淡出；新增 js/theme.js，sw.js 快取改為 v4；深海潛航卡刻意維持深色；iPhone 主畫面 App 的狀態列樣式要重新開啟 App 才會更新（未在 iOS 實機驗證）"),
    "4-3": (datetime.date(2026, 11, 9), "sw.js、manifest.json、圖示（svg／192／512／maskable／apple-touch）改成 repo 內的實體檔案；網頁不再產生也不再有下載按鈕；start_url 與 scope 用 ./ 所以網頁檔名不限、可放子資料夾；設定頁顯示離線功能狀態；離線時退回快取的首頁；第三方檔案網址與網頁逐字比對；字型檔網址未在真實 CDN 驗證"),
}

center_cols = {1, 2, 6, 7, 8, 9}
for r, t in enumerate(TASKS, start=2):
    d = DONE.get(t[0])
    values = list(t) + (["已完成", d[0], d[1]] if d else ["未開始", None, None])
    for ci, v in enumerate(values, start=1):
        c = ws.cell(row=r, column=ci, value=v)
        c.border = BORDER
        c.alignment = Alignment(
            horizontal="center" if ci in center_cols else "left",
            vertical="top", wrap_text=True)
        if ci >= 6:
            c.font = f(color="0000FF")
            c.fill = INPUT_FILL
        else:
            c.font = f(bold=(ci == 4))
    ws.cell(row=r, column=9).number_format = "yyyy-mm-dd"
    lines = max(est_lines(t[3], widths[3]), est_lines(t[4], widths[4]))
    ws.row_dimensions[r].height = max(22, 15 * lines + 6)

last = len(TASKS) + 1
dv_pri = DataValidation(type="list", formula1='"高,中,低"', allow_blank=False)
dv_size = DataValidation(type="list", formula1='"S,M,L"', allow_blank=False)
dv_status = DataValidation(type="list", formula1='"未開始,進行中,已完成,擱置"', allow_blank=False)
for dv, col in ((dv_pri, "F"), (dv_size, "G"), (dv_status, "H")):
    dv.showErrorMessage = True
    ws.add_data_validation(dv)
    dv.add(f"{col}2:{col}{last + 30}")

rng = f"H2:H{last + 30}"
ws.conditional_formatting.add(rng, CellIsRule(operator="equal", formula=['"已完成"'],
    font=Font(name=FONT, color="166534", bold=True), fill=PatternFill("solid", bgColor="DCFCE7")))
ws.conditional_formatting.add(rng, CellIsRule(operator="equal", formula=['"進行中"'],
    font=Font(name=FONT, color="92400E", bold=True), fill=PatternFill("solid", bgColor="FEF3C7")))
ws.conditional_formatting.add(rng, CellIsRule(operator="equal", formula=['"擱置"'],
    font=Font(name=FONT, color="475569"), fill=PatternFill("solid", bgColor="E2E8F0")))
ws.conditional_formatting.add(f"F2:F{last + 30}", CellIsRule(operator="equal", formula=['"高"'],
    font=Font(name=FONT, color="B91C1C", bold=True)))

ws.freeze_panes = "A2"
ws.auto_filter.ref = f"A1:J{last}"
ws.page_setup.orientation = "landscape"
ws.page_setup.fitToWidth = 1
ws.page_setup.fitToHeight = 0
ws.sheet_properties.pageSetUpPr.fitToPage = True

# ------------------------------------------------------------------ 總覽
ov = wb.create_sheet("總覽", 0)
ov.sheet_view.showGridLines = False
for col, w in zip("ABCDEF", [12, 56, 10, 10, 10, 11]):
    ov.column_dimensions[col].width = w

ov.merge_cells("A1:F1")
ov["A1"] = "曝險雷達 V17.6 改版規劃追蹤"
ov["A1"].font = Font(name=FONT, bold=True, size=16, color="FFFFFF")
ov["A1"].fill = HEADER_FILL
ov["A1"].alignment = Alignment(vertical="center", indent=1)
ov.row_dimensions[1].height = 34
ov.merge_cells("A2:F2")
ov["A2"] = "依網頁設計顧問建議整理 · 建立日期 2026-11-05 · 進度由「待辦清單」自動統計"
ov["A2"].font = f(color="64748B", size=9)
ov["A2"].alignment = Alignment(indent=1)

TL = "'待辦清單'"


def section(row, title):
    ov.merge_cells(start_row=row, start_column=1, end_row=row, end_column=6)
    c = ov.cell(row=row, column=1, value=title)
    c.font = f(True, ACCENT, 11)
    c.fill = SECTION_FILL
    c.alignment = Alignment(indent=1, vertical="center")
    ov.row_dimensions[row].height = 22


def header(row, first, second):
    for ci, h in enumerate([first, second, "項目數", "已完成", "進行中", "完成率"], start=1):
        c = ov.cell(row=row, column=ci, value=h)
        c.font = f(True, "FFFFFF")
        c.fill = HEADER_FILL
        c.alignment = Alignment(horizontal="center", vertical="center")
        c.border = BORDER


def stat_row(row, key, desc, key_col, bold_key=True):
    a = ov.cell(row=row, column=1, value=key)
    a.font = f(bold_key)
    a.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    b = ov.cell(row=row, column=2, value=desc)
    b.font = f()
    b.alignment = Alignment(vertical="center", wrap_text=True)
    ov.cell(row=row, column=3, value=f"=COUNTIFS({TL}!${key_col}:${key_col},$A{row})")
    ov.cell(row=row, column=4, value=f'=COUNTIFS({TL}!${key_col}:${key_col},$A{row},{TL}!$H:$H,"已完成")')
    ov.cell(row=row, column=5, value=f'=COUNTIFS({TL}!${key_col}:${key_col},$A{row},{TL}!$H:$H,"進行中")')
    ov.cell(row=row, column=6, value=f"=IFERROR(D{row}/C{row},0)")
    for ci in range(1, 7):
        c = ov.cell(row=row, column=ci)
        c.border = BORDER
        if ci >= 3:
            c.font = f()
            c.alignment = Alignment(horizontal="center", vertical="center")
    ov.cell(row=row, column=6).number_format = "0.0%"
    ov.row_dimensions[row].height = max(22, 15 * est_lines(desc, 56) + 6)


# 階段進度
section(4, "階段進度")
header(5, "階段", "階段重點")
for i, (key, name, desc) in enumerate(PHASES):
    stat_row(6 + i, key, f"{name}：{desc}", "B")
tr = 6 + len(PHASES)
ov.cell(row=tr, column=1, value="合計")
ov.cell(row=tr, column=3, value=f"=SUM(C6:C{5 + len(PHASES)})")
ov.cell(row=tr, column=4, value=f"=SUM(D6:D{5 + len(PHASES)})")
ov.cell(row=tr, column=5, value=f"=SUM(E6:E{5 + len(PHASES)})")
ov.cell(row=tr, column=6, value=f"=IFERROR(D{tr}/C{tr},0)")
for ci in range(1, 7):
    c = ov.cell(row=tr, column=ci)
    c.font = f(True)
    c.fill = TOTAL_FILL
    c.border = BORDER
    c.alignment = Alignment(horizontal="center", vertical="center")
ov.cell(row=tr, column=6).number_format = "0.0%"

# 優先級
O = len(PHASES) - 4   # 階段數增加時，下面各區塊往下移
section(12 + O, "依優先級")
header(13 + O, "優先級", "說明")
pri = [("高", "建議最先處理：影響資料安全、數字正確性或核心使用體驗"),
       ("中", "有明顯改善，但不影響當前使用安全"),
       ("低", "錦上添花，可視時間安排")]
for i, (k, d) in enumerate(pri):
    stat_row(14 + O + i, k, d, "F")

# 工作量
section(18 + O, "依工作量")
header(19 + O, "工作量", "說明")
size = [("S", "單一區塊的小幅修改"),
        ("M", "跨多個區塊，或需要設計取捨"),
        ("L", "新功能或較大的重構")]
for i, (k, d) in enumerate(size):
    stat_row(20 + O + i, k, d, "G")

# 使用說明
section(24 + O, "使用說明")
notes = [
    "1. 在「待辦清單」中，藍字＋淺黃底的欄位（優先級、工作量、狀態、完成日期、備註）可自行修改；其他欄位與本頁統計皆為公式或固定內容。",
    "2. 「狀態」請用下拉選單選擇（未開始／進行中／已完成／擱置）；完成後填入完成日期，格式如 2026-11-06。",
    "3. 範例：把 1-1 的狀態改為「已完成」、完成日期填 2026-11-06，本頁階段1 的「已完成」與完成率會自動更新。",
    "4. 優先級與工作量為顧問的初步判斷，請依你的實際情況調整；「階段」欄請維持 階段1～階段5，否則統計會失效。",
    "5. 新增項目時，請在清單最後一列往下加，並複製上一列的格式；統計範圍涵蓋整欄，會自動納入。",
]
for i, n in enumerate(notes):
    r = 25 + O + i
    ov.merge_cells(start_row=r, start_column=1, end_row=r, end_column=6)
    c = ov.cell(row=r, column=1, value=n)
    c.font = f(size=10)
    c.alignment = Alignment(wrap_text=True, vertical="top", indent=1)
    ov.row_dimensions[r].height = 15 * est_lines(n, 100) + 6

ov.page_setup.orientation = "portrait"
ov.page_setup.fitToWidth = 1
ov.page_setup.fitToHeight = 0
ov.sheet_properties.pageSetUpPr.fitToPage = True

wb.save("曝險雷達改版規劃.xlsx")
print("saved")
