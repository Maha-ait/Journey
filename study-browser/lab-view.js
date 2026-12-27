let labState = {};

function resetLabView(keepNotes = false) {
  labState = keepNotes ? { notes: labState.notes } : {};
  $('learn-view').replaceChildren();
}

function providerLabel() {
  return settings?.configured ? 'Gemini, with local Ollama as backup' : 'local Ollama';
}

function refreshLab(top = false) {
  if (view !== 'learn') return;
  renderLearn();
  if (top) document.querySelector('.sidebar-body').scrollTop = 0;
}

function leaveLab(keepSource) {
  api.clearLab(!keepSource);
  const { notes, mode, focus } = labState;
  resetLabView();
  if (keepSource) Object.assign(labState, { notes, mode, focus });
  refreshLab(true);
}

function renderLearn() {
  const panel = $('learn-view');
  const state = labState;
  panel.replaceChildren();
  syncSidebarLayout();
  if (!studyProfile) return;
  if (state.result) return renderLab(panel, state);
  const tab = currentTab();
  const hasPage = Boolean((tab?.url || tab?.loading) && !tab?.notice);
  state.mode ??= hasPage ? 'page' : 'notes';
  panel.append(element('p', 'READING LAB', 'eyebrow'), element('h2', 'What are you studying?'));
  if (state.busy) {
    const loading = element('p', 'Building a lab from your reading…', 'muted');
    loading.setAttribute('role', 'status');
    panel.append(loading, element('p', 'Local generation can take several minutes. You can keep reading this page.', 'caption'),
      button('Cancel generation', 'secondary', () => leaveLab(true)));
    return;
  }
  const source = element('select');
  source.id = 'lab-source';
  const label = element('label', 'Browser content', 'lab-label');
  label.htmlFor = source.id;
  for (const [value, name] of [['page', 'Page so far'], ['visible', 'Visible section'], ['selection', 'Highlighted text'], ['notes', 'Pasted text only']]) {
    const option = element('option', name);
    option.value = value;
    option.disabled = !hasPage && value !== 'notes';
    source.append(option);
  }
  source.value = state.mode;
  source.onchange = () => { state.mode = source.value; state.error = ''; refreshLab(); };
  const inputs = element('div', '', 'lab-stack');
  inputs.append(label, source);
  const generate = button('Generate lab', 'primary wide', () => startLab(state));
  generate.id = 'generate-lab';
  const simulate = button('Simulate this reading', 'secondary wide', () => startLab(state,true));
  simulate.id = 'simulate-reading';
  const canGenerate = () => Boolean(tab && settings && !changingSession &&
    (state.mode === 'notes' ? state.notes?.trim() : canRead(tab)));
  if (state.mode !== 'notes') {
    if (canRead(tab)) inputs.append(sourceCard(element('div', '', 'source-card'), tab));
    else inputs.append(element('p', 'Waiting for the page to load…', 'muted'));
    if (state.mode === 'page') inputs.append(element('p', 'Uses page text from the start through the current visible text; anything below your current viewport is excluded. Refreshes when you select Generate lab. For long pages, older text is trimmed first to keep the latest section and room for notes.', 'caption'));
    if (state.mode === 'selection') inputs.append(element('p', 'Highlight a passage on the page before generating.', 'muted'));
    if (state.mode === 'visible') inputs.append(element('p', 'Scroll to the section you want before generating.', 'muted'));
  } else if (!hasPage) {
    inputs.append(element('p', 'Open a webpage to use it alongside your notes.', 'muted'));
  }
  const notes = element('textarea');
  notes.id = 'lab-notes';
  const notesLabel = element('label', state.mode === 'notes' ? 'Paste study text' : 'Paste additional notes (optional)', 'lab-label');
  notesLabel.htmlFor = notes.id;
  notes.placeholder = state.mode === 'notes' ? 'Paste a passage to study…' : 'Add notes or examples to connect with this reading…';
  notes.rows = state.mode === 'notes' ? 7 : 4;
  notes.maxLength = 22000;
  notes.value = state.notes || '';
  const summary = element('p', '', 'caption');
  summary.id = 'lab-summary';
  function updateSource() {
    state.notes = notes.value;
    simulate.disabled = generate.disabled = !canGenerate();
    state.sourceLabel = source.selectedOptions[0].textContent +
      (state.mode !== 'notes' && state.notes.trim() ? ' + pasted notes' : '');
    summary.textContent = state.sourceLabel + ' · Interactive tools or ' + providerLabel();
  }
  notes.oninput = updateSource;
  updateSource();
  const focus = element('input');
  focus.id = 'lab-focus';
  focus.maxLength = 120;
  focus.placeholder = 'Leave blank to cover the whole reading';
  focus.value = state.focus || '';
  focus.oninput = () => { state.focus = focus.value; };
  const focusLabel = element('label', 'Focus on one skill (optional)', 'lab-label');
  focusLabel.htmlFor = focus.id;
  inputs.append(focusLabel, focus, notesLabel, notes, summary);
  panel.append(inputs);
  if (state.error) {
    const error = element('p', state.error, 'error');
    error.setAttribute('role', 'alert');
    panel.append(error);
  }
  const scope = settings?.configured ? 'Gemini reads up to 9,000 characters and Ollama reads up to 4,000.' :
    'Ollama reads up to 4,000 characters on this device.';
  panel.append(generate, simulate, element('p','Simulate builds new controls and rules from the passage, even when a built-in lab exists.','caption'),
    element('p', scope + ' Changing pages clears the lab and keeps your pasted text.', 'caption'),
    button(settings?.configured ? 'Manage models' : 'Connect Gemini or check Ollama', 'text-button', () => selectView('settings')));
  showSavedLabs(panel, true);
}

