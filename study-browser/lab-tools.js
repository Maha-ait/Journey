function labAttempt(step, trial) {
  switch (step.kind) {
    case 'algorithm': case 'science': case 'balance': case 'simulation': return step.board?.summary || '';
    case 'map': return (step.links || []).join(' → ');
    case 'code': return step.draft + (step.feedback?.output ? '\nLast run\n' + step.feedback.output : '');
    case 'math': return [step.working, step.draft].filter(Boolean).join('\n');
    case 'experiment': return [step.samples?.join(', '),step.draft && 'Prediction at ' + trial.tool.input + ' = ' + trial.tool.targetInput + ' is ' + step.draft].filter(Boolean).join('\n');
    case 'sequence': return step.order.map(i => trial.tool.steps[i]).join('\n');
    default: return (step.answers||[]).map((a, i) => a?.trim() ? (i + 1) + '. ' + a : '').join('\n').trim();
  }
}

function labField(box, id, label, value, rows, update) {
  const caption = element('label', label);
  caption.htmlFor = id;
  const field = element(rows ? 'textarea' : 'input');
  field.id = id;
  if (rows) field.rows = rows;
  field.maxLength = id === 'lab-code' ? 22000 : 1500;
  field.value = value || '';
  field.oninput = () => update(field.value);
  box.append(caption, field);
  return field;
}

function codeLab(box, step, trial, edit) {
  const { language, stdin, expected, practiceOnly } = trial.tool;
  const markup = isMarkup(language);
  const build = language === 'flutter';
  if (stdin) box.append(element('span', language === 'css' ? 'Test HTML' : 'Program input', 'lab-label'),
    element('pre', stdin, 'lab-console'));
  box.append(element('span', markup || build || practiceOnly ? 'What to look for' : 'Target output', 'lab-label'),
    element('pre', expected, 'lab-console'));
  const editor = labField(box, 'lab-code', languages[language] + ' editor', step.draft, 7, value => {
    step.draft = value;
    edit();
    preview?.();
  });
  const preview = markup ? liveMarkup(box,step,trial) : null;
  editor.spellcheck = false;
  editor.readOnly = Boolean(step.running);
  return {
    label: markup ? 'Review rendered result' : build ? 'Build my app' : practiceOnly ? 'Run my example' : 'Run & check',
    ready: () => Boolean(step.draft.trim()),
    async check() {
      if (markup) return { manual: true, message:'Compare the live preview with the requested result.' };
      const result = await api.runCode({ language, code: step.draft, stdin });
      if (build && result.compiler.status === 0) return { manual: true, message: 'Build passed. Check the widget requirements in your code.' };
      if (practiceOnly && result.compiler.status===0 && result.program?.status===0) {
        return {manual:true,output:result.program.output,message:'Run completed. Compare your result with your prediction.'};
      }
      return checkLabRun(result, expected);
    },
  };
}

function writingLab(box, step, trial, edit) {
  const poetry = trial.kind === 'poetry';
  const prompts = poetry ? ['State the key meaning in your own words.', trial.tool.symbolPrompt,
    'Which words or lines support your interpretation?'] : trial.tool.questions;
  step.answers ??= prompts.map(() => '');
  prompts.forEach((prompt, i) => {
    labField(box, 'lab-answer-' + i, prompt, step.answers[i], 3, value => {
      step.answers[i] = value;
      edit();
    });
  });
  return {
    label: poetry ? 'Compare interpretations' : 'Compare with an example',
    ready: () => step.answers.every(answer => answer.trim()),
    check: () => ({ manual: true }),
  };
}

