// The addons page's slides, rows, search and filter (PolyKit's own filter code finds the addons), and on an addon's page a
// version newer than the page. Without script the page is as it was when the site was built, and every row still scrolls.
(function addonStore() {
  'use strict';

  function el(tag, text, attributes) {
    var node = document.createElement(tag);
    if (text) node.textContent = text;
    Object.keys(attributes || {}).forEach(function (name) { node.setAttribute(name, attributes[name]); });
    return node;
  }
  var CHECK = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  var CLOSE = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  function each(nodes, run) { Array.prototype.forEach.call(nodes, run); }
  var still = window.matchMedia('(prefers-reduced-motion: reduce)');
  function glide(box, left) { box.scrollTo({ left: left, behavior: still.matches ? 'auto' : 'smooth' }); }

  /** The rows that scroll: an arrow at each end that has more. */
  function strip(wrap) {
    var row = wrap.firstElementChild;
    function ends() {
      wrap.classList.toggle('at-start', row.scrollLeft < 8);
      wrap.classList.toggle('at-end', row.scrollLeft + row.clientWidth > row.scrollWidth - 8);
    }
    each(wrap.querySelectorAll('[data-strip]'), function (arrow) {
      arrow.addEventListener('click', function () { glide(row, row.scrollLeft + Number(arrow.getAttribute('data-strip')) * row.clientWidth * 0.8); });
    });
    row.addEventListener('scroll', ends, { passive: true });
    window.addEventListener('resize', ends);
    ends();
  }

  /** The featured addons: the dots follow a swipe, and lead to a slide. So do the arrow keys. */
  function featured(track) {
    var dots = track.parentElement.querySelectorAll('[data-slide]');
    var at = 0;
    function go(n) {
      at = Math.max(0, Math.min(track.children.length - 1, n));
      glide(track, track.children[at].offsetLeft - track.children[0].offsetLeft);
      mark(at);
    }
    function mark(n) {
      each(dots, function (dot, i) {
        dot.classList.toggle('is-on', i === n);
        if (i === n) dot.setAttribute('aria-current', 'true');
        else dot.removeAttribute('aria-current');
      });
    }
    var settled;
    track.addEventListener('scroll', function () {
      clearTimeout(settled);
      settled = setTimeout(function () {
        at = Math.round(track.scrollLeft / track.clientWidth);
        mark(at);
      }, 90);
    }, { passive: true });
    window.addEventListener('resize', function () { track.scrollLeft = track.children[at].offsetLeft - track.children[0].offsetLeft; });
    each(dots, function (dot, i) { dot.addEventListener('click', function () { go(i); }); });
    track.parentElement.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      var there = at + (e.key === 'ArrowRight' ? 1 : -1);
      if (!track.children[there]) return;
      e.preventDefault();
      var onDot = e.target.hasAttribute('data-slide');
      go(there);
      (onDot ? dots[there] : track.children[there].querySelector('a')).focus({ preventScroll: true });
    });
    mark(0);
  }

  /**
   * An addon's pictures, large, over its page: the arrows, the arrow keys, a swipe and a press on a picture go on; Esc, the
   * cross, a press beside it and the browser's Back button close it. Without script a picture opens as a file.
   */
  function pictures(strip) {
    var links = strip.querySelectorAll('figure a');
    var box;
    var track;
    var at = 0;
    if (!links.length || !window.HTMLDialogElement) return;

    function build() {
      box = el('dialog', '', { class: 'shots-large', 'aria-label': strip.querySelector('[role="group"]').getAttribute('aria-label') });
      track = el('div', '', { class: 'shots-track' });
      each(links, function (link) {
        var img = link.querySelector('img');
        var slide = el('div');
        slide.append(el('img', '', { src: link.href, alt: img.alt, draggable: 'false' }));
        track.append(slide);
      });
      var close = el('button', '', { type: 'button', class: 'shots-close', 'aria-label': 'Close' });
      close.innerHTML = CLOSE;
      box.append(track, el('p', '', { 'aria-live': 'polite' }), close);
      if (links.length > 1) each(strip.querySelectorAll('[data-strip]'), function (arrow) {
        var step = arrow.cloneNode(true);
        step.setAttribute('aria-label', arrow.getAttribute('data-strip') === '1' ? 'Next picture' : 'Previous picture');
        step.addEventListener('click', function () { go(at + Number(arrow.getAttribute('data-strip'))); });
        box.append(step);
      });
      document.body.append(box);
      var settled;
      track.addEventListener('scroll', function () {
        clearTimeout(settled);
        settled = setTimeout(function () { say(Math.round(track.scrollLeft / track.clientWidth)); }, 80);
      }, { passive: true });
      window.addEventListener('resize', function () { if (box.open) track.scrollLeft = at * track.clientWidth; });
      box.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        go(at + (e.key === 'ArrowRight' ? 1 : -1));
      });
      box.addEventListener('click', function (e) {
        if (e.target.localName === 'img') return links.length > 1 ? go(at + 1) : leave();
        return e.target.closest('.pk-store-step') || leave();
      });
      box.addEventListener('cancel', function (e) {
        e.preventDefault();
        leave();
      });
    }
    function say(n) {
      at = n;
      var caption = links[n].querySelector('img').alt;
      box.querySelector('p').replaceChildren(el('span', caption), el('span', links.length > 1 ? n + 1 + ' of ' + links.length : ''));
    }
    /** After the last picture comes the first again, without running past all of them. */
    function go(n) {
      var to = (n + links.length) % links.length;
      say(to);
      if (to === n) glide(track, to * track.clientWidth);
      else track.scrollTo({ left: to * track.clientWidth, behavior: 'instant' });
    }
    function open(n) {
      if (!box) build();
      var root = document.documentElement;
      root.style.paddingRight = window.innerWidth - root.clientWidth + 'px'; // where the scrollbar was
      root.style.overflow = 'hidden';
      box.showModal();
      track.scrollTo({ left: n * track.clientWidth, behavior: 'instant' });
      say(n);
      box.querySelector('.shots-close').focus({ preventScroll: true });
    }
    function shut() {
      box.close();
      document.documentElement.style.paddingRight = '';
      document.documentElement.style.overflow = '';
      links[at].focus();
    }
    // It is a step in the browser's history, so Back closes it. Every other way out goes back that step.
    function leave() { history.back(); }
    window.addEventListener('popstate', function (e) {
      var n = e.state && e.state.picture;
      if (typeof n === 'number' && links[n]) return box && box.open ? undefined : open(n);
      return box && box.open ? shut() : undefined;
    });
    each(links, function (link, n) {
      link.setAttribute('aria-haspopup', 'dialog');
      link.addEventListener('click', function (e) {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        history.pushState({ picture: n }, '');
        open(n);
      });
    });
    if (history.state && links[history.state.picture]) open(history.state.picture); // the page was loaded again with one open
  }

  function list(tools) {
    var Filter = window.PolyKitStoreFilter;
    var addons = JSON.parse(document.querySelector('[data-market-data]').textContent);
    var discover = document.querySelector('[data-market-discover]');
    var results = document.querySelector('[data-market-found]');
    var grid = results.querySelector('.pk-store-grid, .pk-store-list');
    var none = document.querySelector('[data-market-none]');
    var search = tools.querySelector('[data-market-search]');
    var open = tools.querySelector('[data-market-open]');
    var menu = tools.querySelector('[data-market-menu]');
    var chips = document.querySelector('[data-market-chips]');
    var bar = tools.closest('.market-bar');
    var cards = {};
    each(grid.children, function (card) { cards[card.getAttribute('data-addon')] = card; });
    var filter;
    tools.hidden = false;

    // On a phone the title scrolls away and the search stays.
    function measure() { bar.style.setProperty('--title', tools.getBoundingClientRect().top - bar.getBoundingClientRect().top - 10 + 'px'); }
    window.addEventListener('resize', measure);
    measure();
    if (document.fonts) document.fonts.ready.then(measure);
    function over() { bar.classList.toggle('is-over', window.scrollY > 16); }
    window.addEventListener('scroll', over, { passive: true });
    over();

    function read() {
      var asked = new URLSearchParams(location.search);
      filter = { query: asked.get('q') || '', category: asked.get('category') || '', tags: asked.getAll('tag'), source: '' };
      search.value = filter.query;
    }
    function looking() { return Boolean(filter.query || filter.category || filter.tags.length); }

    function show() {
      discover.hidden = looking();
      results.hidden = !looking();
      if (looking()) {
        var found = Filter.find(addons, filter);
        each(grid.querySelectorAll('[data-addon]'), function (card) { card.hidden = true; });
        found.forEach(function (a) { cards[a.id].hidden = false; grid.append(cards[a.id]); });
        none.hidden = found.length > 0;
        results.querySelector('[data-market-name]').textContent = filter.query ? '\u201c' + filter.query + '\u201d' : filter.category || 'Addons';
        results.querySelector('[data-market-n]').textContent = found.length + (found.length === 1 ? ' addon' : ' addons');
      }
      var count = (filter.category ? 1 : 0) + filter.tags.length;
      var badge = open.querySelector('[data-market-count]');
      badge.textContent = count;
      badge.hidden = !count;
      open.classList.toggle('is-on', count > 0);
      // Everything in use can be taken away on its own. A lone category is the title, and Clear takes it away.
      var alone = filter.category && !filter.query && !filter.tags.length;
      chips.replaceChildren.apply(chips, (filter.category && !alone ? [filter.category] : []).concat(filter.tags).map(function (word, i) {
        var chip = el('button', word, { type: 'button', class: 'pk-store-chip', 'aria-label': 'Remove the filter ' + word });
        chip.insertAdjacentHTML('beforeend', CLOSE);
        chip.addEventListener('click', function () { pick(filter.category && i === 0 ? { category: '' } : { tags: Filter.toggleTag(filter.tags, word) }); });
        return chip;
      }));
      if (!menu.hidden) draw();
    }
    /** Another search or filter. Leaving the shelves is a step the browser's Back button takes back. */
    function pick(change) {
      var was = looking();
      Object.assign(filter, change);
      var words = new URLSearchParams();
      if (filter.query) words.set('q', filter.query);
      if (filter.category) words.set('category', filter.category);
      filter.tags.forEach(function (t) { words.append('tag', t); });
      history[!was && looking() ? 'pushState' : 'replaceState'](null, '', location.pathname + (String(words) ? '?' + words : ''));
      show();
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    window.addEventListener('popstate', function () {
      read();
      show();
    });
    discover.addEventListener('click', function (e) {
      var more = e.target.closest('[data-category]');
      if (!more || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      pick({ category: more.getAttribute('data-category') });
    });

    /** The menu's choices with how many addons each leaves; a long menu gets a box to find one in. */
    function draw() {
      var at = document.activeElement && menu.contains(document.activeElement) ? document.activeElement.getAttribute('data-choice') : null;
      var typed = menu.querySelector('input') ? menu.querySelector('input').value : '';
      var has = Filter.options(addons, filter, []);
      var many = has.categories.length + has.tags.length > 12;
      var find = many ? el('input', '', { type: 'search', class: 'input', placeholder: 'Find a filter', 'aria-label': 'Find a filter', autocomplete: 'off' }) : null;
      var nothing = el('p', 'No filter with that name.', { class: 'pk-store-filter-none' });
      var finder = el('div', '', { class: 'pk-store-filter-find' });
      function group(title, choices, role, change) {
        var box = el('div', '', { role: 'group', 'aria-label': title, class: 'pk-store-filter-group' });
        box.append(el('h4', title));
        choices.forEach(function (c) {
          var b = el('button', '', { type: 'button', role: role, 'aria-checked': String(c.on), 'data-choice': title + c.value });
          var tick = el('i');
          if (c.on) tick.innerHTML = CHECK;
          b.append(tick, el('span', c.label), el('small', String(c.n)));
          b.addEventListener('click', function () { pick(change(c)); });
          box.append(b);
        });
        return box;
      }
      var groups = [
        group('Category', has.categories, 'menuitemradio', function (c) { return { category: c.on ? '' : c.value }; }),
        group('Tags', has.tags, 'menuitemcheckbox', function (c) { return { tags: Filter.toggleTag(filter.tags, c.value) }; }),
      ];
      function narrow() {
        var words = Filter.wordsOf(find ? find.value : '');
        var any = false;
        groups.forEach(function (g) {
          var some = false;
          g.querySelectorAll('button').forEach(function (b) {
            b.hidden = !words.every(function (w) { return b.textContent.toLowerCase().indexOf(w) >= 0; });
            some = some || !b.hidden;
          });
          g.hidden = !some;
          any = any || some;
        });
        nothing.hidden = any;
      }
      var top = menu.scrollTop;
      menu.replaceChildren.apply(menu, (find ? [finder] : []).concat(groups, nothing));
      if (find) {
        finder.append(find);
        find.value = typed;
        find.addEventListener('input', narrow);
      }
      narrow();
      menu.scrollTop = top;
      var again = at && Array.prototype.find.call(menu.querySelectorAll('button'), function (b) { return b.getAttribute('data-choice') === at; });
      if (again) again.focus({ preventScroll: true });
    }
    function unfold(on) {
      if (menu.hidden !== on) return;
      menu.hidden = !on;
      open.setAttribute('aria-expanded', String(on));
      if (!on) return;
      draw();
      menu.querySelector('input, button').focus({ preventScroll: true });
    }

    search.addEventListener('input', function () { pick({ query: search.value.trim() }); });
    open.addEventListener('click', function () { unfold(menu.hidden); });
    document.querySelector('[data-market-clear]').addEventListener('click', function () {
      search.value = '';
      pick({ query: '', category: '', tags: [] });
    });
    // A press outside closes the menu. A choice draws the menu anew, so its own button is no longer inside by the time a click arrives.
    document.addEventListener('pointerdown', function (e) { if (!e.target.closest('[data-market-filter]')) unfold(false); });
    tools.addEventListener('focusout', function (e) { if (e.relatedTarget && !e.relatedTarget.closest('[data-market-filter]')) unfold(false); });
    tools.addEventListener('keydown', function (e) {
      if (menu.hidden) return;
      if (e.key === 'Escape') {
        unfold(false);
        open.focus();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        var stops = Array.prototype.filter.call(menu.querySelectorAll('input, button'), function (x) { return x.offsetParent; });
        var next = stops.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1);
        stops[(next + stops.length) % stops.length].focus();
        e.preventDefault();
      }
    });
    read();
    show();
  }

  // An addon can be released after the site was built, so its page asks the addon's list again, the one PolyKit itself reads.
  function refresh(page) {
    var url = page.getAttribute('data-list');
    var repository = url.split('/').slice(3, 5).join('/');
    var numbers = function (v) { return String(v).split('.').map(Number); };
    function newer(a, b) {
      var x = numbers(a);
      var y = numbers(b);
      for (var i = 0; i < 3; i += 1) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
      return false;
    }
    fetch(url).then(function (res) { return res.json(); }).then(function (found) {
      var addon = found.addons.filter(function (a) { return a.id === page.getAttribute('data-addon-page'); })[0];
      var best = ((addon && addon.versions) || []).filter(function (v) {
        return /^\d+\.\d+\.\d+$/.test(v.version) && String(v.url).indexOf('https://github.com/' + repository + '/releases/download/') === 0;
      }).sort(function (a, b) { return newer(a.version, b.version) ? -1 : 1; })[0];
      if (!best || !newer(best.version, page.getAttribute('data-version'))) return;
      page.querySelector('[data-market-download]').href = best.url;
      page.querySelector('[data-market-version]').textContent = best.version;
      var lines = String(best.notes || '').split('\n').filter(function (line) { return /^- /.test(line); });
      if (!lines.length) return;
      var ul = el('ul');
      lines.forEach(function (line) { ul.append(el('li', line.slice(2).replace(/\*\*|`/g, ''))); });
      page.querySelector('[data-market-notes]').replaceChildren(ul);
    }).catch(function () { /* offline, or GitHub is not answering: the page stays as it was built */ });
  }

  // Without PolyKit, or with one from before the store, the button does nothing: then the page says what to do.
  function openInApp(page) {
    var needs = page.querySelector('[data-market-needs]');
    page.querySelector('[data-market-app]').addEventListener('click', function () {
      setTimeout(function () {
        if (document.hidden || !document.hasFocus()) return; // PolyKit, or the browser's question about it, is in front
        needs.classList.add('is-asked');
        needs.firstElementChild.textContent = 'Did nothing open? Install PolyKit, or update it to 4.4.0 or newer in Settings, General. Then press the button again.';
      }, 1500);
    });
  }

  each(document.querySelectorAll('.pk-store-strip'), strip);
  each(document.querySelectorAll('[data-market-slides]'), featured);
  var tools = document.querySelector('[data-market-tools]');
  if (tools) list(tools);
  var page = document.querySelector('[data-addon-page]');
  if (page) {
    each(page.querySelectorAll('.addon-strip'), pictures);
    openInApp(page);
    refresh(page);
  }
})();
