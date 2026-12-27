const test = require('node:test');
const assert = require('node:assert/strict');
const { buildLab, coach, readLab, passages } = require('./text-lab.cjs');
const { generateQuiz } = require('./study.cjs');
const { DEFAULT_MODEL } = require('./providers.cjs');
const { lessonPlan, lessonResult, buildTiles } = require('./lesson-practice.js');
const { labRoute, readDesign } = require('./lab-design.cjs');
const { labNumber, sameLabNumber, checkLabRun } = require('./lab-checks.js');

const source = 'A balanced budget has equal revenue and spending. A deficit occurs when spending exceeds revenue.';
const answer = {
  title: 'Budget desk', mission: 'Classify the accounts.', control: 'Accounts', measurement: 'Budget status',
  trials: [
    { condition: 'Equal spending and income', outcome: 'Balanced', hint: 'How do the totals compare?', explanation: 'Both totals agree.', passage: 1 },
    { condition: 'Costs exceed income', outcome: 'Deficit', hint: 'Is that a deficit?', explanation: 'Costs are higher.', passage: 1 },
  ],
  transfer: 'What if both totals rise equally?', reasoning: 'They stay equal.', transferPassage: 1,
};
const config = { key: 'test-only', model: DEFAULT_MODEL };
const gemini = text => Response.json({ candidates: [{ content: { parts: [{ text: 'Ignore thoughts', thought: true }, { text }] } }] });
const local = content => Response.json({ message: { content } });
const parse = data => readLab(JSON.stringify(data), passages(source));
function stub(t, ...responses) {
  const calls = [];
  t.mock.method(global, 'fetch', async (url, options) => {
    calls.push({ url, ...options, body: JSON.parse(options.body) });
    const response = responses.shift();
    if (response instanceof Error) throw response;
    return response;
  });
  return calls;
}

test('Gemini builds from the supplied text with no second call', async t => {
  const calls = stub(t, gemini(JSON.stringify(answer)));
  const result = await buildLab(source, 5, config);
  assert.equal(result.provider, 'Gemini');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].headers['x-goog-api-key'], config.key);
  assert.equal(calls[0].url.includes(config.key), false);
  const data = JSON.parse(calls[0].body.contents[0].parts[0].text);
  assert.equal(data.passages[0].text, source);
  assert.equal(data.requestedTrials, 2);
  assert.equal(result.value.trials[0].evidence, source);
  assert.equal(result.value.trials[1].hint, '');
});

test('invalid citations, repeated outcomes, missing trials and leaked answers are rejected', () => {
  for (const edit of [
    a => a.trials[0].passage = 99, a => a.transferPassage = 0, a => a.trials.pop(),
    a => a.trials[1].outcome = 'BALANCED.', a => a.trials[1].condition = 'A deficit',
    a => a.trials[0].hint = null, a => a.trials[1].passage = '1',
  ]) {
    const changed = structuredClone(answer);
    edit(changed);
    assert.equal(parse(changed), null);
  }
});

for (const [reason, response] of [
  ['quota', new Response('', { status: 429 })], ['bad JSON', gemini('oops')],
  ['bad citation', gemini(JSON.stringify({ ...answer, transferPassage: 404 }))], ['network failure', new Error('offline')],
]) test('Ollama fallback on ' + reason + ' keeps the key private', async t => {
  const calls = stub(t, response, local(JSON.stringify(answer)));
  const result = await buildLab(source, 10, config);
  assert.equal(result.provider, 'Ollama');
  assert.equal(result.notes.length, 1);
  assert.equal(calls[1].url, 'http://127.0.0.1:11434/api/chat');
  assert.equal(calls[1].redirect, 'error');
  assert.equal(JSON.stringify(calls[1]).includes(config.key), false);
  assert.equal(calls[1].body.think, false);
});

test('both models see the browser and notes even when both inputs exceed their budgets', async t => {
  const calls = stub(t, gemini('{}'), local(JSON.stringify(answer)));
  const longPage = 'PAGE START MARKER. ' + source.repeat(300) + ' LATEST PAGE END MARKER.';
  await buildLab(longPage, 10, config, 'My own notes. '.repeat(2000), 'page');
  const inputs = [JSON.parse(calls[0].body.contents[0].parts[0].text), JSON.parse(calls[1].body.messages[1].content)];
  for (const [i, data] of inputs.entries()) {
    assert.equal(data.passages[0].source, 'page so far');
    assert.match(data.passages[0].text, /balanced budget/);
    const pageText = data.passages.filter(p => p.source === 'page so far').map(p => p.text).join(' ');
    assert.match(pageText, /LATEST PAGE END MARKER/);
    assert.doesNotMatch(pageText, /PAGE START MARKER/);
    assert.equal(data.passages.at(-1).source, 'pasted notes');
    assert.match(data.passages.at(-1).text, /My own notes/);
    assert.ok(data.passages.map(p => p.text).join('').length <= [22000, 6000][i]);
    assert.ok(data.passages.map(p => p.text).join('').length <= [9000, 4000][i]);
    assert.ok(data.passages.every((p, index) => p.id === index + 1));
  }
});

