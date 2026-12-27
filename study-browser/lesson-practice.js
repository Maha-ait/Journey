const SAVED_LABS = 'study-saved-labs-v1';

function readSavedLabs() {
  try {
    const list = JSON.parse(localStorage.getItem(SAVED_LABS) || '[]');
    return Array.isArray(list) ? list.filter(item => item?.deck?.trials?.length >= (item?.deck?.practical ? 1 : 2) && Array.isArray(item.streaks)) : [];
  } catch { return []; }
}

function clearSavedLabs() {
  localStorage.removeItem(SAVED_LABS);
}

function saveLesson(record) {
  const others = readSavedLabs().filter(item => item.id !== record.id);
  localStorage.setItem(SAVED_LABS, JSON.stringify([record, ...others]));
}

// An explicit allowlist keeps captured passages, chat, drafts, URL and provider details out of storage.
function reviewDeck(lab) {
  const { title, mission, control, measurement, language, transfer, reasoning, nextTopic } = lab;
  if (lab.practical) return { practical: true, title, mission, nextTopic,
    trials: lab.trials.map(({ kind, condition, situation, hint, explanation, outcome, tool }) =>
      ({ kind, condition, situation, hint, explanation, outcome, tool })) };
  const trials = lab.trials.map(({ condition, outcome, situation, explanation, hint }) =>
    ({ condition, outcome, situation, explanation, hint }));
  return { title, mission, control, measurement, language, transfer, reasoning, nextTopic, trials };
}

function buildTiles(trial, language) {
  let text = trial.outcome;
  const graphemes = s => Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s), p => p.segment);
  let tokens = language ? graphemes(text) : text.split(/\s+/u);
  let separator = language ? '' : ' ';
  if ((!language && tokens.length < 3) || tokens.length < 2 || new Set(tokens).size === 1) {
    text = trial.explanation;
    tokens = text.split(/\s+/u);
    separator = ' ';
    if (tokens.length < 2 && language) {
      tokens = graphemes(text);
      separator = '';
    }
  }
  if (new Set(tokens).size < 2) {
    tokens = [trial.condition, trial.outcome, trial.explanation];
    separator = ' → ';
    text = tokens.join(separator);
  }
  const width = Math.ceil(tokens.length / 8);
  const pieces = [];
  for (let i = 0; i < tokens.length; i += width) pieces.push(tokens.slice(i, i + width).join(separator));
  return { pieces, separator, text };
}

function lessonPlan(lab, previous) {
  if (lab.practical) return lab.trials.map((trial, index) => ({
    kind: trial.kind, name: trial.condition, index, turns: [], misses: [], attempts: 0,
    draft: trial.tool.starter || '',
  }));
  const cards = lab.trials.map((_, i) => i);
  const start = (previous?.rounds || 0) % cards.length;
  const order = cards.slice(start).concat(cards.slice(0, start));
  if (previous) order.sort((a, b) => previous.streaks[a] - previous.streaks[b]);
  const [first, second] = order;
  return [
    { kind: 'connect', name: 'Connect', index: first },
    { kind: 'assemble', name: 'Build', index: first, ...buildTiles(lab.trials[first], lab.language) },
    { kind: 'case', name: 'Try it', index: second },
    { kind: 'memory', name: 'Recall', index: first },
    { kind: 'transfer', name: 'Apply', index: cards.length },
  ].map(step => ({ ...step, turns: [], misses: [], draft: '', attempts: 0 }));
}

function lessonResult(lab, steps, previous) {
  const missed = new Set(steps.flatMap(s => s.misses));
  const streaks = lab.trials.map((_, i) => missed.has(i) || (lab.practical&&!steps[i]?.correct) ?
    0 : Math.min(2, (previous?.streaks[i] || 0) + 1));
  const independent = streaks.filter(n => n === 2).length;
  const selfCheck = lab.practical ? steps.every(s => s.correct) : steps.at(-1).understood;
  const mastered = independent === streaks.length && Boolean(selfCheck);
  const weak = lab.trials.find((_, i) => missed.has(i));
  const recommendation = lab.practical ? (mastered ? lab.nextTopic :
    'Try “' + (weak || lab.trials[streaks.findIndex(s => s < 2)] || lab.trials[0]).condition + '” again without help.') :
    weak ? 'Practice “' + weak.condition + '” again. Explain how it differs from the other cases.' :
    !selfCheck ? 'Revisit the final case and explain why your answer would work.' :
    mastered ? lab.nextTopic : 'Try the same ideas from memory with the cues reversed.';
  return {
    id: previous?.id || crypto.randomUUID(), updated: Date.now(), rounds: (previous?.rounds || 0) + 1,
    deck: reviewDeck(lab), streaks, independent, mastered, recommendation,
  };
}

if (typeof module !== 'undefined') module.exports = { buildTiles, lessonPlan, lessonResult, reviewDeck };
