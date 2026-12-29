'use strict';

// Moves and presses the computer's own mouse, the way a hand does, on macOS and Windows. Events sent into the page by a
// test skip the parts of a window that move it, where the system takes the mouse before the page hears of it.
// A step is ['move', x, y], ['down'], ['up'] or ['wait', ms]; places are screen points (macOS) or pixels (Windows).

const { execFileSync } = require('node:child_process');

const MAC = `ObjC.import('CoreGraphics');
function run([steps]) {
  let at = { x: 0, y: 0 }, held = false;
  const post = (type) => { $.CGEventPost(0, $.CGEventCreateMouseEvent($(), type, at, 0)); delay(0.04); };
  for (const [what, a, b] of JSON.parse(steps)) {
    if (what === 'move') { at = { x: a, y: b }; post(held ? 6 : 5); }
    else if (what === 'down') { held = true; post(1); }
    else if (what === 'up') { held = false; post(2); }
    else delay(a / 1000);
  }
}`;
const WINDOWS = `$ErrorActionPreference = 'Stop'
Add-Type 'using System; using System.Runtime.InteropServices; public static class M { [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f, int x, int y, uint d, IntPtr e); [DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); }'
[void][M]::SetProcessDPIAware()
foreach ($s in ($env:MOUSE_STEPS | ConvertFrom-Json)) {
  switch ($s[0]) {
    'move' { [void][M]::SetCursorPos([int]$s[1], [int]$s[2]); [M]::mouse_event(1, 0, 0, 0, [IntPtr]::Zero) }
    'down' { [M]::mouse_event(2, 0, 0, 0, [IntPtr]::Zero) }
    'up' { [M]::mouse_event(4, 0, 0, 0, [IntPtr]::Zero) }
    'wait' { Start-Sleep -Milliseconds ([int]$s[1]) }
  }
  Start-Sleep -Milliseconds 40
}`;

function mouse(steps) {
  const text = JSON.stringify(steps);
  if (process.platform === 'darwin') execFileSync('osascript', ['-l', 'JavaScript', '-e', MAC, text]);
  else execFileSync('powershell', ['-NoProfile', '-Command', WINDOWS], { env: { ...process.env, MOUSE_STEPS: text } });
}

module.exports = { mouse };
