// ===== STATE =====
// Structure:
// {
//   months: [ { id: "06/25", label: "06/25", rollover: 0, transactions: [...] } ],
//   regularPayments: [...],
//   activeMonthId: "06/25"
// }

const STORAGE_KEY = 'mon_data';
const LOCK_PASSWORD = 'SINGH';

let data = loadData();
let isLocked = true; // Always start locked

function loadData() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    const parsed = JSON.parse(saved);
    // Migrate: ensure all months have paidRegularIds
    parsed.months.forEach(m => {
      if (!m.paidRegularIds) m.paidRegularIds = [];
      if (!m.loanBalances) m.loanBalances = {};
    });
    // Migrate: ensure loans array exists
    if (!parsed.loans) parsed.loans = [];
    return parsed;
  }

  // First time — create current month
  const now = new Date();
  const id = monthId(now.getMonth(), now.getFullYear());
  return {
    months: [{ id, label: id, rollover: 0, transactions: [], paidRegularIds: [] }],
    regularPayments: [],
    activeMonthId: id
  };
}

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

// ===== HELPERS =====
function monthId(month, year) {
  // month is 0-indexed, year is full year
  const mm = String(month + 1).padStart(2, '0');
  const yy = String(year).slice(-2);
  return mm + '/' + yy;
}

function parseMonthId(id) {
  const [mm, yy] = id.split('/');
  return { month: parseInt(mm, 10) - 1, year: 2000 + parseInt(yy, 10) };
}

function monthIdToSortKey(id) {
  const { month, year } = parseMonthId(id);
  return year * 12 + month;
}

function getActiveMonth() {
  return data.months.find(m => m.id === data.activeMonthId);
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function todayString() {
  return new Date().toISOString().split('T')[0];
}

function formatCurrency(amount) {
  const sign = amount < 0 ? '-£' : '£';
  return sign + Math.abs(amount).toFixed(2);
}

function formatDate(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function ordinalDay(day) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = day % 100;
  return day + (s[(v - 20) % 10] || s[v] || s[0]);
}

// ===== CALCULATIONS =====
function getMonthTotals(month) {
  let income = 0;
  let spent = 0;

  month.transactions.forEach(tx => {
    if (tx.type === 'income') {
      income += tx.amount;
    } else {
      spent += tx.amount;
    }
  });

  const balance = month.rollover + income - spent;
  const stillToGoOut = getStillToGoOut(month);
  const leftToSpend = balance - stillToGoOut;

  return { rollover: month.rollover, income, spent, balance, stillToGoOut, leftToSpend };
}

function getStillToGoOut(month) {
  // Check which regular payments have been marked as paid for this month
  const paidIds = month.paidRegularIds || [];

  let remaining = 0;
  data.regularPayments.forEach(rp => {
    if (!paidIds.includes(rp.id)) {
      remaining += rp.amount;
    }
  });

  return remaining;
}

function getClosingBalance(month) {
  const totals = getMonthTotals(month);
  // Roll over what was left to spend (balance minus what's still to go out)
  return totals.leftToSpend;
}

// ===== RENDER MONTH TABS =====
function renderMonthTabs() {
  const container = document.getElementById('month-tabs-list');

  // Sort months chronologically
  const sorted = [...data.months].sort((a, b) => monthIdToSortKey(a.id) - monthIdToSortKey(b.id));

  let html = '';
  sorted.forEach(m => {
    const activeClass = m.id === data.activeMonthId ? 'month-tab active' : 'month-tab';
    html += `<button class="${activeClass}" data-month="${m.id}">${m.label}</button>`;
  });

  container.innerHTML = html;

  // Attach click handlers
  container.querySelectorAll('.month-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      data.activeMonthId = btn.dataset.month;
      save();
      renderAll();
    });
  });
}

