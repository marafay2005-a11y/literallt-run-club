/**
 * Admin Authentication Handler
 * 
 * Handles:
 * - Session verification on page load
 * - Login form submission
 * - TOTP token handling
 * - Logout functionality
 * - Session timeout detection
 */

/**
 * Check if user has an active session
 */
async function checkSession() {
  try {
    const session = await API.checkSession();
    return session && session.email;
  } catch (error) {
    // Not authenticated or session expired
    return false;
  }
}

/**
 * Handle login form submission
 */
async function handleLogin(event) {
  event.preventDefault();

  const form = document.getElementById('loginForm');
  const emailInput = document.getElementById('email');
  const passwordInput = document.getElementById('password');
  const totpInput = document.getElementById('totp');
  const totpGroup = document.getElementById('totpGroup');
  const errorMsg = document.getElementById('errorMsg');
  const submitBtn = form.querySelector('button[type="submit"]');

  // Hide error message
  errorMsg.classList.add('hidden');

  // Get form values
  const email = emailInput.value.trim();
  const password = passwordInput.value;
  const totp = totpInput.value.trim() || null;

  // Validate
  if (!email || !password) {
    showError(errorMsg, 'Please enter email and password.');
    return;
  }

  // Disable submit button
  submitBtn.disabled = true;
  submitBtn.textContent = 'Signing in...';

  try {
    // Attempt login
    const response = await API.login(email, password, totp);

    // Check if TOTP is required but not provided
    if (response.status === 'totp_required') {
      // Show TOTP input
      totpGroup.classList.remove('hidden');
      errorMsg.classList.add('hidden');
      passwordInput.disabled = true;
      submitBtn.disabled = false;
      submitBtn.textContent = 'Verify & Sign In';
      emailInput.focus();
      return;
    }

    // Success - session created, redirect to dashboard
    if (response.status === 'ok' || response.ok) {
      window.location.href = '/admin/dashboard.html';
      return;
    }

    // If we got here without redirecting, something's wrong
    showError(errorMsg, response.message || 'Login failed. Please try again.');
  } catch (error) {
    let message = 'Login failed. Please check your credentials.';

    if (error.data) {
      if (error.data.message) {
        message = error.data.message;
      } else if (error.data.error) {
        message = error.data.error;
      }
    } else if (error.message) {
      message = error.message;
    }

    showError(errorMsg, message);
  } finally {
    // Re-enable submit button
    submitBtn.disabled = false;
    submitBtn.textContent = 'Sign In';
  }
}

/**
 * Show error message
 */
function showError(element, message) {
  element.textContent = message;
  element.classList.remove('hidden');
}

/**
 * Logout handler
 */
async function handleLogout() {
  try {
    await API.logout();
    window.location.href = '/admin/login.html';
  } catch (error) {
    console.error('Logout error:', error);
    // Still redirect to login even if API fails
    window.location.href = '/admin/login.html';
  }
}

/**
 * Check authentication and redirect if needed
 * Call this on dashboard pages to ensure user is logged in
 */
async function requireAuth() {
  try {
    const session = await API.checkSession();
    if (!session) {
      window.location.href = '/admin/login.html';
      return null;
    }
    return session;
  } catch (error) {
    console.error('Auth check failed:', error);
    window.location.href = '/admin/login.html';
    return null;
  }
}

/**
 * Setup navigation logout buttons
 */
function setupLogoutButtons() {
  const logoutBtns = document.querySelectorAll('[data-action="logout"]');
  logoutBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      handleLogout();
    });
  });
}

/**
 * Handle keyboard events on login page
 */
function setupLoginKeyboardHandling() {
  const emailInput = document.getElementById('email');
  const passwordInput = document.getElementById('password');
  const totpInput = document.getElementById('totp');
  const form = document.getElementById('loginForm');

  if (emailInput) {
    // Move from email to password
    emailInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        passwordInput.focus();
      }
    });
  }

  if (passwordInput) {
    // Move from password to email (shift+tab handled by browser)
    // On Enter, submit if no TOTP needed, or move to TOTP
    passwordInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const totpGroup = document.getElementById('totpGroup');
        if (!totpGroup.classList.contains('hidden')) {
          totpInput.focus();
        } else {
          form.dispatchEvent(new Event('submit'));
        }
      }
    });
  }

  if (totpInput) {
    totpInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        form.dispatchEvent(new Event('submit'));
      }
    });

    // Auto-submit when 6 digits entered
    totpInput.addEventListener('input', (e) => {
      if (e.target.value.length === 6) {
        // Optional: auto-submit
        // form.dispatchEvent(new Event('submit'));
      }
    });
  }
}

/**
 * Initialize on page load
 */
window.addEventListener('DOMContentLoaded', () => {
  setupLogoutButtons();
  setupLoginKeyboardHandling();
});
