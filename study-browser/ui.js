const $ = id => document.getElementById(id);
const api = window.browser;
const engine = new QuizEngine();
let browserState;
let settings;
let studyRevision = 0;
let changingSession = false;
let view = 'learn';
let quiz = null;
let studyProfile = readStudyProfile();
let welcomeStep = 0;
let welcomeEditing = false;
let welcomeDraft = { name: '', goal: 'intuition', dailyMinutes: 10, spacing: 'standard' };
let quizPhase = 'idle';
let quizError = '';
let questionCount = 5;
let chatKey = '';
let messages = [];
let chatBusy = false;
let chatError = '';
let activeQuestion = null;
let questionStates = [];
let compilerBusy = false;
let sidebarExpanded = false;
let sidebarTransition = 0;
const codeEditor = $('code-source');
const codeInput = $('code-input');
const codeExpected = $('code-expected');

function element(tag, text, className) {
  const item = document.createElement(tag);
  if (text) item.textContent = text;
  if (className) item.className = className;
  return item;
}

function button(text, className, action) {
  const item = element('button', text, className);
  item.type = 'button';
  item.addEventListener('click', action);
  return item;
}

const currentTab = () => browserState?.tabs.find(tab => tab.id === browserState.activeId);
const canRead = tab => Boolean(tab?.url && !tab.loading && !tab.notice);
const context = tab => ({ tabId: tab.id, revision: tab.revision });
const errorText = error => (error?.message || 'Something went wrong. Try again.').replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');

function syncSidebarLayout() {
  const wide = Boolean(browserState?.sidebarOpen && (
    view === 'compiler' || (view === 'chat' && chatBusy) ||
    (view === 'learn' && labState.result) ||
    (view === 'quiz' && (activeQuestion !== null || quizPhase === 'loading' ||
      (quizPhase === 'running' && engine.state !== 'complete')))
  ));
  if (sidebarExpanded === wide) return;
  sidebarExpanded = wide;
  const transition = ++sidebarTransition;
  const sidebar = $('sidebar');
  if (wide) {
    sidebar.classList.add('sidebar-reserved');
    api.reserveSidebar(true).then(() => {
      if (transition !== sidebarTransition) return;
      // Resolve the clipped starting position before revealing the wider panel.
      sidebar.getBoundingClientRect();
      sidebar.classList.add('sidebar-revealed');
    });
    return;
  }
  sidebar.classList.remove('sidebar-revealed');
  sidebar.getBoundingClientRect();
  Promise.allSettled(sidebar.getAnimations().map(animation => animation.finished)).then(() => {
    if (transition !== sidebarTransition) return;
    sidebar.classList.remove('sidebar-reserved');
    api.reserveSidebar(false);
  });
}

function renderBrowser(state) {
  const old = currentTab();
  browserState = state;
  const tab = currentTab();
  $('tabs').replaceChildren(...state.tabs.map(item => {
    const selected = item.id === state.activeId;
    const entry = element('div', '', `browser-tab${selected ? ' active' : ''}`);
    const title = item.notice?.kind === 'blocked' ? 'Site blocked' : item.title;
    const select = button(title, 'tab-button', () => api.switchTab(item.id));
    select.title = title;
    if (selected) select.setAttribute('aria-current', 'page');
    const close = button('×', 'icon tab-close', () => api.closeTab(item.id));
    close.setAttribute('aria-label', `Close ${title}`);
    entry.append(select, close);
    return entry;
  }));
  $('new-tab').disabled = state.tabs.length >= 16;
  $('sidebar').hidden = !state.sidebarOpen;
  $('toggle-sidebar').setAttribute('aria-expanded', String(state.sidebarOpen));
  $('back').disabled = !tab?.canBack;
  $('forward').disabled = !tab?.canForward;
  $('reload').disabled = !tab?.url;
  if (old?.id !== tab?.id || (document.activeElement !== $('address') && old?.url !== tab?.url)) {
    $('address').value = tab?.url || '';
  }
  $('home').hidden = Boolean(tab?.url || tab?.loading || tab?.notice);
  $('page-notice').hidden = !tab?.notice;
  if (tab?.notice) {
    $('notice-label').textContent = tab.notice.kind === 'blocked' ? 'FOCUS MODE' : 'BROWSER';
    $('notice-title').textContent = tab.notice.kind === 'blocked' ? 'Site blocked' : 'Page unavailable';
    $('notice-message').textContent = tab.notice.message;
    $('dismiss-notice').textContent = tab.canBack ? 'Go back' : 'Back to start';
  }
  const newChatKey = tab ? `${tab.id}:${tab.revision}` : '';
  if (newChatKey !== chatKey) {
    chatKey = newChatKey;
    messages = [];
    chatError = '';
    chatBusy = false;
    resetLabView(true);
    $('chat-input').value = '';
    if (quizPhase === 'loading') quizPhase = 'idle';
    if (quizPhase === 'idle') quizError = '';
  }
  if (view === 'quiz' && quizPhase === 'idle') renderQuiz();
  if (view === 'learn' && (old?.id !== tab?.id || old?.revision !== tab?.revision ||
      (!labState.result && labState.mode !== 'notes' && (old?.loading !== tab?.loading || old?.title !== tab?.title)))) renderLearn();
  if (view === 'chat') renderChat();
  updateCompilerControls();
  syncSidebarLayout();
}

