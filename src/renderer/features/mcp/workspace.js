// PolyKit renderer feature part: the daily side of AI Integration & MCP, used by features/ide.js.
// Client switcher with Copy Config, ready-made prompts, the activity feed and the tool permission rows.
(function attachPolyKitMcpWorkspace(pkRoot) {
  const json = (value) => JSON.stringify(value, null, 2);

  // What Copy Config puts on the clipboard for each client, and where it goes.
  const CLIENTS = {
    other: {
      text: (c) => c.agent_prompt,
      path: () => '',
      button: 'Copy Setup Prompt',
      copied: 'Setup prompt copied',
      hint: 'Paste this prompt into your assistant and it connects itself.',
    },
    claude: {
      text: (c) => json(c.mcp_remote_json),
      path: (c) => c.claude_desktop_config_path,
      hint: 'Merge into this file, then restart Claude Desktop. Keep PolyKit open while you use it.',
    },
    // The Gemini app takes a launch command, and runs local MCP servers on macOS only so far.
    gemini: {
      text: (c) => c.npx_launch_cmd,
      path: () => '',
      button: 'Copy Launch Command',
      copied: 'Launch command copied',
      platforms: ['darwin'],
      hint: 'Paste into Gemini\u2019s \u201cConnect to an MCP server\u201d dialog. Needs Node.js; keep PolyKit open while you use it.',
      unsupported: {
        win32: 'Gemini does not support local MCP servers on Windows yet.',
        linux: 'Gemini does not support local MCP servers on Linux yet.',
      },
    },
    antigravity: {
      text: (c) => json(c.universal_mcp_json),
      path: (c) => c.antigravity_config_path,
      hint: 'Merge into this file for Antigravity. VS Code uses its own format, so use Copy for VS Code. Needs Node.js.',
    },
  };

  const PROMPTS = [
    {
      id: 'briefing',
      title: 'Daily Briefing',
      text: 'Give me my briefing for today using PolyKit: check today\'s classes (`polykit_timetable`) and summarize my latest notes (`polykit_notes_read`). Keep it short and put the most urgent first.',
    },
    {
      id: 'study-guide',
      title: 'Build a Study Deck from Notes',
      text: 'Read my notebook page using `polykit_notes_read`, summarise the key points topic by topic, and offer to turn it into a deck with `polykit_study_decks`, reading `polykit_schema_guide` (topic "study_cards") first.',
    },
  ];

  const MASK = '\u2022'.repeat(8);
  /** What a copy button puts on the clipboard, safe to leave on screen: the bearer token is covered. */
  const covered = (text, token) => (token ? String(text || '').replaceAll(token, MASK) : String(text || ''));

  const supports = (client, platform) => !client.platforms || client.platforms.includes(platform);

  const when = (at) => {
    const minutes = Math.max(0, Math.round((Date.now() - at) / 60000));
    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes} min ago`;
    if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
    return new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  };

  function create(appCtx) {
    const { $, esc, polykit, state } = appCtx.api;
    const copy = (text, message) => appCtx.api.copyText(text, message);
    let client = 'other';
    let events = [];
    let lastRequestAt = null;
    let pickedPromptPageId = '';
    let pickedPromptDeckId = '';

    // Promote 3-badge safety summary + heartbeat pill, and tuck Turbo Mode under Advanced unless enabled.
    (function enhanceMcpLayout() {
      const defaultPort = pkRoot.PolyKitProjectMeta?.DEFAULT_MCP_PORT || 7799;
      if ($('mcp-port') && !$('mcp-port').value) $('mcp-port').value = String(defaultPort);
      if ($('mcp-endpoint-label') && !$('mcp-endpoint-label').textContent.trim()) {
        $('mcp-endpoint-label').textContent = `http://127.0.0.1:${defaultPort}/mcp`;
      }
      const statusPill = $('mcp-server-status');
      if (statusPill && !$('mcp-heartbeat-pill')) {
        const hb = document.createElement('span');
        hb.id = 'mcp-heartbeat-pill';
        hb.className = 'pill pill-neutral mono';
        hb.textContent = 'No client requests yet';
        statusPill.after(hb);
      }
      const turboRow = $('mcp-turbo-row');
      if (turboRow && !$('mcp-safety-summary')) {
        const badges = document.createElement('div');
        badges.id = 'mcp-safety-summary';
        badges.className = 'wrap-flex';
        badges.style.cssText = 'gap:6px; margin-top:4px;';
        badges.innerHTML = `
          <span class="pill pill-submitted">Timetable: Read-Only</span>
          <span class="pill pill-neutral">Writes: Scoped &amp; Approved</span>`;
        turboRow.before(badges);
      }
      if (turboRow && !turboRow.closest('details')) {
        const details = document.createElement('details');
        details.id = 'mcp-turbo-details';
        details.className = 'pk-mcp-raw';
        details.style.marginTop = '6px';
        const sum = document.createElement('summary');
        sum.textContent = 'Advanced: Turbo Mode ▾';
        details.appendChild(sum);
        turboRow.before(details);
        details.appendChild(turboRow);
      }
    })();

    const activePage = () => {
      const doc = appCtx.features.notebookPage?.current();
      return doc?.kind === 'page' ? doc : null;
    };

    function renderClient() {
      const config = state.mcpConfig;
      const chosen = CLIENTS[client];
      $('mcp-client-pills').querySelectorAll('[data-client]').forEach((b) => {
        b.classList.toggle('active', b.dataset.client === client);
        b.setAttribute('aria-pressed', String(b.dataset.client === client));
      });
      const usable = supports(chosen, polykit.platform);
      $('mcp-client-hint').textContent = usable ? chosen.hint : (chosen.unsupported?.[polykit.platform] || '');
      $('btn-mcp-copy-config').textContent = chosen.button || 'Copy Config';
      const file = config ? chosen.path(config) : '';
      const vscodeNote = client === 'antigravity' && config?.vscode_user_config_path
        ? ` · VS Code: ${config.vscode_user_config_path}`
        : '';
      $('mcp-client-path').textContent = file ? `${file}${vscodeNote}` : '';
      $('mcp-client-path').classList.toggle('hidden', !file);
      $('btn-mcp-copy-vscode-quick').classList.toggle('hidden', client !== 'antigravity');
      $('btn-mcp-copy-config').disabled = !usable || !config || config.enabled === false;
      const turboDetails = $('mcp-turbo-details');
      if (turboDetails && config?.turbo_mode) turboDetails.open = true;

      const text = !config || !usable ? '' : config.enabled === false ? 'Turn on Local Bridge first.' : covered(chosen.text(config), config.token);
      $('mcp-client-preview').textContent = text;
      $('mcp-client-preview').classList.toggle('hidden', !text);
      $('mcp-client-token-note').classList.toggle('hidden', !text.includes(MASK));
    }

    /** The whole prompt behind a row. The page and the deck prompt carry the ID of the one picked. */
    async function promptText(id) {
      if (id === 'page') return appCtx.features.notebookRibbon.pagePrompt(pickedPromptPageId);
      if (id !== 'deck') return PROMPTS.find((p) => p.id === id).text;
      const res = await polykit.study.getDeck(pickedPromptDeckId);
      return appCtx.features.studyDecks.buildStudyDeckAiPrompt(res?.success ? res.deck : (state.studyDecks || []).find((d) => d.id === pickedPromptDeckId));
    }

    let promptTicket = 0;
    async function showPrompt(id) {
      const box = $('mcp-prompt-list').querySelector(`[data-prompt-text="${id}"]`);
      if (!box) return;
      const mine = ++promptTicket;
      box.dataset.ticket = mine;
      const text = await promptText(id);
      if (box.dataset.ticket === String(mine)) box.textContent = text;
    }

    function renderPrompts() {
      const page = activePage();
      const pages = appCtx.features.notebookTree?.pages?.() || [];
      const decks = state.studyDecks || [];
      if (!pickedPromptPageId && page) pickedPromptPageId = page.id;
      if (!pages.some((p) => p.id === pickedPromptPageId)) pickedPromptPageId = pages[0]?.id || '';
      if (!decks.some((d) => d.id === pickedPromptDeckId)) pickedPromptDeckId = decks[0]?.id || '';

      const row = (id, title, picker = '') => `
        <li class="pk-mcp-prompt">
          <div class="pk-mcp-prompt-head"><strong>${esc(title)}</strong>${picker}<button type="button" class="btn btn-sm" data-prompt="${id}">Copy</button></div>
          <button type="button" class="pk-mcp-prompt-text" data-prompt-text="${id}" aria-expanded="false" title="Show the whole prompt"></button>
        </li>`;
      const missing = (id, title, note, label) => `
        <li class="pk-mcp-prompt">
          <div class="pk-mcp-prompt-head"><strong>${esc(title)}</strong><button type="button" class="btn btn-sm btn-ghost" data-prompt="${id}">${label}</button></div>
          <small>${esc(note)}</small>
        </li>`;
      const picker = (id, label, items, picked, name) => `<select class="select" id="${id}" aria-label="${label}">${items.map((i) => `<option value="${esc(i.id)}"${i.id === picked ? ' selected' : ''}>${esc(name(i))}</option>`).join('')}</select>`;

      $('mcp-prompt-list').innerHTML = PROMPTS.map((p) => row(p.id, p.title)).join('')
        + (pages.length
          ? row('page', 'Edit a Notebook Page', picker('mcp-prompt-page-sel', 'Page', pages, pickedPromptPageId, (p) => p.title || 'Untitled'))
          : missing('open-notes', 'Edit a Notebook Page', 'Create a page in Notebooks first.', 'Open Notebooks \u2192'))
        + (decks.length
          ? row('deck', 'Populate a Study Deck', picker('mcp-prompt-deck-sel', 'Deck', decks, pickedPromptDeckId, (d) => (d.courseCode ? `${d.courseCode} \u00b7 ${d.title}` : d.title)))
          : missing('open-decks', 'Populate a Study Deck', 'Create a deck in Study Hub first.', 'Open Decks \u2192'));

      $('mcp-prompt-page-sel')?.addEventListener('change', (e) => { pickedPromptPageId = e.target.value; showPrompt('page'); });
      $('mcp-prompt-deck-sel')?.addEventListener('change', (e) => { pickedPromptDeckId = e.target.value; showPrompt('deck'); });
      return Promise.all([...PROMPTS.map((p) => p.id), 'page', 'deck'].map(showPrompt));
    }

    function renderActivity() {
      const hb = $('mcp-heartbeat-pill');
      if (hb) {
        const ts = lastRequestAt || events[0]?.at || null;
        hb.textContent = ts ? `Last client request: ${when(ts)}` : 'No client requests yet';
        hb.className = `pill mono ${ts && Date.now() - ts < 15 * 60 * 1000 ? 'pill-submitted' : 'pill-neutral'}`;
      }
      $('mcp-activity-list').innerHTML = events.length
        ? events.map((e, i) => `
          <li class="pk-mcp-event">
            <time class="mono">${esc(when(e.at))}</time>
            <span>${esc(e.text)}</span>
            ${e.open ? `<button type="button" class="btn btn-xs btn-ghost" data-event="${i}">Open →</button>` : ''}
          </li>`).join('')
        : '<li class="pk-mcp-empty">Nothing yet. When an assistant changes a note, deck or widget, or downloads a file, it shows here.</li>';
    }

    async function openEvent(event) {
      if (event.open === 'today') {
        appCtx.api.switchView('dashboard');
        if (/waiting for your approval|widget/i.test(event.text || '')) {
          appCtx.features.todayBento?.enterEdit?.('ai');
        }
        return null;
      }
      appCtx.api.switchView('study');
      if (event.pageId) {
        appCtx.features.notebook.show('notes');
        // A new notebook has no page to open: showing Notebooks is enough.
        return event.pageId.startsWith('nb_') ? null : appCtx.features.notebook.openDoc({ kind: 'page', id: event.pageId });
      }
      appCtx.features.notebook.show('practice');
      if (event.deckId) await appCtx.api.openStudyScope({ scope: 'deck', deckId: event.deckId });
      return null;
    }

    async function loadActivity() {
      const res = await polykit.mcp.activity();
      events = res?.success ? res.events : [];
      lastRequestAt = res?.success && res.lastRequestAt ? res.lastRequestAt : null;
      renderActivity();
    }

    $('mcp-client-pills').addEventListener('click', (e) => {
      const hit = e.target.closest('[data-client]');
      if (!hit) return;
      client = hit.dataset.client;
      renderClient();
    });
    $('btn-mcp-copy-config').addEventListener('click', () => {
      if (state.mcpConfig) copy(CLIENTS[client].text(state.mcpConfig), CLIENTS[client].copied || 'MCP config copied');
    });
    $('btn-mcp-copy-vscode-quick').addEventListener('click', () => {
      if (state.mcpConfig) copy(json(state.mcpConfig.vscode_mcp_json), 'VS Code MCP JSON copied');
    });
    $('mcp-prompt-list').addEventListener('click', async (e) => {
      const box = e.target.closest('[data-prompt-text]');
      if (box) {
        const open = box.getAttribute('aria-expanded') !== 'true';
        box.setAttribute('aria-expanded', String(open));
        box.title = open ? 'Show less' : 'Show the whole prompt';
        return;
      }
      const id = e.target.closest('[data-prompt]')?.dataset.prompt;
      if (!id) return;
      if (id === 'open-notes' || id === 'open-decks') {
        appCtx.api.switchView('study');
        appCtx.features.notebook.show(id === 'open-notes' ? 'notes' : 'practice');
      } else if (id === 'page') appCtx.features.notebookRibbon.copyPagePrompt(pickedPromptPageId);
      else copy(await promptText(id), 'Prompt copied');
    });
    $('mcp-activity-list').addEventListener('click', (e) => {
      const hit = e.target.closest('[data-event]');
      if (hit) openEvent(events[Number(hit.dataset.event)]);
    });
    $('btn-mcp-inspect').addEventListener('click', () => {
      const on = !$('mcp-tiers').classList.contains('is-inspecting');
      $('mcp-tiers').classList.toggle('is-inspecting', on);
      $('btn-mcp-inspect').setAttribute('aria-expanded', String(on));
      $('btn-mcp-inspect').textContent = on ? 'Hide Tools ▴' : 'Inspect Tools ▾';
    });
    polykit.mcp.onActivity?.(() => {
      if (state.view === 'ide') loadActivity();
    });

    function renderBuiltInTools() {
      const catalog = pkRoot.PolyKitMcpCatalog || (typeof module !== 'undefined' && module.exports ? require('../../../shared/mcpCatalog') : null);
      if (!catalog) return;
      const heading = $('mcp-tools-heading');
      if (heading) heading.textContent = `${catalog.MCP_TOOL_COUNT} Built-In MCP Tools`;
      for (const tier of catalog.MCP_TIERS) {
        const container = pkRoot.document?.querySelector?.(`#mcp-tiers [data-mcp-tier="${tier.id}"]`);
        if (!container) continue;
        const tools = catalog.MCP_TOOLS.filter((t) => t.tier === tier.id);
        container.replaceChildren(...tools.map((t) => {
          const tile = document.createElement('div');
          tile.className = 'mcp-tool-tile';
          const code = document.createElement('code');
          code.className = 'mono';
          code.textContent = t.name;
          const span = document.createElement('span');
          span.textContent = t.tileDesc;
          tile.append(code, span);
          return tile;
        }));
      }
    }

    function renderAddonTools() {
      const tier = $('mcp-addon-tools-tier');
      const list = $('mcp-addon-tools-list');
      if (!tier || !list) return;
      const cards = pkRoot.PolyKitAddonSlots?.mcpToolCards?.() || [];
      tier.classList.toggle('hidden', !cards.length);
      list.replaceChildren(...cards.map((c) => {
        const tile = document.createElement('div');
        tile.className = 'mcp-tool-tile';
        tile.dataset.addon = c.addonId;
        const code = document.createElement('code');
        code.className = 'mono';
        code.textContent = c.name;
        const span = document.createElement('span');
        span.textContent = c.description;
        tile.append(code, span);
        return tile;
      }));
    }
    renderBuiltInTools();
    renderAddonTools();
    pkRoot.PolyKitAddonSlots?.onChange?.((what) => what === 'mcpToolCards' && renderAddonTools());

    return {
      renderClient,
      renderBuiltInTools,
      refresh() {
        renderClient();
        renderPrompts();
        renderBuiltInTools();
        renderAddonTools();
        return loadActivity();
      },
    };
  }

  pkRoot.PolyKitMcpWorkspace = create;
  if (typeof module !== 'undefined' && module.exports) module.exports = { create, supports, covered, CLIENTS, PROMPTS };
})(typeof window !== 'undefined' ? window : globalThis);