async function startLab(state,simulate=false) {
  if (state !== labState || state.busy) return;
  state.busy = true;
  state.error = '';
  refreshLab();
  try {
    const result = await api.buildLab({ ...context(currentTab()), mode: state.mode,
      notes: state.notes, focus: state.focus, simulate, minutes: studyProfile.dailyMinutes });
    if (state !== labState || !result) return;
    state.result = result;
    const prior = readSavedLabs().find(item => JSON.stringify(item.deck) === JSON.stringify(reviewDeck(result.value)));
    startRound(state, prior);
  } catch (error) {
    state.error = errorText(error);
  } finally {
    state.busy = false;
    if (state === labState) refreshLab(true);
  }
}

function startRound(state, previous) {
  state.previous = previous;
  state.steps = lessonPlan(state.result.value, previous);
  state.index = 0;
  state.summary = null;
  state.saved = false;
  state.error = '';
}

function renderLab(panel, state) {
  const { value: lab, provider, model, notes, cached } = state.result;
  const step = state.steps[state.index];
  if (!step) {
    const row=element('div','','lab-row');
    row.append(element('h2',lab.title),button('New lab','text-button',()=>leaveLab(true)));
    panel.append(row);
    return renderLabResults(panel, state);
  }
  const trial=lab.trials[step.index];
  renderReading(panel,state,step,trial);
  if(lab.practical)renderLessonRoute(panel,state,step);
  else panel.append(element('h2',lab.title),element('p',lab.mission,'muted'));
  if(notes?.length)panel.append(element('p',notes.join('. ')+'.','caption'));
  const rail = element('ol', '', 'lesson-rail');
  state.steps.forEach((item, i) => {
    const marker = element('li', (i < state.index ? '✓ ' : (i + 1) + ' ') + item.name);
    if (i < state.index) marker.className = 'passed';
    if (i === state.index) marker.setAttribute('aria-current', 'step');
    rail.append(marker);
  });
  if (!lab.practical && state.steps.length > 1) panel.append(rail);
  const box = element('div', '', 'lab-box lab-stack');
  box.dataset.activity = step.kind;
  if (!lab.practical) box.append(element('p', 'PART ' + (state.index + 1) + ' OF ' + state.steps.length, 'eyebrow'));
  panel.append(box);
  if (lab.practical) {
    if(step.dialogue)renderReflection(box,state,step,trial);
    else {
      box.append(element('p',trial.situation,'lab-task'));
      renderPrediction(box,step,trial);
      renderPractical(box,state,step,trial);
    }
    renderTutor(panel, state, step, trial);
    if(!state.offline)panel.append(element('p',[trial.source || state.sourceLabel,trial.generated?'Generated practice':'',provider,model,cached?'Reused':''].filter(Boolean).join(' · '),'caption'));
    return;
  }
  if (step.checked) return renderStepFeedback(box, state, step, lab, trial);
  if (step.retry) {
    const cue = element('p', 'Try again · ' + step.retry, 'message');
    cue.setAttribute('role', 'status');
    box.append(cue);
  }
  if (step.kind === 'connect') connectionBoard(box, state, step, lab);
  if (step.kind === 'assemble') tileBoard(box, state, step, trial);
  if (step.kind === 'case') situationBoard(box, state, step, lab);
  if (step.kind === 'memory') recallBoard(box, state, step, lab);
  if (step.kind === 'transfer') {
    box.append(element('strong', lab.transfer));
    const draft = element('textarea');
    draft.id = 'lab-reason';
    draft.maxLength = 800;
    draft.rows = 3;
    draft.value = step.draft;
    const label = element('label', 'How would you respond? Explain your reasoning.');
    label.htmlFor = draft.id;
    const check = button('Compare reasoning', 'primary', () => { step.checked = true; refreshLab(true); });
    check.id = 'lab-check';
    const update = () => { step.draft = draft.value; check.disabled = state.asking || !step.draft.trim(); };
    draft.oninput = update;
    update();
    box.append(label, draft, check);
  }
  if (step.kind !== 'memory') renderTutor(panel, state, step, trial);
}

