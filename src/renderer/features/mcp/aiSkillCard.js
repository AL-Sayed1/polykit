// "Build addons with AI": the one card for the AI addon skill (src/main/addonSkill.js). It sits on the AI Integration &
// MCP page and at the top of the developer guide (the 'aiskill' help block), and nowhere else.
(function attachPolyKitAiSkillCard(pkRoot) {
  'use strict';

  const SPARK = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 4.6L18.5 9.4l-4.7 1.8L12 16l-1.8-4.8L5.5 9.4l4.7-1.8z"/><path d="M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/></svg>';

  function html() {
    const Meta = pkRoot.PolyKitProjectMeta || (typeof module !== 'undefined' && module.exports ? require('../../../shared/projectMeta') : null);
    const toolNames = Meta?.formatAiToolList?.() || 'Claude Code, Codex, Antigravity, GitHub Copilot and Cursor';
    return `<div class="card pk-ai-skill" data-ai-skill-card>
  <div class="pk-ai-skill-head">
    <span class="pk-ai-skill-icon">${SPARK}</span>
    <div>
      <h2>Build Addons with AI</h2>
      <p>Describe the addon you want. Your AI builds, tests and packs it with PolyKit's addon skill.</p>
    </div>
  </div>
  <div class="pk-ai-skill-actions">
    <button type="button" class="btn btn-primary btn-sm" data-ai-skill="install" title="Adds the skill to ${toolNames} on this computer">Install for AI Tools</button>
    <button type="button" class="btn btn-sm" data-ai-skill="prompt" title="A prompt that installs the skill in any other AI">Copy Prompt</button>
  </div>
  <p class="pk-ai-skill-status" role="status" aria-live="polite"></p>
</div>`;
  }

  const api = () => pkRoot.polykit?.addons;

  function setStatus(card, text, tone = '') {
    const s = card?.querySelector('.pk-ai-skill-status');
    if (!s) return;
    s.textContent = text;
    s.dataset.tone = tone;
  }

  async function run(btn) {
    const card = btn.closest('[data-ai-skill-card]');
    const what = btn.dataset.aiSkill;
    if (!api()) return setStatus(card, 'Open PolyKit to use this.', 'bad');
    btn.disabled = true;
    try {
      if (what === 'install') {
        const res = await api().skillInstall();
        setStatus(card, res?.message || (res?.success ? 'Installed.' : 'Could not install the skill.'), res?.success ? 'good' : 'bad');
      } else {
        const res = await api().skillPrompt();
        if (!res?.success) return setStatus(card, res?.message || 'Could not make the prompt.', 'bad');
        await pkRoot.navigator.clipboard.writeText(res.text);
        setStatus(card, 'Copied. Paste it into any AI chat.', 'good');
      }
    } catch (err) {
      setStatus(card, err?.message || 'Something went wrong.', 'bad');
    } finally {
      btn.disabled = false;
    }
  }

  /** Fills every [data-ai-skill-slot] in root with the card. */
  function mount(root) {
    for (const slot of (root || pkRoot.document)?.querySelectorAll?.('[data-ai-skill-slot]') || []) {
      if (!slot.firstElementChild) slot.innerHTML = html();
    }
  }

  let wired = false;
  function wire() {
    if (wired || !pkRoot.document) return;
    wired = true;
    pkRoot.document.addEventListener('click', (e) => {
      const btn = e.target?.closest?.('[data-ai-skill]');
      if (btn && !btn.disabled) run(btn);
    });
  }

  const card = { html, mount, wire };
  pkRoot.PolyKitAiSkillCard = card;
  if (pkRoot.document) {
    wire();
    mount();
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = card;
})(typeof window !== 'undefined' ? window : globalThis);
