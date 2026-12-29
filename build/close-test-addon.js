'use strict';

// A stand-in for a game, for the tests that close and quit a real PolyKit: an addon whose stage plays a sound and saves
// when it is closed, and which goes to Tasks when its alert is clicked. Its main module writes a file when PolyKit stops
// it, which a killed PolyKit never does.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { buildPackage } = require('../src/services/addonPackage');

const APP = `PolyKitAddons.register('close-test', (api) => {
  api.on('alert-clicked', () => { window.closeTest.clicked = true; api.views.show('tasks'); });
  window.closeTest = {
    clicked: false,
    alert: (title) => api.invoke('alert', title),
    saved: () => api.storage.get('saved', ''),
    play() {
      const sound = new AudioContext();
      const note = sound.createOscillator();
      const volume = sound.createGain();
      volume.gain.value = 0.01;
      note.connect(volume).connect(sound.destination);
      note.start();
      window.closeTest.sound = sound;
      api.storage.set('saved', '');
      api.stage.open({ label: 'Game', html: '<p>A game</p>', onClose: (why) => { sound.close(); api.storage.set('saved', why); } });
    },
    playing: () => Boolean(document.querySelector('.pk-stage')) || Boolean(window.closeTest.sound && window.closeTest.sound.state !== 'closed'),
  };
});
`;
const main = (stopped) => `exports.activate = (api) => {
  api.ipc.handle('alert', (title) => api.notify(title, 'Press me', { onClick: () => api.emit('alert-clicked') }));
};
exports.deactivate = async () => { await new Promise((done) => setTimeout(done, 300)); require('node:fs').writeFileSync(${JSON.stringify(stopped)}, 'stopped'); };
`;

/** Puts it in a data folder that PolyKit has not opened yet. Returns the file that says PolyKit stopped properly. */
function addCloseTestAddon(dataDir) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-close-test-'));
  const stopped = path.join(dataDir, 'stopped-properly');
  fs.copyFileSync(path.join(__dirname, '..', 'tests', 'e2e', 'fixtures', 'hooks-addon', 'logo.png'), path.join(dir, 'logo.png'));
  fs.writeFileSync(path.join(dir, 'app.js'), APP);
  fs.writeFileSync(path.join(dir, 'main.js'), main(stopped));
  fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify({
    id: 'close-test', name: 'Close Test', version: '1.0.0', description: 'Plays until it is closed.', polykit: '>=4.3.0', logo: 'logo.png', main: 'main.js', renderer: { scripts: ['app.js'] },
  }));
  const staged = path.join(dataDir, 'addons', '.staged');
  fs.mkdirSync(staged, { recursive: true });
  fs.writeFileSync(path.join(staged, 'close-test.pkaddon'), buildPackage(dir));
  fs.rmSync(dir, { recursive: true });
  return stopped;
}

module.exports = { addCloseTestAddon };