function mathLab(box, step, trial, edit) {
  const { answer } = trial.tool;
  graphBoard(box,step,trial);
  whiteboard(box, step);
  labField(box, 'lab-working', 'Type your working or use the board above', step.working, 2, value => {
    step.working = value;
    edit();
  });
  labField(box, 'lab-answer', answer ? 'Final value without units' : 'Your conclusion', step.draft, answer ? 0 : 2, value => {
    step.draft = value;
    edit();
  });
  if (answer) box.append(element('p', 'Enter a number, fraction or expression such as 3/4 or sqrt(2). Only this value is checked automatically.', 'caption'));
  return {
    label: answer ? 'Check my answer' : 'Compare my solution',
    ready: () => Boolean(step.draft.trim()),
    check() {
      if (!answer) return { manual: true };
      const ok = sameLabNumber(step.draft, labNumber(answer));
      return { ok, message: ok ? 'Your value matches. Compare the steps below.' :
        'That value doesn’t match. Check your working and try again.' };
    },
  };
}

function whiteboard(box, step) {
  const canvas = element('canvas', '', 'lab-whiteboard');
  canvas.width = 1200;
  canvas.height = 660;
  canvas.setAttribute('aria-label', 'Whiteboard for working with a mouse, pen or touch. You can also type below.');
  const ctx = canvas.getContext('2d');
  ctx.lineCap = ctx.lineJoin = 'round';
  const strokes = step.strokes ??= [];
  const undone = step.undone ??= [];
  const tools = element('div', '', 'action-row board-tools');
  const pen = button('Pen', 'secondary', () => { step.erase = false; update(); });
  const eraser = button('Eraser', 'secondary', () => { step.erase = true; update(); });
  const undo = button('Undo', 'secondary', () => { undone.push(strokes.pop()); redraw(); });
  const redo = button('Redo', 'secondary', () => { strokes.push(undone.pop()); redraw(); });
  const clear = button('Clear', 'secondary', () => { strokes.push({ clear: true }); undone.length = 0; redraw(); });
  tools.append(pen, eraser, undo, redo, clear);
  box.append(tools, canvas);
  function update() {
    pen.setAttribute('aria-pressed', String(!step.erase));
    eraser.setAttribute('aria-pressed', String(Boolean(step.erase)));
    undo.disabled = !strokes.length;
    redo.disabled = !undone.length;
    clear.disabled = !strokes.length || Boolean(strokes.at(-1).clear);
  }
  function draw(stroke, start = 0) {
    ctx.globalCompositeOperation = stroke.erase ? 'destination-out' : 'source-over';
    ctx.strokeStyle = '#262052';
    ctx.lineWidth = stroke.erase ? 42 : 5;
    ctx.beginPath();
    ctx.moveTo(...stroke.points[start]);
    for (let i = start; i < stroke.points.length; i++) ctx.lineTo(...stroke.points[i]);
    ctx.stroke();
  }
  function redraw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (let i = strokes.findLastIndex(s => s.clear) + 1; i < strokes.length; i++) draw(strokes[i]);
    update();
  }
  const point = event => {
    const rect = canvas.getBoundingClientRect();
    return [(event.clientX - rect.left) * canvas.width / rect.width, (event.clientY - rect.top) * canvas.height / rect.height];
  };
  let active;
  canvas.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    active = { erase: step.erase, points: [point(event)] };
    strokes.push(active);
    undone.length = 0;
    draw(active);
    update();
  };
  canvas.onpointermove = event => {
    if (!active || !canvas.hasPointerCapture(event.pointerId)) return;
    active.points.push(point(event));
    draw(active, active.points.length - 2);
  };
  canvas.onlostpointercapture = () => { active = null; };
  redraw();
}

function sequenceLab(box, step, trial, edit) {
  const { steps } = trial.tool;
  step.order ??= shuffledBoard(steps.map((_, i) => i));
  const list = element('ol', '', 'lab-order');
  box.append(list);
  function display() {
    list.replaceChildren();
    step.order.forEach((id, i) => {
      const row = element('li', '', 'lab-row');
      row.append(element('span', (i + 1) + '. ' + steps[id]));
      for (const direction of [-1, 1]) {
        const j = i + direction;
        const move = button(direction < 0 ? '↑' : '↓', 'secondary', () => {
          [step.order[i], step.order[j]] = [step.order[j], step.order[i]];
          display();
          edit();
          list.children[j].querySelector('button:enabled')?.focus();
        });
        move.setAttribute('aria-label', 'Move step ' + (i + 1) + (direction < 0 ? ' up' : ' down'));
        move.disabled = j < 0 || j >= steps.length;
        row.append(move);
      }
      list.append(row);
    });
  }
  display();
  return {
    label: 'Check the order', ready: () => true,
    check() {
      const first = step.order.findIndex((v, i) => v !== i);
      return { ok: first < 0, message: first < 0 ? 'That sequence works.' : 'Reconsider step ' + (first + 1) + '.' };
    },
  };
}

