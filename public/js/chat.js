(function () {
  const root = document.getElementById('chatApp');
  if (!root || typeof io === 'undefined') return;

  const currentUserId = root.dataset.currentUserId;
  const csrfToken = root.dataset.csrf;
  let activeConversationId = root.dataset.activeConvId || '';

  const messagesEl = document.getElementById('chatMessages');
  const messageForm = document.getElementById('chatMessageForm');
  const messageInput = document.getElementById('chatMessageInput');
  const typingBanner = document.getElementById('typingIndicator');
  const connectionBanner = document.getElementById('socketStatusBanner');
  const userSearchInput = document.getElementById('chatUserSearch');
  const userSearchResults = document.getElementById('chatUserResults');
  const loadOlderBtn = document.getElementById('loadOlderBtn');

  const socket = io({ withCredentials: true });

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  function formatTime(iso) {
    if (!iso) return '';
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function appendMessage(msg, prepend) {
    if (!messagesEl) return;
    if (messagesEl.querySelector(`[data-msg-id="${msg._id}"]`)) return;

    const senderId = typeof msg.senderId === 'object' ? msg.senderId._id : msg.senderId;
    const senderName =
      typeof msg.senderId === 'object' ? msg.senderId.fullName : 'Student';
    const isMine = String(senderId) === String(currentUserId);
    const isSystem = msg.messageType === 'system';

    const row = document.createElement('div');
    row.className = `msg-row ${isSystem ? 'system' : isMine ? 'mine' : 'theirs'}`;
    row.setAttribute('data-msg-id', msg._id);
    row.setAttribute('data-created-at', msg.createdAt);

    const readCount = Array.isArray(msg.readBy) ? msg.readBy.length : 0;
    const readLabel = isMine && !isSystem ? (readCount > 1 ? ' · Read' : ' · Sent') : '';

    row.innerHTML = `
      <div class="msg-bubble">${escapeHtml(msg.messageText)}</div>
      <div class="msg-meta">${isSystem ? '' : escapeHtml(senderName) + ' · '}${formatTime(msg.createdAt)}${readLabel}</div>
    `;

    if (prepend) {
      messagesEl.insertBefore(row, messagesEl.firstChild);
    } else {
      messagesEl.appendChild(row);
      messagesEl.scrollTop = messagesEl.scrollHeight;
    }
  }

  if (messagesEl) {
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  socket.on('connect', () => {
    if (connectionBanner) {
      connectionBanner.style.display = 'none';
    }
    if (activeConversationId) {
      socket.emit('chat:join', { conversationId: activeConversationId });
      socket.emit('chat:read', { conversationId: activeConversationId });
    }
  });

  socket.on('disconnect', () => {
    if (connectionBanner) {
      connectionBanner.style.display = 'block';
      connectionBanner.textContent = 'Connection lost. Reconnecting to real-time chat...';
    }
  });

  socket.on('chat:message', (msg) => {
    if (String(msg.conversationId) === String(activeConversationId)) {
      appendMessage(msg, false);
      const senderId = typeof msg.senderId === 'object' ? msg.senderId._id : msg.senderId;
      if (String(senderId) !== String(currentUserId)) {
        socket.emit('chat:read', { conversationId: activeConversationId });
      }
    }

    if (
      document.hidden &&
      'Notification' in window &&
      window.Notification.permission === 'granted' &&
      String(msg.senderId?._id || msg.senderId) !== String(currentUserId)
    ) {
      new window.Notification(`ScholarHub message from ${msg.senderId?.fullName || 'Student'}`, {
        body: msg.messageText.slice(0, 100),
      });
    }
  });

  socket.on('chat:typing', (data) => {
    if (!typingBanner || String(data.conversationId) !== String(activeConversationId)) return;
    if (data.isTyping) {
      typingBanner.textContent = `${data.fullName} is typing...`;
    } else {
      typingBanner.textContent = '';
    }
  });

  socket.on('chat:conversation_updated', (data) => {
    const item = document.querySelector(`.chat-conv-item[data-conv-id="${data.conversationId}"]`);
    if (!item) return;
    const preview = item.querySelector('[data-conv-preview]');
    if (preview && data.lastMessage && data.lastMessage.text) {
      preview.textContent = data.lastMessage.text;
    }
    const badge = item.querySelector('[data-conv-unread]');
    if (badge && typeof data.unreadCount === 'number') {
      badge.textContent = data.unreadCount > 0 ? String(data.unreadCount) : '';
      badge.style.display = data.unreadCount > 0 ? 'inline-flex' : 'none';
    }
  });

  socket.on('presence:update', (data) => {
    document.querySelectorAll(`[data-user-dot="${data.userId}"]`).forEach((dot) => {
      dot.classList.toggle('online', Boolean(data.isOnline));
    });
  });

  if (messageForm && messageInput && activeConversationId) {
    let typingTimer = null;
    messageInput.addEventListener('input', () => {
      socket.emit('chat:typing', { conversationId: activeConversationId, isTyping: true });
      clearTimeout(typingTimer);
      typingTimer = setTimeout(() => {
        socket.emit('chat:typing', { conversationId: activeConversationId, isTyping: false });
      }, 1500);
    });

    messageForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = messageInput.value.trim();
      if (!text) return;

      socket.emit(
        'chat:message',
        { conversationId: activeConversationId, messageText: text },
        (ack) => {
          if (ack && ack.ok) {
            messageInput.value = '';
            socket.emit('chat:typing', { conversationId: activeConversationId, isTyping: false });
          } else if (ack && ack.error) {
            window.alert(ack.error);
          }
        }
      );
    });
  }

  // Load older messages pagination
  if (loadOlderBtn && messagesEl && activeConversationId) {
    loadOlderBtn.addEventListener('click', async () => {
      const firstMsg = messagesEl.querySelector('.msg-row');
      const before = firstMsg ? firstMsg.getAttribute('data-created-at') : '';
      const res = await fetch(
        `/chat/api/conversations/${activeConversationId}/messages?limit=30&before=${encodeURIComponent(before || '')}`
      );
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.messages)) {
        for (let i = data.messages.length - 1; i >= 0; i -= 1) {
          appendMessage(data.messages[i], true);
        }
      }
      if (!data.hasMore) {
        loadOlderBtn.style.display = 'none';
      }
    });
  }

  // Live user search for starting private chats
  if (userSearchInput && userSearchResults) {
    let searchTimeout = null;
    userSearchInput.addEventListener('input', () => {
      clearTimeout(searchTimeout);
      const q = userSearchInput.value.trim();
      if (!q) {
        userSearchResults.innerHTML = '';
        return;
      }
      searchTimeout = setTimeout(async () => {
        const res = await fetch(`/chat/api/users/search?q=${encodeURIComponent(q)}`);
        if (!res.ok) return;
        const data = await res.json();
        userSearchResults.innerHTML = '';
        (data.users || []).forEach((u) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn btn-secondary btn-sm';
          btn.style.width = '100%';
          btn.style.justifyContent = 'space-between';
          btn.style.marginTop = '0.35rem';
          btn.innerHTML = `<span>${escapeHtml(u.fullName)} (@${escapeHtml(u.username)})</span><span class="status-dot ${u.isOnline ? 'online' : ''}"></span>`;
          btn.addEventListener('click', async () => {
            const resp = await fetch('/chat/private', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-CSRF-Token': csrfToken,
                Accept: 'application/json',
              },
              body: JSON.stringify({ targetUserId: u._id }),
            });
            const payload = await resp.json();
            if (payload.ok && payload.conversation) {
              window.location.href = `/chat?c=${payload.conversation._id}`;
            } else if (payload.error) {
              window.alert(payload.error);
            }
          });
          userSearchResults.appendChild(btn);
        });
      }, 250);
    });
  }

  // Group creation modal
  const openGroupBtn = document.getElementById('openGroupModalBtn');
  const groupModal = document.getElementById('createGroupModal');
  const closeGroupBtn = document.getElementById('closeGroupModalBtn');
  if (openGroupBtn && groupModal) {
    openGroupBtn.addEventListener('click', () => groupModal.classList.add('open'));
  }
  if (closeGroupBtn && groupModal) {
    closeGroupBtn.addEventListener('click', () => groupModal.classList.remove('open'));
  }

  // Browser notification permission request button
  const notifPermBtn = document.getElementById('enableBrowserNotifBtn');
  if (notifPermBtn && 'Notification' in window) {
    if (window.Notification.permission === 'granted') {
      notifPermBtn.style.display = 'none';
    }
    notifPermBtn.addEventListener('click', async () => {
      const perm = await window.Notification.requestPermission();
      if (perm === 'granted') {
        notifPermBtn.style.display = 'none';
      }
    });
  }

  // Report modal
  const openReportBtn = document.getElementById('openReportModalBtn');
  const reportModal = document.getElementById('reportModal');
  const closeReportBtn = document.getElementById('closeReportModalBtn');
  const reportForm = document.getElementById('reportModalForm');
  if (openReportBtn && reportModal) {
    openReportBtn.addEventListener('click', () => reportModal.classList.add('open'));
  }
  if (closeReportBtn && reportModal) {
    closeReportBtn.addEventListener('click', () => reportModal.classList.remove('open'));
  }
  if (reportForm) {
    reportForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const formData = new FormData(reportForm);
      const body = Object.fromEntries(formData.entries());
      const res = await fetch('/chat/report', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (data.ok) {
        reportModal.classList.remove('open');
        reportForm.reset();
        window.alert('Report submitted for admin review.');
      } else {
        window.alert(data.error || 'Could not submit report.');
      }
    });
  }
})();
