(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PolyKitNoteMaterials = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // The documents linked to a note (its frontmatter `materials` list). Two kinds:
  //   attachment  a local file copied into the notes' assets:  { kind, ref: 'assets/<sha1>.<ext>', name }
  //   remote      a remote course file, fetched on demand:     { kind, provider, name, fileurl, courseId?, mimetype?, size?, timemodified? }
  // A remote URL is stored without credentials.
  const MAX_MATERIALS = 50;
  const ASSET_REF_RE = /^assets\/[a-f0-9]{16,40}\.[a-z0-9]{1,8}$/;
  const PROVIDER_ID_RE = /^[a-z][a-z0-9-]{0,39}$/;
  // Opening these would run them: they are only shown in their folder, and never bundled or imported.
  const RUNNABLE_RE = /\.(exe|bat|cmd|com|msi|msp|ps1|psm1|vbs|vbe|js|jse|wsf|wsh|hta|scr|cpl|lnk|reg|jar|sh|command|app|pkg|dmg|scpt|workflow|desktop|py|pyw)$/i;
  // The only file types a .polynote bundle carries; anything else stays a remote link.
  const BUNDLE_EXTS = Object.freeze(('pdf ppt pptx doc docx xls xlsx odt odp ods rtf txt md csv json ipynb c h cpp hpp java cs sql '
    + 'png jpg jpeg gif webp svg bmp zip rar 7z mp3 m4a ogg wav mp4 webm mov').split(' '));
  const SECRET_PARAMS = ['token', 'wstoken', 'sesskey', 'privatetoken', 'access_token'];
  const PREVIEWABLE = ['pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'];

  const fail = (what) => {
    throw new Error(`Invalid material: ${what}`);
  };

  const cleanName = (value) => {
    // eslint-disable-next-line no-control-regex
    const name = String(value || '').replace(/[\u0000-\u001f\\/]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
    return name || fail('a name is needed');
  };

  /** The URL without any credentials, or a throw for anything that is not an http(s) link. */
  function cleanFileUrl(value) {
    let url;
    try {
      url = new URL(String(value || ''));
    } catch {
      return fail('fileurl is not a URL');
    }
    if (!/^https?:$/.test(url.protocol)) fail('fileurl must be an http or https link');
    url.username = '';
    url.password = '';
    url.hash = '';
    for (const key of SECRET_PARAMS) url.searchParams.delete(key);
    const text = url.toString();
    return text.length > 2000 ? fail('fileurl is too long') : text;
  }

  const count = (value) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Math.floor(Number(value)) : undefined);

  function normalize(entry) {
    if (!entry || typeof entry !== 'object') return fail('not an object');
    if (entry.kind === 'attachment') {
      const ref = String(entry.ref || '');
      return ASSET_REF_RE.test(ref) ? { kind: 'attachment', ref, name: cleanName(entry.name || ref.slice(7)) } : fail('ref must be assets/<id>');
    }
    if (entry.kind !== 'remote') return fail('kind must be attachment or remote');
    const provider = String(entry.provider || '');
    if (!PROVIDER_ID_RE.test(provider)) return fail('provider must be a lower-case id');
    const out = { kind: 'remote', provider, name: cleanName(entry.name), fileurl: cleanFileUrl(entry.fileurl) };
    if (count(entry.courseId)) out.courseId = count(entry.courseId);
    if (typeof entry.mimetype === 'string' && entry.mimetype) out.mimetype = entry.mimetype.slice(0, 120);
    if (count(entry.size)) out.size = count(entry.size);
    if (count(entry.timemodified)) out.timemodified = count(entry.timemodified);
    return out;
  }

  /** Identifies one linked document, so linking it twice does nothing. */
  const keyOf = (entry) => (entry.kind === 'remote' ? `remote:${entry.provider}:${entry.fileurl}` : `attachment:${entry.ref}`);

  /** The stored list, skipping entries a hand edit broke. */
  function parseList(value) {
    const out = [];
    const seen = new Set();
    for (const entry of Array.isArray(value) ? value.slice(0, MAX_MATERIALS) : []) {
      try {
        const clean = normalize(entry);
        if (!seen.has(keyOf(clean))) out.push(clean);
        seen.add(keyOf(clean));
      } catch {
        // left out
      }
    }
    return out;
  }

  function extensionOf(entry) {
    const text = entry.kind === 'attachment' ? entry.ref : entry.name;
    return (/\.([a-z0-9]{1,5})$/i.exec(text)?.[1] || '').toLowerCase();
  }

  const canPreview = (entry) => PREVIEWABLE.includes(extensionOf(entry));

  const isRunnable = (name) => RUNNABLE_RE.test(String(name || ''));

  const isBundleable = (name) => BUNDLE_EXTS.includes(/\.([a-z0-9]{1,8})$/i.exec(String(name || ''))?.[1]?.toLowerCase());

  return { BUNDLE_EXTS, isBundleable, MAX_MATERIALS, normalize, parseList, keyOf, cleanFileUrl, extensionOf, canPreview, isRunnable };
});
