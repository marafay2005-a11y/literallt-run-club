/**
 * Events Management
 * 
 * Handles:
 * - Load all events
 * - Create event
 * - Update event
 * - Delete event
 * - View registrations
 * - Export registrations to XLS
 */

let currentUser = null;
let allEvents = [];
let currentEventId = null;
let currentEventRegistrations = [];

/**
 * Initialize on page load
 */
window.addEventListener('DOMContentLoaded', async () => {
  const user = await requireAuth();
  if (!user) return;

  currentUser = user;
  setupEventHandlers();
  setupLogoutButtons();
  loadAllEvents();

  // Refresh every 30 seconds
  setInterval(loadAllEvents, 30000);
});

/**
 * Setup event handlers
 */
function setupEventHandlers() {
  // Create button
  document.getElementById('createEventBtn').addEventListener('click', () => {
    showCreateEventModal();
  });

  // Form submission
  document.getElementById('eventForm').addEventListener('submit', handleEventFormSubmit);

  // Modal close buttons
  document.querySelectorAll('[data-close]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const modalId = e.target.dataset.close;
      closeModal(modalId);
    });
  });

  // Delete confirmation
  document.getElementById('confirmDeleteBtn').addEventListener('click', handleDeleteEvent);

  // Export XLS
  document.getElementById('exportXlsBtn').addEventListener('click', exportRegistrationsToXls);

  // Close modals on outside click
  document.querySelectorAll('.modal').forEach(modal => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        closeModal(modal.id);
      }
    });
  });
}

/**
 * Load all events from API
 */
async function loadAllEvents() {
  try {
    allEvents = await API.getEvents();
    renderEventsTable(allEvents);
  } catch (error) {
    console.error('Failed to load events:', error);
    document.getElementById('eventsTableContainer').innerHTML =
      '<p class="error-msg">Failed to load events. Please try again.</p>';
  }
}

/**
 * Render events table
 */
function renderEventsTable(events) {
  const container = document.getElementById('eventsTableContainer');

  if (!events || events.length === 0) {
    container.innerHTML = '<p class="empty-state">No events yet. <a href="#" onclick="showCreateEventModal(); return false;">Create one →</a></p>';
    return;
  }

  const rows = events.map(event => {
    const date = new Date(event.datetime);
    const formattedDate = date.toLocaleDateString('en-PK', { 
      month: 'short', 
      day: 'numeric', 
      year: 'numeric' 
    });
    const formattedTime = date.toLocaleTimeString('en-PK', { 
      hour: '2-digit', 
      minute: '2-digit' 
    });
    
    const registrationCount = event.registrations ? event.registrations.length : 0;
    const spotsLeft = event.totalSlots - registrationCount;

    return `
      <tr>
        <td class="cell-title">
          <span class="event-title">${escapeHtml(event.title)}</span>
          <span class="event-meta">${formattedDate}</span>
        </td>
        <td class="cell-slots">
          <span class="slots-info">
            ${registrationCount}/${event.totalSlots}
          </span>
          <span class="slots-bar">
            <span class="slots-filled" style="width: ${(registrationCount / event.totalSlots * 100) || 0}%"></span>
          </span>
        </td>
        <td class="cell-actions">
          <button class="btn-small btn-info" onclick="viewRegistrations('${event.id}', ${escapeHtml(JSON.stringify(event))})">
            👥 View
          </button>
          <button class="btn-small btn-warning" onclick="showEditEventModal(${escapeHtml(JSON.stringify(event))})">
            ✏️ Edit
          </button>
          <button class="btn-small btn-danger" onclick="showDeleteConfirm('${event.id}', ${escapeHtml(JSON.stringify(event))})">
            🗑️ Delete
          </button>
        </td>
      </tr>
    `;
  }).join('');

  container.innerHTML = `
    <table class="data-table">
      <thead>
        <tr>
          <th>Event</th>
          <th>Registrations</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        ${rows}
      </tbody>
    </table>
  `;
}

/**
 * Show create event modal
 */
function showCreateEventModal() {
  resetEventForm();
  document.getElementById('eventModalTitle').textContent = 'New Event';
  document.getElementById('eventForm').dataset.eventId = '';
  openModal('eventModal');
}

/**
 * Show edit event modal
 */
function showEditEventModal(event) {
  document.getElementById('eventModalTitle').textContent = 'Edit Event';
  document.getElementById('eventTitle').value = event.title;
  document.getElementById('eventDescription').value = event.description;
  document.getElementById('eventImage').value = event.imageUrl || '';
  document.getElementById('eventCountdown').checked = event.enableCountdown || false;
  document.getElementById('eventSlots').value = event.totalSlots;

  // Format datetime for input
  const date = new Date(event.datetime);
  const isoString = date.toISOString().slice(0, 16);
  document.getElementById('eventDate').value = isoString;

  document.getElementById('eventForm').dataset.eventId = event.id;
  document.getElementById('eventError').classList.add('hidden');

  openModal('eventModal');
}

/**
 * Handle event form submission (create or update)
 */
