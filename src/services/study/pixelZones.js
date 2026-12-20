'use strict';

// Drop zones given in picture pixels (coords "px:...") as percentages of the picture, which is how cards keep them.
// Importers that only know pixels (quiz pictures) rely on this once the picture is stored and its size is known.
function percentZones(dropzones, bgW, bgH) {
  if (!Array.isArray(dropzones) || !(bgW > 0) || !(bgH > 0)) return dropzones;
  const round1 = (n) => Math.round(Math.min(99, Math.max(1, n)) * 10) / 10;
  return dropzones.map((z) => {
    const rawC = String(z?.coords || '');
    if (!rawC.startsWith('px:')) return z;
    const body = rawC.slice(3).trim();
    const shape = String(z?.shape || 'circle').toLowerCase();
    if (body.includes(';')) {
      const parts = body.split(';').map((s) => s.trim()).filter(Boolean);
      if (shape === 'circle' && parts.length === 2) {
        const [cx, cy] = parts[0].split(',').map(Number);
        const r = Number(parts[1]);
        const xp = Number.isFinite(cx) ? round1((cx / bgW) * 100) : z.x;
        const yp = Number.isFinite(cy) ? round1((cy / bgH) * 100) : z.y;
        const rp = Number.isFinite(r) ? Math.round(((r / Math.min(bgW, bgH)) * 100) * 10) / 10 : 8;
        return { ...z, x: xp, y: yp, coords: `${xp},${yp};${rp}` };
      }
      if ((shape === 'rect' || shape === 'rectangle') && parts.length === 2) {
        const [x0, y0] = parts[0].split(',').map(Number);
        const [w0, h0] = parts[1].split(',').map(Number);
        const xp = Number.isFinite(x0) ? round1((x0 / bgW) * 100) : z.x;
        const yp = Number.isFinite(y0) ? round1((y0 / bgH) * 100) : z.y;
        const wp = Number.isFinite(w0) ? round1((w0 / bgW) * 100) : 14;
        const hp = Number.isFinite(h0) ? round1((h0 / bgH) * 100) : 10;
        return { ...z, x: xp, y: yp, coords: `${xp},${yp};${wp},${hp}` };
      }
      const polyPts = parts
        .map((p) => {
          const [px, py] = p.split(',').map(Number);
          return Number.isFinite(px) && Number.isFinite(py) ? [round1((px / bgW) * 100), round1((py / bgH) * 100)] : null;
        })
        .filter(Boolean);
      if (polyPts.length) {
        const avgX = round1(polyPts.reduce((s, p) => s + p[0], 0) / polyPts.length);
        const avgY = round1(polyPts.reduce((s, p) => s + p[1], 0) / polyPts.length);
        return { ...z, x: avgX, y: avgY, coords: polyPts.map((p) => p.join(',')).join(';') };
      }
    } else {
      const nums = body.split(',').map(Number).filter(Number.isFinite);
      if (nums.length >= 2) {
        const xp = round1((nums[0] / bgW) * 100);
        const yp = round1((nums[1] / bgH) * 100);
        const rp = nums[2] ? Math.round(((nums[2] / Math.min(bgW, bgH)) * 100) * 10) / 10 : null;
        return { ...z, x: xp, y: yp, coords: rp ? `${xp},${yp};${rp}` : `${xp},${yp}` };
      }
    }
    return z;
  });
}

module.exports = { percentZones };
