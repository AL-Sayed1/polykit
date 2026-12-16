// The official addons PolyKit offers to install for you (Settings → Addons and Help → Addons). Only what is listed
// here can be downloaded: the page asks for an id, never for an address. UMD: renderer <script> + main require().
(function attachPolyKitOfficialAddons(global) {
  'use strict';

  const LIST = Object.freeze([
    Object.freeze({
      id: 'kip-arcade',
      name: "Kip's Break Arcade",
      summary: 'Five quick games for your Pomodoro breaks, from Coffee Drop to Untangle Kip\'s Signal. A Game button shows when a focus session ends.',
      repo: 'AL-Sayed1/polykit-kip-arcade',
      file: 'kip-arcade.pkaddon',
    }),
    Object.freeze({
      id: 'coderunner',
      name: 'CodeRunner',
      summary: 'Programming questions, checked by running your code on your computer. Quizzes pulled from Moodle keep their CodeRunner questions.',
      repo: 'AL-Sayed1/polykit-subject-packs',
      file: 'coderunner.pkaddon',
    }),
  ]);

  const pageUrl = (addon) => `https://github.com/${addon.repo}`;
  const api = { LIST, pageUrl, find: (id) => LIST.find((a) => a.id === id) || null };

  global.PolyKitOfficialAddons = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
