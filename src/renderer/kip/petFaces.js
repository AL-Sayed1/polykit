// Extra CRT faces for desktop Kip (curious, sleepy, playful, carried) in the same screen coordinate space
// as kip/screenFace.js (about x 114-200, y 88-133). Eyes sit in `.pet-eyes` so the pet page can steer them.
(function (root) {
  'use strict';

  const PET_FACES = ['curious', 'sleepy', 'playful', 'carried', 'dizzy'];

  function renderPetFace(face) {
    if (face === 'curious') {
      return `
        <g class="pet-eyes">
          <circle cx="139" cy="103" r="10" fill="none" stroke="#FFBE55" stroke-width="3.4" />
          <circle class="pet-pupil" cx="139" cy="103" r="4" fill="#FFF3D1" />
          <rect x="169" y="98" width="13" height="11" rx="4" fill="#FFBE55" />
        </g>
        <path d="M165 92 Q175 87 186 91" fill="none" stroke="#FFBE55" stroke-width="2.8" stroke-linecap="round" />
        <path d="M148 123 Q157 119 166 123" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
      `;
    }
    if (face === 'sleepy') {
      return `
        <g class="pet-eyes">
          <path d="M131 103 Q139 110 147 103" fill="none" stroke="#FFBE55" stroke-width="3.6" stroke-linecap="round" />
          <path d="M167 103 Q175 110 183 103" fill="none" stroke="#FFBE55" stroke-width="3.6" stroke-linecap="round" />
        </g>
        <ellipse cx="157" cy="123" rx="4" ry="2.6" fill="none" stroke="#FFBE55" stroke-width="2.6" />
        <text x="186" y="97" fill="#58B2BA" font-family="var(--font-mono)" font-size="9" font-weight="700">z</text>
        <text x="192" y="90" fill="#58B2BA" font-family="var(--font-mono)" font-size="7" font-weight="700">Z</text>
      `;
    }
    if (face === 'playful') {
      return `
        <g class="pet-eyes">
          <path d="M131 106 Q139 94 147 106" fill="none" stroke="#FFBE55" stroke-width="4" stroke-linecap="round" />
          <path d="M167 106 Q175 94 183 106" fill="none" stroke="#FFBE55" stroke-width="4" stroke-linecap="round" />
        </g>
        <path d="M142 117 Q157 134 172 117 Z" fill="#FFBE55" />
        <rect x="120" y="113" width="10" height="5" rx="2.5" fill="#E46032" opacity="0.7" />
        <rect x="184" y="113" width="10" height="5" rx="2.5" fill="#E46032" opacity="0.7" />
        <path d="M193 92 l2 4 4 2 -4 2 -2 4 -2 -4 -4 -2 4 -2 z" fill="#FFF3D1" />
      `;
    }
    if (face === 'carried') {
      return `
        <g class="pet-eyes">
          <circle cx="139" cy="102" r="7.5" fill="none" stroke="#FFBE55" stroke-width="3.4" />
          <circle class="pet-pupil" cx="139" cy="102" r="2.6" fill="#FFF3D1" />
          <circle cx="175" cy="102" r="7.5" fill="none" stroke="#FFBE55" stroke-width="3.4" />
          <circle class="pet-pupil" cx="175" cy="102" r="2.6" fill="#FFF3D1" />
        </g>
        <path d="M146 123 Q151.5 118 157 123 Q162.5 128 168 123" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <path d="M193 94 Q196 99 193 102 Q190 99 193 94 Z" fill="#58B2BA" />
      `;
    }
    if (face === 'dizzy') {
      const swirl = (x) => `M${x} 103 a2.5 2.5 0 0 1 5 0 a5 5 0 0 1 -10 0 a7.5 7.5 0 0 1 15 0`;
      return `
        <g class="pet-eyes">
          <path d="${swirl(137)}" fill="none" stroke="#FFBE55" stroke-width="2.6" stroke-linecap="round" />
          <path d="${swirl(173)}" fill="none" stroke="#FFBE55" stroke-width="2.6" stroke-linecap="round" />
        </g>
        <path d="M143 124 q5 -6 9 0 t9 0 t9 0" fill="none" stroke="#FFBE55" stroke-width="2.8" stroke-linecap="round" />
      `;
    }
    return null;
  }

  const api = { PET_FACES, renderPetFace };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PolyKitKipPetFaces = api;
})(typeof window !== 'undefined' ? window : globalThis);
