const statuses = ['Pending', 'Preparing', 'Ready', 'Completed'];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[c]));
const $ = id => document.getElementById(id);

let busy = false;
let businessDate = '';
let orders = [];
let historyOrders = [];
let menuData = { categories: [], items: [], images: [] };
let pendingDeleteId = null;
let toastTimer = null;

function showToast(msg) {
  const el = $('adminToast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2400);
}

function handleUnauthorized(r) {
  if (r.status === 401) {
    location.replace('/staff-login.html');
    return true;
  }
  return false;
}

function renderOrderCard(o, editable) {
  const control = editable
    ? `<select aria-label="Order ${o.pickupNumber} status" data-order-id="${o.id}">
        ${statuses.map(s => `<option ${s === o.status ? 'selected' : ''}>${s}</option>`).join('')}
      </select>`
    : `<span class="cat-pill">${esc(o.status)}</span>`;

  const dateBadge = editable
    ? ''
    : `<span class="code-badge" style="margin-right:8px;">${esc(o.orderDate)}</span>`;

  return `
    <article class="card">
      <div class="top">
        <div>${dateBadge}<span class="number">#${String(o.pickupNumber).padStart(3, '0')}</span></div>
        ${control}
      </div>
      <small>${esc(new Date(o.submittedAt).toLocaleString('en-TW', { timeZone: 'Asia/Taipei' }))}</small>
      <ul>
        ${o.order.items.map(i => `
          <li>
            <strong>${esc(i.product.name)} × ${i.quantity}</strong>
            <div class="note">${esc(i.note || 'No customization')}</div>
          </li>
        `).join('')}
      </ul>
      <p class="total">Total: NT$${o.order.total}</p>
    </article>
  `;
}

function renderOrders() {
  $('todayDateLabel').textContent = businessDate ? `Business Date: ${businessDate}` : 'Today';
  $('stats').innerHTML = statuses
    .map(s => `<div class="stat">${s}<strong>${orders.filter(o => o.status === s).length}</strong></div>`)
    .join('');

  const visible = orders.filter(o => $('filter').value === 'All' || o.status === $('filter').value);
  $('orders').innerHTML = visible.map(o => renderOrderCard(o, true)).join('') || '<p>No orders in today\'s queue.</p>';
}

async function refreshOrders() {
  if (busy || document.activeElement?.matches('[data-order-id]')) return;
  busy = true;
  try {
    const r = await fetch('/api/admin/orders');
    if (handleUnauthorized(r)) return;
    if (!r.ok) throw Error('Unable to load orders');
    const next = await r.json();
    const nextOrders = next.orders || [];
    const nextDate = next.businessDate || '';
    if (
      nextDate !== businessDate ||
      JSON.stringify(nextOrders) !== JSON.stringify(orders) ||
      !$('stats').innerHTML
    ) {
      businessDate = nextDate;
      orders = nextOrders;
      renderOrders();
    }
    $('error').textContent = '';
  } catch (e) {
    $('error').textContent = e.message;
  } finally {
    busy = false;
  }
}

function renderHistoryOptions() {
  const current = $('historyDateFilter').value || 'All';
  const dates = [...new Set(historyOrders.map(o => o.orderDate))];
  $('historyDateFilter').innerHTML = '<option value="All">All dates</option>' +
    dates.map(d => `<option value="${esc(d)}">${esc(d)}</option>`).join('');
  if ([...$('historyDateFilter').options].some(opt => opt.value === current)) {
    $('historyDateFilter').value = current;
  }
}

function renderHistory() {
  const dateFilter = $('historyDateFilter').value;
  const statusFilter = $('historyStatusFilter').value;
  const visible = historyOrders.filter(o =>
    (dateFilter === 'All' || o.orderDate === dateFilter) &&
    (statusFilter === 'All' || o.status === statusFilter)
  );

  const revenue = visible.reduce((sum, o) => sum + Number(o.order?.total || 0), 0);
  const uniqueDates = new Set(visible.map(o => o.orderDate)).size;

  $('historyStats').innerHTML = `
    <div class="stat">Saved Orders<strong>${visible.length}</strong></div>
    <div class="stat">Revenue<strong>NT$${revenue.toLocaleString('en-TW')}</strong></div>
    <div class="stat">Business Days<strong>${uniqueDates}</strong></div>
  `;

  $('historyOrders').innerHTML = visible.map(o => renderOrderCard(o, false)).join('') || '<p>No past orders saved yet.</p>';
}

async function refreshHistory() {
  try {
    const r = await fetch('/api/admin/orders/history');
    if (handleUnauthorized(r)) return;
    if (!r.ok) throw Error('Unable to load order history');
    const data = await r.json();
    historyOrders = data.orders || [];
    renderHistoryOptions();
    renderHistory();
    $('historyError').textContent = '';
  } catch (e) {
    $('historyError').textContent = e.message;
  }
}

function renderCategoryOptions() {
  const currentFilter = $('menuCategoryFilter').value || 'All';
  $('menuCategoryFilter').innerHTML = '<option value="All">All categories</option>' +
    menuData.categories.map(c => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join('');
  if ([...$('menuCategoryFilter').options].some(opt => opt.value === currentFilter)) {
    $('menuCategoryFilter').value = currentFilter;
  }

  $('itemCategoryInput').innerHTML = menuData.categories
    .map(c => `<option value="${c.id}">${esc(c.name)}</option>`)
    .join('');

  $('imageOptions').innerHTML = menuData.images
    .map(img => `<option value="${esc(img)}"></option>`)
    .join('');
}

function renderMenuTable() {
  const selectedCat = $('menuCategoryFilter').value;
  const visible = menuData.items.filter(item => selectedCat === 'All' || item.category === selectedCat);
  const tbody = $('menuTableBody');

  if (!visible.length) {
    tbody.innerHTML = '<tr><td colspan="5">No menu items in this view.</td></tr>';
    return;
  }

  tbody.innerHTML = visible.map(item => `
    <tr>
      <td><span class="cat-pill">${esc(item.category)}</span></td>
      <td><span class="code-badge">#${item.id}</span></td>
      <td>
        <div class="item-cell">
          <img class="item-thumb" src="${esc(item.image)}" alt="${esc(item.name)}">
          <div>
            <div class="item-title">${esc(item.name)}</div>
            <div class="item-price">NT$${item.price}</div>
          </div>
        </div>
      </td>
      <td>
        <label class="switch-wrap" title="Toggle item availability (is_available)">
          <span class="switch">
            <input type="checkbox" data-toggle-id="${item.id}" ${item.isAvailable ? 'checked' : ''} aria-label="${esc(item.name)} availability">
            <span class="slider"></span>
          </span>
          <span class="switch-text ${item.isAvailable ? 'on' : 'off'}">${item.isAvailable ? 'Available' : 'Hidden'}</span>
        </label>
      </td>
      <td>
        <div class="row-actions">
          <button class="btn btn-outline btn-sm" type="button" data-edit-id="${item.id}">Edit</button>
          <button class="btn btn-danger btn-sm" type="button" data-delete-id="${item.id}">Delete</button>
        </div>
      </td>
    </tr>
  `).join('');
}

async function refreshMenu() {
  try {
    const r = await fetch('/api/admin/menu');
    if (handleUnauthorized(r)) return;
    if (!r.ok) throw Error('Unable to load menu items');
    menuData = await r.json();
    renderCategoryOptions();
    renderMenuTable();
    $('menuError').textContent = '';
  } catch (e) {
    $('menuError').textContent = e.message;
  }
}

function switchTab(tab) {
  const tabs = [
    ['queue', $('tabQueue'), $('queueSection')],
    ['history', $('tabHistory'), $('historySection')],
    ['menu', $('tabMenu'), $('menuSection')],
  ];
  for (const [name, btn, section] of tabs) {
    const active = name === tab;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
    section.hidden = !active;
  }
  if (tab === 'queue') refreshOrders();
  else if (tab === 'history') refreshHistory();
  else if (tab === 'menu') refreshMenu();
}

function openItemModal(item = null) {
  $('modalError').textContent = '';
  $('itemModalTitle').textContent = item ? `Edit Menu Item (#${item.id})` : 'Add Menu Item';
  $('itemIdInput').value = item ? String(item.id) : '';
  $('itemNameInput').value = item ? item.name : '';
  $('itemCategoryInput').value = item
    ? String(item.categoryId)
    : String(menuData.categories[0]?.id || 1);
  $('itemPriceInput').value = item ? String(item.price) : '';
  const img = item ? item.image : (menuData.images[0] || 'images/main1.png');
  $('itemImageInput').value = img;
  $('itemImagePreview').src = img;
  $('itemDescInput').value = item ? item.description : '';
  $('itemModal').hidden = false;
  $('itemNameInput').focus();
}

function closeItemModal() {
  $('itemModal').hidden = true;
}

function openDeleteModal(item) {
  pendingDeleteId = item.id;
  $('deleteConfirmText').textContent = `Are you sure you want to delete "${item.name}" (#${item.id})?`;
  $('deleteModal').hidden = false;
  $('confirmDeleteBtn').focus();
}

function closeDeleteModal() {
  pendingDeleteId = null;
  $('deleteModal').hidden = true;
}

$('tabQueue').onclick = () => switchTab('queue');
$('tabHistory').onclick = () => switchTab('history');
$('tabMenu').onclick = () => switchTab('menu');
$('historyDateFilter').onchange = renderHistory;
$('historyStatusFilter').onchange = renderHistory;
$('refreshHistoryBtn').onclick = refreshHistory;
$('menuCategoryFilter').onchange = renderMenuTable;
$('addMenuBtn').onclick = () => openItemModal(null);

$('itemImageInput').oninput = () => {
  const val = $('itemImageInput').value.trim();
  if (val) $('itemImagePreview').src = val;
};

$('closeItemModal').onclick = $('cancelItemModal').onclick = closeItemModal;
$('closeDeleteModal').onclick = $('cancelDeleteBtn').onclick = closeDeleteModal;

$('itemModal').onclick = e => { if (e.target === $('itemModal')) closeItemModal(); };
$('deleteModal').onclick = e => { if (e.target === $('deleteModal')) closeDeleteModal(); };
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (!$('itemModal').hidden) closeItemModal();
    if (!$('deleteModal').hidden) closeDeleteModal();
  }
});

