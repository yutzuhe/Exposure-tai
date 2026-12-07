/* js/backup.js — 備份提醒與還原：記錄上次備份時間、太久沒備份時提醒、匯入前預覽「備份檔 vs 目前資料」、把「還原點」變成一顆可以按的還原按鈕。
   一般 script（不是 ES modules）：依 index.html 裡的順序載入，共用同一個全域範圍（行內 onclick 與測試都靠這一點）。 */

/* ===== 備份狀態與預覽文字（純函式，BACKUP-BEGIN/END 之間）=====
   只吃資料、只回傳資料：不碰 DOM、不碰 localStorage、不呼叫時鐘（現在的時間由呼叫端傳進來）。
   「上次備份」的紀錄是這台裝置自己的（存在獨立的 localStorage 鍵），不放進備份檔、也不會上傳雲端，所以還原備份不會把它蓋掉。
   提醒規則：有資料、提醒天數不是「不要提醒」、離「上次備份（沒有就用第一次看到資料的時間）」已經滿提醒天數、而且沒有按「稍後再提醒」。 */
/* BACKUP-BEGIN */
var BK_DAY = 86400000;
var BK_REMIND_OPTIONS = [7, 14, 30, 0];          /* 0 = 不要提醒 */
var BK_SNOOZE_DAYS = 3;
var BK_LIST_KEYS = ['accounts', 'stocks', 'debts', 'funds', 'history'];
var BK_LABEL = { accounts: '帳戶', stocks: '持股', debts: '負債', funds: '基金', history: '快照' };
var BK_UNIT = { accounts: '筆', stocks: '檔', debts: '筆', funds: '檔', history: '筆' };
var BK_REASON = { 'before-import': '匯入備份檔之前', 'before-cloud-sync': '雲端覆蓋之前', 'before-restore': '還原之前' };

function bkRemindDays(v) { var n = parseInt(v, 10); return BK_REMIND_OPTIONS.indexOf(n) >= 0 ? n : 14; }
function bkTime(v) { var n = (typeof v === 'number') ? v : Date.parse(v); return (isFinite(n) && n > 0) ? n : 0; }
function bkPad(n) { return (n < 10 ? '0' : '') + n; }
function bkFmt(ms) { var d = new Date(ms); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + bkPad(d.getHours()) + ':' + bkPad(d.getMinutes()); }
function bkMeta(raw) {
    raw = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
    return { lastFileAt: bkTime(raw.lastFileAt), lastCloudAt: bkTime(raw.lastCloudAt), firstSeenAt: bkTime(raw.firstSeenAt), snoozeUntil: bkTime(raw.snoozeUntil), remindDays: bkRemindDays(raw.remindDays) };
}
function bkLastAt(meta) { return Math.max(meta.lastFileAt, meta.lastCloudAt); }
/* 有沒有「值得備份」的資料：全新（只有預設的空帳戶與空借款）的網頁不用提醒 */
function bkHasData(s) {
    s = (s && typeof s === 'object') ? s : {};
    var list = function(k) { return Array.isArray(s[k]) ? s[k] : []; };
    return list('accounts').some(function(a) { return a && (parseFloat(a.balance) || 0) !== 0; }) ||
        list('debts').some(function(d) { return d && (parseFloat(d.principal) || 0) > 0; }) ||
        list('stocks').length > 0 || list('funds').length > 0 || list('history').length > 0 || list('notes').length > 0;
}
function backupStatus(metaRaw, nowMs, hasData) {
    var meta = bkMeta(metaRaw), last = bkLastAt(meta), ref = last || meta.firstSeenAt;
    var r = { due: false, kind: last ? 'old' : 'never', days: 0, lastAt: last, remindDays: meta.remindDays, snoozed: meta.snoozeUntil > nowMs, ref: ref };
    if (ref) r.days = Math.max(0, Math.floor((nowMs - ref) / BK_DAY));
    r.due = !!hasData && meta.remindDays > 0 && ref > 0 && (nowMs - ref) >= meta.remindDays * BK_DAY && !r.snoozed;
    return r;
}
function bkBannerText(st) {
    if (!st || !st.due) return '';
    var tail = '資料只存在這台裝置的瀏覽器裡，清除瀏覽器資料或換手機就會消失，建議現在下載一份備份。';
    return st.kind === 'old' ? '已經 ' + st.days + ' 天沒備份了（上次 ' + bkFmt(st.lastAt) + '）。' + tail : '你還沒備份過（已經 ' + st.days + ' 天）。' + tail;
}
/* 設定頁的「上次備份」一行 */
function bkAgeText(metaRaw, nowMs) {
    var m = bkMeta(metaRaw), last = bkLastAt(m);
    if (!last) return '還沒有備份紀錄。資料只存在這台裝置的瀏覽器裡，建議下載一份備份檔。';
    var days = Math.max(0, Math.floor((nowMs - last) / BK_DAY)), parts = [];
    if (m.lastFileAt) parts.push('下載檔 ' + bkFmt(m.lastFileAt));
    if (m.lastCloudAt) parts.push('雲端 ' + bkFmt(m.lastCloudAt));
    return '上次備份：' + (days <= 0 ? '今天' : days + ' 天前') + '（' + parts.join('、') + '）';
}
function bkSnoozeUntil(nowMs) { return nowMs + BK_SNOOZE_DAYS * BK_DAY; }