async function handleEventFormSubmit(e) {
  e.preventDefault();

  const eventId = e.target.dataset.eventId;
  const title = document.getElementById('eventTitle').value.trim();
  const description = document.getElementById('eventDescription').value.trim();
  const datetime = document.getElementById('eventDate').value;
  const totalSlots = parseInt(document.getElementById('eventSlots').value);
  const imageUrl = document.getElementById('eventImage').value.trim();
  const enableCountdown = document.getElementById('eventCountdown').checked;

  const errorEl = document.getElementById('eventError');
  errorEl.classList.add('hidden');

  if (!title || !description || !datetime || totalSlots < 1) {
    showError(errorEl, 'Please fill in all required fields.');
    return;
  }

  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true;
  btn.textContent = eventId ? 'Updating...' : 'Creating...';

  try {
    const payload = {
      title,
      description,
      datetime: new Date(datetime).toISOString(),
      imageUrl: imageUrl || null,
      totalSlots,
      enableCountdown
    };

    if (eventId) {
      await API.updateEvent(eventId, payload);
    } else {
      await API.createEvent(payload);
    }

    closeModal('eventModal');
    await loadAllEvents();
  } catch (error) {
    showError(errorEl, error.message || 'Failed to save event');
  } finally {
    btn.disabled = false;
    btn.textContent = eventId ? 'Update Event' : 'Save Event';
  }
}

/**
 * Show delete confirmation modal
 */
function showDeleteConfirm(eventId, event) {
  currentEventId = eventId;
  document.getElementById('deleteEventName').textContent = event.title;
  document.getElementById('deletePassword').value = '';
  document.getElementById('deleteError').classList.add('hidden');
  openModal('deleteConfirmModal');
}

/**
 * Handle event deletion
 */
async function handleDeleteEvent() {
  const password = document.getElementById('deletePassword').value;
  const errorEl = document.getElementById('deleteError');

  if (!password) {
    showError(errorEl, 'Please enter your password.');
    return;
  }

  const btn = document.getElementById('confirmDeleteBtn');
  btn.disabled = true;
  btn.textContent = 'Deleting...';

  try {
    await API.deleteEvent(currentEventId, password);
    closeModal('deleteConfirmModal');
    await loadAllEvents();
  } catch (error) {
    showError(errorEl, error.message || 'Failed to delete event');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Delete Permanently';
  }
}

/**
 * View registrations for an event
 */
async function viewRegistrations(eventId, event) {
  currentEventId = eventId;
  document.getElementById('registrationsTitle').textContent = `${event.title} — Registrations`;
  document.getElementById('registrationsSearch').value = '';
  
  try {
    currentEventRegistrations = event.registrations || [];
    renderRegistrationsTable(currentEventRegistrations);
    openModal('registrationsModal');
  } catch (error) {
    console.error('Failed to load registrations:', error);
  }
}

/**
 * Render registrations table
 */
function renderRegistrationsTable(registrations, filtered = null) {
  const container = document.getElementById('registrationsTableContainer');
  const dataToShow = filtered || registrations;

  if (!dataToShow || dataToShow.length === 0) {
    container.innerHTML = '<p class="empty-state">No registrations yet</p>';
    return;
  }

  const rows = dataToShow.map(reg => {
    const date = new Date(reg.createdAt);
    const formattedDate = date.toLocaleDateString('en-PK', { 
      month: 'short', 
      day: 'numeric', 
      year: '2-digit' 
    });

    return `
      <tr>
        <td>${escapeHtml(reg.name)}</td>
        <td>${escapeHtml(reg.email)}</td>
        <td>${escapeHtml(reg.phone || '—')}</td>
        <td>${formattedDate}</td>
      </tr>
    `;
  }).join('');

  container.innerHTML = `
    <table class="data-table registrations-table">
      <thead>
        <tr>
          <th>Name</th>
          <th>Email</th>
          <th>Phone</th>
          <th>Joined</th>
        </tr>
      </thead>
      <tbody>
        ${rows}
      </tbody>
    </table>
  `;
}

/**
 * Search registrations
 */
document.addEventListener('DOMContentLoaded', () => {
  const searchInput = document.getElementById('registrationsSearch');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      const query = e.target.value.toLowerCase();
      const filtered = currentEventRegistrations.filter(reg =>
        reg.name.toLowerCase().includes(query) ||
        reg.email.toLowerCase().includes(query)
      );
      renderRegistrationsTable(currentEventRegistrations, filtered);
    });
  }
});

/**
 * Export registrations to XLS
 */
function exportRegistrationsToXls() {
  if (!currentEventRegistrations || currentEventRegistrations.length === 0) {
    alert('No registrations to export');
    return;
  }

  const rows = [
    ['Name', 'Email', 'Phone', 'Joined Date']
  ];

  currentEventRegistrations.forEach(reg => {
    const date = new Date(reg.createdAt).toLocaleDateString('en-PK');
    rows.push([
      reg.name,
      reg.email,
      reg.phone || '—',
      date
    ]);
  });

  const csv = rows
    .map(row => row
      .map(cell => {
        const escaped = String(cell).replace(/"/g, '""');
        return `"${escaped}"`;
      })
      .join(',')
    )
    .join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  
  const eventTitle = document.getElementById('registrationsTitle').textContent.split(' —')[0];
  link.setAttribute('href', url);
  link.setAttribute('download', `${eventTitle}_registrations_${new Date().toISOString().split('T')[0]}.csv`);
  link.style.visibility = 'hidden';
  
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Modal helpers
 */
function openModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.classList.add('active');
}

function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.classList.remove('active');
}

function resetEventForm() {
  document.getElementById('eventForm').reset();
  document.getElementById('eventError').classList.add('hidden');
}

function showError(element, message) {
  element.textContent = message;
  element.classList.remove('hidden');
}

function escapeHtml(text) {
  if (typeof text !== 'string') return '';
  const map = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  };
  return text.replace(/[&<>"']/g, m => map[m]);
}
