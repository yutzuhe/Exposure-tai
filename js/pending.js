/* js/pending.js — 「待確認」：日期到了、但還沒記進現金的股利入帳與借款繳款，一鍵確認（更新帳戶餘額、已還期數、累計股利）。
   一般 script（不是 ES modules）：依 index.html 裡的順序載入，共用同一個全域範圍（行內 onclick 與測試都靠這一點）。 */

/* ===== 待確認（純函式，PENDING-BEGIN/END 之間）=====
   只吃資料、不碰 DOM、不讀 state、不呼叫時鐘（今天的日期由呼叫端傳進來）。依賴 core.js 的 parseYmd、creditLoanStatus、calculatePMT，
   以及 cashflow.js 純函式區的 cf* 與 dividendPlan；測試時一起載入。
   什麼會變成「待確認」（沒有任何猜測，而且都要使用者自己先填過日期，所以沒設定的人完全不會被打擾）：
     股利：持股填了「預計發放日、每股股利」，而且發放日 ≤ 今天。確認入帳後，發放日會往後推一次（每月／每季／…重複的）；只這一次的就清掉發放日與每股股利。
           所以 divDate 永遠是「下一筆還沒確認的」。
     借款：填了每月扣款日的質押（付息）、信貸（本息）。這個月的扣款日 ≤ 今天、而且這個月還沒確認過（debt.lastPaidMonth 不是這個月）。只看「這個月」，不累積舊的。
           信貸選「依繳款日自動計算」的，扣款日就是第一期繳款日的日期（只看還在還款期間內的月份）。
   確認 = 「已入帳／已繳款」：金額（可改，預設＝預計金額）記進所選帳戶、股利加進累計股利、手動信貸已還 +1 期；略過 = 只往後推／記為這個月處理過，不動任何金額。 */
/* PENDING-BEGIN */
var PD_KIND_ORDER = { dividend: 0, pledge: 1, credit: 2 };
var PD_OVERDUE_CAP = 24;                          /* 一檔股利最多往回數幾次「更早也過了」 */

function pdMonthKey(todayStr) { var t = parseYmd(todayStr); return t ? t.y + '-' + cfPad(t.m) : ''; }
function pdRound(n) { return Math.round(n * 100) / 100; }
function pdRef(obj, i) { var id = obj && obj.id !== undefined && obj.id !== null ? String(obj.id) : ''; return id || '#' + i; }
function pdKey(item) { return item.kind + '|' + item.ref + '|' + item.date; }
function pdFind(list, ref) { if (!Array.isArray(list)) return null; for (var i = 0; i < list.length; i++) { if (list[i] && typeof list[i] === 'object' && pdRef(list[i], i) === ref) return list[i]; } return null; }

/* 股利的下一次發放日（YYYY-MM-DD）；只這一次的 → 空字串 */
function pdNextDividendDate(plan) {
    if (!plan.valid || !(plan.every > 0)) return '';
    return cfDateStr(cfMonthDate(plan.ymd.y, plan.ymd.m - 1, plan.every, plan.ymd.d));
}

function pendingDividends(stocks, todayStr) {
    var t = parseYmd(todayStr), out = []; if (!t) return out;
    var today = cfDayNum(t.y, t.m, t.d);
    (Array.isArray(stocks) ? stocks : []).forEach(function(s, i) {
        if (!s || typeof s !== 'object') return;
        var plan = dividendPlan(s); if (!plan.valid) return;
        var dn = cfDayNum(plan.ymd.y, plan.ymd.m, plan.ymd.d); if (dn > today) return;
        var more = 0;
        if (plan.every > 0) { for (var k = plan.every; k < 1200 && more < PD_OVERDUE_CAP; k += plan.every) { if (cfMonthDate(plan.ymd.y, plan.ymd.m - 1, k, plan.ymd.d) <= today) more++; else break; } }
        out.push({ kind: 'dividend', ref: pdRef(s, i), name: cfName(s.code, '持股') + ' 股利', date: plan.date, daysAgo: today - dn, amount: pdRound(plan.amount), more: more,
                   nextDate: pdNextDividendDate(plan), every: plan.every, dividendBefore: cfMoney(s.dividend), monthKey: '', auto: false, paidBefore: 0, total: 0 });
    });
    return out;
}

