// Kip CRT screen face renderer (mood faces and poke faces as SVG).
// Moved verbatim from deskCompanion.js (Stage R4, move only).
(function (root) {
  'use strict';

  function renderScreenFace(mood, vibe, pokeFace) {
    const face = pokeFace || mood;

    // Interactive poke expressions
    if (face === 'wink') {
      return `
        <rect x="132" y="96" width="12" height="14" rx="4" fill="#FFBE55" />
        <path d="M167 103 Q175 96 183 103" fill="none" stroke="#FFBE55" stroke-width="4" stroke-linecap="round" />
        <path d="M144 121 Q157 129 170 121" fill="none" stroke="#FFBE55" stroke-width="3.2" stroke-linecap="round" />
        <rect x="122" y="114" width="10" height="5" rx="2.5" fill="#E46032" opacity="0.65" />
        <rect x="182" y="114" width="10" height="5" rx="2.5" fill="#E46032" opacity="0.65" />
      `;
    }
    if (face === 'surprised') {
      return `
        <circle cx="139" cy="102" r="9" fill="none" stroke="#FFBE55" stroke-width="3.8" />
        <circle cx="175" cy="102" r="9" fill="none" stroke="#FFBE55" stroke-width="3.8" />
        <circle cx="139" cy="102" r="3" fill="#FFF3D1" />
        <circle cx="175" cy="102" r="3" fill="#FFF3D1" />
        <circle cx="157" cy="123" r="5" fill="#FFBE55" />
      `;
    }
    if (face === 'glitch') {
      return `
        <rect x="128" y="96" width="18" height="4" fill="#58B2BA" />
        <rect x="166" y="100" width="18" height="4" fill="#FFBE55" />
        <rect x="134" y="105" width="12" height="4" fill="#FFBE55" />
        <path d="M140 122 L150 118 L160 124 L172 118" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <rect x="114" y="88" width="42" height="2" fill="#58B2BA" opacity="0.55" />
        <rect x="152" y="131" width="48" height="2" fill="#FFBE55" opacity="0.45" />
      `;
    }
    if (face === 'love') {
      return `
        <path d="M139 109 C132 103 130 96 135 94 C138 93 139 96 139 96 C139 96 140 93 143 94 C148 96 146 103 139 109 Z" fill="#FF845B" />
        <path d="M175 109 C168 103 166 96 171 94 C174 93 175 96 175 96 C175 96 176 93 179 94 C184 96 182 103 175 109 Z" fill="#FF845B" />
        <path d="M145 121 Q157 129 169 121" fill="none" stroke="#FFBE55" stroke-width="3.2" stroke-linecap="round" />
      `;
    }
    if (face === 'flustered') {
      return `
        <path d="M131 97 L144 103 L131 109" fill="none" stroke="#FFBE55" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M183 97 L170 103 L183 109" fill="none" stroke="#FFBE55" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M146 123 Q157 116 168 123" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <rect x="122" y="114" width="11" height="4" rx="2" fill="#E46032" opacity="0.75" />
        <rect x="181" y="114" width="11" height="4" rx="2" fill="#E46032" opacity="0.75" />
      `;
    }
    if (face === 'dizzy_poke') {
      return `
        <circle cx="139" cy="102" r="8.5" fill="none" stroke="#FFBE55" stroke-width="2.6" stroke-dasharray="10 4" />
        <circle cx="139" cy="102" r="3" fill="none" stroke="#58B2BA" stroke-width="2.2" />
        <circle cx="175" cy="102" r="8.5" fill="none" stroke="#FFBE55" stroke-width="2.6" stroke-dasharray="10 4" />
        <circle cx="175" cy="102" r="3" fill="none" stroke="#58B2BA" stroke-width="2.2" />
        <path d="M144 122 Q151 118 157 122 Q163 126 170 122" fill="none" stroke="#FFBE55" stroke-width="2.8" stroke-linecap="round" />
        <text x="115" y="137" fill="#58B2BA" font-family="var(--font-mono)" font-size="8.2" font-weight="700">DEGAUSSING</text>
      `;
    }
    if (face === 'smug_coder') {
      return `
        <path d="M128 97 L146 100" stroke="#FFBE55" stroke-width="2.8" stroke-linecap="round" />
        <path d="M168 95 Q176 92 184 96" fill="none" stroke="#FFBE55" stroke-width="2.8" stroke-linecap="round" />
        <rect x="132" y="103" width="13" height="8" rx="3" fill="#FFBE55" />
        <rect x="169" y="101" width="13" height="10" rx="3" fill="#FFBE55" />
        <path d="M148 122 Q161 126 171 118" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <text x="115" y="137" fill="#6FB07F" font-family="var(--font-mono)" font-size="8.2" font-weight="700">SHIPPING</text>
      `;
    }

    // Pomodoro faces
    if (face === 'pomodoro_focus') {
      return `
        <path d="M129 94 L147 98" stroke="#FF845B" stroke-width="3" stroke-linecap="round" />
        <path d="M185 94 L167 98" stroke="#FF845B" stroke-width="3" stroke-linecap="round" />
        <rect x="132" y="101" width="13" height="11" rx="3" fill="#FFBE55" />
        <rect x="169" y="101" width="13" height="11" rx="3" fill="#FFBE55" />
        <line x1="147" y1="122" x2="167" y2="122" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <circle cx="198" cy="83" r="4" fill="#E05246" />
        <text x="115" y="137" fill="#FF845B" font-family="var(--font-mono)" font-size="8.2" font-weight="700">POMO FOCUS</text>
      `;
    }
    if (face === 'pomodoro_break') {
      return `
        <path d="M130 105 Q139 95 148 105" fill="none" stroke="#7AE099" stroke-width="3.6" stroke-linecap="round" />
        <path d="M166 105 Q175 95 184 105" fill="none" stroke="#7AE099" stroke-width="3.6" stroke-linecap="round" />
        <path d="M145 120 Q157 128 169 120" fill="none" stroke="#7AE099" stroke-width="3" stroke-linecap="round" />
        <circle cx="198" cy="83" r="4" fill="#58B87C" />
        <text x="115" y="137" fill="#7AE099" font-family="var(--font-mono)" font-size="8.2" font-weight="700">BREAK TIME</text>
      `;
    }
    if (face === 'pomodoro_done') {
      return `
        <path d="M139 92 L141.5 99 L148 101 L141.5 103 L139 110 L136.5 103 L130 101 L136.5 99 Z" fill="#FFBE55" />
        <path d="M175 92 L177.5 99 L184 101 L177.5 103 L175 110 L172.5 103 L166 101 L172.5 99 Z" fill="#FFBE55" />
        <path d="M144 120 Q157 130 170 120" fill="none" stroke="#7AE099" stroke-width="3.4" stroke-linecap="round" />
        <text x="115" y="137" fill="#7AE099" font-family="var(--font-mono)" font-size="8.2" font-weight="700">SPRINT DONE</text>
      `;
    }

    // Exam & Urgency faces
    if (face === 'exam_crunch') {
      return `
        <path d="M128 92 L147 97" stroke="#FF845B" stroke-width="3" stroke-linecap="round" />
        <path d="M186 92 L167 97" stroke="#FF845B" stroke-width="3" stroke-linecap="round" />
        <circle cx="139" cy="105" r="7" fill="none" stroke="#FFBE55" stroke-width="3.2" />
        <circle cx="175" cy="105" r="7" fill="none" stroke="#FFBE55" stroke-width="3.2" />
        <circle cx="139" cy="105" r="2.5" fill="#FFF3D1" />
        <circle cx="175" cy="105" r="2.5" fill="#FFF3D1" />
        <path d="M147 123 Q157 119 167 123" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <text x="115" y="137" fill="#DF6449" font-family="var(--font-mono)" font-size="8.2" font-weight="700">&lt;24H EXAM</text>
      `;
    }
    if (face === 'streak_fire') {
      return `
        <path d="M139 91 C144 97 145 104 139 109 C133 104 134 97 139 91 Z" fill="#FF845B" />
        <path d="M175 91 C180 97 181 104 175 109 C169 104 170 97 175 91 Z" fill="#FF845B" />
        <circle cx="139" cy="103" r="2.2" fill="#FFF3D1" />
        <circle cx="175" cy="103" r="2.2" fill="#FFF3D1" />
        <path d="M144 120 Q157 129 170 120" fill="none" stroke="#FFBE55" stroke-width="3.2" stroke-linecap="round" />
        <text x="115" y="137" fill="#FFBE55" font-family="var(--font-mono)" font-size="8.2" font-weight="700">STREAK ON</text>
      `;
    }
    if (face === 'victory_stars') {
      return `
        <polygon points="139,92 142,99 149,100 144,105 145,111 139,108 133,111 134,105 129,100 136,99" fill="#FFBE55" />
        <polygon points="175,92 178,99 185,100 180,105 181,111 175,108 169,111 170,105 165,100 172,99" fill="#FFBE55" />
        <path d="M143 119 Q157 129 171 119" fill="none" stroke="#7AE099" stroke-width="3.4" stroke-linecap="round" />
        <text x="115" y="137" fill="#7AE099" font-family="var(--font-mono)" font-size="8.2" font-weight="700">QUEUE ZERO</text>
      `;
    }
    if (face === 'morning_yawn') {
      return `
        <line x1="130" y1="103" x2="147" y2="103" stroke="#FFBE55" stroke-width="3.4" stroke-linecap="round" />
        <line x1="167" y1="103" x2="184" y2="103" stroke="#FFBE55" stroke-width="3.4" stroke-linecap="round" />
        <ellipse cx="157" cy="121" rx="5.5" ry="6.5" fill="none" stroke="#FFBE55" stroke-width="2.8" />
        <text x="115" y="137" fill="#F6C87A" font-family="var(--font-mono)" font-size="8.2" font-weight="700">BOOTING AM</text>
      `;
    }
    if (face === 'morning_bright') {
      return `
        <g class="crt-eyes-blink">
          <circle cx="139" cy="102" r="7.5" fill="#FFBE55" />
          <circle cx="175" cy="102" r="7.5" fill="#FFBE55" />
          <circle cx="137" cy="99" r="2.4" fill="#FFF8E2" />
          <circle cx="173" cy="99" r="2.4" fill="#FFF8E2" />
        </g>
        <path d="M145 120 Q157 129 169 120" fill="none" stroke="#FFBE55" stroke-width="3.2" stroke-linecap="round" />
        <text x="115" y="137" fill="#7AE099" font-family="var(--font-mono)" font-size="8.2" font-weight="700">FRESH BOOT</text>
      `;
    }
    if (face === 'afternoon_tea') {
      return `
        <path d="M131 102 Q139 97 147 102" fill="none" stroke="#FFBE55" stroke-width="3.4" stroke-linecap="round" />
        <path d="M167 102 Q175 97 183 102" fill="none" stroke="#FFBE55" stroke-width="3.4" stroke-linecap="round" />
        <path d="M148 121 Q157 126 166 121" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <path d="M194 94 Q191 88 195 82" fill="none" stroke="#F4D3A1" stroke-width="2" stroke-linecap="round" />
        <text x="115" y="137" fill="#F6C87A" font-family="var(--font-mono)" font-size="8.2" font-weight="700">PM CRUISE</text>
      `;
    }
    if (face === 'weekend_shades') {
      return `
        <rect x="125" y="95" width="26" height="14" rx="4" fill="#58B2BA" stroke="#FFBE55" stroke-width="2.4" />
        <rect x="163" y="95" width="26" height="14" rx="4" fill="#58B2BA" stroke="#FFBE55" stroke-width="2.4" />
        <line x1="151" y1="100" x2="163" y2="100" stroke="#FFBE55" stroke-width="2.4" />
        <path d="M148 122 Q160 126 169 119" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <text x="115" y="137" fill="#58B2BA" font-family="var(--font-mono)" font-size="8.2" font-weight="700">WKND MODE</text>
      `;
    }
    if (face === 'in_class_notes') {
      return `
        <g class="crt-eyes-blink">
          <rect x="131" y="97" width="13" height="13" rx="3.5" fill="#FFBE55" />
          <rect x="170" y="97" width="13" height="13" rx="3.5" fill="#FFBE55" />
          <circle cx="140" cy="103" r="2.2" fill="#1C120A" />
          <circle cx="179" cy="103" r="2.2" fill="#1C120A" />
        </g>
        <path d="M148 121 Q157 125 166 121" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <text x="115" y="137" fill="#58B2BA" font-family="var(--font-mono)" font-size="8.2" font-weight="700">IN LECTURE</text>
      `;
    }
    if (face === 'class_soon') {
      return `
        <circle cx="139" cy="101" r="8" fill="none" stroke="#FFBE55" stroke-width="3" />
        <circle cx="175" cy="101" r="8" fill="none" stroke="#FFBE55" stroke-width="3" />
        <circle cx="142" cy="101" r="2.8" fill="#FFF3D1" />
        <circle cx="178" cy="101" r="2.8" fill="#FFF3D1" />
        <path d="M148 122 Q157 125 167 121" fill="none" stroke="#FFBE55" stroke-width="2.8" stroke-linecap="round" />
        <text x="115" y="137" fill="#FFBE55" font-family="var(--font-mono)" font-size="8.2" font-weight="700">ROOM SOON</text>
      `;
    }
    if (face === 'addon_alert') {
      return `
        <rect x="136" y="92" width="5" height="14" rx="2" fill="#DF6449" />
        <circle cx="138.5" cy="111" r="2.6" fill="#DF6449" />
        <rect x="172" y="92" width="5" height="14" rx="2" fill="#DF6449" />
        <circle cx="174.5" cy="111" r="2.6" fill="#DF6449" />
        <path d="M146 124 Q157 118 168 124" fill="none" stroke="#FF9B6A" stroke-width="3" stroke-linecap="round" />
        <text x="115" y="137" fill="#DF6449" font-family="var(--font-mono)" font-size="8.2" font-weight="700">ALERT!</text>
      `;
    }
    if (face === 'addon_ok') {
      return `
        <path d="M131 102 L137 108 L147 95" fill="none" stroke="#7AE099" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M167 102 L173 108 L183 95" fill="none" stroke="#7AE099" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M145 120 Q157 128 169 120" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <text x="115" y="137" fill="#7AE099" font-family="var(--font-mono)" font-size="8.2" font-weight="700">ALL CLEAR</text>
      `;
    }
    if (face === 'addon_milestone' || face === 'addon_honor') {
      return `
        <polygon points="157,80 176,86 157,92 138,86" fill="#58B2BA" />
        <path d="M131 105 Q139 98 147 105" fill="none" stroke="#FFBE55" stroke-width="3.5" stroke-linecap="round" />
        <path d="M167 105 Q175 98 183 105" fill="none" stroke="#FFBE55" stroke-width="3.5" stroke-linecap="round" />
        <path d="M145 120 Q157 128 169 120" fill="none" stroke="#FFBE55" stroke-width="3.2" stroke-linecap="round" />
        <text x="115" y="137" fill="#58B2BA" font-family="var(--font-mono)" font-size="8.2" font-weight="700">MILESTONE</text>
      `;
    }
    if (face === 'caffeine_wired') {
      return `
        <path d="M132 95 L145 101 L133 106 L146 111" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M182 95 L169 101 L181 106 L168 111" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M144 122 L151 119 L157 123 L163 119 L170 122" fill="none" stroke="#FF845B" stroke-width="2.8" stroke-linecap="round" />
        <text x="115" y="137" fill="#FFBE55" font-family="var(--font-mono)" font-size="8.2" font-weight="700">KARAK MAX</text>
      `;
    }
    if (face === 'inbox_mail') {
      return `
        <rect x="132" y="96" width="12" height="14" rx="4" fill="#FFBE55" />
        <rect x="170" y="96" width="12" height="14" rx="4" fill="#FFBE55" />
        <path d="M147 121 Q157 127 167 121" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <rect x="188" y="79" width="18" height="12" rx="2" fill="none" stroke="#58B2BA" stroke-width="1.8" />
        <path d="M188 80 L197 86 L206 80" fill="none" stroke="#58B2BA" stroke-width="1.6" />
        <text x="115" y="137" fill="#58B2BA" font-family="var(--font-mono)" font-size="8.2" font-weight="700">NEW MAIL</text>
      `;
    }
    if (face === 'rainy_cozy') {
      return `
        <path d="M130 104 Q139 98 148 104" fill="none" stroke="#FFBE55" stroke-width="3.2" stroke-linecap="round" />
        <path d="M166 104 Q175 98 184 104" fill="none" stroke="#FFBE55" stroke-width="3.2" stroke-linecap="round" />
        <path d="M148 120 Q157 125 166 120" fill="none" stroke="#FFBE55" stroke-width="2.8" stroke-linecap="round" />
        <text x="115" y="137" fill="#58B2BA" font-family="var(--font-mono)" font-size="8.2" font-weight="700">RAINY DESK</text>
      `;
    }
    if (face === 'starry_dream') {
      return `
        <path d="M131 101 Q139 108 147 101" fill="none" stroke="#FFBE55" stroke-width="3.2" stroke-linecap="round" />
        <path d="M167 101 Q175 108 183 101" fill="none" stroke="#FFBE55" stroke-width="3.2" stroke-linecap="round" />
        <path d="M147 120 Q157 126 167 120" fill="none" stroke="#FFBE55" stroke-width="2.8" stroke-linecap="round" />
        <circle cx="196" cy="84" r="2" fill="#FFF2CE" />
        <circle cx="204" cy="91" r="1.5" fill="#8AC7D0" />
        <text x="115" y="137" fill="#F6C87A" font-family="var(--font-mono)" font-size="8.2" font-weight="700">NIGHT SKY</text>
      `;
    }
    if (face === 'sunset_glow') {
      return `
        <rect x="131" y="100" width="14" height="8" rx="3" fill="#FF9B6A" />
        <rect x="169" y="100" width="14" height="8" rx="3" fill="#FF9B6A" />
        <path d="M146 120 Q157 127 168 120" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <text x="115" y="137" fill="#FF9B6A" font-family="var(--font-mono)" font-size="8.2" font-weight="700">DUSK GLOW</text>
      `;
    }
    if (face === 'lamp_dark_glow') {
      return `
        <circle cx="139" cy="102" r="6" fill="#FFBE55" />
        <circle cx="175" cy="102" r="6" fill="#FFBE55" />
        <circle cx="139" cy="102" r="9.5" fill="none" stroke="#FFBE55" stroke-width="1.2" opacity="0.45" />
        <circle cx="175" cy="102" r="9.5" fill="none" stroke="#FFBE55" stroke-width="1.2" opacity="0.45" />
        <path d="M147 121 Q157 126 167 121" fill="none" stroke="#FFBE55" stroke-width="2.8" stroke-linecap="round" />
        <text x="115" y="137" fill="#58B2BA" font-family="var(--font-mono)" font-size="8.2" font-weight="700">LOW LIGHT</text>
      `;
    }
    if (face === 'deep_think') {
      return `
        <path d="M130 95 Q139 91 147 95" fill="none" stroke="#FFBE55" stroke-width="2.6" stroke-linecap="round" />
        <rect x="133" y="101" width="11" height="11" rx="3" fill="#FFBE55" />
        <rect x="170" y="101" width="11" height="11" rx="3" fill="#FFBE55" />
        <line x1="149" y1="122" x2="165" y2="122" stroke="#FFBE55" stroke-width="2.8" stroke-linecap="round" />
        <circle cx="192" cy="86" r="2" fill="#58B2BA" />
        <circle cx="199" cy="82" r="2.5" fill="#FFBE55" />
        <text x="115" y="137" fill="#FFBE55" font-family="var(--font-mono)" font-size="8.2" font-weight="700">THINKING</text>
      `;
    }

    // Core semester mood faces
    if (face === 'late_sleep') {
      return `
        <path d="M130 104 Q139 111 148 104" fill="none" stroke="#E09132" stroke-width="3.4" stroke-linecap="round" />
        <path d="M166 104 Q175 111 184 104" fill="none" stroke="#E09132" stroke-width="3.4" stroke-linecap="round" />
        <path d="M151 121 Q157 125 163 121" fill="none" stroke="#E09132" stroke-width="2.6" stroke-linecap="round" />
        <text class="crt-zzz" x="186" y="92" fill="#F6C87A" font-family="var(--font-mono)" font-size="11" font-weight="700">z</text>
        <text class="crt-zzz crt-zzz-2" x="195" y="83" fill="#FFBE55" font-family="var(--font-mono)" font-size="13" font-weight="700">Z</text>
      `;
    }
    if (face === 'urgent_sweat') {
      return `
        <path d="M130 96 L145 103 L130 110" fill="none" stroke="#FF9B6A" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M184 96 L169 103 L184 110" fill="none" stroke="#FF9B6A" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M148 123 L166 123" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <path class="crt-sweat" d="M196 86 C196 86 201 92 201 95 A5 5 0 1 1 191 95 C191 92 196 86 196 86 Z" fill="#58B2BA" />
        <text x="115" y="137" fill="#DF6449" font-family="var(--font-mono)" font-size="8.5" font-weight="700">&lt;24H ALERT</text>
      `;
    }
    if (face === 'addon_warn') {
      return `
        <path d="M128 94 L147 97" stroke="#FFBE55" stroke-width="2.8" stroke-linecap="round" />
        <rect x="132" y="100" width="12" height="12" rx="3" fill="#FFBE55" />
        <rect x="169" y="98" width="12" height="14" rx="3" fill="#FFBE55" />
        <line x1="147" y1="122" x2="168" y2="120" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <text x="115" y="137" fill="#E5A93B" font-family="var(--font-mono)" font-size="8.5" font-weight="700">HEADS UP</text>
      `;
    }
    if (face === 'exam_coffee') {
      return `
        <g class="crt-eyes-blink">
          <rect x="130" y="95" width="16" height="16" rx="4" fill="none" stroke="#FFBE55" stroke-width="3" />
          <rect x="168" y="95" width="16" height="16" rx="4" fill="none" stroke="#FFBE55" stroke-width="3" />
          <circle cx="138" cy="103" r="3.4" fill="#FFF3D1" />
          <circle cx="176" cy="103" r="3.4" fill="#FFF3D1" />
        </g>
        <line x1="146" y1="102" x2="168" y2="102" stroke="#FFBE55" stroke-width="2.2" />
        <path d="M148 122 Q157 126 166 122" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <text x="115" y="137" fill="#FFBE55" font-family="var(--font-mono)" font-size="8.5" font-weight="700">EXAM_MODE.SH</text>
      `;
    }
    if (face === 'chill_headphones' || (vibe === 'lofi' && face === 'due_study')) {
      return `
        <path d="M130 106 Q139 96 148 106" fill="none" stroke="#FFBE55" stroke-width="3.6" stroke-linecap="round" />
        <path d="M166 106 Q175 96 184 106" fill="none" stroke="#FFBE55" stroke-width="3.6" stroke-linecap="round" />
        <path d="M148 120 Q157 127 166 120" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <g fill="#58B2BA" opacity="0.88">
          <rect class="crt-eq-1" x="116" y="131" width="5" height="8" rx="1.5" />
          <rect class="crt-eq-2" x="124" y="127" width="5" height="12" rx="1.5" />
          <rect class="crt-eq-3" x="132" y="130" width="5" height="9" rx="1.5" />
          <rect class="crt-eq-2" x="140" y="128" width="5" height="11" rx="1.5" />
          <rect class="crt-eq-1" x="148" y="132" width="5" height="7" rx="1.5" />
        </g>
      `;
    }

    if (face === 'level_up_party') {
      return `
        <polygon points="139,90 142,98 150,99 144,104 146,112 139,108 132,112 134,104 128,99 136,98" fill="#FFBE55" />
        <polygon points="175,90 178,98 186,99 180,104 182,112 175,108 168,112 170,104 164,99 172,98" fill="#FFBE55" />
        <path d="M142 119 Q157 132 172 119" fill="none" stroke="#7AE099" stroke-width="3.6" stroke-linecap="round" />
        <circle cx="122" cy="83" r="2.2" fill="#7AE099" />
        <circle cx="195" cy="83" r="2.2" fill="#FF845B" />
        <text x="115" y="138" fill="#FFBE55" font-family="var(--font-mono)" font-size="8.2" font-weight="700">LEVEL UP!</text>
      `;
    }
    if (face === 'starry_eyed') {
      return `
        <path d="M139 91 L142 100 L151 102 L142 104 L139 113 L136 104 L127 102 L136 100 Z" fill="#FFBE55" />
        <path d="M175 91 L178 100 L187 102 L178 104 L175 113 L172 104 L163 102 L172 100 Z" fill="#FFBE55" />
        <path d="M147 121 Q157 128 167 121" fill="none" stroke="#FFBE55" stroke-width="3.2" stroke-linecap="round" />
        <text x="115" y="137" fill="#FFBE55" font-family="var(--font-mono)" font-size="8.2" font-weight="700">STARLIGHT</text>
      `;
    }
    if (face === 'artisan_sip') {
      return `
        <path d="M130 103 Q139 97 148 103" fill="none" stroke="#FFBE55" stroke-width="3.3" stroke-linecap="round" />
        <path d="M166 103 Q175 97 184 103" fill="none" stroke="#FFBE55" stroke-width="3.3" stroke-linecap="round" />
        <path d="M148 120 Q157 126 166 120" fill="none" stroke="#FFBE55" stroke-width="2.9" stroke-linecap="round" />
        <rect x="190" y="122" width="11" height="10" rx="2.5" fill="none" stroke="#FFBE55" stroke-width="1.8" />
        <text x="115" y="137" fill="#FFBE55" font-family="var(--font-mono)" font-size="8.2" font-weight="700">ARTISAN SIP</text>
      `;
    }
    if (face === 'scholar_wink') {
      return `
        <rect x="132" y="96" width="12" height="13" rx="4" fill="#FFBE55" />
        <path d="M167 103 Q175 95 183 103" fill="none" stroke="#FFBE55" stroke-width="3.6" stroke-linecap="round" />
        <path d="M145 121 Q158 128 170 119" fill="none" stroke="#FFBE55" stroke-width="3.1" stroke-linecap="round" />
        <path d="M196 81 L198 85 L202 87 L198 89 L196 93 L194 89 L190 87 L194 85 Z" fill="#58B2BA" />
        <text x="115" y="137" fill="#58B2BA" font-family="var(--font-mono)" font-size="8.2" font-weight="700">SCHOLAR PRO</text>
      `;
    }
    if (face === 'vibing_beats') {
      return `
        <path d="M129 104 Q138 93 147 104" fill="none" stroke="#FFBE55" stroke-width="3.5" stroke-linecap="round" />
        <path d="M167 104 Q176 93 185 104" fill="none" stroke="#FFBE55" stroke-width="3.5" stroke-linecap="round" />
        <path d="M147 119 Q157 127 167 119" fill="none" stroke="#FFBE55" stroke-width="3.1" stroke-linecap="round" />
        <g fill="#FFBE55" opacity="0.88">
          <rect class="crt-eq-1" x="116" y="130" width="4" height="8" rx="1.5" />
          <rect class="crt-eq-2" x="123" y="126" width="4" height="12" rx="1.5" />
          <rect class="crt-eq-3" x="130" y="128" width="4" height="10" rx="1.5" />
          <rect class="crt-eq-2" x="137" y="131" width="4" height="7" rx="1.5" />
        </g>
        <text x="148" y="137" fill="#58B2BA" font-family="var(--font-mono)" font-size="7.8" font-weight="700">SYNTH WAVE</text>
      `;
    }

    // Default signature >_ Warm-Studio prompt face (due_study / study)
    return `
      <g class="crt-eyes-blink">
        <path d="M128 96 L144 103 L128 110" fill="none" stroke="#FFBE55" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
        <rect x="163" y="108" width="18" height="4.5" rx="2" fill="#FFBE55" class="crt-cursor-blink" />
      </g>
      <path d="M146 122 Q157 128 168 122" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
      <rect x="120" y="114" width="9" height="4" rx="2" fill="#E46032" opacity="0.55" />
      <rect x="184" y="114" width="9" height="4" rx="2" fill="#E46032" opacity="0.55" />
    `;
  }


  const api = { renderScreenFace };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PolyKitKipScreenFace = api;
})(typeof window !== 'undefined' ? window : globalThis);
