'use strict';

// "Build Addons with AI" in the real app: the card on AI & MCP and on the addon guide, its two buttons, the
// Build Your Own button and hover in Settings → Addons, and an addon loaded from a folder by `pkaddon dev`.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { describe } = require('node:test');
const { it } = require('./helpers/shard');

const { createHermeticEnv, runElectronSmoke } = require('./helpers/testEnv');

const ROOT = path.join(__dirname, '..', '..');
const CLI = path.join(ROOT, 'ai-skill', 'skills', 'polykit-addon', 'scripts', 'pkaddon.js');

describe('Tier 3: building addons with AI', () => {
  it('T3-AS-01: the AI card installs the skill and copies the prompt; Settings has Build Your Own; a dev-linked folder loads', async () => {
    const env = createHermeticEnv();
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-e2e-home-'));
    fs.mkdirSync(path.join(home, '.claude'), { recursive: true });
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-e2e-dev-'));
    const addonDir = path.join(work, 'dev-pal');
    const made = spawnSync(process.execPath, [CLI, 'new', 'dev-pal', '--parts', 'view', '--dir', addonDir, '--yes'], { encoding: 'utf8' });
    assert.equal(made.status, 0, made.stdout + made.stderr);
    const linked = spawnSync(process.execPath, [CLI, 'dev', addonDir, '--once'], { encoding: 'utf8', env: { ...process.env, POLYKIT_DATA_DIR: env.dataDir } });
    assert.equal(linked.status, 0, linked.stdout + linked.stderr);
    try {
      const script = `(async () => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const $ = (id) => document.getElementById(id);
        await sleep(2500);
        const out = {};
        let copied = '';
        try { navigator.clipboard.writeText = async (t) => { copied = String(t); }; } catch {}
        const list = (await window.polykit.addons.list()).addons;
        out.dev = list.filter((a) => a.dev).map((a) => a.id + ':' + a.status);
        out.devView = Boolean(document.querySelector('[data-view="dev-pal"], #view-addon-dev-pal, [data-addon-view="dev-pal"]')) || window.PolyKitAddons.list().some((a) => a.id === 'dev-pal' && a.status === 'active');

        document.querySelector('[data-view="ide"]')?.click();
        await sleep(500);
        const ideCard = document.querySelector('#view-ide [data-ai-skill-card]');
        out.ideCard = Boolean(ideCard);
        out.ideButtons = ideCard ? [...ideCard.querySelectorAll('button')].map((b) => b.textContent.trim()) : [];
        ideCard?.querySelector('[data-ai-skill="install"]').click();
        await sleep(1500);
        out.installStatus = ideCard?.querySelector('.pk-ai-skill-status')?.textContent || '';
        ideCard?.querySelector('[data-ai-skill="prompt"]').click();
        await sleep(800);
        out.promptStatus = ideCard?.querySelector('.pk-ai-skill-status')?.textContent || '';
        out.copied = copied;

        document.querySelector('[data-view="settings"]')?.click();
        await sleep(600);
        const sec = $('set-sec-addons');
        out.buildButton = $('btn-set-addons-build')?.textContent.trim() || '';
        out.hint = $('set-addons-build-hint')?.innerText || '';
        out.aiCardInSettings = Boolean(sec?.querySelector('[data-ai-skill-card]'));
        // The addon list lives in the Manage Addons popup.
        out.devRow = document.querySelector('#addons-sheet [data-addon-id="dev-pal"]')?.textContent || '';
        out.devRowRemove = Boolean(document.querySelector('#addons-sheet [data-addon-id="dev-pal"] .btn-danger'));
        $('btn-set-addons-build')?.click();
        await sleep(800);
        out.guideOpen = document.querySelector('.view.active')?.id || '';
        out.guideCard = Boolean(document.querySelector('.pk-doc-aiskill [data-ai-skill-card]'));
        out.guideFirstHeading = document.querySelector('.pk-doc-aiskill')?.closest('section')?.querySelector('h2,h3')?.textContent || '';
        return out;
      })()`;

      const smoke = await runElectronSmoke({
        dataDir: env.dataDir,
        configPath: env.configPath,
        electronUserData: env.electronUserData,
        offscreen: true,
        script,
        timeoutMs: 60000,
        extraEnv: { HOME: home, USERPROFILE: home },
      });
      assert.equal(smoke.exitCode, 0, smoke.stderr);
      const out = smoke.report.customResult;
      assert.ok(out, JSON.stringify(smoke.report).slice(0, 2000));

      assert.deepEqual(out.dev, ['dev-pal:active']);
      assert.equal(out.ideCard, true);
      assert.deepEqual(out.ideButtons, ['Install for AI Tools', 'Copy Prompt']);
      assert.match(out.installStatus, /Claude Code/);
      assert.ok(fs.existsSync(path.join(home, '.claude', 'skills', 'polykit-addon', 'SKILL.md')), 'the skill was copied for Claude Code');
      assert.match(out.promptStatus, /Copied/);
      assert.match(out.copied, /polykit-addon/);
      assert.ok(out.copied.includes(path.join(env.dataDir, 'ai-skill', 'polykit-addon')) || /ai-skill/.test(out.copied), out.copied);

      assert.equal(out.buildButton, 'Build Your Own');
      assert.match(out.hint, /Kip/);
      assert.equal(out.aiCardInSettings, false, 'Settings stays tidy: the AI card is on the guide');
      assert.match(out.devRow, /From folder/);
      assert.equal(out.devRowRemove, false, 'a linked folder is unlinked with pkaddon, not removed');
      assert.equal(out.guideCard, true, 'Build Your Own opens the guide, which leads with the AI card');
    } finally {
      env.cleanup?.();
    }
  });
});