// ===== RENDER BALANCE =====
function renderBalance() {
  const month = getActiveMonth();
  if (!month) return;

  const totals = getMonthTotals(month);
  document.getElementById('rollover-amount').textContent = formatCurrency(totals.rollover);
  document.getElementById('income-amount').textContent = formatCurrency(totals.income);
  document.getElementById('spent-amount').textContent = formatCurrency(totals.spent);
  document.getElementById('balance-amount').textContent = formatCurrency(totals.balance);
  document.getElementById('pending-amount').textContent = formatCurrency(totals.stillToGoOut);
  document.getElementById('spendable-amount').textContent = formatCurrency(totals.leftToSpend);
}

// ===== EDITABLE STARTING BALANCE =====
function initEditableRollover() {
  const display = document.getElementById('rollover-amount');
  const input = document.getElementById('rollover-input');

  display.addEventListener('click', startEditRollover);
  display.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') startEditRollover();
  });

  input.addEventListener('blur', commitRollover);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
    if (e.key === 'Escape') { cancelRollover(); }
  });
}

function startEditRollover() {
  const month = getActiveMonth();
  if (!month) return;

  const display = document.getElementById('rollover-amount');
  const input = document.getElementById('rollover-input');

  input.value = month.rollover.toFixed(2);
  display.classList.add('hidden');
  input.classList.remove('hidden');
  input.focus();
  input.select();
}

function commitRollover() {
  const month = getActiveMonth();
  if (!month) return;

  const display = document.getElementById('rollover-amount');
  const input = document.getElementById('rollover-input');

  const val = parseFloat(input.value);
  if (!isNaN(val)) {
    month.rollover = Math.round(val * 100) / 100;
    save();
  }

  input.classList.add('hidden');
  display.classList.remove('hidden');
  renderBalance();
}

function cancelRollover() {
  const display = document.getElementById('rollover-amount');
  const input = document.getElementById('rollover-input');
  input.classList.add('hidden');
  display.classList.remove('hidden');
}

// ===== RENDER TRANSACTIONS =====
function renderTransactions() {
  const month = getActiveMonth();
  const container = document.getElementById('transactions-container');

  if (!month || month.transactions.length === 0) {
    container.innerHTML = '<p class="empty-state">No transactions this month.</p>';
    return;
  }

  const sorted = [...month.transactions].sort((a, b) => {
    const dateCompare = new Date(b.date) - new Date(a.date);
    if (dateCompare !== 0) return dateCompare;
    return b.createdAt - a.createdAt;
  });

  let html = '';
  sorted.forEach(tx => {
    const isIncome = tx.type === 'income';
    const amountClass = isIncome ? 'tx-amount--income' : 'tx-amount--expense';
    const prefix = isIncome ? '+' : '-';
    const badgeClass = isIncome ? 'tx-badge--income' : 'tx-badge--expense';
    const freqLabel = tx.frequency === 'regular' ? '🔁 Regular' : 'One-off';

    html += `
      <div class="tx-item">
        <div class="tx-left">
          <span class="tx-description">${escapeHtml(tx.description)}</span>
          <span class="tx-meta">
            <span class="tx-badge ${badgeClass}">${tx.type}</span>
            <span class="tx-frequency">${freqLabel}</span>
            <span>${formatDate(tx.date)}</span>
          </span>
        </div>
        <div class="tx-right">
          <span class="tx-amount ${amountClass}">${prefix}£${tx.amount.toFixed(2)}</span>
          <button class="btn-delete" onclick="deleteTransaction('${tx.id}')" aria-label="Delete transaction">×</button>
        </div>
      </div>
    `;
  });

  container.innerHTML = html;
}

// ===== RENDER REGULAR PAYMENTS =====
let editingRpId = null; // Track which regular payment is being edited

