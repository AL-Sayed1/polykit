'use strict';

// Structural dedup helpers for study cards. Moved verbatim from studyDeckStore.js (Stage R4, move only).
// New question types extend cardFingerprint/cardHasAnswerKey here instead of growing studyDeckStore.js.
function normalizePromptForFp(text) {
  const words = String(text || '')
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/^(?:question|q)\s*\d+\s*[:.)-]?\s*/i, '')
    .replace(/[^\p{L}\p{N}\p{M}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // Only signs, such as "≤": they are what tells such prompts apart.
  return words || String(text || '').trim();
}

function cardFingerprint(card) {
  const core = normalizePromptForFp(card.prompt || card.template);
  const typeFam = card.type === 'truefalse' ? 'tf' : String(card.type || 'flashcard');
  if (String(card.type || '').includes(':')) return `${typeFam}::${core}::${card.source?.matchKey || JSON.stringify(card.data || {})}`;
  const isGenericPrompt =
    core.length < 24 ||
    /^(?:match|choose|select|fill in|identify|complete|which of|what is|drag|order)\b/i.test(core);

  if (isGenericPrompt) {
    if (card.type === 'match' && Array.isArray(card.pairs) && card.pairs.length) {
      const pairSig = card.pairs
        .map((p) => normalizePromptForFp(p.prompt))
        .filter(Boolean)
        .sort()
        .join('|');
      return `${typeFam}::${core}::pairs=${pairSig}`;
    }
    if (card.type === 'ordering' && Array.isArray(card.items) && card.items.length) {
      const itemSig = card.items.map((x) => normalizePromptForFp(x)).filter(Boolean).sort().join('|');
      return `${typeFam}::${core}::items=${itemSig}`;
    }
    if ((card.type === 'ddimageortext' || card.type === 'ddmarker') && card.backgroundImage) {
      return `${typeFam}::${core}::bg=${card.backgroundImage}`;
    }
    if (Array.isArray(card.options) && card.options.length) {
      const optSig = card.options
        .map((o) => normalizePromptForFp(o))
        .filter(Boolean)
        .sort()
        .join('|');
      return `${typeFam}::${core}::opts=${optSig}`;
    }
  }
  return `${typeFam}::${core}`;
}

function cardHasAnswerKey(c) {
  return Boolean(
    String(c.answerText || '').trim() ||
      (c.correctIndices || []).length ||
      (c.pairs || []).some((p) => String(p.match || '').trim()) ||
      (c.acceptedAnswers || []).length ||
      c.numericAnswer !== null && c.numericAnswer !== undefined ||
      (c.blanks || []).some((b) => String(b.answer || '').trim()) ||
      (c.gaps || []).some((g) => String(g.answer || '').trim()) ||
      (c.dropzones || []).some((z) => z.correctItemId || z.markerId)
  );
}

const isEmpty = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);

/**
 * An addon card seen again (a later quiz review may show more): empty fields of `data` are filled, and lists of
 * objects with an `id` gain the items they do not have yet. What the card already says is never replaced.
 */
function mergeAddonData(existing, incoming) {
  if (existing.type !== incoming.type || !String(existing.type).includes(':')) return false;
  let changed = false;
  if (!existing.answerText && incoming.answerText) {
    existing.answerText = incoming.answerText;
    changed = true;
  }
  const data = { ...(existing.data || {}) };
  for (const [key, value] of Object.entries(incoming.data || {})) {
    if (isEmpty(value)) continue;
    if (isEmpty(data[key])) {
      data[key] = value;
      changed = true;
    } else if (Array.isArray(value) && Array.isArray(data[key])) {
      const have = new Set(data[key].map((item) => item?.id));
      const more = value.filter((item) => item?.id && !have.has(item.id));
      if (more.length) {
        data[key] = [...data[key], ...more];
        changed = true;
      }
    }
  }
  if (changed) existing.data = data;
  return changed;
}

