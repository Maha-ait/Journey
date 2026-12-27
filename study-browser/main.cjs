const { app, BrowserWindow, WebContentsView, ipcMain, Menu, session } = require('electron');
const { readFileSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { randomUUID, createHash } = require('node:crypto');
const { generateQuiz, generateProgrammingQuiz, askPage, explainCode } = require('./study.cjs');
const { compilerInput, runCode } = require('./compiler.cjs');
const { buildLab, coach } = require('./text-lab.cjs');
const { DEFAULT_MODEL, LOCAL_MODEL, localReady } = require('./providers.cjs');

const CHROME_HEIGHT = 94;
const SIDEBAR_WIDTH = 380;
const MAX_TABS = 16;
const BLOCKED_DOMAINS = ['instagram.com', 'instagr.am', 'cdninstagram.com', 'snapchat.com', 'snap.com', 'snapkit.com', 'sc-cdn.net'];
const shellFile = join(__dirname, 'index.html');
const shellUrl = pathToFileURL(shellFile).href;
const captureScript = `(() => {\n${readFileSync(join(__dirname, 'languages.js'), 'utf8')}
${readFileSync(require.resolve('@mozilla/readability/Readability.js'), 'utf8')}
return ${readFileSync(join(__dirname, 'capture.js'), 'utf8')}\n})()`;
const tabs = new Map();
let window;
let activeId;
let nextId = 1;
let sidebarOpen = true;
let sidebarWide = false;
let browsingSession;
let studySession = newSession(process.env.GEMINI_API_KEY?.trim(), DEFAULT_MODEL);
let labSession;
const recentRuns = new Map();
let compilerBusy = false;

function isWebUrl(value) {
  try { return ['http:', 'https:'].includes(new URL(value).protocol); }
  catch { return false; }
}

function blockedHost(value) {
  if (!isWebUrl(value)) return null;
  const host = new URL(value).hostname.toLowerCase().replace(/\.+$/, '');
  return BLOCKED_DOMAINS.some(domain => host === domain || host.endsWith(`.${domain}`)) ? host : null;
}

function addressToUrl(value) {
  const input = String(value ?? '').trim().slice(0, 4000);
  if (!input) return null;
  if (/^https?:/i.test(input)) return isWebUrl(input) ? new URL(input).href : null;
  if (/^(?:localhost|(?:[a-z0-9-]+\.)+[a-z0-9-]+)(?::\d+)?(?:[/?#]\S*)?$/i.test(input)) {
    try { return new URL(`https://${input}`).href; } catch { return null; }
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(input)) return null;
  return `https://www.google.com/search?q=${encodeURIComponent(input)}`;
}

function send(channel, data) {
  if (window && !window.isDestroyed()) window.webContents.send(channel, data);
}

function publish() {
  if (labSession && (activeId !== labSession.tabId || tabs.get(activeId)?.revision !== labSession.revision)) clearLab();
  const cached = studySession.cache;
  if (cached && (activeId !== cached.tabId || tabs.get(activeId)?.revision !== cached.revision)) delete studySession.cache;
  send('browser:state', state());
}

function state() {
  return {
    activeId, sidebarOpen,
    tabs: [...tabs.values()].map(({ id, contents, notice, loading, url, title, revision }) => ({
      id, notice, loading, url: notice?.url ?? url, title, revision,
      canBack: Boolean(notice && url) || contents.navigationHistory.canGoBack(),
      canForward: !notice && contents.navigationHistory.canGoForward(),
    })),
  };
}

function layout() {
  if (!window || window.isDestroyed()) return;
  const [width, height] = window.getContentSize();
  const sidebar = sidebarOpen ? (sidebarWide ? Math.min(680, Math.ceil(width * 0.6)) : SIDEBAR_WIDTH) : 0;
  for (const tab of tabs.values()) {
    tab.view.setVisible(tab.id === activeId && Boolean(tab.url || tab.loading) && !tab.notice);
    if (tab.id === activeId) tab.view.setBounds({
      x: 0, y: CHROME_HEIGHT, width: Math.max(0, width - sidebar),
      height: Math.max(0, height - CHROME_HEIGHT),
    });
  }
}

function showNotice(tab, kind, url, message) {
  tab.notice = { kind, url, message };
  tab.loading = false;
  tab.revision++;
  layout();
  publish();
}

function navigate(tab, url) {
  if (!tab || !isWebUrl(url)) return;
  const host = blockedHost(url);
  if (host) return showNotice(tab, 'blocked', url, `${host} is on your focus list.`);
  tab.notice = null;
  tab.loading = true;
  tab.revision++;
  layout();
  publish();
  tab.contents.loadURL(url).catch(() => {}); // The did-fail-load event reports failures.
}

function shortcuts(contents) {
  contents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.isAutoRepeat) return;
    const key = input.key.toLowerCase();
    const tab = tabs.get(activeId);
    if (input.control && !input.alt && ['l', 't', 'w', 'r'].includes(key)) {
      event.preventDefault();
      if (key === 'l') { window.webContents.focus(); send('browser:focus-address'); }
      if (key === 't') addTab();
      if (key === 'w') closeTab(activeId);
      if (key === 'r') go('reload');
    } else if (input.alt && ['arrowleft', 'arrowright'].includes(key) && tab) {
      event.preventDefault();
      go(key === 'arrowleft' ? 'back' : 'forward');
    }
  });
}