function renderRegularPayments() {
  const container = document.getElementById('regular-container');
  const summary = document.getElementById('regular-summary');

  if (data.regularPayments.length === 0) {
    container.innerHTML = '<p class="empty-state">No regular payments set up yet.</p>';
    summary.classList.add('hidden');
    return;
  }

  const month = getActiveMonth();
  const paidIds = month.paidRegularIds || [];

  const sorted = [...data.regularPayments].sort((a, b) => {
    // Manual payments first
    if (a.manual && !b.manual) return -1;
    if (!a.manual && b.manual) return 1;
    // Then by day
    return a.day - b.day;
  });

  let totalMonthly = 0;
  let paidSoFar = 0;

  let html = '';
  sorted.forEach(rp => {
    totalMonthly += rp.amount;

    const paid = paidIds.includes(rp.id);

    if (paid) paidSoFar += rp.amount;

    const badgeClass = paid ? 'rp-paid-badge--yes' : 'rp-paid-badge--no';
    const badgeText = paid ? 'Paid' : 'Pending';

    if (editingRpId === rp.id) {
      // Render inline edit form
      html += `
        <div class="rp-edit-form" data-rp-id="${rp.id}">
          <div class="form-group form-group--name">
            <label>Name</label>
            <input type="text" class="rp-edit-name" value="${escapeHtml(rp.name)}" />
          </div>
          <div class="form-group form-group--amount">
            <label>Amount</label>
            <input type="number" class="rp-edit-amount" step="0.01" min="0.01" value="${rp.amount.toFixed(2)}" />
          </div>
          <div class="form-group form-group--day">
            <label>Day</label>
            <input type="number" class="rp-edit-day" min="1" max="31" value="${rp.day}" />
          </div>
          <div class="form-group form-group--checkbox">
            <label>
              <input type="checkbox" class="rp-edit-manual" ${rp.manual ? 'checked' : ''} />
              Manual
            </label>
          </div>
          <div class="rp-edit-actions">
            <button type="button" class="btn-save-edit" onclick="saveRegularPaymentEdit('${rp.id}')">Save</button>
            <button type="button" class="btn-cancel-edit" onclick="cancelRegularPaymentEdit()">Cancel</button>
          </div>
        </div>
      `;
    } else {
      const methodBadge = rp.manual
        ? '<span class="rp-method-badge rp-method-badge--manual">Manual</span>'
        : '<span class="rp-method-badge rp-method-badge--dd">DD</span>';

      html += `
        <div class="rp-item">
          <div class="rp-left">
            <span class="rp-name">${escapeHtml(rp.name)}</span>
            <span class="rp-day">${ordinalDay(rp.day)} of each month ${methodBadge}</span>
          </div>
          <div class="rp-right">
            <span class="rp-paid-badge ${badgeClass}">${badgeText}</span>
            <span class="rp-amount">£${rp.amount.toFixed(2)}</span>
            <button class="btn-edit" onclick="editRegularPayment('${rp.id}')" aria-label="Edit regular payment">✏️</button>
            <button class="btn-delete" onclick="deleteRegularPayment('${rp.id}')" aria-label="Delete regular payment">×</button>
          </div>
        </div>
      `;
    }
  });

  container.innerHTML = html;

  const remaining = totalMonthly - paidSoFar;
  document.getElementById('rp-total').textContent = '£' + totalMonthly.toFixed(2);
  document.getElementById('rp-paid').textContent = '£' + paidSoFar.toFixed(2);
  document.getElementById('rp-remaining').textContent = '£' + remaining.toFixed(2);
  summary.classList.remove('hidden');
}

// ===== EDIT REGULAR PAYMENT =====
function editRegularPayment(id) {
  editingRpId = id;
  renderRegularPayments();
}

function cancelRegularPaymentEdit() {
  editingRpId = null;
  renderRegularPayments();
}

function saveRegularPaymentEdit(id) {
  const container = document.querySelector(`.rp-edit-form[data-rp-id="${id}"]`);
  if (!container) return;

  const name = container.querySelector('.rp-edit-name').value.trim();
  const amount = parseFloat(container.querySelector('.rp-edit-amount').value);
  const day = parseInt(container.querySelector('.rp-edit-day').value, 10);
  const manual = container.querySelector('.rp-edit-manual').checked;

  if (!name || isNaN(amount) || amount <= 0 || isNaN(day) || day < 1 || day > 31) return;

  const rp = data.regularPayments.find(r => r.id === id);
  if (!rp) return;

  rp.name = name;
  rp.amount = Math.round(amount * 100) / 100;
  rp.day = day;
  rp.manual = manual;

  editingRpId = null;
  save();
  renderAll();
}

