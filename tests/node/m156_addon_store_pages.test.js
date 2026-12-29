'use strict';

// The addon store's pages: the filter with a crowd of addons, and what the pages say about them.
const test = require('node:test');
const assert = require('node:assert/strict');

const { place, CATEGORIES } = require('../../src/shared/addonCategories');
const Filter = require('../../src/renderer/features/store/filter');
const { parseLink } = require('../../src/main/deepLinks');

globalThis.PolyKitIcons ||= require('../../src/renderer/core/icons');
const Pages = require('../../src/renderer/features/store/pages');

const addon = (id, more = {}) => ({
  id, source: 'official', key: `${more.source || 'official'}/${id}`, name: id, category: 'Miscellaneous', tags: [], summary: '', description: [], pictures: [], logo: '', homepage: '', facts: [],
  version: '1.0.0', polykit: '4.0.0', size: 1000, versions: [{ version: '1.0.0', date: '', notes: '' }], ...more,
});

test('PolyKit owns the categories, and another one becomes a tag', () => {
  assert.deepEqual(place('Themes'), { category: 'Themes', tag: '' });
  assert.deepEqual(place('study TOOLS'), { category: 'Study tools', tag: '' });
  assert.deepEqual(place('LMS'), { category: 'Courses', tag: 'LMS' }, 'what the lists said before there was a store');
  assert.deepEqual(place('Games'), { category: 'Miscellaneous', tag: 'Games' });
  assert.deepEqual(place(''), { category: 'Miscellaneous', tag: '' });
});

test('the filter stays short with 60 addons of 6 repositories, and offers only what leaves something', () => {
  const repositories = [...'abcdef'].map((id) => ({ id, name: `Repository ${id}`, count: 10 }));
  const addons = Array.from({ length: 60 }, (_, n) => addon(`x${n}`, {
    source: repositories[n % 6].id, ...(({ category }) => ({ category }))(place(['Themes', 'Languages', 'Fun', 'Courses'][n % 4])), tags: [`Tag ${n % 40}`, n % 2 ? 'Dark' : 'dark'],
  }));
  const all = Filter.options(addons, Filter.NOTHING, repositories);
  assert.deepEqual(all.categories.map((c) => [c.label, c.n]), [['Courses', 15], ['Themes', 15], ['Miscellaneous', 30]]);
  assert.ok(all.categories.length <= CATEGORIES.length);
  assert.equal(all.sources.length, 6);
  assert.equal(all.tags.length, 41, 'one entry for a tag, however it is capitalised');
  assert.equal(all.tags[0].n, 60);

  const picked = { ...Filter.NOTHING, category: 'Themes', tags: ['Tag 4'] };
  const some = Filter.options(addons, picked, repositories);
  assert.deepEqual(Filter.find(addons, picked).map((a) => a.id), ['x4', 'x44']);
  assert.deepEqual(some.categories.map((c) => [c.label, c.n, c.on]), [['Themes', 2, true]]);
  assert.deepEqual(some.sources.map((s) => s.value), ['c', 'e']);
  assert.deepEqual(some.tags.map((t) => [t.label, t.on]), [['Tag 4', true], ['dark', false]]);
  assert.deepEqual(Filter.options(addons, Filter.NOTHING, [repositories[0]]).sources, [], 'one repository is no choice');
  assert.deepEqual(Filter.toggleTag(['Dark', 'Calm'], 'dark'), ['Calm']);
});

test('a search looks through names, words, tags and repositories, with names first', () => {
  const list = [addon('Atlas', { summary: 'Draw on a map' }), addon('Drawer', { tags: ['Maps'] }), addon('Other', { source: 'r' })];
  const find = (query) => Filter.find(list, { ...Filter.NOTHING, query }, (id) => (id === 'r' ? 'Map makers' : '')).map((a) => a.id);
  assert.deepEqual(find('draw'), ['Drawer', 'Atlas']);
  assert.deepEqual(find('map'), ['Atlas', 'Drawer', 'Other']);
  assert.deepEqual(find('map draw'), ['Atlas', 'Drawer']);
  assert.deepEqual(find('nothing'), []);
});

const model = (more = {}) => {
  const addons = more.addons || [];
  return {
    page: 'discover', query: '', category: '', tags: [], source: '', slide: 0, addon: '', fresh: '', leaveTo: 'Settings', addons, found: addons, installed: [], updates: [], recent: [], stories: [], shelves: [], filters: null,
    busy: new Map(), loading: false, checking: false, checkedAt: 0, repos: [{ id: 'official', name: 'PolyKit', official: true, auto: true, okAt: 0 }],
    repo: (id) => ({ official: { name: 'PolyKit' }, r: { name: 'Theirs', where: 'github.com/a/b' } })[id] || null, repoName: () => 'Theirs', byKey: (key) => addons.find((a) => a.key === key) || null,
    hasPicture: (a) => a.pictures.length > 0, instead: false, own: () => null, opens: () => '', updateFor: () => null, listingOf: () => null, ...more,
  };
};