/* 一份資料的摘要（筆數＋最新快照日期＋匯出時間）：預覽用 */
function bkSummary(s) {
    s = (s && typeof s === 'object') ? s : {};
    var out = { latestSnapshot: '', exportedAt: bkTime(s.exportedAt) };
    BK_LIST_KEYS.forEach(function(k) { out[k] = Array.isArray(s[k]) ? s[k].length : 0; });
    (Array.isArray(s.history) ? s.history : []).forEach(function(h) { var d = h && typeof h.date === 'string' ? h.date : ''; if (d > out.latestSnapshot) out.latestSnapshot = d; });
    return out;
}
function bkSummaryText(sum) {
    var parts = BK_LIST_KEYS.map(function(k) { return BK_LABEL[k] + ' ' + sum[k]; });
    return parts.join(' · ') + (sum.latestSnapshot ? '（最新快照 ' + sum.latestSnapshot + '）' : '');
}
/* 覆蓋前的預覽：備份檔／雲端資料／還原點 vs 目前這台。比目前少的項目、比目前舊的快照直接寫出警告 */
function bkCompareText(inc, cur, label) {
    var lines = [label + (inc.exportedAt ? '（匯出於 ' + bkFmt(inc.exportedAt) + '）' : '') + '：' + bkSummaryText(inc), '目前這台：' + bkSummaryText(cur)];
    var lost = [];
    BK_LIST_KEYS.forEach(function(k) { if (inc[k] < cur[k]) lost.push(BK_LABEL[k] + ' ' + (cur[k] - inc[k]) + ' ' + BK_UNIT[k]); });
    if (lost.length) lines.push('⚠ ' + label + '比目前資料少：' + lost.join('、') + '。覆蓋後這些會消失。');
    if (inc.latestSnapshot && cur.latestSnapshot && inc.latestSnapshot < cur.latestSnapshot) lines.push('⚠ ' + label + '的最新快照（' + inc.latestSnapshot + '）比目前（' + cur.latestSnapshot + '）舊，可能不是最新的備份。');
    return lines.join('\n');
}
/* 還原點（覆蓋前自動留的那一份）的說明 */
function bkRestorePoint(raw) {
    var o = raw;
    if (typeof raw === 'string') { try { o = JSON.parse(raw); } catch (e) { return { ok: false }; } }
    if (!o || typeof o !== 'object' || Array.isArray(o)) return { ok: false };
    return { ok: true, at: bkTime(o.restorePointAt), reasonText: BK_REASON[o.restorePointReason] || '覆蓋之前', summary: bkSummary(o) };
}
/* BACKUP-END */

/* ===================== 以下碰得到畫面與 localStorage ===================== */
var BK_META_KEY = 'exposure_radar_backup_meta', BK_RESTORE_KEY = 'exposure_radar_restore_point';
function loadBackupMeta() { try { return bkMeta(JSON.parse(localStorage.getItem(BK_META_KEY) || 'null')); } catch (e) { return bkMeta(null); } }
function saveBackupMeta(m) { try { localStorage.setItem(BK_META_KEY, JSON.stringify(m)); } catch (e) {} }
/* 下載備份檔或上傳雲端成功後呼叫 */
function markBackupDone(kind) {
    var m = loadBackupMeta(), now = Date.now();
    if (kind === 'cloud') m.lastCloudAt = now; else m.lastFileAt = now;
    m.snoozeUntil = 0; saveBackupMeta(m); renderBackupStatus();
}
function snoozeBackupReminder() { var m = loadBackupMeta(); m.snoozeUntil = bkSnoozeUntil(Date.now()); saveBackupMeta(m); renderBackupStatus(); }
function setBackupRemind(v) { var m = loadBackupMeta(); m.remindDays = bkRemindDays(v); m.snoozeUntil = 0; saveBackupMeta(m); renderBackupStatus(); }
function bkDownloadNow() { exportToFile(); }