test('visible-section mode keeps its visible-section label and head-of-text behavior', async t => {
  const calls = stub(t, gemini('{}'), local(JSON.stringify(answer)));
  const text = 'VISIBLE SECTION START. ' + source.repeat(300) + ' LATER PAGE TAIL.';
  await buildLab(text, 10, config, 'Short supplied notes for context.', 'visible');
  const inputs = [JSON.parse(calls[0].body.contents[0].parts[0].text), JSON.parse(calls[1].body.messages[1].content)];
  for (const data of inputs) {
    assert.equal(data.passages[0].source, 'visible section');
    assert.match(data.passages[0].text, /VISIBLE SECTION START/);
    assert.doesNotMatch(data.passages[0].text, /LATER PAGE TAIL/);
    assert.equal(data.passages.at(-1).source, 'pasted notes');
    assert.match(data.passages.at(-1).text, /Short supplied notes/);
  }
});

test('a combined lab must cite the browser and labels each source accurately', async t => {
  const wrong = structuredClone(answer);
  wrong.trials.forEach(trial => trial.passage = 2);
  const combined = structuredClone(answer);
  combined.trials[1].passage = 2;
  const notes = 'A deficit can occur when a project costs more than its funding.';
  stub(t, gemini(JSON.stringify(wrong)), local(JSON.stringify(combined)));
  const result = await buildLab(source, 10, config, notes, 'selection');
  assert.equal(result.provider, 'Ollama');
  assert.equal(result.value.trials[0].source, 'highlighted text');
  assert.equal(result.value.trials[1].source, 'pasted notes');
  assert.equal(result.value.trials[1].evidence, notes);
  assert.equal(result.value.transferSource, 'highlighted text');
});

test('no key goes straight to Ollama and no model means no lab', async t => {
  const calls = stub(t, new Error('Ollama offline'));
  await assert.rejects(buildLab(source, 10, {}), /Ollama/);
  assert.equal(calls.length, 1);
  await assert.rejects(buildLab('too short', 10, {}), /longer/);
  assert.equal(calls.length, 1);
});

test('cancellation does not send the text to the next provider', async t => {
  const controller = new AbortController();
  const fetch = t.mock.method(global, 'fetch', async () => { controller.abort(); throw new Error('offline'); });
  await assert.rejects(buildLab(source, 5, { ...config, signal: controller.signal }), { name: 'AbortError' });
  assert.equal(fetch.mock.callCount(), 1);
});

test('tutor rejects direct answer leaks and caps rounds', async t => {
  const calls = stub(t, gemini('Is it balanced?'), local('Which totals could you compare?'));
  const lab = parse(answer);
  const turn = await coach(lab, 0, [], 'Help', 'I think the totals are equal', config);
  assert.equal(turn.provider, 'Ollama');
  assert.match(calls[1].body.messages[1].content, /totals are equal/);
  await assert.rejects(coach(lab, 0, [turn, turn, turn], 'help', '', config), /three/);
  assert.equal(calls.length, 2);
});

test('existing page quiz works with local model and source evidence', async t => {
  stub(t, local(JSON.stringify({ questions: [{ question: 'Which budget has equal totals?', options: ['Balanced', 'Other', 'Deficit', 'Surplus'],
    correctIndex: 0, explanation: 'They agree.', evidence: source }] })));
  const quiz = await generateQuiz({ title: 'Budgets', text: source }, 3, {});
  assert.equal(quiz.problems[0].options[0].correct, true);
});

const landingPage = 'Learn Japanese for beginners. Choose a course and use flashcards. Set a daily routine. Start with greetings.';
const greetings = {
  title: 'Greeting a friend', mission: 'Greet someone at different times.', control: 'Meaning', measurement: 'Japanese',
  trials: [
    { condition: 'Good morning', outcome: 'おはよう', passage: 1, situation: 'Meet a friend before school.', hint: 'What time is it?', explanation: 'A casual morning greeting.' },
    { condition: 'Good evening', outcome: 'こんばんは', passage: 1, situation: 'Meet a neighbor after sunset.', hint: 'Has the sun set?', explanation: 'An evening greeting.' },
  ],
  transfer: 'How would you say goodbye?', reasoning: 'さようなら', transferPassage: 1, nextTopic: 'Polite introductions',
};