function pendingLoans(debts, todayStr) {
    var t = parseYmd(todayStr), out = []; if (!t) return out;
    var today = cfDayNum(t.y, t.m, t.d), key = pdMonthKey(todayStr);
    (Array.isArray(debts) ? debts : []).forEach(function(d, i) {
        if (!d || typeof d !== 'object') return;
        if (typeof d.lastPaidMonth === 'string' && d.lastPaidMonth === key) return;       /* 這個月已經確認或略過了 */
        var isPledge = d.type === 'pledge', amount = 0, day = 0, auto = false, paidBefore = 0, total = 0;
        if (isPledge) {
            amount = cfMoney(d.principal) * (cfMoney(d.rate) / 100) / 12; day = cfDay(d.payDay, 0);
        } else {
            var L = creditLoanStatus(d, todayStr), fp = parseYmd(d.firstPay);
            auto = d.progress === 'auto' && !!fp; paidBefore = L.paid; total = L.total;
            if (!(L.principal > 0) || !(L.total > 0)) return;
            if (auto) {
                var k = (t.y - fp.y) * 12 + (t.m - fp.m);
                if (k < 0 || k >= L.total) return;                                         /* 還沒開始還、或已經過了最後一期 */
                day = fp.d; amount = calculatePMT(L.principal, L.rate, L.term);
            } else {
                if (!(L.remaining > 0)) return;
                day = cfDay(d.payDay, 0) || (fp ? fp.d : 0); amount = L.pmt;
            }
        }
        if (!(amount > 0) || !day) return;                                                  /* 沒有明確的扣款日 → 不打擾 */
        var due = cfMonthDate(t.y, t.m - 1, 0, day); if (due > today) return;
        out.push({ kind: isPledge ? 'pledge' : 'credit', ref: pdRef(d, i), name: cfName(d.name, isPledge ? '質押' : '信貸') + (isPledge ? ' 利息' : ' 還款'), date: cfDateStr(due), daysAgo: today - due,
                   amount: pdRound(amount), more: 0, nextDate: '', every: 0, dividendBefore: 0, monthKey: key, auto: auto, paidBefore: paidBefore, total: total });
    });
    return out;
}

/* inp = { today, stocks, debts }；依日期、再依「股利、質押、信貸」排 */
function pendingItems(inp) {
    inp = inp || {};
    var all = pendingDividends(inp.stocks, inp.today).concat(pendingLoans(inp.debts, inp.today));
    all.forEach(function(x, i) { x.order = i; });
    all.sort(function(a, b) { return (a.date < b.date ? -1 : (a.date > b.date ? 1 : 0)) || (PD_KIND_ORDER[a.kind] - PD_KIND_ORDER[b.kind]) || (a.order - b.order); });
    return all;
}

/* 首頁「下一步行動」卡上的一句話（空字串＝沒有） */
function pendingNoteText(items, max) {
    if (!Array.isArray(items) || !items.length) return '';
    max = max > 0 ? max : 2;
    return '待確認 ' + items.length + ' 筆：' + items.slice(0, max).map(function(x) { return x.name; }).join('、') + (items.length > max ? '…' : '') + '（到「現金流量」頁確認）';
}

/* 一列待確認的說明文字 */
function pdItemSubText(item) {
    var when = cfShortDate(item.date) + (item.kind === 'dividend' ? ' 發放' : ' 扣款') + (item.daysAgo > 0 ? '（已過 ' + item.daysAgo + ' 天）' : '（今天）');
    var amt = item.kind === 'dividend' ? ' · 預計 ' + cfMoneyText(item.amount) + '（稅前）' : ' · 預計 ' + cfMoneyText(item.amount);
    var more = item.more > 0 ? ' · 之後還有 ' + item.more + ' 次也過了' : '';
    return when + amt + more;
}

