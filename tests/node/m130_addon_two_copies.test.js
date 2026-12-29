'use strict';

// What an addon needs to keep two copies of PolyKit alike: items that keep their id, the trash, study progress,
// the Today page and the typed timetable. The contracts run against PolyKit itself and against the addon harness.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createAddonContent } = require('../../src/main/addonContent');
const { createSharedData } = require('../../src/main/sharedData');
const { todayStores } = require('../../src/services/content/today');
const { StudyDeckStore } = require('../../src/services/studyDeckStore');
const { createTodoStore } = require('../../src/services/todoStore');
const { NotebookStore } = require('../../src/services/notebookStore');
const { createNotebookCardSync } = require('../../src/services/notes/cardSync');
const { contentMembers } = require('../../ai-skill/skills/polykit-addon/scripts/lib/content');
const bento = require('../../src/shared/bentoGrid');

const code = (expected) => (err) => err.code === expected;

/** One copy of PolyKit: its stores, an addon's api and what the window is sent. */
function copy() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-copy-'));
  const sent = [];
  const win = { isDestroyed: () => false, webContents: { isDestroyed: () => false, send: (channel, payload) => sent.push({ channel, payload }) } };
  const study = new StudyDeckStore({ dataDir });
  const tasks = createTodoStore({ dataDir });
  const notebook = new NotebookStore({ dataDir });
  const cardSync = createNotebookCardSync({ notebookStore: notebook, studyDeckStore: study });
  const sharedData = createSharedData({ store: { getUserDataDir: () => dataDir } });
  const today = todayStores(dataDir);
  const content = createAddonContent({
    dataDir,
    stores: { study: () => study, tasks: () => tasks, notebook: () => notebook, cardSync: () => cardSync, today, timetable: () => sharedData },
    getMainWindow: () => win,
  });
  content.check(); // from here on
  return { api: content.apiFor('demo', []), content, sent, study, tasks, notebook, cardSync, sharedData, today };
}
const harness = () => {
  const h = { taskList: [], deckList: [], opts: {} };
  return { api: contentMembers(h, 'demo', 'main'), h };
};

const STUDIED = { due: '2026-03-10T09:10:00.000Z', stability: 0.4, difficulty: 6.4, elapsed_days: 0, scheduled_days: 0, learning_steps: 1, reps: 1, lapses: 0, state: 1, last_review: '2026-03-10T09:00:00.000Z' };