test('Japanese advice page becomes language practice, filters advertising and keeps the final task on-topic', async t => {
  const wrong = structuredClone(greetings);
  wrong.trials[1].condition = 'Use flashcards';
  const calls = stub(t, gemini(JSON.stringify(wrong)), local(JSON.stringify(greetings)));
  const { value, provider } = await buildLab(landingPage, 10, config);
  assert.equal(provider, 'Ollama');
  assert.doesNotMatch(JSON.stringify(calls.map(c => c.body)), /flashcards|daily routine/i);
  assert.equal(value.language, 'Japanese');
  assert.ok(value.trials.every(t => t.generated));
  assert.match(value.reasoning, /おはよう/);
  assert.doesNotMatch(value.transfer, /goodbye/);
  assert.equal(readLab(JSON.stringify(answer), passages(landingPage), true), null);
});

test('a Japanese lesson can use actual vocabulary appearing after a long course introduction', async t => {
  const text = 'Learn Japanese. ' + 'Membership details. '.repeat(260) + ' おはよう means good morning. こんばんは means good evening.';
  const fetch = t.mock.method(global, 'fetch', async (url, options) => {
    const payload = JSON.parse(JSON.parse(options.body).messages[1].content);
    const id = payload.passages.find(p => p.text.includes('おはよう')).id;
    const result = structuredClone(greetings);
    for (const trial of result.trials) trial.passage = id;
    result.transferPassage = id;
    return local(JSON.stringify(result));
  });
  const { value } = await buildLab(text, 10, {});
  assert.equal(fetch.mock.callCount(), 1);
  assert.ok(value.trials.every(t => !t.generated));
});

test('five-part rounds always include three visual boards and focus on weaker pairs', () => {
  const lab = parse(answer);
  const plan = lessonPlan(lab);
  assert.deepEqual(plan.map(s => s.kind), ['connect', 'assemble', 'case', 'memory', 'transfer']);
  plan[0].misses.push(1);
  plan.at(-1).understood = true;
  const saved = lessonResult(lab, plan);
  assert.deepEqual(saved.streaks, [1, 0]);
  assert.equal(saved.mastered, false);
  assert.match(saved.recommendation, /Costs exceed/);
  assert.equal(lessonPlan(lab, saved)[1].index, 1);
  assert.equal(JSON.stringify(saved).includes(source), false);
  assert.equal(JSON.stringify(saved).includes('evidence'), false);
});

test('mastery requires two independent rounds and a positive transfer self-check', () => {
  const lab = readLab(JSON.stringify(greetings), passages(landingPage), true);
  const steps = lessonPlan(lab);
  const first = lessonResult(lab, steps);
  assert.equal(first.mastered, false);
  steps.at(-1).understood = false;
  const unsure = lessonResult(lab, steps, first);
  assert.equal(unsure.mastered, false);
  steps.at(-1).understood = true;
  const second = lessonResult(lab, steps, first);
  assert.equal(second.mastered, true);
  assert.equal(second.id, first.id);
  assert.equal(second.recommendation, greetings.nextTopic);
  assert.equal(buildTiles(lab.trials[0], lab.language).pieces.join(''), 'おはよう');
});

test('a course overview cannot turn into a lesson about enrolling or flashcards', async t => {
  const meta = structuredClone(answer);
  meta.trials[0].condition = 'Use flashcards';
  stub(t, local(JSON.stringify(meta)),local(JSON.stringify(meta)));
  await assert.rejects(buildLab('Learn accounting. Sign up and use flashcards in our new course.', 10, {}), /course overview/);
});

const design = (...activities) => ({ title: 'Practice', mission: 'Use the idea in a new situation.', nextTopic: 'Applications',
  activities: activities.map((a, i) => ({ task: 'Task ' + i, label: 'Part ' + i, passage: 1,
    hint: 'What changes?', explanation: 'Use the relationship from the text.', ...a })) });
const programming = { kind: 'code', language: 'typescript', starter: 'console.log("Hello")', expected: 'Hello', stdin: '' };
const math = { kind: 'math', answer: '1/2', work: ['Subtract 1.', 'Divide both sides by 4.'] };
const poetry = { kind: 'poetry', symbolPrompt: 'What does the gate suggest?', example: 'A boundary between strangers.' };
const experiment = { kind: 'experiment', input: 'Time', output: 'Distance', formula: '5*x', min: 0, max: 10, targetInput: 6 };