function renderStepFeedback(box, state, step, lab, trial) {
  if (step.kind === 'transfer') {
    box.append(element('strong', lab.transfer), element('p', step.draft, 'message user'),
      element('p', 'Compare your reasoning', 'lab-label'), element('p', lab.reasoning));
    box.append(element('strong', 'Could you explain this on your own next time?'));
    const choices = element('div', '', 'action-row');
    for (const [text, understood] of [['Yes, I can', true], ['I need more practice', false]]) {
      const choose = button(text, understood ? 'primary' : 'secondary', () => {
        step.understood = understood && !step.helped;
        state.index++;
        refreshLab(true);
      });
      choose.id = understood ? 'apply-yes' : 'apply-review';
      choices.append(choose);
    }
    box.append(choices);
    return;
  }
  const feedback = element('div', '', 'feedback ' + (step.correct ? 'good' : 'bad'));
  feedback.setAttribute('role', 'status');
  feedback.append(element('strong', step.correct ? (step.attempts === 1 ? 'That works' : 'You corrected it') : 'Let’s check the connection'));
  if (step.kind === 'connect') {
    for (const pair of lab.trials) feedback.append(element('p', pair.condition + ' → ' + pair.outcome));
  } else {
    feedback.append(element('p', step.kind === 'assemble' ? step.text : trial.outcome));
  }
  box.append(feedback);
  if (step.kind !== 'connect') box.append(element('p', trial.explanation));
  if (trial.generated) box.append(element('p', 'AI-generated example for this topic', 'caption'));
  box.append(button('Next part', 'primary wide', () => { state.index++; refreshLab(true); }));
}

