// Docs demos for the "study" pages. Built on features/help/showcase/stage.js, drawn from the app's own parts.
//
// "review-rate" (Daily Review): a flashcard flips to its answer, the pointer rates it Good, it slides away, the next
// card arrives, Space reveals it, the pointer rates it Easy, and the queue ends on "All Caught Up". Mirrors
// features/study/practice.js (renderStudyPractice, renderPracticeRatingBar) and its markup in index.html.
//
// "exam-mode" (Practice and Exam mode): a timed mock exam of four questions answered with Next, one of them wrong,
// then Finish & Submit, the checkpoint sheet, and the grade with the score counting up; the Incorrect filter then
// shows the missed question marked. Mirrors features/study/exam.js (renderExamQuestion, the confirm sheet,
// renderExamResults).
//
// Both reuse the app's own study classes (study-arena-card, study-fsrs-rate-btn, study-mcq-opt, study-exam-dot, …)
// so they look like the real thing; 70-help-show-study.css only lays them out on the stage. frame(t) is a pure
// function of t: every class, text and transform is worked out from t alone, so the player can seek anywhere.
(function attachHelpShowcase_study(pkRoot) {
  'use strict';
  const Show = pkRoot.PolyKitHelpShowcase;
  if (!Show) return;

  // ---------------------------------------------------------------- shared bits
  const CURSOR_SVG = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 2.5l15 9.2-6.6 1.4 3.9 7.3-2.6 1.3-3.8-7.4L4 18.6z"/></svg>';
  const POINTER = `<div class="pk-sds-cursor">${CURSOR_SVG}<span class="pk-sds-ring"></span></div>`;
  const cls = (el, name, on) => { if (el && el.classList.contains(name) !== Boolean(on)) el.classList.toggle(name, Boolean(on)); };
  const txt = (el, s) => { if (el && el.textContent !== s) el.textContent = s; };

  /** A point inside `el` in stage px (fx, fy are fractions of its box). Offsets ignore transforms, so this is where
   *  the element settles. Null while it is not laid out. */
  function pointIn(el, root, fx = 0.5, fy = 0.5) {
    if (!el || !el.offsetWidth) return null;
    let x = 0;
    let y = 0;
    for (let n = el; n && n !== root; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
    return { x: x + el.offsetWidth * fx, y: y + el.offsetHeight * fy };
  }

  /** pointIn for a control inside a sheet that is centred with translate(-50%, -50%): offsets ignore that shift, so
   *  take half the sheet's size back off, or the pointer lands down and to the right of the sheet. */
  function pointInSheet(el, sheet, root, fx, fy) {
    const p = pointIn(el, root, fx, fy);
    if (!p || !sheet.offsetWidth) return null;
    return { x: p.x - sheet.offsetWidth / 2, y: p.y - sheet.offsetHeight / 2 };
  }

  /** The pointer glides between `stops` ([start, point, ms]) and clicks at `clicks`; drawn from t alone. */
  function drawCursor(M, el, ring, t, stops, clicks, end) {
    let p = stops[0][1];
    for (let i = 1; i < stops.length; i++) {
      const [at, to, dur = 700] = stops[i];
      if (t >= at) p = M.mixP(p, to, M.easeInOut(M.span(t, at, at + dur)));
    }
    const since = clicks.reduce((best, c) => (t >= c && t - c < best ? t - c : best), Infinity);
    el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(${since < 110 ? 0.86 : 1})`;
    el.style.opacity = (M.clamp01(t / 300) * (1 - M.span(t, end - 500, end))).toFixed(3);
    const u = since < 420 ? since / 420 : 1;
    ring.style.opacity = (0.9 * (1 - u)).toFixed(3);
    ring.style.transform = `scale(${(0.3 + 1.1 * M.easeOut(u)).toFixed(3)})`;
  }

  /** A calm sparkle burst: dots drift out of `at` from `t0` and fade. */
  const sparkles = (n) => Array.from({ length: n }, (_, i) => `<i class="pk-sds-spark" data-k="${i % 4}"></i>`).join('');
  function drawSparkles(M, nodes, t, t0, at) {
    nodes.forEach((el, i) => {
      const a = (i / nodes.length) * Math.PI * 2 + 0.4;
      const dist = 70 + (i % 3) * 22;
      const u = M.span(t, t0 + i * 28, t0 + 950 + i * 28);
      const k = M.easeOut(u);
      el.style.opacity = u > 0 && u < 1 ? Math.sin(Math.PI * u).toFixed(3) : '0';
      el.style.transform = `translate(${(at.x + Math.cos(a) * dist * 1.5 * k).toFixed(1)}px, ${(at.y + Math.sin(a) * dist * 0.7 * k).toFixed(1)}px) scale(${(1 - 0.6 * u).toFixed(3)})`;
    });
  }

  // ================================================================ review-rate
  const CARDS = [
    {
      deck: 'IT6012 · Networks', status: 'Due Review · 3 rev',
      prompt: 'What does a router check first to pick a route?',
      answer: 'The longest prefix match in its routing table.',
      expl: 'Ties then go to administrative distance, then metric.',
      intervals: ['10m', '2d', '5d', '12d'],
    },
    {
      deck: 'IT6015 · Databases', status: 'New',
      prompt: 'Which SQL clause filters groups after GROUP BY?',
      answer: 'HAVING',
      expl: 'WHERE filters rows before grouping; HAVING filters the groups.',
      intervals: ['1m', '6m', '10m', '3d'],
    },
  ];
  const RATINGS = ['Again', 'Hard', 'Good', 'Easy'];
  const R = {
    click1: 1150, bar1: 1800, hot1: 2500, rate1: 2800, out1: 3000, count: 3250, in2: 3350,
    space: 4700, bar2: 5350, hot2: 6050, rate2: 6300, out2: 6500, done: 7050, end: 9300,
  };
  const FLIP_MS = 620;

  Show.define('review-rate', (host, ctx) => {
    const M = ctx.motion;
    const cardHtml = (c, i) => `
      <div class="study-arena-card pk-sds-card" data-card="${i}">
        <div class="pk-sds-row">
          <span class="study-type-badge">Flashcard</span>
          <span class="pill pill-accent mono">${c.deck}</span>
          <span class="pill pill-neutral mono">${c.status}</span>
          <span class="pk-sds-grow"></span>
          <span class="btn btn-ghost btn-xs">Edit</span>
        </div>
        <div class="study-prompt-text">${c.prompt}</div>
        <div class="pk-sds-flip">
          <div class="study-flashcard-box pk-sds-face is-front"><div class="pk-sds-hint">Click card or press <kbd class="kbd">Space</kbd> to show answer</div></div>
          <div class="study-flashcard-box pk-sds-face is-back"><div class="pk-sds-ans">${c.answer}</div><div class="pk-sds-expl">${c.expl}</div></div>
        </div>
      </div>`;
    host.classList.add('pk-sds', 'pk-sds-rr');
    host.innerHTML = `
      <div class="pk-sds-app">
        <div class="card pk-sds-head">
          <div class="pk-sds-row">
            <span class="pill pill-accent mono">ALL SUBJECTS</span>
            <span class="pill pill-neutral mono">46 cards</span>
            <span class="pill pill-neutral mono pk-sds-limits">12/20 new · 78/200 rev</span>
          </div>
          <h2 class="pk-sds-title">Daily Review — All Subjects</h2>
        </div>
        <div class="pk-sds-progress">
          <div class="study-progress-track"><div class="study-progress-fill"></div></div>
          <span class="mono pk-sds-stats">4 due · 1 new · 3 rated</span>
          <span class="mono pk-sds-count">4 / 5</span>
        </div>
        <div class="pk-sds-arena">
          ${CARDS.map(cardHtml).join('')}
          <div class="study-arena-card pk-sds-card pk-sds-done">
            <span class="pill pill-submitted mono">Daily Queue Complete</span>
            <h3>All Caught Up — 5 cards reviewed!</h3>
            <p>Every due &amp; new card in this scope has been scheduled. Switch to All Cards to keep practicing anytime.</p>
            <div class="pk-sds-row pk-sds-center">
              <span class="btn btn-primary btn-sm">Practice All Cards (46)</span>
              <span class="btn btn-sm">Refresh Due Queue</span>
              <span class="btn btn-sm">Start Exam Mode</span>
            </div>
          </div>
        </div>
        <div class="pk-sds-under">
          <div class="pk-sds-reveal"><span class="btn btn-primary btn-sm">Show Answer <span class="mono">[Space]</span></span></div>
          <div class="study-fsrs-rating-bar pk-sds-rates">
            ${RATINGS.map((r, i) => `<span class="study-fsrs-rate-btn${i === 2 ? ' is-suggested' : ''}" data-rating="${i + 1}"><b>${r} <span class="mono">[${i + 1}]</span></b><span class="mono pk-sds-ivl"></span></span>`).join('')}
          </div>
        </div>
        <div class="study-fsrs-key-hints pk-sds-hints">
          <span><kbd class="kbd pk-sds-space">Space</kbd> Reveal / Check</span>
          <span><kbd class="kbd">1</kbd> Again</span><span><kbd class="kbd">2</kbd> Hard</span>
          <span><kbd class="kbd">3</kbd> Good</span><span><kbd class="kbd">4</kbd> Easy</span>
        </div>
      </div>
      <div class="pk-sds-keycap"><kbd class="kbd">Space</kbd></div>
      <div class="pk-sds-float"></div>
      ${sparkles(12)}
      ${POINTER}`;

    const $ = (s) => host.querySelector(s);
    const cards = [...host.querySelectorAll('.pk-sds-card[data-card]')];
    const done = $('.pk-sds-done');
    const rates = $('.pk-sds-rates');
    const rateBtns = [...rates.children];
    const ivls = [...host.querySelectorAll('.pk-sds-ivl')];
    const reveal = $('.pk-sds-reveal');
    const hints = $('.pk-sds-hints');
    const spaceKbd = $('.pk-sds-space');
    const keycap = $('.pk-sds-keycap');
    const floatEl = $('.pk-sds-float');
    const fill = $('.study-progress-fill');
    const count = $('.pk-sds-count');
    const stats = $('.pk-sds-stats');
    const limits = $('.pk-sds-limits');
    const sparks = [...host.querySelectorAll('.pk-sds-spark')];
    const cursor = $('.pk-sds-cursor');
    const ring = $('.pk-sds-ring');

    let spots = null;
    function measure() {
      if (spots) return spots;
      const flip = pointIn(cards[0].querySelector('.pk-sds-flip'), host);
      const good = pointIn(rateBtns[2], host);
      const easy = pointIn(rateBtns[3], host);
      const title = pointIn(done.querySelector('h3'), host);
      const keyAt = pointIn(rates, host);
      if (!flip || !good || !easy || !title || !keyAt) return { flip: { x: 360, y: 270 }, good: { x: 446, y: 372 }, easy: { x: 610, y: 372 }, title: { x: 360, y: 230 }, keyAt: { x: 360, y: 372 } };
      spots = { flip, good, easy, title, keyAt };
      return spots;
    }

    function flipCard(card, t, at) {
      const u = M.easeInOut(M.span(t, at, at + FLIP_MS));
      const a = 180 * u;
      const s = (1 + 0.04 * Math.sin(Math.PI * u)).toFixed(4);
      card.querySelector('.is-front').style.transform = `rotateX(${(-a).toFixed(2)}deg) scale(${s})`;
      card.querySelector('.is-back').style.transform = `rotateX(${(180 - a).toFixed(2)}deg) scale(${s})`;
    }

    function slide(el, t, inAt, outAt) {
      let x = 0;
      let rot = 0;
      let op = 1;
      if (inAt != null) {
        const s = M.spring(Math.max(0, t - inAt), { stiffness: 170, damping: 17 });
        x = 280 * (1 - s);
        op = M.span(t, inAt, inAt + 260);
      }
      if (outAt != null && t >= outAt) {
        // Gone (faded) before the next card arrives, so the two never overlap.
        const u = M.easeIn(M.span(t, outAt, outAt + 440));
        x = -300 * u;
        rot = -5 * u;
        op = 1 - M.span(t, outAt + 60, outAt + 320);
      }
      el.style.opacity = op.toFixed(3);
      el.style.transform = `translateX(${x.toFixed(1)}px) rotate(${rot.toFixed(2)}deg)`;
    }

    function frame(t) {
      const S = measure();
      const second = t >= R.count;

      // Cards: the first slides away, the second arrives, then the finished card
      slide(cards[0], t, null, R.out1);
      slide(cards[1], t, R.in2, R.out2);
      flipCard(cards[0], t, R.click1);
      flipCard(cards[1], t, R.space);
      const ds = M.spring(Math.max(0, t - R.done), { stiffness: 190, damping: 13 });
      done.style.opacity = M.span(t, R.done, R.done + 220).toFixed(3);
      done.style.transform = `translateY(${(18 * (1 - ds)).toFixed(1)}px) scale(${(0.94 + 0.06 * ds).toFixed(4)})`;
      drawSparkles(M, sparks, t, R.done + 260, S.title);

      // Show Answer, then the rating bar with the next interval on each button
      const c = second ? CARDS[1] : CARDS[0];
      ivls.forEach((el, i) => txt(el, c.intervals[i]));
      cls(reveal, 'is-on', t < R.click1 || (t >= R.in2 + 250 && t < R.space));
      const barAt = t >= R.bar2 ? R.bar2 : R.bar1;
      const rateAt = t >= R.bar2 ? R.rate2 : R.rate1;
      if (t >= barAt && t < rateAt + 160) {
        const s = M.spring(t - barAt, { stiffness: 220, damping: 16 });
        rates.style.opacity = M.span(t, barAt, barAt + 180).toFixed(3);
        rates.style.transform = `translateY(${(14 * (1 - s)).toFixed(1)}px)`;
      } else {
        rates.style.opacity = '0';
        rates.style.transform = 'translateY(14px)';
      }
      rateBtns.forEach((b, i) => {
        cls(b, 'is-hot', (i === 2 && t >= R.hot1 && t < R.rate1 + 160) || (i === 3 && t >= R.hot2 && t < R.rate2 + 160));
        cls(b, 'is-pressed', (i === 2 && t >= R.rate1 && t < R.rate1 + 130) || (i === 3 && t >= R.rate2 && t < R.rate2 + 130));
      });

      // "See again in …" rises from the rated button
      const late = t >= R.rate2;
      // It rises and fades before the next card (or the finished panel) arrives.
      const fu = M.span(t, (late ? R.rate2 : R.rate1) + 60, (late ? R.rate2 : R.rate1) + 760);
      if (t >= R.rate1 + 60 && fu < 1) {
        const from = late ? S.easy : S.good;
        txt(floatEl, `See again in ${late ? CARDS[1].intervals[3] : CARDS[0].intervals[2]}`);
        floatEl.style.opacity = (M.span(fu, 0, 0.12) * (1 - M.span(fu, 0.4, 0.75))).toFixed(3);
        floatEl.style.transform = `translate(${from.x.toFixed(1)}px, ${(from.y - 48 - 30 * M.easeOut(fu)).toFixed(1)}px)`;
      } else floatEl.style.opacity = '0';
      cls(floatEl, 'is-easy', late);

      // Space reveals the second card
      const k = t - (R.space - 260);
      if (k >= 0 && k < 1000) {
        const s = M.spring(k, { stiffness: 260, damping: 14 });
        keycap.style.opacity = (1 - M.span(k, 700, 1000)).toFixed(3);
        keycap.style.transform = `translate(${S.keyAt.x.toFixed(1)}px, ${S.keyAt.y.toFixed(1)}px) scale(${(0.6 + 0.4 * s).toFixed(3)})`;
      } else keycap.style.opacity = '0';
      cls(keycap, 'is-down', t >= R.space - 60 && t < R.space + 160);
      cls(spaceKbd, 'is-down', t >= R.space - 60 && t < R.space + 200);
      hints.style.opacity = (1 - M.span(t, R.done - 200, R.done + 100)).toFixed(3);

      // Progress, counts and the daily budget pill
      fill.style.width = `${M.lerp(80, 100, M.easeOut(M.span(t, R.count, R.count + 500))).toFixed(2)}%`;
      cls(fill, 'is-glow', t >= R.done);
      txt(count, second ? '5 / 5' : '4 / 5');
      const bump = t >= R.count && t < R.count + 600 ? M.spring(t - R.count, { stiffness: 300, damping: 10 }) : 1;
      count.style.transform = `scale(${(1 + 0.3 * (1 - bump)).toFixed(3)})`;
      const rated = 3 + (t >= R.rate1 + 150 ? 1 : 0) + (t >= R.rate2 + 150 ? 1 : 0);
      txt(stats, `4 due · 1 new · ${rated} rated`);
      txt(limits, `${t >= R.rate2 + 150 ? 13 : 12}/20 new · ${75 + rated}/200 rev`);
      cls(limits, 'is-bump', (t >= R.rate1 + 150 && t < R.rate1 + 650) || (t >= R.rate2 + 150 && t < R.rate2 + 650));

      drawCursor(M, cursor, ring, t, [
        [0, { x: 640, y: 440 }],
        [300, { x: S.flip.x + 40, y: S.flip.y + 6 }, 800],
        [1800, { x: S.good.x + 34, y: S.good.y + 10 }, 700],
        [3050, { x: 668, y: 250 }, 900],
        [5350, { x: S.easy.x + 34, y: S.easy.y + 10 }, 700],
        [7300, { x: 600, y: 410 }, 1200],
      ], [R.click1, R.rate1, R.rate2], R.end);
    }

    return {
      duration: R.end,
      poster: R.rate1 - 120, // the answer showing, Good about to be pressed
      frame,
      reset() { spots = null; },
    };
  });

  // ================================================================ exam-mode
  const QS = [
    { type: 'MCQ', prompt: 'Which OSI layer does a switch work at?', opts: ['Physical', 'Data link', 'Network', 'Transport'], pick: 1 },
    { type: 'True / False', prompt: 'A /26 subnet has 64 usable host addresses.', opts: ['True', 'False'], pick: 0 },
    { type: 'Short answer', prompt: 'Which protocol gives a host its IP address automatically?', typed: 'DHCP', pick: 0 },
    { type: 'Numerical', prompt: 'How many usable host addresses does a /27 subnet have?', typed: '30', pick: 0 },
  ];
  const E = {
    picks: [950, 2650, 4350, 6050], nexts: [1650, 3350, 5050], submit: 6850, sheet: 6900, confirm: 7750,
    results: 7950, scoreFrom: 8250, scoreTo: 9350, filter: 10200, end: 11600,
  };
  const SCORE = 75; // 3 of 4 auto-marked questions right
  const LETTER = 'B';
  const elapsedAt = (t) => 170 + Math.floor(Math.min(t, E.confirm) / 500); // fast-forwarded: 2 s a second
  const clock = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
  const spoken = (sec) => (sec % 60 ? `${Math.floor(sec / 60)}m ${sec % 60}s` : `${Math.floor(sec / 60)}m`);

  Show.define('exam-mode', (host, ctx) => {
    const M = ctx.motion;
    const letter = (i) => String.fromCharCode(65 + i);
    const qHtml = (q, i) => `
      <div class="study-arena-card pk-sds-q" data-q="${i}">
        <div class="pk-sds-row">
          <span class="study-type-badge">${q.type}</span>
          <span class="pk-sds-grow"></span>
          <span class="mono pk-sds-meta">Question ${i + 1} of ${QS.length} · Exam Mode</span>
          <span class="btn btn-xs">⚐ Flag</span>
        </div>
        <div class="study-prompt-text">${q.prompt}</div>
        <div class="pk-sds-meta">${q.typed ? (q.type === 'Numerical' ? 'Enter a number.' : 'Type your answer.') : 'Select one answer.'}</div>
        <div class="pk-sds-opts">
          ${q.typed ? '<span class="study-mcq-opt pk-sds-input" data-o="0"><span class="mono pk-sds-typed"></span><span class="pk-sds-caret"></span></span>' : q.opts.map((o, j) => `<span class="study-mcq-opt" data-o="${j}"><span class="mono pk-sds-letter">${letter(j)}.</span><span>${o}</span></span>`).join('')}
        </div>
      </div>`;
    const finalSec = elapsedAt(E.confirm);
    host.classList.add('pk-sds', 'pk-sds-ex');
    host.innerHTML = `
      <div class="pk-sds-app">
        <div class="pk-sds-row pk-sds-top">
          <span class="pill pill-accent mono">IT6012</span>
          <b>Networks Midterm</b>
          <span class="pill pill-neutral mono">38 cards</span>
          <span class="segmented"><span>Practice</span><span class="active">Exam Mode</span><span>Question Bank</span></span>
        </div>
        <div class="pk-sds-runner">
          <div class="card study-exam-bar pk-sds-bar">
            <div class="pk-sds-row">
              <span class="pill pill-accent mono pk-sds-timer">02:50</span>
              <span class="mono pk-sds-meta pk-sds-answered">0 / 4 answered</span>
            </div>
            <div class="pk-sds-row">
              <span class="pk-sds-sync"><i></i>Update review schedule</span>
              <span class="btn btn-sm">Restart Exam</span>
              <span class="btn btn-primary btn-sm pk-sds-submit">Finish &amp; Submit</span>
            </div>
          </div>
          <div class="study-exam-nav">${QS.map((_, i) => `<span class="study-exam-dot">${i + 1}</span>`).join('')}</div>
          <div class="pk-sds-qs">${QS.map(qHtml).join('')}</div>
          <div class="pk-sds-nav">
            <span class="btn btn-sm">← Previous</span>
            <span class="btn btn-primary btn-sm pk-sds-next">Next Question →</span>
          </div>
        </div>
        <div class="pk-sds-results">
          <div class="card study-exam-score-hero">
            <div class="pk-sds-scorebox">
              <div class="pk-sds-row">
                <span class="pill pill-accent mono">Latest Attempt</span>
                <span class="pill pill-neutral mono">⏱ ${spoken(finalSec)} (${clock(finalSec)})</span>
              </div>
              <h2 class="pk-sds-score"><span class="pk-sds-pct">0%</span> <span class="pk-sds-grade">(${LETTER})</span></h2>
              <div class="study-exam-breakdown-row">
                <span class="pill pill-submitted mono">✓ 3 Correct</span>
                <span class="pill pill-urgent mono">✗ 1 Incorrect</span>
                <span class="mono pk-sds-meta">4 total questions</span>
              </div>
            </div>
            <div class="pk-sds-row pk-sds-filters">
              <span class="btn btn-sm pk-sds-all">All (4)</span>
              <span class="btn btn-sm pk-sds-wrongbtn">Incorrect (1)</span>
              <span class="btn btn-sm">Practice Missed →</span>
              <span class="btn btn-primary btn-sm">Retake Exam</span>
            </div>
          </div>
          <div class="pk-sds-list">
            <div class="card study-review-card is-pass pk-sds-rv">
              <div class="pk-sds-row"><span class="study-type-badge">#1 · MCQ</span><span class="pill pill-submitted mono">✓ Correct</span></div>
              <div class="study-prompt-text">${QS[0].prompt}</div>
              <span class="study-mcq-opt is-correct"><span class="mono pk-sds-letter">B.</span><span>${QS[0].opts[1]}</span></span>
            </div>
            <div class="card study-review-card is-fail pk-sds-rv">
              <div class="pk-sds-row"><span class="study-type-badge">#2 · True / False</span><span class="pill pill-urgent mono">✗ Incorrect</span></div>
              <div class="study-prompt-text">${QS[1].prompt}</div>
              <div class="pk-sds-opts pk-sds-two">
                <span class="study-mcq-opt is-wrong pk-sds-missed"><span class="mono pk-sds-letter">A.</span><span>True</span><span class="pk-sds-tag">Your answer</span></span>
                <span class="study-mcq-opt is-correct"><span class="mono pk-sds-letter">B.</span><span>False</span></span>
              </div>
              <div class="study-review-correct-box"><div class="field-label">Correct Answer</div><div>False. A /26 has 64 addresses, and 62 of them are usable by hosts.</div></div>
            </div>
          </div>
        </div>
      </div>
      <div class="pk-sds-veil"></div>
      <div class="pk-sds-sheet">
        <div class="field-label mono pk-sds-eyebrow">FINISH &amp; SUBMIT</div>
        <h2>Finish &amp; Submit Exam?</h2>
        <div class="study-exam-confirm-stats"><span class="pill pill-submitted mono">4 / 4 Answered</span><span class="pill pill-neutral mono">⏱ ${spoken(finalSec)}</span></div>
        <p>All 4 questions are answered. Ready to grade your attempt and save it to Review History?</p>
        <div class="pk-sds-row pk-sds-end"><span class="btn btn-sm">Keep Working</span><span class="btn btn-sm btn-primary pk-sds-ok">Finish &amp; Submit</span></div>
      </div>
      ${sparkles(10)}
      ${POINTER}`;

    const $ = (s) => host.querySelector(s);
    const qEls = [...host.querySelectorAll('.pk-sds-q')];
    const dots = [...host.querySelectorAll('.study-exam-dot')];
    const runner = $('.pk-sds-runner');
    const results = $('.pk-sds-results');
    const timer = $('.pk-sds-timer');
    const answered = $('.pk-sds-answered');
    const next = $('.pk-sds-next');
    const submitBtn = $('.pk-sds-submit');
    const veil = $('.pk-sds-veil');
    const sheet = $('.pk-sds-sheet');
    const okBtn = $('.pk-sds-ok');
    const pct = $('.pk-sds-pct');
    const grade = $('.pk-sds-grade');
    const allBtn = $('.pk-sds-all');
    const wrongBtn = $('.pk-sds-wrongbtn');
    const rv = [...host.querySelectorAll('.pk-sds-rv')];
    const missed = $('.pk-sds-missed');
    const sparks = [...host.querySelectorAll('.pk-sds-spark')];
    const cursor = $('.pk-sds-cursor');
    const ring = $('.pk-sds-ring');

    let spots = null;
    function measure() {
      if (spots) return spots;
      const m = {
        opts: QS.map((q, i) => pointIn(qEls[i].querySelector(`[data-o="${q.pick}"]`), host, 0.16, 0.55)),
        next: pointIn(next, host, 0.55, 0.6),
        submit: pointIn(submitBtn, host, 0.55, 0.6),
        ok: pointInSheet(okBtn, sheet, host, 0.55, 0.6),
        wrongBtn: pointIn(wrongBtn, host, 0.55, 0.6),
        score: pointIn(pct, host),
        lift: rv[0].offsetHeight,
      };
      if (m.opts.some((p) => !p) || !m.next || !m.submit || !m.ok || !m.wrongBtn || !m.score) {
        return { opts: QS.map(() => ({ x: 120, y: 250 })), next: { x: 640, y: 410 }, submit: { x: 640, y: 40 }, ok: { x: 470, y: 290 }, wrongBtn: { x: 520, y: 60 }, score: { x: 120, y: 70 }, lift: 120 };
      }
      spots = m;
      return spots;
    }

    function frame(t) {
      const S = measure();
      const cur = E.nexts.filter((n) => t >= n + 60).length;

      // Questions slide left as Next is pressed; the next one springs in from the right
      qEls.forEach((el, i) => {
        el.querySelectorAll('.study-mcq-opt').forEach((o, j) => {
          cls(o, 'is-selected', j === QS[i].pick && t >= E.picks[i]);
          cls(o, 'is-hot', j === QS[i].pick && t >= E.picks[i] - 260 && t < E.picks[i]);
        });
        // Typed answers appear a key at a time after the click
        if (QS[i].typed) txt(el.querySelector('.pk-sds-typed'), QS[i].typed.slice(0, Math.max(0, Math.floor((t - E.picks[i]) / 110) + 1)));
        const inAt = i === 0 ? null : E.nexts[i - 1] + 60;
        const outAt = i < E.nexts.length ? E.nexts[i] + 60 : null;
        let x = 0;
        let op = 1;
        if (inAt != null) {
          x = 60 * (1 - M.spring(Math.max(0, t - inAt), { stiffness: 200, damping: 18 }));
          op = M.span(t, inAt + 140, inAt + 340);
        }
        if (outAt != null && t >= outAt) {
          // The old question is gone before the next one shows, so their options never overlap.
          const u = M.easeIn(M.span(t, outAt, outAt + 240));
          x = -70 * u;
          op = Math.min(op, 1 - M.span(t, outAt, outAt + 150));
        }
        el.style.opacity = op.toFixed(3);
        el.style.transform = `translateX(${x.toFixed(1)}px)`;
      });
      dots.forEach((d, i) => {
        cls(d, 'is-current', i === cur);
        cls(d, 'is-answered', t >= E.picks[i]);
        const pop = t >= E.picks[i] && t < E.picks[i] + 600 ? M.spring(t - E.picks[i], { stiffness: 320, damping: 11 }) : 1;
        d.style.transform = `scale(${(1 + 0.22 * (1 - pop)).toFixed(3)})`;
      });
      txt(answered, `${E.picks.filter((p) => t >= p).length} / ${QS.length} answered`);
      txt(timer, clock(elapsedAt(t)));
      txt(next, cur === QS.length - 1 ? 'Review / Submit Exam' : 'Next Question →');
      cls(next, 'is-hot', E.nexts.some((n) => t >= n - 250 && t < n + 120));
      cls(next, 'is-pressed', E.nexts.some((n) => t >= n && t < n + 120));
      cls(submitBtn, 'is-hot', t >= E.submit - 250 && t < E.submit + 140);
      cls(submitBtn, 'is-pressed', t >= E.submit && t < E.submit + 120);

      // The checkpoint sheet
      const sheetOn = t >= E.sheet && t < E.confirm + 220;
      const sOut = M.span(t, E.confirm + 40, E.confirm + 220);
      veil.style.opacity = sheetOn ? (M.span(t, E.sheet, E.sheet + 200) * (1 - sOut)).toFixed(3) : '0';
      if (sheetOn) {
        const s = M.spring(t - E.sheet, { stiffness: 260, damping: 18 });
        sheet.style.opacity = (M.span(t, E.sheet, E.sheet + 160) * (1 - sOut)).toFixed(3);
        sheet.style.transform = `translate(-50%, -50%) translateY(${(8 * (1 - s)).toFixed(1)}px) scale(${(0.96 + 0.04 * s - 0.03 * sOut).toFixed(4)})`;
      } else sheet.style.opacity = '0';
      cls(okBtn, 'is-hot', t >= E.confirm - 250 && t < E.confirm + 140);
      cls(okBtn, 'is-pressed', t >= E.confirm && t < E.confirm + 120);

      // The runner gives way to the results
      const rOut = M.span(t, E.results - 150, E.results + 100);
      runner.style.opacity = (1 - rOut).toFixed(3);
      runner.style.visibility = rOut >= 1 ? 'hidden' : '';
      results.style.visibility = t < E.results ? 'hidden' : 'visible';
      results.style.opacity = M.span(t, E.results + 90, E.results + 330).toFixed(3);
      results.style.transform = `translateY(${(22 * (1 - M.spring(Math.max(0, t - E.results), { stiffness: 170, damping: 15 }))).toFixed(1)}px)`;
      txt(pct, `${Math.round(SCORE * M.easeOut(M.span(t, E.scoreFrom, E.scoreTo)))}%`);
      const g = t >= E.scoreTo ? M.spring(t - E.scoreTo, { stiffness: 280, damping: 11 }) : 0;
      grade.style.opacity = M.clamp01(g * 2).toFixed(3);
      grade.style.transform = `scale(${(0.5 + 0.5 * g).toFixed(3)})`;
      drawSparkles(M, sparks, t, E.scoreTo + 40, { x: S.score.x + 30, y: S.score.y });

      // The Incorrect filter: #1 drops out, #2 moves up and its wrong answer is marked
      cls(allBtn, 'btn-primary', t < E.filter);
      cls(wrongBtn, 'btn-primary', t >= E.filter);
      cls(wrongBtn, 'is-hot', t >= E.filter - 250 && t < E.filter);
      cls(wrongBtn, 'is-pressed', t >= E.filter && t < E.filter + 120);
      const fu = M.easeInOut(M.span(t, E.filter + 60, E.filter + 460));
      rv[0].style.opacity = (1 - fu).toFixed(3);
      rv[0].style.transform = `scale(${(1 - 0.04 * fu).toFixed(4)})`;
      rv[1].style.transform = `translateY(${(-(S.lift + 10) * fu).toFixed(1)}px)`;
      const pulse = M.span(t, E.filter + 450, E.filter + 1650);
      cls(missed, 'is-marked', t >= E.filter + 450);
      missed.style.setProperty('--pk-sds-pulse', pulse > 0 && pulse < 1 ? Math.sin(Math.PI * pulse).toFixed(3) : '0');

      drawCursor(M, cursor, ring, t, [
        [0, { x: 600, y: 440 }],
        [200, S.opts[0], 650],
        [1050, S.next, 500],
        [1900, S.opts[1], 650],
        [2750, S.next, 500],
        [3600, S.opts[2], 650],
        [4450, S.next, 500],
        [5300, S.opts[3], 650],
        [6150, S.submit, 600],
        [7050, S.ok, 600],
        [8000, { x: 640, y: 330 }, 900],
        [9450, S.wrongBtn, 650],
        [10800, { x: 660, y: 420 }, 900],
      ], [...E.picks, ...E.nexts, E.submit, E.confirm, E.filter], E.end);
    }

    return {
      duration: E.end,
      poster: E.filter + 1100, // the grade, with the missed question marked
      frame,
      reset() { spots = null; },
    };
  });

  // ================================================================ deck-merge
  // Select two decks in the Decks sidebar, Merge, confirm the sheet, and the two rows fold into one merged deck that
  // keeps the Exam priority. Mirrors features/study/hub.js (renderStudyDeckSidebar, syncMultiDeckBar) and
  // features/study/decks.js (the merge sheet's summary and its toast), with the app's own deck-list classes.
  const DM = { select: 800, pickA: 1700, pickB: 2500, merge: 3400, sheet: 3550, confirm: 5300, fold: 5450, end: 8600 };
  const DM_DECKS = [
    { id: 'a', code: 'IT6011', prio: 'Exam · 9d', counts: [8, 3, 14], title: 'Midterm 1 Revision', tags: ['midterm'] },
    { id: 'b', code: 'IT6011', cards: 36, title: 'IT6011 Quiz Question Bank', tags: ['quiz-bank'] },
    { id: 'c', code: 'IT6012', counts: [5, 0, 9], title: 'Web Dev Lab Notes', tags: ['lab'] },
    { id: 'd', code: 'IT7001', prio: 'Maintaining', cards: 22, title: 'SQL Joins', tags: ['sql'] },
    { id: 'm', code: 'IT6011', prio: 'Exam · 9d', counts: [8, 3, 14], title: 'Midterm 1 Revision + IT6011 Quiz Question Bank', tags: ['midterm', 'quiz-bank'] },
  ];
  const DM_TITLE = 'Midterm 1 Revision + IT6011 Quiz Question Bank';

  Show.define('deck-merge', (host, ctx) => {
    const M = ctx.motion;
    const deckRow = (d) => {
      const [n = 0, l = 0, du = 0] = d.counts || [];
      const counts = d.counts
        ? `<div class="study-anki-counts">${n ? `<span class="study-cnt-pill is-new mono">${n}</span>` : ''}${l ? `<span class="study-cnt-pill is-learn mono">${l}</span>` : ''}${du ? `<span class="study-cnt-pill is-due mono">${du}</span>` : ''}</div>`
        : `<span class="mono pk-sdm-cards">${d.cards} cards</span>`;
      const prio = d.prio ? `<span class="study-prio-pill ${d.prio.startsWith('Exam') ? 'is-exam' : 'is-maintaining'} mono">${d.prio}</span>` : '';
      return `
        <div class="study-deck-row pk-sdm-row" data-dm="${d.id}">
          <div class="study-deck-item">
            <div class="study-deck-item-top">
              <div class="pk-sdm-code"><span class="mono">${d.code}</span>${prio}</div>
              <div class="study-deck-right-meta">${counts}<span class="study-deck-check-badge">✓</span></div>
            </div>
            <div class="study-deck-item-title">${d.title}</div>
          </div>
        </div>`;
    };
    host.classList.add('pk-sds', 'pk-sdm');
    host.innerHTML = `
      <div class="pk-sds-app">
        <div class="card pk-sdm-side">
          <div class="pk-sdm-head"><b>Decks</b><span class="pill pill-neutral mono pk-sdm-n">4</span></div>
          <div class="input pk-sdm-search">Search decks, course codes, or #tags...</div>
          <div class="study-deck-list-bar pk-sdm-bar"><span class="mono pk-sdm-sum">4 decks</span><span class="btn btn-ghost btn-xs pk-sdm-select">Select</span></div>
          <div class="pk-sdm-fold"><div class="study-multi-bar pk-sdm-multi">
            <div class="pk-sds-row"><span class="mono pk-sdm-count">Select decks to manage</span><span class="btn btn-ghost btn-xs">All Visible</span><span class="btn btn-ghost btn-xs">Clear</span></div>
            <div class="pk-sds-row"><span class="btn btn-primary btn-xs">Study Selected</span><span class="btn btn-xs pk-sdm-merge">Merge</span><span class="btn btn-danger btn-xs">Delete</span></div>
          </div></div>
          <div class="pk-sdm-list">${DM_DECKS.map(deckRow).join('')}</div>
        </div>
        <div class="card pk-sdm-main">
          <div class="field-label">Active Recall · Spaced Repetition</div>
          <h2>Start Studying or Build a Deck</h2>
          <p>Review flashcards, MCQs, matching pairs and short answers with spaced repetition, or simulate a timed exam.</p>
          <div class="pk-sds-row"><span class="btn btn-primary btn-sm">Start Daily Review</span><span class="btn btn-sm">New Deck</span></div>
        </div>
        <div class="pk-sdm-back"></div>
        <div class="pk-sdm-sheet">
          <div class="field-label">Combine Deck Library</div>
          <h2>Merge Selected Decks</h2>
          <div class="pk-sdm-summary">Combining 2 decks (84 cards total): Midterm 1 Revision, IT6011 Quiz Question Bank</div>
          <span class="field-label">Merged Deck Title</span><div class="input">${DM_TITLE}</div>
          <span class="field-label">Course Code</span><div class="input mono">IT6011</div>
          <div class="pk-sdm-toggle"><i></i>Delete original source decks after merging</div>
          <div class="pk-sdm-toggle"><i></i>Deduplicate overlapping questions while preserving FSRS history</div>
          <div class="pk-sdm-foot"><span class="btn btn-sm">Cancel</span><span class="btn btn-primary btn-sm pk-sdm-confirm">Merge Decks</span></div>
        </div>
        <div class="pk-sdm-toast">Merged 2 decks into "${DM_TITLE}" (78 cards)</div>
        <div class="pk-sdm-sparks">${sparkles(10)}</div>
        ${POINTER}
      </div>`;

    const $ = (sel) => host.querySelector(sel);
    const app = $('.pk-sds-app');
    const rows = Object.fromEntries(DM_DECKS.map((d) => [d.id, host.querySelector(`[data-dm="${d.id}"]`)]));
    const items = Object.fromEntries(DM_DECKS.map((d) => [d.id, rows[d.id].firstElementChild]));
    const selectBtn = $('.pk-sdm-select');
    const multi = $('.pk-sdm-multi');
    const fold = $('.pk-sdm-fold');
    const count = $('.pk-sdm-count');
    const mergeBtn = $('.pk-sdm-merge');
    const confirmBtn = $('.pk-sdm-confirm');
    const back = $('.pk-sdm-back');
    const sheet = $('.pk-sdm-sheet');
    const toast = $('.pk-sdm-toast');
    const n = $('.pk-sdm-n');
    const sum = $('.pk-sdm-sum');
    const sparkNodes = [...host.querySelectorAll('.pk-sdm-sparks .pk-sds-spark')];
    const cursor = $('.pk-sds-cursor');
    const ring = $('.pk-sds-ring');

    let spots = null;
    function layout() {
      if (spots) return spots;
      const pitch = (rows.a.offsetHeight || 54) + 6;
      // The decks are clicked after Select has opened the bar, which pushes the list down, so measure with the bar
      // open. Every row sits at the top of the list and is moved into place by a transform, so deck B is one pitch
      // below deck A.
      const was = [fold.style.height, fold.style.marginTop];
      fold.style.height = `${multi.offsetHeight || 56}px`;
      fold.style.marginTop = '0px';
      const a = pointIn(items.a, app, 0.42, 0.55);
      spots = {
        pitch,
        select: pointIn(selectBtn, app) || { x: 270, y: 96 },
        a: a || { x: 140, y: 250 },
        b: a ? { x: a.x, y: a.y + pitch } : { x: 140, y: 320 },
        merge: pointIn(mergeBtn, app) || { x: 200, y: 140 },
        confirm: pointInSheet(confirmBtn, sheet, app) || { x: 520, y: 400 },
      };
      [fold.style.height, fold.style.marginTop] = was;
      spots.rowA = pointIn(rows.a, app) || { x: 160, y: 190 }; // the sparkles come after the bar has closed again
      return spots;
    }

    function frame(t) {
      const L = layout();
      const combine = t >= DM.select && t < DM.fold;
      const picked = (t >= DM.pickA ? 1 : 0) + (t >= DM.pickB ? 1 : 0);
      selectBtn.classList.toggle('btn-primary', combine);
      selectBtn.classList.toggle('btn-ghost', !combine);
      txt(selectBtn, combine ? 'Done' : 'Select');
      cls(host, 'is-combine', combine);
      const mb = t < DM.select ? 0 : combine ? M.spring(t - DM.select, { stiffness: 230, damping: 18 }) : 1 - M.easeInOut(M.span(t, DM.fold, DM.fold + 260));
      // The bar opens in the sidebar's flow and pushes the list down, as the real one does.
      fold.style.height = `${(Math.max(0, mb) * (multi.offsetHeight || 56)).toFixed(1)}px`;
      fold.style.marginTop = `${(-8 * (1 - M.clamp01(mb))).toFixed(1)}px`;
      multi.style.opacity = M.clamp01(mb).toFixed(3);
      txt(count, picked ? `${picked} selected` : 'Select decks to manage');
      cls(mergeBtn, 'is-off', picked < 2);
      cls(items.a, 'is-combine-checked', t >= DM.pickA && t < DM.fold);
      cls(items.b, 'is-combine-checked', t >= DM.pickB && t < DM.fold);
      cls(mergeBtn, 'is-hot', t >= DM.merge - 350 && t < DM.merge + 120);
      cls(confirmBtn, 'is-hot', t >= DM.confirm - 350 && t < DM.confirm + 120);

      // The sheet springs up over a dim backdrop, then closes on Merge Decks.
      const open = t >= DM.sheet && t < DM.confirm + 200;
      const m = t < DM.sheet ? 0 : M.spring(t - DM.sheet, { stiffness: 200, damping: 17 }) * (1 - M.easeIn(M.span(t, DM.confirm + 60, DM.confirm + 260)));
      sheet.style.visibility = open ? 'visible' : 'hidden';
      sheet.style.opacity = M.clamp01(m * 1.5).toFixed(3);
      sheet.style.transform = `translate(-50%, -50%) translateY(${((1 - m) * 22).toFixed(1)}px) scale(${(0.94 + 0.06 * m).toFixed(4)})`;
      back.style.opacity = (0.45 * M.clamp01(m)).toFixed(3);

      // The fold: the second deck slides up into the first, both give way to the merged deck, and the rest close up.
      const slide = M.easeInOut(M.span(t, DM.fold, DM.fold + 420));
      const swap = M.span(t, DM.fold + 380, DM.fold + 560);
      const pop = t < DM.fold + 400 ? 0 : M.spring(t - DM.fold - 400, { stiffness: 260, damping: 13 });
      const lift = t < DM.fold + 380 ? 0 : M.spring(t - DM.fold - 380, { stiffness: 200, damping: 16 });
      const place = (el, y, s = 1, o = 1) => {
        el.style.transform = `translateY(${y.toFixed(1)}px) scale(${s.toFixed(4)})`;
        el.style.opacity = o.toFixed(3);
      };
      place(rows.a, 0, 1 - 0.03 * slide, 1 - swap);
      place(rows.b, L.pitch * (1 - slide), 1 - 0.03 * slide, 1 - swap);
      place(rows.c, L.pitch * (2 - lift), 1, 1);
      place(rows.d, L.pitch * (3 - lift), 1, 1);
      place(rows.m, 0, 0.94 + 0.06 * pop, t < DM.fold + 380 ? 0 : M.clamp01(pop * 1.4));
      items.m.style.setProperty('--glow', (M.span(t, DM.fold + 400, DM.fold + 560) * (1 - M.span(t, DM.fold + 1100, DM.fold + 1900))).toFixed(3));
      txt(n, t >= DM.fold + 400 ? '3' : '4');
      txt(sum, t >= DM.fold + 400 ? '3 decks' : '4 decks');
      drawSparkles(M, sparkNodes, t, DM.fold + 420, L.rowA);

      const ts = t < DM.fold + 500 ? 0 : M.clamp01(M.spring(t - DM.fold - 500, { stiffness: 220, damping: 18 }));
      toast.style.opacity = (ts * (1 - M.span(t, DM.end - 900, DM.end - 500))).toFixed(3);
      toast.style.transform = `translateY(${((1 - ts) * 10).toFixed(1)}px)`;

      drawCursor(M, cursor, ring, t, [
        [0, { x: 520, y: 420 }],
        [100, L.select, DM.select - 160],
        [DM.select + 300, L.a, DM.pickA - DM.select - 420],
        [DM.pickA + 250, L.b, DM.pickB - DM.pickA - 380],
        [DM.pickB + 250, L.merge, DM.merge - DM.pickB - 380],
        [DM.sheet + 500, L.confirm, DM.confirm - DM.sheet - 640],
        [DM.confirm + 500, { x: 560, y: 330 }, 1200],
      ], [DM.select, DM.pickA, DM.pickB, DM.merge, DM.confirm], DM.end);
    }

    return { duration: DM.end, poster: DM.fold + 1300, frame, reset() { spots = null; } };
  });
})(typeof window !== 'undefined' ? window : globalThis);