function addTab(url) {
  if (tabs.size >= MAX_TABS) return;
  const view = new WebContentsView({ webPreferences: {
    session: browsingSession, sandbox: true, contextIsolation: true, nodeIntegration: false,
  } });
  view.setVisible(false);
  window.contentView.addChildView(view);
  const contents = view.webContents;
  const tab = { id: nextId++, view, contents, url: '', title: 'New tab', notice: null, loading: false, revision: 0 };
  tabs.set(tab.id, tab);
  activeId = tab.id;
  shortcuts(contents);

  const guardNavigation = (event, legacyUrl) => {
    if (event.isMainFrame === false) return;
    const url = event.url ?? legacyUrl;
    const host = blockedHost(url);
    if (!host && isWebUrl(url)) return;
    event.preventDefault();
    if (host) showNotice(tab, 'blocked', url, `${host} is on your focus list.`);
  };
  contents.on('will-navigate', guardNavigation);
  contents.on('will-redirect', guardNavigation);
  contents.setWindowOpenHandler(({ url }) => {
    if (isWebUrl(url)) addTab(url);
    return { action: 'deny' };
  });
  contents.on('did-start-navigation', details => {
    if (!details.isMainFrame || details.isSameDocument || !isWebUrl(details.url)) return;
    tab.loading = true;
    tab.revision++;
    layout();
    publish();
  });
  function commit(url) {
    if (!isWebUrl(url)) return;
    tab.url = url;
    tab.title = contents.getTitle() || new URL(url).hostname;
    tab.notice = null;
    tab.revision++;
    layout();
    publish();
  }
  contents.on('did-navigate', (_event, url) => commit(url));
  contents.on('did-navigate-in-page', (_event, url, isMainFrame) => { if (isMainFrame) commit(url); });
  contents.on('page-title-updated', (_event, title) => { if (tab.url) { tab.title = title || tab.url; publish(); } });
  contents.on('did-stop-loading', () => { tab.loading = false; layout(); publish(); });
  contents.on('did-fail-load', (_event, errorCode, description, url, isMainFrame) => {
    if (!isMainFrame || errorCode === -3 || tab.notice?.kind === 'blocked') return;
    showNotice(tab, 'error', url, `The page could not load (${description}).`);
  });
  contents.on('render-process-gone', () => {
    showNotice(tab, 'error', tab.url, 'This tab stopped responding. Reload it to try again.');
  });

  if (url) navigate(tab, url);
  else { layout(); publish(); window.webContents.focus(); send('browser:focus-address'); }
}

function closeTab(id) {
  const tab = tabs.get(id);
  if (!tab) return;
  const neighbors = [...tabs.keys()];
  const index = neighbors.indexOf(id);
  tabs.delete(id);
  window.contentView.removeChildView(tab.view);
  tab.contents.close();
  if (tabs.size === 0) return addTab();
  if (id === activeId) activeId = neighbors[index + 1] ?? neighbors[index - 1];
  layout();
  publish();
}

function go(action) {
  const tab = tabs.get(activeId);
  if (!tab) return;
  if (action === 'reload' && (tab.notice?.url || tab.url)) navigate(tab, tab.notice?.url || tab.url);
  if (action === 'back') {
    if (tab.notice) { tab.notice = null; tab.revision++; layout(); publish(); }
    else if (tab.contents.navigationHistory.canGoBack()) tab.contents.navigationHistory.goBack();
  }
  if (action === 'forward' && !tab.notice && tab.contents.navigationHistory.canGoForward()) {
    tab.contents.navigationHistory.goForward();
  }
}