function sourceCard(target, source, label = 'Active page') {
  const caption = element('p', label, 'caption');
  const title = element('strong', source?.title || 'No webpage open');
  const url = element('p', source?.url || 'Open an article or a documentation page.', 'muted');
  url.title = source?.url || '';
  target.replaceChildren(caption, title, url);
  return target;
}

function selectView(next) {
  view = next;
  const tab = next === 'compiler' ? 'quiz' : next;
  document.querySelectorAll('#study-nav button').forEach(item => {
    const selected = item.dataset.view === tab;
    if (selected) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  });
  document.querySelectorAll('.sidebar-body > section').forEach(panel => { panel.hidden = panel.id !== `${tab}-view`; });
  $('quiz-content').hidden = next === 'compiler';
  $('compiler-view').hidden = next !== 'compiler';
  const questions = quiz?.activities;
  const index = activeQuestion;
  const inQuestion = tab === 'quiz' && questions && index !== null && index < questions.length;
  $('question-footer').hidden = !inQuestion;
  if (inQuestion) $('next-question').textContent = index + 1 < questions.length ? 'Next question' : 'Return to quiz';
  if (next === 'quiz') renderQuiz();
  if (next === 'learn') renderLearn();
  if (next === 'chat') renderChat();
  if (next === 'history') renderHistory();
  if (next === 'settings') renderSettings();
  if (next === 'compiler') renderCompiler();
  syncSidebarLayout();
}

function renderSettings() {
  const active = Boolean(settings?.configured);
  $('settings-status').textContent = active ? 'Gemini is connected for this session. Ollama takes over if Gemini fails.' :
    'Ollama runs locally. Add an optional Gemini key to use Gemini first. The key stays in memory for this session.';
  $('local-status').textContent = !settings ? 'Checking Ollama…' : settings.localReady ?
    'Ollama ready · ' + settings.localModel : 'Ollama unavailable. Start Ollama and install ' + settings.localModel + '.';
  $('settings-form').hidden = active;
  $('start-study').disabled = changingSession || !settings;
  $('end-study').hidden = !settings;
  $('end-study').textContent = active ? 'Disconnect Gemini' : 'Clear session';
  $('end-study').disabled = changingSession;
  $('profile-summary').textContent = studyProfile ? studyProfileSummary(studyProfile) : 'No local learner profile yet.';
}

function welcomeOption(name, value, title, detail, checked) {
  const label = element('label', '', 'welcome-option');
  const input = element('input');
  input.type = 'radio';
  input.name = name;
  input.value = value;
  input.checked = checked;
  const copy = element('span');
  copy.append(element('strong', title), element('small', detail));
  label.append(input, copy);
  return label;
}

function captureWelcomeDraft() {
  const data = new FormData($('welcome-form'));
  welcomeDraft = {
    name: $('welcome-name').value.trim(),
    goal: data.get('goal') || welcomeDraft.goal,
    dailyMinutes: Number(data.get('time')) || welcomeDraft.dailyMinutes,
    spacing: data.get('spacing') || welcomeDraft.spacing,
  };
  return welcomeDraft;
}

function renderWelcome() {
  $('welcome-title').textContent = welcomeEditing ? 'Update your profile.' : 'Make this place yours.';
  $('welcome-copy').textContent = welcomeEditing ?
    'Update your goal, daily time and review preferences.' :
    'Set up a local learner profile. It stays on this device.';
  document.querySelectorAll('#welcome [data-step]').forEach(step => { step.hidden = Number(step.dataset.step) !== welcomeStep; });
  document.querySelectorAll('#welcome [data-step-dot]').forEach(dot => {
    dot.classList.toggle('active', Number(dot.dataset.stepDot) <= welcomeStep);
  });
  $('welcome-name').value = welcomeDraft.name;
  $('welcome-goals').replaceChildren(...studyGoals.map(goal =>
    welcomeOption('goal', goal.id, goal.label, goal.detail, welcomeDraft.goal === goal.id)));
  $('welcome-times').replaceChildren(...studyTimes.map(minutes =>
    welcomeOption('time', String(minutes), `${minutes} min`, 'per day', welcomeDraft.dailyMinutes === minutes)));
  $('welcome-spacing').replaceChildren(...studySpacing.map(item =>
    welcomeOption('spacing', item.id, item.label, item.detail, welcomeDraft.spacing === item.id)));
  $('welcome-back').disabled = welcomeStep === 0;
  $('welcome-next').textContent = welcomeStep === 2 ? (welcomeEditing ? 'Save profile' : 'Start learning') : 'Continue';
  $('welcome-error').hidden = true;
  const focus = welcomeStep === 0 ? $('welcome-name') : $('welcome-goals').querySelector('input:checked');
  focus?.focus();
}

