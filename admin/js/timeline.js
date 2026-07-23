(() => {
  'use strict';
  let entries = [], deletingId = null;
  const $ = (id) => document.getElementById(id);

  window.addEventListener('DOMContentLoaded', async () => {
    const user = await requireAuth();
    if (!user) return;
    $('userEmail').textContent = user.email || 'Admin';
    $('userGreeting').textContent = user.email ? `Welcome, ${user.email}` : 'Manage club milestones';
    bind(); setupLogoutButtons(); load();
  });

  function bind() {
    $('timelineSearch').addEventListener('input', renderFiltered);
    $('createTimelineBtn').addEventListener('click', create);
    $('timelineForm').addEventListener('submit', save);
    $('confirmTimelineDelete').addEventListener('click', remove);
    $('timelineContainer').addEventListener('click', actions);
    document.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => close(button.dataset.close)));
    document.querySelectorAll('.modal').forEach((modal) => modal.addEventListener('click', (event) => { if (event.target === modal) close(modal.id); }));
  }

  async function load() {
    $('timelineContainer').innerHTML = '<p class="loading">Loading timeline...</p>';
    try { const data = await API.getTimeline(); entries = Array.isArray(data) ? data : (data.items || []); renderFiltered(); }
    catch (error) { $('timelineContainer').innerHTML = `<p class="error-msg">${escape(message(error, 'Failed to load timeline. Please try again.'))}</p>`; }
  }

  function renderFiltered() {
    const query = $('timelineSearch').value.trim().toLowerCase();
    const shown = entries.filter((entry) => `${entry.title || ''} ${entry.body || ''}`.toLowerCase().includes(query));
    if (!shown.length) { $('timelineContainer').innerHTML = '<p class="empty-state">No timeline entries found</p>'; return; }
    $('timelineContainer').innerHTML = `<table class="data-table"><thead><tr><th>Date</th><th>Milestone</th><th>Description</th><th>Image</th><th>Actions</th></tr></thead><tbody>${shown.map(row).join('')}</tbody></table>`;
  }

  function row(entry) {
    const date = entry.date ? new Date(entry.date).toLocaleDateString('en-PK', { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
    const image = imageUrl(entry.imageUrl);
    return `<tr><td>${escape(date)}</td><td class="cell-title"><span class="event-title">${escape(entry.title)}</span></td><td>${escape(truncate(entry.body, 120))}</td><td>${image ? `<img src="${escape(image)}" alt="${escape(entry.title)}" width="48" height="48">` : '—'}</td><td class="cell-actions"><button class="btn-small btn-warning" type="button" data-action="edit" data-id="${escape(entry.id)}">Edit</button><button class="btn-small btn-danger" type="button" data-action="delete" data-id="${escape(entry.id)}">Delete</button></td></tr>`;
  }

  function actions(event) {
    const button = event.target.closest('[data-action]'); if (!button) return;
    const entry = entries.find((item) => String(item.id) === button.dataset.id); if (!entry) return;
    if (button.dataset.action === 'edit') edit(entry); else confirm(entry);
  }

  function create() {
    $('timelineForm').reset(); $('timelineForm').dataset.id = ''; $('timelineModalTitle').textContent = 'Add Milestone'; hide('timelineError'); open('timelineModal');
  }

  function edit(entry) {
    $('timelineForm').dataset.id = entry.id; $('timelineModalTitle').textContent = 'Edit Milestone';
    $('timelineDate').value = entry.date ? new Date(entry.date).toISOString().slice(0, 10) : '';
    $('timelineTitle').value = entry.title || ''; $('timelineDescription').value = entry.body || ''; $('timelineImageUrl').value = entry.imageUrl || ''; hide('timelineError'); open('timelineModal');
  }

  async function save(event) {
    event.preventDefault(); const form = event.currentTarget, id = form.dataset.id, error = $('timelineError');
    const title = $('timelineTitle').value.trim(), body = $('timelineDescription').value.trim(), date = $('timelineDate').value;
    if (!title || !body || !date) { show(error, 'Complete the date, title, and description.'); return; }
    const button = form.querySelector('button[type="submit"]'); button.disabled = true; button.textContent = id ? 'Updating...' : 'Creating...'; hide('timelineError');
    try { const payload = { title, body, date: new Date(date).toISOString() }; if (id) await API.updateTimelineEntry(id, payload); else await API.createTimelineEntry(payload); close('timelineModal'); await load(); }
    catch (requestError) { show(error, message(requestError, 'Failed to save milestone.')); }
    finally { button.disabled = false; button.textContent = 'Save Milestone'; }
  }

  function confirm(entry) { deletingId = entry.id; $('deleteTimelineName').textContent = entry.title || 'this milestone'; $('deleteTimelinePassword').value = ''; hide('deleteTimelineError'); open('deleteTimelineModal'); }
  async function remove() {
    const password = $('deleteTimelinePassword').value, error = $('deleteTimelineError'); if (!password) { show(error, 'Enter your password to confirm deletion.'); return; }
    const button = $('confirmTimelineDelete'); button.disabled = true; button.textContent = 'Deleting...'; hide('deleteTimelineError');
    try { await API.request(`/api/admin/protected/timeline/${encodeURIComponent(deletingId)}`, { method: 'DELETE', body: { password } }); close('deleteTimelineModal'); await load(); }
    catch (requestError) { show(error, message(requestError, 'Failed to delete milestone.')); }
    finally { button.disabled = false; button.textContent = 'Delete Permanently'; }
  }

  function open(id) { $(id).classList.add('active'); } function close(id) { $(id).classList.remove('active'); }
  function show(element, text) { element.textContent = text; element.classList.remove('hidden'); } function hide(id) { $(id).textContent = ''; $(id).classList.add('hidden'); }
  function message(error, fallback) { return error && (error.message || (error.data && (error.data.error || error.data.message))) || fallback; }
  function truncate(value, length) { const text = String(value || ''); return text.length > length ? `${text.slice(0, length - 1)}…` : text; }
  function imageUrl(value) { try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) ? url.href : ''; } catch (_) { return ''; } }
  function escape(value) { return String(value ?? '').replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character]); }
})();
