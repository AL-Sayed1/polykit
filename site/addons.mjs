// The website's addon store: a page to look around in and a page for each official addon. PolyKit's own store draws it
// (src/renderer/features/store/pages.js, with its styles), from the same lists, so the two look alike by themselves.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (iso) => (iso ? `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8))}, ${iso.slice(0, 4)}` : '');
const size = (bytes) => (bytes >= 1e6 ? `${(bytes / 1e6).toFixed(bytes >= 1e7 ? 0 : 1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`);

/** `esc` escapes text, `icon` draws one of PolyKit's icons, `md` turns release notes into markup, `Pages` is pages.js. */
export function addonPages({ esc, icon, md, Pages }) {
  const { parts, TRUST } = Pages;
  const shot = (a, i, rel) => `${rel}assets/addons/${esc(a.id)}-${i + 1}.${a.pictures[i].type}`;
  const filterLink = (rel, kind, value) => `${rel}addons.html?${kind}=${encodeURIComponent(value)}`;
  /** An addon and a model the way pages.js wants them, with addresses that work from `rel`. */
  const listing = (a, rel) => ({ ...a, source: 'official', key: a.id, logo: a.logo ? `${rel}assets/addons/${a.id}.png` : '' });
  const model = (rel) => ({
    link: (a) => `${rel}addons/${a.id}.html`,
    linkTo: (category) => filterLink(rel, 'category', category),
    src: (a, i) => shot(a, i, rel),
    hasPicture: (a) => a.pictures.length > 0,
    busy: new Map(),
    own: () => null,
  });

  /** What the page opens with: the featured addons one at a time, then a shelf for each category. */
  function discover(featured, addons, categories) {
    const m = model('');
    const all = addons.map((a) => listing(a, ''));
    const stories = featured.map((f) => ({ ...f, a: all.find((a) => a.id === f.id) })).filter((f) => f.a);
    const slides = stories.map((s, i) => (i ? parts.slide(m, s) : parts.slide(m, s).replace(' loading="lazy"', '')));
    return `${slides.length ? `<div class="market-featured"><div class="market-slides" data-market-slides>${slides.join('')}</div>${parts.dots(stories, 0)}</div>` : ''}
${Pages.shelvesOf(all, categories).map((s) => parts.shelf(m, s.title, all.filter((a) => s.categories.includes(a.category)), { category: s.categories.length === 1 ? s.categories[0] : '' })).join('')}`;
  }

  /** Every addon as a card, for what a search or the filter finds. */
  const found = (addons) => parts.several(model(''), addons.map((a) => listing(a, '')), 'is-three');

  /** What the filter needs to know about every addon, for the browser. */
  const data = (addons) => JSON.stringify(addons.map((a) => ({ id: a.id, name: a.name, summary: a.summary, category: a.category, tags: a.tags, description: a.description, source: 'official' }))).replace(/</g, '\\u003c');

  /** The addons most like this one, as in PolyKit: the same category first, then shared tags. */
  function like(a, addons) {
    const near = (x) => (x.category === a.category ? 2 : 0) + x.tags.filter((t) => a.tags.includes(t)).length;
    return addons.filter((x) => x.id !== a.id && near(x)).sort((x, y) => near(y) - near(x)).slice(0, 3);
  }

  function page(a, addons) {
    const [now = {}] = a.versions;
    const fact = (name, value) => (value ? `<div><dt>${name}</dt><dd>${value}</dd></div>` : '');
    const others = like(a, addons);
    return `
<main id="main" class="addon-page" data-addon-page="${esc(a.id)}" data-version="${esc(a.version)}" data-list="${esc(a.repository.url)}">
  <div class="wrap">
    <a class="text-link addon-back" href="../addons.html">${icon('arrowRight', 14)} All addons</a>
    <header class="addon-head">
      ${parts.logo(listing(a, '../'), 96)}
      <div class="addon-head-text">
        <h1 class="h-display">${esc(a.name)}</h1>
        <p class="lead">${esc(a.summary)}</p>
      </div>
      <div class="addon-get">
        <a class="btn-pill btn-pill-primary" href="polykit://store/${esc(a.id)}" data-market-app>Open in PolyKit</a>
        <a class="text-link" href="${esc(a.download)}" data-market-download>Download the file</a>
      </div>
      <p class="addon-needs" data-market-needs role="status"><span>The button needs PolyKit 4.4.0 or newer on your computer.</span> <a class="text-link" href="../index.html#download">Get PolyKit</a></p>
      <p class="addon-trust">${TRUST}</p>
    </header>
  </div>
  ${a.pictures.length ? `<div class="pk-store-strip addon-strip" data-market-strip><div class="addon-shots" tabindex="0" role="group" aria-label="Pictures of ${esc(a.name)}">${a.pictures.map((p, i) => `
      <figure><a href="${shot(a, i, '../')}"><img src="${shot(a, i, '../')}" alt="${esc(p.caption)}"${i > 1 ? ' loading="lazy"' : ''} /></a>${p.caption ? `<figcaption>${esc(p.caption)}</figcaption>` : ''}</figure>`).join('')}
  </div>${a.pictures.length > 1 ? parts.arrows('Earlier pictures', 'More pictures') : ''}</div>
  <template data-market-pictures>${Pages.viewer(model('../'), a)}</template>` : ''}
  <div class="wrap">
    <div class="addon-cols">
      <div class="addon-main">
        ${a.description.length ? `<section class="addon-about"><h2 class="sr-only">About ${esc(a.name)}</h2>${a.description.map((p) => `<p>${esc(p)}</p>`).join('')}</section>` : ''}
        <section><h2>What’s new <small data-market-version>${esc([now.version, day(now.date)].filter(Boolean).join(' · '))}</small></h2>
          <div class="addon-notes" data-market-notes>${md(now.notes || '') || '<p>Its maker left no notes for this version.</p>'}</div>
        </section>
      </div>
      <aside class="addon-side">
        <dl class="addon-facts">
          ${fact('Category', `<a href="${esc(filterLink('../', 'category', a.category))}">${esc(a.category)}</a>`)}
          ${fact('Size', esc(size(a.size)))}
          ${fact('Works with', a.polykit ? `PolyKit ${esc(a.polykit)} or newer` : '')}
          ${fact('Made by', 'PolyKit')}
        </dl>
        ${a.tags.length ? `<div class="addon-tags">${a.tags.map((t) => `<a href="${esc(filterLink('../', 'tag', t))}">${esc(t)}</a>`).join('')}</div>` : ''}
        ${a.facts.length ? `<section><h2>What it can do</h2><ul class="addon-can" data-market-facts>${a.facts.map((f) => `<li${f.tone ? ` data-tone="${esc(f.tone)}"` : ''}><b>${esc(f.title)}</b>${f.detail ? `<span>${esc(f.detail)}</span>` : ''}</li>`).join('')}</ul></section>` : ''}
        ${a.homepage ? `<a class="text-link" href="${esc(a.homepage)}">Source code ${icon('arrowRight', 14)}</a>` : ''}
      </aside>
    </div>
    <div class="addon-like market-store">${parts.shelf(model('../'), 'You might also like', others.map((x) => listing(x, '../')))}</div>
  </div>
</main>`;
  }

  return { data, discover, found, page };
}