function showWelcome(editing = false) {
  welcomeEditing = editing;
  welcomeStep = 0;
  welcomeDraft = editing && studyProfile ? {
    name: studyProfile.name,
    goal: studyProfile.goal || 'intuition',
    dailyMinutes: studyProfile.dailyMinutes || 10,
    spacing: studyProfile.spacing || 'standard',
  } : { name: '', goal: 'intuition', dailyMinutes: 10, spacing: 'standard' };
  $('welcome').hidden = false;
  renderWelcome();
}

function welcomeError(message) {
  const error = $('welcome-error');
  error.textContent = message;
  error.hidden = false;
}

function nextWelcomeStep() {
  const draft = captureWelcomeDraft();
  if (welcomeStep === 0 && !draft.name) {
    welcomeError('Enter a name or nickname to continue.');
    $('welcome-name').focus();
    return;
  }
  if (welcomeStep < 2) {
    welcomeStep++;
    renderWelcome();
  }
}

function completeWelcome() {
  const draft = captureWelcomeDraft();
  if (!draft.name) {
    welcomeStep = 0;
    renderWelcome();
    welcomeError('Enter a name or nickname to continue.');
    $('welcome-name').focus();
    return;
  }
  studyProfile = {
    name: draft.name.slice(0, 40),
    goal: draft.goal,
    dailyMinutes: draft.dailyMinutes,
    spacing: draft.spacing,
    createdAt: studyProfile?.createdAt || Date.now(),
    updatedAt: Date.now(),
  };
  saveStudyProfile(studyProfile);
  $('welcome').hidden = true;
  welcomeEditing = false;
  renderSettings();
  selectView('learn');
}

function renderQuiz() {
  syncSidebarLayout();
  const panel = $('quiz-content');
  panel.replaceChildren();
  if (quizPhase === 'idle') {
    const tab = currentTab();
    const source = canRead(tab) ? tab : null;
    panel.append(element('h2', 'Quiz this page'), sourceCard(element('div', '', 'source-card'), source));
    if (tab?.loading) panel.append(element('p', 'Waiting for the page to load…', 'muted'));
    const count = element('select');
    count.id = 'question-count';
    for (const value of [3, 5, 8]) {
      const option = element('option', String(value));
      option.value = value;
      option.selected = questionCount === value;
      count.append(option);
    }
    count.addEventListener('change', () => { questionCount = Number(count.value); });
    const countRow = element('label', 'Questions', 'count-row');
    countRow.append(count);
    panel.append(countRow);
    const generate = button('Generate Quiz', 'primary wide', startGeneration);
    generate.disabled = !source;
    panel.append(generate, element('p', 'Generating shares the page and code samples with ' + providerLabel() + '.', 'caption'));
    if (quizError) panel.append(element('p', quizError, 'error'));
    return;
  }
  if (quizPhase === 'loading') {
    const status = element('p', 'Reading the page and generating questions…', 'muted');
    status.setAttribute('role', 'status');
    panel.append(element('h2', 'Making your quiz'), status);
    return;
  }
  panel.append(sourceCard(element('div', '', 'source-card'), quiz, quiz.demo ? 'Sample quiz' : 'Quiz source'));
  if (quiz.activities) return renderActivityQuiz(panel);
  if (quizPhase === 'ready') {
    panel.append(element('h2', `${quiz.problems.length} questions ready`),
      button('Start Quiz', 'primary wide', () => { engine.start(quiz.problems); quizPhase = 'running'; renderQuiz(); }),
      button('Back', 'text-button', resetQuiz));
    return;
  }
  if (engine.state === 'complete') {
    const score = engine.score;
    panel.append(element('h2', 'Quiz complete'), element('p', `${score.percentage}%`, 'score'),
      element('p', `${score.correct} correct · ${score.incorrect} incorrect · ${score.skipped} skipped`, 'muted'),
      button('Retake quiz', 'primary wide', () => { engine.start(quiz.problems); renderQuiz(); }),
      button('New quiz', 'text-button', resetQuiz));
    return;
  }
  const question = engine.currentProblem;
  const answered = engine.state === 'answered';
  const answer = answered ? engine.answers.at(-1) : null;
  const progress = element('progress');
  progress.max = engine.problems.length;
  progress.value = engine.currentIndex + Number(answered);
  progress.setAttribute('aria-label', 'Quiz progress');
  panel.append(progress, element('p', `Question ${engine.currentIndex + 1} of ${engine.problems.length}`, 'caption'), element('h2', question.question));
  const options = element('div', '', 'quiz-options');
  question.options.forEach((option, index) => {
    const className = answered && option.correct ? ' correct' : answer?.selectedIndex === index ? ' wrong' : '';
    const choice = button(`${index + 1}. ${option.text}`, `option${className}`, () => selectAnswer(index));
    choice.disabled = answered;
    options.append(choice);
  });
  panel.append(options);
  if (answered) {
    const feedback = element('div', '', `feedback ${answer.correct ? 'good' : 'bad'}`);
    feedback.setAttribute('role', 'status');
    feedback.append(element('strong', answer.correct ? 'Correct' : 'Not quite'), element('p', question.explanation));
    if (question.evidence) feedback.append(element('blockquote', question.evidence));
    panel.append(feedback, button(engine.currentIndex + 1 === engine.problems.length ? 'See results' : 'Next question', 'primary wide', () => advanceQuiz(false)));
  } else {
    panel.append(button('Skip question', 'secondary wide', () => advanceQuiz(true)));
  }
  panel.append(button('End quiz', 'text-button', resetQuiz));
}

