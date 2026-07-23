/**
 * Dashboard Logic
 * 
 * Handles:
 * - Session verification
 * - Loading statistics
 * - Displaying recent activity
 * - User greeting
 */

let currentUser = null;

/**
 * Initialize dashboard on page load
 */
window.addEventListener('DOMContentLoaded', async () => {
  // Require authentication
  const user = await requireAuth();
  if (!user) return;

  currentUser = user;
  setupUserGreeting();
  setupLogoutButtons();
  updateStatistics();
  loadRecentActivity();

  // Refresh data every 30 seconds
  setInterval(() => {
    updateStatistics();
    loadRecentActivity();
  }, 30000);
});

/**
 * Setup user greeting and profile info
 */
function setupUserGreeting() {
  const now = new Date().getHours();
  let greeting = 'Welcome back';
  if (now < 12) greeting = 'Good morning';
  else if (now < 18) greeting = 'Good afternoon';
  else greeting = 'Good evening';

  const userEmail = document.getElementById('userEmail');
  const userGreeting = document.getElementById('userGreeting');

  if (userEmail) userEmail.textContent = currentUser.email;
  if (userGreeting) userGreeting.textContent = `${greeting}, ${currentUser.email.split('@')[0]}! 👋`;
}

/**
 * Update statistics from API
 */
async function updateStatistics() {
  try {
    // Fetch all data in parallel
    const [events, orders, memberships] = await Promise.all([
      API.getEvents().catch(() => []),
      API.getOrders().catch(() => []),
      API.getMemberships().catch(() => [])
    ]);

    // Calculate stats
    const totalEvents = events.length || 0;
    const totalRegistrations = events.reduce((sum, e) => sum + (e.registrations?.length || 0), 0);
    const totalOrders = orders.length || 0;
    const totalMembers = memberships.filter(m => m.status === 'active').length || 0;

    // Update DOM
    document.getElementById('totalEvents').textContent = totalEvents;
    document.getElementById('totalRegistrations').textContent = totalRegistrations;
    document.getElementById('totalOrders').textContent = totalOrders;
    document.getElementById('totalMembers').textContent = totalMembers;
  } catch (error) {
    console.error('Failed to load statistics:', error);
  }
}

/**
 * Load and display recent activity
 */
async function loadRecentActivity() {
  try {
    // Load all data in parallel
    const [events, orders, memberships, announcements] = await Promise.all([
      API.getEvents().catch(() => []),
      API.getOrders().catch(() => []),
      API.getMemberships().catch(() => []),
      API.getAnnouncements().catch(() => [])
    ]);

    // Recent Registrations
    displayRecentRegistrations(events);

    // Recent Orders
    displayRecentOrders(orders);

    // Recent Memberships
    displayRecentMemberships(memberships);

    // Recent Announcements
    displayRecentAnnouncements(announcements);
  } catch (error) {
    console.error('Failed to load activity:', error);
  }
}

/**
 * Display recent registrations
 */
function displayRecentRegistrations(events) {
  const container = document.getElementById('recentRegistrations');
  const allRegistrations = [];

  // Flatten registrations from all events
  events.forEach(event => {
    if (event.registrations && Array.isArray(event.registrations)) {
      event.registrations.forEach(reg => {
        allRegistrations.push({
          ...reg,
          eventTitle: event.title
        });
      });
    }
  });

  // Sort by date (newest first)
  allRegistrations.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  // Take last 5
  const recent = allRegistrations.slice(0, 5);

  if (recent.length === 0) {
    container.innerHTML = '<p class="empty-state">No registrations yet</p>';
    return;
  }

  container.innerHTML = recent.map(reg => `
    <div class="activity-item">
      <div class="activity-icon">👟</div>
      <div class="activity-details">
        <p class="activity-title">${escapeHtml(reg.name)} registered</p>
        <p class="activity-meta">${escapeHtml(reg.eventTitle || 'Unknown event')} • ${formatDate(reg.createdAt)}</p>
      </div>
    </div>
  `).join('');
}

/**
 * Display recent orders
 */
function displayRecentOrders(orders) {
  const container = document.getElementById('recentOrders');

  // Sort by date (newest first)
  const sorted = [...orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  // Take last 5
  const recent = sorted.slice(0, 5);

  if (recent.length === 0) {
    container.innerHTML = '<p class="empty-state">No orders yet</p>';
    return;
  }

  container.innerHTML = recent.map(order => `
    <div class="activity-item">
      <div class="activity-icon">📦</div>
      <div class="activity-details">
        <p class="activity-title">Order #${order.id.substring(0, 8)}</p>
        <p class="activity-meta">
          <span class="status status-${order.status}">${escapeHtml(order.status)}</span> •
          PKR ${(order.totalPrice || 0).toLocaleString()} •
          ${formatDate(order.createdAt)}
        </p>
      </div>
    </div>
  `).join('');
}

/**
 * Display recent memberships
 */
function displayRecentMemberships(memberships) {
  const container = document.getElementById('recentMemberships');

  // Sort by date (newest first)
  const sorted = [...memberships].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  // Take last 5
  const recent = sorted.slice(0, 5);

  if (recent.length === 0) {
    container.innerHTML = '<p class="empty-state">No memberships yet</p>';
    return;
  }

  container.innerHTML = recent.map(member => `
    <div class="activity-item">
      <div class="activity-icon">👥</div>
      <div class="activity-details">
        <p class="activity-title">${escapeHtml(member.name)}</p>
        <p class="activity-meta">
          <span class="status status-${member.status}">${escapeHtml(member.status)}</span> •
          ${formatDate(member.createdAt)}
        </p>
      </div>
    </div>
  `).join('');
}

/**
 * Display recent announcements
 */
function displayRecentAnnouncements(announcements) {
  const container = document.getElementById('recentAnnouncements');

  // Sort by date (newest first)
  const sorted = [...announcements].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  // Take last 5
  const recent = sorted.slice(0, 5);

  if (recent.length === 0) {
    container.innerHTML = '<p class="empty-state">No announcements yet</p>';
    return;
  }

  container.innerHTML = recent.map(announce => `
    <div class="activity-item">
      <div class="activity-icon">📢</div>
      <div class="activity-details">
        <p class="activity-title">${escapeHtml(announce.title)}</p>
        <p class="activity-meta">${formatDate(announce.createdAt)}</p>
      </div>
    </div>
  `).join('');
}

/**
 * Format date for display
 */
function formatDate(dateString) {
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;

  // Format as short date
  return date.toLocaleDateString('en-PK', { month: 'short', day: 'numeric' });
}

/**
 * Escape HTML to prevent XSS
 */
function escapeHtml(text) {
  const map = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  };
  return text.replace(/[&<>"']/g, m => map[m]);
}

/**
 * Setup active nav item based on current page
 */
function setupActiveNav() {
  const currentPage = window.location.pathname.split('/').pop().replace('.html', '') || 'dashboard';
  const navItems = document.querySelectorAll('.nav-item');

  navItems.forEach(item => {
    const page = item.getAttribute('data-page');
    if (page === currentPage) {
      item.classList.add('active');
    } else {
      item.classList.remove('active');
    }
  });
}

window.addEventListener('DOMContentLoaded', setupActiveNav);
