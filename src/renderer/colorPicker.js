// The screen colour picker page: shows the captured screen, magnifies under the pointer, copies on click.
// Arrow keys nudge the point and Enter copies, so it works without a mouse.
(function () {
  'use strict';
  const api = window.polykit && window.polykit.colorPicker;
  if (!api) return;
  const shot = document.getElementById('shot');
  const loupe = document.getElementById('loupe');
  const zoom = document.getElementById('zoom');
  const label = document.getElementById('hex');
  const ctx = shot.getContext('2d', { willReadFrequently: true });
  const zctx = zoom.getContext('2d');
  const point = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  let hex = '';

  function colourAt() {
    const px = Math.min(shot.width - 1, Math.max(0, Math.floor((point.x / window.innerWidth) * shot.width)));
    const py = Math.min(shot.height - 1, Math.max(0, Math.floor((point.y / window.innerHeight) * shot.height)));
    const d = ctx.getImageData(px, py, 1, 1).data;
    hex = `#${[d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
    zctx.imageSmoothingEnabled = false;
    zctx.clearRect(0, 0, 132, 132);
    zctx.drawImage(shot, px - 5, py - 5, 11, 11, 0, 0, 132, 132);
    zctx.strokeStyle = 'white'; // a light and a dark ring, visible on any colour
    zctx.strokeRect(59.5, 59.5, 13, 13);
    zctx.strokeStyle = 'black';
    zctx.strokeRect(60.5, 60.5, 11, 11);
    label.textContent = hex;
    label.style.borderColor = hex;
    loupe.hidden = false;
    const right = point.x + 170 < window.innerWidth;
    const below = point.y + 200 < window.innerHeight;
    loupe.style.transform = `translate(${right ? point.x + 22 : point.x - 158}px, ${below ? point.y + 22 : point.y - 190}px)`;
  }

  api.onImage(({ image }) => {
    const img = new Image();
    img.onload = () => {
      shot.width = img.naturalWidth;
      shot.height = img.naturalHeight;
      ctx.drawImage(img, 0, 0);
      colourAt();
    };
    img.src = image;
  });

  window.addEventListener('pointermove', (e) => {
    point.x = e.clientX;
    point.y = e.clientY;
    if (shot.width) colourAt();
  });
  window.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return api.cancel();
    if (hex) api.pick(hex);
  });
  window.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 10 : 1;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (e.key === 'Escape') api.cancel();
    else if (e.key === 'Enter' && hex) api.pick(hex);
    else if (moves[e.key] && shot.width) {
      e.preventDefault();
      point.x += moves[e.key][0];
      point.y += moves[e.key][1];
      colourAt();
    }
  });
})();