function mergeIntoExistingCard(existing, incoming) {
  let enriched = false;
  if (!existing.promptHtml && incoming.promptHtml) {
    existing.promptHtml = incoming.promptHtml;
    enriched = true;
  }
  if (!existing.templateHtml && incoming.templateHtml) {
    existing.templateHtml = incoming.templateHtml;
    enriched = true;
  }
  if (!existing.promptImage && incoming.promptImage) {
    existing.promptImage = incoming.promptImage;
    if (incoming.promptImageAlt) existing.promptImageAlt = incoming.promptImageAlt;
    enriched = true;
  }
  if (!existing.answerImage && incoming.answerImage) {
    existing.answerImage = incoming.answerImage;
    if (incoming.answerImageAlt) existing.answerImageAlt = incoming.answerImageAlt;
    enriched = true;
  }
  if (!existing.backgroundImage && incoming.backgroundImage) {
    existing.backgroundImage = incoming.backgroundImage;
    if (incoming.backgroundWidth) existing.backgroundWidth = incoming.backgroundWidth;
    if (incoming.backgroundHeight) existing.backgroundHeight = incoming.backgroundHeight;
    enriched = true;
  }
  if (Array.isArray(incoming.dragItems) && incoming.dragItems.length) {
    if (!Array.isArray(existing.dragItems) || !existing.dragItems.length) {
      existing.dragItems = incoming.dragItems;
      enriched = true;
    } else if (existing.dragItems.some((d, i) => !d.image && incoming.dragItems[i]?.image)) {
      existing.dragItems = existing.dragItems.map((d, i) => ({
        ...d,
        ...(!d.image && incoming.dragItems[i]?.image ? { image: incoming.dragItems[i].image } : {}),
      }));
      enriched = true;
    }
  }
  if (Array.isArray(incoming.markers) && incoming.markers.length && (!Array.isArray(existing.markers) || !existing.markers.length)) {
    existing.markers = incoming.markers;
    enriched = true;
  }
  if (!cardHasAnswerKey(existing) && cardHasAnswerKey(incoming)) {
    existing.answerText = incoming.answerText || existing.answerText;
    if (incoming.options?.length) existing.options = incoming.options;
    if (incoming.correctIndices?.length) existing.correctIndices = incoming.correctIndices;
    if (incoming.pairs?.length) existing.pairs = incoming.pairs;
    if (incoming.acceptedAnswers?.length) existing.acceptedAnswers = incoming.acceptedAnswers;
    if (incoming.numericAnswer !== undefined && incoming.numericAnswer !== null) existing.numericAnswer = incoming.numericAnswer;
    if (incoming.tolerance !== undefined) existing.tolerance = incoming.tolerance;
    if (incoming.formula) existing.formula = incoming.formula;
    if (incoming.variables?.length) existing.variables = incoming.variables;
    if (incoming.blanks?.length) existing.blanks = incoming.blanks;
    if (incoming.gaps?.length) existing.gaps = incoming.gaps;
    if (incoming.choices?.length) existing.choices = incoming.choices;
    if (incoming.items?.length) existing.items = incoming.items;
    if (incoming.dropzones?.length) existing.dropzones = incoming.dropzones;
    if (incoming.explanation && !existing.explanation) existing.explanation = incoming.explanation;
    enriched = true;
  } else if (incoming.explanation && !existing.explanation) {
    existing.explanation = incoming.explanation;
  }
  if (mergeAddonData(existing, incoming)) enriched = true;
  if (!existing.weight && incoming.weight) {
    existing.weight = incoming.weight;
    enriched = true;
  }
  if (incoming.source && typeof incoming.source === 'object') {
    const prevAttempts = Array.isArray(existing.source?.attempts)
      ? existing.source.attempts
      : existing.source?.attemptNumber
        ? [existing.source.attemptNumber]
        : [];
    const nextAttempts = incoming.source.attemptNumber
      ? [...new Set([...prevAttempts, incoming.source.attemptNumber])]
      : prevAttempts;
    existing.source = {
      ...(existing.source || {}),
      ...incoming.source,
      attempts: nextAttempts,
    };
  }
  return enriched;
}

module.exports = { normalizePromptForFp, cardFingerprint, cardHasAnswerKey, mergeIntoExistingCard };
