'use strict';

// One attempt at a deck's practice exam, as study_decks.json keeps it.
const crypto = require('crypto');
const { cardWeight, examMarks } = require('../../shared/questionTypes');

function makeId(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

const MAX_EXAM_HISTORY_PER_DECK = 3;

function normalizeExamAttempt(raw, deckId = '', deckTitle = '') {
  const src = raw && typeof raw === 'object' ? raw : {};
  const submittedAt = src.submittedAt ? String(src.submittedAt) : new Date().toISOString();
  const elapsedSec = Math.max(0, Math.round(Number(src.elapsedSec || 0)));
  const items = Array.isArray(src.items)
    ? src.items.map((it, idx) => {
        const snap = it?.cardSnapshot && typeof it.cardSnapshot === 'object' ? { ...it.cardSnapshot } : null;
        if (snap && '_calcInstance' in snap) delete snap._calcInstance;
        const calcInst =
          it?.calcInstance && typeof it.calcInstance === 'object'
            ? {
                vars: it.calcInstance.vars && typeof it.calcInstance.vars === 'object' ? { ...it.calcInstance.vars } : {},
                renderedPrompt: String(it.calcInstance.renderedPrompt || ''),
                expected: Number.isFinite(it.calcInstance.expected) ? it.calcInstance.expected : null,
                tolerance: Number.isFinite(Number(it.calcInstance.tolerance)) ? Math.abs(Number(it.calcInstance.tolerance)) : 0.01,
                unit: String(it.calcInstance.unit || ''),
                formula: String(it.calcInstance.formula || ''),
              }
            : null;
        return {
          cardId: String(it?.cardId || snap?.id || ''),
          origIdx: Number.isFinite(Number(it?.origIdx)) ? Number(it.origIdx) : idx,
          cardSnapshot: snap,
          userAns: it?.userAns !== undefined ? JSON.parse(JSON.stringify(it.userAns)) : null,
          selfGrade: it?.selfGrade === true ? true : it?.selfGrade === false ? false : null,
          calcInstance: calcInst,
          kind: ['correct', 'wrong', 'self', 'ungraded'].includes(it?.kind) ? it.kind : 'ungraded',
          userText: String(it?.userText || ''),
          correctText: String(it?.correctText || ''),
          weight: cardWeight(it?.weight !== undefined ? it : it?.cardSnapshot),
        };
      })
    : [];

  const totalQuestions = Math.max(items.length, Number(src.totalQuestions || 0));
  const correctCount = items.length
    ? items.filter((x) => x.kind === 'correct').length
    : Math.max(0, Number(src.correctCount || 0));
  const wrongCount = items.length
    ? items.filter((x) => x.kind === 'wrong').length
    : Math.max(0, Number(src.wrongCount || 0));
  const selfCount = items.length
    ? items.filter((x) => x.kind === 'self' || x.kind === 'ungraded').length
    : Math.max(0, Number(src.selfCount || 0));
  const gradedTotal = items.length
    ? correctCount + wrongCount
    : Math.max(0, Number(src.gradedTotal ?? correctCount + wrongCount));
  const marks = examMarks(items);
  const scorePct = marks.total > 0 ? marks.percent : Math.max(0, Math.min(100, Number(src.scorePct || 0)));
  const flaggedIds = Array.isArray(src.flaggedIds) ? src.flaggedIds.map((x) => String(x)) : [];

  return {
    id: String(src.id || makeId('exam')),
    deckId: String(src.deckId || deckId || ''),
    deckTitle: String(src.deckTitle || deckTitle || ''),
    submittedAt,
    elapsedSec,
    totalQuestions,
    correctCount,
    wrongCount,
    selfCount,
    gradedTotal,
    earnedMarks: marks.earned,
    totalMarks: marks.total,
    scorePct,
    flaggedIds,
    items,
  };
}

/** The attempts a deck keeps of these: the newest ones, newest first. */
const newestAttempts = (attempts, deck) => attempts.map((a) => normalizeExamAttempt(a, deck.id, deck.title))
  .sort((a, b) => (a.submittedAt < b.submittedAt ? 1 : -1)).slice(0, MAX_EXAM_HISTORY_PER_DECK);

module.exports = { makeId, normalizeExamAttempt, newestAttempts, MAX_EXAM_HISTORY_PER_DECK };
