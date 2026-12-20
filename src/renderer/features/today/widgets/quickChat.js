// Today widget: quick chat over LMS messages. Recent conversations, a thread view and a reply box,
// powered by an installed messaging / LMS addon.
(function attachPolyKitQuickChatWidget(root) {
  'use strict';
  const TODAY_WIDGETS = root.PolyKitTodayWidgets?.getRegistry('today');
  if (!TODAY_WIDGETS) return;

  function nameOf(conv, myId) {
    const explicit = String(conv?.name || '').trim();
    if (explicit && explicit.toLowerCase() !== 'conversation') return explicit;
    const members = Array.isArray(conv?.members) ? conv.members : [];
    const others = members.filter((m) => Number(m?.id) !== Number(myId)).map((m) => String(m?.fullname || '').trim()).filter(Boolean);
    if (others.length) return others.join(', ');
    if (Number(conv?.type) === 3) return 'Personal space';
    return String(conv?.subname || '').trim() || 'Direct message';
  }

  const lastText = (conv) => String(conv?.messages?.[0]?.text || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

  async function conversations(w, force = false) {
    if (!force && w.state.notifications?.conversations) return w.state.notifications.conversations;
    const res = await w.polykit?.moodle?.notifications?.(force).catch(() => null);
    if (!res?.success) return null;
    w.state.notifications = res.data || {};
    return w.state.notifications.conversations || [];
  }

  async function renderList(w, force = false) {
    const { esc } = w;
    w.thread = null;
    const body = w.root.querySelector('.pk-chat-body');
    w.root.querySelector('.pk-chat-title').textContent = 'Quick chat';
    w.root.querySelector('[data-chat="back"]').classList.add('hidden');
    if (!w.state.user && !w.state.notifications) {
      body.innerHTML = '<div class="pk-muted-text">Install and connect an LMS addon to chat here.</div>';
      return;
    }
    const list = await conversations(w, force);
    if (w.thread) return; // a conversation was opened meanwhile
    if (!list) {
      body.innerHTML = '<div class="pk-muted-text">Messages could not be loaded.</div>';
      return;
    }
    const myId = w.state.user?.userid;
    body.innerHTML = list.length
      ? `<div class="pk-list">${list.slice(0, 20).map((c) => `
          <button type="button" class="pk-row" data-chat-conv="${Number(c.id)}">
            <span class="pk-row-main">${esc(nameOf(c, myId))}${c.unreadcount ? ` <span class="pill pill-accent mono">${Number(c.unreadcount)}</span>` : ''}</span>
            <span class="pk-row-sub">${esc(lastText(c) || 'No messages yet')}</span>
          </button>`).join('')}</div>`
      : '<div class="pk-muted-text">No conversations yet.</div>';
  }

  async function openThread(w, convId, force = false) {
    const { esc } = w;
    const conv = (w.state.notifications?.conversations || []).find((c) => Number(c.id) === convId);
    w.thread = convId;
    const body = w.root.querySelector('.pk-chat-body');
    w.root.querySelector('.pk-chat-title').textContent = nameOf(conv, w.state.user?.userid);
    w.root.querySelector('[data-chat="back"]').classList.remove('hidden');
    if (!force) body.innerHTML = '<div class="pk-muted-text">Loading…</div>';
    const res = await w.polykit?.moodle?.conversationMessages?.(convId, force).catch(() => null);
    if (w.thread !== convId) return;
    if (!res?.success) {
      body.innerHTML = `<div class="pk-muted-text">${esc(res?.message || 'Could not load this conversation.')}</div>`;
      return;
    }
    const messages = res.messages || [];
    body.innerHTML = `
      <div class="pk-chat-thread">${messages.length
        ? messages.map((m) => `<div class="chat-bubble ${m.is_self ? 'is-self' : ''}">${!m.is_self && m.sender_name ? `<div class="pk-chat-sender">${esc(m.sender_name)}</div>` : ''}<div class="pk-chat-text">${esc(m.text)}</div><div class="pk-chat-time mono">${esc(m.date_formatted || '')}</div></div>`).join('')
        : '<div class="pk-muted-text">No messages yet. Say hello.</div>'}</div>
      <form class="pk-chat-compose">
        <input type="text" class="input" maxlength="2000" placeholder="Send a message…" aria-label="Message" />
        <button type="submit" class="btn btn-primary btn-sm">Send</button>
      </form>`;
    const thread = body.querySelector('.pk-chat-thread');
    thread.scrollTop = thread.scrollHeight;
    if (conv?.unreadcount && w.polykit?.moodle?.markConversationRead) {
      w.polykit.moodle.markConversationRead(convId).then(() => { conv.unreadcount = 0; }).catch(() => {});
    }
    if (!force) body.querySelector('input').focus({ preventScroll: true });
  }

  async function send(w, form) {
    const input = form.querySelector('input');
    const button = form.querySelector('button');
    const text = input.value.trim();
    if (!text || !w.thread) return;
    button.disabled = true;
    const res = await w.polykit?.moodle?.sendConversationMessage?.(w.thread, text).catch((err) => ({ success: false, message: err.message })) || { success: false, message: 'No messaging addon is installed.' };
    button.disabled = false;
    if (!res?.success) {
      w.toast(res?.message || 'Could not send the message');
      return;
    }
    input.value = '';
    await openThread(w, w.thread, true);
  }

  TODAY_WIDGETS.registerWidget({
    id: 'quick-chat',
    title: 'Quick chat',
    description: 'Read and reply to your course messages from Today.',
    order: 160,
    multiple: true,
    single: true,
    fill: true,
    defaultSize: { w: 4, h: 7 },
    minSize: { w: 3, h: 5 },
    create(doc) {
      const card = doc.createElement('div');
      card.className = 'card pk-chat';
      card.innerHTML = `
        <div class="section-heading">
          <span class="pk-chat-head"><button type="button" class="btn btn-ghost btn-xs hidden" data-chat="back" aria-label="Back to conversations">←</button><span class="pk-chat-title">Quick chat</span></span>
          <button type="button" class="btn btn-ghost btn-xs" data-chat="refresh">Refresh</button>
        </div>
        <div class="pk-chat-body"></div>`;
      return card;
    },
    mount(el, w) {
      el.addEventListener('click', (e) => {
        const conv = e.target.closest('[data-chat-conv]');
        if (conv) openThread(w, Number(conv.dataset.chatConv));
        else if (e.target.closest('[data-chat="back"]')) renderList(w);
        else if (e.target.closest('[data-chat="refresh"]')) (w.thread ? openThread(w, w.thread, true) : renderList(w, true));
      }, { signal: w.signal });
      el.addEventListener('submit', (e) => {
        e.preventDefault();
        send(w, e.target);
      }, { signal: w.signal });
      renderList(w);
    },
    update: (_data, w) => { if (!w.thread) renderList(w); },
  });
})(typeof window !== 'undefined' ? window : globalThis);