test('nothing an addon’s maker writes can become markup', () => {
  const evil = '<img src=x onerror=alert(1)>"\'';
  const a = addon('evil', { source: 'r', key: 'r/evil', name: evil, summary: evil, category: evil, tags: [evil], description: [evil], homepage: `https://x.example/"${evil}`, facts: [{ id: evil, title: evil, detail: evil }], pictures: [{ url: 'https://x.example', sha256: 'a', caption: evil }], versions: [{ version: evil, date: '', notes: `- ${evil}\n**${evil}** [${evil}](javascript:alert(1)) \`${evil}\`` }] });
  const m = model({ addons: [a], addon: a.key, shelves: [{ title: 'More', categories: [evil] }] });
  for (const page of ['discover', 'search', 'addon']) {
    const html = Pages.page({ ...m, page, tags: [evil], query: evil });
    assert.doesNotMatch(html, /<img src=x|onerror=alert\(1\)>|href=/, page);
  }
  for (const html of [Pages.trustSheet(m, a, null), Pages.linkFound({ name: evil, about: evil, where: evil, addons: [a] }), Pages.moreSheet([{ addon: a, added: a.facts }]), Pages.lightbox(a, 0), Pages.addSheet(evil)]) assert.doesNotMatch(html, /<img src=x/);
});

test('a shelf needs addons, a long one is cut short, and release notes keep their lists', () => {
  const addons = Array.from({ length: 12 }, (_, n) => addon(`t${n}`, { category: 'Themes' }));
  const html = Pages.page(model({ addons, shelves: [{ title: 'Themes', categories: ['Themes'] }, { title: 'More', categories: ['Miscellaneous'] }] }));
  assert.equal(html.match(/pk-store-row/g).length, 8);
  assert.match(html, /See all 12/);
  assert.doesNotMatch(html, />More</);
  assert.equal(Pages.notes('# Title\n\nHello **you**.\n\n- One\n- Two `x`\n  goes on'), '<p class="pk-store-note">Hello <b>you</b>.</p><ul class="pk-store-news"><li>One</li><li>Two <code>x</code> goes on</li></ul>');
});

test('a shelf of more than four addons keeps their pictures in a row that scrolls, when most have one', () => {
  const some = (n, pictured) => Array.from({ length: n }, (_, i) => addon(`t${i}`, { category: 'Themes', pictures: i < pictured ? [{ url: 'https://x.example/1', caption: '' }] : [] }));
  const shelf = (addons) => Pages.parts.shelf(model(), 'Themes', addons, { category: 'Themes' });
  const seven = shelf(some(7, 7));
  assert.equal(seven.match(/class="pk-store-card"/g).length, 7);
  assert.match(seven, /See all 7/);
  assert.equal(seven.match(/data-strip=/g).length, 2);
  assert.equal(shelf(some(12, 12)).match(/class="pk-store-card"/g).length, 8);
  assert.doesNotMatch(shelf(some(7, 0)) + shelf(some(7, 3)), /pk-store-rail/);
  assert.doesNotMatch(shelf(some(4, 4)), /pk-store-rail|See all 4/);
  assert.match(shelf(some(1, 1)), /pk-store-grid is-one/, 'a lone addon fills its shelf');
});

