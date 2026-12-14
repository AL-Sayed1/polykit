// .pkwidget files: one Today widget, saved to send to a classmate (UMD, pure). An AI-built widget
// travels as its package (code and what it asks for, never the sender's approval); a Web page widget
// travels as its settings. Whatever is opened is checked again and approved again by whoever opens it.
(function attachPolyKitWidgetShare(global) {
  'use strict';

  const pkg = () => global.PolyKitWidgetPackage || (typeof require === 'function' ? require('./widgetPackage') : null);

  const EXTENSION = 'pkwidget';
  const MAX_FILE_BYTES = 512 * 1024;
  const REFRESH_MINUTES = [0, 5, 15, 60];
  const KINDS = Object.freeze(['ai', 'web-page']);

  const fail = (message) => ({ ok: false, message });

  function webConfig(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const str = (v, max) => (typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : '');
    const url = str(raw.url, 2000);
    if (!url) return null;
    const config = { url, title: str(raw.title, 80) || 'Web page' };
    const link = str(raw.link, 2000);
    if (link) config.link = link;
    if (raw.seamless === true) config.seamless = true;
    const minutes = Number(raw.refreshMinutes);
    if (REFRESH_MINUTES.includes(minutes) && minutes) config.refreshMinutes = minutes;
    return config;
  }

  /** The file's text for an AI widget record or a Web page widget's config. */
  function buildShareFile(kind, source) {
    if (kind === 'ai') {
      const widget = {};
      for (const field of pkg().FIELDS) if (source?.[field] !== undefined) widget[field] = source[field];
      delete widget.shareDataWithDomains; // set again from the scopes when it is opened
      if ((source?.allowedDomains || []).length && pkg().sharedScopes(source).length) widget.shareDataWithDomains = true;
      const checked = pkg().validatePackage(widget);
      if (!checked.ok) throw new Error(`This widget cannot be shared: ${checked.errors.map((e) => e.path).join(', ')}`);
      return `${JSON.stringify({ polykit: 'widget', version: 1, kind, widget }, null, 2)}\n`;
    }
    if (kind === 'web-page') {
      const config = webConfig(source);
      if (!config) throw new Error('This Web page widget has no address to share');
      return `${JSON.stringify({ polykit: 'widget', version: 1, kind, config }, null, 2)}\n`;
    }
    throw new Error(`Unknown widget kind "${kind}"`);
  }

  /** { ok: true, kind: 'ai', widget } | { ok: true, kind: 'web-page', config } | { ok: false, message }. */
  function parseShareFile(text) {
    if (typeof text !== 'string' || !text.trim()) return fail('The file is empty.');
    if (new TextEncoder().encode(text).length > MAX_FILE_BYTES) return fail('The file is too large to be a PolyKit widget.');
    let data;
    try {
      data = JSON.parse(text.replace(/^﻿/, ''));
    } catch {
      return fail('This is not a PolyKit widget file.');
    }
    if (!data || data.polykit !== 'widget') return fail('This is not a PolyKit widget file.');
    if (data.version !== 1) return fail('This widget was made by a newer PolyKit. Update PolyKit to open it.');
    if (!KINDS.includes(data.kind)) return fail('This widget was made by a newer PolyKit. Update PolyKit to open it.');
    if (data.kind === 'web-page') {
      const config = webConfig(data.config);
      return config ? { ok: true, kind: data.kind, config } : fail('The Web page widget in this file has no address.');
    }
    const checked = pkg().validatePackage(data.widget);
    if (!checked.ok) return fail(`The widget in this file is damaged (${checked.errors[0].path}: ${checked.errors[0].problem}).`);
    return { ok: true, kind: 'ai', widget: data.widget };
  }

  /** A file name from a widget title: "Exam countdown.pkwidget". */
  function fileName(title) {
    const base = String(title || 'Widget').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
    return `${base || 'Widget'}.${EXTENSION}`;
  }

  const api = { EXTENSION, MAX_FILE_BYTES, buildShareFile, parseShareFile, fileName };
  global.PolyKitWidgetShare = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