$('menuTableBody').onchange = async e => {
  const input = e.target.closest('[data-toggle-id]');
  if (!input) return;
  const id = Number(input.dataset.toggleId);
  const nextAvailable = input.checked;
  input.disabled = true;
  try {
    const r = await fetch('/api/admin/menu/' + id, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isAvailable: nextAvailable })
    });
    if (handleUnauthorized(r)) return;
    const data = await r.json();
    if (!r.ok) throw Error(data.error || 'Unable to update item status');
    const target = menuData.items.find(m => m.id === id);
    if (target) target.isAvailable = data.item.isAvailable;
    renderMenuTable();
    showToast(`${data.item.name} is now ${data.item.isAvailable ? 'available' : 'hidden'} (synced to storefront)`);
    $('menuError').textContent = '';
  } catch (err) {
    input.checked = !nextAvailable;
    $('menuError').textContent = err.message;
  } finally {
    input.disabled = false;
  }
};

$('menuTableBody').onclick = e => {
  const editBtn = e.target.closest('[data-edit-id]');
  if (editBtn) {
    const item = menuData.items.find(m => m.id === Number(editBtn.dataset.editId));
    if (item) openItemModal(item);
    return;
  }

  const delBtn = e.target.closest('[data-delete-id]');
  if (delBtn) {
    const item = menuData.items.find(m => m.id === Number(delBtn.dataset.deleteId));
    if (item) openDeleteModal(item);
  }
};