test('addons without pictures are a list, and a way back shows only when there is a page to go back to', () => {
  const plain = [addon('a', { category: 'Themes' }), addon('b', { category: 'Themes' })];
  const shelves = [{ title: 'Themes', categories: ['Themes'] }];
  const listed = Pages.page(model({ addons: plain, shelves, leaveTo: '' }));
  assert.doesNotMatch(listed, /pk-store-card"|data-leave/);
  assert.equal(listed.match(/class="pk-store-row"/g).length, 2);
  const one = Pages.page(model({ addons: [plain[0], addon('c', { category: 'Themes', pictures: [{ url: 'https://x.example/1', caption: '' }] })], shelves }));
  assert.equal(one.match(/class="pk-store-card"/g).length, 2, 'next to a picture, the others keep their cards');
  assert.match(one, /data-leave/);
  const nothing = { page: 'search', category: 'Courses', found: [] };
  assert.match(Pages.page(model({ ...nothing, loading: true })), /Getting the addons/);
  assert.match(Pages.page(model(nothing)), /could not be reached/);
});

test('the button in the sidebar says what waits, and opens the page about it', () => {
  const { _news: news } = require('../../src/renderer/features/store/button');
  const installed = [{ id: 'a', name: 'One' }, { id: 'b', name: 'Two' }, { id: 'c', name: 'Off', enabled: false }];
  assert.deepEqual(news({ installed }), { mark: '', hint: '', page: 'discover' });
  assert.deepEqual(news({ installed, updates: [{ id: 'a' }] }), { mark: 'update', hint: 'One has an update', page: 'updates' });
  assert.deepEqual(news({ installed, updates: [{ id: 'a' }, { id: 'b' }] }, ['b', 'c']), { mark: 'attention', hint: '2 addon updates, Two needs attention', page: 'updates' });
  assert.deepEqual(news({ installed: [{ id: 'a', name: 'One', error: 'no' }] }), { mark: 'attention', hint: 'One needs attention', page: 'installed' });
  assert.deepEqual(news({ installed, repositories: [{ name: 'Extras', movedTo: 'who' }] }), { mark: 'attention', hint: 'Extras has a new owner', page: 'repositories' });
  assert.deepEqual(news({ installed: [{ id: 'a', name: 'One', error: 'off' }], safeMode: true }), { mark: '', hint: '', page: 'discover' });
});

test('store links open the store, and a repository link only shows what is there', () => {
  assert.deepEqual(parseLink('polykit://store'), { type: 'store', target: { addon: '' } });
  assert.deepEqual(parseLink('polykit://store/kip-arcade'), { type: 'store', target: { addon: 'kip-arcade' } });
  assert.equal(parseLink('polykit://store/../x'), null);
  assert.deepEqual(parseLink('polykit://repository?url=https://github.com/a/b'), { type: 'store', target: { repository: 'https://github.com/a/b' } });
  assert.equal(parseLink('polykit://repository?url=javascript:alert(1)'), null);
  assert.equal(parseLink('polykit://repository'), null);
});

test('the website shows an addon’s own words as text, and links its page, filters and list', async () => {
  const { addonPages } = await import('../../site/addons.mjs');
  const { esc } = require('../../src/shared/escape');
  const site = addonPages({ esc, icon: () => '', md: (s) => `<p>${esc(s)}</p>`, Pages });
  const one = (id, more = {}) => ({
    id, name: `<b>${id}</b>`, summary: 'A & B', category: 'Themes', tags: ['C++'], description: ['</script><script>alert(1)</script>'], logo: '',
    pictures: [{ type: 'webp', caption: '"quoted"' }], homepage: '', version: '1.0.0', polykit: '', size: 1200, download: 'https://example.org/a.pkaddon',
    versions: [{ version: '1.0.0', date: '2026-12-28', notes: 'New' }], repository: { url: 'https://example.org/addons.json' }, facts: [], ...more,
  });
  const all = [one('a'), one('b'), one('c', { category: 'Courses', tags: [] })];
  const page = site.page(all[0], all);
  assert.ok(!page.includes('<b>a</b>') && !page.includes('<script>'));
  assert.match(page, /href="polykit:\/\/store\/a"/);
  assert.match(page, /href="\.\.\/addons\.html\?tag=C%2B%2B"/);
  assert.match(page, /1\.0\.0 · Dec 28, 2026/);
  assert.ok(page.includes('../addons/b.html') && !page.includes('../addons/c.html'), 'only addons like it are suggested');
  assert.ok(!site.data(all).includes('</script>'));
  const look = site.discover([{ id: 'b', kicker: '<i>', title: 'T' }, { id: 'gone', title: 'Not listed' }], all, CATEGORIES);
  assert.ok(look.includes('href="addons/b.html"') && !look.includes('<i>') && !look.includes('gone'));
  assert.equal(look.match(/pk-store-shelf/g).length, 2, 'a shelf for the themes, and one for what is left over');
  assert.match(look, /href="addons\.html\?category=Themes" data-category="Themes">See all</);
  assert.doesNotMatch(look + site.found(all), /data-get|data-picture|<b>a<\/b>/, 'there is nothing to install on a page, so everything is a link');
  assert.equal(site.found(all).match(/aria-label="Get /g).length, 3, 'every addon has its button');
  assert.equal(JSON.parse(site.data(all)).length, 3);
});

test('the filter offers each category once, in the app and on the website, whatever tags the addons bring', () => {
  const Categories = require('../../src/shared/addonCategories');
  const Filter = require('../../src/renderer/features/store/filter');
  assert.deepEqual(['Courses', 'COURSES', 'course', 'Study-tools', 'theme', 'Miscellaneous'].map(Categories.repeats), Array(6).fill(true));
  assert.deepEqual(['Course planning', 'Dark theme', 'Studying', ''].map(Categories.repeats), Array(4).fill(false));
  const addons = [['Courses', ['Grades']], ['Themes', ['Dark']]].map(([category, tags], i) => ({ name: `a${i}`, summary: '', category, tags, description: [], source: 'official' }));
  const { categories, tags } = Filter.options(addons, Filter.NOTHING, []);
  assert.deepEqual([categories.map((c) => c.label), tags.map((t) => t.label)], [['Courses', 'Themes'], ['Dark', 'Grades']]);
});
