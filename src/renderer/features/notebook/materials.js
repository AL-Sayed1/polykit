// PolyKit renderer feature: the Linked Course Materials strip of the open note, and its picker.
(function attachPolyKitFeatureNotebookMaterials(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');

  const MAX_PICKER_FILES = 300;
  const CHIPS = 2; // more files than this share one button that opens a list

  const factory = pkRegistry.define('notebookMaterials', function createNotebookMaterialsFeature(appCtx) {
    const { polykit, $, esc, toast } = appCtx;
    let note = null;
    let list = [];
    let ticket = 0;
    let open = false; // the list of files

    const target = () => (note.kind === 'journal' ? { date: note.id } : { pageId: note.id });
    const extension = (m) => (/\.([a-z0-9]{1,5})$/i.exec(m.kind === 'attachment' ? m.ref : m.name)?.[1] || '').toLowerCase();
    const TYPES = { pdf: 'pdf', ppt: 'slides', pptx: 'slides', odp: 'slides', doc: 'word', docx: 'word', odt: 'word', rtf: 'word', png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image', svg: 'image' };
    const typeOf = (m) => TYPES[extension(m)] || 'file';

    function render() {
      const host = $('nb-materials');
      if (!host) return;
      host.classList.toggle('hidden', !list.length);
      const icon = pkRoot.PolyKitIcons.svg;
      const buttons = () => [...host.querySelectorAll('button')];
      const focused = buttons().indexOf(document.activeElement);
      if (list.length <= CHIPS) open = false;
      const verb = (m) => (m.readable ? 'Read beside this note' : m.previewable ? 'Preview' : 'Open in default app');
      const items = list.map((m, i) => `<span class="pk-nb-material" role="listitem" data-index="${i}" data-type="${esc(typeOf(m))}">
          <button type="button" class="pk-nb-material-open" data-act="open" title="${verb(m)}: ${esc(m.name)}">
            <span class="pk-nb-material-icon">${icon(typeOf(m) === 'image' ? 'image' : 'file', 14)}</span><span class="pk-nb-material-name" dir="auto">${esc(m.name)}</span>
          </button>
          <button type="button" class="pk-nb-material-side" data-act="external" aria-label="Open ${esc(m.name)} in its default app" title="Open in default app">${icon('external', 13)}</button>
          <button type="button" class="pk-nb-material-side" data-act="remove" aria-label="Remove the link to ${esc(m.name)}" title="Remove link">${icon('close', 13)}</button>
        </span>`).join('');
      host.innerHTML = list.length <= CHIPS ? items : `
        <button type="button" class="pk-nb-files-btn" data-files="toggle" aria-expanded="${open}" aria-controls="nb-files">${icon('file', 14)}${list.length} files${icon('down', 12)}</button>
        ${open ? `<div class="pk-nb-files" id="nb-files">
          <div class="pk-nb-files-list">${items}</div>
          <div class="pk-nb-files-add">${icon('attach', 14)}Add<button type="button" data-files="local">From this computer…</button><button type="button" data-files="course">From a course…</button></div>
        </div>` : ''}`;
      // Drawn again under the keyboard, for example after a file was removed: it stays where it was.
      if (focused >= 0) buttons()[Math.min(focused, buttons().length - 1)]?.focus();
    }

    /** Opens or closes the list of files. */
    function toggleList(on, { focus = true } = {}) {
      if (open === on) return;
      open = on;
      render();
      if (focus) $('nb-materials').querySelector(on ? '.pk-nb-material-open' : '.pk-nb-files-btn')?.focus();
    }

    /** Shows the materials of a note (`{ kind, id }`), or nothing. */
    async function show(next) {
      const same = note && next && note.kind === next.kind && note.id === next.id;
      note = next ? { kind: next.kind, id: next.id } : null;
      const mine = ++ticket;
      if (!same) {
        list = [];
        open = false;
        render();
      }
      if (!note) return;
      const res = await polykit.notebook.materials({ target: target() }).catch(() => null);
      if (mine !== ticket) return;
      list = res?.success ? res.materials : [];
      render();
    }

    const refresh = () => (note ? show(note) : Promise.resolve());

    function apply(res) {
      if (!res?.success) {
        if (!res?.canceled) toast(res?.message || 'That did not work');
        return false;
      }
      list = res.materials;
      render();
      return true;
    }

    async function openPicture(material, request) {
      if (material.kind === 'remote') toast(`Loading ${material.name}…`);
      const res = await polykit.notebook.openMaterial({ ...request, mode: 'preview' });
      if (!res?.success) {
        toast(res?.message || 'Could not preview this file.');
        return;
      }
      const body = document.createElement('div');
      body.className = 'doc-preview-body';
      body.append(Object.assign(document.createElement('img'), { className: 'doc-preview-img', src: res.previewUrl, alt: res.filename || material.name }));
      const action = await pkRoot.PolyKitSheet.open({
        title: material.name,
        body,
        wide: true,
        buttons: [
          { label: 'Open in default app', value: 'external' },
          { label: 'Close', primary: true, value: null },
        ],
      });
      if (action === 'external') openMaterial(material, true);
    }

    async function openMaterial(material, external) {
      const request = { target: target(), key: material.key };
      if (!external && material.readable) {
        await appCtx.features.reader.open(request, { beside: true, name: material.name });
        return;
      }
      if (!external && material.previewable) {
        await openPicture(material, request);
        return;
      }
      if (material.kind === 'remote') toast(`Opening ${material.name}…`);
      const res = await polykit.notebook.openMaterial({ ...request, mode: 'external' });
      if (!res.success) toast(res.message);
    }

    /** Attaches files dropped on the note, and opens the document when there was only one. */
    async function attachFiles(files) {
      if (!note) return;
      const list = await Promise.all(files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
      const res = await polykit.notebook.attachFiles({ target: target(), files: list }).catch((err) => ({ success: false, message: err.message }));
      if (apply(res)) openAdded(res.added);
    }

    function openAdded(added = []) {
      const material = added.length === 1 && list.find((m) => m.key === added[0]);
      if (material?.readable) openMaterial(material, false);
    }

    /* ------------------------------------------------------------ picking */

    /** A course of any connected LMS, then any of its files. Resolves with the chosen entries or null. */
    async function pickCourseFiles() {
      const res = await polykit.notebook.courses().catch((err) => ({ success: false, message: err.message }));
      if (!res?.success) {
        toast(res?.message || 'Could not load your courses.');
        return null;
      }
      const { courses } = res;
      const severalSites = new Set(courses.map((c) => c.provider)).size > 1;
      const body = document.createElement('div');
      body.className = 'pk-material-picker';
      body.innerHTML = `<select class="select" id="nb-pick-course" aria-label="Course">${courses.map((c, i) => `<option value="${i}">${esc(severalSites ? `${c.name} · ${c.providerLabel}` : c.name)}</option>`).join('')}</select>
        <input type="search" class="input" id="nb-pick-search" placeholder="Filter files" aria-label="Filter files" />
        <ul class="pk-material-files" id="nb-pick-files"></ul>`;
      const course = body.querySelector('#nb-pick-course');
      const search = body.querySelector('#nb-pick-search');
      const host = body.querySelector('#nb-pick-files');
      const picked = new Map();
      let files = [];
      let loading = 0;

      const draw = () => {
        const needle = search.value.trim().toLowerCase();
        const shown = files.filter((f) => !needle || `${f.name} ${f.section}`.toLowerCase().includes(needle)).slice(0, MAX_PICKER_FILES);
        let section = null;
        host.innerHTML = shown.map((f) => {
          const head = f.section === section ? '' : `<li class="pk-material-section" dir="auto">${esc(f.section)}</li>`;
          section = f.section;
          return `${head}<li><label><input type="checkbox" data-file="${files.indexOf(f)}"${picked.has(f.fileurl) ? ' checked' : ''} /> <span dir="auto">${esc(f.name)}</span></label></li>`;
        }).join('') || '<li class="pk-material-section">No files here.</li>';
      };

      const load = async () => {
        const mine = ++loading;
        const { provider, id } = courses[Number(course.value)];
        host.innerHTML = '<li class="pk-material-section">Loading…</li>';
        const contents = await polykit.notebook.courseFiles({ provider, courseId: id }).catch((err) => ({ success: false, message: err.message }));
        if (mine !== loading) return;
        if (!contents?.success) {
          host.innerHTML = `<li class="pk-material-section">${esc(contents?.message || 'Could not load this course.')}</li>`;
          return;
        }
        files = contents.files;
        draw();
      };

      course.addEventListener('change', load);
      search.addEventListener('input', draw);
      host.addEventListener('change', (e) => {
        const file = files[Number(e.target.dataset.file)];
        if (!file) return;
        if (e.target.checked) picked.set(file.fileurl, file);
        else picked.delete(file.fileurl);
      });
      load();
      return pkRoot.PolyKitSheet.open({
        title: 'Link course files',
        body,
        wide: true,
        buttons: [
          { label: 'Cancel', value: null },
          { label: 'Link selected', primary: true, value: () => (picked.size ? [...picked.values()].map(({ section, ...entry }) => entry) : undefined) },
        ],
      });
    }

    async function attach() {
      if (!note) {
        toast('Open a page or journal day first');
        return;
      }
      const from = await pkRoot.PolyKitSheet.open({
        title: 'Attach course materials',
        buttons: [
          { label: 'Cancel', value: null },
          { label: 'From this computer…', value: 'local' },
          { label: 'From a course…', value: 'course', primary: true },
        ],
      });
      if (from) await attachFrom(from);
    }

    async function attachFrom(from) {
      const where = target();
      if (from === 'local') {
        const res = await polykit.notebook.attachMaterial({ target: where });
        if (apply(res)) openAdded(res.added);
        return;
      }
      const add = await pickCourseFiles();
      if (add) apply(await polykit.notebook.linkMaterial({ target: where, add }));
    }

    $('nb-materials')?.addEventListener('click', async (e) => {
      const files = e.target.closest('[data-files]')?.dataset.files;
      if (files === 'toggle') toggleList(!open);
      else if (files) await attachFrom(files);
      const button = e.target.closest('[data-act]');
      const material = list[Number(button?.closest('[data-index]')?.dataset.index)];
      if (!material) return;
      if (button.dataset.act === 'remove') {
        apply(await polykit.notebook.linkMaterial({ target: target(), remove: material.key }));
        return;
      }
      toggleList(false, { focus: false });
      await openMaterial(material, button.dataset.act === 'external');
    });
    $('nb-materials')?.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !open) return;
      e.preventDefault();
      e.stopPropagation();
      toggleList(false);
    });
    document.addEventListener('pointerdown', (e) => {
      if (open && !e.target.closest?.('#nb-materials, .pk-sheet-backdrop')) toggleList(false, { focus: false });
    });

    return { show, refresh, attach, attachFiles };
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookMaterials', factory };
  }
})(typeof window !== 'undefined' ? window : globalThis);
