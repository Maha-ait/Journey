const { app } = require('electron');
const { mkdtempSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { setTimeout: sleep } = require('node:timers/promises');

const reading = 'Legato links neighboring notes smoothly. Staccato leaves a short gap between successive notes.';
const fixture = {
  title: 'Articulation test', mission: 'Predict the sound of a short melody.',
  control: 'Marking', measurement: 'Sound',
  trials: [
    { condition: 'Legato', outcome: 'Connected', passage: 1, hint: 'How do the notes meet?', explanation: 'Notes join.' },
    { condition: 'Staccato', outcome: 'Separated', passage: 1, hint: 'What happens between notes?', explanation: 'There is a gap.' },
  ],
  transfer: 'How would you mark a smooth phrase?', reasoning: 'Use legato.', transferPassage: 1,
};
const requests = [];
let aborted = false;
let pending = false;
let practical;
let lastFormat;
delete process.env.GEMINI_API_KEY;
process.env.OLLAMA_MODEL = 'qwen3:8b';
app.setPath('userData', mkdtempSync(join(tmpdir(), 'study-browser-test-')));
app.disableHardwareAcceleration();
global.fetch = async (url, options) => {
  if (url.endsWith('/tags')) return Response.json({ models: [{ name: 'qwen3:8b' }] });
  assert.equal(url, 'http://127.0.0.1:11434/api/chat');
  const body = JSON.parse(options.body);
  lastFormat = body.format;
  requests.push(JSON.parse(body.messages[1].content));
  if (pending) return new Promise((_, reject) => options.signal.addEventListener('abort', () => {
    aborted = true;
    reject(options.signal.reason);
  }));
  const content = body.format ? JSON.stringify(practical || fixture) :
    practical ? 'Your reading connects the light to hope. Explain why the empty chair matters.' : 'Which space between notes matters here?';
  return Response.json({ message: { content } });
};
const server = createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end('<title>Music</title><main><p id="passage">' + reading +
    '</p><p>Extra context about articulating notes.</p><textarea>PRIVATE</textarea><p hidden>PRIVATE</p>' +
    '<p style="margin-top:2000px">An offscreen passage about tempo and the speed of performing a song.</p></main>');
});
const errors = [];
const timeout = setTimeout(() => { console.error('Browser test timed out'); app.exit(1); }, 160000);
app.on('browser-window-created', (_, win) => {
  win.webContents.setBackgroundThrottling(false);
  win.hide();
  win.webContents.on('console-message', details => { if (details.level === 'error') errors.push(details.message); });
  win.webContents.once('did-finish-load', () => run(win).then(() => {
    console.log('Electron browser lab flow passed.');
    clearTimeout(timeout);
    app.exit(0);
  }).catch(error => { console.error(error, errors); app.exit(1); }));
});
async function run(win) {
  const js = code => win.webContents.executeJavaScript(code);
  const click = selector => js('document.querySelector(' + JSON.stringify(selector) + ').click()');
  const newLab = () => js('Array.from(document.querySelectorAll("#learn-view button")).find(b => b.textContent.trim() === "New lab").click()');
  async function reflect(mark=false) {
    await until('document.querySelector("#lab-reflection")');
    assert.equal(await js('document.querySelector("#reason-next").disabled'),true);
    await fill('#lab-reflection','Private explanation from the learner.');
    await click('#reason-next');
    await until('document.querySelector(".inquiry-question")');
    await fill('#lab-reflection','Private transfer example.');
    await click('#reason-next');
    await click(mark?'#reason-review':'#reason-finish');
  }
  const fill = async (selector, value) => {
    await until('document.querySelector(' + JSON.stringify(selector) + ')');
    return js('(() => {const el = document.querySelector(' + JSON.stringify(selector) +
      '); el.value = ' + JSON.stringify(value) + '; el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input"));})()');
  };
  async function until(expr, limit = 100) {
    for (let i = 0; i < limit; i++) {
      if (await js('Boolean(' + expr + ')')) return;
      await sleep(80);
    }
    throw new Error(expr + ' timed out. ' + await js('document.querySelector("#sidebar").innerText'));
  }
  await until('window.browser && settings && currentTab()');
  await fill('#welcome-name', 'Test');
  for (let i = 0; i < 3; i++) await click('#welcome-next');
  await fill('#lab-notes', reading);
  await click('#generate-lab');
  await until('document.querySelector("#lab-check")');
  assert.equal(requests[0].passages[0].text, reading);
  assert.equal(await js('document.querySelectorAll(".lesson-rail li").length'), 5);
  await click('#learn-view .text-button');
  await click('#generate-lab');
  await until('document.querySelector("#lab-check")');
  assert.equal(requests.length, 1, 'Repeated build reuses the lesson');
  assert.equal(await js('document.querySelector("#lab-check").disabled'), true);
  assert.equal(await js('document.querySelector("#learn-view").innerText.includes("Notes join.")'), false);
  await click('.lab-tutor summary');
  await fill('.lab-tutor textarea', 'What do I listen for?');
  await click('#ask-ai');
  await until('document.querySelector(".lab-tutor").innerText.includes("Which space")');
  await click('.lab-tutor summary');
  for (let i = 0; i < 2; i++) {
    await click('#left-' + i);
    await click('#right-' + i);
  }
  assert.equal(await js('document.querySelectorAll(".link-board line").length'), 2);
  if (process.argv.includes('--capture')) {
    await sleep(450);
    writeFileSync(join(tmpdir(), 'study-lab-view.png'), (await win.webContents.capturePage()).toPNG());
  }
  await click('#lab-check');
  assert.equal(await js('document.querySelector(".lab-evidence").textContent'), reading);
  await click('#learn-view .primary');
  assert.equal(await js('document.querySelector(".lab-box").dataset.activity'), 'assemble');
  await js('for (const piece of labState.steps[1].pieces) { Array.from(document.querySelectorAll(".tile-tray button")).find(b => b.textContent === piece).click(); }');
  await click('#lab-check');
  await click('#learn-view .primary');
  await js('Array.from(document.querySelectorAll("#lab-predictions button")).find(b => b.textContent === "Connected").click()');
  await click('#lab-check');
  assert.equal(await js('labState.steps[2].checked'), undefined);
  assert.match(await js('document.querySelector(".lab-box").innerText'), /Try again/);
  await js('Array.from(document.querySelectorAll("#lab-predictions button")).find(b => b.textContent === "Separated").click()');
  await click('#lab-check');
  await click('#learn-view .primary');
  assert.equal(await js('document.querySelector(".lab-box").dataset.activity'), 'memory');
  for (let i = 0; i < 2; i++) {
    const indexes = await js('labState.steps[3].cards.flatMap((card,j) => card.i === ' + i + ' ? [j] : [])');
    for (const j of indexes) await click('.memory-card:nth-child(' + (j + 1) + ')');
  }
  await click('#learn-view .primary');
  await fill('#lab-reason', 'My own transfer answer');
  await click('#lab-check');
  await click('#apply-review');
  await until('document.querySelector("#save-later")');
  assert.doesNotMatch(await js('JSON.stringify(localStorage)'), /transfer answer|Staccato|specific reason/);
  await click('#save-later');
  assert.equal(await js('readSavedLabs().length'), 1);
  assert.doesNotMatch(await js('JSON.stringify(localStorage)'), /My own transfer answer|links neighboring|What do I listen/);
  await click('#learn-view .primary');
  await click('.resume-lab');
  await until('document.querySelector(".link-board")');
  assert.equal(await js('labState.previous.rounds'), 1);
  assert.equal(await js('document.querySelector("#ask-ai")'), null);
  assert.equal(requests.length, 2, 'The five parts, save and replay used one build and one explicit AI question');
  await click('#learn-view .text-button');
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const note = 'Piano practice example with two contrasting phrases.';
  await fill('#lab-notes', note);
  await js('window.browser.navigate("http://127.0.0.1:' + server.address().port + '/")');
  await until('canRead(currentTab())');
  assert.equal(await js('document.querySelector("#lab-source").value'), 'page');
  assert.equal(await js('document.querySelector("#lab-notes").value'), note);
  await click('#generate-lab');
  await until('document.querySelector("#lab-check")');
  assert.match(JSON.stringify(requests.at(-1)), /Extra context/);
  assert.equal(requests.at(-1).passages.at(-1).text, note);
  await click('#learn-view .text-button');
  await fill('#lab-source', 'notes');
  await click('#generate-lab');
  await until('document.querySelector("#lab-check")');
  assert.deepEqual(requests.at(-1).passages.map(p => p.text), [note]);
  await click('#learn-view .text-button');
  await fill('#lab-source', 'selection');
  const page = win.contentView.children[0].webContents;
  await page.executeJavaScript('window.getSelection().selectAllChildren(document.querySelector("#passage"))');
  await click('#generate-lab');
  await until('document.querySelector("#lab-check")');
  assert.equal(requests.at(-1).passages[0].text, reading);
  assert.equal(requests.at(-1).passages[1].text, note);
  await click('#learn-view .text-button');
  await fill('#lab-source', 'visible');
  await page.executeJavaScript('window.scrollTo(0,document.body.scrollHeight)');
  await click('#generate-lab');
  await until('document.querySelector("#lab-check")');
  assert.match(requests.at(-1).passages[0].text, /offscreen passage/);
  assert.doesNotMatch(JSON.stringify(requests.at(-1)), /Legato|PRIVATE/);
  assert.equal(requests.at(-1).passages[1].text, note);
  await newLab();
  // Page mode captures from the beginning through the bottom edge of the viewport.
  // Use an isolated fixture and distinct text for every screen so cache hits cannot mask a bad capture.
  await page.executeJavaScript(`(() => {
    document.body.innerHTML = '<main id="capture-fixture"></main>';
    const main = document.querySelector('#capture-fixture');
    main.innerHTML = '<h1>CAPTURE TOP TITLE</h1><p>TOP READABLE PASSAGE alpha beta gamma delta.</p>' +
      '<div style="height:100vh"></div><p>CAPTURE MIDDLE HEADER</p><p>MIDDLE READABLE PASSAGE epsilon zeta eta theta.</p>' +
      '<div id="nested" style="height:120px;overflow:auto"><p>NESTED SCROLLER START.</p><p style="height:260px">NESTED INNER PASSAGE iota kappa lambda mu.</p><p>NESTED INNER FUTURE EXCLUDED.</p></div>' +
      '<div style="height:100vh"></div><p class="capture-bottom">CAPTURE BOTTOM HEADER</p><p>BOTTOM READABLE PASSAGE nu xi omicron pi.</p>' +
      '<p style="display:none">HIDDEN CAPTURE SECRET.</p><p aria-hidden="true">ARIA HIDDEN SECRET.</p>' +
      '<textarea>FORM PRIVATE SECRET.</textarea><div style="height:100vh"></div><p>FUTURE PAGE PASSAGE rho sigma tau upsilon.</p>' +
      '<p id="long">' + ('LONG NODE BEFORE CUTOFF. '.repeat(700)) + 'LONG NODE AFTER CUTOFF MARKER.</p>';
    document.documentElement.style.scrollBehavior = 'auto';
    window.scrollTo(0, 0);
  })()`);
  await fill('#lab-source', 'page');
  const captureAt = async (y, must, mustNot = []) => {
    await page.executeJavaScript('window.scrollTo(0,' + y + ')');
    await click('#generate-lab');
    await until('document.querySelector("#lab-check")');
    const outgoing = JSON.stringify(requests.at(-1));
    for (const marker of must) assert.ok(outgoing.includes(marker), 'expected captured marker: ' + marker + '\n' + outgoing.slice(0, 2400));
    for (const marker of mustNot) assert.ok(!outgoing.includes(marker), 'unexpected captured marker: ' + marker + '\n' + outgoing.slice(0, 2400));
    await newLab();
  };
  const pageHeight = await page.executeJavaScript('innerHeight');
  await captureAt(0, ['CAPTURE TOP TITLE', 'TOP READABLE PASSAGE'], ['MIDDLE READABLE PASSAGE', 'HIDDEN CAPTURE SECRET', 'FORM PRIVATE SECRET']);
  await fill('#lab-source', 'page');
  await captureAt(Math.floor(pageHeight * 1.5), ['TOP READABLE PASSAGE', 'CAPTURE MIDDLE HEADER', 'MIDDLE READABLE PASSAGE'], ['BOTTOM READABLE PASSAGE', 'FUTURE PAGE PASSAGE']);
  await fill('#lab-source', 'page');
  const bottomTop = await page.executeJavaScript('document.querySelector(".capture-bottom").getBoundingClientRect().top + window.scrollY');
  await captureAt(bottomTop - 20, ['CAPTURE TOP TITLE', 'CAPTURE BOTTOM HEADER', 'BOTTOM READABLE PASSAGE'], ['FUTURE PAGE PASSAGE', 'HIDDEN CAPTURE SECRET', 'FORM PRIVATE SECRET']);
  await fill('#lab-source', 'page');
  await captureAt(0, ['CAPTURE TOP TITLE', 'TOP READABLE PASSAGE'], ['MIDDLE READABLE PASSAGE', 'FUTURE PAGE PASSAGE']);
  await fill('#lab-source', 'page');
  const longTop = await page.executeJavaScript('document.querySelector("#long").getBoundingClientRect().top + window.scrollY');
  await page.executeJavaScript('window.scrollTo(0, ' + Math.max(0, longTop - pageHeight / 2) + ')');
  await click('#generate-lab');
  await until('document.querySelector("#lab-check")');
  const longCapture = JSON.stringify(requests.at(-1));
  assert.match(longCapture, /LONG NODE BEFORE CUTOFF/);
  assert.doesNotMatch(longCapture, /LONG NODE AFTER CUTOFF MARKER/);
  await newLab();
  await fill('#lab-source', 'page');
  const nestedTop = await page.executeJavaScript('document.querySelector("#nested").getBoundingClientRect().top + window.scrollY');
  await page.executeJavaScript('window.scrollTo(0, ' + Math.max(0, nestedTop - 200) + '); document.querySelector("#nested").scrollTop = 0');
  await click('#generate-lab');
  await until('document.querySelector("#lab-check")');
  assert.match(JSON.stringify(requests.at(-1)), /NESTED SCROLLER START|NESTED INNER PASSAGE/);
  assert.doesNotMatch(JSON.stringify(requests.at(-1)), /NESTED INNER FUTURE EXCLUDED/);
  await newLab();
  await fill('#lab-source', 'page');
  const nestedMarker = await page.executeJavaScript('document.querySelector("#nested").getBoundingClientRect().top + window.scrollY');
  await page.executeJavaScript('window.scrollTo(0, ' + Math.max(0, nestedMarker - 200) + '); document.querySelector("#nested").scrollTop = document.querySelector("#nested").scrollHeight');
  await click('#generate-lab');
  await until('document.querySelector("#lab-check")');
  assert.match(JSON.stringify(requests.at(-1)), /NESTED INNER FUTURE EXCLUDED/);
  assert.doesNotMatch(JSON.stringify(requests.at(-1)), /FUTURE PAGE PASSAGE/);
  await newLab();
  await fill('#lab-source', 'page');
  await page.executeJavaScript('document.querySelector("#capture-fixture").innerHTML = ' +
    JSON.stringify('<pre><code class="language-ts">console.log("Morning")</code></pre><div style="height:180vh"></div>' +
      '<pre><code class="language-python">print("Future")</code></pre>') + '; window.scrollTo(0, 0)');
  practical = { title: 'Printing', mission: 'Print a message.', nextTopic: 'Interpolation', activities: [
    { kind: 'code', label: 'Print', task: 'Print a greeting', passage: 1, language: 'typescript', starter: '',
      stdin: '', expected: 'Hello', hint: 'Where does console.log write?', explanation: 'Messages appear in the console.' },
  ] };
  await click('#generate-lab');
  await until('document.querySelector("#lab-code")');
  assert.match(JSON.stringify(requests.at(-1)), /Morning/);
  assert.doesNotMatch(JSON.stringify(requests.at(-1)), /Future/);
  assert.deepEqual(lastFormat.properties.activities.items.properties.language.enum, ['typescript']);
  await newLab();
  await page.executeJavaScript('document.querySelector("#capture-fixture").innerHTML = ' +
    JSON.stringify('<p>Output = bundles * pieces - rejects</p><div style="height:175vh"></div><p>Unseen facts below.</p>') +
    '; window.scrollTo(0,0); window.getSelection().selectAllChildren(document.querySelector("#capture-fixture p"))');
  await fill('#lab-source','selection');
  await fill('#lab-notes','');
  const beforeEquation=requests.length;
  await click('#simulate-reading');
  await until('document.querySelector(".sim-stage")');
  assert.equal(requests.length,beforeEquation);
  assert.equal(await js('document.querySelector(".sim-measure strong").textContent'),'7');
  await click('.sim-actions button');
  assert.equal(await js('document.querySelector(".sim-measure strong").textContent'),'11');
  assert.doesNotMatch(await js('document.querySelector(".lab-evidence").textContent'),/Unseen facts/);
  await newLab();
  await fill('#lab-notes',note);
  await fill('#lab-source','page');
  practical = null;
  await page.executeJavaScript('document.querySelector("#capture-fixture").textContent = "CANCELLATION FRESH SOURCE. New information about the page."');
  pending = true;
  const before = requests.length;
  await click('#generate-lab');
  for (let i = 0; i < 100 && requests.length === before; i++) await sleep(40);
  assert.match(JSON.stringify(requests.at(-1)), /CANCELLATION FRESH SOURCE/);
  assert.doesNotMatch(JSON.stringify(requests.at(-1)), /PRIVATE/);
  await click('#new-tab');
  await until('document.querySelector("#lab-notes")');
  assert.equal(await js('document.querySelector("#lab-notes").value'), note);
  assert.doesNotMatch(await js('JSON.stringify(localStorage)'), /Piano practice/);
  assert.equal(aborted, true);
  pending = false;
  async function activity(text, fields) {
    practical = { title: 'Reading practice', mission: 'Apply this idea.', nextTopic: 'Extend the example',
      activities: [{ passage: 1, label: 'Practice', hint: 'What changed?', explanation: 'Compare the two cases.', ...fields }] };
    await fill('#lab-source', 'notes');
    await fill('#lab-notes', text);
    await click('#generate-lab');
    await until('document.querySelector("#lab-check")');
    assert.equal(await js('document.querySelector(".lab-box").dataset.activity'), fields.kind);
    assert.equal(await js('document.querySelector(".lesson-rail")'), null);
    if (process.argv.includes('--capture')) {
      await sleep(450);
      writeFileSync(join(tmpdir(), 'study-lab-' + fields.kind + '.png'), (await win.webContents.capturePage()).toPNG());
    }
  }
  await activity('TypeScript printing with console.log and typed strings.', { kind: 'code', language: 'typescript',
    task: 'Print a greeting', starter: '// TODO print a greeting', stdin: '', expected: 'Welcome!' });
  await fill('#lab-code', 'const greeting: string = "Hello"; console.log(greeting);');
  if (process.argv.includes('--lab-compiler')) {
    await click('#lab-check');
    await until('document.querySelector(".feedback.bad")', 650);
    assert.match(await js('document.querySelector(".feedback.bad").textContent'), /Line 1/);
    await fill('#lab-code', 'const greeting: string = "Welcome!"; console.log(greeting);');
    assert.equal(await js('document.querySelector(".feedback.bad")'), null);
    await click('#lab-check');
    await until('document.querySelector(".feedback.good")', 650);
    await click('.lab-box .lab-stack .primary');
    await reflect();
    await click('#save-later');
    assert.doesNotMatch(await js('JSON.stringify(localStorage)'), /const greeting/);
    await click('#learn-view .primary');
    await click('.resume-lab');
    await until('document.querySelector("#lab-code")');
    assert.equal(await js('document.querySelector("#lab-code").value'), '// TODO print a greeting');
  }
  await newLab();
  await activity('Poem: The empty chair waits.\nI keep the porch light on.', { kind: 'poetry', task: 'What is the speaker feeling?',
    symbolPrompt: 'What might the light stand for?', example: 'The light expresses hope of a return.' });
  assert.match(await js('document.querySelector(".verse").textContent'), /chair waits\.\nI keep/);
  assert.doesNotMatch(await js('document.querySelector(".lab-box").innerText'), /expresses hope/);
  await fill('#lab-answer-0', 'The speaker is waiting.');
  await fill('#lab-answer-1', 'The light symbolizes hope.');
  assert.equal(await js('document.querySelector("#lab-check").disabled'), true);
  await fill('#lab-answer-2', 'porch light');
  await click('.lab-tutor summary');
  await click('#lab-review');
  await until('document.querySelector(".lab-tutor").innerText.includes("empty chair")');
  assert.match(requests.at(-1).attempt, /symbolizes hope/);
  await click('#lab-check');
  await until('document.querySelector(".lab-box").innerText.includes("expresses hope")');
  await newLab();
  await activity('Algebra: solving a linear equation with one unknown.', { kind: 'math', task: 'Solve 4x + 1 = 3',
    work: ['Subtract 1 from both sides.', 'Divide 2 by 4.'], answer: '1/2' });
  assert.equal(await js('document.querySelector(".graph-fields input").value'),'4*x + 1');
  await fill('.graph-tools select','slope');
  assert.match(await js('document.querySelector(".instrument").innerText'),/Slope ≈ 4/);
  await fill('.graph-tools select','intersect');
  assert.match(await js('document.querySelector(".instrument").innerText'),/0\.5/);
  await js('document.querySelector(".lab-whiteboard").scrollIntoView({block:"center"})');
  await sleep(450);
  await until('(() => {const c = document.querySelector(".lab-whiteboard"), r = c.getBoundingClientRect(); return document.elementFromPoint(r.right-90, r.top+r.height/2) === c;})()');
  const xy = await js('(() => { const r = document.querySelector(".lab-whiteboard").getBoundingClientRect(); return {x: Math.round(r.right-90), y: Math.round(r.top+r.height/2)}; })()');
  win.webContents.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, ...xy });
  win.webContents.sendInputEvent({ type: 'mouseMove', button: 'left', modifiers: ['leftButtonDown'], x: xy.x + 20, y: xy.y + 20 });
  win.webContents.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, x: xy.x + 20, y: xy.y + 20 });
  await until('labState.steps[0].strokes.length === 1');
  await click('.board-tools button:nth-child(3)');
  assert.equal(await js('labState.steps[0].strokes.length'), 0);
  await click('.board-tools button:nth-child(4)');
  await fill('#lab-working', '4x = 2');
  await fill('#lab-answer', '2');
  await click('#lab-check');
  await until('document.querySelector(".feedback.bad")');
  assert.equal(await js('labState.steps[0].strokes.length'), 1);
  assert.equal(await js('document.querySelector("#lab-working").value'), '4x = 2');
  await fill('#lab-answer', 'x = 0.5');
  await click('#lab-check');
  await until('document.querySelector(".feedback.good")');
  assert.equal(await js('document.querySelectorAll(".worked-solution li").length'), 2);
  await newLab();
  await activity('A sensor follows the rule output = 5 * input with constant gain.', { kind: 'experiment', task: 'Use a sensor with a fixed gain.',
    min: 0, max: 10, input: 'Current (A)', output: 'Voltage (V)', formula: '5*x', targetInput: 4 });
  await fill('.lab-box input[type=range]', '3');
  await click('.lab-box .secondary');
  assert.match(await js('document.querySelector(".bench-log").innerText'),/Voltage \(V\) = 15/);
  await fill('#lab-answer', '20');
  await click('#lab-check');
  await until('document.querySelector(".feedback.good")');
  await fill('.lab-box input[type=range]', '6');
  assert.match(await js('document.querySelector(".lab-box output").textContent'), /Voltage \(V\) = 30/);
  await newLab();
  await activity('History of a railway from initial proposal through construction and opening.',
    { kind: 'sequence', task: 'Rebuild the timeline.', steps: ['Proposal', 'Construction', 'Opening'] });
  await js('for (let i = 0; i < 3; i++) { const order = labState.steps[0].order; while (order.indexOf(i)>i) document.querySelector(".lab-order").children[order.indexOf(i)].querySelector("button").click(); }');
  await click('#lab-check');
  await until('document.querySelector(".feedback.good")');
  await newLab();
  await activity('Discuss a policy change using both its benefits and its costs.',
    { kind: 'response', task: 'Advise the committee.', questions: ['Who benefits?', 'What does it cost?'], example: 'Compare the costs with the benefits.' });
  await fill('#lab-answer-0', 'Local residents');
  await fill('#lab-answer-1', 'One year of funding');
  await click('#lab-check');
  await until('document.querySelector(".lab-box").innerText.includes("Example response")');
  await newLab();
  await activity('HTML headings and paragraphs tell a browser how to structure text.', {kind:'code',language:'html',
    task:'Create a heading',starter:'',stdin:'',expected:'One heading'});
  await fill('#lab-code','<h1>New page</h1>');
  await until('document.querySelector(".lab-preview").srcdoc.includes("New page")');
  assert.equal(await js('document.querySelector(".lab-preview").getAttribute("sandbox")'),'');
  assert.match(await js('document.querySelector(".lab-box").innerText'),/1 element/);
  await newLab();
  async function workshop(text,kind) {
    await fill('#lab-source','notes');
    await fill('#lab-notes',text);
    await click('#generate-lab');
    await until('document.querySelector(".lab-box")?.dataset.activity === '+JSON.stringify(kind));
    if(process.argv.includes('--capture')){
      await sleep(350);
      writeFileSync(join(tmpdir(),'study-'+kind+'-'+text.split(' ')[0]+'.png'),(await win.webContents.capturePage()).toPNG());
    }
  }
  await workshop('Projectile motion under gravity on a flat field.','science');
  await click('#lab-check');
  await until('document.querySelector(".bench-log p")');
  await newLab();
  await workshop('Acids and bases react in a neutralization reaction.','science');
  assert.equal(await js('document.querySelector("#learn-view").firstElementChild.className'),'reading-first');
  assert.match(await js('document.querySelector(".reading-first .lab-evidence").textContent'),/neutralization/);
  await fill('#lab-prediction','Private acid prediction');
  await fill('.bench-control:nth-child(1) input',20);
  await fill('.bench-control:nth-child(2) input',await js('labState.result.value.trials[0].tool.constant*200'));
  await click('#lab-check');
  await until('document.querySelector("#lab-next")');
  assert.match(await js('document.querySelector(".instrument").innerText'),/Neutral/);
  await click('#lab-next');
  assert.match(await js('document.querySelector(".inquiry-recap").innerText'),/Private acid prediction/);
  await click('.prediction-compare button:nth-child(2)');
  assert.match(await js('document.querySelector(".inquiry-question").innerText'),/assumption/);
  await reflect();
  await click('#save-later');
  assert.doesNotMatch(await js('JSON.stringify(localStorage)'),/Private acid|Private explanation|Private transfer/);
  await newLab();
  await workshop('Projectile motion follows a curved path under gravity.\nKinetic energy depends on mass and speed.\nBinary search halves the search space in a sorted array.','science');
  assert.equal(await js('document.querySelectorAll(".lesson-outline li").length'),3);
  await click('.lesson-outline summary');
  await click('.lesson-outline li:nth-child(3) button');
  await until('document.querySelector(".algo-board")');
  assert.match(await js('document.querySelector(".reading-first").innerText'),/Binary search/);
  assert.doesNotMatch(await js('document.querySelector(".reading-first").innerText'),/Projectile motion/);
  assert.equal(await js('labState.steps.filter(s=>s.finished).length'),0);
  await newLab();
  for(const topic of ['Dilution','Ideal gas law','Ohm’s law','Hooke’s law','Wavelength','Simple pendulum','Buoyancy','Net force','Kinetic energy','Thermal equilibrium']){
    await workshop(topic,'science');
    await click('#lab-check');
    await until('document.querySelector(".bench-log p")');
    assert.doesNotMatch(await js('document.querySelector(".instrument").textContent'),/NaN|undefined|Infinity/);
    await newLab();
  }
  await workshop('Hydrogen reacts with oxygen. 2H₂ + O₂ → 2H₂O.','balance');
  await fill('.graph-fields > div:nth-child(2) input',2);
  await click('#lab-check');
  await until('document.querySelector("#lab-next")');
  await newLab();
  await workshop('Binary search on [1, 3, 7]. Target = 7.','algorithm');
  await click('.algo-array button:nth-child(1)');
  await until('document.querySelector(".feedback.bad")');
  await click('.algo-array button:nth-child(2)');
  assert.equal(await js('document.querySelector(".feedback.bad")'),null);
  for(const text of ['Keep right','Found']){
    if(text==='Found')await click('.algo-array button:nth-child(3)');
    await js('Array.from(document.querySelectorAll(".algo-board .action-row button")).find(b=>b.textContent==='+JSON.stringify(text)+').click()');
  }
  await until('document.querySelector("#lab-next")');
  await newLab();
  practical={};
  await workshop('The stone bridge connects two villages separated by a river.','map');
  await fill('.map-nodes input:nth-child(1)','Bridge');
  await fill('.map-nodes input:nth-child(3)','connects');
  await fill('.map-nodes input:nth-child(5)','villages');
  await click('#lab-check');
  await until('document.querySelector(".lab-box").innerText.includes("Bridge → connects → villages")');
  await newLab();
  // A previously unseen model must run in the real sidebar, including after offline resume.
  const loom='Each weave consumes three amber beads and creates two violet tiles. Reclaim one tile to get one bead.';
  practical={title:'Tile loom',passage:1,quote:'Each weave consumes three amber beads',
    variables:[
      {id:'a',label:'Amber beads',view:'tokens',icon:'🟠',min:0,max:6,start:6,states:''},
      {id:'b',label:'Violet tiles',view:'tank',icon:'🟪',min:0,max:4,start:0,states:''}
    ],actions:[
      {label:'Weave',basis:'creates two violet tiles',change:'a=a-3;b=b+2',when:'a>=3',passage:1},
      {label:'Reclaim',basis:'Reclaim one tile',change:'a=a+1;b=b-1',when:'b>=1',passage:1}
    ],measure:'Tiles',formula:'b',assumptions:'Start with six beads.',hint:'Consider the starting stock.',explanation:'Three beads per pair.'};
  await fill('#lab-notes',loom);
  await click('#simulate-reading');
  await until('document.querySelector(".sim-stage")');
  assert.equal(await js('document.querySelector(".sim-actions button:last-child").disabled'),true);
  await click('.sim-actions button');
  await click('#lab-check');
  await until('document.querySelector(".feedback.bad")');
  await click('.workshop .action-row button');
  assert.equal(await js('document.querySelector(".sim-measure strong").textContent'),'0');
  await click('.sim-actions button');
  if(process.argv.includes('--capture')){
    await sleep(650);
    writeFileSync(join(tmpdir(),'study-dynamic.png'),(await win.webContents.capturePage()).toPNG());
  }
  await click('.sim-actions button');
  if(await js('labState.result.value.trials[0].tool.target===3'))await click('.sim-actions button:last-child');
  await click('#lab-check');
  await until('document.querySelector("#lab-next")');
  await click('#lab-next');
  await reflect();
  await click('#save-later');
  assert.doesNotMatch(await js('JSON.stringify(localStorage)'),/three amber beads|Reclaim one tile/);
  await click('#learn-view .primary');
  await click('.resume-lab');
  await until('document.querySelector(".sim-stage")');
  await click('.sim-actions button');
  assert.equal(await js('document.querySelector(".sim-measure strong").textContent'),'2');
  await newLab();
  await click('[data-view=settings]');
  assert.equal(await js('document.querySelector("#end-study").hidden'), false);
  await click('[data-view=quiz]');
  await click('#sample-quiz');
  await click('#quiz-content .primary');
  assert.equal(await js('document.querySelectorAll(".quiz-options button").length'), 4);
  assert.deepEqual(errors, []);
  server.close();
}
require(process.argv.includes('--packaged') ? './dist/Study Browser/resources/app/main.cjs' : './main.cjs');
