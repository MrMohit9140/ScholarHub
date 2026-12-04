(function () {
  const toggleBtn = document.getElementById('navToggleBtn');
  const navCollapse = document.getElementById('navbarCollapse');
  if (toggleBtn && navCollapse) {
    toggleBtn.addEventListener('click', function () {
      navCollapse.classList.toggle('open');
    });
  }

  document.querySelectorAll('[data-dismiss-alert]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const alertEl = btn.closest('.alert');
      if (alertEl) alertEl.remove();
    });
  });

  document.querySelectorAll('form[data-confirm]').forEach(function (form) {
    form.addEventListener('submit', function (e) {
      const msg = form.getAttribute('data-confirm') || 'Are you sure?';
      if (!window.confirm(msg)) {
        e.preventDefault();
      }
    });
  });
})();
