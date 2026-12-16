// The AI skill for building addons (ai-skill/skills/polykit-addon, shipped inside the app). "Install for AI Tools"
// copies it into the skills folder of each AI coding tool found on this computer; "Copy Prompt" gives any other AI
// the path of PolyKit's own copy. Both keep <userData>/ai-skill/polykit-addon up to date with this version.
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { AI_SKILL_TOOLS: TOOLS } = require('../shared/projectMeta');

const SKILL_NAME = 'polykit-addon';

// Plain read/write copy: works when the source is inside app.asar, where fs.cpSync does not.
function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, ent.name);
    const to = path.join(dest, ent.name);
    if (ent.isDirectory()) copyDir(from, to);
    else if (ent.isFile()) fs.writeFileSync(to, fs.readFileSync(from));
  }
}

/** Replaces dest with a fresh copy of src, through a temporary folder so a failed copy leaves the old one. */
function replaceDir(src, dest) {
  const tmp = `${dest}.copying-${process.pid}`;
  fs.rmSync(tmp, { recursive: true, force: true });
  copyDir(src, tmp);
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.renameSync(tmp, dest);
}

// Names and bytes of everything in the folder: two builds of one version may carry different skills.
function hashDir(dir, hash = crypto.createHash('sha256')) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const file = path.join(dir, ent.name);
    hash.update(`${ent.name}\0`);
    if (ent.isDirectory()) hashDir(file, hash);
    else if (ent.isFile()) hash.update(fs.readFileSync(file));
  }
  return hash;
}

function createAddonSkill({ appPath, userDataDir, appVersion = '0.0.0', homeDir = os.homedir() } = {}) {
  const source = path.join(appPath, 'ai-skill', 'skills', SKILL_NAME);
  const localCopy = path.join(userDataDir, 'ai-skill', SKILL_NAME);
  const stampFile = path.join(localCopy, '.polykit-version');

  function bundled() {
    return fs.existsSync(path.join(source, 'SKILL.md'));
  }

  /** PolyKit's own copy, refreshed when this build of PolyKit has not written it yet. */
  function ensureLocal() {
    if (!bundled()) throw new Error('This copy of PolyKit has no addon skill.');
    const wanted = `${appVersion} ${hashDir(source).digest('hex').slice(0, 16)}`;
    let stamp = '';
    try { stamp = fs.readFileSync(stampFile, 'utf8').trim(); } catch { /* first time */ }
    if (stamp !== wanted || !fs.existsSync(path.join(localCopy, 'SKILL.md'))) {
      replaceDir(source, localCopy);
      fs.writeFileSync(stampFile, wanted);
    }
    return localCopy;
  }

  function detect() {
    return TOOLS.map((t) => ({ ...t, found: fs.existsSync(path.join(homeDir, ...t.home)), target: path.join(homeDir, ...t.skills, SKILL_NAME) }));
  }

  /** Copies the skill into every AI tool found. Returns { success, installed: [names], localPath, message }. */
  function install() {
    try {
      const local = ensureLocal();
      const installed = [];
      const failed = [];
      for (const t of detect().filter((x) => x.found)) {
        try {
          replaceDir(local, t.target);
          try { fs.rmSync(path.join(t.target, '.polykit-version'), { force: true }); } catch { /* fine */ }
          installed.push(t.name);
        } catch (err) {
          failed.push(`${t.name} (${err.code || err.message})`);
        }
      }
      if (!installed.length && !failed.length) {
        return { success: true, installed, localPath: local, message: 'No AI coding tools found on this computer. Use Copy Prompt for any other AI.' };
      }
      const parts = [];
      if (installed.length) parts.push(`Installed for ${installed.join(', ')}.`);
      if (failed.length) parts.push(`Could not install for ${failed.join(', ')}.`);
      return { success: installed.length > 0, installed, failed, localPath: local, message: parts.join(' ') };
    } catch (err) {
      return { success: false, installed: [], message: err?.message || String(err) };
    }
  }

  /** The prompt that has any AI install the skill from PolyKit's own copy. */
  function prompt() {
    try {
      const local = ensureLocal();
      const text = [
        `Install the PolyKit addon skill (PolyKit ${appVersion}) so you can build PolyKit addons for me.`,
        '',
        `1. The skill is the folder ${local}`,
        `2. If you support skills, copy that whole folder into your skills folder as "${SKILL_NAME}" (for example ~/.claude/skills/${SKILL_NAME}, ~/.codex/skills/${SKILL_NAME} or this project's skills folder) and load it.`,
        `3. If you do not support skills, read ${path.join(local, 'SKILL.md')} now and follow it whenever we work on a PolyKit addon. Its tools run with Node.js 18 or newer: node "${path.join(local, 'scripts', 'pkaddon.js')}" help`,
        '',
        'Then ask me what addon I want to build.',
      ].join('\n');
      return { success: true, text, localPath: local };
    } catch (err) {
      return { success: false, message: err?.message || String(err) };
    }
  }

  return { install, prompt, detect, ensureLocal, bundled, source, localCopy };
}

module.exports = { createAddonSkill, TOOLS, SKILL_NAME };