async function startGeneration() {
  const tab = currentTab();
  if (quizPhase !== 'idle' || !canRead(tab)) return;
  const sourceKey = chatKey;
  const session = studyRevision;
  quizPhase = 'loading';
  quizError = '';
  renderQuiz();
  try {
    const generated = await api.quiz({ ...context(tab), count: questionCount });
    if (session !== studyRevision || sourceKey !== chatKey) return;
    quiz = generated;
    activeQuestion = null;
    questionStates = (quiz.activities || []).map(activity => {
      if (activity.kind === 'code') return { code: activity.starter, stdin: activity.input, expected: activity.expected };
      return {};
    });
    quizPhase = 'ready';
  } catch (error) {
    if (session !== studyRevision || sourceKey !== chatKey) return;
    quizError = errorText(error);
    quizPhase = 'idle';
  }
  if (view === 'quiz') renderQuiz();
}

function resetQuiz() {
  quizPhase = 'idle';
  quizError = '';
  quiz = null;
  activeQuestion = null;
  questionStates = [];
  $('code-preview').srcdoc = '';
  renderQuiz();
}

function returnToQuiz() {
  const previous = activeQuestion;
  activeQuestion = null;
  selectView('quiz');
  $(`question-${previous + 1}`)?.focus();
}

function openQuestion(index) {
  activeQuestion = index;
  const activity = quiz.activities[index];
  selectView(activity.kind === 'code' ? 'compiler' : 'quiz');
  document.querySelector('.sidebar-body').scrollTop = 0;
  $(activity.kind === 'code' ? 'compiler-heading' : 'activity-heading').focus({ preventScroll: true });
}

$('next-question').addEventListener('click', () => {
  if (activeQuestion + 1 < quiz.activities.length) openQuestion(activeQuestion + 1);
  else returnToQuiz();
});

function activityFeedback(correct, explanation, evidence) {
  const feedback = element('div', '', `feedback ${correct ? 'good' : 'bad'}`);
  feedback.setAttribute('role', 'status');
  feedback.append(element('strong', correct ? 'Correct' : 'Not quite'), element('p', explanation));
  if (evidence) feedback.append(element('blockquote', evidence));
  return feedback;
}

function renderActivityQuiz(panel) {
  if (activeQuestion === null || quiz.activities[activeQuestion].kind === 'code') {
    panel.append(element('h2', `${languages[quiz.language]} practice`),
      element('p', 'Five questions in order. Select one to begin.', 'muted'));
    const list = element('ol', '', 'question-list');
    quiz.activities.forEach((activity, index) => {
      const state = questionStates[index];
      const type = { choice: 'Multiple choice', flow: 'Flowchart',
        code: isMarkup(quiz.language) ? 'Build & preview' : 'Coding task' }[activity.kind];
      const status = state.checked || state.answer !== undefined ? ' · Answered' :
        state.result || state.preview ? ' · Tried' : state.code !== undefined && state.code !== activity.starter ? ' · Draft' : '';
      const row = element('li');
      const open = button('', '', () => openQuestion(index));
      open.id = `question-${index + 1}`;
      const label = element('span');
      label.append(element('strong', type), element('span', `${activity.question || activity.prompt}${status}`, 'caption'));
      open.append(element('span', `Q${index + 1}`, 'question-number'), label);
      row.append(open);
      list.append(row);
    });
    panel.append(list, button('New quiz', 'text-button', resetQuiz));
    return;
  }

  renderQuestionDetail(panel, quiz.activities[activeQuestion], questionStates[activeQuestion],
    String(activeQuestion + 1), 'Return to quiz', returnToQuiz);
}