$('itemForm').onsubmit = async e => {
  e.preventDefault();
  const id = $('itemIdInput').value;
  const payload = {
    name: $('itemNameInput').value.trim(),
    categoryId: Number($('itemCategoryInput').value),
    price: Number($('itemPriceInput').value),
    image: $('itemImageInput').value.trim(),
    description: $('itemDescInput').value.trim()
  };

  $('modalError').textContent = '';
  try {
    const r = await fetch(id ? '/api/admin/menu/' + id : '/api/admin/menu', {
      method: id ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (handleUnauthorized(r)) return;
    const data = await r.json();
    if (!r.ok) throw Error(data.error || 'Failed to save menu item');
    closeItemModal();
    await refreshMenu();
    showToast(id ? `Updated "${data.item.name}"` : `Added "${data.item.name}"`);
  } catch (err) {
    $('modalError').textContent = err.message;
  }
};

$('confirmDeleteBtn').onclick = async () => {
  if (pendingDeleteId === null) return;
  const id = pendingDeleteId;
  $('confirmDeleteBtn').disabled = true;
  try {
    const r = await fetch('/api/admin/menu/' + id, { method: 'DELETE' });
    if (handleUnauthorized(r)) return;
    const data = await r.json();
    if (!r.ok) throw Error(data.error || 'Failed to delete menu item');
    closeDeleteModal();
    await refreshMenu();
    showToast('Menu item deleted and synced to storefront');
    $('menuError').textContent = '';
  } catch (err) {
    closeDeleteModal();
    $('menuError').textContent = err.message;
  } finally {
    $('confirmDeleteBtn').disabled = false;
  }
};

$('filter').onchange = renderOrders;
$('orders').onchange = async e => {
  const el = e.target;
  if (!el.dataset.orderId) return;
  busy = true;
  el.disabled = true;
  try {
    const r = await fetch('/api/admin/orders/' + el.dataset.orderId, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: el.value })
    });
    if (handleUnauthorized(r)) return;
    if (!r.ok) throw Error('Unable to update status');
    orders.find(o => String(o.id) === el.dataset.orderId).status = el.value;
    renderOrders();
    $('error').textContent = '';
  } catch (e) {
    $('error').textContent = e.message;
    renderOrders();
  } finally {
    busy = false;
  }
};

$('logout').onclick = async () => {
  const r = await fetch('/api/staff/logout', { method: 'POST' });
  if (r.ok) location.replace('/staff-login.html');
};

refreshOrders();
setInterval(refreshOrders, 3000);
