(() => {
  'use strict';
  let memberships = [];
  let selectedId = null;
  const byId = (id) => document.getElementById(id);
  const validStatuses = ['PENDING', 'APPROVED', 'REJECTED'];

  window.addEventListener('DOMContentLoaded', async () => {
    const user = await requireAuth();
    if (!user) return;
    byId('userEmail').textContent = user.email || 'Admin';
    byId('userGreeting').textContent = user.email ? `Welcome, ${user.email}` : 'Review membership applications';
    setupHandlers();
    setupLogoutButtons();
    await loadMemberships();
  });

  function setupHandlers() {
    byId('membershipSearch').addEventListener('input', renderFiltered);
    byId('membershipStatusFilter').addEventListener('change', renderFiltered);
    byId('membershipsTableContainer').addEventListener('click', (event) => {
      const button = event.target.closest('[data-membership-id]');
      if (!button) return;
      const membership = memberships.find((item) => String(item.id) === button.dataset.membershipId);
      if (membership) showModal(membership);
    });
    byId('membershipStatusForm').addEventListener('submit', saveStatus);
    document.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => closeModal(button.dataset.close)));
    byId('membershipModal').addEventListener('click', (event) => { if (event.target === byId('membershipModal')) closeModal('membershipModal'); });
  }

  async function loadMemberships() {
    byId('membershipsTableContainer').innerHTML = '<p class="loading">Loading applications...</p>';
    try {
      const response = await API.getMemberships();
      memberships = Array.isArray(response) ? response : (response.memberships || response.items || []);
      renderFiltered();
    } catch (error) {
      byId('membershipsTableContainer').innerHTML = `<p class="error-msg">${escapeHtml(message(error, 'Failed to load applications. Please try again.'))}</p>`;
    }
  }

  function renderFiltered() {
    const query = byId('membershipSearch').value.trim().toLowerCase();
    const status = byId('membershipStatusFilter').value;
    const visible = memberships.filter((membership) => {
      const text = [membership.name, membership.email, membership.whatsappNumber, membership.phone].map((item) => String(item || '').toLowerCase()).join(' ');
      return (!query || text.includes(query)) && (status === 'ALL' || String(membership.approvalStatus || 'PENDING').toUpperCase() === status);
    });
    const container = byId('membershipsTableContainer');
    if (!visible.length) { container.innerHTML = '<p class="empty-state">No applications found</p>'; return; }
    container.innerHTML = `<table class="data-table"><thead><tr><th>Applicant</th><th>Email</th><th>Phone</th><th>Age / Gender</th><th>Status</th><th>Applied</th><th>Actions</th></tr></thead><tbody>${visible.map(row).join('')}</tbody></table>`;
  }

  function row(membership) {
    const status = String(membership.approvalStatus || 'PENDING').toUpperCase();
    const applied = membership.createdAt ? new Date(membership.createdAt).toLocaleDateString('en-PK', { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
    const ageGender = [membership.age, membership.gender].filter(Boolean).join(' / ') || '—';
    return `<tr><td class="cell-title"><span class="event-title">${escapeHtml(membership.name || '—')}</span></td><td>${escapeHtml(membership.email || '—')}</td><td>${escapeHtml(membership.whatsappNumber || membership.phone || '—')}</td><td>${escapeHtml(ageGender)}</td><td><span class="status ${statusClass(status)}">${escapeHtml(title(status))}</span></td><td>${escapeHtml(applied)}</td><td class="cell-actions"><button class="btn-small btn-info" type="button" data-membership-id="${escapeHtml(String(membership.id))}">View Details</button></td></tr>`;
  }

  function showModal(membership) {
    selectedId = membership.id;
    byId('membershipModalTitle').textContent = membership.name || 'Membership Application';
    byId('membershipStatus').value = validStatuses.includes(String(membership.approvalStatus || '').toUpperCase()) ? String(membership.approvalStatus).toUpperCase() : 'PENDING';
    byId('membershipAdminNotes').value = membership.adminNotes || '';
    byId('membershipDetailContent').innerHTML = details(membership);
    hideError();
    byId('membershipModal').classList.add('active');
  }

  function details(membership) {
    const info = [
      ['Email', membership.email], ['Phone', membership.whatsappNumber || membership.phone], ['Age', membership.age], ['Gender', membership.gender],
      ['Emergency Contact', membership.emergencyContact], ['Fitness Goals', membership.fitnessGoals], ['Medical Notes', membership.medicalNotes], ['Payment Status', membership.paymentStatus]
    ].filter(([, value]) => value !== undefined && value !== null && value !== '');
    return info.length ? `<div class="activity-list">${info.map(([label, value]) => `<div class="activity-item"><div class="activity-details"><p class="activity-title">${escapeHtml(label)}</p><p class="activity-meta">${escapeHtml(value)}</p></div></div>`).join('')}</div>` : '<p class="empty-state">No additional applicant details were provided.</p>';
  }

  async function saveStatus(event) {
    event.preventDefault();
    const approvalStatus = byId('membershipStatus').value;
    const error = byId('membershipStatusError');
    if (!validStatuses.includes(approvalStatus)) { showError('Choose a valid application status.'); return; }
    const button = event.currentTarget.querySelector('button[type="submit"]');
    button.disabled = true;
    button.textContent = 'Updating...';
    hideError();
    try {
      await API.updateMembership(selectedId, { approvalStatus, adminNotes: byId('membershipAdminNotes').value.trim() || null });
      closeModal('membershipModal');
      await loadMemberships();
    } catch (requestError) {
      showError(message(requestError, 'Failed to update application.'));
    } finally {
      button.disabled = false;
      button.textContent = 'Update Application';
    }
  }

  function closeModal(id) { byId(id).classList.remove('active'); }
  function showError(text) { const element = byId('membershipStatusError'); element.textContent = text; element.classList.remove('hidden'); }
  function hideError() { const element = byId('membershipStatusError'); element.textContent = ''; element.classList.add('hidden'); }
  function message(error, fallback) { return error && (error.message || (error.data && (error.data.error || error.data.message))) || fallback; }
  function title(value) { return String(value).toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase()); }
  function statusClass(status) { return status === 'REJECTED' ? 'status-cancelled' : status === 'APPROVED' ? 'status-completed' : 'status-pending'; }
  function escapeHtml(value) { return String(value ?? '').replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character]); }
})();
