(function () {
  const {
    solutions, indicators, phForSolution, solutionReadings, classifyPH,
    indicatorColor, indicatorLabel, titrationPH, titrationCurve, equivalenceVolume,
    hydrolysisText, explainBuiltIn, round,
  } = window.ChemLab;

  const $ = id => document.getElementById(id);
  const state = {
    mode: 'solution',
    solution: 'hcl',
    concentration: 0.1,
    indicator: 'phenolphthalein',
    volume: 100,
    baseConc: 0.1,
    added: 0,
    prediction: null,
    predictionLocked: false,
    tutorText: '',
    tutorSource: '',
    tutorBusy: false,
    aiConfigured: false,
    aiBusy: false,
    aiLab: null,
    aiAnswers: {},
    aiError: '',
  };

  function fillSelects() {
    $('solution').replaceChildren(...Object.values(solutions).map(solution => {
      const option = document.createElement('option');
      option.value = solution.id;
      option.textContent = `${solution.name} (${solution.formula})`;
      return option;
    }));
    $('indicator').replaceChildren(...Object.values(indicators).map(indicator => {
      const option = document.createElement('option');
      option.value = indicator.id;
      option.textContent = indicator.name;
      return option;
    }));
    $('solution').value = state.solution;
    $('indicator').value = state.indicator;
  }

  function isAcid(id) {
    return solutions[id]?.kind === 'strongAcid' || solutions[id]?.kind === 'weakAcid';
  }

  function syncTitrationSolution() {
    if (state.mode !== 'titration') return;
    if (!isAcid(state.solution)) state.solution = 'hcl';
    [...$('solution').options].forEach(option => { option.disabled = !isAcid(option.value); });
    $('solution').value = state.solution;
  }

  function currentPH() {
    return state.mode === 'titration'
      ? titrationPH({
        acidId: state.solution,
        acidConc: state.concentration,
        acidVolume: state.volume,
        baseConc: state.baseConc,
        addedVolume: state.added,
      })
      : phForSolution(state.solution, state.concentration);
  }

  function formatM(value) {
    if (!Number.isFinite(value) || value <= 0) return '0 M';
    const exponent = Math.floor(Math.log10(value));
    const mantissa = value / Math.pow(10, exponent);
    const superscript = String(exponent).replace(/-/g, '⁻').replace(/\d/g, digit => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(digit)]);
    return `${mantissa.toFixed(1)} × 10${superscript} M`;
  }

  function indicatorCopy(indicator, ph) {
    if (indicator === 'phenolphthalein') {
      return ph < 8.2 ? 'Phenolphthalein is colourless below pH 8.2.' : ph < 10 ? 'Phenolphthalein is pale pink in the transition range.' : 'Phenolphthalein is deep pink above pH 10.';
    }
    if (indicator === 'methylOrange') {
      return ph < 3.1 ? 'Methyl orange is red below pH 3.1.' : ph < 4.4 ? 'Methyl orange is orange in its transition range.' : 'Methyl orange is yellow above pH 4.4.';
    }
    if (indicator === 'bromothymol') {
      return ph < 6 ? 'Bromothymol blue is yellow below pH 6.' : ph < 7.6 ? 'Bromothymol blue is green in its transition range.' : 'Bromothymol blue is blue above pH 7.6.';
    }
    return 'Universal indicator moves from red in acid to violet in base.';
  }

  function predictionFeedback(ph) {
    if (!state.predictionLocked || state.prediction === null) {
      return { text: 'Make a prediction, then lock it to compare with the meter.', tone: '' };
    }
    const difference = Math.abs(state.prediction - ph);
    const tone = difference <= 0.3 ? 'good' : difference <= 0.8 ? 'warn' : 'bad';
    const verdict = tone === 'good' ? 'Close.' : tone === 'warn' ? 'Nearly there.' : 'Worth revisiting.';
    return {
      text: `${verdict} You predicted ${state.prediction.toFixed(1)}; the meter reads ${ph.toFixed(2)}. Difference: ${difference.toFixed(2)} pH units.`,
      tone,
    };
  }

  function updateBeaker(ph) {
    const color = indicatorColor(state.indicator, ph);
    const liquid = $('beaker-liquid');
    liquid.style.background = color;
    liquid.style.height = state.mode === 'titration' ? `${50 + Math.min(15, state.added / 120 * 15)}%` : '55%';
    const solution = solutions[state.solution];
    $('beaker-caption').textContent = state.mode === 'titration'
      ? `${round(state.concentration, 2)} M ${solution.formula} + NaOH`
      : `${round(state.concentration, 2)} M ${solution.formula}`;
  }

  function updateChart(ph) {
    const panel = $('chart-panel');
    const svg = $('titration-chart');
    panel.hidden = state.mode !== 'titration';
    if (state.mode !== 'titration') return;
    const width = 640;
    const height = 230;
    const left = 48;
    const right = 18;
    const top = 14;
    const bottom = 32;
    const maxVolume = 120;
    const x = volume => left + (volume / maxVolume) * (width - left - right);
    const y = value => top + (1 - value / 14) * (height - top - bottom);
    const curve = titrationCurve({
      acidId: state.solution,
      acidConc: state.concentration,
      acidVolume: state.volume,
      baseConc: state.baseConc,
      maxVolume,
      points: 120,
    });
    const path = curve.map((point, index) => `${index ? 'L' : 'M'}${x(point.volume).toFixed(1)},${y(point.ph).toFixed(1)}`).join(' ');
    const equivalence = equivalenceVolume({
      acidConc: state.concentration,
      acidVolume: state.volume,
      baseConc: state.baseConc,
    });
    const grid = [0, 7, 14].map(value =>
      `<line x1="${left}" y1="${y(value)}" x2="${width - right}" y2="${y(value)}" class="chart-grid"/>` +
      `<text x="${left - 8}" y="${y(value) + 4}" text-anchor="end" class="chart-label">${value}</text>`).join('');
    const ticks = [0, 30, 60, 90, 120].map(value =>
      `<text x="${x(value)}" y="${height - 10}" text-anchor="middle" class="chart-label">${value}</text>`).join('');
    const eqLine = equivalence > 0 && equivalence <= maxVolume
      ? `<line x1="${x(equivalence)}" y1="${top}" x2="${x(equivalence)}" y2="${height - bottom}" class="chart-equivalence"/>` +
        `<text x="${x(equivalence) + 5}" y="${top + 12}" class="chart-label">equivalence</text>`
      : '';
    const current = `<circle cx="${x(state.added)}" cy="${y(ph)}" r="5" class="chart-dot"/>`;
    svg.innerHTML = `
      <rect x="${left}" y="${top}" width="${width - left - right}" height="${height - top - bottom}" class="chart-bg"/>
      ${grid}${ticks}${eqLine}
      <path d="${path}" class="chart-line"/>
      ${current}
      <text x="${width / 2}" y="${height - 2}" text-anchor="middle" class="chart-axis">base added (mL)</text>
      <text x="14" y="${height / 2}" text-anchor="middle" transform="rotate(-90 14 ${height / 2})" class="chart-axis">pH</text>
    `;
    $('equivalence-label').textContent = equivalence > 0 && equivalence <= maxVolume
      ? `Equivalence at ${equivalence.toFixed(1)} mL`
      : 'Equivalence beyond this window';
  }

  function render() {
    syncTitrationSolution();
    const ph = currentPH();
    const readings = solutionReadings(state.solution, state.concentration);
    const solution = solutions[state.solution];
    const classification = classifyPH(ph);
    const color = indicatorColor(state.indicator, ph);
    const prediction = predictionFeedback(ph);

    $('ph-value').textContent = ph.toFixed(2);
    $('poh-value').textContent = (14 - ph).toFixed(2);
    $('h-value').textContent = formatM(readings.hydrogen);
    $('oh-value').textContent = formatM(readings.hydroxide);
    $('indicator-label').textContent = indicatorLabel(state.indicator, ph);
    $('indicator-swatch').style.background = color;
    $('indicator-copy').textContent = indicatorCopy(state.indicator, ph);
    $('hydrolysis').textContent = hydrolysisText(state.solution);
    $('classification').textContent = classification;
    $('classification').className = `badge ${classification.toLowerCase()}`;
    $('ph-marker').style.left = `${Math.min(100, Math.max(0, ph / 14 * 100))}%`;
    $('solution-note').textContent = solution.note;
    $('status-text').textContent = state.mode === 'titration'
      ? `Titration · ${solution.formula} + NaOH`
      : `${classification} · ${solution.formula}`;
    $('concentration-output').textContent = `${round(state.concentration, 2)} M`;
    $('volume-output').textContent = `${state.volume} mL`;
    $('base-output').textContent = `${round(state.baseConc, 2)} M`;
    $('added-output').textContent = `${state.added} mL`;
    $('solution-label').textContent = state.mode === 'titration' ? 'Acid in the beaker' : 'Solution';
    $('titration-controls').hidden = state.mode !== 'titration';
    $('prediction-feedback').textContent = prediction.text;
    $('prediction-feedback').className = `feedback ${prediction.tone}`.trim();
    $('lock-prediction').textContent = state.predictionLocked ? 'Prediction locked' : 'Lock prediction';
    $('lock-prediction').disabled = state.predictionLocked;
    $('ask-tutor').disabled = state.tutorBusy;
    $('tutor-status').textContent = state.tutorBusy ? 'Thinking…' : state.tutorSource;
    $('tutor-output').textContent = state.tutorText;
    updateBeaker(ph);
    updateChart(ph);
  }

  function resetPrediction() {
    state.prediction = null;
    state.predictionLocked = false;
  }

  function setMode(mode) {
    state.mode = mode;
    document.querySelectorAll('.mode').forEach(button => {
      const active = button.dataset.mode === mode;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
    });
    if (mode === 'titration' && !isAcid(state.solution)) state.solution = 'hcl';
    resetPrediction();
    render();
  }

  function lockPrediction() {
    const value = Number($('prediction').value);
    if (!Number.isFinite(value) || value < 0 || value > 14) {
      $('prediction').setCustomValidity('Enter a pH between 0 and 14.');
      $('prediction').reportValidity();
      return;
    }
    $('prediction').setCustomValidity('');
    state.prediction = value;
    state.predictionLocked = true;
    render();
  }

  async function askTutor() {
    if (state.tutorBusy) return;
    state.tutorBusy = true;
    state.tutorText = '';
    state.tutorSource = '';
    render();
    const ph = currentPH();
    const payload = {
      solutionId: state.solution,
      concentration: state.concentration,
      ph,
      mode: state.mode,
      addedVolume: state.added,
      indicator: state.indicator,
      prediction: state.prediction,
    };
    try {
      const response = await fetch('/api/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error('Tutor unavailable');
      const data = await response.json();
      state.tutorText = data.text;
      state.tutorSource = data.source === 'gemini' ? 'Gemini free tier' : 'Built-in explanation';
    } catch {
      state.tutorText = explainBuiltIn({
        solutionId: state.solution,
        concentration: state.concentration,
        ph,
        mode: state.mode,
        addedVolume: state.added,
      });
      state.tutorSource = 'Built-in explanation';
    } finally {
      state.tutorBusy = false;
      render();
    }
  }

  function reset() {
    state.mode = 'solution';
    state.solution = 'hcl';
    state.concentration = 0.1;
    state.indicator = 'phenolphthalein';
    state.volume = 100;
    state.baseConc = 0.1;
    state.added = 0;
    state.tutorText = '';
    state.tutorSource = '';
    state.tutorBusy = false;
    resetPrediction();
    $('solution').value = state.solution;
    $('indicator').value = state.indicator;
    $('concentration').value = state.concentration;
    $('volume').value = state.volume;
    $('base-conc').value = state.baseConc;
    $('added').value = state.added;
    $('prediction').value = '';
    setMode('solution');
  }

  function node(tag, text, className) {
    const item = document.createElement(tag);
    if (text) item.textContent = text;
    if (className) item.className = className;
    return item;
  }

  function renderAiStatus() {
    $('ai-setup').hidden = state.aiConfigured;
    $('ai-build').hidden = !state.aiConfigured;
    $('ai-status').textContent = state.aiConfigured ? 'Gemini free tier connected' : 'Free key required';
    $('ai-status-message').textContent = state.aiBusy
      ? 'Gemini is writing the lesson, checks, hints, and salt cards…'
      : state.aiLab ? `Built by ${state.aiLab.source || 'Gemini'} · ${state.aiLab.model || 'free tier'}` : '';
    $('build-lab').disabled = state.aiBusy;
    $('build-lab').textContent = state.aiBusy ? 'Building…' : 'Build lab with Gemini';
    $('ai-error').hidden = !state.aiError;
    $('ai-error').textContent = state.aiError;
  }

  function answerAi(key, index, correctIndex, explanation) {
    state.aiAnswers[key] = index;
    renderAiLab();
    const feedback = [...document.querySelectorAll(`[data-ai-key="${key}"]`)].find(item => item.classList.contains('ai-feedback'));
    feedback?.focus?.();
  }

  function renderAiLab() {
    const output = $('ai-lab-output');
    output.replaceChildren();
    if (!state.aiLab) return;
    const lab = state.aiLab;
    const summary = node('div', '', 'ai-lab-summary');
    summary.append(node('h3', lab.title), node('p', lab.objective));
    output.append(summary);

    lab.levels.forEach((level, index) => {
      const key = `level-${index}`;
      const card = node('section', '', 'ai-level');
      const head = node('div', '', 'ai-level-head');
      const title = node('div');
      title.append(node('p', `LEVEL ${index + 1}`, 'eyebrow'), node('h4', level.title));
      head.append(title, node('span', `${index + 1} / ${lab.levels.length}`, 'caption'));
      card.append(head, node('p', level.prompt));
      const options = node('div', '', 'ai-options');
      const answered = state.aiAnswers[key];
      level.options.forEach((option, optionIndex) => {
        const choice = node('button', option, 'ai-option');
        choice.type = 'button';
        choice.dataset.aiKey = key;
        if (answered !== undefined) {
          choice.disabled = true;
          if (optionIndex === level.correctIndex) choice.classList.add('correct');
          if (optionIndex === answered && optionIndex !== level.correctIndex) choice.classList.add('wrong');
        }
        choice.addEventListener('click', () => answerAi(key, optionIndex, level.correctIndex, level.explanation));
        options.append(choice);
      });
      card.append(options);
      const feedback = node('div', '', 'ai-feedback');
      feedback.dataset.aiKey = key;
      feedback.hidden = answered === undefined;
      feedback.textContent = answered === undefined ? '' :
        `${answered === level.correctIndex ? 'Correct.' : 'Not quite.'} ${level.explanation} Hint: ${level.hint}`;
      feedback.tabIndex = -1;
      card.append(feedback);
      output.append(card);
    });

    const cards = node('div', '', 'ai-cards');
    lab.saltCards.forEach(card => {
      const item = node('div', '', 'ai-card');
      item.append(node('strong', `${card.formula} · ${card.name}`), node('p', card.reason, 'caption'), node('b', card.behaviour));
      cards.append(item);
    });
    output.append(cards);

    const indicator = node('section', '', 'ai-level');
    indicator.append(node('p', 'INDICATOR CHECK', 'eyebrow'), node('p', lab.indicator.question));
    const indicatorOptions = node('div', '', 'ai-options');
    const indicatorKey = 'indicator';
    const indicatorAnswer = state.aiAnswers[indicatorKey];
    lab.indicator.options.forEach((option, optionIndex) => {
      const choice = node('button', option, 'ai-option');
      choice.type = 'button';
      choice.dataset.aiKey = indicatorKey;
      if (indicatorAnswer !== undefined) {
        choice.disabled = true;
        if (optionIndex === lab.indicator.correctIndex) choice.classList.add('correct');
        if (optionIndex === indicatorAnswer && optionIndex !== lab.indicator.correctIndex) choice.classList.add('wrong');
      }
      choice.addEventListener('click', () => answerAi(indicatorKey, optionIndex, lab.indicator.correctIndex, lab.indicator.explanation));
      indicatorOptions.append(choice);
    });
    indicator.append(indicatorOptions);
    const indicatorFeedback = node('div', '', 'ai-feedback');
    indicatorFeedback.dataset.aiKey = indicatorKey;
    indicatorFeedback.hidden = indicatorAnswer === undefined;
    indicatorFeedback.textContent = indicatorAnswer === undefined ? '' :
      `${indicatorAnswer === lab.indicator.correctIndex ? 'Correct.' : 'Not quite.'} ${lab.indicator.explanation}`;
    indicatorFeedback.tabIndex = -1;
    indicator.append(indicatorFeedback);
    output.append(indicator);
  }

  async function checkAiStatus() {
    try {
      const response = await fetch('/api/status');
      const data = await response.json();
      state.aiConfigured = Boolean(data.configured);
    } catch {
      state.aiConfigured = false;
    }
    renderAiStatus();
  }

  async function saveKey() {
    const key = $('gemini-key').value.trim();
    if (!key) {
      state.aiError = 'Paste a free Gemini API key first.';
      renderAiStatus();
      $('gemini-key').focus();
      return;
    }
    $('save-key').disabled = true;
    try {
      const response = await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not save the key.');
      $('gemini-key').value = '';
      state.aiError = '';
      state.aiConfigured = true;
      renderAiStatus();
    } catch (error) {
      state.aiError = error.message;
    } finally {
      $('save-key').disabled = false;
      renderAiStatus();
    }
  }

  async function buildAiLab() {
    if (state.aiBusy) return;
    const topic = $('ai-topic').value.trim();
    if (!topic) {
      state.aiError = 'Enter a lab topic.';
      renderAiStatus();
      return;
    }
    state.aiBusy = true;
    state.aiError = '';
    state.aiLab = null;
    state.aiAnswers = {};
    renderAiStatus();
    renderAiLab();
    try {
      const response = await fetch('/api/build-lab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 401) state.aiConfigured = false;
        throw new Error(data.error || 'Could not build the lab.');
      }
      state.aiLab = data.lab;
      state.aiLab.source = data.source;
      state.aiLab.model = data.model;
    } catch (error) {
      state.aiError = error.message;
    } finally {
      state.aiBusy = false;
      renderAiStatus();
      renderAiLab();
    }
  }

  fillSelects();

  document.querySelectorAll('.mode').forEach(button => {
    button.addEventListener('click', () => setMode(button.dataset.mode));
  });
  document.querySelectorAll('.salt-guide [data-solution]').forEach(button => {
    button.addEventListener('click', () => {
      state.mode = 'solution';
      state.solution = button.dataset.solution;
      $('solution').value = state.solution;
      resetPrediction();
      state.tutorText = '';
      setMode('solution');
    });
  });
  $('solution').addEventListener('change', () => {
    state.solution = $('solution').value;
    resetPrediction();
    state.tutorText = '';
    render();
  });
  $('indicator').addEventListener('change', () => {
    state.indicator = $('indicator').value;
    resetPrediction();
    render();
  });
  $('concentration').addEventListener('input', () => {
    state.concentration = Number($('concentration').value);
    resetPrediction();
    render();
  });
  $('volume').addEventListener('input', () => {
    state.volume = Number($('volume').value);
    resetPrediction();
    render();
  });
  $('base-conc').addEventListener('input', () => {
    state.baseConc = Number($('base-conc').value);
    resetPrediction();
    render();
  });
  $('added').addEventListener('input', () => {
    state.added = Number($('added').value);
    resetPrediction();
    render();
  });
  $('prediction').addEventListener('input', () => $('prediction').setCustomValidity(''));
  $('lock-prediction').addEventListener('click', lockPrediction);
  $('ask-tutor').addEventListener('click', askTutor);
  $('reset').addEventListener('click', reset);
  $('save-key').addEventListener('click', saveKey);
  $('build-lab').addEventListener('click', buildAiLab);
  $('gemini-key').addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); saveKey(); }
  });

  render();
  checkAiStatus();
})();
