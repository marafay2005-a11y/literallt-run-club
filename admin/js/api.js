/**
 * Admin API Wrapper
 * 
 * Handles:
 * - CSRF token fetching & caching
 * - Automatic token inclusion in mutating requests
 * - Error handling and response parsing
 * - Session timeout detection (401, 440)
 */

const API = {
  baseURL: '',
  csrfToken: null,
  csrfTokenPromise: null,

  /**
   * Helper: redirect to login only if not already there
   */
  redirectToLoginIfNeeded() {
    try {
      const currentPath = window.location.pathname;
      const LOGIN_PATH = '/admin/login.html'; // your login path

      if (currentPath !== LOGIN_PATH) {
        window.location.href = LOGIN_PATH;
      }
    } catch (e) {
      console.error('Redirect to login failed:', e);
    }
  },

  /**
   * Fetch and cache CSRF token
   */
  async getCsrfToken() {
    if (this.csrfToken) {
      return this.csrfToken;
    }

    if (this.csrfTokenPromise) {
      return this.csrfTokenPromise;
    }

    this.csrfTokenPromise = fetch(`${this.baseURL}/api/csrf-token`, {
      credentials: 'include'
    })
      .then(res => {
        if (!res.ok) throw new Error('Failed to fetch CSRF token');
        return res.json();
      })
      .then(data => {
        this.csrfToken = data.csrfToken;
        this.csrfTokenPromise = null;
        return this.csrfToken;
      })
      .catch(err => {
        console.error('CSRF token fetch failed:', err);
        this.csrfTokenPromise = null;
        throw err;
      });

    return this.csrfTokenPromise;
  },

  /**
   * Generic API request handler
   */
  async request(endpoint, options = {}) {
    const {
      method = 'GET',
      body = null,
      headers = {},
    } = options;

    const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);

    try {
      // Get CSRF token for mutating requests
      if (isMutating) {
        const token = await this.getCsrfToken();
        headers['X-CSRF-Token'] = token;
      }

      // Set default content type for JSON
      if (body && !headers['Content-Type']) {
        headers['Content-Type'] = 'application/json';
      }

      // Make request
      const response = await fetch(`${this.baseURL}${endpoint}`, {
        method,
        headers,
        body: body ? JSON.stringify(body) : null,
        credentials: 'include'
      });

      // Session timeout handling
      if (response.status === 401 || response.status === 440) {
        this.redirectToLoginIfNeeded();
        throw new Error('Session expired. Redirecting to login.');
      }

      // Forbidden
      if (response.status === 403) {
        throw new Error('Access denied. You do not have permission to perform this action.');
      }

      // Parse response
      const contentType = response.headers.get('content-type');
      let data;

      if (contentType && contentType.includes('application/json')) {
        data = await response.json();
      } else {
        data = await response.text();
      }

      // Handle errors
      if (!response.ok) {
        const error = new Error(data.message || data.error || `HTTP ${response.status}`);
        error.status = response.status;
        error.data = data;
        throw error;
      }

      return data;
    } catch (error) {
      console.error(`API ${method} ${endpoint}:`, error);
      throw error;
    }
  },

  async get(endpoint) {
    return this.request(endpoint, { method: 'GET' });
  },

  async post(endpoint, body) {
    return this.request(endpoint, { method: 'POST', body });
  },

  async patch(endpoint, body) {
    return this.request(endpoint, { method: 'PATCH', body });
  },

  async delete(endpoint) {
    return this.request(endpoint, { method: 'DELETE' });
  },

  // Auth endpoints
  async login(email, password, totp = null) {
    const body = { email, password };
    if (totp) body.token = totp;
    return this.post('/api/admin/login', body);
  },

  async logout() {
    return this.post('/api/admin/logout', {});
  },

  async checkSession() {
    return this.get('/api/admin/session');
  },

  // TOTP
  async setupTotp() {
    return this.get('/api/admin/protected/totp/setup');
  },

  async enableTotp(token) {
    return this.post('/api/admin/protected/totp/enable', { token });
  },

  // Events
  async getEvents() {
    return this.get('/api/events');
  },

  async createEvent(body) {
    return this.post('/api/admin/protected/events', body);
  },

  async updateEvent(id, body) {
    return this.patch(`/api/admin/protected/events/${id}`, body);
  },

  async deleteEvent(id, password) {
    return this.request(`/api/admin/protected/events/${id}`, {
      method: 'DELETE',
      body: { password }
    });
  },

  // Merchandise
  async getMerchandise() {
    return this.get('/api/merchandise');
  },

  async createMerchandise(body) {
    return this.post('/api/admin/protected/merchandise', body);
  },

  async updateMerchandise(id, body) {
    return this.patch(`/api/admin/protected/merchandise/${id}`, body);
  },

  async deleteMerchandise(id) {
    return this.delete(`/api/admin/protected/merchandise/${id}`);
  },

  // Orders
  async getOrders() {
    return this.get('/api/admin/protected/orders');
  },

  async updateOrderStatus(id, status) {
    return this.patch(`/api/admin/protected/orders/${id}`, { status });
  },

  // Memberships
  async getMemberships() {
    return this.get('/api/admin/protected/memberships');
  },

  async updateMembership(id, body) {
    return this.patch(`/api/admin/protected/memberships/${id}`, body);
  },

  // Gallery
  async getGallery() {
    return this.get('/api/admin/protected/gallery');
  },

  async createGalleryItem(body) {
    return this.post('/api/admin/protected/gallery', body);
  },

  async deleteGalleryItem(id) {
    return this.delete(`/api/admin/protected/gallery/${id}`);
  },

  // Timeline
  async getTimeline() {
    return this.get('/api/admin/protected/timeline');
  },

  async createTimelineEntry(body) {
    return this.post('/api/admin/protected/timeline', body);
  },

  async updateTimelineEntry(id, body) {
    return this.patch(`/api/admin/protected/timeline/${id}`, body);
  },

  async deleteTimelineEntry(id) {
    return this.delete(`/api/admin/protected/timeline/${id}`);
  },

  // Team
  async getTeam() {
    return this.get('/api/admin/protected/team');
  },

  async createTeamMember(body) {
    return this.post('/api/admin/protected/team', body);
  },

  async updateTeamMember(id, body) {
    return this.patch(`/api/admin/protected/team/${id}`, body);
  },

  async deleteTeamMember(id) {
    return this.delete(`/api/admin/protected/team/${id}`);
  },

  // Announcements
  async getAnnouncements() {
    return this.get('/api/admin/protected/announcements');
  },

  async createAnnouncement(body) {
    return this.post('/api/admin/protected/announcements', body);
  },

  async updateAnnouncement(id, body) {
    return this.patch(`/api/admin/protected/announcements/${id}`, body);
  },

  async deleteAnnouncement(id) {
    return this.delete(`/api/admin/protected/announcements/${id}`);
  },

  // Settings
  async getSettings() {
    return this.get('/api/admin/protected/settings');
  },

  async updateSettings(body) {
    return this.patch('/api/admin/protected/settings', body);
  },

  // Audit logs
  async getAuditLogs() {
    return this.get('/api/admin/protected/audit-logs');
  },

  // Image upload
  async uploadImage(file) {
    const formData = new FormData();
    formData.append('file', file);

    const csrfToken = await this.getCsrfToken();

    const response = await fetch(`${this.baseURL}/api/admin/protected/uploads`, {
      method: 'POST',
      headers: {
        'X-CSRF-Token': csrfToken
      },
      body: formData,
      credentials: 'include'
    });

    if (response.status === 401 || response.status === 440) {
      this.redirectToLoginIfNeeded();
      throw new Error('Session expired. Redirecting to login.');
    }

    if (response.status === 403) {
      throw new Error('Access denied.');
    }

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || data.error || `HTTP ${response.status}`);
    }

    return data;
  }
};

// Export for use in modules
if (typeof module !== 'undefined' && module.exports) {
  module.exports = API;
}