/* 每次 updateTotals 都會呼叫（只讀一個很小的鍵，不碰還原點）：首頁橫幅、導覽小圓點、設定頁的「上次備份」 */
function renderBackupStatus() {
    var meta = loadBackupMeta(), now = Date.now(), has = bkHasData(state);
    if (has && !meta.firstSeenAt && !state.sandboxMode) { meta.firstSeenAt = now; saveBackupMeta(meta); }
    var st = backupStatus(meta, now, has && !state.sandboxMode);
    var banner = document.getElementById('bk-banner'), text = document.getElementById('bk-banner-text');
    if (banner && text) { text.textContent = bkBannerText(st); banner.hidden = !st.due; }
    var status = document.getElementById('bk-status'); if (status) status.textContent = bkAgeText(meta, now);
    var sel = document.getElementById('bk-remind'); if (sel && document.activeElement !== sel) sel.value = String(meta.remindDays);
    document.querySelectorAll('[data-bk-nav]').forEach(function(el) {
        var base = el.getAttribute('data-bk-nav'), label = base + (st.due ? '（很久沒備份了，請看提醒）' : '');
        if (st.due) el.setAttribute('data-bk-dot', 'due'); else el.removeAttribute('data-bk-dot');
        if (el.classList.contains('bottom-nav-item')) el.setAttribute('aria-label', label); else el.setAttribute('title', label);
    });
    return st;
}

/* 設定頁的還原點區：讀一次 localStorage（比較大，不要每次 updateTotals 都讀） */
function renderRestorePoint() {
    var box = document.getElementById('bk-restore'); if (!box) return;
    var raw = null; try { raw = localStorage.getItem(BK_RESTORE_KEY); } catch (e) {}
    var info = raw ? bkRestorePoint(raw) : { ok: false };
    var title = document.getElementById('bk-rp-title'), meta = document.getElementById('bk-rp-meta'), btn = document.getElementById('bk-rp-btn');
    if (!title || !meta || !btn) return;
    if (!info.ok) {
        title.textContent = '還原點：目前沒有';
        meta.textContent = '匯入備份檔或用雲端資料覆蓋之前，會自動留一份目前的資料；留好之後，這裡會出現一顆可以還原回去的按鈕。';
        btn.hidden = true; return;
    }
    title.textContent = '還原點：' + info.reasonText + (info.at ? '（' + bkFmt(info.at) + ' 存的）' : '');
    meta.textContent = bkSummaryText(info.summary) + '。按下去會回到那個時間點的資料，同時把現在的資料留成新的還原點，可以再切回來。';
    btn.hidden = false;
}

/* 匯入備份檔、從還原點還原共用：先留還原點、套用、重新整理 */
function applyIncomingState(incoming, reason, doneMessage) {
    createRestorePoint(reason);
    schemaLocked = false;
    Object.assign(state, cfSettingDefaults(), incoming); state.lastPriceSyncTime = incoming.lastPriceSyncTime || null; state.sandboxMode = false; saveData();
    showToastAfterReload(doneMessage, 'success'); location.reload();
}
async function restoreFromRestorePoint() {
    if (state.sandboxMode) { showToast('沙盤推演狀態下不能還原，請先離開沙盤。', 'warn'); return; }
    var raw = null; try { raw = localStorage.getItem(BK_RESTORE_KEY); } catch (e) {}
    var info = raw ? bkRestorePoint(raw) : { ok: false };
    if (!info.ok) { showToast('找不到可用的還原點。', 'warn'); renderRestorePoint(); return; }
    var incoming;
    try { incoming = normalizeStateShape(migrateIncoming(JSON.parse(raw), '還原點')); } catch (err) { showToast('還原點讀取失敗：' + err.message, 'error'); return; }
    var msg = '即將還原到「' + info.reasonText + '」的狀態：\n\n' + bkCompareText(bkSummary(incoming), bkSummary(state), '還原點') + '\n\n還原前會把現在的資料留成新的還原點，之後可以再切回來。確定繼續嗎？';
    if (!(await confirmDialog(msg, { title: '還原到還原點', okText: '還原', danger: true }))) return;
    applyIncomingState(incoming, 'before-restore', '已還原到「' + info.reasonText + '」的狀態。');
}
