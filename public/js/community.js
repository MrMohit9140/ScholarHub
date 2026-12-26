(() => {
  // Like toggle for community posts
  document.querySelectorAll('[data-like-post]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const postId = btn.getAttribute('data-like-post');
      try {
        const res = await window.shFetch(`/api/community/posts/${encodeURIComponent(postId)}/like`, { method: 'POST' });
        if (res.status === 401) {
          window.location.href = '/home/login';
          return;
        }
        const data = await res.json();
        if (data.ok) {
          btn.classList.toggle('btn-primary', data.liked);
          btn.classList.toggle('btn-secondary', !data.liked);
          const countEl = btn.querySelector('[data-like-count]');
          if (countEl) countEl.textContent = String(data.count);
        }
      } catch (_) {
        window.shToast('Could not update like right now.');
      }
    });
  });

  // Populate report modal
  const reportModal = document.getElementById('reportModal');
  const reportTargetType = document.getElementById('reportTargetType');
  const reportTargetId = document.getElementById('reportTargetId');
  document.querySelectorAll('[data-report-type]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (reportTargetType) reportTargetType.value = btn.getAttribute('data-report-type');
      if (reportTargetId) reportTargetId.value = btn.getAttribute('data-report-id');
      if (reportModal) reportModal.classList.add('open');
    });
  });

  // Live filter for student directory cards
  const studentFilter = document.getElementById('studentSearchInput');
  const studentCards = document.querySelectorAll('.student-card');
  const noStudentResults = document.getElementById('noStudentResults');
  if (studentFilter && studentCards.length > 0) {
    studentFilter.addEventListener('input', () => {
      const q = studentFilter.value.trim().toLowerCase();
      let visible = 0;
      studentCards.forEach(card => {
        const hay = (card.dataset.search || '').toLowerCase();
        const match = hay.includes(q);
        card.style.display = match ? '' : 'none';
        if (match) visible++;
      });
      if (noStudentResults) {
        noStudentResults.style.display = visible === 0 ? 'block' : 'none';
      }
    });
  }
})();
