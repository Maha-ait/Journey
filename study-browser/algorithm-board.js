'use strict';

// Generate immutable snapshots so redraws, retries and tutor visits never advance a trace.
function algorithmTrace(tool, random = Math.random) {
  const op = tool.operation;
  const frames = [];
  const range = (lo, hi) => Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
  function fresh(count) {
    let n = Math.floor(random() * 5);
    return range(1, count).map(() => n += 1 + Math.floor(random() * 6));
  }
  const a = tool.values?.slice() || fresh(op === 'binary' ? 7 : 5);
  if (!tool.values && op !== 'binary') {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    if (a.every((x, i) => !i || a[i - 1] < x)) a.reverse();
  }
  const n = a.length;
  function add(prompt, answer, feedback, options = {}) {
    frames.push({ prompt, answer, feedback, values: a.slice(), ...options });
  }
  const finish = (message, options) => add(message, null, '', options);

  if (op === 'linked') {
    const order = [3, 1, 4, 0, 2];
    const links = a.map((_, i) => '→ ' + (order[order.indexOf(i) + 1] ?? '∅'));
    const visited = [];
    const trace = () => ({ links, badge: 'Head @ ' + order[0], done: visited.slice(), trail: visited.map(i => a[i]),
      note: 'Addresses are 0 to 4 from left to right. Each arrow points to the next address.' });
    for (const i of order) {
      add('Visit the next memory slot.', i, 'Use the address after the arrow, not the item value.', { ...trace(), hot: visited.slice(-1) });
      visited.push(i);
    }
    finish('The final pointer is empty. Traversal is complete.', trace());
  } else if (op === 'hash') {
    const first = 7 + Math.floor(random() * 7);
    a.splice(0, n, ...Array(7).fill('·'));
    for (const key of [first, first + 7, first + 1, first + 12, first + 14]) {
      let i = key % a.length;
      const hot = [];
      while (true) {
        add(hot.length ? 'Collision. Probe the next slot.' : 'Choose the starting slot for this key.', i,
          hot.length ? 'Advance one slot, wrapping to the beginning if needed.' : 'Find the remainder when the key is divided by 7.',
          { badge: 'Insert ' + key, hot: hot.slice(), note: 'Slot = key mod 7' });
        if (a[i] === '·') break;
        hot.push(i);
        i = (i + 1) % a.length;
      }
      a[i] = key;
    }
    finish('All five keys placed without overwriting an existing entry.');
  } else if (op === 'pair') {
    a.sort((x, y) => x - y);
    const target = a[1] + a[n - 2] === a[0] + a[n - 1] ? a[1] + a[n - 1] : a[1] + a[n - 2];
    let i = 0, j = n - 1;
    while (i < j) {
      const sum = a[i] + a[j];
      const action = sum === target ? 'Pair found' : sum < target ? 'Left →' : '← Right';
      add('Move a pointer or claim the pair.', action, 'Compare the sum of the two highlighted values with the target.',
        { badge: 'Sum ' + target, hot: [i, j], range: [i, j], choices: ['Left →', 'Pair found', '← Right'] });
      if (sum === target) break;
      if (sum < target) i++;
      else j--;
    }
    finish(a[i] + ' + ' + a[j] + ' = ' + target, { hot: [i, j] });
  } else if (op === 'window') {
    const sums = [];
    for (let i = 0; i <= n - 3; i++) {
      const sum = a[i] + a[i + 1] + a[i + 2];
      add('Enter the window sum.', String(sum), 'Include only the three highlighted entries.',
        { numeric: true, badge: 'Window ' + (i + 1), hot: [i, i + 1, i + 2], trail: sums.slice() });
      sums.push(sum);
    }
    const largest = Math.max(...sums);
    const start = sums.indexOf(largest);
    add('Choose the starting index of the first maximum window.', start, 'Each sum corresponds to a starting index, beginning at zero.', { trail: sums });
    finish('The largest window sum is ' + largest + '.', { hot: [start, start + 1, start + 2], trail: sums });
  } else if (op === 'binary' || op === 'linear') {
    const binary = op === 'binary';
    const target = tool.target ?? (random() < .2 ? Math.max(...a) + 1 : a[random() < .5 && binary ? 0 : n - 1]);
    let lo = 0, hi = n - 1, probes = 0;
    while (lo <= hi) {
      const m = binary ? Math.floor((lo + hi) / 2) : lo;
      const stats = { badge: 'Target ' + target, range: [lo, hi], note: 'Active indices ' + lo + ' – ' + hi };
      add(binary ? 'Probe the middle box. Round down for an even count.' : 'Choose the next box to inspect.', m,
        binary ? 'Use the lower midpoint of the active range.' : 'Check entries from left to right without skipping any.', stats);
      probes++;
      const action = a[m] === target ? 'Found' : !binary ? 'Advance' : a[m] > target ? 'Keep left' : 'Keep right';
      add('You probed ' + a[m] + '. What happens next?', action,
        'Compare ' + a[m] + ' with the target ' + target + (binary ? ' using ascending order.' : '.'),
        { ...stats, hot: [m], choices: binary ? ['Keep left', 'Found', 'Keep right'] : ['Advance', 'Found'] });
      if (a[m] === target) {
        finish('Found ' + target + ' at index ' + m + ' in ' + probes + (probes === 1 ? ' probe.' : ' probes.'), { ...stats, hot: [m] });
        break;
      }
      if (a[m] < target || !binary) lo = m + 1;
      else hi = m - 1;
    }
    if (lo > hi) finish('No match for ' + target + '. The search range is empty after ' + probes + ' probes.', { range: [lo, hi] });
  } else if (op === 'stack' || op === 'queue') {
    const lifo = op === 'stack';
    const items = a.splice(0);
    const incoming = lifo ? 'Push' : 'Enqueue';
    const outgoing = lifo ? 'Pop' : 'Dequeue';
    const removed = [];
    for (const insert of [true, true, true, false, true, false, true, false, false, false]) {
      const i = lifo ? a.length - 1 : 0;
      const action = insert ? incoming + ' ' + items[0] : outgoing;
      add(insert ? 'Add the incoming item.' : 'Select the item to remove.', insert ? action : i,
        insert ? 'Use the incoming item button.' : 'Check which end releases items.',
        { badge: action, extra: insert ? action : '', note: lifo ? 'Bottom → Top' : 'Front → Back', trail: removed.slice() });
      if (insert) a.push(items.shift());
      else removed.push(...a.splice(i, 1));
    }
    finish('All items removed. Compare their order with the arrivals.', { trail: removed });
  } else if (op === 'dijkstra') {
    const edges = [[0, 1, 3], [0, 2, 1], [1, 2, 1], [1, 3, 2], [2, 4, 6], [3, 4, 1]];
    const positions = [[10, 50], [48, 16], [48, 84], [90, 16], [90, 84]];
    const values = Array.from('ABCDE');
    const dist = [0, Infinity, Infinity, Infinity, Infinity];
    const settled = [];
    const graph = () => ({ edges, positions, values, done: settled.slice(), trail: settled.map(i => values[i]),
      distances: dist.map(d => Number.isFinite(d) ? d : '∞') });
    while (settled.length < values.length) {
      const u = dist.reduce((best, d, i) => !settled.includes(i) && (best < 0 || d < dist[best]) ? i : best, -1);
      add('Select the next node to settle.', u, 'Compare the total costs below the unvisited nodes. Choose the lowest one.',
        { ...graph(), note: 'Every edge works both ways. Ties go alphabetically.' });
      settled.push(u);
      for (const [s, t, weight] of edges) {
        if (s !== u && t !== u) continue;
        const v = s === u ? t : s;
        if (settled.includes(v)) continue;
        const candidate = dist[u] + weight;
        const answer = Math.min(candidate, dist[v]);
        add('Update the cost to ' + values[v] + ' via ' + values[u] + '.', String(answer),
          'Keep the smaller of the old cost and the cost through ' + values[u] + '.',
          { ...graph(), hot: [u, v], numeric: true, note: 'Add the edge weight to the cost of reaching ' + values[u] + '.' });
        dist[v] = answer;
      }
    }
    finish('All distances from A are final.', graph());
  } else if (['bst', 'bfs', 'dfs', 'inorder', 'preorder', 'postorder'].includes(op)) {
    const keys = fresh(7);
    const values = [3, 1, 5, 0, 2, 4, 6].map(i => keys[i]);
    const positions = [[50, 14], [25, 50], [75, 50], [12, 86], [38, 86], [62, 86], [88, 86]];
    const edges = range(1, 6).map(i => [Math.floor((i - 1) / 2), i]);
    const done = [];
    const order = [];
    let badge = 'Start at the root';
    if (op === 'bst') {
      const target = values[3 + Math.floor(random() * 4)];
      badge = 'Find ' + target;
      for (let i = 0; ; i = 2 * i + (target < values[i] ? 1 : 2)) {
        order.push(i);
        if (target === values[i]) break;
      }
    } else if (op === 'bfs') order.push(...range(0, 6));
    else {
      badge = 'Left subtree first';
      function visit(i) {
        if (i >= values.length) return;
        if (op === 'dfs' || op === 'preorder') order.push(i);
        visit(2 * i + 1);
        if (op === 'inorder') order.push(i);
        visit(2 * i + 2);
        if (op === 'postorder') order.push(i);
      }
      visit(0);
    }
    const graph = () => ({ positions, edges, values, badge, done: done.slice(), trail: done.map(i => values[i]) });
    for (const i of order) {
      add('Select the next node to visit.', i, 'Follow the traversal rule from the last visited node.', graph());
      done.push(i);
    }
    finish(op === 'bst' ? 'Key found in ' + done.length + ' visits.' : 'Every node visited once.', graph());
  } else {
    const swap = (i, j) => { [a[i], a[j]] = [a[j], a[i]]; };
    if (op === 'bubble') {
      for (let end = n - 1; end > 0; end--) {
        let swapped = false;
        for (let i = 0; i < end; i++) {
          const reverse = a[i] > a[i + 1];
          add('Which highlighted value goes on the left?', reverse ? i + 1 : i, 'Put the smaller value first. Keep ties in place.',
            { badge: 'Pass ' + (n - end), hot: [i, i + 1], done: range(end + 1, n - 1), note: 'Keep ties in place.' });
          if (reverse) { swap(i, i + 1); swapped = true; }
        }
        if (!swapped) break;
      }
    } else if (op === 'selection') {
      for (let i = 0; i < n - 1; i++) {
        const min = a.indexOf(Math.min(...a.slice(i)), i);
        add('Pick the minimum for index ' + i + '. Break ties from the left.', min,
          'Only consider the unsorted values.', { badge: 'Pass ' + (i + 1), done: range(0, i - 1) });
        swap(i, min);
      }
    } else if (op === 'insertion') {
      for (let i = 1; i < n; i++) {
        const key = a[i];
        let j = i;
        while (j && a[j - 1] > key) j--;
        add('Choose the index where ' + key + ' should land.', j, 'Insert after any equal values and before larger values.',
          { badge: 'Key ' + key, range: [0, i], hot: [i], note: 'Pick the current index to leave the key in place.' });
        a.splice(i, 1);
        a.splice(j, 0, key);
      }
    } else if (op === 'merge') {
      for (let width = 1; width < n; width *= 2) {
        for (let left = 0; left + width < n; left += width * 2) {
          let i = left, j = left + width;
          const mid = j, end = Math.min(n, j + width), output = [];
          while (i < mid && j < end) {
            const chooseLeft = a[i] <= a[j];
            add('Choose the next value for the merged run.', chooseLeft ? i : j, 'Compare just the two heads. Take the left one on a tie.',
              { badge: 'Run size ' + width, hot: [i, j], range: [left, end - 1], trail: output.slice(), note: 'The remaining tail moves automatically.' });
            output.push(a[chooseLeft ? i++ : j++]);
          }
          a.splice(left, end - left, ...output, ...a.slice(i, mid), ...a.slice(j, end));
        }
      }
    } else if (op === 'quick') {
      function partition(lo, hi) {
        if (lo >= hi) return;
        const pivot = a[hi];
        const target = lo + a.slice(lo, hi).filter(v => v < pivot).length;
        add('Choose the final position of pivot ' + pivot + '.', target, 'Count smaller values in the active range, starting at its first index.',
          { badge: 'Pivot ' + pivot, hot: [hi], range: [lo, hi], note: 'Values equal to the pivot go on its right.' });
        let k = lo;
        for (let i = lo; i < hi; i++) if (a[i] < pivot) swap(k++, i);
        swap(k, hi);
        partition(lo, k - 1);
        partition(k + 1, hi);
      }
      partition(0, n - 1);
    } else throw new Error('Unknown algorithm activity.');
    finish('Sorted in ' + frames.length + ' moves.', { done: range(0, n - 1) });
  }
  return frames;
}