for (const [where, make] of [['PolyKit', copy], ['the harness', harness]]) {
  test(`${where}: an item keeps its id only when asked, and an id is used once`, async () => {
    const { api } = make();
    const page = { title: 'Lecture 1', markdown: 'Hello', id: 'pg_00000000000000aa', order: 'Zk' };
    assert.notEqual((await api.notes.create(page)).id, page.id, 'create makes a new id, as before');
    assert.equal((await api.notes.createAs(page.id, page)).id, page.id);
    assert.equal(api.notes.tree().find((n) => n.id === page.id).order, 'Zk');
    await assert.rejects(api.notes.createAs(page.id, page), code('ID_TAKEN'));
    await assert.rejects(api.notes.createAs(undefined, { title: 'No id' }), /Not the id/);

    const deck = { id: 'deck_aaaaaaaaaaaa', title: 'Networks', cards: [{ id: 'card_1', prompt: 'What is TCP?', answerText: 'A protocol' }] };
    assert.notEqual((await api.decks.create({ ...deck, title: 'Other' })).id, deck.id);
    const made = await api.decks.createAs(deck.id, deck);
    assert.deepEqual([made.id, made.cards[0].id], [deck.id, 'card_1']);
    await assert.rejects(api.decks.createAs(deck.id, deck), code('ID_TAKEN'));
    assert.equal((await api.cards.createAs(deck.id, 'card_2', { prompt: 'What is UDP?' })).id, 'card_2');
    assert.notEqual((await api.cards.create(deck.id, { id: 'card_3', prompt: 'What is IP?' })).id, 'card_3');
    await assert.rejects(api.cards.createAs(deck.id, 'card_2', { prompt: 'Again' }), code('ID_TAKEN'));

    const task = { id: 'todo_bbbbbbbbbbbb', title: 'Essay', completed: true, seriesId: 'series_1' };
    const kept = await api.tasks.createAs(task.id, task);
    assert.deepEqual([kept.id, kept.completed, kept.seriesId], [task.id, true, 'series_1']);
    assert.equal((await api.tasks.create({ ...task, title: 'New' })).completed, false);
    await assert.rejects(api.tasks.createAs(task.id, task), code('ID_TAKEN'));
  });

  test(`${where}: what is in the trash says so and comes back whole`, async () => {
    const { api } = make();
    const note = await api.notes.createAs('pg_00000000000000bb', { title: 'Kept', markdown: 'Text' });
    await api.notes.remove(note.id);
    await assert.rejects(api.notes.createAs(note.id, { title: 'Kept' }), (err) => err.code === 'ID_TAKEN' && err.trashed === true);
    await api.notes.restore(note.id);
    assert.equal(api.notes.read(note.id).markdown.trim(), 'Text');

    const deck = await api.decks.create({ title: 'Biology', cards: [{ prompt: 'Cell?', fsrs: STUDIED }] });
    await api.decks.remove(deck.id);
    await assert.rejects(api.decks.createAs(deck.id, { title: 'Biology' }), (err) => err.code === 'ID_TAKEN' && err.trashed === true);
    assert.equal((await api.decks.restore(deck.id)).cards.length, 1);
    assert.equal(api.progress.read(deck.id)[0].fsrs.reps, 1, 'its progress too');
  });

  test(`${where}: progress is read and set on its own`, async () => {
    const { api } = make();
    const deck = await api.decks.create({ title: 'Chemistry', cards: [{ id: 'a', prompt: 'Atom?' }, { id: 'b', prompt: 'Ion?' }] });
    assert.deepEqual(api.progress.read(deck.id).map((p) => p.fsrs), [null, null]);
    const heard = [];
    api.progress.onChange((change) => heard.push([change.entity, change.id]));

    const start = api.changes.cursor();
    const stats = { reviews: 3, easyCount: 1, lastReviewedAt: STUDIED.last_review };
    assert.deepEqual(await api.progress.write(deck.id, [{ cardId: 'a', fsrs: STUDIED, stats }]), { updated: 1 });
    const [a, b] = api.progress.read(deck.id);
    assert.deepEqual([a.fsrs, a.stats], [STUDIED, stats], 'exactly as given, learning step included');
    assert.equal(b.fsrs, null, 'the other card is untouched');
    assert.deepEqual(await api.progress.write(deck.id, [{ cardId: 'a', fsrs: STUDIED }]), { updated: 0 }, 'the same again changes nothing');
    assert.deepEqual(api.changes.since(start).changes.map((c) => c.entity), ['progress'], 'no card or deck counts as changed');
    assert.equal(api.reviews.list().length, 0, 'and no review history is made up');

    await assert.rejects(api.progress.write(deck.id, [{ cardId: 'b', fsrs: STUDIED }, { cardId: 'a', fsrs: { ...STUDIED, last_review: '2999-01-01' } }]), /in the future/);
    assert.equal(api.progress.read(deck.id)[1].fsrs, null, 'one entry that does not fit: none is written');
    await assert.rejects(api.progress.write(deck.id, [{ cardId: 'a' }]), /fsrs is required/);
    await assert.rejects(api.progress.write(deck.id, [{ cardId: 'zz', fsrs: null }]), /Card not found/);
    await api.progress.write(deck.id, [{ cardId: 'a', fsrs: null, stats: { reviews: 0, easyCount: 0, lastReviewedAt: 'last week' } }]);
    assert.equal(api.progress.read(deck.id)[0].fsrs, null);
    assert.equal(api.progress.read(deck.id)[0].stats.lastReviewedAt, null, 'not a date: left out');
  });

  test(`${where}: Today, its sticky notes and AI widgets are read and written with revisions`, async () => {
    const { api } = make();
    const first = api.today.read();
    assert.deepEqual([first.isDefault, first.revision], [true, null]);
    const layout = { version: 2, breakpoints: { lg: [{ i: 'sticky-note-1', widget: 'sticky-note', x: 0, y: 0, w: 3, h: 4 }] }, customWidgets: [] };
    await assert.rejects(api.today.write(layout, {}), /expectedRevision is required/);
    await api.today.write(layout, { expectedRevision: null });
    const saved = api.today.read();
    assert.deepEqual(saved.layout.breakpoints, layout.breakpoints);
    await assert.rejects(api.today.write(layout, { expectedRevision: null }), code('REVISION_CONFLICT'));
    await api.today.write({ ...layout, breakpoints: { lg: [] } }, { expectedRevision: saved.revision });

    assert.deepEqual(api.today.readNote('sticky-note-1'), { text: '', revision: null });
    const { revision } = await api.today.writeNote('sticky-note-1', 'Buy milk', { expectedRevision: null });
    await assert.rejects(api.today.writeNote('sticky-note-1', 'Mine', { expectedRevision: null }), code('REVISION_CONFLICT'));
    assert.deepEqual(api.today.readNote('sticky-note-1'), { text: 'Buy milk', revision });

    const pkg = { version: 1, title: 'Countdown', html: '<p>10 days</p>', scopes: ['tasks'] };
    assert.equal((await api.today.writeWidget('countdown', pkg, { expectedRevision: null })).approved, false);
    await assert.rejects(api.today.writeWidget('countdown', pkg, { expectedRevision: null }), code('REVISION_CONFLICT'));
    const [widget] = api.today.widgets();
    assert.deepEqual([widget.id, widget.package.title, widget.package.html, widget.package.scopes], ['countdown', pkg.title, pkg.html, pkg.scopes]);
    assert.equal(widget.package.approvedAt, undefined);

    const start = api.changes.cursor();
    assert.deepEqual([await api.today.removeNote('sticky-note-1'), await api.today.removeWidget('countdown')], [{ removed: 1 }, { removed: 1 }]);
    assert.deepEqual(await api.today.removeNote('sticky-note-1'), { removed: 0 });
    assert.deepEqual(api.changes.since(start).changes.map((c) => [c.entity, c.kind, c.type, c.id]), [['today', 'deleted', 'note', 'sticky-note-1'], ['today', 'deleted', 'widget', 'countdown']]);
  });

  test(`${where}: the typed timetable has a revision, and null clears it`, async () => {
    const { api } = make();
    assert.deepEqual(api.timetable.read(), { schedule: null, revision: null, shown: true });
    const schedule = { courses: [{ id: 'c1', title: 'Databases', meetings: [{ days: ['SUN'], beginTime: '0900', endTime: '1000' }] }] };
    const { revision } = await api.timetable.write(schedule, { expectedRevision: null });
    assert.equal(api.timetable.read().revision, revision);
    assert.equal(api.timetable.read().schedule.courses[0].title, 'Databases');
    await assert.rejects(api.timetable.write(schedule, { expectedRevision: null }), code('REVISION_CONFLICT'));
    await api.timetable.write(null, { expectedRevision: revision });
    assert.equal(api.timetable.read().schedule, null);
  });
}

