// Pixel icons for the buttons around Kip, as inline SVG: one path per colour, so they stay sharp at any size and need
// no image. Letters are palette keys (pixel.js PAL).
(function (root) {
  'use strict';
  const { PAL } = root.PolyKitKipPixel || require('./pixel.js');

  const GRIDS = {
    focus: '.....G.....\n...GGgGG...\n..hhGhhhx..\n.hfhhhhhxx.\n.hfhhhhhhx.\n.hhhhhhhhx.\n.hhhhhhhxx.\n..xhhhhxx..\n...xxxxx...',
    pause: '..hh..hh..\n..hh..hh..\n..hh..hh..\n..hh..hh..\n..hh..hh..\n..hh..hh..\n..xx..xx..',
    play: '..HH......\n..HHHH....\n..HHHHHH..\n..HHHHHHG.\n..HHHHGG..\n..HHGG....\n..GG......',
    cards: '...KKKKKKK.\n...KLLLLLK.\n.WWWWWWWLK.\n.WSSSSWWLK.\n.WWWWWWWLK.\n.WSSSWWWLK.\n.WWWWWWWKK.\n.WWWZZWW...\n.SSSSSSS...',
    tasks: '..qqssqq..\n.WWWssWWW.\n.WWWWWWWW.\n.WGWWSSSW.\n.WWWWWWWW.\n.WGWWSSSW.\n.WWWWWWWW.\n.WhWWSSSW.\n.SSSSSSSS.',
    class: '...qqqq...\n...q..q...\n.rrrrrrrr.\nrrrrrrrrrq\nrqqqssqqqq\nrrrrssrrrq\nrrrrrrrrrq\n.qqqqqqqq.',
    exam: '.WWWWWWW..\n.WSSSSWW..\n.WWWWWWWrs\n.WSSSWWrsr\n.WWWWWrsr.\n.WSSWrsrW.\n.WWWWkrWW.\n.SSSSSSSS.',
    task: '.xxxxxxxx.\n.xhxhhxhx.\n.WWWWWWWW.\n.WWWWWWWW.\n.WWWhhWWW.\n.WWWhhWWW.\n.WWWWWWWW.\n.SSSSSSSS.',
    free: '......ss..\n.....sYYs.\n.GG..sYYs.\nGHHG..ss..\nGHHHG.....\n.GGHHGGG..\n...qGHHHG.\n...q.GGG..\n...q......',
    hanger: '....rr....\n...r..r...\n......r...\n....rr....\n...rrrr...\n..rr..rr..\n.rr....rr.\nrrrrrrrrrr\nqqqqqqqqqq',
    sound: '....W.....\n...WW..Z..\n.WWWW...Z.\n.WWWW.Z.Z.\n.WWWW.Z.Z.\n.SSWW...Z.\n...SW..Z..\n....S.....',
    mute: '....W.....\n...WW.....\n.WWWW.h.h.\n.WWWW.hhh.\n.WWWW..h..\n.SSWW.hhh.\n...SW.h.h.\n....S.....',
    out: '.KKKKKKKK.\n.KMMMMMMK.\n.KMMMMMsss\n.KMMMMMMss\n.KMMMMMsMs\n.KMMMMsMK.\n.KKKKKKKK.\n...KKKK...',
    left: '...s\n..ss\n.sss\nssss\n.sss\n..ss\n...s',
    right: 's...\nss..\nsss.\nssss\nsss.\nss..\ns...',
    wipe: '....hhhh.\n...hhhhhx\n..hhhhhx.\n.WWhhhx..\nWWWWhx...\nWWWWS....\n.WWS.....',
    note: '.WWWWWW...\n.WSSSWKK..\n.WWWWWWW..\n.WSSSSSW..\n.WWWWWWW..\n.WSSSSSW..\n.WWWWWWW..\n.WSSSWWW..\n.SSSSSSS..',
    timer: '...rrr....\n....r.....\n..WWWWW.r.\n.WWWkWWW..\n.WWWkWWW..\n.WWWkkkW..\n.WWWWWWW..\n..WWWWW...\n...SSS....',
    colour: '......hh..\n.....hhhh.\n....FFhhh.\n...WWFFh..\n..WWWWF...\n.ZZZZW....\n.ZZZ......\nZZZ.......\nZ.........',
    search: '..WWWW....\n.WZXZZW...\nWZXZZZZW..\nWZZZZZZW..\nWZZZZZZW..\n.WZZZZW...\n..WWWWqq..\n......rqq.\n.......rq.',
    tuck: '..ss...KK.\n...ss..KK.\nssssss.KK.\nsssssssKK.\nssssss.KK.\n...ss..KK.\n..ss...KK.',
    comeOut: '.KK...ss..\n.KK..ss...\n.KK.ssssss\n.KKsssssss\n.KK.ssssss\n.KK..ss...\n.KK...ss..',
    dock: '...ssss...\n...ssss...\n...ssss...\n.ssssssss.\n..ssssss..\n...ssss...\n....ss....\njjjjjjjjjj\nwwwwwwwwww',
    back: '...ss.....\n..sss.....\n.sssssssss\nssssssssss\n.sssssssss\n..sss.....\n...ss.....',
    stop: '.hhhhhhh..\n.hhhhhhh..\n.hhhhhhh..\n.hhhhhhh..\n.hhhhhhh..\n.xxxxxxx..',
    custom: '.......hh.\n......shhx\n.....rssx.\n....rrrs..\n...rrrq...\n..rrrq....\n.Wrrq.....\n.WWq......\n.k........',
    small: '..k..k..\n...kk...\n..dddd..\n..dkkd..\n..dkkd..\n..bbbb..',
    normal: '..k....k..\n...k..k...\n.dddddddd.\n.dkkkkkdr.\n.dkkkkkdd.\n.dkkkkkdd.\n.bbbbbbbb.',
    large: '..k......k..\n...k....k...\ndddddddddddd\ndkkkkkkkkdrd\ndkkkkkkkkddd\ndkkkkkkkkddd\ndkkkkkkkkddd\ndkkkkkkkkddd\nbbbbbbbbbbbb',
    star: '....rr....\n....rr....\n...rssr...\nrrrssssrrr\n.rrssssrr.\n..rssssr..\n..rssssr..\n.rrr..rrr.\n.qq....qq.',
    window: 'jjjjjjjjjj\njMMMjMMMMj\njMsMjMMMMj\njMMMjMMYMj\njjjjjjjjjj\njLLLjLLLLj\njLGLjLLGLj\njGGGjGGGGj\njjjjjjjjjj',
    lamp: '...rrr....\n..rrrrr...\n.rrrrrrr..\n.qqqqqqq..\n..YYYYY...\n....q.....\n....q.....\n....q.....\n..rrrrr...',
    dice: '.WWWWWWWW.\nWWWWWWWWWW\nWkkWWWWkkW\nWkkWWWWkkW\nWWWWkkWWWW\nWWWWkkWWWW\nWkkWWWWkkW\nWkkWWWWkkW\nWWWWWWWWWW\n.SSSSSSSS.',
    gift: '...ss.....ss...\n..s..s...s..s..\n..s...s.s...s..\n...sss.r.sss...\nxhhhhhhrshhhhhx\nxhhhhhhrshhhhhx\nxxxxxxxqrxxxxxx\n.xhhhhhrshhhhx.\n.xhhhhhrshhhhx.\n.xhhhhhrshhhhx.\n.xhhhhhrshhhhx.\n.xhhhhhrshhhhx.\n.bxxxxxqrxxxxb.\n.bbbbbbqqbbbbb.',
    secret: '..KKKK..\n.KK..KK.\n.....KK.\n....KK..\n...KK...\n...KK...\n........\n...KK...',
    lock: '..FFFF..\n.F....F.\n.F....F.\nrrrrrrrr\nrrrkkrrr\nrrrkkrrr\nqqqqqqqq',
  };

  /** An icon at `size` CSS pixels per art pixel. */
  function icon(name, size = 2) {
    const rows = GRIDS[name].split('\n');
    const w = Math.max(...rows.map((r) => r.length));
    const paths = {};
    rows.forEach((row, y) => {
      for (const m of row.matchAll(/([^.])\1*/g)) paths[m[1]] = `${paths[m[1]] || ''}M${m.index} ${y}h${m[0].length}v1h-${m[0].length}z`;
    });
    const body = Object.entries(paths).map(([c, d]) => `<path fill="${PAL[c]}" d="${d}"/>`).join('');
    return `<svg class="kip-icon" viewBox="0 0 ${w} ${rows.length}" width="${w * size}" height="${rows.length * size}" shape-rendering="crispEdges" aria-hidden="true">${body}</svg>`;
  }

  const api = { icon, GRIDS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipIcons = api;
})(typeof window !== 'undefined' ? window : globalThis);
