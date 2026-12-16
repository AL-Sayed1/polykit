// What addons add to the note editor:
//   • blocks       — a ```<addonId>:<lang>``` code block, drawn under its text on screen and on paper;
//   • suggestions  — a typing menu after a character of the addon's choice;
//   • extensions   — a raw TipTap Extension (unstable; nodes and marks are refused, the note would drop them).
// The note stays plain Markdown in every case, so removing the addon loses nothing. Loaded before core/addons.js.
(function (root) {
  'use strict';

  const LANG_RE = /^[a-z][a-z0-9-]{0,30}$/;
  const RESERVED = ['/', '[[', '@', '#'];
  const MAX_ITEMS = 12;
  const MAX_INSERT = 2000;

  const blocks = new Map(); // "<addonId>:<lang>" -> def
  const suggestions = new Map(); // "<addonId>:<id>" -> def
  const extensions = new Map(); // key -> factory
  let serial = 0;

  const remover = (map, key) => () => { map.delete(key); };

  function addBlock(addonId, def = {}) {
    const lang = String(def.lang || '');
    if (!LANG_RE.test(lang)) throw new Error('content.addBlock: lang must be lower-case letters, digits and dashes');
    if (typeof def.render !== 'function') throw new Error('content.addBlock needs render(el, source)');
    const key = `${addonId}:${lang}`;
    if (blocks.has(key)) throw new Error(`content.addBlock: "${lang}" is already added`);
    blocks.set(key, { ...def, key, addonId, label: String(def.label || lang).slice(0, 40) });
    return remover(blocks, key);
  }

  function addSuggestion(addonId, def = {}) {
    const char = String(def.char || '');
    if (!char || char.length > 3 || /\s/.test(char)) throw new Error('editor.addSuggestion: char is 1 to 3 characters without spaces');
    if (RESERVED.includes(char)) throw new Error(`editor.addSuggestion: "${char}" opens one of PolyKit's own menus`);
    if (typeof def.items !== 'function') throw new Error('editor.addSuggestion needs items(query)');
    const key = `${addonId}:${String(def.id || char)}`;
    if (suggestions.has(key)) throw new Error(`editor.addSuggestion: "${def.id || char}" is already added`);
    suggestions.set(key, { ...def, key, char, label: String(def.label || 'Suggestions').slice(0, 40) });
    return remover(suggestions, key);
  }

  function addExtension(addonId, factory) {
    if (typeof factory !== 'function') throw new Error('editor.addExtension needs a function (Kit) => Kit.Extension.create(...)');
    serial += 1;
    const key = `${addonId}:${serial}`;
    extensions.set(key, factory);
    return remover(extensions, key);
  }

  /** Slash menu entries that insert a block. */
  function commands() {
    return [...blocks.values()].map((def) => ({
      id: def.key,
      label: def.label,
      keywords: def.lang,
      run: (editor) => editor.chain().focus()
        .insertContent({ type: 'codeBlock', attrs: { language: def.key }, content: def.template ? [{ type: 'text', text: String(def.template) }] : [] })
        .run(),
    }));
  }

  /** What `def.print(source)` returns, for the PDF; null when the block has no paper form. */
  function print(lang, source) {
    const def = blocks.get(lang);
    if (!def?.print) return null;
    try {
      const out = def.print(String(source));
      return Array.isArray(out) ? out : null;
    } catch (err) {
      console.warn(`[addons] ${def.addonId}: print of a ${def.lang} block failed`, err);
      return null;
    }
  }

  function draw(def, source) {
    const el = root.document.createElement('div');
    el.className = 'pk-addon-block';
    el.contentEditable = 'false';
    el.dataset.addon = def.addonId;
    try {
      const cleanup = def.render(el, source);
      if (typeof cleanup === 'function') el.pkCleanup = cleanup;
    } catch (err) {
      console.warn(`[addons] ${def.addonId}: drawing a ${def.lang} block failed`, err);
      el.textContent = 'This block could not be drawn.';
    }
    return el;
  }

  const hash = (text) => {
    let h = 5381;
    for (let i = 0; i < text.length; i += 1) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
    return h.toString(36);
  };

  function blockExtension(Kit) {
    const { Decoration, DecorationSet, Plugin } = Kit;
    return Kit.Extension.create({
      name: 'pkAddonBlocks',
      addProseMirrorPlugins() {
        return [new Plugin({
          props: {
            decorations(state) {
              if (!blocks.size) return null;
              const out = [];
              const seen = new Map();
              state.doc.descendants((node, pos) => {
                if (node.type.name !== 'codeBlock') return !node.isTextblock;
                const def = blocks.get(node.attrs.language);
                if (!def) return false;
                const source = node.textContent;
                const id = `${def.key}:${hash(source)}`;
                seen.set(id, (seen.get(id) || 0) + 1);
                out.push(Decoration.widget(pos + node.nodeSize, () => draw(def, source), {
                  key: `${id}:${seen.get(id)}`,
                  side: -1,
                  stopEvent: () => true,
                  ignoreSelection: true,
                  destroy: (el) => { try { el.pkCleanup?.(); } catch (err) { console.warn(err); } },
                }));
                return false;
              });
              return out.length ? DecorationSet.create(state.doc, out) : null;
            },
          },
        })];
      },
    });
  }

  function suggestionExtension(Kit, menu) {
    const list = [...suggestions.values()];
    return Kit.Extension.create({
      name: 'pkAddonSuggestions',
      addProseMirrorPlugins() {
        const { editor } = this;
        return list.map((def) => Kit.Suggestion({
          editor,
          pluginKey: new Kit.PluginKey(`pkAddon:${def.key}`),
          char: def.char,
          allowedPrefixes: [' '],
          allow: ({ state, range }) => suggestions.has(def.key) && state.doc.resolve(range.from).parent.type.name !== 'codeBlock',
          items: async ({ query }) => {
            try {
              const found = await def.items(query);
              return (Array.isArray(found) ? found : []).slice(0, MAX_ITEMS)
                .map((i) => ({ label: String(i?.label ?? i?.text ?? i).slice(0, 120), text: String(i?.text ?? i?.label ?? i).slice(0, MAX_INSERT) }));
            } catch (err) {
              console.warn(`[addons] suggestion "${def.key}" failed`, err);
              return [];
            }
          },
          // Inserted as text: what the person sees is what the note keeps.
          command: ({ range, props }) => editor.chain().focus().insertContentAt(range, { type: 'text', text: props.text }).run(),
          render: () => menu(def.label),
        }));
      },
    });
  }

  /** Raw extensions, checked: only Extension.create() results that add no nodes or marks. */
  function rawExtensions(Kit) {
    const out = [];
    for (const [key, factory] of extensions) {
      try {
        const made = factory(Kit);
        if (made?.type !== 'extension' || made.config?.addExtensions) throw new Error('only Kit.Extension.create() without addExtensions is supported');
        out.push(made);
      } catch (err) {
        console.warn(`[addons] editor extension ${key} was left out:`, err?.message || err);
      }
    }
    return out;
  }

  /** Everything to add to a new editor. `menu(label)` draws a typing menu (features/notebook/editor/suggest.js). */
  function build(Kit, menu) {
    const out = [blockExtension(Kit)];
    if (suggestions.size && menu) out.push(suggestionExtension(Kit, menu));
    out.push(...rawExtensions(Kit));
    return out;
  }

  const hasBlocks = () => blocks.size > 0;

  root.PolyKitAddonEditor = { addBlock, addSuggestion, addExtension, commands, print, build, hasBlocks, RESERVED };
})(typeof window !== 'undefined' ? window : globalThis);
