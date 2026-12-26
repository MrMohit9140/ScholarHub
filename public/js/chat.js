(() => {
  const chatRoot = document.getElementById('chatApp');
  if (!chatRoot) return;

  const currentUserId = chatRoot.dataset.userId;
  let activeId = chatRoot.dataset.activeId || '';
  const messagesEl = document.getElementById('chatMessages');
  const headerTitle = document.getElementById('chatHeaderTitle');
  const headerStatus = document.getElementById('chatHeaderStatus');
  const typingEl = document.getElementById('typingIndicator');
  const form = document.getElementById('chatForm');
  const input = document.getElementById('chatInput');
  const loadMoreBtn = document.getElementById('loadMoreMsgs');

  let oldestTs = null;
  let socket = null;
  let typingTimeout = null;

  function escapeText(text) {
    const d = document.createElement('div');
    d.textContent = text;
    return d.innerHTML;
  }

  function formatTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function renderMessage(msg, prepend = false) {
    const mine = msg.senderId === currentUserId;
    const bubble = document.createElement('div');
    bubble.className = `msg-bubble ${mine ? 'mine' : ''}`;
    bubble.dataset.msgId = msg._id;

    const senderHtml = !mine ? `<div class="text-xs" style="font-weight:600;margin-bottom:2px;color:var(--accent)">${escapeText(msg.senderName || 'Student')}</div>` : '';
    const readCount = Array.isArray(msg.readBy) ? msg.readBy.length : 1;
    const receipt = mine ? `<span>${readCount > 1 ? '✓✓ Read' : '✓ Sent'}</span>` : '';

    bubble.innerHTML = `${senderHtml}<div>${escapeText(msg.body)}</div><div class="msg-meta"><span>${formatTime(msg.createdAt)}</span>${receipt}</div>`;

    if (prepend) {
      messagesEl.insertBefore(bubble, messagesEl.firstChild);
    } else {
      messagesEl.appendChild(bubble);
    }
  }

  async function loadMessages(convId, before = null) {
    if (!convId || !messagesEl) return;
    try {
      const qs = before ? `?before=${encodeURIComponent(before)}&limit=30` : '?limit=30';
      const res = await fetch(`/api/conversations/${encodeURIComponent(convId)}/messages${qs}`, { credentials: 'same-origin' });
      const data = await res.json();
      if (!data.ok) {
        messagesEl.innerHTML = `<div class="empty-state"><p>${escapeText(data.error || 'Cannot load messages.')}</p></div>`;
        return;
      }

      if (!before) {
        messagesEl.innerHTML = '';
        if (headerTitle) {
          const conv = data.conversation;
          const others = conv.participants.filter(p => p._id !== currentUserId);
          headerTitle.textContent = conv.type === 'group' ? (conv.name || 'Study Group') : (others[0] ? others[0].name : 'Student');
          if (headerStatus) {
            headerStatus.textContent = conv.type === 'group'
              ? `${conv.participants.length} members`
              : (others[0] && others[0].online ? 'Online now' : 'Offline');
          }
        }
      }

      if (data.messages.length === 0 && !before) {
        messagesEl.innerHTML = '<div class="empty-state" style="margin:auto"><h3>Say hello!</h3><p>Start the conversation below. Messages are saved securely.</p></div>';
      } else {
        if (before) {
          const prevHeight = messagesEl.scrollHeight;
          [...data.messages].reverse().forEach(m => renderMessage(m, true));
          messagesEl.scrollTop = messagesEl.scrollHeight - prevHeight;
        } else {
          data.messages.forEach(m => renderMessage(m, false));
          messagesEl.scrollTop = messagesEl.scrollHeight;
        }
        oldestTs = data.messages[0] ? data.messages[0].createdAt : oldestTs;
      }

      if (loadMoreBtn) loadMoreBtn.style.display = data.hasMore ? 'inline-flex' : 'none';
      if (socket) socket.emit('messages:read', { conversationId: convId });
    } catch (_) {
      if (!before) messagesEl.innerHTML = '<div class="empty-state"><p>Error loading conversation.</p></div>';
    }
  }

  // Initialize Socket.IO if client script loaded
  if (typeof window.io === 'function') {
    socket = window.io({ withCredentials: true });

    socket.on('connect', () => {
      if (activeId) socket.emit('conversation:join', activeId);
    });

    socket.on('message:new', msg => {
      if (msg.conversationId === activeId) {
        const empty = messagesEl.querySelector('.empty-state');
        if (empty) empty.remove();
        renderMessage(msg, false);
        messagesEl.scrollTop = messagesEl.scrollHeight;
        if (msg.senderId !== currentUserId) {
          socket.emit('messages:read', { conversationId: activeId });
        }
      }
    });

    socket.on('conversation:updated', info => {
      const item = document.querySelector(`[data-conv-id="${info.conversationId}"]`);
      if (item) {
        const preview = item.querySelector('.chat-item-preview');
        if (preview) preview.textContent = info.lastMessageText || 'No messages yet';
        const badge = item.querySelector('.unread-badge');
        if (badge) {
          const show = info.conversationId !== activeId && info.unreadCount > 0;
          badge.textContent = String(info.unreadCount || 0);
          badge.style.display = show ? 'inline-flex' : 'none';
        }
      }
    });

    socket.on('typing:update', payload => {
      if (!typingEl || payload.conversationId !== activeId || payload.userId === currentUserId) return;
      typingEl.textContent = payload.typing ? `${payload.name || 'Someone'} is typing...` : '';
    });

    socket.on('presence:update', ({ userId, online }) => {
      document.querySelectorAll(`[data-presence-user="${userId}"]`).forEach(dot => {
        dot.classList.toggle('online', Boolean(online));
      });
    });

    socket.on('messages:read', ({ conversationId }) => {
      if (conversationId !== activeId) return;
      messagesEl.querySelectorAll('.msg-bubble.mine .msg-meta span:last-child').forEach(el => {
        el.textContent = '✓✓ Read';
      });
    });
  }

  // Conversation switching
  document.querySelectorAll('[data-conv-id]').forEach(item => {
    item.addEventListener('click', e => {
      e.preventDefault();
      activeId = item.getAttribute('data-conv-id');
      oldestTs = null;
      document.querySelectorAll('[data-conv-id]').forEach(el => el.classList.remove('active'));
      item.classList.add('active');
      const badge = item.querySelector('.unread-badge');
      if (badge) badge.style.display = 'none';
      if (socket) socket.emit('conversation:join', activeId);
      const url = new URL(window.location.href);
      url.searchParams.set('c', activeId);
      window.history.replaceState({}, '', url);
      loadMessages(activeId);
    });
  });

  if (loadMoreBtn) {
    loadMoreBtn.addEventListener('click', () => {
      if (activeId && oldestTs) loadMessages(activeId, oldestTs);
    });
  }

  if (input) {
    input.addEventListener('input', () => {
      if (!socket || !activeId) return;
      socket.emit('typing:start', { conversationId: activeId });
      clearTimeout(typingTimeout);
      typingTimeout = setTimeout(() => {
        socket.emit('typing:stop', { conversationId: activeId });
      }, 1500);
    });
  }

  if (form) {
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (!activeId || !input) return;
      const body = input.value.trim();
      if (!body) return;
      input.value = '';
      if (socket && socket.connected) {
        socket.emit('typing:stop', { conversationId: activeId });
        socket.emit('message:send', { conversationId: activeId, body }, ack => {
          if (ack && !ack.ok) {
            window.shToast(ack.error || 'Message failed.');
          }
        });
      } else {
        // REST fallback
        try {
          const res = await window.shFetch(`/api/conversations/${encodeURIComponent(activeId)}/messages`, {
            method: 'POST',
            body: JSON.stringify({ body })
          });
          const data = await res.json();
          if (data.ok) {
            const empty = messagesEl.querySelector('.empty-state');
            if (empty) empty.remove();
            renderMessage(data.message, false);
            messagesEl.scrollTop = messagesEl.scrollHeight;
          } else {
            window.shToast(data.error || 'Failed to send message.');
          }
        } catch (_) {
          window.shToast('Connection error.');
        }
      }
    });
  }

  if (activeId) {
    loadMessages(activeId);
  }
})();
