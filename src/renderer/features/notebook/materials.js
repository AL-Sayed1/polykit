// PolyKit renderer feature: the Linked Course Materials strip of the open note, and its picker.
(function attachPolyKitFeatureNotebookMaterials(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');

  const ICONS = { pdf: '📕', pptx: '📊', ppt: '📊', docx: '📝', doc: '📝', xlsx: '📈', png: '🖼', jpg: '🖼', jpeg: '🖼', gif: '🖼', webp: '🖼', svg: '🖼', zip: '🗜' };
  const MAX_PICKER_FILES = 300;

  const factory = pkRegistry.define('notebookMaterials', function createNotebookMaterialsFeature(appCtx) {
    const { polykit, $, esc, toast } = appCtx;
    let note = null;
    let list = [];
    let ticket = 0;

    const target = () => (note.kind === 'journal' ? { date: note.id } : { pageId: note.id });
    const extension = (m) => (/\.([a-z0-9]{1,5})$/i.exec(m.kind === 'attachment' ? m.ref : m.name)?.[1] || '').toLowerCase();

    function render() {
      const host = $('nb-materials');
      if (!host) return;
      host.classList.toggle('hidden', !list.length);
      host.innerHTML = list.map((m, i) => `<span class="pk-nb-material" data-index="${i}">
          <button type="button" class="pk-nb-material-open" data-act="open" title="${esc(m.previewable ? 'Preview' : 'Open in default app')}: ${esc(m.name)}">
            <span aria-hidden="true">${ICONS[extension(m)] || '📄'}</span><span class="pk-nb-material-name" dir="auto">${esc(m.name)}</span>
          </button>
          <button type="button" class="pk-nb-material-side" data-act="external" aria-label="Open ${esc(m.name)} in its default app" title="Open in default app">↗</button>
          <button type="button" class="pk-nb-material-side" data-act="remove" aria-label="Remove the link to ${esc(m.name)}" title="Remove link">✕</button>
        </span>`).join('');
    }

    /** Shows the materials of a note (`{ kind, id }`), or nothing. */
    async function show(next) {
      note = next ? { kind: next.kind, id: next.id } : null;
      const mine = ++ticket;
      list = [];
      render();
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

    async function openCoreDocPreview(material, request) {
      if (material.kind === 'remote') toast(`Loading ${material.name}…`);
      const res = await polykit.notebook.openMaterial({ ...request, mode: 'preview' });
      if (!res?.success) {
        toast(res?.message || 'Could not preview this file.');
        return;
      }
      const ext = String(res.ext || '').toLowerCase();
      const mime = String(res.mimetype || '').toLowerCase();
      const imgExts = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp'];
      const body = document.createElement('div');
      body.className = 'doc-preview-body';
      if (ext === '.pdf' || mime.includes('pdf')) {
        body.innerHTML = `<iframe class="doc-preview-iframe" src="${esc(res.previewUrl)}" title="${esc(res.filename || material.name)}"></iframe>`;
      } else if (imgExts.includes(ext) || mime.startsWith('image/')) {
        body.innerHTML = `<img class="doc-preview-img" src="${esc(res.previewUrl)}" alt="${esc(res.filename || material.name)}" />`;
      } else if (pkRoot.PolyKitAddonSurfaces?.view?.(body, { url: res.previewUrl, name: res.filename || material.name, ext })) {
        // Rendered by a registered addon viewer.
      } else if (typeof res.textContent === 'string') {
        body.innerHTML = `<pre class="doc-preview-pre">${esc(res.textContent)}</pre>`;
      } else {
        const extRes = await polykit.notebook.openMaterial({ ...request, mode: 'external' });
        if (!extRes?.success) toast(extRes?.message || 'Could not open file.');
        return;
      }
      const action = await pkRoot.PolyKitSheet.open({
        title: material.name,
        body,
        wide: true,
        buttons: [
          { label: 'Open in Default App ↗', value: 'external' },
          { label: 'Close', primary: true, value: null },
        ],
      });
      if (action === 'external') {
        const extRes = await polykit.notebook.openMaterial({ ...request, mode: 'external' });
        if (!extRes?.success) toast(extRes?.message || 'Could not open file.');
      }
    }

    async function openMaterial(material, external) {
      const request = { target: target(), key: material.key };
      const hub = pkRoot.PolyKitAddonSlots?.getCapability?.('coursework-hub');
      if (!external && material.previewable) {
        if (typeof hub?.openDocPreview === 'function') {
          hub.openDocPreview({
            title: material.name,
            meta: material.kind === 'remote' ? 'Course material' : 'Attached file',
            filename: material.name,
            resolve: () => polykit.notebook.openMaterial({ ...request, mode: 'preview' }),
          });
          return;
        }
        await openCoreDocPreview(material, request);
        return;
      }
      if (material.kind === 'remote') toast(`Opening ${material.name}…`);
      const res = await polykit.notebook.openMaterial({ ...request, mode: 'external' });
      if (!res.success) toast(res.message);
    }

    /* ------------------------------------------------------------ picking */

    /** A course, then any of its files. Resolves with the chosen entries or null. */
    async function pickFromMoodle() {
      const hub = pkRoot.PolyKitAddonSlots?.getCapability?.('coursework-hub');
      if (typeof hub?.pickCourseFile === 'function') {
        return hub.pickCourseFile();
      }
      if (!polykit?.moodle?.courses) {
        toast('Install and connect an LMS addon to link remote course files.');
        return null;
      }
      const res = await polykit.moodle.courses().catch((err) => ({ success: false, message: err.message }));
      if (!res?.success || !res.courses?.length) {
        toast(res?.message || 'Connect Moodle in Settings to link course files.');
        return null;
      }
      const courses = [...res.courses].sort((a, b) => Number(b.is_active) - Number(a.is_active));
      const body = document.createElement('div');
      body.className = 'pk-material-picker';
      body.innerHTML = `<select class="select" id="nb-pick-course" aria-label="Course">${courses.map((c) => `<option value="${Number(c.id)}">${esc(c.shortname || c.fullname)}</option>`).join('')}</select>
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
        const courseId = Number(course.value);
        host.innerHTML = '<li class="pk-material-section">Loading…</li>';
        const contents = await polykit?.moodle?.courseContents?.(courseId).catch((err) => ({ success: false, message: err.message })) || { success: false, message: 'No LMS addon is installed.' };
        if (mine !== loading) return;
        if (!contents.success) {
          host.innerHTML = `<li class="pk-material-section">${esc(contents.message || 'Could not load this course.')}</li>`;
          return;
        }
        files = (contents.sections || []).flatMap((s) => (s.modules || []).flatMap((m) => (m.files || [])
          .filter((f) => f.type === 'file' && f.fileurl)
          .map((f) => ({ kind: 'remote', provider: 'moodle', courseId, section: s.name || '', name: f.filename, fileurl: f.fileurl, mimetype: f.mimetype, size: f.filesize, timemodified: f.timemodified }))));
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
      const where = target();
      const from = await pkRoot.PolyKitSheet.open({
        title: 'Attach course materials',
        buttons: [
          { label: 'Cancel', value: null },
          { label: 'From this computer…', value: 'local' },
          { label: 'From a course…', value: 'moodle', primary: true },
        ],
      });
      if (!from) return;
      if (from === 'local') {
        apply(await polykit.notebook.attachMaterial({ target: where }));
        return;
      }
      const add = await pickFromMoodle();
      if (add) apply(await polykit.notebook.linkMaterial({ target: where, add }));
    }

    $('nb-materials')?.addEventListener('click', async (e) => {
      const button = e.target.closest('[data-act]');
      const material = list[Number(button?.closest('[data-index]')?.dataset.index)];
      if (!material) return;
      if (button.dataset.act === 'remove') apply(await polykit.notebook.linkMaterial({ target: target(), remove: material.key }));
      else await openMaterial(material, button.dataset.act === 'external');
    });

    return { show, refresh, attach };
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookMaterials', factory };
  }
})(typeof window !== 'undefined' ? window : globalThis);
