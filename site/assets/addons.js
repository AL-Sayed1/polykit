// The addons page's search and filter (PolyKit's own filter code finds the addons), and on an addon's page a version newer
// than the page. Without script every addon is simply listed as it was when the site was built.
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

  function list(tools) {
    var Filter = window.PolyKitStoreFilter;
    var addons = JSON.parse(document.querySelector('[data-market-data]').textContent);
    var grid = document.querySelector('[data-market-grid]');
    var none = document.querySelector('[data-market-none]');
    var search = tools.querySelector('[data-market-search]');
    var open = tools.querySelector('[data-market-open]');
    var menu = tools.querySelector('[data-market-menu]');
    var chips = tools.querySelector('[data-market-chips]');
    var stories = document.querySelector('[data-market-stories]');
    var all = Array.prototype.slice.call(grid.children); // under the names of their categories
    var cards = {};
    grid.querySelectorAll('[data-market-addon]').forEach(function (card) { cards[card.getAttribute('data-market-addon')] = card; });
    var asked = new URLSearchParams(location.search);
    var filter = { query: asked.get('q') || '', category: asked.get('category') || '', tags: asked.getAll('tag'), source: '' };
    search.value = filter.query;
    tools.hidden = false;

    function apply() {
      var found = Filter.find(addons, filter);
      var looking = Boolean(filter.query || filter.category || filter.tags.length);
      stories.hidden = looking;
      all.forEach(function (item) { item.hidden = looking; if (!looking) grid.append(item); });
      if (looking) found.forEach(function (a) { cards[a.id].hidden = false; grid.append(cards[a.id]); });
      none.hidden = found.length > 0;
      var count = (filter.category ? 1 : 0) + filter.tags.length;
      var badge = open.querySelector('[data-market-count]');
      badge.textContent = count;
      badge.hidden = !count;
      chips.replaceChildren.apply(chips, (filter.category ? [filter.category] : []).concat(filter.tags).map(function (word, i) {
        var chip = el('button', word, { type: 'button', 'aria-label': 'Remove the filter ' + word });
        chip.insertAdjacentHTML('beforeend', CLOSE);
        chip.addEventListener('click', function () { pick(filter.category && i === 0 ? { category: '' } : { tags: Filter.toggleTag(filter.tags, word) }); });
        return chip;
      }));
      var words = new URLSearchParams();
      if (filter.query) words.set('q', filter.query);
      if (filter.category) words.set('category', filter.category);
      filter.tags.forEach(function (t) { words.append('tag', t); });
      history.replaceState(null, '', location.pathname + (String(words) ? '?' + words : ''));
      if (!menu.hidden) draw();
    }
    function pick(change) {
      Object.assign(filter, change);
      apply();
    }

    /** The menu's choices with how many addons each leaves; a long menu gets a box to find one in. */
    function draw() {
      var at = document.activeElement && menu.contains(document.activeElement) ? document.activeElement.getAttribute('data-choice') : null;
      var typed = menu.querySelector('input') ? menu.querySelector('input').value : '';
      var has = Filter.options(addons, filter, []);
      var many = has.categories.length + has.tags.length > 12;
      var find = many ? el('input', '', { type: 'search', placeholder: 'Find a filter', 'aria-label': 'Find a filter', autocomplete: 'off' }) : null;
      var nothing = el('p', 'No filter with that name.');
      function group(title, choices, role, change) {
        var box = el('div', '', { role: 'group', 'aria-label': title });
        box.append(el('h3', title));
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
      menu.replaceChildren.apply(menu, (find ? [find] : []).concat(groups, nothing));
      if (find) {
        find.value = typed;
        find.addEventListener('input', narrow);
      }
      narrow();
      menu.scrollTop = top;
      var again = at && Array.prototype.find.call(menu.querySelectorAll('button'), function (b) { return b.getAttribute('data-choice') === at; });
      if (again) again.focus({ preventScroll: true });
    }
    function show(on) {
      if (menu.hidden !== on) return;
      menu.hidden = !on;
      open.setAttribute('aria-expanded', String(on));
      if (!on) return;
      draw();
      menu.querySelector('input, button').focus({ preventScroll: true });
    }

    search.addEventListener('input', function () { pick({ query: search.value.trim() }); });
    open.addEventListener('click', function () { show(menu.hidden); });
    document.querySelector('[data-market-clear]').addEventListener('click', function () {
      search.value = '';
      pick({ query: '', category: '', tags: [] });
    });
    // A press outside closes the menu. A choice draws the menu anew, so its own button is no longer inside by the time a click arrives.
    document.addEventListener('pointerdown', function (e) { if (!e.target.closest('[data-market-filter]')) show(false); });
    tools.addEventListener('focusout', function (e) { if (e.relatedTarget && !e.relatedTarget.closest('[data-market-filter]')) show(false); });
    tools.addEventListener('keydown', function (e) {
      if (menu.hidden) return;
      if (e.key === 'Escape') {
        show(false);
        open.focus();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        var stops = Array.prototype.filter.call(menu.querySelectorAll('input, button'), function (x) { return x.offsetParent; });
        var next = stops.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1);
        stops[(next + stops.length) % stops.length].focus();
        e.preventDefault();
      }
    });
    apply();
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

  var tools = document.querySelector('[data-market-tools]');
  if (tools) list(tools);
  var page = document.querySelector('[data-addon-page]');
  if (page) {
    openInApp(page);
    refresh(page);
  }
})();
