// The website's addon store: a page of cards with one filter, and a page for each official addon. It reads the same lists
// PolyKit reads, and the browser filters with PolyKit's own code (src/renderer/features/store/filter.js).

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (iso) => (iso ? `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8))}, ${iso.slice(0, 4)}` : '');
const size = (bytes) => (bytes >= 1e6 ? `${(bytes / 1e6).toFixed(bytes >= 1e7 ? 0 : 1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`);

/** `esc` escapes text, `icon` draws one of PolyKit's icons and `md` turns release notes into markup. */
export function addonPages({ esc, icon, md }) {
  const logo = (a, px, rel) => (a.logo ? `<img class="market-logo" src="${rel}assets/addons/${esc(a.id)}.png" alt="" width="${px}" height="${px}" />` : '');
  const shot = (a, i, rel) => `${rel}assets/addons/${esc(a.id)}-${i + 1}.${a.pictures[i].type}`;
  const filterLink = (rel, kind, value) => `${rel}addons.html?${kind}=${encodeURIComponent(value)}`;

  const card = (a, rel) => `
        <li class="market-card" data-market-addon="${esc(a.id)}">
          <a href="${rel}addons/${esc(a.id)}.html">
            <span class="market-pic">${a.pictures.length ? `<img src="${shot(a, 0, rel)}" alt="" loading="lazy" />` : logo(a, 72, rel)}</span>
            <span class="market-row">${logo(a, 48, rel)}<span><b>${esc(a.name)}</b><span>${esc(a.summary)}</span></span></span>
          </a>
        </li>`;

  /** Every addon under the name of its category; the browser takes the names away while something is searched or picked. */
  const cards = (addons) => addons.map((a, i) => `${a.category === addons[i - 1]?.category ? '' : `
        <li class="market-kind" data-market-kind><h2>${esc(a.category)}</h2></li>`}${card(a, '')}`).join('');

  /** The stories the store in PolyKit opens with, about addons that are listed. */
  const stories = (featured, addons) => featured.map((f) => ({ ...f, a: addons.find((a) => a.id === f.id) })).filter((f) => f.a).map(({ kicker, title, a }) => `
        <li><a class="market-story" href="addons/${esc(a.id)}.html">
          ${a.pictures.length ? `<img class="market-story-pic" src="${shot(a, 0, '')}" alt="" />` : ''}
          <span class="market-story-kicker">${esc(kicker)}</span>
          <b>${esc(title)}</b>
          <span class="market-story-by">${logo(a, 36, '')}${esc(a.name)}</span>
        </a></li>`).join('');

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
      ${logo(a, 96, '../')}
      <div class="addon-head-text">
        <h1 class="h-display">${esc(a.name)}</h1>
        <p class="lead">${esc(a.summary)}</p>
      </div>
      <div class="addon-get">
        <a class="btn-pill btn-pill-primary" href="polykit://store/${esc(a.id)}" data-market-app>Open in PolyKit</a>
        <a class="text-link" href="${esc(a.download)}" data-market-download>Download the file</a>
      </div>
      <p class="addon-needs" data-market-needs role="status"><span>The button needs PolyKit 4.4.0 or newer on your computer.</span> <a class="text-link" href="../index.html#download">Get PolyKit</a></p>
    </header>
  </div>
  ${a.pictures.length ? `<div class="addon-shots" tabindex="0" role="group" aria-label="Pictures of ${esc(a.name)}">${a.pictures.map((p, i) => `
      <figure><a href="${shot(a, i, '../')}"><img src="${shot(a, i, '../')}" alt="${esc(p.caption)}"${i > 1 ? ' loading="lazy"' : ''} /></a>${p.caption ? `<figcaption>${esc(p.caption)}</figcaption>` : ''}</figure>`).join('')}
  </div>` : ''}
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
    ${others.length ? `<section class="addon-like"><h2>You might also like</h2><ul class="market-grid">${others.map((x) => card(x, '../')).join('')}
      </ul></section>` : ''}
  </div>
</main>`;
  }

  return { cards, data, page, stories };
}