function renderQuestionDetail(panel, activity, state, position, backLabel, goBack) {
  const detail = element('div', '', 'activity-detail');
  const heading = element('h2', `Question ${position} · ${activity.kind === 'choice' ? 'Multiple choice' : 'Flowchart'}`);
  heading.id = 'activity-heading';
  heading.tabIndex = -1;
  detail.append(button(backLabel, 'text-button', goBack), heading, element('p', activity.question || activity.prompt));
  panel.append(detail);
  if (activity.kind === 'flow') renderFlowchart(detail, activity, state);
  else renderActivityOptions(detail, activity, state);
}

function renderActivityOptions(detail, activity, state) {
  const group = element('div', '', 'quiz-options');
  group.setAttribute('aria-label', 'Answer choices');
  detail.append(group);
  function updateOptions(focus = false) {
    const answered = state.answer !== undefined;
    group.replaceChildren(...activity.options.map((option, index) => {
      const style = answered && option.correct ? ' correct' : state.answer === index ? ' wrong' : '';
      const choice = button(option.text, `option${style}`, () => { state.answer = index; updateOptions(true); });
      choice.disabled = answered;
      return choice;
    }));
    if (answered) {
      const feedback = activityFeedback(activity.options[state.answer].correct, activity.explanation, activity.evidence);
      group.append(feedback);
      if (focus) { feedback.tabIndex = -1; feedback.focus(); }
    }
  }
  updateOptions();
}

function renderFlowchart(detail, activity, state) {
  for (const [label, text] of [['Start', activity.start], ['Decision', activity.decision]]) {
    const node = element('div', '', 'flow-node');
    node.append(element('strong', label), element('span', text));
    const arrow = element('div', '↓', 'flow-arrow');
    arrow.setAttribute('aria-hidden', 'true');
    detail.append(node, arrow);
  }
  const outcomes = [activity.yes, activity.no].sort((a, b) => a.localeCompare(b));
  const branches = element('div', '', 'flow-branches');
  const check = button('Check flow', 'primary', () => { state.checked = true; renderQuiz(); $('activity-heading').focus(); });
  const update = () => { check.disabled = !state.Yes || !state.No || state.Yes === state.No; };
  for (const branch of ['Yes', 'No']) {
    const label = element('label', branch);
    const select = element('select');
    select.append(element('option', 'Choose a step'));
    select.firstChild.value = '';
    for (const [index, outcome] of outcomes.entries()) {
      const option = element('option', `Step ${index + 1}`);
      option.value = outcome;
      select.append(option);
    }
    select.value = state[branch] || '';
    select.disabled = Boolean(state.checked);
    select.addEventListener('change', () => { state[branch] = select.value; update(); });
    label.append(select);
    branches.append(label);
  }
  detail.append(branches, ...outcomes.map((outcome, index) => element('p', `Step ${index + 1} · ${outcome}`, 'muted')));
  update();
  if (state.checked) {
    detail.append(activityFeedback(state.Yes === activity.yes && state.No === activity.no,
      `Yes → ${activity.yes}\nNo → ${activity.no}\n${activity.explanation}`, activity.evidence));
  } else {
    detail.append(check);
  }
}

function selectAnswer(index) {
  engine.selectOption(index);
  renderQuiz();
  $('quiz-view').querySelector('.primary')?.focus();
}

function advanceQuiz(skip) {
  if (skip) engine.skip();
  else engine.next();
  if (engine.state === 'complete' && !quiz.demo) saveHistory();
  renderQuiz();
  const heading = $('quiz-view').querySelector('h2');
  if (heading) { heading.tabIndex = -1; heading.focus(); }
}

function historyEntries() {
  try { return JSON.parse(localStorage.getItem('quiz-history')) || []; }
  catch { return []; }
}

function saveHistory() {
  const item = { title: quiz.title, percentage: engine.score.percentage, date: Date.now() };
  try { localStorage.setItem('quiz-history', JSON.stringify([item, ...historyEntries()].slice(0, 30))); }
  catch { /* The result remains visible even if history is unavailable. */ }
}

function renderHistory() {
  const panel = $('history-view');
  const entries = historyEntries();
  panel.replaceChildren();
  showSavedLabs(panel, false);
  panel.append(element('h2', 'Quiz history'));
  if (!entries.length) panel.append(element('p', 'Completed page quizzes will appear here.', 'muted'));
  for (const item of entries) {
    const row = element('div', '', 'history-row');
    row.append(element('strong', item.title), element('p', `${item.percentage}% · ${new Date(item.date).toLocaleDateString()}`, 'caption'));
    panel.append(row);
  }
}