function experimentLab(box, step, trial, edit) {
  const { min, max, input, output, formula, targetInput } = trial.tool;
  const format = n => String(Number(n.toPrecision(7)));
  const target = Number(trial.outcome);
  box.append(element('p', output + ' = ' + formula + '  ·  x = ' + input, 'caption'));
  // Any safe one-variable model becomes a measuring instrument. Withhold the
  // prediction point while the learner samples other values.
  if (!step.feedback?.ok && !step.feedback?.reveal) {
    const samples=step.samples??=[];
    const dial=element('input');
    dial.type='range';dial.min=min;dial.max=max;dial.value=step.probe??min;
    dial.setAttribute('aria-label','Set '+input);
    const display=element('output','','instrument');
    const history=element('div','','bench-log');
    const measure=button('Take reading','secondary',()=>{
      const x=dial.valueAsNumber;
      if(x===targetInput)return;
      const value=labNumber(formula,x);
      const line=input+' = '+x+' → '+output+' = '+format(value);
      if(!samples.includes(line))samples.unshift(line);
      samples.length=Math.min(samples.length,6);
      paint();
    });
    function paint(){
      step.probe=dial.valueAsNumber;
      measure.disabled=step.probe===targetInput;
      display.textContent=input+' = '+step.probe+(measure.disabled?' · Reserved for your prediction':'');
      history.replaceChildren(...samples.map(line=>element('p',line,'caption')));
    }
    dial.oninput=paint;
    paint();
    box.append(element('strong','Collect measurements'),display,dial,measure,history);
  }
  labField(box, 'lab-answer', 'Predict ' + output + ' when ' + input + ' = ' + targetInput, step.draft, 0, value => {
    step.draft = value;
    edit();
  });
  box.append(element('p', 'Enter a number or expression. Check your prediction to explore the graph.', 'caption'));
  return {
    label: 'Check prediction', ready: () => Boolean(step.draft.trim()),
    check() {
      const ok = sameLabNumber(step.draft, target) || sameLabNumber(step.draft, Number(format(target)));
      return { ok, message: ok ? 'Your prediction matches. Move the slider to see how the output changes.' :
        'Check which value varies and which quantities stay fixed.' };
    },
  };
}

function experimentGraph(box, step, trial) {
  const { min, max, input, output, formula, targetInput } = trial.tool;
  step.value ??= targetInput;
  const values = Array.from({ length: max - min + 1 }, (_, i) => labNumber(formula, min + i));
  const low = Math.min(...values);
  const high = Math.max(...values);
  const target = Number(trial.outcome);
  const format = n => String(Number(n.toPrecision(7)));
  const slider = element('input');
  slider.type = 'range';
  slider.min = min;
  slider.max = max;
  slider.value = step.value;
  slider.setAttribute('aria-label', input);
  const display = element('output', '', 'lab-row');
  const plot = element('canvas', '', 'lab-plot');
  plot.width = 900;
  plot.height = 360;
  plot.setAttribute('aria-label', output + ' as ' + input + ' changes');
  const ctx = plot.getContext('2d');
  function draw() {
    const i = step.value - min;
    const x = j => 30 + j * 840 / (max - min);
    const y = n => 330 - 300 * (n - low) / (high - low);
    display.replaceChildren(element('strong', input + ' = ' + step.value), element('strong', output + ' = ' + format(values[i])));
    ctx.clearRect(0, 0, 900, 360);
    ctx.strokeStyle = '#998db9';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 10]);
    ctx.beginPath();
    ctx.moveTo(0, y(target));
    ctx.lineTo(900, y(target));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = '#5b4cd4';
    ctx.lineWidth = 5;
    ctx.beginPath();
    values.forEach((n, j) => ctx.lineTo(x(j), y(n)));
    ctx.stroke();
    ctx.fillStyle = '#14613b';
    ctx.beginPath();
    ctx.arc(x(i), y(values[i]), 12, 0, Math.PI * 2);
    ctx.fill();
  }
  slider.oninput = () => { step.value = slider.valueAsNumber; draw(); };
  box.append(element('strong', 'At ' + input + ' = ' + targetInput + ', ' + output + ' = ' + format(target)), plot, display, slider);
  draw();
}