test('a note brought over keeps its cards: they join the deck of its notebook, and leave and return with it', async () => {
  const { api, study } = copy();
  await api.decks.createAs('deck_cccccccccccc', { title: 'Networks' });
  await api.notes.createAs('nb_00000000000000cc', { kind: 'notebook', title: 'Networks' });
  await api.notes.place('nb_00000000000000cc', { deckId: 'deck_cccccccccccc', courseCode: 'IT7001' });
  await assert.rejects(api.notes.place('nb_00000000000000cc', { deckId: 'deck_none' }), /not found/);
  await api.notes.createAs('pg_00000000000000cc', { parentId: 'nb_00000000000000cc', title: 'L1', markdown: 'TCP :: A protocol ^b-abc123' });
  const node = api.notes.tree().find((n) => n.id === 'nb_00000000000000cc');
  assert.deepEqual([node.deckId, node.courseCode], ['deck_cccccccccccc', 'IT7001']);
  assert.equal(study.getDeck('deck_cccccccccccc').cards.length, 1);
  await api.notes.remove('pg_00000000000000cc');
  assert.equal(study.getDeck('deck_cccccccccccc').cards.length, 0);
  await api.notes.restore('pg_00000000000000cc');
  assert.equal(study.getDeck('deck_cccccccccccc').cards.length, 1);
});

test('the deck for cards from loose notes can be brought over, and its first card joins it', async () => {
  const { api, study } = copy();
  await api.decks.createAs('deck_dddddddddddd', { title: 'Unfiled notes', notebookKey: 'unfiled', cards: [{ id: 'own', prompt: 'Mine?' }] });
  await assert.rejects(api.decks.createAs('deck_eeeeeeeeeeee', { title: 'Another', notebookKey: 'unfiled' }), code('ID_TAKEN'));
  await api.notes.create({ title: 'Loose', markdown: 'TCP :: A protocol' });
  assert.deepEqual(study.listDecks().map((d) => d.id), ['deck_dddddddddddd']);
  assert.equal(study.getDeck('deck_dddddddddddd').cards.length, 2);
});

test('the next one of a repeating task, brought over, stays when the one before it is not done after all', async () => {
  const { api, tasks } = copy();
  const repeat = { every: 1, unit: 'week' };
  await api.tasks.createAs('todo_111111111111', { title: 'Lab', dueDate: '2027-01-05', completed: true, seriesId: 'series_1', nextId: 'todo_222222222222' });
  await api.tasks.createAs('todo_222222222222', { title: 'Lab', notes: 'Bring the form', dueDate: '2027-01-12', repeat, seriesId: 'series_1' });
  tasks.updateTodo('todo_111111111111', { completed: false });
  assert.equal(api.tasks.read('todo_222222222222').notes, 'Bring the form');
});

