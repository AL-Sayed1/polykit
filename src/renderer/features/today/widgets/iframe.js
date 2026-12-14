// Today widget: an https web page in a sandboxed frame. Each new site is confirmed once by the user
// (native dialog); the main process blocks every other origin (src/main/frameGuards.js).
// What students paste is made to work where it can (src/shared/webEmbed.js): bare addresses get https,
// share links become players, and a site that refuses to be shown in other apps says so plainly.
(function attachPolyKitIframeWidget(root) {
  'use strict';
  const TODAY_WIDGETS = root.PolyKitTodayWidgets?.getRegistry('today');
  if (!TODAY_WIDGETS) return;

  const SANDBOX = 'allow-scripts allow-forms allow-same-origin allow-popups allow-popups-to-escape-sandbox';
  const REFRESH_CHOICES = [[0, 'Never'], [5, 'Every 5 minutes'], [15, 'Every 15 minutes'], [60, 'Every hour']];
  const HINT = 'Paste any link. YouTube, Vimeo, Spotify and Google Docs links turn into players. '
    + 'Some sites, like the youtube.com home page, do not allow other apps to show them.';

  const embed = () => root.PolyKitWebEmbed;
  const validate = (url) => root.PolyKitFrameUrl.validateFrameUrl(url);
  const hostOf = (url) => {
    try {
      return new URL(url).hostname.replace(/^www\./, '');
    } catch {
      return 'This site';
    }
  };
  const refusedText = (url) => `${hostOf(url)} does not allow other apps to show it, so it would stay blank here.`;

  function field(doc, labelText, control, hint) {
    const label = doc.createElement('label');
    label.className = 'pk-field';
    const span = doc.createElement('span');
    span.className = 'field-label';
    span.textContent = labelText;
    label.append(span, control);
    if (hint) label.append(hint);
    return label;
  }

  function hintEl(doc, text) {
    const el = doc.createElement('span');
    el.className = 'pk-field-hint';
    el.textContent = text;
    return el;
  }

  async function configure(config, appCtx) {
    const doc = root.document;
    const body = doc.createElement('div');
    body.className = 'pk-form pk-web-form';
    const url = doc.createElement('input');
    url.className = 'input';
    url.type = 'text';
    url.inputMode = 'url';
    url.autocomplete = 'off';
    url.spellcheck = false;
    url.placeholder = 'Paste a link, like youtube.com/watch?v=…';
    url.value = config.link || config.url || '';
    const urlHint = hintEl(doc, HINT);
    const title = doc.createElement('input');
    title.className = 'input';
    title.maxLength = 80;
    title.value = config.title || '';
    const refresh = doc.createElement('select');
    refresh.className = 'input';
    for (const [minutes, text] of REFRESH_CHOICES) {
      const option = doc.createElement('option');
      option.value = String(minutes);
      option.textContent = text;
      refresh.appendChild(option);
    }
    refresh.value = String(config.refreshMinutes || 0);
    const seamlessBox = doc.createElement('input');
    seamlessBox.type = 'checkbox';
    seamlessBox.className = 'pk-web-seamless';
    seamlessBox.checked = config.seamless === true;
    const seamless = doc.createElement('label');
    seamless.className = 'pk-check';
    const seamlessText = doc.createElement('span');
    const strong = doc.createElement('strong');
    strong.textContent = 'Seamless mode';
    seamlessText.append(strong, doc.createElement('br'), hintEl(doc, 'The page fills the card edge to edge, with no title bar. Hover over it to open it in your browser.'));
    seamless.append(seamlessBox, seamlessText);
    const error = doc.createElement('div');
    error.className = 'pk-form-error';
    error.setAttribute('role', 'alert');
    body.append(field(doc, 'Web address', url, urlHint), field(doc, 'Title (optional)', title), field(doc, 'Reload', refresh), seamless, error);

    // Say what will happen to the address while it is typed.
    let acceptedRefusal = ''; // an address the student kept after being told it stays blank
    url.addEventListener('input', () => {
      const prepared = embed().prepare(url.value);
      urlHint.textContent = prepared.provider ? prepared.notes[prepared.notes.length - 1] : HINT;
      error.textContent = '';
      acceptedRefusal = '';
    });

    const result = await root.PolyKitSheet.open({
      title: 'Web page widget',
      body,
      buttons: [
        { label: 'Cancel', value: false },
        {
          label: 'Save',
          primary: true,
          value: async () => {
            const prepared = embed().prepare(url.value);
            const checked = validate(prepared.url);
            if (!checked.ok) {
              error.textContent = checked.message;
              return undefined;
            }
            if (acceptedRefusal !== checked.url) {
              error.textContent = 'Checking the site…';
              const probe = await Promise.resolve(appCtx.polykit?.dashboard?.checkEmbed?.(checked.url)).catch(() => null);
              if (probe?.embeddable === false) {
                acceptedRefusal = checked.url;
                error.textContent = `${refusedText(probe.finalUrl || checked.url)} Try a link to one video, playlist or page, or press Save again to keep it as an Open in browser shortcut.`;
                return undefined;
              }
              error.textContent = '';
            }
            const approved = await appCtx.polykit?.dashboard?.approveOrigin?.(checked.url);
            if (!approved?.success) {
              error.textContent = approved?.message || 'The site could not be approved.';
              return undefined;
            }
            const link = validate(prepared.link);
            return {
              url: checked.url,
              link: link.ok ? link.url : checked.url,
              title: title.value.trim() || prepared.provider || hostOf(checked.url),
              refreshMinutes: Number(refresh.value) || 0,
              seamless: seamlessBox.checked,
            };
          },
        },
      ],
    });
    return result || null;
  }

  function frameFor(doc, url, title) {
    const frame = doc.createElement('iframe');
    frame.className = 'pk-web-frame';
    frame.setAttribute('sandbox', SANDBOX);
    frame.setAttribute('referrerpolicy', 'no-referrer');
    frame.setAttribute('loading', 'lazy');
    frame.setAttribute('allow', 'fullscreen');
    frame.title = title;
    frame.src = url;
    return frame;
  }

  function message(doc, text, openUrl, w) {
    const box = doc.createElement('div');
    box.className = 'pk-web-message';
    const p = doc.createElement('p');
    p.textContent = text;
    box.append(p);
    if (openUrl) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-secondary btn-sm';
      btn.textContent = 'Open in browser';
      btn.addEventListener('click', () => w.polykit.window.openExternal(openUrl), { signal: w.signal });
      box.append(btn, hintEl(doc, 'Links to one YouTube video, a Spotify playlist or a shared Google Doc work well here.'));
    }
    return box;
  }

  TODAY_WIDGETS.registerWidget({
    id: 'web-page',
    title: 'Web page',
    description: 'Show a site, video or doc you use a lot, such as a timetable or a playlist.',
    order: 160,
    multiple: true,
    fill: true,
    defaultSize: { w: 6, h: 7 },
    minSize: { w: 4, h: 4 },
    configure,
    create(doc) {
      const card = doc.createElement('div');
      card.className = 'card pk-web';
      card.innerHTML = '<div class="section-heading"><span class="pk-web-title"></span><button type="button" class="btn btn-ghost btn-xs pk-web-open">Open in browser</button></div>'
        + '<div class="pk-web-body"></div>'
        + '<button type="button" class="pk-web-float" title="Open in browser" aria-label="Open in browser">↗</button>';
      return card;
    },
    mount(el, w) {
      const doc = el.ownerDocument;
      // Widgets saved before links were converted get the same treatment as new ones.
      const prepared = embed().prepare(w.config.url);
      const checked = validate(prepared.url);
      const body = el.querySelector('.pk-web-body');
      const title = w.config.title || 'Web page';
      el.classList.toggle('is-seamless', w.config.seamless === true);
      el.querySelector('.pk-web-title').textContent = title;
      if (!checked.ok) {
        body.replaceChildren(message(doc, 'This widget has no valid web address. Open Edit layout, then its settings.', null, w));
        return;
      }
      const link = validate(w.config.link || prepared.link);
      const openUrl = link.ok ? link.url : checked.url;
      for (const btn of el.querySelectorAll('.pk-web-open, .pk-web-float')) {
        btn.addEventListener('click', () => w.polykit.window.openExternal(openUrl), { signal: w.signal });
      }
      // The main process reports frames a site refused; this widget's is the one for the same site.
      const stop = w.polykit?.dashboard?.onFrameRefused?.((payload) => {
        if (w.signal.aborted || !embed().sameSite(payload?.url, checked.url)) return;
        el.classList.add('is-refused');
        body.replaceChildren(message(doc, refusedText(checked.url), openUrl, w));
      });
      if (typeof stop === 'function') w.signal.addEventListener('abort', stop, { once: true });

      w.polykit?.dashboard?.getOrigins?.().then((res) => {
        if (w.signal.aborted) return;
        if (!res?.origins?.includes(checked.origin)) {
          body.replaceChildren(message(doc, `${hostOf(checked.url)} is not allowed yet. Open Edit layout, then this widget's settings, and save.`, null, w));
          return;
        }
        body.replaceChildren(frameFor(doc, checked.url, title));
        const minutes = Number(w.config.refreshMinutes) || 0;
        if (minutes > 0) {
          w.timers.setInterval(() => {
            if (w.state.view === 'dashboard' && !el.classList.contains('is-refused')) body.replaceChildren(frameFor(doc, checked.url, title));
          }, minutes * 60 * 1000);
        }
      });
    },
    unmount(w) {
      w.root.querySelector('.pk-web-body')?.replaceChildren();
      w.root.classList.remove('is-refused', 'is-seamless');
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
