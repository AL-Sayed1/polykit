// Desktop Kip's small tools: the speech bubble (which may be a button), the custom timer field, what is read from
// a drop on him, and the hearts and stars that fly off him.
(function (root) {
  'use strict';
  const Reminders = root.PolyKitKipReminders;
  const CENTRE_X = 230;
  const WINDOW_WIDTH = 460; // his window, in the same units
  const BUBBLE_MAX = 250; // as in 24-kip-pet.css
  const BUBBLE_TOP = 142; // where the card's lower edge sits: just above his head
  const BUBBLE_BELOW = 286; // or, with no room there, its upper edge: just under his body
  const ACT_LABELS = { tasks: 'Open tasks', pomodoro: 'Start round', course: 'Open course', timetable: 'See timetable', study: 'Open Study Hub', today: 'Open Today' };

  const IMAGE_MIMES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
  const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

  function create({ bubble, input, sparks, onAct, onMinutes, onCapture, onChange, onInputClose, scale }) {
    let bubbleTimer = null;
    let follow = null;
    const timers = new Set();

    /** Fits a box inside the part of his window that is on screen: near an edge it slides, and tucked it narrows. */
    function keepOnScreen(el) {
      if (el.hidden) return;
      const k = scale();
      const left = window.screen.availLeft || 0;
      // Never past the window either: anything outside it is cut off.
      const lo = Math.max(0, (left - window.screenX) / k);
      const hi = Math.min(WINDOW_WIDTH, (left + window.screen.availWidth - window.screenX) / k);
      if (el === bubble) el.style.maxWidth = `${Math.min(BUBBLE_MAX, Math.floor(hi - lo) - 8)}px`;
      const half = el.offsetWidth / 2;
      const x = Math.round(Math.min(Math.max(CENTRE_X, lo + half + 4), hi - half - 4));
      el.style.left = `${x}px`;
      el.style.setProperty('--tail', `${Math.round(Math.min(Math.max(CENTRE_X - x + half, 16), half * 2 - 16))}px`);
      const room = window.screenY + (BUBBLE_TOP - el.offsetHeight) * k >= (window.screen.availTop || 0);
      el.classList.toggle('is-below', el === bubble && !room);
    }

    function hide() {
      if (bubbleTimer) clearTimeout(bubbleTimer);
      if (follow) clearInterval(follow);
      bubbleTimer = follow = null;
      if (bubble.hidden) return;
      bubble.hidden = true;
      bubble.classList.remove('is-below');
      bubble.replaceChildren();
      onChange();
    }

    function show(nodes, ttlMs) {
      if (!input.hidden) return;
      bubble.replaceChildren(...nodes);
      bubble.hidden = false;
      keepOnScreen(bubble);
      if (bubbleTimer) clearTimeout(bubbleTimer);
      bubbleTimer = setTimeout(hide, ttlMs);
      // He may move under it (sliding out, or back to his edge): fit it again whenever he has.
      let at = null;
      if (follow) clearInterval(follow);
      follow = setInterval(() => {
        if (window.screenX === at) return;
        at = window.screenX;
        keepOnScreen(bubble);
        onChange();
      }, 200);
      onChange();
    }

    const button = (label, className, run) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = className;
      b.textContent = label;
      b.addEventListener('click', () => { hide(); run(); });
      return b;
    };
    const line = (tag, className, text) => {
      const el = document.createElement(tag);
      el.className = className;
      el.textContent = text;
      return el;
    };

    /** A card: an optional heading, the line, and a button when there is somewhere to go. */
    function say(text, ttlMs, act, title) {
      if (!text) return;
      const nodes = [line('p', 'pet-bubble-text', text)];
      if (title) nodes.unshift(line('p', 'pet-bubble-title', title));
      // A break action names itself ("Play a game"); other actions use their kind's label.
      const actLabel = act?.kind === 'break' && typeof act.label === 'string' && act.label ? act.label.slice(0, 30) : ACT_LABELS[act?.kind];
      if (act) nodes.push(button(actLabel || 'Open', 'pet-bubble-act', () => onAct(act)));
      if (act || title) {
        const close = button('\u00d7', 'pet-bubble-close', () => {});
        close.setAttribute('aria-label', 'Dismiss');
        nodes.push(close);
      }
      bubble.classList.toggle('has-close', Boolean(act || title));
      show(nodes, Math.min(ttlMs || (act ? 9000 : 6000), Reminders.MAX_SPEECH_MS));
    }

    const uriList = (transfer) => String(transfer.getData('text/uri-list') || '').split(/\r?\n/).filter((l) => !l.startsWith('#')).join('\n').trim();

    // A drop is read as a picture, plain text or a web link; main asks what to keep it as. Any other file is
    // refused without being read, and so is anything that looks like a path.
    async function read(transfer) {
      const refuse = () => say('I only take text, web links and pictures.', 5000);
      if (!transfer) return refuse();
      const files = [...(transfer.files || [])];
      if (files.length || [...transfer.types].includes('Files')) {
        const picture = files.find((f) => IMAGE_MIMES.includes(f.type) && f.size > 0 && f.size <= MAX_IMAGE_BYTES);
        const link = !picture && Reminders.safeDropText(uriList(transfer));
        if (link && link.kind === 'url') return onCapture(link);
        if (!picture) return refuse();
        const bytes = new Uint8Array(await picture.arrayBuffer());
        return onCapture({ kind: 'image', mime: picture.type, name: picture.name, bytes });
      }
      const uris = uriList(transfer);
      const found = Reminders.safeDropText(uris || transfer.getData('text/plain'));
      return found ? onCapture(found) : refuse();
    }

    /** The custom timer: a number of minutes, then Enter. */
    function openInput() {
      hide();
      input.hidden = false;
      const field = input.querySelector('input');
      field.value = '';
      keepOnScreen(input);
      field.focus();
      onChange();
    }

    function closeInput() {
      if (input.hidden) return;
      input.hidden = true;
      onChange();
    }

    input.addEventListener('submit', (e) => {
      e.preventDefault();
      const minutes = Number(input.querySelector('input').value);
      if (!Reminders.customMinutes(minutes)) return;
      closeInput();
      onInputClose();
      onMinutes(minutes);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      closeInput();
      onInputClose();
    });

    function burst(kind, count) {
      for (let i = 0; i < count; i += 1) {
        const s = document.createElement('span');
        s.className = `pet-spark is-${kind}`;
        s.style.setProperty('--dx', `${Math.round((i - (count - 1) / 2) * 26)}px`);
        s.style.setProperty('--d', `${i * 90}ms`);
        sparks.append(s);
        const t = setTimeout(() => { timers.delete(t); s.remove(); }, 1500);
        timers.add(t);
      }
    }

    // Both boxes hang from their bottom middle (translate -50% -100%), or from their top one below him.
    const rect = (el) => (el.hidden ? [] : [{ x: el.offsetLeft - el.offsetWidth / 2, y: el.offsetTop - (el.classList.contains('is-below') ? 0 : el.offsetHeight), width: el.offsetWidth, height: el.offsetHeight }]);

    return {
      say, read, hide, openInput, closeInput, burst,
      rects: () => [...rect(input), ...(bubble.querySelector('button') ? rect(bubble) : [])],
      destroy: () => {
        if (bubbleTimer) clearTimeout(bubbleTimer);
        if (follow) clearInterval(follow);
        timers.forEach(clearTimeout);
        timers.clear();
      },
    };
  }

  root.PolyKitKipPetTools = { create };
})(window);