function renderChat() {
  const tab = currentTab();
  sourceCard($('chat-source'), canRead(tab) ? tab : null);
  const area = $('chat-messages');
  area.replaceChildren(...messages.map(turn => {
    const message = element('div', '', `message ${turn.role}`);
    message.append(element('strong', turn.role === 'user' ? 'You' : 'Study'), element('p', turn.text));
    return message;
  }));
  if (chatBusy) area.append(element('p', 'Reading the page…', 'muted'));
  if (chatError) area.append(element('p', chatError, 'error'));
  $('chat-input').disabled = !canRead(tab);
  $('send-chat').disabled = !canRead(tab) || chatBusy;
}

function activeCodeDraft() {
  return quiz?.activities?.[activeQuestion]?.kind === 'code' ? questionStates[activeQuestion] : null;
}

function updateCompilerControls() {
  const draft = activeCodeDraft();
  const unavailable = compilerBusy || !draft;
  $('code-run').disabled = unavailable || !draft?.code.trim();
  $('code-hint').disabled = unavailable;
  $('code-answer').disabled = unavailable;
  codeEditor.readOnly = unavailable;
  codeInput.readOnly = unavailable;
  codeExpected.readOnly = unavailable;
}

function renderCompiler() {
  const draft = activeCodeDraft();
  if (!draft) return;
  const language = quiz.language;
  const markup = isMarkup(language);
  const task = quiz.activities[activeQuestion];
  $('compiler-heading').textContent = `Question ${activeQuestion + 1} · ${languages[language]} ${markup ? 'preview' : 'compiler'}`;
  $('compiler-task').textContent = task.prompt;
  $('code-run').textContent = markup ? 'Preview' : language === 'flutter' ? 'Compile bundle' : 'Compile & run';
  $('code-input-label').textContent = language === 'css' ? 'HTML to style' : 'Program input';
  $('code-input-label').hidden = codeInput.hidden = language === 'html' || language === 'flutter';
  codeEditor.value = draft.code;
  codeInput.value = draft.stdin;
  codeExpected.value = draft.expected;
  renderCompilerFeedback(draft);
}

function renderCompilerFeedback(draft) {
  const status = $('code-status');
  status.textContent = draft.status || '';
  status.className = draft.error ? 'caption error' : 'caption';
  const feedback = $('code-feedback');
  feedback.hidden = !draft.reply;
  if (draft.reply) feedback.replaceChildren(element('strong', draft.reply.label), element('p', draft.reply.text));
  const result = draft.result;
  $('code-results').hidden = !result;
  if (result) {
    const format = (label, phase) => `${label} (${phase.status === null ? 'timed out' :
      phase.status < 0 ? `signal ${-phase.status}` : `exit ${phase.status}`})\n${phase.output || 'No output.'}`;
    const final = result.program ? format('Program', result.program) :
      quiz.language === 'flutter' && result.compiler.status === 0 ? 'Flutter bundle compiled.' : 'Program was not run.';
    $('code-output').textContent = [format('Compiler', result.compiler), final].join('\n\n');
    const diagnostics = `${result.compiler.output}\n${result.program?.output || ''}`;
    const location = /\b(?:main|Main)\.(?:cpp|c|java|kt|py|rs|swift|js|dart):([1-9]\d*)|main\.py", line ([1-9]\d*)/.exec(diagnostics);
    const line = Number(location?.[1] || location?.[2]);
    $('code-line').hidden = !(line > 0 && line <= draft.code.split('\n').length);
    if (!$('code-line').hidden) {
      $('code-line').textContent = `Go to line ${line}`;
      $('code-line').dataset.line = line;
    }
  }
  const preview = $('code-preview');
  preview.hidden = !draft.preview;
  if (preview.srcdoc !== (draft.preview || '')) preview.srcdoc = draft.preview || '';
  updateCompilerControls();
}

function updateDraft(field, value) {
  const draft = activeCodeDraft();
  if (!draft) return;
  draft[field] = value;
  draft.reply = null;
  if (field !== 'expected') {
    draft.result = null;
    draft.preview = null;
    draft.status = '';
    if (isMarkup(quiz.language) && draft.code) {
      draft.preview = previewDocument(quiz.language,draft.code,draft.stdin);
      draft.status = inspectMarkup(quiz.language,draft.code,draft.stdin);
    }
    draft.error = false;
  }
  renderCompilerFeedback(draft);
}

function previewDocument(language, code, stdin) {
  const markup = language === 'css'
    ? '<style>' + code.replace(/<\/style/gi, '<\\/style') + '</style>' +
      (stdin || '<main><article class="card"><h1>Sample card</h1><p>Style this text and button.</p><button>Try it</button></article></main>')
    : code;
  return '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; form-action \'none\'; base-uri \'none\'">' + markup;
}