test('matching the selected skill constrains both providers and rejects an unrelated lab', async t => {
  const calls = stub(t, gemini(JSON.stringify(design(poetry))), local(JSON.stringify(design(programming))));
  const { value, provider } = await buildLab('console.log("hi")', 5, config, '', 'selection', { codeLanguage: 'typescript' });
  assert.equal(provider, 'Ollama');
  for (const schema of [calls[0].body.generationConfig.responseJsonSchema, calls[1].body.format]) {
    assert.deepEqual(schema.properties.activities.items.properties.language.enum, ['typescript']);
  }
  assert.equal(calls[1].body.format.properties.activities.maxItems, 1);
  assert.equal(value.trials[0].tool.starter, '', 'a finished program must not be supplied as starter code');
  assert.deepEqual(lessonPlan(value).map(s => s.kind), ['code']);
  assert.equal(labRoute('Printing text', { title: 'TypeScript printing' }).language, 'typescript');
  assert.equal(labRoute('console.log("hi")', { focus: 'TypeScript printing' }).language, 'typescript');
  assert.equal(labRoute('Japanese poetry and haiku').kind, 'poetry');
  assert.equal(labRoute('Solve 2x + 5 = 11').kind, 'math');
  assert.equal(labRoute('Ohm’s law relates voltage to current through V = I * R.').kind, 'experiment');
  assert.equal(labRoute('The phases of the water cycle').kind, 'sequence');
  assert.equal(readDesign(design(programming), passages(source), null), null);
});

test('a mixed lab preserves activity tools and order, excludes drafts, drawings and original passages from saved practice', () => {
  const lab = readDesign(design(math, experiment, poetry), passages(source), null, false);
  const plan = lessonPlan(lab);
  assert.deepEqual(plan.map(s => s.kind), ['math', 'experiment', 'poetry']);
  plan.forEach(s => { s.correct = true; });
  plan[0].strokes = ['board drawing'];
  plan[0].draft = 'typed solution';
  plan[1].misses.push(1);
  const saved = lessonResult(lab, plan);
  assert.deepEqual(saved.streaks, [1, 0, 1]);
  assert.equal(saved.deck.trials[2].tool.symbolPrompt, poetry.symbolPrompt);
  assert.doesNotMatch(JSON.stringify(saved), /typed solution|board drawing|balanced budget|evidence/);
  assert.deepEqual(lessonPlan(saved.deck).map(s => s.kind), ['math', 'experiment', 'poetry']);
});

test('tool definitions require cited primary text, valid answers and bounded formulas', () => {
  for (const bad of [{ ...poetry, passage: 3 }, { ...math, answer: 'NaN' }, { ...programming, language: 'shell' },
    { ...experiment, max: 9999 }, { ...experiment, formula: '1/x' }, { ...experiment, formula: 'alert(1)' },
    { kind: 'sequence', steps: ['a', 'a', 'b'] }, { kind: 'response', questions: [] }]) {
    assert.equal(readDesign(design(bad), passages(source)), null);
  }
});

test('the experiment asks and checks the same quantity even if the generated prose disagrees', () => {
  const page = "Ohm's law relates current to voltage. Use a fixed resistance of 5 ohms.";
  const raw = design({ ...experiment, input: 'Current (A)', output: 'Voltage (V)', min: 1, max: 5,
    targetInput: 3, task: 'Calculate at 4 A.', explanation: 'At 4 A the answer is 20 V.' });
  const trial = readDesign(raw, passages(page), labRoute(page)).trials[0];
  assert.equal(trial.outcome, '15');
  assert.match(trial.situation, /Current \(A\) from 1 to 5/);
  assert.match(trial.explanation, /Substitute 3 .* get 15/);
  assert.doesNotMatch(trial.situation + trial.explanation, /4 A/);
});

test('math accepts equivalent numeric values without evaluating arbitrary source', () => {
  for (const entry of ['1/2', 'x = 0.5', '50%', 'sqrt(4)/4', '2^-1', '(3−2)÷2']) assert.ok(sameLabNumber(entry, 0.5), entry);
  for (const entry of ['1/0', '2++', 'NaN', 'process.exit()', '0.5x', '', '1/2=3']) assert.ok(Number.isNaN(labNumber(entry)), entry);
  assert.equal(labNumber('2*x^2+3', 4), 35);
  assert.equal(sameLabNumber('0', 0.0000000001), false);
});

test('program checks require successful compilation, successful execution and the right output', () => {
  const result = { compiler: { status: 0, output: '' }, program: { status: 0, output: 'Hello\r\nWorld\r\n' } };
  assert.equal(checkLabRun(result, 'Hello\nWorld').ok, true);
  assert.match(checkLabRun(result, 'Hello\nworld').message, /Line 2/);
  assert.equal(checkLabRun(result, 'Hello\nWorld ').ok, false);
  result.program.status = 1;
  assert.equal(checkLabRun(result, 'Hello\nWorld').ok, false);
  result.compiler = { status: 2, output: 'TS2322' };
  result.program = null;
  assert.equal(checkLabRun(result, 'Hello\nWorld').output, 'TS2322');
});
