// "Building an addon with AI?": copies the command that installs the addon skill matching this PolyKit version from
// GitHub (shared/projectMeta.js). One quiet line at the foot of AI Integration & MCP and at the top of the developer
// guide (the 'aiskill' help block), and nowhere else.
(function attachPolyKitAiSkillCard(pkRoot) {
  'use strict';

  function html() {
    return `<div class="pk-ai-skill" data-ai-skill-card>
  <p>Building an addon with AI? Copy the install command for
    <button type="button" data-ai-skill="claude">Claude Code</button> or
    <button type="button" data-ai-skill="other">another agent</button>.
    <span class="pk-ai-skill-status" role="status" aria-live="polite"></span></p>
</div>`;
  }

  function setStatus(card, text, tone = '') {
    const s = card?.querySelector('.pk-ai-skill-status');
    if (!s) return;
    s.textContent = text;
    s.dataset.tone = tone;
  }

  async function run(btn) {
    const card = btn.closest('[data-ai-skill-card]');
    const Meta = pkRoot.PolyKitProjectMeta || (typeof module !== 'undefined' && module.exports ? require('../../../shared/projectMeta') : null);
    try {
      const about = await pkRoot.polykit?.settings?.about?.();
      if (!about?.version) return setStatus(card, 'Open PolyKit to use this.', 'bad');
      await pkRoot.navigator.clipboard.writeText(Meta.aiSkillCommands(about.version)[btn.dataset.aiSkill]);
      setStatus(card, 'Copied. Run it in a terminal.', 'good');
    } catch (err) {
      setStatus(card, err?.message || 'Could not copy the command.', 'bad');
    }
  }

  /** Fills every [data-ai-skill-slot] in root with the line. */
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
      if (btn) run(btn);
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
