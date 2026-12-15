'use strict';

// Single Node-side accessor for PolyKit's package version, repository, and license.
// Fails fast if package.json is missing or malformed so builds, MCP, and updates never fall back to stale defaults.

const pkg = require('../../package.json');
const { repoFromPackage } = require('./updates');

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)(?:[-+][0-9A-Za-z.-]+)?$/;
const raw = String(pkg.version || '').trim();
const match = SEMVER_RE.exec(raw);
if (!match) {
  throw new Error(`Invalid package.json version: "${raw}"`);
}

const APP_VERSION = raw;
const APP_CORE_VERSION = `${match[1]}.${match[2]}.${match[3]}`;
const APP_MAJOR_MINOR = `${match[1]}.${match[2]}.0`;
const APP_LICENSE = String(pkg.license || '');
const APP_REPO = repoFromPackage(pkg);
if (!APP_REPO) {
  throw new Error('package.json repository must point to github.com/<owner>/<repo>');
}

module.exports = {
  pkg,
  APP_VERSION,
  APP_CORE_VERSION,
  APP_MAJOR_MINOR,
  APP_LICENSE,
  APP_REPO,
  APP_REPO_SLUG: `${APP_REPO.owner}/${APP_REPO.repo}`,
  APP_REPO_URL: `https://github.com/${APP_REPO.owner}/${APP_REPO.repo}`,
};
