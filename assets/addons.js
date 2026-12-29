// Search and category filter for the official addons page, and versions newer than the page. Without script every addon is
// simply listed as it was when the site was built.
(function marketplace() {
  'use strict';
  var tools = document.querySelector('[data-market-tools]');
  if (!tools) return;
  var search = tools.querySelector('[data-market-search]');
  var chips = tools.querySelectorAll('[data-market-category]');
  var cards = document.querySelectorAll('[data-market-addon]');
  var none = document.querySelector('[data-market-none]');
  var category = '';
  tools.hidden = false;

  function apply() {
    var words = search.value.toLowerCase().split(/\s+/);
    var shown = 0;
    cards.forEach(function (card) {
      var text = card.textContent.toLowerCase();
      var match = (!category || card.getAttribute('data-category') === category)
        && words.every(function (w) { return text.indexOf(w) >= 0; });
      card.hidden = !match;
      if (match) shown += 1;
    });
    none.hidden = shown > 0;
  }

  search.addEventListener('input', apply);
  chips.forEach(function (chip) {
    chip.addEventListener('click', function () {
      category = chip.getAttribute('data-market-category');
      chips.forEach(function (c) { c.setAttribute('aria-pressed', String(c === chip)); });
      apply();
    });
  });

  // An addon can be released after the site was built (that happens every few hours), so its repository's list, the one
  // PolyKit itself reads, is asked again here. A card that is behind shows the newer version; nothing else changes.
  var lists = (document.querySelector('[data-market-lists]').getAttribute('data-market-lists') || '').split(' ').filter(Boolean);
  var numbers = function (v) { return String(v).split('.').map(Number); };
  function newer(a, b) {
    var x = numbers(a);
    var y = numbers(b);
    for (var i = 0; i < 3; i += 1) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
    return false;
  }
  function refresh(card, addon, repository) {
    var best = (addon.versions || []).filter(function (v) {
      return /^\d+\.\d+\.\d+$/.test(v.version) && String(v.url).indexOf('https://github.com/' + repository + '/releases/download/') === 0;
    }).sort(function (a, b) { return newer(a.version, b.version) ? -1 : 1; })[0];
    if (!best || !newer(best.version, card.getAttribute('data-version'))) return;
    card.setAttribute('data-version', best.version);
    card.querySelector('[data-market-about]').textContent = card.getAttribute('data-category') + ' · version ' + best.version + (best.polykit ? ' · needs PolyKit ' + best.polykit + ' or newer' : '');
    if (addon.summary) card.querySelector('.market-summary').textContent = addon.summary;
    card.querySelector('[data-market-download]').href = best.url;
    if (!Array.isArray(addon.facts)) return;
    card.querySelector('.market-facts').replaceChildren.apply(card.querySelector('.market-facts'), addon.facts.map(function (f) {
      var li = document.createElement('li');
      var title = document.createElement('b');
      title.textContent = f.title;
      li.append(title);
      if (f.tone) li.setAttribute('data-tone', f.tone);
      if (f.detail) {
        var detail = document.createElement('span');
        detail.textContent = f.detail;
        li.append(detail);
      }
      return li;
    }));
  }
  lists.forEach(function (url) {
    var repository = url.split('/').slice(3, 5).join('/');
    fetch(url).then(function (res) { return res.json(); }).then(function (list) {
      list.addons.forEach(function (addon) {
        cards.forEach(function (card) { if (card.getAttribute('data-market-addon') === addon.id) refresh(card, addon, repository); });
      });
      apply();
    }).catch(function () { /* offline, or GitHub is not answering: the page stays as it was built */ });
  });
})();
