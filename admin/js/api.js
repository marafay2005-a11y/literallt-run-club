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
      const LOGIN_PATH = '/admin/login.html'; // adjust if your login path is different

      // Only redirect if we are NOT already on the login page
      if (currentPath !== LOGIN_PATH) {
        window.location.href = LOGIN_PATH;
      }
    } catch (e) {
      // In non-browser environments, just ignore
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

      // Handle session timeout (401 = unauthenticated, 440 = inactivity timeout)
      if (response.status === 401 || response.status === 440) {
        this.redirectToLoginIfNeeded();
        throw new Error('Session expired. Redirecting to login.');
      }

      // Handle forbidden (403)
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

  /**
   * GET request
   */
  async get(endpoint) {
    return this.request(endpoint, { method: 'GET' });
  },

  /**
   * POST request
   */
  async post(endpoint, body) {
    return this.request(endpoint, { method: 'POST', body });
  },

  /**
   * PATCH request
   */
  async patch(endpoint, body) {
    return this.request(endpoint, { method: 'PATCH', body });
  },

  /**
   * DELETE request
   */
  async delete(endpoint) {
    return this.request(endpoint, { method: 'DELETE' });
  },

  /**
   * LOGIN - POST /api/admin/login
   */
  async login(email, password, totp = null) {
    const body = { email, password };
    if (totp) body.token = totp;
    return this.post('/api/admin/login', body);
  },

  /**
   * LOGOUT - POST /api/admin/logout
   */
  async logout() {
    return this.post('/api/admin/logout', {});
  },

  /**
   * CHECK SESSION - GET /api/admin/session
   */
  async checkSession() {
    return this.get('/api/admin/session');
  },

  /**
   * TOTP SETUP - GET /api/admin/protected/totp/setup
   */
  async setupTotp() {
    return this.get('/api/admin/protected/totp/setup');
  },

  /**
   * TOTP ENABLE - POST /api/admin/protected/totp/enable
   */
  async enableTotp(token) {
    return this.post('/api/admin/protected/totp/enable', { token });
  },

  /**
   * GET EVENTS - GET /api/events
   */
  async getEvents() {
    return this.get('/api/events');
  },

  /**
   * CREATE EVENT - POST /api/admin/protected/events
   */
  async createEvent(body) {
    return this.post('/api/admin/protected/events', body);
  },

  /**
   * UPDATE EVENT - PATCH /api/admin/protected/events/:id
   */
  async updateEvent(id, body) {
    return this.patch(`/api/admin/protected/events/${id}`, body);
  },

  /**
   * DELETE EVENT - DELETE /api/admin/protected/events/:id
   */
  async deleteEvent(id, password) {
    return this.request(`/api/admin/protected/events/${id}`, { 
      method: 'DELETE', 
      body: { password } 
    });
  },

  /**
   * GET MERCHANDISE - GET /api/merchandise
   */
  async getMerchandise() {
    return this.get('/api/merchandise');
  },

  /**
   * CREATE MERCHANDISE - POST /api/admin/protected/merchandise
   */
  async createMerchandise(body) {
    return this.post('/api/admin/protected/merchandise', body);
  },

  /**
   * UPDATE MERCHANDISE - PATCH /api/admin/protected/merchandise/:id
   */
  async updateMerchandise(id, body) {
    return this.patch(`/api/admin/protected/merchandise/${id}`, body);
  },

  /**
   * DELETE MERCHANDISE - DELETE /api/admin/protected/merchandise/:id
   */
  async deleteMerchandise(id) {
    return this.delete(`/api/admin/protected/merchandise/${id}`);
  },

  /**
   * GET ORDERS - GET /api/admin/protected/orders
   */
  async getOrders() {
    return this.get('/api/admin/protected/orders');
  },

  /**
   * UPDATE ORDER STATUS - PATCH /api/admin/protected/orders/:id
   */
  async updateOrderStatus(id, status) {
    return this.patch(`/api/admin/protected/orders/${id}`, { status });
  },

  /**
   * GET MEMBERSHIPS - GET /api/admin/protected/memberships
   */
  async getMemberships() {
    return this.get('/api/admin/protected/memberships');
  },

  /**
   * UPDATE MEMBERSHIP - PATCH /api/admin/protected/memberships/:id
   */
  async updateMembership(id, body) {
    return this.patch(`/api/admin/protected/memberships/${id}`, body);
  },

  /**
   * GET GALLERY - GET /api/admin/protected/gallery
   */
  async getGallery() {
    return this.get('/api/admin/protected/gallery');
  },

  /**
   * CREATE GALLERY ITEM - POST /api/admin/protected/gallery
   */
  async createGalleryItem(body) {
    return this.post('/api/admin/protected/gallery', body);
  },

  /**
   * DELETE GALLERY ITEM - DELETE /api/admin/protected/gallery/:id
   */
  async deleteGalleryItem(id) {
    return this.delete(`/api/admin/protected/gallery/${id}`);
  },

  /**
   * GET TIMELINE - GET /api/admin/protected/timeline
   */
  async getTimeline() {
    return this.get('/api/admin/protected/timeline');
  },

  /**
   * CREATE TIMELINE ENTRY - POST /api/admin/protected/timeline
   */
  async createTimelineEntry(body) {
    return this.post('/api/admin/protected/timeline', body);
  },

  /**
   * UPDATE TIMELINE ENTRY - PATCH /api/admin/protected/timeline/:id
   */
  async updateTimelineEntry(id, body) {
    return this.patch(`/api/admin/protected/timeline/${id}`, body);
  },

  /**
   * DELETE TIMELINE ENTRY - DELETE /api/admin/protected/timeline/:id
   */
  async deleteTimelineEntry(id) {
    return this.delete(`/api/admin/protected/timeline/${id}`);
  },

  /**
   * GET TEAM - GET /api/admin/protected/team
   */
  async getTeam() {
    return this.get('/api/admin/protected/team');
  },

  /**
   * CREATE TEAM MEMBER - POST /api/admin/protected/team
   */
  async createTeamMember(body) {
    return this.post('/api/admin/protected/team', body);
  },

  /**
   * UPDATE TEAM MEMBER - PATCH /api/admin/protected/team/:id
   */
  async updateTeamMember(id, body) {
    return this.patch(`/api/admin/protected/team/${id}`, body);
  },

  /**
   * DELETE TEAM MEMBER - DELETE /api/admin/protected/team/:id
   */
  async deleteTeamMember(id) {
    return this.delete(`/api/admin/protected/team/${id}`);
  },

  /**
   * GET ANNOUNCEMENTS - GET /api/admin/protected/announcements
   */
  async getAnnouncements() {
    return this.get('/api/admin/protected/announcements');
  },

  /**
   * CREATE ANNOUNCEMENT - POST /api/admin/protected/announcements
   */
  async createAnnouncement(body) {
    return this.post('/api/admin/protected/announcements', body);
  },

  /**
   * UPDATE ANNOUNCEMENT - PATCH /api/admin/protected/announcements/:id
   */
  async updateAnnouncement(id, body) {
    return this.patch(`/api/admin/protected/announcements/${id}`, body);
  },

  /**
   * DELETE ANNOUNCEMENT - DELETE /api/admin/protected/announcements/:id
   */
  async deleteAnnouncement(id) {
    return this.delete(`/api/admin/protected/announcements/${id}`);
  },

  /**
   * GET SETTINGS - GET /api/admin/protected/settings
   */
  async getSettings() {
    return this.get('/api/admin/protected/settings');
  },

  /**
   * UPDATE SETTINGS - PATCH /api/admin/protected/settings
   */
  async updateSettings(body) {
    return this.patch('/api/admin/protected/settings', body);
  },

  /**
   * GET AUDIT LOGS - GET /api/admin/protected/audit-logs
   */
  async getAuditLogs() {
    return this.get('/api/admin/protected/audit-logs');
  },

  /**
   * IMAGE UPLOAD - POST /api/admin/protected/uploads
   * FormData with 'file' field
   */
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