function renderPractical(box, state, step, trial) {
  if (['science','algorithm','balance','simulation'].includes(step.kind)) return renderWorkshop(box,state,step,trial);
  const tools = { code: codeLab, math: mathLab, poetry: writingLab, response: writingLab, sequence: sequenceLab, experiment: experimentLab, map: mapLab };
  const results = element('div', '', 'lab-stack');
  results.setAttribute('role', 'status');
  const tool = tools[step.kind](box, step, trial, edit);
  const check = button(step.running ? 'Running locally…' : tool.label, 'primary', async () => {
    if (step.running || state.asking || !tool.ready()) return;
    step.running = true;
    step.feedback = null;
    if (step.kind === 'code') refreshLab();
    try {
      const feedback = await tool.check();
      step.feedback = feedback;
      step.attempts++;
      if (!feedback.manual && !feedback.ok) step.misses.push(step.index);
    } catch (error) {
      step.feedback = { error: errorText(error) };
    } finally {
      step.running = false;
      if (state === labState) {
        refreshLab();
        if (view === 'learn') $('lab-check')?.scrollIntoView({ block: 'center' });
      }
    }
  });
  check.id = 'lab-check';
  check.disabled = step.running || state.asking || !tool.ready();
  function edit() {
    step.feedback = null;
    results.replaceChildren();
    check.disabled = step.running || state.asking || !tool.ready();
  }
  box.append(check, results);
  const result = step.feedback;
  if (!result) return;
  if (result.error) return results.append(element('p', result.error, 'error'));
  if (result.message) results.append(element('p', result.message, result.manual ? 'message' : result.ok ? 'feedback good' : 'feedback bad'));
  if (result.output !== undefined) results.append(element('pre', result.output || '(No output)', 'lab-console'));
  function advance(success) {
    openReflection(state,step,success);
  }
  const next = 'Explain my result';
  if (!result.manual && !result.ok && !result.reveal) {
    results.append(element('p', trial.hint, 'message'),
      button('Show explanation', 'secondary', () => { result.reveal = true; refreshLab(); }));
    return;
  }
  if (step.kind === 'experiment') {
    experimentGraph(results, step, trial);
    graphBoard(results,step,trial);
  }
  if (step.kind === 'math' && trial.tool.work.length) {
    const solution = element('ol', '', 'worked-solution');
    for (const line of trial.tool.work) solution.append(element('li', line));
    results.append(element('strong', 'Worked solution'), solution);
    if (trial.tool.answer) results.append(element('strong', 'Final value · ' + trial.tool.answer));
  }
  if (trial.tool.example) results.append(element('strong', step.kind === 'poetry' ? 'One possible reading' : 'Example response'),
    element('p', trial.tool.example, 'lab-task'));
  if (!result.ok && step.kind === 'sequence') results.append(element('p', trial.outcome));
  if(result.reveal||result.manual)results.append(element('p',trial.explanation));
  if (result.manual) {
    results.append(element('strong', step.kind === 'poetry' ? 'Does your reading explain the image using the text?' :
      'Does your work meet the criteria?'), button('Yes, continue', 'primary', () => advance(true)),
      button('I need more practice', 'secondary', () => advance(false)));
  } else results.append(button(result.ok ? next : 'Continue with more practice needed', 'primary', () => advance(result.ok)));
  for (const action of results.querySelectorAll('button')) action.disabled = Boolean(state.asking);
}