test('a note\'s place can be set, and two notes in the same place can still be sorted', async () => {
  const { api, notebook } = copy();
  for (const [n, order] of [['1', 'V'], ['2', 'V'], ['3', 'W']]) {
    await api.notes.createAs(`pg_000000000000000${n}`, { title: `Note ${n}`, order });
  }
  await assert.rejects(api.notes.place('pg_0000000000000001', { order: 'not a place!' }), /Invalid order/);
  await assert.rejects(api.notes.place('pg_0000000000000001', { order: 'V0' }), /Invalid order/, 'nothing could be put before it');
  notebook.moveNode({ id: 'pg_0000000000000003', beforeId: 'pg_0000000000000002' });
  const sorted = notebook.getTree().nodes.sort((a, b) => (a.order < b.order ? -1 : 1)).map((n) => n.title);
  assert.deepEqual(sorted, ['Note 1', 'Note 3', 'Note 2']);
  await api.notes.place('pg_0000000000000001', { order: 'zz' });
  assert.equal(api.notes.tree().find((n) => n.id === 'pg_0000000000000001').order, 'zz');
});

test('starting a card over is announced, though no review was made', async () => {
  const { api, study } = copy();
  const deck = await api.decks.create({ title: 'Reset', cards: [{ id: 'a', prompt: 'A?', fsrs: STUDIED }, { id: 'b', prompt: 'B?', fsrs: STUDIED }] });
  const start = api.changes.cursor();
  study.resetCardFsrs(deck.id, 'a');
  study.bulkCardAction({ action: 'reset_fsrs', items: [{ deckId: deck.id, cardId: 'b' }] });
  assert.deepEqual(api.changes.since(start).changes.map((c) => [c.entity, c.id, c.origin]), [['progress', deck.id, 'user'], ['progress', deck.id, 'user']]);
  assert.deepEqual(api.progress.read(deck.id).map((p) => p.fsrs), [null, null]);
});

test('an addon\'s timetable stays on show while the typed one changes underneath', async () => {
  const { api, sharedData } = copy();
  const typed = (title) => ({ courses: [{ id: 'c1', title, meetings: [{ days: ['SUN'], beginTime: '0900', endTime: '1000' }] }] });
  await api.timetable.write(typed('Typed'), { expectedRevision: null });
  sharedData.updateSection('schedule', typed('From the portal'), { scheduleSource: 'portal' });
  const read = api.timetable.read();
  assert.deepEqual([read.schedule.courses[0].title, read.shown], ['Typed', false]);
  await api.timetable.write(typed('Typed elsewhere'), { expectedRevision: read.revision });
  assert.equal(sharedData.readSnapshot().schedule.courses[0].title, 'From the portal');
  sharedData.clearAddonSections('portal');
  assert.equal(sharedData.readSnapshot().schedule.courses[0].title, 'Typed elsewhere');
  assert.equal(api.timetable.read().shown, true);
});

test('an open window hears what an addon changed on Today and the timetable, and not what the person did', async () => {
  const { api, content, sent, today, study } = copy();
  today().layout.save(bento.defaultLayout(), { expectedRevision: null });
  today().notes.write('sticky-note-1', 'Typed', { expectedRevision: null });
  content.check();
  assert.deepEqual(sent.filter((m) => m.channel === 'dashboard:changed'), []);
  await api.today.writeNote('sticky-note-1', 'From elsewhere', { expectedRevision: api.today.readNote('sticky-note-1').revision });
  await api.today.write({ ...bento.defaultLayout(), breakpoints: { lg: [] } }, { expectedRevision: api.today.read().revision });
  await api.timetable.write({ courses: [{ id: 'c', title: 'X', meetings: [{ days: ['MON'], beginTime: '0900', endTime: '1000' }] }] }, { expectedRevision: null });
  const deck = study.createDeck({ title: 'D', cards: [{ id: 'a', prompt: 'A?' }] });
  content.check();
  assert.deepEqual(sent.filter((m) => m.channel === 'dashboard:changed').map((m) => m.payload), [{ type: 'note', id: 'sticky-note-1' }, { type: 'layout', id: 'layout' }]);
  assert.equal(sent.filter((m) => m.channel === 'schedule:changed').length, 1);
  sent.length = 0;
  await api.progress.write(deck.id, [{ cardId: 'a', fsrs: STUDIED }]);
  content.check();
  assert.deepEqual(sent.filter((m) => m.channel === 'study:changed').length, 1);
});