function newSession(key, model) {
  const controller = new AbortController();
  return { key, model, controller, signal: controller.signal };
}

function clearLab() {
  labSession?.controller.abort();
  labSession = undefined;
}

function endStudySession() {
  clearLab();
  studySession.controller.abort();
  studySession = newSession('', DEFAULT_MODEL);
}

async function activeSource(expectedId, revision, mode = 'study') {
  const tab = tabs.get(activeId);
  if (!tab?.url || tab.notice || tab.loading || tab.id !== expectedId || tab.revision !== revision) {
    throw new Error('Open a webpage and let it finish loading, then try again.');
  }
  const code = `(() => { const captureMode = ${JSON.stringify(mode)}; return ${captureScript} })()`;
  const source = await tab.contents.executeJavaScriptInIsolatedWorld(1001, [{ code }]);
  if (tab.id !== activeId || tab.revision !== revision || source?.url !== tab.contents.getURL()) {
    throw new Error('The active page changed. Try again from the page you want to study.');
  }
  return source;
}

async function studySource(tabId, revision, config) {
  const source = await activeSource(tabId, revision);
  config.signal.throwIfAborted();
  if (!source.language && source.text.length < 100) {
    throw new Error('This page has too little readable text. Try an article or documentation page.');
  }
  return source;
}

function handle(channel, callback) {
  ipcMain.handle(channel, (event, ...args) => {
    if (event.sender !== window?.webContents || event.senderFrame?.url !== shellUrl) {
      throw new Error('Only the browser interface can use this action.');
    }
    return callback(...args);
  });
}