// ===== QUICK ADD FROM REGULAR PAYMENTS =====
function renderQuickAdd() {
  const section = document.getElementById('quick-add-section');
  const select = document.getElementById('quick-add-select');

  const month = getActiveMonth();
  const paidIds = month ? (month.paidRegularIds || []) : [];

  // Only show regular payments that haven't been paid this month
  const unpaid = data.regularPayments.filter(rp => !paidIds.includes(rp.id));

  if (unpaid.length === 0) {
    section.classList.add('hidden');
    return;
  }

  section.classList.remove('hidden');

  // Sort: manual payments first, then alphabetical within each group
  const sorted = [...unpaid].sort((a, b) => {
    if (a.manual && !b.manual) return -1;
    if (!a.manual && b.manual) return 1;
    return a.name.localeCompare(b.name);
  });

  let html = '<option value="">— Select a regular payment —</option>';
  sorted.forEach(rp => {
    const tag = rp.manual ? ' ⚠️ Manual' : '';
    html += `<option value="${rp.id}">${escapeHtml(rp.name)} — £${rp.amount.toFixed(2)}${tag}</option>`;
  });
  select.innerHTML = html;
}

function quickAddTransaction() {
  const select = document.getElementById('quick-add-select');
  const rpId = select.value;
  if (!rpId) return;

  const rp = data.regularPayments.find(r => r.id === rpId);
  if (!rp) return;

  const month = getActiveMonth();
  if (!month) return;

  month.transactions.push({
    id: generateId(),
    description: rp.name,
    amount: rp.amount,
    type: 'expense',
    frequency: 'regular',
    date: todayString(),
    createdAt: Date.now(),
    regularPaymentId: rp.id
  });

  // Mark as paid for this month
  if (!month.paidRegularIds) month.paidRegularIds = [];
  if (!month.paidRegularIds.includes(rp.id)) {
    month.paidRegularIds.push(rp.id);
  }

  save();
  select.value = '';
  renderAll();
}

// ===== ADD TRANSACTION =====
function addTransaction(e) {
  e.preventDefault();

  const month = getActiveMonth();
  if (!month) return;

  const description = document.getElementById('tx-description').value.trim();
  const amount = parseFloat(document.getElementById('tx-amount').value);
  const type = document.getElementById('tx-type').value;
  const frequency = document.getElementById('tx-frequency').value;
  const date = document.getElementById('tx-date').value;

  if (!description || isNaN(amount) || amount <= 0 || !date) return;

  // Check if this matches a regular payment (by name, case-insensitive)
  let regularPaymentId = null;
  if (frequency === 'regular' && type === 'expense') {
    const match = data.regularPayments.find(rp =>
      rp.name.toLowerCase() === description.toLowerCase()
    );
    if (match) {
      regularPaymentId = match.id;
      if (!month.paidRegularIds) month.paidRegularIds = [];
      if (!month.paidRegularIds.includes(match.id)) {
        month.paidRegularIds.push(match.id);
      }
    }
  }

  month.transactions.push({
    id: generateId(),
    description,
    amount,
    type,
    frequency,
    date,
    createdAt: Date.now(),
    regularPaymentId
  });

  save();
  renderAll();
  e.target.reset();
  document.getElementById('tx-date').value = todayString();
}

// ===== DELETE TRANSACTION =====
function deleteTransaction(id) {
  const month = getActiveMonth();
  if (!month) return;

  // If this transaction was linked to a regular payment, unmark it as paid
  const tx = month.transactions.find(t => t.id === id);
  if (tx && tx.regularPaymentId && month.paidRegularIds) {
    month.paidRegularIds = month.paidRegularIds.filter(rpId => rpId !== tx.regularPaymentId);
  }

  month.transactions = month.transactions.filter(tx => tx.id !== id);
  save();
  renderAll();
}

