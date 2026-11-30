import { CATEGORIES, GROUP_LABELS, clamp, sum, cashBalanceForMonth, localDate, analyzeFinance, inPaydayWindow } from './finance-engine.js';

import { monthlyMoney, kindOf, FLOW_LABELS, dateForMonth, isAnalysisView, isContribution, isLivingExpense, ledgerTotals, hbFund, isHbMovement } from './money-flow.js';
import { analyzeCategoryBudgets, budgetCategoryKey, budgetCategoryLabel, isBudgetEvent } from './category-budgets.js';

import { icon, E, N, formatVND, formatMonth, dateText, categoryIcon, btn, empty, heading, ledgerButton, categoryList, balanceEquation } from './ui-parts.js';
import { renderWellbeing, renderPlanHighlights } from './finance-views.js';
export { icon, fillIcons, escapeHtml, formatVND, formatMonth } from './ui-parts.js';
export { renderAnalysis, renderDebtSimulation } from './finance-views.js';

export function transactionRows(transactions, editable = false, inHbFund = false) {
  return transactions.map((t) => {
    const moneyIn = t.type === 'income' && !(inHbFund && kindOf(t) === 'hb-out');
    return `<tr><td><div class="transaction-title"><span class="category-icon ${t.group}">${icon(categoryIcon(t.category, t.group))}</span><div><strong>${E(t.note || t.category)}</strong><small>${E(t.category)}${t.isFixedBill ? ' · Hóa đơn' : ''}${isLivingExpense(t) && isBudgetEvent(t) ? ' · Khoản theo lần' : ''}${kindOf(t) !== 'regular' ? ` · ${FLOW_LABELS[kindOf(t)]}` : ''}</small></div></div></td><td><span class="badge ${t.group === 'wants' ? 'warning' : 'safe'}">${isHbMovement(t) ? 'Quỹ HB' : GROUP_LABELS[t.group]}</span></td><td class="muted">${dateText(t.date)}</td><td class="align-right money ${moneyIn ? 'amount-income' : 'amount-expense'}">${moneyIn ? '+' : '−'}${formatVND(t.amount)}</td>${editable ? `<td><div class="row-actions"><button class="icon-button" data-action="edit-transaction" data-id="${E(t.id)}" aria-label="Sửa ${E(t.note || t.category)}">${icon('edit')}</button><button class="icon-button delete" data-action="delete-transaction" data-id="${E(t.id)}" aria-label="Xóa ${E(t.note || t.category)}">${icon('trash')}</button></div></td>` : ''}</tr>`;
  }).join('');
}
function transactionTable(ts, editable = false, recent = false, inHbFund = false) {
  return `<div class="table-scroll ${recent ? 'recent-table' : ''}"><table><thead><tr><th>Nội dung</th><th>Nhóm</th><th>Ngày</th><th class="align-right">Số tiền</th>${editable ? '<th class="align-right">Thao tác</th>' : ''}</tr></thead><tbody>${transactionRows(ts, editable, inHbFund)}</tbody></table></div>`;
}
function prioritySteps(data, a, m) {
  const steps = [];
  const add = (title, text, button, symbol = 'check') => steps.push(`<article class="next-step"><span class="step-icon">${icon(symbol)}</span><div><h3>${title}</h3><p>${text}</p>${button}</div></article>`);
  if (!m.opening) add('Thêm tiền có sẵn đầu tháng', 'Điền tiền ngân hàng và tiền mặt để tính số còn dùng.', btn('Điền số dư đầu tháng', 'open-opening', 'secondary small'), 'wallet');
  if (m.unmatchedRefunds.length) add('Gắn tiền hoàn với khoản cọc', `${m.unmatchedRefunds.length} khoản tiền hoàn chưa có khoản cọc đi kèm.`, btn('Chọn khoản cọc', 'edit-transaction', 'secondary small', '', `data-id="${E(m.unmatchedRefunds[0].id)}"`), 'receipt');
  else if (m.review.length) add('Kiểm tra tiền cọc hoặc tiền hoàn', 'Tách khoản này để phần thu nhập và chi sinh hoạt dễ hiểu hơn.', btn('Xem khoản này', 'review-flow', 'secondary small', '', `data-id="${E(m.review[0].id)}"`), 'receipt');
  const bill = a.bills.filter((b) => !b.paid).sort((x, y) => x.dueDay - y.dueDay)[0];
  if (bill) add(E(bill.name), `Còn ${formatVND(bill.remaining)} · Hạn ngày ${Math.min(bill.dueDay, a.daysInMonth)}.`, btn('Ghi đã trả', 'pay-bill', 'secondary small', '', `data-id="${E(bill.id)}"`), 'calendar');
  if (m.debtDue > 0) { const debt = data.debts.find((d) => d.principal > 0 && d.minMonthlyPayment > sum(m.rows.filter((t) => kindOf(t) === 'debt' && t.flow.targetId === d.id).map((t) => t.amount))); if (debt) add('Dành tiền trả nợ tháng này', `Cần giữ lại ${formatVND(m.debtDue)} theo mức trả bạn đã đặt.`, btn('Ghi trả nợ', 'pay-debt', 'secondary small', '', `data-id="${E(debt.id)}"`), 'layers'); }
  const over = analyzeCategoryBudgets(data, a, m).find((row) => row.status === 'over');
  if (over) add(`Xem lại ${E(budgetCategoryLabel(over.category))}`, `Đã chi hơn mức tháng ${formatVND(-over.remaining)}.`, btn('Xem mức chi', 'open-analysis', 'secondary small', '', 'data-section="category-limits-section"'), 'bag');
  if (!steps.length && a.cutbacks.actions.length && a.income.yBase > 0) { const c = a.cutbacks.actions[0]; add(`Xem lại ${E(c.category)}`, `Gợi ý giảm khoảng ${formatVND(c.suggestedCut)} trong một tháng.`, btn('Xem gợi ý giảm chi', 'open-analysis', 'secondary small', '', 'data-section="cutbacks-section"'), 'bag'); }
  if (!steps.length) add('Tiếp tục ghi những khoản trong ngày', 'Số dư và phân tích sẽ đổi ngay khi bạn lưu.', btn('Ghi khoản mới', 'add-transaction', 'secondary small', 'plus'), 'sprout');
  return steps.slice(0, 3).join('');
}
function recentList(rows) {
  return `<div class="recent-list">${rows.map((t) => `<button class="recent-item" data-action="edit-transaction" data-id="${E(t.id)}"><span class="category-icon ${t.group}">${icon(categoryIcon(t.category, t.group))}</span><span class="recent-copy"><strong>${E(t.note || t.category)}</strong><small>${E(t.category)} · ${dateText(t.date)}</small></span><strong class="money ${t.type === 'income' ? 'amount-income' : ''}">${t.type === 'income' ? '+' : '−'}${formatVND(t.amount)}</strong></button>`).join('')}</div>`;
}
export function renderOverview(data, a, installDismissed) {
  const m = monthlyMoney(data, a), current = a.month === localDate().slice(0, 7);
  const recent = [...m.rows].sort((x, y) => y.date.localeCompare(x.date) || y.createdAt - x.createdAt).slice(0, 4);
  const outstanding = sum(m.deposits.map((d) => d.remaining));
  const hbBalance = hbFund(data.transactions, a.today).balance;
  const sample = data.transactions.some((t) => t.note === 'Thu nhập minh họa');
  return heading('Tiền của bạn, rõ từng ngày', `Một nơi để ghi, xem lại và biết mình cần làm gì.`, a) +
    (sample ? `<div class="banner">Đây là sổ minh họa. ${btn('Bắt đầu sổ của tôi', 'clear-data', 'ghost small')}</div>` : '') +
    (!data.transactions.length ? `<section class="panel welcome-panel"><div><h2>Mang sổ Excel của bạn vào đây</h2><p>Giữ tên khoản, danh mục và cách xem theo ngày như bạn đang ghi.</p></div><div class="welcome-actions">${btn('Nhập Excel', 'import-excel', 'primary', 'upload')}${btn('Ghi khoản đầu tiên', 'add-transaction', 'secondary', 'plus')}</div></section>` : '') +
    `<section class="money-cards" aria-label="Dòng tiền trong tháng">
      <article class="money-card"><span class="card-label">Dòng tiền trong tháng</span><strong class="big-money">${formatVND(m.net)}</strong><p>Vào ${formatVND(m.received)} · Ra ${formatVND(m.paid)}</p>${ledgerButton('Xem từng ngày', '', 'data-scope="cash"')}</article>
      <article class="money-card"><span class="card-label">Thực chi ròng</span><strong class="big-money">${formatVND(m.actualSpent)}</strong><p>Tiền ra trừ tiền vào theo từng dòng sổ</p></article>
      <article class="money-card balance-card"><span class="card-label">${current ? 'Tiền còn lại' : 'Tiền cuối tháng'}</span><strong class="big-money">${m.available === null ? 'Chưa có số dư' : formatVND(m.available)}</strong><p>${m.support === null ? 'Tiền đầu tháng cộng dòng tiền ròng' : 'Chu cấp + tiền mặt dư + dòng tiền trong sổ'}</p>${btn('Xem cách tính', 'show-balance', 'balance-link', '', 'aria-controls="balance-detail"')}</article>
    </section>
    <details id="balance-detail" class="panel balance-detail"><summary>Tiền còn lại được tính thế nào?</summary>${balanceEquation(m, 'money-equation')}<p class="helper-text">Tính từ các khoản đã ghi đến ${dateText(a.today)}. Quỹ để dành được theo dõi riêng.</p>${btn('Chỉnh tiền ban đầu', 'open-opening', 'secondary small')}${current && m.daily !== null ? `<p class="fine-print">Sau khi chừa ${formatVND(m.reserved)} cho hóa đơn và trả nợ, có thể tạm chia ${formatVND(m.daily)}/ngày cho ${a.safe.daysLeft} ngày còn lại.</p>` : ''}</details>
    ${renderWellbeing(data, a)}
    ${renderPlanHighlights(data, a, m)}
    <div class="overview-columns"><section class="panel next-panel"><div class="panel-header"><div><span class="eyebrow">BƯỚC TIẾP THEO</span><h2>${m.available !== null && m.available < m.reserved ? 'Giữ tiền cho các khoản cần trả' : 'Bạn có thể làm gì hôm nay?'}</h2></div>${icon('sparkles')}</div>${prioritySteps(data, a, m)}</section><section class="panel"><div class="panel-header"><div><h2>Chi nhiều ở đâu?</h2><p>Chạm vào danh mục để xem từng khoản.</p></div><a class="text-link" href="#analysis/cashflow">Xem phân tích</a></div>${categoryList(m, 3)}${m.deposited ? `<p class="compact-note">${formatVND(m.deposited)} tiền cọc được tách riêng bên dưới.</p>` : ''}</section></div>
    <div class="overview-columns"><section class="panel"><div class="panel-header"><div><h2>Vừa ghi gần đây</h2>${m.latest ? `<p>Ghi gần nhất ${dateText(m.latest)}</p>` : ''}</div>${ledgerButton('Mở sổ thu chi')}</div>${recent.length ? recentList(recent) : empty('Chưa có khoản nào trong tháng', 'Ghi một khoản hoặc nhập sổ Excel.', btn('Nhập Excel', 'import-excel', 'secondary', 'upload'))}</section><section class="panel separate-money"><div class="panel-header"><div><h2>Các khoản theo dõi riêng</h2><p>Không cộng vào tiền đang dùng.</p></div></div><button class="separate-row" data-action="open-planning" data-section="reserve-section"><span>${icon('shield')}Quỹ để dành</span><strong>${formatVND(data.profile.liquidSavings)}</strong></button><button class="separate-row" data-action="open-planning" data-section="hb-section"><span>${icon('shield')}Quỹ tiết kiệm HB</span><strong>${formatVND(hbBalance)}</strong></button><button class="separate-row" data-action="open-deposits"><span>${icon('receipt')}Cọc còn chờ hoàn</span><strong>${formatVND(outstanding)}</strong></button><button class="separate-row" data-action="open-planning" data-section="debts-section"><span>${icon('layers')}Nợ gốc hiện còn</span><strong>${formatVND(sum(data.debts.map((d) => d.principal)))}</strong></button></section></div>
    ${!installDismissed ? `<aside class="install-banner">${icon('laptop')}<div><strong>Mở nhanh trên laptop</strong><p>Cài ứng dụng và sao lưu sổ trong phần Cài đặt.</p></div>${btn('Cách cài', 'install', 'ghost small')}<button class="icon-button" data-action="dismiss-install" aria-label="Ẩn gợi ý cài đặt">${icon('close')}</button></aside>` : ''}`;
}

