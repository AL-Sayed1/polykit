// Search and category filter for the official addons page. Without script every addon is simply listed.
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
})();
