(() => {
  'use strict';

  let orders = [];
  let selectedOrderId = null;
  const statuses = ['PENDING', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED'];
  const byId = (id) => document.getElementById(id);

  window.addEventListener('DOMContentLoaded', async () => {
    const user = await requireAuth();
    if (!user) return;
    byId('userEmail').textContent = user.email || 'Admin';
    byId('userGreeting').textContent = user.email ? `Welcome, ${user.email}` : 'Manage customer orders';
    setupHandlers();
    setupLogoutButtons();
    await loadOrders();
  });

  function setupHandlers() {
    byId('orderSearch').addEventListener('input', renderFilteredOrders);
    byId('orderStatusFilter').addEventListener('change', renderFilteredOrders);
    byId('ordersTableContainer').addEventListener('click', openOrderFromTable);
    byId('orderStatusForm').addEventListener('submit', updateOrderStatus);
    document.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => closeModal(button.dataset.close)));
    byId('orderModal').addEventListener('click', (event) => { if (event.target === byId('orderModal')) closeModal('orderModal'); });
  }

  async function loadOrders() {
    byId('ordersTableContainer').innerHTML = '<p class="loading">Loading orders...</p>';
    try {
      const response = await API.getOrders();
      orders = Array.isArray(response) ? response : (response.orders || response.items || []);
      renderFilteredOrders();
    } catch (error) {
      showTableError(messageFor(error, 'Failed to load orders. Please try again.'));
    }
  }

  function renderFilteredOrders() {
    const query = byId('orderSearch').value.trim().toLowerCase();
    const status = byId('orderStatusFilter').value;
    const filtered = orders.filter((order) => {
      const searchable = [order.id, order.name, order.customerName, order.email].map((value) => String(value || '').toLowerCase()).join(' ');
      return (!query || searchable.includes(query)) && (status === 'ALL' || String(order.status || 'PENDING').toUpperCase() === status);
    });
    renderOrders(filtered);
  }

  function renderOrders(items) {
    const container = byId('ordersTableContainer');
    if (!items.length) { container.innerHTML = '<p class="empty-state">No orders found</p>'; return; }
    container.innerHTML = `<table class="data-table"><thead><tr><th>Order ID</th><th>Customer</th><th>Contact</th><th>Item Purchased</th><th>Total Price</th><th>Payment</th><th>Status</th><th>Date</th><th>Actions</th></tr></thead><tbody>${items.map(orderRow).join('')}</tbody></table>`;
  }

  function orderRow(order) {
    const status = String(order.status || 'PENDING').toUpperCase();
    const date = order.createdAt ? new Date(order.createdAt).toLocaleDateString('en-PK', { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
    return `<tr><td>${escapeHtml(shortId(order.id))}</td><td>${escapeHtml(order.name || order.customerName || '—')}</td><td>${escapeHtml(order.email || '—')}<br>${escapeHtml(order.phone || '—')}</td><td>${escapeHtml(itemName(order))}</td><td>${formatMoney(order.totalPrice ?? order.total ?? order.merchandise?.price)}</td><td>${escapeHtml(order.paymentMethod || '—')}</td><td><span class="status ${statusClass(status)}">${escapeHtml(titleCase(status))}</span></td><td>${escapeHtml(date)}</td><td class="cell-actions"><button class="btn-small btn-info" type="button" data-order-id="${escapeHtml(String(order.id))}">View</button><button class="btn-small btn-warning" type="button" data-order-id="${escapeHtml(String(order.id))}">Edit Status</button></td></tr>`;
  }

  function openOrderFromTable(event) {
    const button = event.target.closest('[data-order-id]');
    if (!button) return;
    const order = orders.find((item) => String(item.id) === button.dataset.orderId);
    if (order) showOrderModal(order);
  }

  function showOrderModal(order) {
    selectedOrderId = order.id;
    byId('orderModalTitle').textContent = `Order ${shortId(order.id)}`;
    byId('orderStatus').value = statuses.includes(String(order.status || '').toUpperCase()) ? String(order.status).toUpperCase() : 'PENDING';
    byId('orderDetailContent').innerHTML = orderDetails(order);
    hideError(byId('orderStatusError'));
    openModal('orderModal');
  }

  function orderDetails(order) {
    const notes = order.notes || order.customerNotes || order.note || 'No customer notes provided.';
    const items = Array.isArray(order.items) ? order.items : [order];
    const rows = items.map((item) => `<tr><td>${escapeHtml(itemName(item))}</td><td>${escapeHtml(String(item.quantity || 1))}</td><td>${formatMoney(item.price ?? item.unitPrice ?? item.totalPrice ?? item.total)}</td></tr>`).join('');
    return `<div class="activity-list"><div class="activity-item"><div class="activity-details"><p class="activity-title">Shipping Address</p><p class="activity-meta">${escapeHtml(order.shippingAddr || order.shippingAddress || 'No shipping address provided.')}</p></div></div><div class="activity-item"><div class="activity-details"><p class="activity-title">Customer Notes</p><p class="activity-meta">${escapeHtml(notes)}</p></div></div></div><h3>Item Breakdown</h3><table class="data-table"><thead><tr><th>Item</th><th>Quantity</th><th>Price</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  async function updateOrderStatus(event) {
    event.preventDefault();
    const status = byId('orderStatus').value;
    const error = byId('orderStatusError');
    if (!statuses.includes(status)) { showError(error, 'Choose a valid order status.'); return; }
    const submit = event.currentTarget.querySelector('button[type="submit"]');
    submit.disabled = true;
    submit.textContent = 'Updating...';
    hideError(error);
    try {
      await API.patch(`/api/admin/protected/orders/${encodeURIComponent(selectedOrderId)}/status`, { status });
      closeModal('orderModal');
      await loadOrders();
    } catch (requestError) {
      showError(error, messageFor(requestError, 'Failed to update order status.'));
    } finally {
      submit.disabled = false;
      submit.textContent = 'Update Status';
    }
  }

  function openModal(id) { byId(id).classList.add('active'); }
  function closeModal(id) { byId(id).classList.remove('active'); }
  function showError(element, message) { element.textContent = message; element.classList.remove('hidden'); }
  function hideError(element) { element.textContent = ''; element.classList.add('hidden'); }
  function showTableError(message) { byId('ordersTableContainer').innerHTML = `<p class="error-msg">${escapeHtml(message)}</p>`; }
  function messageFor(error, fallback) { return error && (error.message || (error.data && (error.data.error || error.data.message))) || fallback; }
  function itemName(order) { return order.merchandise?.name || order.item?.name || order.productName || order.merchName || order.merchId || '—'; }
  function shortId(value) { const id = String(value || '—'); return id.length > 12 ? `${id.slice(0, 8)}…` : id; }
  function titleCase(value) { return String(value || '').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase()); }
  function statusClass(status) { return status === 'CANCELLED' ? 'status-cancelled' : status === 'PENDING' ? 'status-pending' : status === 'CONFIRMED' || status === 'DELIVERED' ? 'status-completed' : 'status-active'; }
  function formatMoney(value) { const amount = Number(value); return Number.isFinite(amount) ? `PKR ${amount.toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—'; }
  function escapeHtml(value) { return String(value ?? '').replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character]); }
})();