export function filteredTransactions(data, filters) {
  const date = filters.through && /^\d{4}-\d{2}-\d{2}$/.test(filters.through) ? new Date(`${filters.through}T12:00:00`) : dateForMonth(filters.month);
  const analysis = filters.billId || filters.scope === 'anomaly' ? analyzeFinance(data, date) : null;
  const sources = filters.billId ? new Set([...(analysis.bills.find((b) => b.id === filters.billId)?.payments || []).map((p) => p.id), ...data.transactions.filter((t) => t.flow?.billId === filters.billId).map((t) => t.id)]) : null;
  const anomalies = filters.scope === 'anomaly' ? new Set(analysis.anomalies.map((t) => t.id)) : null;
  const budgetScope = ['budget-routine', 'budget-event'].includes(filters.scope);
  const categoryMatches = budgetScope && filters.category
    ? (t) => budgetCategoryKey(t.category) === budgetCategoryKey(filters.category)
    : (t) => !filters.category || t.category === filters.category;
  const scopeMatch = (t) => {
    if (kindOf(t) === 'hb-in') return false;
    const everyday = isLivingExpense(t);
    if (budgetScope) return everyday && isBudgetEvent(t) === (filters.scope === 'budget-event');
    if (filters.scope === 'anomaly') return anomalies.has(t.id);
    if (filters.scope === 'contribution') return isContribution(t);
    if (filters.scope === 'cash') return true;
    if (filters.scope === 'earned') return kindOf(t) === 'regular' && t.type === 'income';
    if (filters.scope === 'operating') return everyday || (['regular', 'offset'].includes(kindOf(t)) && t.type === 'income');
    if (filters.scope === 'variable') return everyday && !t.isFixedBill;
    if (filters.scope === 'payday') return everyday && !t.isFixedBill && inPaydayWindow(Number(t.date.slice(8)), data.profile.paydayDay);
    if (filters.scope === 'everyday') return everyday;
    return !filters.scope;
  };
  return data.transactions.filter((t) =>
    (!sources || sources.has(t.id)) &&
    (!filters.month || filters.allMonths || t.date.startsWith(filters.month)) &&
    (!filters.from || t.date >= filters.from) && (!filters.through || t.date <= filters.through) &&
    scopeMatch(t) && (!filters.type || t.type === filters.type) &&
    (!filters.kind || (filters.kind === 'reserve' ? ['reserve-in', 'reserve-out'].includes(kindOf(t)) : kindOf(t) === filters.kind)) &&
    (!filters.target || t.flow?.targetId === filters.target) &&
    (!filters.group || t.group === filters.group) && categoryMatches(t) &&
    (!filters.search || `${t.note} ${t.category}`.toLocaleLowerCase('vi-VN').includes(filters.search.toLocaleLowerCase('vi-VN')))
  ).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
}
const ledgerScopeLabels = { cash: 'Dòng tiền đã ghi', everyday: 'Chi sinh hoạt', variable: 'Chi ngoài hóa đơn', payday: 'Chi trong kỳ nhận tiền', earned: 'Thu nhập mới', operating: 'Thu nhập mới và chi sinh hoạt', contribution: 'Để dành, rút quỹ và trả nợ', anomaly: 'Khoản chi được nhắc', 'budget-routine': 'Chi thường xuyên tính vào mức tháng', 'budget-event': 'Khoản theo lần' };
function ledgerContext(filters) {
  if (!(filters.category || filters.group || filters.search || filters.kind || filters.type || filters.allMonths || filters.billId || filters.scope || filters.from || filters.through)) return '';
  const labels = [];
  if (filters.from && filters.through) labels.push(`${dateText(filters.from)} – ${dateText(filters.through)}`);
  else if (filters.allMonths) labels.push('Mọi tháng');
  if (ledgerScopeLabels[filters.scope]) labels.push(ledgerScopeLabels[filters.scope]);
  const specific = filters.billName || filters.category || FLOW_LABELS[filters.kind] || (filters.kind === 'reserve' ? 'Chuyển quỹ' : GROUP_LABELS[filters.group]) || (filters.type === 'expense' ? 'Các khoản chi' : filters.type === 'income' ? 'Các khoản thu' : filters.search);
  if (specific) labels.push(specific);
  const view = isAnalysisView(filters.returnView) ? filters.returnView : 'cashflow';
  return `<div class="ledger-context"><span>Đang xem: ${E(labels.join(' · ') || 'Các khoản đã chọn')}</span>${btn('Bỏ lọc', 'clear-filters', 'ghost small')}<a class="text-link" href="#analysis/${view}">Về phân tích</a></div>`;
}
function renderOpeningBalance(data, month, today, editable = true) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month || '')) return '';
  const b = cashBalanceForMonth(data, month, today);
  if (!editable && !b.configured) return '';
  return `<section class="panel wallet-panel" id="opening-section"><div class="wallet-readout"><div><h2>Tiền còn lại trong tháng</h2><p class="helper-text">${b.configured ? `${b.support === null ? `Đầu tháng ${formatVND(b.opening)}` : `Chu cấp ${formatVND(b.support)} + Tiền mặt dư ${formatVND(b.cash)}`} + Tiền vào ${formatVND(b.income)} − Tiền ra ${formatVND(b.expense)}` : 'Thêm số tiền có sẵn đầu tháng để biết số dư sau thu chi.'}</p></div><strong class="wallet-amount money">${b.configured ? formatVND(b.available) : 'Chưa có số dư đầu tháng'}</strong></div>${editable ? `<details ${b.configured ? '' : 'open'}><summary>${b.configured ? 'Chỉnh tiền có sẵn đầu tháng' : 'Thêm tiền có sẵn đầu tháng'}</summary><form id="opening-balance-form" class="opening-balance-form"><input type="hidden" name="month" value="${E(month)}"><label>Tiền ngân hàng (₫)<input name="bank" type="number" min="0" max="9000000000000" step="1" value="${b.bank ?? 0}" required></label><label>Tiền mặt đầu tháng (₫)<input name="cash" type="number" min="0" max="9000000000000" step="1" value="${b.cash ?? 0}" required></label><label class="checkbox-label"><input type="checkbox" name="bankIsSupport" ${b.support !== null ? 'checked' : ''}>Tiền ngân hàng là tiền chu cấp ngoài sổ thu chi</label><button type="submit" class="button primary">Lưu tiền ban đầu</button></form></details>` : '<a class="text-link" href="#transactions">Xem sổ và số dư đầu tháng</a>'}<p class="fine-print">Số dư tính toàn bộ tháng đến ngày đang xem, không đổi khi lọc sổ. Quỹ để dành tính riêng.</p></section>`;
}
export function renderTransactions(data, a, filters, page, view = 'table') {
  const ts = filteredTransactions(data, filters), days = [...new Set(ts.map((t) => t.date))];
  const size = view === 'daily' ? 10 : 15, total = view === 'daily' ? days.length : ts.length;
  const pages = Math.max(1, Math.ceil(total / size)); page = Math.min(page, pages);
  const categories = [...new Set(data.transactions.filter((t) => !filters.group || t.group === filters.group).map((t) => t.category))].sort((a, b) => a.localeCompare(b, 'vi'));
  const through = filters.allMonths ? localDate() : a.today;
  const posted = ts.filter((t) => t.date <= through);
  const totals = ledgerTotals(posted);
  const averageActualSpent = totals.spendingDays ? totals.actualSpent / totals.spendingDays : null;
  const daily = days.slice((page - 1) * size, page * size).map((day) => {
    const records = ts.filter((t) => t.date === day), { received: inc, expense: out, net } = ledgerTotals(records);
    return `<details class="daily-ledger" open><summary><span><strong>${dateText(day)}</strong><small>${records.length} khoản</small></span><span class="daily-totals"><span>Vào <b class="amount-income">${formatVND(inc)}</b></span><span>Ra <b>${formatVND(out)}</b></span><span>Ròng trong ngày <b class="${inc >= out ? 'amount-income' : ''}">${formatVND(net)}</b></span></span></summary>${transactionTable(records, true)}</details>`;
  }).join('');
  const pageHeading = heading('Sổ thu chi', 'Ghi từng khoản, xem tổng từng ngày theo cách bạn vẫn quen.', a).replace('<div class="heading-actions">', `<div class="heading-actions">${btn('Nhập Excel', 'import-excel', 'secondary', 'upload')}`);
  return pageHeading + renderOpeningBalance(data, filters.month, a.today) + ledgerContext(filters) + `<section class="panel"><div class="ledger-view-tabs" role="group" aria-label="Cách xem sổ thu chi">${btn('Theo từng ngày', 'view-daily', view === 'daily' ? 'primary small' : 'secondary small', 'calendar')}${btn('Bảng tất cả khoản', 'view-table', view === 'table' ? 'primary small' : 'secondary small', 'grid')}</div><div class="filters"><label>Tháng<input type="month" id="filter-month" value="${E(filters.month)}"></label><label>Nhóm<select id="filter-group"><option value="">Tất cả nhóm</option>${Object.entries(GROUP_LABELS).map(([k, v]) => `<option value="${k}" ${filters.group === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label><label>Danh mục<select id="filter-category"><option value="">Tất cả danh mục</option>${categories.map((c) => `<option value="${E(c)}" ${filters.category === c ? 'selected' : ''}>${E(c)}</option>`).join('')}</select></label><label>Tìm giao dịch<input type="search" id="filter-search" value="${E(filters.search)}" placeholder="Tìm tên khoản, danh mục…" maxlength="1000"></label></div>
    ${filters.billId || filters.from ? '' : `<label class="checkbox-label all-months-toggle"><input id="filter-all-months" type="checkbox" ${filters.allMonths ? 'checked' : ''}>Xem mọi tháng</label>`}<div id="ledger-results"><div class="transactions-summary"><div><span>Tiền vào</span><strong class="amount-income">${formatVND(totals.received)}</strong></div><div><span>Tiền ra</span><strong>${formatVND(totals.expense)}</strong></div><div><span>Thực chi ròng</span><strong>${formatVND(totals.actualSpent)}</strong></div><div><span>Chi ròng trung bình/ngày có chi</span><strong>${averageActualSpent === null ? '—' : formatVND(averageActualSpent)}</strong></div></div><p class="helper-text ledger-summary-note">${posted.length} giao dịch · ${totals.spendingDays} ngày có tiền ra. Tổng theo bộ lọc đến ${dateText(through)}.</p>
    ${ts.length ? view === 'daily' ? daily : transactionTable(ts.slice((page - 1) * size, page * size), true) : empty('Chưa tìm thấy giao dịch', 'Thêm khoản mới, nhập tệp Excel hoặc đổi bộ lọc để xem lại giao dịch.', btn('Nhập Excel', 'import-excel', 'secondary', 'upload'))}
    <div class="pagination"><span>${total ? `${(page - 1) * size + 1}–${Math.min(page * size, total)} / ${total} ${view === 'daily' ? 'ngày' : 'giao dịch'}` : '0 giao dịch'}</span><div class="pagination-controls">${btn('Trước', 'prev-page', 'secondary small', '', page <= 1 ? 'disabled' : '')}<span class="month-pill">${page} / ${pages}</span>${btn('Sau', 'next-page', 'secondary small', '', page >= pages ? 'disabled' : '')}</div></div><p class="fine-print">Tổng ở trên theo bộ lọc đang chọn. Tiền cọc, tiền hoàn và chuyển quỹ vẫn xuất hiện đúng ngày; được tách riêng khi phân tích sinh hoạt. Khoản ghi ở ngày tương lai chưa cộng vào số dư hiện tại.</p></div></section>`;
}

function renderHbFund(transactions, today) {
  const { rows, balance, saved, transferred } = hbFund(transactions, today);
  rows.sort((left, right) => right.date.localeCompare(left.date) || right.createdAt - left.createdAt);
  return `<section class="panel" id="hb-section">
    <div class="panel-header"><div><h2>Quỹ tiết kiệm HB</h2><p>Dành riêng cho các khoản muốn giữ lại từ HB.</p></div>${icon('shield')}</div>
    <strong class="reserve-amount money">${formatVND(balance)}</strong>
    <p class="helper-text">Đã gửi ${formatVND(saved)} · Đã chuyển sang tiền chi tiêu ${formatVND(transferred)}</p>
    <div class="fund-actions">${btn('Ghi khoản HB', 'hb-in', 'primary small')}${balance > 0 ? btn('Chuyển sang tiền chi tiêu', 'hb-out', 'secondary small') : ''}</div>
    ${rows.length ? `<details><summary>Lịch sử quỹ HB (${rows.length})</summary>${transactionTable(rows, true, false, true)}</details>` : ''}
  </section>`;
}

export function renderPlanning(data, a, extraPayment) {
  const debts = [...data.debts].sort((x, y) => y.apr - x.apr || x.principal - y.principal);
  return heading('Khoản cần lo', 'Hóa đơn, nợ và quỹ để dành đều nối với sổ thu chi.', a, false) +
    `<div class="planning-grid"><div class="stack"><section class="panel" id="bills-section"><div class="panel-header"><div><h2>Hóa đơn mỗi tháng</h2><p>Còn ${formatVND(a.unpaidFixedBills)} chưa ghi đã trả</p></div>${btn('Thêm', 'add-bill', 'secondary small', 'plus')}</div>${data.recurring_bills.length ? [...data.recurring_bills].sort((x, y) => x.dueDay - y.dueDay).map((b) => { const status = a.bills.find((x) => x.id === b.id); return `<article class="bill-row"><div class="record-info"><h3>${E(b.name)}</h3><p>Ngày ${Math.min(b.dueDay, a.daysInMonth)} · ${!b.active ? 'Tạm dừng' : status?.paid ? 'Đã trả tháng này' : `Còn ${formatVND(status?.remaining ?? b.amount)}`}</p></div><div class="record-actions">${b.active && !status?.paid ? btn('Ghi đã trả', 'pay-bill', 'secondary small', '', `data-id="${E(b.id)}"`) : ''}${b.active && !status?.paid ? btn('Dùng khoản đã ghi', 'link-bill-payment', 'ghost small', '', `data-id="${E(b.id)}"`) : ''}${ledgerButton('Xem sổ', '', `data-bill-id="${E(b.id)}" data-bill-name="${E(b.name)}"`, 'ghost small')}<button class="icon-button" data-action="edit-bill" data-id="${E(b.id)}" aria-label="Sửa hóa đơn ${E(b.name)}">${icon('edit')}</button><button class="icon-button delete" data-action="delete-bill" data-id="${E(b.id)}" aria-label="Xóa hóa đơn ${E(b.name)}">${icon('trash')}</button></div></article>`; }).join('') : '<p class="helper-text">Thêm tiền trọ, mạng hoặc khoản trả đều đặn để ứng dụng giữ lại tiền trước.</p>'}<p class="fine-print">“Ghi đã trả” thêm khoản chi mới. Nếu đã ghi hoặc đã nhập Excel, chọn “Dùng khoản đã ghi” để không trừ tiền hai lần.</p></section>
    <section class="panel" id="debts-section"><div class="panel-header"><div><h2>Nợ còn lại</h2><p>Ghi cả tiền trả gốc và lãi trong cùng một lần.</p></div>${btn('Thêm nợ', 'add-debt', 'secondary small', 'plus')}</div>${debts.length ? debts.map((d) => `<article class="debt-row"><div class="record-info"><h3>${E(d.name)}</h3><p>${N(d.apr, 2)}%/năm · Mỗi tháng ${formatVND(d.minMonthlyPayment)}</p><strong class="money">${formatVND(d.principal)}</strong></div><div class="record-actions">${d.principal > 0 ? btn('Ghi trả nợ', 'pay-debt', 'secondary small', '', `data-id="${E(d.id)}"`) : '<span class="badge safe">Đã hết nợ</span>'}${btn('Xem lần trả', 'open-ledger', 'ghost small', '', `data-all-months="true" data-kind="debt" data-target="${E(d.id)}"`)}<button class="icon-button" data-action="edit-debt" data-id="${E(d.id)}" aria-label="Sửa khoản nợ ${E(d.name)}">${icon('edit')}</button><button class="icon-button delete" data-action="delete-debt" data-id="${E(d.id)}" aria-label="Xóa khoản nợ ${E(d.name)}">${icon('trash')}</button></div></article>`).join('') : '<p class="helper-text">Nếu có khoản vay, điền số nợ thực tế và mức trả mỗi tháng.</p>'}<p class="fine-print">Ghi trả nợ sẽ thêm khoản chi và giảm nợ đúng phần gốc bạn nhập. Sửa hoặc xóa lần trả sẽ tính lại số nợ.</p></section></div>
    <div class="stack">${renderHbFund(data.transactions, a.today)}<section class="panel" id="reserve-section"><div class="panel-header"><div><h2>Quỹ để dành</h2><p>Tách khỏi tiền tiêu hằng ngày.</p></div>${icon('shield')}</div><strong class="reserve-amount money">${formatVND(data.profile.liquidSavings)}</strong><div class="fund-actions">${btn('Chuyển vào quỹ', 'reserve-in', 'primary small')}${btn('Rút từ quỹ', 'reserve-out', 'secondary small')}${btn('Xem lịch sử', 'open-ledger', 'ghost small', '', 'data-kind="reserve" data-all-months="true"')}</div><p class="helper-text">Mỗi lần chuyển quỹ được ghi vào sổ và cập nhật số dư cùng lúc.</p><details><summary>Đối chiếu số dư và cài đặt</summary><form id="profile-form" class="profile-form"><label>Số dư quỹ thực tế (₫)<input name="liquidSavings" type="number" min="0" max="9000000000000" step="1" value="${data.profile.liquidSavings}" required></label><p class="fine-print">Chỉ đối chiếu khi bắt đầu hoặc cần sửa số dư. Chuyển tiền hằng ngày dùng hai nút phía trên.</p><div class="form-grid"><label>Ngày nhận lương<input name="paydayDay" type="number" min="1" max="31" value="${data.profile.paydayDay}" required></label><label>Thu nhập<select name="incomeModeOverride"><option value="AUTO" ${data.profile.incomeModeOverride === 'AUTO' ? 'selected' : ''}>Để ứng dụng xem</option><option value="STABLE" ${data.profile.incomeModeOverride === 'STABLE' ? 'selected' : ''}>Đều hằng tháng</option><option value="IRREGULAR" ${data.profile.incomeModeOverride === 'IRREGULAR' ? 'selected' : ''}>Không đều</option></select></label></div><button class="button primary" type="submit">Lưu đối chiếu</button></form></details></section>
    <section class="panel" id="debt-simulation-section"><div class="panel-header"><h2>Thử trả nợ nhanh hơn</h2>${icon('target')}</div><div class="method-content"><label>Có thể trả thêm mỗi tháng (₫)<input type="number" id="extra-payment" min="0" max="9000000000000" step="50000" value="${extraPayment}"></label><div id="debt-simulation"></div><p class="fine-print">Ước tính theo lãi suất đã nhập, chưa tính phí hoặc thay đổi lãi thực tế.</p></div></section></div></div>`;
}
export function renderSettings(data, a, storage) {
  return heading('Giữ dữ liệu, giữ sự an tâm.', 'Một vài cài đặt nhỏ để góc tài chính luôn thuộc về bạn.', a, false) +
  `<div class="settings-grid"><section class="panel settings-card"><div class="panel-header"><h2>Nhập sổ Excel của bạn</h2>${icon('upload')}</div><p>Đọc tệp .xlsx, .xls hoặc .csv ngay trên laptop. Tự nhận ngày gộp, tiền âm/dương và danh mục; xem trước rồi mới lưu, có kiểm tra khoản trùng.</p>${btn('Chọn tệp Excel', 'import-excel', 'primary', 'upload')}<p class="fine-print">Giữ nguyên tên danh mục bạn đang dùng. Các ô tổng ngày và số dư riêng không được nhập lại thành giao dịch.</p></section><section class="panel settings-card"><div class="panel-header"><h2>Sao lưu & Khôi phục</h2>${icon('download')}</div><p>Tải một bản JSON để giữ đầy đủ giao dịch, hóa đơn, nợ và cài đặt. Dùng tệp này để chuyển dữ liệu sang trình duyệt hoặc máy khác.</p>${btn('Sao lưu dữ liệu', 'backup', 'primary', 'download')}${btn('Khôi phục từ JSON', 'restore', 'secondary', 'upload')}<div class="setting-row"><div><strong>Bản sao lưu gần nhất</strong><small>${data.profile.lastBackupAt ? E(new Date(data.profile.lastBackupAt).toLocaleString('vi-VN')) : 'Bạn chưa tạo bản sao lưu nào.'}</small></div>${icon('clock')}</div><p class="fine-print">Khôi phục sẽ thay thế dữ liệu hiện có sau khi tệp được kiểm tra. Tệp sao lưu nằm trong thư mục tải xuống trên máy bạn.</p></section>
  <section class="panel settings-card"><div class="panel-header"><h2>Báo cáo cho bảng tính</h2>${icon('receipt')}</div><p>Xuất toàn bộ lịch sử thu chi sang CSV, mở được trong Excel và Google Sheets, giữ nguyên tiếng Việt có dấu.</p>${btn('Xuất báo cáo Excel (CSV)', 'export-csv', 'secondary', 'download')}<div class="setting-row"><div><strong>${data.transactions.length} giao dịch đang được lưu</strong><small>Số tiền là đồng Việt Nam, không có phần thập phân.</small></div><span class="badge">UTF-8</span></div></section>
  <section class="panel settings-card"><div class="panel-header"><h2>Nơi lưu dữ liệu</h2>${icon('shield')}</div><p>Dữ liệu được lưu trong trình duyệt trên laptop này. Đổi trình duyệt, đổi địa chỉ web hoặc xóa dữ liệu trang sẽ tạo một sổ riêng.</p><div class="setting-row"><div><strong>${storage.mode === 'indexeddb' ? 'Đã kết nối bộ nhớ trên máy' : 'Đang dùng bộ nhớ tạm'}</strong><small>${storage.mode === 'indexeddb' ? 'Dữ liệu còn sau khi đóng và mở lại trang.' : 'Hãy sao lưu trước khi đóng thẻ trình duyệt.'}</small></div><span class="badge ${storage.mode === 'indexeddb' ? 'safe' : 'danger'}">${storage.mode === 'indexeddb' ? 'Đã lưu' : 'Tạm thời'}</span></div><div class="setting-row"><div><strong>Lưu trữ bền vững</strong><small>${storage.persistent ? 'Trình duyệt đã cho phép bảo vệ dữ liệu khỏi dọn tự động.' : 'Trình duyệt chưa cấp quyền. Sao lưu thường xuyên vẫn rất cần thiết.'}</small></div>${btn('Kiểm tra', 'persist', 'secondary small')}</div><p class="fine-print">Cho phép lưu bền vững không bảo vệ trước việc bạn xóa dữ liệu trang. Trên Safari, dữ liệu có thể bị dọn sau một thời gian không dùng; cài ứng dụng và giữ một bản JSON sẽ giúp an tâm hơn.</p></section>
  <section class="panel settings-card"><div class="panel-header"><h2>Giao diện & Cách mở</h2>${icon('sun')}</div><div class="setting-row"><div><strong>Giao diện tối</strong><small>Dịu mắt hơn khi xem chi tiêu buổi tối.</small></div><button class="switch" data-action="theme" role="switch" aria-label="Giao diện tối" aria-checked="${data.profile.theme === 'dark'}"><span></span></button></div><div class="setting-row"><div><strong>Mở nhanh trên laptop</strong><small>Cài như một ứng dụng và ghim lên thanh tác vụ.</small></div>${btn('Cách cài', 'install', 'secondary small')}</div><p class="fine-print">Ứng dụng dùng được ngoại tuyến sau khi đã mở và tải đủ các tệp cần thiết ít nhất một lần.</p></section>
  <section class="panel settings-card"><div class="panel-header"><h2>Khám phá bằng dữ liệu mẫu</h2>${icon('sprout')}</div><p>Bộ dữ liệu minh họa tại Việt Nam có 6 tháng lịch sử và tháng hiện tại: thu nhập, hóa đơn, chi hằng ngày, khoản bất thường và nợ thẻ tín dụng lãi 24%/năm.</p>${btn('Nạp dữ liệu mẫu 6 tháng', 'seed-data', 'secondary', 'sparkles')}<p class="fine-print">Dữ liệu mẫu sẽ thay thế sổ hiện có sau khi bạn xác nhận. Các số liệu chỉ để trải nghiệm tính năng.</p></section>
  <section class="panel settings-card danger-zone"><div class="panel-header"><h2>Xóa sổ và bắt đầu lại</h2>${icon('trash')}</div><p>Xóa toàn bộ giao dịch, hóa đơn, khoản nợ và cài đặt trong trình duyệt này. Hãy lưu một bản sao trước nếu vẫn cần dữ liệu.</p>${btn('Xóa toàn bộ dữ liệu', 'clear-data', 'secondary', 'trash')}</section></div>`;
}

export function categoryOptions(group, selected = '', extra = []) {
  return [...new Set([...(CATEGORIES[group] || []), ...extra, ...(selected ? [selected] : [])])].map((c) => `<option value="${E(c)}" ${c === selected ? 'selected' : ''}>${E(c)}</option>`).join('');
}
