function shuffledBoard(items, label = x => x) {
  const order = shuffle(items);
  if (order.every((v, i) => label(v) === label(items[i]))) {
    const other = order.findIndex(x => label(x) !== label(order[0]));
    if (other > 0) [order[0], order[other]] = [order[other], order[0]];
  }
  return order;
}

function boardActions(box, state, step, ready, evaluate, reset) {
  const actions = element('div', '', 'action-row');
  const check = button('Check my work', 'primary', () => {
    const wrong = evaluate();
    step.attempts++;
    step.misses.push(...wrong);
    if (!wrong.length || step.attempts >= 2) {
      step.checked = true;
      step.correct = !wrong.length;
      step.retry = '';
    } else {
      const trial = state.result.value.trials[wrong[0]];
      step.retry = trial.hint || 'What changes when you compare the two situations?';
      if (step.kind === 'assemble') {
        const first = step.placed.findIndex((id, i) => step.pieces[id] !== step.pieces[i]);
        step.retry = 'Look again at tile ' + (first + 1) + '. Which piece belongs there?';
        step.placed.splice(first);
      }
      if (step.kind === 'connect') {
        for (const i of wrong) delete step.links[i];
      }
      if (step.kind === 'case') step.choice = undefined;
    }
    refreshLab(true);
  });
  check.id = 'lab-check';
  check.disabled = !ready || state.asking;
  actions.append(check);
  if (reset) actions.append(button('Reset board', 'secondary', () => { reset(); refreshLab(); }));
  box.append(actions);
}

function connectionBoard(box, state, step, lab) {
  const reverse = Boolean(state.previous?.rounds % 2);
  const trials = lab.trials;
  const ids = trials.map((_, i) => i);
  step.left ??= shuffle(ids);
  step.right ??= shuffle(ids);
  step.links ??= {};
  box.append(element('strong', 'Which ideas belong together?'),
    element('p', 'Drag across or tap one card on each side. Connect every pair.', 'muted'));
  const heads = element('div', '', 'lab-row board-head');
  heads.append(element('span', reverse ? lab.measurement : lab.control), element('span', reverse ? lab.control : lab.measurement));
  const board = element('div', '', 'link-board');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 100 ' + trials.length * 100);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  board.append(svg);
  for (const [left, right] of Object.entries(step.links)) {
    const line = document.createElementNS(svg.namespaceURI, 'line');
    line.setAttribute('x1', 0);
    line.setAttribute('x2', 100);
    line.setAttribute('y1', 50 + 100 * step.left.indexOf(Number(left)));
    line.setAttribute('y2', 50 + 100 * step.right.indexOf(right));
    line.setAttribute('vector-effect', 'non-scaling-stroke');
    svg.append(line);
  }
  function pick(side, id) {
    if (step.pending && step.pending.side !== side) {
      const left = side === 'left' ? id : step.pending.id;
      const right = side === 'right' ? id : step.pending.id;
      for (const [i, j] of Object.entries(step.links)) if (j === right) delete step.links[i];
      step.links[left] = right;
      step.pending = null;
    } else step.pending = step.pending?.id === id ? null : { side, id };
    refreshLab();
    $(side + '-' + id)?.focus({ preventScroll: true });
  }
  for (const row of ids) {
    for (const side of ['left', 'right']) {
      const id = step[side][row];
      const text = (side === 'left') !== reverse ? trials[id].condition : trials[id].outcome;
      const linked = side === 'left' ? step.links[id] : Object.values(step.links).includes(id) ? id : undefined;
      const card = button(text, 'option link-card', () => pick(side, id));
      card.id = side + '-' + id;
      card.setAttribute('aria-pressed', String(step.pending?.side === side && step.pending.id === id));
      if (linked !== undefined) {
        const number = step.right.indexOf(linked) + 1;
        card.dataset.pair = number;
        card.setAttribute('aria-label', text + ', pair ' + number);
      }
      card.draggable = true;
      card.ondragstart = event => {
        event.dataTransfer.setData('text/plain', 'Study card');
        step.pending = { side, id };
      };
      card.ondragover = event => { if (step.pending && step.pending.side !== side) event.preventDefault(); };
      card.ondrop = event => {
        event.preventDefault();
        if (step.pending && step.pending.side !== side) pick(side, id);
      };
      board.append(card);
    }
  }
  box.append(heads, board);
  boardActions(box, state, step, Object.keys(step.links).length === trials.length,
    () => ids.filter(i => step.links[i] !== i), () => { step.pending = null; step.links = {}; });
}

