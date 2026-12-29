'use strict';

// What a student types, and what PolyKit has to make of it. Today is Wednesday, May 14 2031, 10:00.
const test = require('node:test');
const assert = require('node:assert/strict');
const Words = require('../../src/renderer/taskWords');
const { parseSpotlightTaskInput } = require('../../src/renderer/spotlightParser');

const NOW = new Date(2031, 4, 14, 10, 0);
const COURSES = [
  { shortname: 'IT6011', fullname: 'Network Security' },
  { shortname: 'IT6012', fullname: 'Database Systems' },
  { shortname: 'EN5010', fullname: 'Academic Writing' },
];
const read = (text, options = {}) => Words.parse(text, { courses: COURSES, now: NOW, ...options });
const [THU, FRI, SUN, MON, TUE] = ['2031-05-15', '2031-05-16', '2031-05-18', '2031-05-19', '2031-05-20'];

// [typed, exam?, title, course, date, time]; what is left out is not checked
const EXAMS = [
  ['it6011 test', 'IT6011 test', 'IT6011'],
  ['test it6011', 'Test IT6011', 'IT6011'],
  ['it6011 test friday 10am', 'IT6011 test', 'IT6011', FRI, '10:00'],
  ['IT 6011 test sunday', 'IT6011 test', 'IT6011', SUN],
  ['it-6011 test sunday', 'IT6011 test', 'IT6011', SUN],
  ['it6011 exam', 'IT6011 exam', 'IT6011'],
  ['it6011 midterm monday 9', 'IT6011 midterm', 'IT6011', MON, '09:00'],
  ['it6011 mid monday', 'IT6011 mid', 'IT6011', MON],
  ['mid-term en5010 tuesday 1pm', 'Mid-term EN5010', 'EN5010', TUE, '13:00'],
  ['mid term it6012', 'Mid term IT6012', 'IT6012'],
  ['it6012 final', 'IT6012 final', 'IT6012'],
  ['final it6012 sunday 8:30', 'Final IT6012', 'IT6012', SUN, '08:30'],
  ['final exam it6012', 'Final exam IT6012', 'IT6012'],
  ['it6012 finals', 'IT6012 finals', 'IT6012'],
  ['it6011 test 2', 'IT6011 test 2', 'IT6011'],
  ['test 2 it6011 thursday', 'Test 2 IT6011', 'IT6011', THU],
  ['it6011 lab test', 'IT6011 lab test', 'IT6011'],
  ['it6012 practical exam', 'IT6012 practical exam', 'IT6012'],
  ['oral exam en5010', 'Oral exam EN5010', 'EN5010'],
  ['database test', 'Database test', 'IT6012'],
  ['database final sunday', 'Database final', 'IT6012', SUN],
  ['database exam in room 19.201', 'Database exam in room 19.201'],
  ['network security test on chapter 3', 'Network security test on chapter 3', 'IT6011'],
  ['networking final exam next sunday at 4 pm', 'Networking final exam', undefined, SUN, '16:00'],
  ['math test tomorrow', 'Math test', '', THU],
  ['math test', 'Math test', ''],
  ['physics exam', 'Physics exam', ''],
  ['english test monday 11', 'English test', '', MON, '11:00'],
  ['exam', 'Exam', ''],
  ['exam tomorrow', 'Exam', '', THU],
  ['test tomorrow', 'Test', '', THU],
  ['test on chapter 4 friday', 'Test on chapter 4', '', FRI],
  ['midterm', 'Midterm', ''],
  ['java midterm', 'Java midterm', ''],
  ['calculus 2 final', 'Calculus 2 final', ''],
  ['mock exam sunday', 'Mock exam', '', SUN],
  ['take the statistics exam', 'Take the statistics exam', ''],
  ['retake it6011 exam', 'Retake IT6011 exam', 'IT6011'],
  ['exam week 12 it6011', 'Exam week 12', 'IT6011'],
  ['viva for my project', 'Viva for my project', ''],
  ['cisco exam part 2', 'Cisco exam part 2', ''],
  ['exam: routing and switching', 'Exam: routing and switching', ''],
  ['stats exam thursday 8am hall b', 'Stats exam hall b', '', THU, '08:00'],
  ['IT6011 Exam 1 - Sunday 18 May 9:00 AM', 'IT6011 Exam 1', 'IT6011', SUN, '09:00'],
  ['it6012 final monday 9-11', 'IT6012 final 9-11', 'IT6012', MON, '09:00'],
  ['open book exam en5010', 'Open book exam', 'EN5010'],
  ['ielts exam 3 june', 'Ielts exam', '', '2031-06-03'],
];

