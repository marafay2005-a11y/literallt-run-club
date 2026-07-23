(() => {
  'use strict';

  let products = [];
  let activeProductId = null;

  const byId = (id) => document.getElementById(id);

  window.addEventListener('DOMContentLoaded', async () => {
    const user = await requireAuth();
    if (!user) return;

    byId('userEmail').textContent = user.email || 'Admin';
    byId('userGreeting').textContent = user.email ? `Welcome, ${user.email}` : 'Manage your club products';
    setupHandlers();
    setupLogoutButtons();
    loadProducts();
  });

  function setupHandlers() {
    byId('createMerchandiseBtn').addEventListener('click', showCreateModal);
    byId('merchandiseSearch').addEventListener('input', renderFilteredProducts);
    byId('merchandiseForm').addEventListener('submit', saveProduct);
    byId('confirmDeleteMerchandiseBtn').addEventListener('click', deleteProduct);

    document.querySelectorAll('[data-close]').forEach((button) => {
      button.addEventListener('click', () => closeModal(button.dataset.close));
    });
    document.querySelectorAll('.modal').forEach((modal) => {
      modal.addEventListener('click', (event) => {
        if (event.target === modal) closeModal(modal.id);
      });
    });
    byId('merchandiseTableContainer').addEventListener('click', handleProductAction);
  }

  async function loadProducts() {
    byId('merchandiseTableContainer').innerHTML = '<p class="loading">Loading merchandise...</p>';
    try {
      const response = await API.get('/api/admin/protected/merchandise');
      products = Array.isArray(response) ? response : (response.items || response.merchandise || []);
      renderFilteredProducts();
    } catch (error) {
      showTableError(messageFor(error, 'Failed to load merchandise. Please try again.'));
    }
  }

  function renderFilteredProducts() {
    const query = byId('merchandiseSearch').value.trim().toLowerCase();
    const filtered = products.filter((product) => `${product.name || ''} ${product.description || ''}`.toLowerCase().includes(query));
    renderProducts(filtered);
  }

  function renderProducts(items) {
    const container = byId('merchandiseTableContainer');
    if (!items.length) {
      container.innerHTML = `<p class="empty-state">${products.length ? 'No products match your search.' : 'No products yet. Add your first product to get started.'}</p>`;
      return;
    }

    container.innerHTML = `<table class="data-table"><thead><tr><th>Image</th><th>Product</th><th>Description</th><th>Price</th><th>Stock</th><th>Status</th><th>Actions</th></tr></thead><tbody>${items.map(productRow).join('')}</tbody></table>`;
  }

  function productRow(product) {
    const stock = Number(product.stockVolume ?? product.stock ?? 0);
    const status = stock === 0 ? 'Out of Stock' : stock <= 5 ? 'Low Stock' : 'In Stock';
    const statusClass = stock === 0 ? 'status-cancelled' : stock <= 5 ? 'status-pending' : 'status-active';
    const image = safeImageUrl(product.imageUrl);
    const thumbnail = image ? `<img src="${escapeHtml(image)}" alt="${escapeHtml(product.name || 'Product')}" width="48" height="48">` : '—';
    return `<tr><td>${thumbnail}</td><td class="cell-title"><span class="event-title">${escapeHtml(product.name || 'Untitled product')}</span></td><td>${escapeHtml(truncate(product.description || '—', 110))}</td><td>PKR ${formatPrice(product.price)}</td><td>${stock}</td><td><span class="status ${statusClass}">${status}</span></td><td class="cell-actions"><button class="btn-small btn-warning" type="button" data-action="edit" data-product-id="${escapeHtml(String(product.id))}">Edit</button><button class="btn-small btn-danger" type="button" data-action="delete" data-product-id="${escapeHtml(String(product.id))}">Delete</button></td></tr>`;
  }

  function handleProductAction(event) {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const product = products.find((item) => String(item.id) === button.dataset.productId);
    if (!product) return;
    if (button.dataset.action === 'edit') showEditModal(product);
    if (button.dataset.action === 'delete') showDeleteModal(product);
  }

  function showCreateModal() {
    const form = byId('merchandiseForm');
    form.reset();
    form.dataset.productId = '';
    byId('merchandiseModalTitle').textContent = 'Add New Product';
    hideError(byId('merchandiseError'));
    openModal('merchandiseModal');
  }

  function showEditModal(product) {
    const form = byId('merchandiseForm');
    form.dataset.productId = product.id;
    byId('productName').value = product.name || '';
    byId('productDescription').value = product.description || '';
    byId('productPrice').value = product.price ?? '';
    byId('productStock').value = product.stockVolume ?? product.stock ?? 0;
    byId('productImageUrl').value = product.imageUrl || '';
    byId('merchandiseModalTitle').textContent = 'Edit Product';
    hideError(byId('merchandiseError'));
    openModal('merchandiseModal');
  }

  async function saveProduct(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const productId = form.dataset.productId;
    const error = byId('merchandiseError');
    const payload = {
      name: byId('productName').value.trim(),
      description: byId('productDescription').value.trim() || null,
      price: Number(byId('productPrice').value),
      stockVolume: Number(byId('productStock').value),
      imageUrl: byId('productImageUrl').value.trim() || null
    };
    if (!payload.name || !Number.isFinite(payload.price) || payload.price < 0 || !Number.isInteger(payload.stockVolume) || payload.stockVolume < 0) {
      showError(error, 'Enter a product name, a valid price, and a whole-number stock quantity.');
      return;
    }

    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    submit.textContent = productId ? 'Updating...' : 'Creating...';
    hideError(error);
    try {
      if (productId) await API.updateMerchandise(productId, payload);
      else await API.createMerchandise(payload);
      closeModal('merchandiseModal');
      await loadProducts();
    } catch (requestError) {
      showError(error, messageFor(requestError, 'Failed to save product.'));
    } finally {
      submit.disabled = false;
      submit.textContent = 'Save Product';
    }
  }

  function showDeleteModal(product) {
    activeProductId = product.id;
    byId('deleteProductName').textContent = product.name || 'this product';
    byId('deleteMerchandisePassword').value = '';
    hideError(byId('deleteMerchandiseError'));
    openModal('deleteMerchandiseModal');
  }

  async function deleteProduct() {
    const password = byId('deleteMerchandisePassword').value;
    const error = byId('deleteMerchandiseError');
    if (!password) {
      showError(error, 'Enter your password to confirm deletion.');
      return;
    }
    const button = byId('confirmDeleteMerchandiseBtn');
    button.disabled = true;
    button.textContent = 'Deleting...';
    hideError(error);
    try {
      await API.request(`/api/admin/protected/merchandise/${encodeURIComponent(activeProductId)}`, { method: 'DELETE', body: { password } });
      closeModal('deleteMerchandiseModal');
      await loadProducts();
    } catch (requestError) {
      showError(error, messageFor(requestError, 'Failed to delete product.'));
    } finally {
      button.disabled = false;
      button.textContent = 'Delete Permanently';
    }
  }

  function openModal(id) { byId(id).classList.add('active'); }
  function closeModal(id) { byId(id).classList.remove('active'); }
  function showError(element, message) { element.textContent = message; element.classList.remove('hidden'); }
  function hideError(element) { element.textContent = ''; element.classList.add('hidden'); }
  function showTableError(message) { byId('merchandiseTableContainer').innerHTML = `<p class="error-msg">${escapeHtml(message)}</p>`; }
  function messageFor(error, fallback) { return error && (error.message || (error.data && (error.data.error || error.data.message))) || fallback; }
  function truncate(value, length) { return value.length > length ? `${value.slice(0, length - 1)}…` : value; }
  function formatPrice(value) { return Number(value || 0).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function safeImageUrl(value) { try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) ? url.href : ''; } catch (_) { return ''; } }
  function escapeHtml(value) { return String(value ?? '').replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character]); }
})();