async function compilerAction(mode) {
  const draft = activeCodeDraft();
  if (!draft || compilerBusy || (!mode && !draft.code.trim())) return;
  const { language } = quiz;
  const { code, stdin, expected } = draft;
  const task = quiz.activities[activeQuestion].prompt;
  const input = { language, code, stdin };
  const visible = () => view === 'compiler' && activeCodeDraft() === draft;
  if (!mode && isMarkup(language)) {
    draft.preview = previewDocument(language, code, stdin);
    draft.status = inspectMarkup(language,code,stdin);
    draft.error = false;
    draft.reply = null;
    renderCompilerFeedback(draft);
    $('code-preview').scrollIntoView({ block: 'nearest' });
    return;
  }
  const session = studyRevision;
  compilerBusy = true;
  draft.reply = null;
  draft.error = false;
  if (!mode) draft.result = null;
  draft.status = mode ? `Asking the tutor for ${mode === 'hint' ? 'a hint' : 'the answer'}…` : 'Using the local toolchain…';
  renderCompilerFeedback(draft);
  try {
    if (mode) {
      const text = await api.codeHelp({ ...input, expected, task, runId: draft.result?.runId, mode });
      if (session !== studyRevision) return;
      draft.reply = { label: mode === 'hint' ? 'Hint' : 'Answer', text };
      draft.status = draft.result || isMarkup(language) ? '' : 'Compile your code to include diagnostics in the next reply.';
    } else {
      draft.result = await api.runCode(input);
      draft.status = '';
    }
  } catch (error) {
    if (!mode || session === studyRevision) {
      draft.status = errorText(error);
      draft.error = true;
    }
  } finally {
    compilerBusy = false;
    if (mode && session !== studyRevision) draft.status = '';
    if (visible()) {
      renderCompilerFeedback(draft);
      if (draft.reply || draft.result) $(draft.reply ? 'code-feedback' : 'code-results').scrollIntoView({ block: 'nearest' });
    } else {
      updateCompilerControls();
    }
  }
}

$('return-to-quiz').addEventListener('click', returnToQuiz);
codeEditor.addEventListener('input', () => updateDraft('code', codeEditor.value));
codeInput.addEventListener('input', () => updateDraft('stdin', codeInput.value));
codeExpected.addEventListener('input', () => updateDraft('expected', codeExpected.value));
$('code-run').addEventListener('click', () => compilerAction());
$('code-hint').addEventListener('click', () => compilerAction('hint'));
$('code-answer').addEventListener('click', () => compilerAction('answer'));
$('code-line').addEventListener('click', () => {
  const lines = codeEditor.value.split('\n');
  const line = Number($('code-line').dataset.line) - 1;
  if (lines[line] === undefined) return;
  const start = lines.slice(0, line).join('\n').length + (line > 0 ? 1 : 0);
  codeEditor.focus();
  codeEditor.setSelectionRange(start, start + lines[line].length);
});

async function sendChat() {
  const tab = currentTab();
  const question = $('chat-input').value.trim();
  if (chatBusy || !canRead(tab) || !question) return;
  const requestKey = chatKey;
  const session = studyRevision;
  const isCurrent = () => requestKey === chatKey && session === studyRevision;
  const history = messages.slice(-8);
  messages.push({ role: 'user', text: question });
  $('chat-input').value = '';
  chatBusy = true;
  chatError = '';
  renderChat();
  syncSidebarLayout();
  try {
    const reply = await api.chat({ ...context(tab), question, history });
    if (isCurrent()) messages.push({ role: 'assistant', text: reply });
  } catch (error) {
    if (isCurrent()) chatError = errorText(error);
  } finally {
    if (isCurrent()) {
      chatBusy = false;
      if (view === 'chat') renderChat();
      syncSidebarLayout();
    }
  }
}

$('chat-form').addEventListener('submit', event => {
  event.preventDefault();
  sendChat();
});

$('settings-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (changingSession || !settings) return;
  changingSession = true;
  renderSettings();
  try {
    const model = $('model').value.trim();
    await api.startStudy({ key: $('api-key').value, model });
    $('api-key').value = '';
    const { mode, notes, focus } = labState;
    clearStudyView();
    Object.assign(labState, { mode, notes, focus });
    settings = { ...settings, configured: true, model };
    $('settings-message').textContent = 'Gemini enabled for this session.';
  } catch (error) {
    $('settings-message').textContent = errorText(error);
  } finally {
    changingSession = false;
    renderSettings();
  }
});
$('end-study').addEventListener('click', async () => {
  if (changingSession) return;
  changingSession = true;
  renderSettings();
  try {
    await api.endStudy();
    clearStudyView();
    settings.configured = false;
    $('settings-message').textContent = 'Session cleared. Gemini is disconnected.';
  } catch (error) {
    $('settings-message').textContent = errorText(error);
  } finally {
    changingSession = false;
    renderSettings();
    if (view === 'quiz') renderQuiz();
    if (view === 'chat') renderChat();
  }
});