/* 把「已入帳／已繳款」或「略過」要改哪些欄位算出來（不真的改）。
   item = pendingItems 的一筆；action = 'done'｜'skip'；amountRaw = 使用者填的金額（空白＝預計金額）；account = { ref, name, balance } 或 null（不調整帳戶餘額） */
function pdPlan(item, action, amountRaw, account) {
    if (!item || (action !== 'done' && action !== 'skip')) return { ok: false, error: '沒有這筆待確認的款項。' };
    var amount = item.amount, isDiv = item.kind === 'dividend';
    if (action === 'done') {
        var blank = amountRaw === undefined || amountRaw === null || String(amountRaw).trim() === '';
        amount = blank ? item.amount : cfMoney(amountRaw);
        if (!(amount > 0)) return { ok: false, error: '請填大於 0 的金額。' };
        amount = pdRound(amount);
    }
    var p = { ok: true, action: action, kind: item.kind, ref: item.ref, amount: action === 'done' ? amount : 0, delta: 0, account: null, stockSet: {}, stockUnset: [], debtSet: {}, text: '' };
    if (isDiv) {
        if (item.every > 0) p.stockSet.divDate = item.nextDate; else p.stockUnset = ['divDate', 'divPerShare'];
        if (action === 'done') p.stockSet.dividend = pdRound(item.dividendBefore + amount);
    } else {
        p.debtSet.lastPaidMonth = item.monthKey;
        if (action === 'done' && item.kind === 'credit' && !item.auto) p.debtSet.paid = Math.min(item.total, item.paidBefore + 1);
    }
    if (action === 'skip') {
        p.text = '已略過 ' + item.name + '（沒有動任何金額）';
        return p;
    }
    p.delta = isDiv ? amount : -amount;
    p.text = item.name + (isDiv ? ' 已入帳 ' : ' 已繳款 ') + cfSignedText(p.delta);
    if (account) {
        var bal = parseFloat(account.balance); if (!isFinite(bal)) bal = 0;
        p.account = { ref: account.ref, name: account.name, before: pdRound(bal), after: pdRound(bal + p.delta) };
        p.text += '；' + cfName(account.name, '帳戶') + ' ' + cfMoneyText(p.account.before) + ' → ' + cfMoneyText(p.account.after);
    } else p.text += '（沒有調整帳戶餘額）';
    if (!isDiv && item.kind === 'credit' && !item.auto && p.debtSet.paid !== undefined) p.text += '；已還 ' + item.paidBefore + ' → ' + p.debtSet.paid + ' 期';
    return p;
}

/* 把 pdPlan 的結果套到資料上（data = { accounts, stocks, debts }，直接改傳進來的物件）。找不到對象就什麼都不改。回傳 { ok, snaps }，snaps 給 pdUndo 用 */
function pdApplyPlan(data, plan) {
    if (!plan || !plan.ok) return { ok: false, error: '沒有可以套用的內容。' };
    data = data || {};
    var listName = plan.kind === 'dividend' ? 'stocks' : 'debts', target = pdFind(data[listName], plan.ref);
    if (!target) return { ok: false, error: '找不到這筆' + (plan.kind === 'dividend' ? '持股' : '借款') + '（可能剛被刪除了）。' };
    var acc = null; if (plan.account) { acc = pdFind(data.accounts, plan.account.ref); if (!acc) return { ok: false, error: '找不到選的帳戶（可能剛被刪除了）。' }; }
    var snaps = [{ list: listName, ref: plan.ref, before: JSON.parse(JSON.stringify(target)) }];
    if (acc) snaps.push({ list: 'accounts', ref: plan.account.ref, before: JSON.parse(JSON.stringify(acc)) });
    var set = plan.kind === 'dividend' ? plan.stockSet : plan.debtSet;
    Object.keys(set).forEach(function(k) { target[k] = set[k]; });
    (plan.stockUnset || []).forEach(function(k) { delete target[k]; });
    if (acc) acc.balance = plan.account.after;
    return { ok: true, snaps: snaps };
}
/* 復原：把 pdApplyPlan 改過的物件整個還原（找不到的就略過），回傳有幾個還原成功 */
function pdUndo(data, snaps) {
    var n = 0; data = data || {};
    (Array.isArray(snaps) ? snaps : []).forEach(function(s) {
        var cur = pdFind(data[s.list], s.ref); if (!cur) return;
        Object.keys(cur).forEach(function(k) { delete cur[k]; });
        Object.keys(s.before).forEach(function(k) { cur[k] = s.before[k]; });
        n++;
    });
    return n;
}
/* PENDING-END */

