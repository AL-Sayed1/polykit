'use strict';

// Code Runner settings (Stage K4): `<userData>/coderunner_settings.json` = { version, warningAcknowledged,
// customToolchains[] }. Written only by the desktop IPC (Settings → Code Runner, first-run notice). The MCP server
// may READ custom toolchain ids to validate card languages; it never writes here and never runs anything.

const path = require('path');
const { writeJsonAtomic, readJsonStrict } = require('../storage/atomicJson');
const { validateCustomToolchains } = require('./customToolchains');

const FILE_NAME = 'coderunner_settings.json';
const VERSION = 1;

function settingsPath(dataDir) {
  return path.join(dataDir, FILE_NAME);
}

function loadSettings(dataDir) {
  const raw = readJsonStrict(settingsPath(dataDir), { fallback: null }) || {};
  const v = validateCustomToolchains(Array.isArray(raw.customToolchains) ? raw.customToolchains : []);
  return {
    version: VERSION,
    warningAcknowledged: raw.warningAcknowledged === true,
    customToolchains: v.ok ? v.toolchains : [],
  };
}

function saveSettings(dataDir, patch = {}) {
  const cur = loadSettings(dataDir);
  const next = { ...cur };
  if (patch.warningAcknowledged !== undefined) next.warningAcknowledged = patch.warningAcknowledged === true;
  if (patch.customToolchains !== undefined) {
    const v = validateCustomToolchains(patch.customToolchains);
    if (!v.ok) return { ok: false, message: v.message };
    next.customToolchains = v.toolchains;
  }
  writeJsonAtomic(settingsPath(dataDir), next);
  return { ok: true, settings: next };
}

// Never throws: used by the MCP schema validator to accept custom language ids.
function readCustomToolchainIds(dataDir) {
  try {
    return loadSettings(dataDir).customToolchains.map((t) => t.id);
  } catch {
    return [];
  }
}

module.exports = { FILE_NAME, loadSettings, saveSettings, readCustomToolchainIds, settingsPath };