function clearStudyView() {
  studyRevision++;
  resetLabView();
  messages = [];
  chatBusy = false;
  chatError = '';
  $('chat-input').value = '';
  $('api-key').value = '';
  $('learn-view').replaceChildren();
  $('chat-messages').replaceChildren();
  resetQuiz();
}

$('refresh-ai').addEventListener('click', async () => {
  settings = await api.settings();
  renderSettings();
});

$('welcome-form').addEventListener('submit', event => {
  event.preventDefault();
  if (welcomeStep < 2) nextWelcomeStep();
  else completeWelcome();
});
$('welcome-back').addEventListener('click', () => {
  if (welcomeStep === 0) return;
  captureWelcomeDraft();
  welcomeStep--;
  renderWelcome();
});
$('welcome-name').addEventListener('input', () => {
  welcomeDraft.name = $('welcome-name').value.trim();
  if (!$('welcome-error').hidden) $('welcome-error').hidden = true;
});
$('edit-profile').addEventListener('click', () => showWelcome(true));
$('reset-profile').addEventListener('click', () => {
  if (!window.confirm('Reset your local learner profile and saved labs on this device?')) return;
  api.clearLab(true);
  clearSavedLabs();
  resetLabView();
  clearStudyProfile();
  clearLessonProgress();
  studyProfile = null;
  renderSettings();
  showWelcome(false);
});

$('study-nav').addEventListener('click', event => {
  const next = event.target.closest('button')?.dataset.view;
  if (next) {
    if (next === 'quiz' && activeQuestion !== null) returnToQuiz();
    else selectView(next);
  }
});
$('address-form').addEventListener('submit', async event => {
  event.preventDefault();
  const result = await api.navigate($('address').value);
  if (result.error) {
    $('address').setCustomValidity(result.error);
    $('address').reportValidity();
  } else { $('address').blur(); }
});
$('address').addEventListener('input', () => $('address').setCustomValidity(''));
$('address').addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    $('address').setCustomValidity('');
    $('address').value = currentTab()?.url || '';
    $('address').blur();
  }
});
$('new-tab').addEventListener('click', () => api.newTab());
for (const action of ['back', 'forward', 'reload']) $(action).addEventListener('click', () => api.go(action));
for (const id of ['toggle-sidebar', 'close-sidebar']) $(id).addEventListener('click', () => api.toggleSidebar());
$('dismiss-notice').addEventListener('click', () => api.go('back'));
$('open-example').addEventListener('click', () => api.navigate('https://developer.mozilla.org/en-US/docs/Learn_web_development/Howto/Web_mechanics/What_is_a_URL'));
$('get-key').addEventListener('click', () => api.navigate('https://aistudio.google.com/apikey'));

$('sample-quiz').addEventListener('click', async () => {
  if (quizPhase === 'loading') return;
  if (browserState && !browserState.sidebarOpen) await api.toggleSidebar();
  const samples = [
    ['Which part of a web URL identifies the website?', ['Hostname', 'Fragment', 'Query string', 'Path'], 'The hostname identifies the website, such as example.org.'],
    ['Which URL symbol starts the query string?', ['?', '#', '/', '@'], 'A question mark starts the query string.'],
    ['Which URL part can point to a section within a page?', ['Fragment', 'Scheme', 'Hostname', 'Port'], 'A fragment follows # and can point to a section within a page.'],
  ];
  quiz = { demo: true, title: 'Parts of a URL', url: 'Built-in practice', problems: samples.map(([question, options, explanation], id) => ({
    id, question, explanation, options: options.map((text, index) => ({ text, correct: index === 0 })),
  })) };
  quizPhase = 'ready';
  activeQuestion = null;
  questionStates = [];
  selectView('quiz');
});

document.addEventListener('keydown', event => {
  if (view !== 'quiz' || $('sidebar').hidden || quizPhase !== 'running' || event.ctrlKey || event.altKey ||
      /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(event.target.tagName)) return;
  if (engine.state === 'practicing' && /^[1-4]$/.test(event.key)) { event.preventDefault(); selectAnswer(Number(event.key) - 1); }
  if (engine.state === 'answered' && event.key === 'Enter') { event.preventDefault(); advanceQuiz(false); }
});

api.onState(renderBrowser);
api.onFocusAddress(() => { $('address').focus(); $('address').select(); });
api.get().then(renderBrowser);
api.settings().then(value => {
  settings = value;
  $('model').value = settings.model;
  renderSettings();
  if (view === 'learn') renderLearn();
});

if (studyProfile) selectView('learn');
else showWelcome(false);