/* ===================== 以下碰得到畫面與 state ===================== */
var pdState = { accountRef: null, amounts: {}, rendered: [], sig: '', undo: null };

function pendingInputFromState() { return { today: getLocalDateString(), stocks: state.stocks, debts: state.debts }; }
function pdTwdAccounts() {
    var out = []; (state.accounts || []).forEach(function(a, i) { if (a && a.currency !== 'USD') out.push({ ref: pdRef(a, i), name: cfName(a.name, '帳戶'), balance: parseFloat(a.balance) || 0 }); });
    return out;
}
/* 目前選的帳戶 ref；沒選過 → 第一個台幣帳戶；選的帳戶不見了 → 也退回第一個；'' ＝ 不調整 */
function pdAccountRef() {
    var list = pdTwdAccounts();
    if (pdState.accountRef === '') return '';
    if (pdState.accountRef && list.some(function(a) { return a.ref === pdState.accountRef; })) return pdState.accountRef;
    return list.length ? list[0].ref : '';
}
function setPendingAccount(v) { pdState.accountRef = String(v || ''); pdState.sig = ''; refreshCashflow(); }
function setPendingAmount(idx, v) { var it = pdState.rendered[idx]; if (it) pdState.amounts[pdKey(it)] = v; }

function renderPendingCard(items) {
    var card = document.getElementById('pd-card'), list = document.getElementById('pd-list'), sel = document.getElementById('pd-account'), count = document.getElementById('pd-count');
    var undoBox = document.getElementById('pd-undo'), undoText = document.getElementById('pd-undo-text');
    if (!card || !list || !sel) return;
    var accounts = pdTwdAccounts(), accRef = pdAccountRef(), locked = !!state.sandboxMode;
    var sig = JSON.stringify([items.map(pdKey), items.map(function(x) { return x.amount; }), accounts.map(function(a) { return [a.ref, a.name, a.balance]; }), accRef, locked, pdState.undo ? pdState.undo.text : '']);
    var show = items.length > 0 || !!pdState.undo;
    card.hidden = !show;
    if (!show) { pdState.rendered = []; pdState.sig = ''; return; }
    if (sig === pdState.sig) return;                      /* 內容沒變就不重畫，才不會洗掉正在輸入的金額、搶走游標 */
    pdState.sig = sig; pdState.rendered = items.slice();
    if (count) count.textContent = items.length ? items.length + ' 筆' : '';
    sel.innerHTML = accounts.map(function(a) { return '<option value="' + safeAttr(a.ref) + '"' + (a.ref === accRef ? ' selected' : '') + '>' + escapeHTML(a.name) + '（' + escapeHTML(cfMoneyText(a.balance)) + '）</option>'; }).join('') + '<option value=""' + (accRef === '' ? ' selected' : '') + '>不調整帳戶餘額</option>';
    list.innerHTML = items.map(function(it, i) {
        var amtVal = pdState.amounts[pdKey(it)]; if (amtVal === undefined) amtVal = it.amount;
        var okLabel = it.kind === 'dividend' ? '已入帳' : '已繳款', icon = it.kind === 'dividend' ? '🎁' : (it.kind === 'pledge' ? '🪙' : '🏦');
        return '<div class="pd-row" data-kind="' + it.kind + '"><div class="pd-main"><div class="pd-name">' + icon + ' ' + escapeHTML(it.name) + '</div><div class="pd-sub">' + escapeHTML(pdItemSubText(it)) + '</div></div>' +
            '<div class="pd-act"><label class="pd-amt-wrap"><span>實際</span><input type="number" class="inv-input-num pd-amt" min="0" step="any" inputmode="decimal" value="' + safeAttr(amtVal) + '" aria-label="' + safeAttr(it.name + ' 實際金額') + '"' + (locked ? ' disabled' : '') + ' oninput="setPendingAmount(' + i + ', this.value)"></label>' +
            '<button type="button" class="btn-add pd-ok"' + (locked ? ' disabled' : '') + ' onclick="pendingConfirm(' + i + ', \'done\')">' + okLabel + '</button>' +
            '<button type="button" class="btn-add pd-skip"' + (locked ? ' disabled' : '') + ' title="已經自己處理過了（例如餘額已經改好），不動任何金額" onclick="pendingConfirm(' + i + ', \'skip\')">略過</button></div></div>';
    }).join('') || '<p class="cf-empty">目前沒有待確認的款項。</p>';
    var help = document.getElementById('pd-help');
    if (help) help.textContent = locked ? '沙盤推演中不能確認款項，請先離開沙盤。' : '這些款項的日期到了，但還沒記進現金。按「' + (items.some(function(x) { return x.kind === 'dividend'; }) ? '已入帳' : '已繳款') + '」會一併更新上面選的帳戶餘額；如果你已經自己改過餘額，按「略過」就好。';
    if (undoBox && undoText) { undoBox.hidden = !pdState.undo; undoText.textContent = pdState.undo ? '剛剛：' + pdState.undo.text : ''; }
}

