const WhiteboardDraw = (() => {
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888';
  const INK = { ink: '--text-primary', red: '--course-c2', blue: '--course-c1', green: '--course-c3', amber: '--course-c0' };
  function bounds(items) {
    let a = Infinity; let b = Infinity; let c = -Infinity; let d = -Infinity;
    for (const it of items) for (const [x, y] of it.pts) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x + (it.kind === 'note' ? 160 : 0)); d = Math.max(d, y + (it.kind === 'note' ? 110 : 0)); }
    return items.length ? { x: a - 20, y: b - 20, w: c - a + 40, h: d - b + 40 } : { x: 0, y: 0, w: 400, h: 250 };
  }
  function paint(g, items) {
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const it of items) {
      g.strokeStyle = css(INK[it.color] || INK.ink); g.fillStyle = g.strokeStyle; g.lineWidth = it.size || 3;
      const [p] = it.pts; const q = it.pts[it.pts.length - 1];
      if (it.kind === 'pen') { g.beginPath(); g.moveTo(...p); for (let i = 1; i < it.pts.length; i += 1) { const [x, y] = it.pts[i - 1]; const [u, v] = it.pts[i]; g.quadraticCurveTo(x, y, (x + u) / 2, (y + v) / 2); } g.stroke(); }
      if (it.kind === 'box') { g.beginPath(); g.roundRect(p[0], p[1], q[0] - p[0], q[1] - p[1], 8); g.stroke(); }
      if (it.kind === 'arrow') { const t = Math.atan2(q[1] - p[1], q[0] - p[0]); g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.moveTo(q[0] - 14 * Math.cos(t - 0.45), q[1] - 14 * Math.sin(t - 0.45)); g.lineTo(...q); g.lineTo(q[0] - 14 * Math.cos(t + 0.45), q[1] - 14 * Math.sin(t + 0.45)); g.stroke(); }
      if (it.kind === 'note') { g.globalAlpha = 0.2; g.beginPath(); g.roundRect(p[0], p[1], 160, 110, 8); g.fill(); g.globalAlpha = 1; g.fillStyle = css('--text-primary'); g.font = `15px ${css('--font-sans')}`; let y = p[1] + 26; let line = ''; for (const word of String(it.text).split(/\s+/)) { if (g.measureText(`${line} ${word}`).width > 136) { g.fillText(line, p[0] + 12, y); y += 20; line = word; } else line = line ? `${line} ${word}` : word; } g.fillText(line, p[0] + 12, y); }
    }
  }
  function fit(canvas, items) {
    const g = canvas.getContext('2d'); const r = bounds(items); const k = Math.min(canvas.width / r.w, canvas.height / r.h, 2);
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height);
    g.setTransform(k, 0, 0, k, (canvas.width - r.w * k) / 2 - r.x * k, (canvas.height - r.h * k) / 2 - r.y * k); paint(g, items);
  }
  return { paint, fit, bounds, css, INK };
})();