// ===== ADD REGULAR PAYMENT =====
function addRegularPayment(e) {
  e.preventDefault();

  const name = document.getElementById('rp-name').value.trim();
  const amount = parseFloat(document.getElementById('rp-amount').value);
  const day = parseInt(document.getElementById('rp-day').value, 10);
  const manual = document.getElementById('rp-manual').checked;

  if (!name || isNaN(amount) || amount <= 0 || isNaN(day) || day < 1 || day > 31) return;

  data.regularPayments.push({
    id: generateId(),
    name,
    amount,
    day,
    manual
  });

  save();
  renderAll();
  e.target.reset();
}

// ===== DELETE REGULAR PAYMENT =====
function deleteRegularPayment(id) {
  data.regularPayments = data.regularPayments.filter(rp => rp.id !== id);
  save();
  renderAll();
}

// ===== LOANS =====
function renderLoanForm() {
  const select = document.getElementById('loan-linked-rp');
  let html = '<option value="">— None —</option>';
  data.regularPayments.forEach(rp => {
    html += `<option value="${rp.id}">${escapeHtml(rp.name)} — £${rp.amount.toFixed(2)}</option>`;
  });
  select.innerHTML = html;
}

function addLoan(e) {
  e.preventDefault();

  const company = document.getElementById('loan-company').value.trim();
  const totalAmount = parseFloat(document.getElementById('loan-total-amount').value);
  const linkedRpId = document.getElementById('loan-linked-rp').value || null;

  if (!company || isNaN(totalAmount) || totalAmount <= 0) return;

  if (!data.loans) data.loans = [];

  data.loans.push({
    id: generateId(),
    company,
    totalAmount: Math.round(totalAmount * 100) / 100,
    paidAmount: 0,
    linkedRpId,
    createdAt: Date.now()
  });

  save();
  renderAll();
  e.target.reset();
}

function deleteLoan(id) {
  if (!data.loans) return;
  data.loans = data.loans.filter(l => l.id !== id);
  save();
  renderAll();
}

function getLoanPaidAmount(loan) {
  // No longer used for display — kept for backwards compat
  return 0;
}

function getLoanBalanceForMonth(loan, month) {
  // Each month stores its own loan balances
  if (!month.loanBalances) month.loanBalances = {};
  if (month.loanBalances[loan.id] !== undefined) {
    return month.loanBalances[loan.id];
  }
  // If not set yet, use the loan's total amount (first month)
  return loan.totalAmount;
}

function setLoanBalanceForMonth(loanId, monthObj, balance) {
  if (!monthObj.loanBalances) monthObj.loanBalances = {};
  monthObj.loanBalances[loanId] = Math.round(balance * 100) / 100;
}

function renderLoans() {
  const container = document.getElementById('loans-container');
  const month = getActiveMonth();

  if (!data.loans || data.loans.length === 0) {
    container.innerHTML = '<p class="empty-state">No loans added yet.</p>';
    document.getElementById('loans-total-outstanding').textContent = '£0.00';
    document.getElementById('loans-total-paid').textContent = '£0.00';
    return;
  }

  let totalOutstanding = 0;
  let totalPaid = 0;

  let html = '';
  data.loans.forEach(loan => {
    const balance = getLoanBalanceForMonth(loan, month);
    const paid = loan.totalAmount - balance;
    const percent = Math.min(100, Math.max(0, (paid / loan.totalAmount) * 100));

    totalOutstanding += Math.max(0, balance);
    totalPaid += Math.max(0, paid);

    const linkedRp = loan.linkedRpId ? data.regularPayments.find(rp => rp.id === loan.linkedRpId) : null;

    html += `
      <div class="loan-item">
        <div class="loan-item-header">
          <span class="loan-company">${escapeHtml(loan.company)}</span>
          <div class="loan-actions">
            <button class="btn-edit" onclick="editLoanBalance('${loan.id}')" aria-label="Edit loan balance">✏️</button>
            <button class="btn-delete" onclick="deleteLoan('${loan.id}')" aria-label="Delete loan">×</button>
          </div>
        </div>
        <div class="loan-details">
          <div class="loan-detail-item">
            <span class="loan-detail-label">Original</span>
            <span class="loan-detail-value">£${loan.totalAmount.toFixed(2)}</span>
          </div>
          <div class="loan-detail-item">
            <span class="loan-detail-label">Paid</span>
            <span class="loan-detail-value loan-detail-value--paid">£${Math.max(0, paid).toFixed(2)}</span>
          </div>
          <div class="loan-detail-item">
            <span class="loan-detail-label">Remaining</span>
            <span class="loan-detail-value loan-detail-value--remaining" id="loan-bal-${loan.id}">£${Math.max(0, balance).toFixed(2)}</span>
          </div>
        </div>
        <div class="loan-progress">
          <div class="loan-progress-bar" style="width: ${percent.toFixed(1)}%"></div>
        </div>
        ${linkedRp ? `<span class="loan-linked">🔗 Linked to: ${escapeHtml(linkedRp.name)}</span>` : ''}
      </div>
    `;
  });

  container.innerHTML = html;

  document.getElementById('loans-total-outstanding').textContent = '£' + totalOutstanding.toFixed(2);
  document.getElementById('loans-total-paid').textContent = '£' + totalPaid.toFixed(2);
}