function renderAlgorithmBoard(host, trial, state, onComplete) {
  const board = element('div', '', 'algo-board');
  host.append(board);
  const op = trial.tool.operation;
  state.frames ??= algorithmTrace(trial.tool);
  state.cursor ??= 0;
  function submit(move) {
    const frame = state.frames[state.cursor];
    if (frame.answer === null) return;
    if (move !== frame.answer) {
      state.summary += ' Tried ' + (typeof move === 'number' ? frame.values[move] + ' at index ' + move : move) + '.';
      onComplete(false, frame.feedback);
      return;
    }
    const finished = state.frames[++state.cursor].answer === null;
    paint();
    if (finished) onComplete(true, state.frames[state.cursor].prompt);
    else board.querySelector('input, button:enabled')?.focus({ preventScroll: true });
  }
  function place(node, [x, y]) {
    node.style.left = x + '%';
    node.style.top = y + '%';
  }
  function drawGraph(stage, frame) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('aria-hidden', 'true');
    stage.append(svg);
    for (const [u, v, weight] of frame.edges) {
      const [x1, y1] = frame.positions[u];
      const [x2, y2] = frame.positions[v];
      const edge = document.createElementNS(svg.namespaceURI, 'line');
      for (const [name, value] of Object.entries({ x1, x2, y1, y2 })) edge.setAttribute(name, value + '%');
      if (frame.hot?.includes(u) && frame.hot.includes(v)) edge.classList.add('active');
      svg.append(edge);
      if (weight != null) {
        const label = element('span', String(weight), 'algo-weight');
        place(label, [(x1 + x2) / 2, (y1 + y2) / 2]);
        stage.append(label);
      }
    }
  }
  function inputs(frame) {
    const search = op === 'binary' || op === 'linear';
    const editor = element('details', '', 'algo-editor');
    const list = element('input');
    list.setAttribute('aria-label', 'Array values');
    list.maxLength = 56;
    list.value = frame.values.join(', ');
    const target = element('input');
    target.setAttribute('aria-label', 'Search target');
    target.maxLength = 3;
    if (search) target.value = frame.badge.slice('Target '.length);
    const minimum = op === 'window' ? 4 : 3;
    const error = element('p', '', 'caption');
    error.setAttribute('role', 'status');
    const apply = button('Use these values', 'secondary', () => {
      const items = list.value.split(',').map(x => x.trim());
      const valid = x => /^-?\d{1,2}$/.test(x);
      if (items.length < minimum || items.length > 8 || !items.every(valid) || (search && !valid(target.value.trim()))) {
        error.textContent = 'Use ' + minimum + ' to 8 comma-separated integers from −99 to 99' + (search ? ' and a target in the same range.' : '.');
        return;
      }
      const values = items.map(Number);
      if (op === 'binary' && values.some((v, i) => i && v < values[i - 1])) {
        error.textContent = 'Binary search requires the values to be in ascending order.';
        return;
      }
      state.frames = algorithmTrace({ operation: op, values, target: search ? Number(target.value) : undefined });
      paint();
    });
    editor.append(element('summary', 'Try your own input'), element('span', 'Array values', 'caption'), list);
    if (search) editor.append(element('span', 'Target', 'caption'), target);
    editor.append(apply, error);
    board.append(editor);
  }
  function paint() {
    board.replaceChildren();
    const f = state.frames[state.cursor];
    const complete = f.answer === null;
    const graph = Boolean(f.positions);
    const moves = state.cursor + ' moves';
    const header = element('div', '', 'lab-row');
    header.append(element('strong', f.badge || trial.condition), element('span', state.cursor === 1 ? '1 move' : moves, 'caption'));
    const instruction = element('p', complete ? 'Trace complete' : f.prompt, 'algo-instruction');
    instruction.setAttribute('role', 'status');
    board.append(header, instruction);
    const stage = element('div', '', graph ? 'algo-graph' : 'algo-array');
    if (graph) drawGraph(stage, f);
    if (!f.values.length) stage.append(element('span', 'Empty', 'caption'));
    f.values.forEach((value, i) => {
      const cell = button(String(value), 'algo-node', () => submit(i));
      const inactive = f.range && (i < f.range[0] || i > f.range[1]);
      const done = f.done?.includes(i);
      const hot = f.hot?.includes(i);
      if (done) cell.classList.add('settled');
      if (hot) cell.classList.add('hot');
      if (inactive) cell.classList.add('out');
      cell.disabled = Boolean(complete || f.numeric || f.choices || done || inactive);
      const dist = f.distances?.[i];
      const label = graph ? 'Node ' + value + (dist != null ? ', cost ' + dist : '') : 'Index ' + i + ', value ' + value;
      cell.setAttribute('aria-label', label + (hot ? ', active' : '') + (done ? ', complete' : ''));
      if (graph) place(cell, f.positions[i]);
      if (dist != null || !graph) cell.append(element('small', String(dist ?? i)));
      if (f.links) cell.append(element('small', f.links[i], 'algo-link'));
      stage.append(cell);
    });
    board.append(stage);
    if (f.trail) {
      const trailName = op === 'stack' || op === 'queue' ? 'Removed' : op === 'merge' ? 'Output' : op === 'window' ? 'Sums' : 'Visited';
      board.append(element('p', trailName + '   ' + (f.trail.join(' → ') || '—'), 'algo-trail'));
    }
    if (f.note) board.append(element('p', f.note, 'caption'));
    if (f.choices || f.extra) {
      const controls = element('div', '', 'action-row');
      for (const choice of f.choices || [f.extra]) controls.append(button(choice, 'secondary', () => submit(choice)));
      board.append(controls);
    }
    if (f.numeric) {
      const row = element('div', '', 'action-row');
      const value = element('input');
      value.type = 'number';
      value.placeholder = op === 'window' ? 'Sum' : 'New cost';
      value.setAttribute('aria-label', value.placeholder);
      const apply = button(op === 'window' ? 'Slide' : 'Update cost', 'secondary', () => submit(String(value.valueAsNumber)));
      apply.disabled = true;
      value.oninput = () => { apply.disabled = !value.value || !value.validity.valid; };
      value.onkeydown = event => { if (event.key === 'Enter' && !apply.disabled) apply.click(); };
      row.append(value, apply);
      board.append(row);
    }
    if (!state.cursor && ['binary','linear','window','quick','merge','selection','bubble','insertion'].includes(op)) inputs(f);
    const edges = f.edges?.map(([u,v,w]) => f.values[u] + ' → ' + f.values[v] + (w ? ' (' + w + ')' : ''));
    state.summary = [trial.condition, f.badge, 'Values ' + f.values.join(', '), f.note, f.prompt,
      edges && 'Connections ' + edges.join(', '), f.links && 'Links ' + f.links.join(', '),
      f.hot && 'Highlighted ' + f.hot.map(i => f.values[i]).join(', '),
      f.trail && 'Trace ' + f.trail.join(' → '), f.distances && 'Costs ' + f.distances.join(', ')].filter(Boolean).join('. ');
  }
  paint();
}

if (typeof module !== 'undefined') module.exports = { algorithmTrace, renderAlgorithmBoard };
