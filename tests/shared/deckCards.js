'use strict';

// One synthetic card of every question type, for the deck PDF tests.
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const CARDS = {
  flashcard: { prompt: 'Name the transport layer', answer_text: 'SECRET-flash' },
  mcq: { prompt: 'Pick one', options: ['alpha', 'beta'], correct_indices: [1] },
  truefalse: { prompt: 'Sky is blue', answer_text: 'True' },
  shortanswer: { prompt: 'Port of HTTPS?', accepted_answers: ['SECRET-short'] },
  numerical: { prompt: 'Value?', numeric_answer: 4321, unit: 'ms' },
  calculated: { prompt: 'Add {a} and {b}', formula: '{a} + {b}', variables: [{ name: 'a', min: 2, max: 4 }, { name: 'b', min: 10, max: 20 }] },
  match: { prompt: 'Match', pairs: [{ prompt: 'HTTP', match: '80' }, { prompt: 'SSH', match: '22' }, { prompt: 'DNS', match: '53' }] },
  cloze: { template: 'A {{1}} has layers.', blanks: [{ index: 1, answer: 'SECRET-blank' }] },
  gapselect: { template: 'TCP is {{1}}.', gaps: [{ index: 1, answer: 'reliable' }], choices: ['reliable', 'lossy'] },
  ddwtos: { template: 'UDP is {{1}}.', gaps: [{ index: 1, answer: 'lossy' }], choices: ['reliable', 'lossy'] },
  ordering: { prompt: 'Order', items: ['first', 'second', 'third'] },
  ddimageortext: {
    prompt: 'Label',
    background_image: PIXEL,
    drag_items: [{ id: 'i1', text: 'Router' }],
    dropzones: [{ x: 20, y: 30, correct_item_id: 'i1' }],
  },
  ddmarker: { prompt: 'Mark', background_image: PIXEL, markers: [{ id: 'm1', label: 'Hub' }], dropzones: [{ x: 70, y: 60, marker_id: 'm1' }] },
  essay: { prompt: 'Discuss', answer_text: 'SECRET-essay' },
  coderunner: {
    prompt: 'Write double()',
    language: 'python3',
    answer_preload: 'def double(n):\n    pass',
    sample_answer: 'def double(n):\n    return n * 2  # SECRET-code',
    test_cases: [{ code: 'print(double(2))', expected: '4', use_as_example: true }],
  },
};

module.exports = { CARDS, PIXEL };