function editLoanBalance(loanId) {
  const loan = data.loans.find(l => l.id === loanId);
  if (!loan) return;
  const month = getActiveMonth();
  const currentBal = getLoanBalanceForMonth(loan, month);
  const newVal = prompt(`Edit remaining balance for ${loan.company}:`, currentBal.toFixed(2));
  if (newVal === null) return;
  const parsed = parseFloat(newVal);
  if (isNaN(parsed) || parsed < 0) return;
  setLoanBalanceForMonth(loanId, month, parsed);
  save();
  renderLoans();
}

// ===== NEW MONTH MODAL =====
function openNewMonthModal() {
  const modal = document.getElementById('new-month-modal');
  const select = document.getElementById('new-month-select');
  const info = document.getElementById('modal-rollover-info');

  // Generate next 12 months as options, excluding ones that already exist
  const existingIds = new Set(data.months.map(m => m.id));
  const now = new Date();
  let options = '';
  for (let i = 0; i < 12; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const id = monthId(d.getMonth(), d.getFullYear());
    if (!existingIds.has(id)) {
      options += `<option value="${id}">${id}</option>`;
    }
  }

  if (!options) {
    options = '<option disabled>All upcoming months already added</option>';
  }

  select.innerHTML = options;

  // Show rollover info from the latest month
  const sorted = [...data.months].sort((a, b) => monthIdToSortKey(b.id) - monthIdToSortKey(a.id));
  const latestMonth = sorted[0];
  const closingBal = getClosingBalance(latestMonth);
  info.textContent = `The closing balance from ${latestMonth.label} (${formatCurrency(closingBal)}) will roll over as the opening balance.`;

  modal.classList.remove('hidden');
}

function closeNewMonthModal() {
  document.getElementById('new-month-modal').classList.add('hidden');
}

function createNewMonth(e) {
  e.preventDefault();

  const select = document.getElementById('new-month-select');
  const newId = select.value;
  if (!newId) return;

  // Find the month immediately before this one to get rollover
  const newSortKey = monthIdToSortKey(newId);
  const previousMonths = data.months
    .filter(m => monthIdToSortKey(m.id) < newSortKey)
    .sort((a, b) => monthIdToSortKey(b.id) - monthIdToSortKey(a.id));

  let rollover = 0;
  if (previousMonths.length > 0) {
    rollover = getClosingBalance(previousMonths[0]);
  }

  data.months.push({
    id: newId,
    label: newId,
    rollover: Math.round(rollover * 100) / 100,
    transactions: [],
    paidRegularIds: []
  });

  // Carry over loan balances from previous month, minus linked payments made
  if (data.loans && previousMonths.length > 0) {
    const prevMonth = previousMonths[0];
    const newMonth = data.months[data.months.length - 1];
    newMonth.loanBalances = {};

    data.loans.forEach(loan => {
      let prevBalance = getLoanBalanceForMonth(loan, prevMonth);

      // Subtract any payments made to this loan's linked regular payment in the previous month
      if (loan.linkedRpId) {
        prevMonth.transactions.forEach(tx => {
          if (tx.regularPaymentId === loan.linkedRpId) {
            prevBalance -= tx.amount;
          }
        });
      }

      newMonth.loanBalances[loan.id] = Math.max(0, Math.round(prevBalance * 100) / 100);
    });
  }

  data.activeMonthId = newId;
  save();
  closeNewMonthModal();
  renderAll();
}

