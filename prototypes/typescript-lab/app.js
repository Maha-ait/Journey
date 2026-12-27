(function () {
  const $ = id => document.getElementById(id);
  const commands = ['tsc --init', 'tsc --watch', 'tsc --noEmit'];
  const state = {
    tsconfig: false,
    watching: false,
    tried: new Set(),
    history: [],
    historyIndex: 0,
    aiConfigured: false,
    aiBusy: false,
    aiLab: null,
    aiAnswers: {},
    aiError: '',
    aiMessage: '',
  };

  function line(text, className = '') {
    const item = document.createElement('span');
    item.className = `line ${className}`.trim();
    item.textContent = text;
    $('terminal').append(item);
    $('terminal').scrollTop = $('terminal').scrollHeight;
  }

  function write(text, className = '') {
    String(text).split('\n').forEach(part => line(part, className));
  }

  function setStatus(text) {
    $('status-text').textContent = text;
  }

  function renderProjectState() {
    $('tsconfig-state').textContent = state.tsconfig ? 'tsconfig.json' : 'no tsconfig';
    $('watch-state').textContent = state.watching ? 'watch on' : 'watch off';
  }

  function renderProgress() {
    const count = commands.filter(command => state.tried.has(command)).length;
    $('command-progress').textContent = `${count} / 3`;
    $('progress-fill').style.width = `${count / 3 * 100}%`;
    if (count === 3) setStatus('Lab complete');
  }

  function boot() {
    $('terminal').replaceChildren();
    write('TS Command Lab · virtual project', 'dim');
    write('Files: src/index.ts, package.json', 'dim');
    write('Type "help" to see the three commands.\n');
    renderProjectState();
    renderProgress();
  }

  function commandHelp() {
    write('Available commands:');
    write('  tsc --init      create tsconfig.json');
    write('  tsc --watch     compile when files change');
    write('  tsc --noEmit    type-check only');
    write('  tsc             emit JavaScript');
    write('  cat tsconfig.json');
    write('  ls / clear / stop');
  }

  function mark(command) {
    state.tried.add(command);
    renderProgress();
  }

  function run(raw) {
    const command = raw.trim();
    if (!command) return;
    state.history.push(command);
    state.historyIndex = state.history.length;
    line(`ts-lab $ ${command}`, 'cmd');

    if (command === 'help') { commandHelp(); return; }
    if (command === 'clear') { boot(); return; }
    if (command === 'ls') {
      write('src/index.ts');
      write('package.json');
      if (state.tsconfig) write('tsconfig.json');
      write('src/index.js' + (state.tsconfig ? ' (after tsc)' : ''), 'dim');
      return;
    }
    if (command === 'tsc --init') {
      if (state.tsconfig) { write('tsconfig.json already exists.', 'warn'); return; }
      state.tsconfig = true;
      mark(command);
      write('Created a new tsconfig.json with default options.', 'ok');
      write('target: ES2022 · module: commonjs · strict: true', 'dim');
      renderProjectState();
      write('Next: try "tsc --noEmit" or "tsc --watch".\n');
      return;
    }
    if (command === 'tsc --watch') {
      if (!state.tsconfig) { write('error TS5057: Cannot find a tsconfig.json file at the current directory.', 'err'); write('Run "tsc --init" first.\n'); return; }
      if (state.watching) { write('Watch mode is already running. Type "stop" to stop it.', 'warn'); return; }
      state.watching = true;
      mark(command);
      renderProjectState();
      write('[watch] Starting compilation in watch mode...', 'ok');
      write('src/index.ts(2,7): error TS2322: Type \'string\' is not assignable to type \'number\'.', 'err');
      write('[watch] Found 1 error. Watching for file changes...', 'warn');
      write('Type "stop" to end watch mode.\n');
      return;
    }
    if (command === 'stop') {
      if (!state.watching) { write('Watch mode is not running.', 'dim'); return; }
      state.watching = false;
      renderProjectState();
      write('[watch] Watch mode stopped.', 'ok');
      return;
    }
    if (command === 'tsc --noEmit') {
      if (!state.tsconfig) { write('error TS5057: Cannot find a tsconfig.json file at the current directory.', 'err'); write('Run "tsc --init" first.\n'); return; }
      mark(command);
      write('src/index.ts(2,7): error TS2322: Type \'string\' is not assignable to type \'number\'.', 'err');
      write('Found 1 error. No files were emitted.\n', 'warn');
      return;
    }
    if (command === 'tsc') {
      if (!state.tsconfig) { write('error TS5057: Cannot find a tsconfig.json file at the current directory.', 'err'); return; }
      write('src/index.js', 'ok');
      write('Emitted 1 JavaScript file. The type error remains a problem.', 'warn');
      return;
    }
    if (command === 'cat tsconfig.json') {
      if (!state.tsconfig) { write('cat: tsconfig.json: No such file or directory', 'err'); return; }
      write('{', 'dim');
      write('  "compilerOptions": {', 'dim');
      write('    "target": "ES2022",', 'dim');
      write('    "module": "commonjs",', 'dim');
      write('    "strict": true', 'dim');
      write('  },', 'dim');
      write('  "include": ["src"]', 'dim');
      write('}', 'dim');
      return;
    }
    write(`command not found: ${command}`, 'err');
    write('Type "help" for the available commands.\n', 'dim');
  }

  function renderAiStatus() {
    $('ai-setup').hidden = state.aiConfigured;
    $('ai-build').hidden = false;
    $('ai-source').textContent = state.aiLab?.source || (state.aiConfigured ? 'gemini ready' : 'built-in / ollama');
    $('ai-model').textContent = state.aiLab?.model || '';
    $('ai-message').textContent = state.aiBusy ? 'Building the three-command lesson…' : state.aiMessage;
    $('ai-error').hidden = !state.aiError;
    $('ai-error').textContent = state.aiError;
    $('build-lab').disabled = state.aiBusy;
    $('build-lab').textContent = state.aiBusy ? 'Building…' : 'Build lesson with Gemini → Ollama';
  }

  const CACHE_KEY = 'ts-command-lab-v1';

  function readCachedLab() {
    try {
      const value = JSON.parse(localStorage.getItem(CACHE_KEY));
      return value && Array.isArray(value.lab?.levels) && value.lab.levels.length === 3 ? value : null;
    } catch { return null; }
  }

  function cacheLab() {
    if (!state.aiLab) return;
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({
        lab: state.aiLab,
        source: state.aiLab.source,
        model: state.aiLab.model,
      }));
    } catch { /* Keep the session copy. */ }
  }

  function node(tag, text, className) {
    const item = document.createElement(tag);
    if (text) item.textContent = text;
    if (className) item.className = className;
    return item;
  }

  function answer(key, index, correctIndex, explanation) {
    state.aiAnswers[key] = index;
    renderLab();
    const feedback = [...document.querySelectorAll(`[data-ai-key="${key}"]`)].find(item => item.classList.contains('feedback'));
    feedback?.focus?.();
  }

  function renderLab() {
    const output = $('lab-output');
    output.replaceChildren();
    if (!state.aiLab) return;
    const lab = state.aiLab;
    const score = lab.levels.filter((_, index) => state.aiAnswers[`level-${index}`] === lab.levels[index].correctIndex).length;
    const summary = node('div', '', 'lab-score');
    summary.append(node('strong', `${score} / ${lab.levels.length}`), node('span', 'levels correct', 'caption'));
    output.append(summary, node('p', lab.objective, 'muted'));

    lab.levels.forEach((level, index) => {
      const key = `level-${index}`;
      const card = node('section', '', 'level-card');
      const head = node('div', '', 'level-head');
      const title = node('div');
      title.append(node('p', `LEVEL ${index + 1}`, 'eyebrow'), node('h3', level.title), node('p', level.command, 'level-command'));
      head.append(title, node('span', `${index + 1} / ${lab.levels.length}`, 'caption'));
      card.append(head, node('p', level.prompt, 'level-prompt'));
      const options = node('div', '', 'options');
      const answered = state.aiAnswers[key];
      level.options.forEach((option, optionIndex) => {
        const choice = node('button', option, 'option');
        choice.type = 'button';
        choice.dataset.aiKey = key;
        if (answered !== undefined) {
          choice.disabled = true;
          if (optionIndex === level.correctIndex) choice.classList.add('correct');
          if (optionIndex === answered && optionIndex !== level.correctIndex) choice.classList.add('wrong');
        }
        choice.addEventListener('click', () => answer(key, optionIndex, level.correctIndex, level.explanation));
        options.append(choice);
      });
      card.append(options);
      const feedback = node('div', '', 'feedback');
      feedback.dataset.aiKey = key;
      feedback.hidden = answered === undefined;
      feedback.className = `feedback${answered !== undefined && answered !== level.correctIndex ? ' bad' : ''}`;
      feedback.textContent = answered === undefined ? '' :
        `${answered === level.correctIndex ? 'Correct.' : 'Not quite.'} ${level.explanation} Hint: ${level.hint}`;
      feedback.tabIndex = -1;
      card.append(feedback);
      output.append(card);
    });

    const cards = node('div', '', 'command-cards');
    lab.commandCards.forEach(card => {
      const row = node('div', '', 'command-row');
      row.append(node('code', card.command), node('span', card.purpose, 'caption'));
      cards.append(row);
    });
    output.append(cards);
  }

  async function checkStatus() {
    try {
      const response = await fetch('/api/status');
      const data = await response.json();
      state.aiConfigured = Boolean(data.gemini);
      state.aiMessage = data.gemini
        ? `Primary: ${data.geminiModel} · fallback: ${data.ollamaModel}`
        : `No Gemini key. Builder will try Ollama ${data.ollamaModel}, then built-in.`;
    } catch {
      state.aiMessage = 'Builder status unavailable. Built-in lesson available.';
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
        body: JSON.stringify({ geminiKey: key }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not save the key.');
      $('gemini-key').value = '';
      state.aiError = '';
      state.aiConfigured = true;
      state.aiMessage = 'Gemini key connected. Ollama remains the fallback.';
    } catch (error) {
      state.aiError = error.message;
    } finally {
      $('save-key').disabled = false;
      renderAiStatus();
    }
  }

  async function buildLab() {
    if (state.aiBusy) return;
    state.aiBusy = true;
    state.aiError = '';
    state.aiMessage = '';
    state.aiLab = null;
    state.aiAnswers = {};
    renderAiStatus();
    renderLab();
    try {
      const response = await fetch('/api/build-lab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: 'TypeScript basics commands: tsc --init, tsc --watch, tsc --noEmit' }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not build the lesson.');
      state.aiLab = data.lab;
      state.aiLab.source = data.source;
      state.aiLab.model = data.model || '';
      state.aiMessage = data.source === 'built-in'
        ? `Built-in fallback used. ${data.notes?.join(' ') || 'Connect Gemini or start Ollama for a generated lesson.'}`
        : `Built by ${data.source}.`;
      cacheLab();
    } catch (error) {
      state.aiError = error.message;
    } finally {
      state.aiBusy = false;
      renderAiStatus();
      renderLab();
    }
  }

  $('terminal-form').addEventListener('submit', event => {
    event.preventDefault();
    const input = $('command-input');
    run(input.value);
    input.value = '';
  });
  $('command-input').addEventListener('keydown', event => {
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      state.historyIndex = Math.max(0, state.historyIndex - 1);
      $('command-input').value = state.history[state.historyIndex] || '';
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      state.historyIndex = Math.min(state.history.length, state.historyIndex + 1);
      $('command-input').value = state.history[state.historyIndex] || '';
    }
  });
  document.querySelectorAll('.command-card').forEach(card => {
    card.addEventListener('click', () => {
      $('command-input').value = card.dataset.command;
      $('command-input').focus();
    });
  });
  $('clear-terminal').addEventListener('click', boot);
  $('save-key').addEventListener('click', saveKey);
  $('build-lab').addEventListener('click', buildLab);
  $('gemini-key').addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); saveKey(); }
  });

  boot();
  checkStatus();
  const cached = readCachedLab();
  if (cached) {
    state.aiLab = cached.lab;
    state.aiLab.source = cached.source || 'cached';
    state.aiLab.model = cached.model || '';
    state.aiMessage = `Cached ${state.aiLab.source} lesson. Use the build button to regenerate.`;
    renderAiStatus();
    renderLab();
  } else {
    buildLab();
  }
})();