function tileBoard(box, state, step, trial) {
  const pieces = step.pieces;
  step.placed ??= [];
  step.order ??= shuffledBoard(pieces.map((_, i) => i), i => pieces[i]);
  box.append(element('strong', trial.condition),
    element('p', step.separator === ' → ' ? 'Arrange the cue, response and explanation in that order.' :
      step.text === trial.outcome ? 'How would you put this response together?' : 'Can you reconstruct the explanation?',
      'muted'), element('p', 'Tap tiles in order. Tap a placed tile to send it back.', 'caption'));
  const slots = element('div', '', 'tile-line tile-target');
  const tray = element('div', '', 'tile-line tile-tray');
  const place = id => {
    if (step.placed.includes(id)) return;
    step.placed.push(id);
    refreshLab();
  };
  for (const [pos, id] of step.placed.entries()) {
    slots.append(button(pieces[id], 'option piece', () => { step.placed.splice(pos, 1); refreshLab(); }));
  }
  for (let i = step.placed.length; i < pieces.length; i++) slots.append(element('span', String(i + 1), 'tile-space'));
  for (const id of step.order) {
    if (step.placed.includes(id)) continue;
    const tile = button(pieces[id], 'option piece', () => place(id));
    tile.draggable = true;
    tile.ondragstart = event => event.dataTransfer.setData('application/x-study-piece', String(id));
    tray.append(tile);
  }
  slots.ondragover = event => event.preventDefault();
  slots.ondrop = event => {
    event.preventDefault();
    const id = event.dataTransfer.getData('application/x-study-piece');
    if (/^\d+$/.test(id) && +id < pieces.length) place(+id);
  };
  box.append(slots, tray);
  boardActions(box, state, step, step.placed.length === pieces.length,
    () => step.placed.every((id, i) => pieces[id] === pieces[i]) ? [] : [step.index], () => { step.placed = []; });
}

function situationBoard(box, state, step, lab) {
  const trial = lab.trials[step.index];
  box.append(element('p', trial.situation, 'scenario-line'), element('strong', 'What fits here, and what clue made you decide?'));
  const group = element('div', '', 'lab-stack');
  group.id = 'lab-predictions';
  step.order ??= shuffle(lab.trials.map((_, i) => i));
  for (const i of step.order) {
    const option = button(lab.trials[i].outcome, 'option', () => {
      step.choice = i;
      refreshLab();
    });
    option.setAttribute('aria-pressed', String(i === step.choice));
    group.append(option);
  }
  box.append(group);
  boardActions(box, state, step, step.choice !== undefined, () => step.choice === step.index ? [] : [step.index]);
}

function recallBoard(box, state, step, lab) {
  const trials = lab.trials;
  step.cards ??= shuffle(trials.flatMap((t, i) => [{ i, text: t.condition }, { i, text: t.outcome }]));
  step.flipped ??= [];
  step.found ??= [];
  const cards = element('div', '', 'memory-grid');
  box.append(element('strong', 'Which response goes with the cue you just saw?'),
    element('p', 'Turn over two cards at a time. Find all ' + trials.length + ' pairs from memory.', 'muted'));
  step.cards.forEach(({ text, i }, j) => {
    const found = step.found.includes(i);
    const show = found || step.flipped.includes(j);
    const card = button(show ? text : String(j + 1).padStart(2, '0'), 'option memory-card', () => {
      step.flipped.push(j);
      if (step.flipped.length === 2 && step.cards[step.flipped[0]].i === i) {
        step.found.push(i);
        step.flipped = [];
      }
      refreshLab();
    });
    card.disabled = show || step.flipped.length === 2;
    card.setAttribute('aria-label', show ? text : 'Turn over card ' + (j + 1));
    card.dataset.face = found ? 'found' : show ? 'open' : 'closed';
    cards.append(card);
  });
  box.append(cards, element('p', step.found.length + ' / ' + trials.length + ' pairs found', 'caption'));
  if (step.flipped.length === 2) {
    box.append(element('p', 'What would the missing partner of each card say?', 'message'),
      button('Turn them back', 'secondary', () => { step.flipped = []; refreshLab(); }));
  }
  if (step.found.length === trials.length) {
    box.append(button('Apply what you learned', 'primary', () => { state.index++; refreshLab(true); }));
  }
}
