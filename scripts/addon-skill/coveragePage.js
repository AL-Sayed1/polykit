'use strict';

// The Help page "What addons can do", generated from docs/addon-coverage.json by build-addon-skill.js.
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const SOURCE = path.join(ROOT, 'docs', 'addon-coverage.json');
const PAGE = path.join(ROOT, 'src', 'renderer', 'features', 'help', 'pages', 'addonCoverage.js');

const cell = (value) => {
  if (value === 'missing') return 'Not yet';
  const at = value.indexOf(':');
  const rest = value.slice(at + 1);
  if (value.startsWith('partial:')) {
    const [member, limit] = rest.split('|');
    return `Partly: \`${member}\`, ${limit}`;
  }
  return value.startsWith('supported:') ? `\`${rest}\`` : `No: ${rest}`;
};

function page(coverage, repo) {
  const columns = Object.entries(coverage.columns);
  return {
    id: 'addon-coverage',
    group: 'developers',
    after: 'addon-content',
    title: 'What addons can do',
    kicker: 'Developer guide',
    icon: 'puzzle',
    summary: 'Every part of PolyKit, what an addon can do with it, what is refused and why, and what is not there yet.',
    keywords: ['coverage', 'hooks', 'supported', 'compatibility', 'stable', 'unstable', 'deprecated', 'request', 'limits'],
    related: ['addon-content', 'addon-app-api', 'addon-main-api'],
    sections: [
      ...coverage.sections.map((section) => ({
        id: section.id,
        title: section.title,
        blocks: [['table', ['', ...columns.map(([, label]) => label)], section.rows.map((row) => [row.title, ...columns.map(([key]) => cell(row[key]))])]],
      })),
      {
        id: 'later',
        title: 'Not possible yet',
        blocks: [['list', coverage.later.map((item) => item.title)]],
      },
      {
        id: 'compatibility',
        title: 'Compatibility',
        blocks: [
          ['p', 'A **stable** member is not removed and keeps its signature: an addon written for it keeps working. Each member says which PolyKit added it, so set `"polykit": ">=…"` in addon.json to the newest one you use; `pkaddon check` tells you.'],
          ['list', [
            'A member marked **unstable** can change in any release. Guard it, and expect to update.',
            'A **deprecated** member still works. The API reference names what to use instead.',
          ]],
        ],
      },
      {
        id: 'request',
        title: 'Asking for a hook',
        blocks: [
          ['p', `If a row says "Not yet", or your idea has no row, [ask for a hook](${repo}/issues/new?template=addon-hook-request.yml). Describe the general moment or place and three unrelated addons that would use it.`],
        ],
      },
    ],
  };
}

function source() {
  const coverage = JSON.parse(fs.readFileSync(SOURCE, 'utf8'));
  const repo = require(path.join(ROOT, 'package.json')).repository.url.replace(/\.git$/, '');
  return `// GENERATED from docs/addon-coverage.json by scripts/build-addon-skill.js. Change the JSON, then: npm run docs:sync
(function attachHelpPagesAddonCoverage(pkRoot) {
  'use strict';
  const Docs = pkRoot.PolyKitHelpDocs || require('../../../../shared/helpDocs.js');

  Docs.addPages([${JSON.stringify(page(coverage, repo), null, 2).replace(/\n/g, '\n  ')}]);
})(typeof window !== 'undefined' ? window : globalThis);
`;
}

/** Writes the page unless `check`; returns true when the file on disk was out of date. */
function syncCoveragePage(check) {
  const next = source();
  const now = fs.existsSync(PAGE) ? fs.readFileSync(PAGE, 'utf8').replace(/\r\n/g, '\n') : null;
  if (now === next) return false;
  if (!check) fs.writeFileSync(PAGE, next);
  return true;
}

module.exports = { syncCoveragePage, source, PAGE };
