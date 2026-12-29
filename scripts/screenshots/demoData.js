'use strict';

// Fictional demo data for the screenshots. capture.js points POLYKIT_DATA_DIR at a temporary folder first.
const { StudyDeckStore } = require('../../src/services/studyDeckStore');
const { CompanionStore } = require('../../src/services/companionStore');
const { DashboardLayoutStore } = require('../../src/services/dashboardLayoutStore');
const { defaultLayout } = require('../../src/shared/bentoGrid');
const { createTodoStore } = require('../../src/services/todoStore');
const { createConfigStore } = require('../../src/services/configStore');

const day = (offset) => {
  const d = new Date(Date.now() + offset * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const flash = (prompt, answer) => ({ type: 'flashcard', prompt, answer_text: answer });
const mcq = (prompt, options, correct) => ({ type: 'mcq', prompt, options, correct_indices: [correct] });

const DECKS = [
  {
    title: 'Cloud Architecture Essentials',
    courseCode: 'IT6024',
    priority: 'exam',
    cards: [
      mcq('Which scaling approach adds more machines instead of a bigger one?', ['Vertical scaling', 'Horizontal scaling', 'Cold standby'], 1),
      flash('What does a load balancer do?', 'It spreads incoming requests across healthy servers.'),
      mcq('Which storage type suits large, rarely changed media files?', ['Object storage', 'In-memory cache', 'CPU registers'], 0),
      { type: 'match', prompt: 'Match each model to what you manage', pairs: [{ prompt: 'IaaS', match: 'The operating system' }, { prompt: 'PaaS', match: 'Your application' }, { prompt: 'SaaS', match: 'Only your settings' }] },
      flash('Define availability.', 'The share of time a service is able to answer requests.'),
      { type: 'numerical', prompt: 'How many minutes of downtime does 99.9% allow in a 30-day month?', numeric_answer: 43.2, tolerance: 0.5 },
    ],
  },
  {
    title: 'Data Security: Week 1-6',
    courseCode: 'IT6030',
    cards: [
      flash('What is the principle of least privilege?', 'Give each account only the access its task needs.'),
      mcq('Which one is a symmetric cipher?', ['RSA', 'AES', 'ECDSA'], 1),
      { type: 'ordering', prompt: 'Put the incident response steps in order', items: ['Prepare', 'Detect', 'Contain', 'Recover'] },
      flash('Why salt a password hash?', 'So equal passwords do not produce equal hashes.'),
    ],
  },
  {
    title: 'Software Engineering Studio',
    courseCode: 'IT6011',
    cards: [flash('What is a definition of done?', 'The checks a piece of work must pass before it counts as finished.'), mcq('Who orders the product backlog?', ['Product owner', 'Tester', 'Any developer'], 0)],
  },
];

function seed(dataDir) {
  const decks = new StudyDeckStore({ dataDir });
  for (const spec of DECKS) {
    const deck = decks.createDeck(spec);
    deck.cards.slice(0, Math.ceil(deck.cards.length * 0.6)).forEach((card, i) => decks.reviewCard(deck.id, card.id, i % 3 ? 3 : 4));
  }

  const todos = createTodoStore({ configStore: createConfigStore({ dataDir }) });
  [
    { title: 'Finish cloud migration diagram', courseCode: 'IT6024', dueDate: day(0), dueTime: '18:00', priority: 'high' },
    { title: 'Midterm: Applied Data Security', courseCode: 'IT6030', dueDate: day(6), dueTime: '10:00', isExam: true },
    { title: 'Sprint review slides', courseCode: 'IT6011', dueDate: day(2) },
    { title: 'Read chapter 4 before workshop', courseCode: 'EN5010', dueDate: day(3), priority: 'low' },
    { title: 'Book a library study room', dueDate: day(1) },
  ].forEach((todo) => todos.createTodo(todo));

  new CompanionStore({ dataDir }).save({ level: 7, xp: 6400, celebratedLevel: 7 });

  // POLYKIT_SHOTS_LAYOUT=default shows Today as a new student gets it (the Microsoft Store pictures).
  if (process.env.POLYKIT_SHOTS_LAYOUT === 'default') return;
  // The page a new student gets, with more cards below it.
  const more = [
    ['week-ahead', 0, 16, 8, 6],
    ['pomodoro-timer', 8, 16, 4, 6],
    ['study-hub', 0, 22, 4, 8],
    ['quick-review', 4, 22, 8, 8],
  ].map(([widget, x, y, w, h]) => ({ i: widget === 'pomodoro-timer' || widget === 'study-hub' ? `${widget}-a1` : widget, widget, x, y, w, h }));
  const layout = defaultLayout();
  layout.breakpoints.lg.push(...more);
  new DashboardLayoutStore({ dataDir }).save(layout, { expectedRevision: null });
}

module.exports = { seed };
