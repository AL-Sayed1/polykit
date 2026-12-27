// Desktop Kip's small tools: the custom timer field, and what is read from something dropped on him.
(function (root) {
  'use strict';
  const Reminders = root.PolyKitKipReminders;
  const IMAGE_MIMES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
  const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

  const uriList = (transfer) => String(transfer.getData('text/uri-list') || '').split(/\r?\n/).filter((l) => !l.startsWith('#')).join('\n').trim();

  /**
   * A drop is read as a picture, plain text or a web link; main asks what to keep it as. Any other file is refused
   * without being read (null), and so is anything that looks like a path.
   */
  async function readDrop(transfer) {
    if (!transfer) return null;
    const files = [...(transfer.files || [])];
    if (files.length || [...transfer.types].includes('Files')) {
      const picture = files.find((f) => IMAGE_MIMES.includes(f.type) && f.size > 0 && f.size <= MAX_IMAGE_BYTES);
      if (picture) return { kind: 'image', mime: picture.type, name: picture.name, bytes: new Uint8Array(await picture.arrayBuffer()) };
      const link = Reminders.safeDropText(uriList(transfer));
      return link && link.kind === 'url' ? link : null;
    }
    return Reminders.safeDropText(uriList(transfer) || transfer.getData('text/plain')) || null;
  }

  /** The custom timer: a number of minutes, then Enter. onClose runs for Enter and Escape alike. */
  function createInput({ form, onMinutes, onClose, onChange }) {
    const field = form.querySelector('input');

    function open(left, top) {
      form.hidden = false;
      field.value = '';
      form.style.left = `${Math.round(left - form.offsetWidth / 2)}px`;
      form.style.top = `${Math.round(top - form.offsetHeight)}px`;
      field.focus();
      onChange();
    }

    function close() {
      if (form.hidden) return;
      form.hidden = true;
      onChange();
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const minutes = Number(field.value);
      if (!Reminders.customMinutes(minutes)) return;
      close();
      onClose();
      onMinutes(minutes);
    });
    form.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      close();
      onClose();
    });
    return { open, close, isOpen: () => !form.hidden };
  }

  root.PolyKitKipPetTools = { readDrop, createInput };
})(window);