const TASKS = [
  ['it6011 test the login page', 'Test the login page', 'IT6011'],
  ['study for it6011 test', 'Study for IT6011 test', 'IT6011'],
  ['study for the it6011 test friday', 'Study for the IT6011 test', 'IT6011', FRI],
  ['revise it6011 exam topics', 'Revise IT6011 exam topics', 'IT6011'],
  ['revise for database midterm', 'Revise for database midterm', 'IT6012'],
  ['prepare for finals', 'Prepare for finals', ''],
  ['practice exam it6011', 'Practice exam IT6011', 'IT6011'],
  ['final report sunday', 'Final report', '', SUN],
  ['it6012 final report sunday', 'IT6012 final report', 'IT6012', SUN],
  ['final project', 'Final project', ''],
  ['it6011 final project', 'IT6011 final project', 'IT6011'],
  ['final draft', 'Final draft', ''],
  ['final draft en5010 monday', 'Final draft EN5010', 'EN5010', MON],
  ['final presentation it6011', 'Final presentation IT6011', 'IT6011'],
  ['final version of the poster', 'Final version of the poster', ''],
  ['final submission it6012 friday 23:59', 'Final submission IT6012', 'IT6012', FRI, '23:59'],
  ['final quiz it6011', 'Final quiz IT6011', 'IT6011'],
  ['finals week shopping', 'Finals week shopping', ''],
  ['finals week snacks', 'Finals week snacks', ''],
  ['quiz', 'Quiz', ''],
  ['it6011 quiz', 'IT6011 quiz', 'IT6011'],
  ['it6011 quiz 4 tomorrow 8pm', 'IT6011 quiz 4', 'IT6011', THU, '20:00'],
  ['database quiz thursday', 'Database quiz', 'IT6012', THU],
  ['midterm project it6011', 'Midterm project IT6011', 'IT6011'],
  ['midterm break trip', 'Midterm break trip', ''],
  ['check midterm grades', 'Check midterm grades', ''],
  ['midterm results', 'Midterm results', ''],
  ['print exam timetable', 'Print exam timetable', ''],
  ['exam timetable', 'Exam timetable', ''],
  ['exam prep it6011', 'Exam prep IT6011', 'IT6011'],
  ['past exam papers', 'Past exam papers', ''],
  ['solve past exam', 'Solve past exam', ''],
  ['register for the exam', 'Register for the exam', ''],
  ['pay exam fee', 'Pay exam fee', ''],
  ['ask dr sara about the exam', 'Ask dr sara about the exam', ''],
  ['party after exams', 'Party after exams', ''],
  ['sleep early before the test', 'Sleep early before the test', ''],
  ['when is the it6011 exam', 'When is the IT6011 exam', 'IT6011'],
  ['write unit tests', 'Write unit tests', ''],
  ['run the tests', 'Run the tests', ''],
  ['unit test for the parser', 'Unit test for the parser', ''],
  ['test the app on my phone', 'Test the app on my phone', ''],
  ['test database connection', 'Test database connection', 'IT6012'],
  ['test cases for it6012 project', 'Test cases for IT6012 project', 'IT6012'],
  ['test', 'Test', ''],
  ['driving test sunday 10am', 'Driving test', '', SUN, '10:00'],
  ['blood test tomorrow morning', 'Blood test', '', THU, '09:00'],
  ['watch the champions league final', 'Watch the champions league final', ''],
  ['world cup final sunday', 'World cup final', '', SUN],
  ['finalize database lab report', 'Finalize database lab report', 'IT6012'],
  ['contest registration', 'Contest registration', ''],
  ['latest notes', 'Latest notes', ''],
  ['example questions chapter 3', 'Example questions chapter 3', ''],
  ['lab report friday 5pm', 'Lab report', '', FRI, '17:00'],
  ['it6011 lab 5 friday 5', 'IT6011 lab 5', 'IT6011', FRI, '17:00'],
  ['lab 5', 'Lab 5', ''],
  ['presentation en5010 monday 9', 'Presentation EN5010', 'EN5010', MON, '09:00'],
  ['presentation monday at 9 en5010', 'Presentation EN5010', 'EN5010', MON, '09:00'],
  ['meet the group sunday 12', 'Meet the group', '', SUN, '12:00'],
  ['call the bank at 4', 'Call the bank', '', '2031-05-14', '16:00'],
  ['do 5 questions monday', 'Do 5 questions', '', MON],
  ['read chapter 9 sunday', 'Read chapter 9', '', SUN],
  ['monday 9 questions of maths', '9 questions of maths', '', MON],
  ['meet at 5 different places', 'Meet at 5 different places', '', ''],
  ['essay 1.30pm sunday', 'Essay', '', SUN, '13:30'],
  ['book flight for 2 people friday', 'Book flight for 2 people', '', FRI],
  ['submit it6012 assignment sunday midnight', 'Submit IT6012 assignment', 'IT6012', SUN, '23:59'],
  ['assignment 2 it6012 tuesday', 'Assignment 2 IT6012', 'IT6012', TUE],
  ['return library books', 'Return library books', ''],
  ['exam inspection request', 'Exam inspection request', ''],
  ['submit final by friday 11pm', 'Submit final', '', FRI, '23:00'],
];

