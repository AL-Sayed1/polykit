'use strict';

// macOS panel windows that must never pull the user into PolyKit (native/macPanel.m). Call adopt() right after
// creating a `type: 'panel'` window. Elsewhere, or without the compiled file, it does nothing.
const path = require('path');

const NATIVE = path.join(__dirname, 'native', 'macPanel.node');

function createMacPanel({ platform = process.platform, load = () => require(NATIVE), log } = {}) {
  let native; // undefined until first use, null when it cannot be loaded

  function adopt(win, { stationary = false } = {}) {
    if (platform !== 'darwin') return false;
    if (native === undefined) {
      try {
        native = load();
      } catch (err) {
        native = null;
        log?.warn?.('macPanel', 'not loaded; run `node scripts/build-mac-native.js`', err?.message);
      }
    }
    if (!native) return false;
    try {
      const done = native.adopt(win.getNativeWindowHandle(), Boolean(stationary));
      if (!done) log?.warn?.('macPanel', 'this macOS cannot keep a panel from activating the app');
      return done;
    } catch (err) {
      log?.warn?.('macPanel', err?.message);
      return false;
    }
  }

  return { adopt };
}

module.exports = { createMacPanel };