function renderTutor(panel, state, step, trial) {
  const tutor = element('details', '', 'lab-tutor');
  tutor.open = Boolean(step.open);
  tutor.ontoggle = () => { if (tutor.isConnected) step.open = tutor.open; };
  const content = element('div', '', 'lab-stack');
  tutor.append(element('summary', trial?.kind ? 'Get a hint or review my work' : 'Socratic tutor · Get a clue'), content);
  const lab = state.result.value;
  const hints = lab.practical ? [trial.hint,step.dialogue?
    'Pick one observation. What in the passage would have led you to expect it?':
    'What is the smallest change you could test while keeping everything else the same?'] : trial ? [
    trial.hint || 'Which detail in the cue distinguishes it from the other examples?',
    'Compare “' + trial.condition + '” with “' + lab.trials.find(t => t !== trial).condition + '”. What changes?',
  ] : ['What stays the same in this new situation?', 'Which of the earlier examples is closest? What detail led you there?'];
  const used = step.hints || 0;
  for (const hint of hints.slice(0, used)) content.append(element('p', hint, 'message'));
  if (used < hints.length && !step.running) content.append(button(used ? 'Narrow it down' : 'Show a guiding question', 'secondary', () => {
    step.open = true;
    step.hints = used + 1;
    step.helped = true;
    if (trial) step.misses.push(step.index);
    refreshLab();
  }));
  for (const turn of step.turns) {
    content.append(element('p', turn.question, 'message user'), element('p', turn.reply, 'message'),
      element('span', turn.provider, 'caption'));
  }
  if (step.error) content.append(element('p', step.error, 'error'));
  if ((state.result.remaining > 0 || state.asking) && !step.running) {
    const question = element('textarea');
    question.rows = 2;
    question.maxLength = 400;
    question.value = step.question || '';
    question.disabled = Boolean(state.asking);
    question.placeholder = 'What part feels unclear?';
    question.setAttribute('aria-label', 'Question for the tutor');
    async function requestHelp(review) {
      if (state.asking || (!review && !step.question?.trim()) || !state.result.remaining) return;
      const draft = lab.practical ? [reflectionDraft(step),labAttempt(step,trial)].filter(Boolean).join('\n') : step.draft;
      if (review && !draft.trim()) {
        step.error = 'Enter your work first.';
        refreshLab();
        return;
      }
      state.asking = true;
      step.open = true;
      state.result.remaining--;
      step.error = '';
      refreshLab();
      try {
        const reviewQuestion=step.dialogue?'Review my reasoning. '+(step.dialogue===1?step.reasonPrompt:inquiryPrompts(trial)[2]):'Review my work';
        const turn = await api.askLab({ index: step.index, question: review ? reviewQuestion : step.question, draft, review });
        if (!turn || state !== labState) return;
        step.helped = true;
        if (trial) step.misses.push(step.index);
        step.turns.push(turn);
        if (!review) step.question = '';
      } catch (error) { step.error = errorText(error); }
      finally {
        state.asking = false;
        if (state === labState) {
          refreshLab();
          if (view === 'learn') document.querySelector('.lab-tutor')?.scrollIntoView({ block: 'nearest' });
        }
      }
    }
    const ask = button(state.asking ? 'Thinking…' : 'Ask AI', 'secondary', () => requestHelp(false));
    ask.id = 'ask-ai';
    ask.disabled = state.asking || !step.question?.trim();
    question.oninput = () => { step.question = question.value; ask.disabled = !step.question.trim(); };
    content.append(question, ask);
    if (lab.practical && !state.asking) {
      const review = button('Ask AI to review my work', 'secondary', () => requestHelp(true));
      review.id = 'lab-review';
      content.append(review);
    }
    content.append(element('p', 'Shares this question, ' + (lab.practical ? 'up to 2,000 characters of typed work and results' : 'draft') + ' and lesson context with ' +
      providerLabel() + '. ' + state.result.remaining + ' AI requests left for this lesson.', 'caption'));
  } else content.append(element('p', 'Guiding questions work offline.', 'caption'));
  panel.append(tutor);
}