const wrong = (phrases, isExam) => phrases.flatMap(([typed, title, course, date, time]) => {
  const t = read(typed);
  const got = [t.isExam, t.title, course === undefined ? undefined : t.courseCode, date === undefined ? undefined : t.dueDate, time === undefined ? undefined : t.dueTime];
  const want = [isExam, title, course, date, time];
  return JSON.stringify(got) === JSON.stringify(want) ? [] : [{ typed, got, want }];
});

test('exams a student types are read as exams, with a name that still says which', () => {
  assert.ok(EXAMS.length + TASKS.length >= 100);
  assert.deepEqual(wrong(EXAMS, true), []);
});

test('what only mentions an exam, a test or something final stays a task', () => {
  assert.deepEqual(wrong(TASKS, false), []);
});

test('a title in any language stays whole, with its course found', () => {
  const lines = [
    ['اختبار it6011 الفصل ٣', 'IT6011'], ['مراجعة قواعد البيانات', ''], ['экзамен IT6012 в понедельник', 'IT6012'], ['作业 it6011 第3章', 'IT6011'],
    ['Übungsblatt 4 abgeben', ''], ['réviser les réseaux', ''], ['ödev teslimi', ''], ['गृहकार्य 2', ''],
  ];
  for (const [typed, course] of lines) {
    const t = read(typed);
    assert.deepEqual([t.title, t.courseCode, t.dueDate, t.dueTime, t.isExam], [typed.charAt(0).toUpperCase() + typed.slice(1), course, '', '', false]);
  }
  const dated = read('اختبار it6011 friday 10am');
  assert.deepEqual([dated.title, dated.dueDate, dated.dueTime], ['اختبار it6011', FRI, '10:00']);
});

test('no word is ever lost: what was read wrong goes back into the title', () => {
  assert.deepEqual([read('it6011 test', { skip: ['exam'] }).isExam, read('it6011 test', { skip: ['exam'] }).title], [false, 'IT6011 test']);
  const plain = read('may the 4th party friday 5pm', { skip: ['due'] });
  assert.deepEqual([plain.title, plain.dueDate, plain.dueTime], ['May the 4th party friday 5pm', '', '']);
  assert.deepEqual([read('database reading', { skip: ['course'] }).courseCode, read('it6011 test', { skip: ['course'] }).title], ['', 'It6011 test']);
  assert.equal(read('urgent care visit', { skip: ['priority'] }).title, 'Urgent care visit');
  assert.equal(read('essay, do friday', { skip: ['plan'] }).title.includes('do'), true);
  // every word of a line is in the title or in what was understood
  const known = /^(?:-|on|at|by|due|before|for|of|in|the|this|next|friday|sunday|monday|tuesday|thursday|tomorrow|morning|midnight|today|may|june|18|\d{1,2}(?:[:.]\d\d)?(?:am|pm)?|am|pm|it|it-?\d{4}|en\d{4}|\d{4})$/i;
  for (const [typed] of [...EXAMS, ...TASKS]) {
    const title = read(typed).title.toLowerCase();
    for (const word of typed.toLowerCase().split(/[\s,]+/)) assert.ok(title.includes(word) || known.test(word), `"${word}" of "${typed}" went missing: "${title}"`);
  }
});

test('Spotlight\'s +exam is always an exam, and +task reads like every other line', () => {
  assert.equal(parseSpotlightTaskInput('it6011 quiz', { courses: COURSES, now: NOW, forceExam: true }).isExam, true);
  const [a, b] = [parseSpotlightTaskInput('it6011 test friday 10am', { courses: COURSES, now: NOW }), read('it6011 test friday 10am')];
  assert.deepEqual([a.title, a.isExam, a.dueDate, a.dueTime], [b.title, b.isExam, b.dueDate, b.dueTime]);
});