// ===== CONTENT TABS =====
function switchTab(tabName) {
  document.querySelectorAll('#content-tabs .tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));

  document.querySelector(`#content-tabs [data-tab="${tabName}"]`).classList.add('active');
  document.getElementById('tab-' + tabName).classList.add('active');
}

// ===== LOCK / UNLOCK =====
function applyLockState() {
  const btn = document.getElementById('lock-btn');
  if (isLocked) {
    document.body.classList.add('locked');
    btn.textContent = '🔒';
    btn.classList.remove('unlocked');
  } else {
    document.body.classList.remove('locked');
    btn.textContent = '🔓';
    btn.classList.add('unlocked');
  }
}

function toggleLock() {
  if (isLocked) {
    // Show unlock modal
    openUnlockModal();
  } else {
    // Lock immediately
    isLocked = true;
    save();
    applyLockState();
  }
}

function openUnlockModal() {
  const modal = document.getElementById('unlock-modal');
  const input = document.getElementById('unlock-password');
  const error = document.getElementById('unlock-error');
  error.classList.add('hidden');
  input.value = '';
  modal.classList.remove('hidden');
  setTimeout(() => input.focus(), 50);
}

function closeUnlockModal() {
  document.getElementById('unlock-modal').classList.add('hidden');
}

function attemptUnlock(e) {
  e.preventDefault();
  const input = document.getElementById('unlock-password');
  const error = document.getElementById('unlock-error');

  if (input.value === LOCK_PASSWORD) {
    isLocked = false;
    applyLockState();
    closeUnlockModal();
  } else {
    error.classList.remove('hidden');
    input.value = '';
    input.focus();
  }
}

// ===== RENDER ALL =====
function renderAll() {
  renderMonthTabs();
  renderBalance();
  renderQuickAdd();
  renderTransactions();
  renderRegularPayments();
  renderLoanForm();
  renderLoans();
}

// ===== INIT =====
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('tx-date').value = todayString();

  // Lock/unlock
  document.getElementById('lock-btn').addEventListener('click', toggleLock);
  document.getElementById('unlock-form').addEventListener('submit', attemptUnlock);
  document.getElementById('cancel-unlock-btn').addEventListener('click', closeUnlockModal);
  document.getElementById('unlock-modal').addEventListener('click', (e) => {
    if (e.target.id === 'unlock-modal') closeUnlockModal();
  });
  applyLockState();

  // Quick add from regular payments
  document.getElementById('quick-add-btn').addEventListener('click', quickAddTransaction);

  // Editable starting balance
  initEditableRollover();

  // Forms
  document.getElementById('transaction-form').addEventListener('submit', addTransaction);
  document.getElementById('regular-form').addEventListener('submit', addRegularPayment);
  document.getElementById('loan-form').addEventListener('submit', addLoan);
  document.getElementById('new-month-form').addEventListener('submit', createNewMonth);

  // Content tabs
  document.querySelectorAll('#content-tabs .tab').forEach(tab => {
    tab.addEventListener('click', () => switchTab(tab.dataset.tab));
  });

  // New month modal
  document.getElementById('add-month-btn').addEventListener('click', openNewMonthModal);
  document.getElementById('cancel-month-btn').addEventListener('click', closeNewMonthModal);

  // Close modal on backdrop click
  document.getElementById('new-month-modal').addEventListener('click', (e) => {
    if (e.target.id === 'new-month-modal') closeNewMonthModal();
  });

  renderAll();
});