function renderLabResults(panel, state) {
  const lab = state.result.value;
  const summary = state.summary ??= lessonResult(lab, state.steps, state.previous);
  const header = element('div', '', 'lab-box lab-stack');
  header.append(element('p', 'ROUND ' + summary.rounds + ' COMPLETE', 'eyebrow'),
    element('h2', summary.mastered ? 'Lesson mastered' : lab.practical ? 'Practice progress' : 'Keep building recall'),
    element('p', lab.practical ? 'Each task needs two successful rounds without hints or retries. Open answers use your self-check.' :
      'Two independent rounds per pair and a confident final explanation earn mastery. The memory game is practice.', 'caption'));
  lab.trials.forEach((t, i) => {
    const row = element('div', '', 'lab-row recall-progress');
    row.append(element('span', t.condition), element('strong', summary.streaks[i] + ' / 2'));
    header.append(row);
  });
  panel.append(header, element('h2', 'Next time'), element('p', summary.recommendation));
  if (!summary.mastered) panel.append(element('p', 'After mastery · ' + lab.nextTopic, 'muted'));
  if (state.error) panel.append(element('p', state.error, 'error'));
  if (!state.saved) {
    panel.append(element('strong', 'Save this lesson and your progress?'),
      element('p', 'Stores generated tasks, scores and next steps on this device. Page excerpts, notes, drafts, drawings and chat stay out of the saved record.', 'caption'));
    function save(again) {
      try { saveLesson(summary); }
      catch {
        state.error = 'Could not save on this device. You can still practice this lesson now.';
        refreshLab();
        return;
      }
      state.saved = true;
      state.error = '';
      if (again) startRound(state, summary);
      refreshLab(true);
    }
    const primary = button('Save and practice again', 'primary wide', () => save(true));
    primary.id = 'save-continue';
    const later = button('Save for next time', 'secondary wide', () => save(false));
    later.id = 'save-later';
    panel.append(primary, later, button('Practice without saving', 'text-button', () => {
      startRound(state, summary);
      refreshLab(true);
    }), element('br'), button('Finish without saving', 'text-button', () => leaveLab(false)));
  } else {
    panel.append(element('p', 'Saved on this device. Continue in Learn or History.', 'feedback good'),
      button('Continue practice', 'secondary wide', () => { startRound(state, summary); refreshLab(true); }),
      button('Finish lesson', 'primary wide', () => leaveLab(false)));
  }
}

function showSavedLabs(panel, latestOnly) {
  const list = readSavedLabs();
  if (!list.length) return;
  const section = element('div', '', 'lab-stack saved-lessons');
  section.append(element('h2', latestOnly ? 'Continue learning' : 'Saved lessons'));
  for (const saved of latestOnly ? list.slice(0, 1) : list) {
    const card = element('div', '', 'lab-box lab-stack');
    card.append(element('strong', saved.deck.title),
      element('span', (saved.mastered ? 'Mastered' : saved.independent + ' of ' + saved.streaks.length + (saved.deck.practical ? ' tasks mastered' : ' pairs mastered')) +
        ' · Round ' + saved.rounds, 'caption'),
      element('p', saved.recommendation, 'muted'));
    const open = button('Continue offline', 'secondary', () => {
      if (labState.result && !labState.saved && !window.confirm('Leave this round without saving?')) return;
      api.clearLab(true);
      resetLabView(true);
      labState.result = { value: saved.deck, remaining: 0 };
      labState.offline = true;
      startRound(labState, saved);
      selectView('learn');
      refreshLab(true);
    });
    open.classList.add('resume-lab');
    card.append(open);
    if (!latestOnly) card.append(button('Remove saved lesson', 'text-button', () => {
      if (!window.confirm('Remove the practice cards and progress for this lesson?')) return;
      try {
        localStorage.setItem(SAVED_LABS, JSON.stringify(readSavedLabs().filter(item => item.id !== saved.id)));
        renderHistory();
      } catch { card.append(element('p', 'Could not remove this lesson.', 'error')); }
    }));
    section.append(card);
  }
  if (latestOnly && list.length > 1) section.append(button('All saved lessons', 'text-button', () => selectView('history')));
  panel.append(section);
}
