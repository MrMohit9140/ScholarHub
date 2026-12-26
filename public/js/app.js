(() => {
  // Helper: CSRF token from meta tag
  function getCsrfToken() {
    const meta = document.querySelector('meta[name="csrf-token"]');
    return meta ? meta.getAttribute('content') : '';
  }

  window.shFetch = function shFetch(url, options = {}) {
    const headers = Object.assign(
      { 'Content-Type': 'application/json', 'x-csrf-token': getCsrfToken() },
      options.headers || {}
    );
    return fetch(url, Object.assign({ credentials: 'same-origin' }, options, { headers }));
  };

  // Toast helper
  window.shToast = function shToast(message) {
    let container = document.getElementById('toastContainer');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toastContainer';
      container.className = 'toast-container';
      document.body.appendChild(container);
    }
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 3200);
  };

  // Theme toggle (light / dark)
  const themeBtn = document.getElementById('themeToggle');
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem('sh-theme', theme); } catch (_) {}
    if (themeBtn) {
      themeBtn.setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
      const sun = themeBtn.querySelector('.icon-sun');
      const moon = themeBtn.querySelector('.icon-moon');
      if (sun && moon) {
        sun.style.display = theme === 'dark' ? 'block' : 'none';
        moon.style.display = theme === 'dark' ? 'none' : 'block';
      }
    }
  }
  applyTheme(document.documentElement.getAttribute('data-theme') || 'light');
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
    });
  }

  // Mobile nav drawer
  const mobileBtn = document.getElementById('mobileMenuToggle');
  const mobileMenu = document.getElementById('mobileMenu');
  if (mobileBtn && mobileMenu) {
    mobileBtn.addEventListener('click', () => {
      const open = mobileMenu.classList.toggle('open');
      mobileBtn.setAttribute('aria-expanded', String(open));
    });
  }

  // Scroll reveal
  const revealEls = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && revealEls.length > 0) {
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    revealEls.forEach(el => observer.observe(el));
  } else {
    revealEls.forEach(el => el.classList.add('visible'));
  }

  // Animated counters (real DB values from data-count)
  const counters = document.querySelectorAll('[data-count]');
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  counters.forEach(el => {
    const target = Number(el.getAttribute('data-count')) || 0;
    if (reduceMotion || target === 0) {
      el.textContent = target.toLocaleString('en-IN');
      return;
    }
    const start = performance.now();
    const duration = 850;
    function tick(now) {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(target * eased).toLocaleString('en-IN');
      if (p < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  });

  // Password show/hide toggles
  document.querySelectorAll('[data-pw-toggle]').forEach(btn => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.getAttribute('data-pw-toggle'));
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.textContent = show ? 'Hide' : 'Show';
    });
  });

  // Modal helpers
  document.querySelectorAll('[data-modal-open]').forEach(btn => {
    btn.addEventListener('click', () => {
      const modal = document.getElementById(btn.getAttribute('data-modal-open'));
      if (modal) modal.classList.add('open');
    });
  });
  document.querySelectorAll('[data-modal-close]').forEach(btn => {
    btn.addEventListener('click', () => {
      const modal = btn.closest('.modal-backdrop');
      if (modal) modal.classList.remove('open');
    });
  });
  document.querySelectorAll('.modal-backdrop').forEach(backdrop => {
    backdrop.addEventListener('click', e => {
      if (e.target === backdrop) backdrop.classList.remove('open');
    });
  });

  // Save/bookmark opportunity toggle
  document.querySelectorAll('[data-save-opp]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const oppId = btn.getAttribute('data-save-opp');
      try {
        const res = await window.shFetch(`/api/saved/${encodeURIComponent(oppId)}`, { method: 'POST' });
        if (res.status === 401) {
          window.location.href = '/home/login';
          return;
        }
        const data = await res.json();
        if (data.ok) {
          btn.classList.toggle('saved', data.saved);
          btn.setAttribute('aria-pressed', String(data.saved));
          btn.setAttribute('title', data.saved ? 'Remove bookmark' : 'Save opportunity');
          const label = btn.querySelector('[data-save-label]');
          if (label) label.textContent = data.saved ? 'Saved' : 'Save';
          window.shToast(data.message);
        } else {
          window.shToast(data.error || 'Could not update bookmark.');
        }
      } catch (_) {
        window.shToast('Network error while saving.');
      }
    });
  });

  // Dismissible alerts
  document.querySelectorAll('[data-alert-close]').forEach(btn => {
    btn.addEventListener('click', () => {
      const alert = btn.closest('.alert');
      if (alert) alert.remove();
    });
  });
})();