function pendingConfirm(idx, action) {
    if (state.sandboxMode) { showToast('沙盤推演狀態下不能確認，請先離開沙盤。', 'warn'); return; }
    if (schemaLocked) { notifySchemaLocked(); return; }
    var shown = pdState.rendered[idx];
    var fresh = shown ? pendingItems(pendingInputFromState()).filter(function(x) { return pdKey(x) === pdKey(shown); })[0] : null;
    if (!fresh) { showToast('這筆款項已經變了，清單已更新，請再看一次。', 'warn'); pdState.sig = ''; refreshCashflow(); return; }
    var accRef = pdAccountRef(), accObj = accRef ? pdFind(state.accounts, accRef) : null;
    var plan = pdPlan(fresh, action, pdState.amounts[pdKey(fresh)], accObj ? { ref: accRef, name: accObj.name, balance: accObj.balance } : null);
    if (!plan.ok) { showToast(plan.error, 'warn'); return; }
    var res = pdApplyPlan({ accounts: state.accounts, stocks: state.stocks, debts: state.debts }, plan);
    if (!res.ok) { showToast(res.error, 'error'); return; }
    pdState.undo = { snaps: res.snaps, text: plan.text }; delete pdState.amounts[pdKey(fresh)]; pdState.sig = '';
    saveData(); renderStocks(); renderDetailsPage(); updateTotals();
    showToast(plan.text, 'success', { icon: action === 'done' ? '✅' : '↪️' });
}
function undoPending() {
    if (!pdState.undo) return;
    if (state.sandboxMode) { showToast('沙盤推演狀態下不能復原，請先離開沙盤。', 'warn'); return; }
    if (schemaLocked) { notifySchemaLocked(); return; }
    var u = pdState.undo, n = pdUndo({ accounts: state.accounts, stocks: state.stocks, debts: state.debts }, u.snaps);
    pdState.undo = null; pdState.sig = '';
    if (n === 0) { showToast('沒辦法復原（原本的項目已經不在了）。', 'warn'); refreshCashflow(); return; }
    saveData(); renderStocks(); renderDetailsPage(); updateTotals();
    showToast('已復原：' + u.text, 'success', { icon: '↩️' });
}