handle('browser:get', state);
handle('browser:new', () => addTab());
handle('browser:close', closeTab);
handle('browser:switch', id => { if (tabs.has(id)) { activeId = id; layout(); publish(); } });
handle('browser:go', go);
handle('browser:navigate', value => {
  const url = addressToUrl(value);
  if (!url) return { error: 'Enter a web address or a search phrase.' };
  navigate(tabs.get(activeId), url);
  return {};
});
handle('browser:sidebar', () => { sidebarOpen = !sidebarOpen; layout(); publish(); });
handle('browser:sidebar-layout', wide => {
  sidebarWide = wide === true;
  layout();
});
handle('study:settings', async () => ({
  localReady: await localReady(), localModel: LOCAL_MODEL,
  configured: Boolean(studySession.key), model: studySession.model,
}));
handle('study:start', ({ key, model }) => {
  const nextKey = typeof key === 'string' ? key.trim() : '';
  if (!nextKey || nextKey.length > 300 || typeof model !== 'string' || !/^[a-zA-Z0-9_.-]{1,90}$/.test(model)) {
    throw new Error('Enter a Gemini API key and a valid model name.');
  }
  endStudySession();
  studySession = newSession(nextKey, model);
});
handle('study:end', endStudySession);
handle('study:code-run', async ({ language, code, stdin }) => {
  if (compilerBusy) throw new Error('Wait for the current run to finish.');
  const input = compilerInput(language, code, stdin);
  compilerBusy = true;
  try {
    const result = await runCode(input);
    const runId = randomUUID();
    recentRuns.set(runId, { ...input, result });
    if (recentRuns.size > 8) recentRuns.delete(recentRuns.keys().next().value);
    return { ...result, runId };
  } finally { compilerBusy = false; }
});
handle('study:code-help', ({ language, code, stdin, expected, task, runId, mode }) => {
  const config = studySession;
  if (!['hint', 'answer'].includes(mode)) throw new Error('Choose Hint or Answer.');
  if (typeof expected !== 'string' || expected.length > 1000) throw new Error('Describe the expected result in 1,000 characters or fewer.');
  const input = compilerInput(language, code, stdin, true);
  const run = recentRuns.get(runId);
  const result = run?.language === input.language && run.code === input.code && run.stdin === input.stdin ? run.result : null;
  return explainCode(input, result, expected.trim(), typeof task === 'string' ? task.slice(0, 750) : '', mode, config);
});
handle('study:clear-lab', forget => {
  clearLab();
  if (forget) delete studySession.cache;
});
handle('study:build-lab', async ({ tabId, revision, mode, notes, minutes, focus, simulate }) => {
  if (tabId !== activeId || tabs.get(activeId)?.revision !== revision) throw new Error('The page changed. Try again.');
  clearLab();
  const controller = new AbortController();
  const session = { tabId, revision, controller, turns: new Map() };
  labSession = session;
  try {
    if (!['page', 'visible', 'selection', 'notes'].includes(mode)) throw new Error('Choose a lab source.');
    const pasted = typeof notes === 'string' ? notes.trim().slice(0, 22000) : '';
    const source = mode === 'notes' ? null : await activeSource(tabId, revision, mode);
    const reading = { notes: pasted, page: source?.text, selection: source?.selected, visible: source?.visible }[mode];
    if (!reading) throw new Error(mode === 'selection' ? 'Highlight a passage first or choose Pasted text only.' :
      'No readable text found. Try another section or choose Pasted text only.');
    controller.signal.throwIfAborted();
    const context = { title: mode === 'page' ? source.title : '', codeLanguage: source?.codeLanguage, simulate: simulate===true,
      focus: typeof focus === 'string' ? focus.trim().slice(0, 120) : '' };
    const id = createHash('sha256').update(JSON.stringify([reading, pasted, mode, minutes, context])).digest('hex');
    const cached = studySession.cache;
    if (cached?.id === id) {
      session.lab = cached.result.value;
      return { ...cached.result, cached: true, remaining: cached.remaining };
    }
    const result = await buildLab(reading, minutes, { ...studySession, signal: controller.signal },
      mode === 'notes' ? '' : pasted, mode, context);
    controller.signal.throwIfAborted();
    session.lab = result.value;
    studySession.cache = { tabId, revision, id, result, remaining: 2 };
    return { ...result, remaining: 2 };
  } catch (error) {
    if (controller.signal.aborted) return null;
    if (labSession === session) clearLab();
    throw error;
  }
});
handle('study:ask-lab', async ({ index, question, draft, review }) => {
  const session = labSession;
  if (!session?.lab || session.busy || !Number.isInteger(index)) throw new Error('Open an active trial first.');
  const turns = session.turns.get(index) || [];
  const cached = studySession.cache;
  if (!cached?.remaining) throw new Error('Use the built-in clues for the rest of this lesson.');
  cached.remaining--;
  const signal = session.controller.signal;
  session.busy = true;
  try {
    const turn = await coach(session.lab, index, turns, question, draft, { ...studySession, signal }, review === true);
    signal.throwIfAborted();
    session.turns.set(index, [...turns, turn]);
    return turn;
  } catch (error) {
    if (signal.aborted) return null;
    throw error;
  } finally { session.busy = false; }
});
handle('study:quiz', async ({ tabId, revision, count }) => {
  const config = studySession;
  const source = await studySource(tabId, revision, config);
  if (source.language) return generateProgrammingQuiz(source, config);
  return generateQuiz(source, [3, 5, 8].includes(count) ? count : 5, config);
});
handle('study:chat', async ({ tabId, revision, question, history }) => {
  const config = studySession;
  const source = await studySource(tabId, revision, config);
  return askPage(source, question, history, config);
});

app.whenReady().then(() => {
  try { rmSync(join(app.getPath('userData'), 'gemini-settings.json'), { force: true }); }
  catch { console.warn('The previous version’s Gemini settings file could not be removed.'); }
  Menu.setApplicationMenu(null);
  browsingSession = session.fromPartition('persist:study-browser-web');
  browsingSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  browsingSession.setPermissionCheckHandler(() => false);
  browsingSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (details, callback) => {
    const host = blockedHost(details.url);
    callback({ cancel: Boolean(host) });
    if (host && details.resourceType === 'mainFrame') {
      const tab = [...tabs.values()].find(entry => entry.contents.id === details.webContentsId);
      if (tab) showNotice(tab, 'blocked', details.url, `${host} is on your focus list.`);
    }
  });

  window = new BrowserWindow({
    width: 1330, height: 865, minWidth: 850, minHeight: 590, title: 'Study Browser',
    backgroundColor: '#f8f7fc',
    webPreferences: { preload: join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.on('will-frame-navigate', event => {
    if (!['about:srcdoc', 'about:blank'].includes(event.url)) event.preventDefault();
  });
  window.webContents.session.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_details, callback) => {
    callback({ cancel: true });
  });
  shortcuts(window.webContents);
  window.on('resize', layout);
  window.on('close', () => {
    endStudySession();
    for (const tab of tabs.values()) tab.contents.close();
    tabs.clear();
  });
  window.loadFile(shellFile);
  addTab();
});

app.on('window-all-closed', () => app.quit());
