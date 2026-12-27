'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { algorithmLab } = require('./algorithm-design.cjs');
const { algorithmTrace, renderAlgorithmBoard } = require('./algorithm-board.js');
const { reviewDeck } = require('./lesson-practice.js');

test('algorithm practice is specific to the reading and respects code and skill requests', () => {
  const text = 'Linear search visits consecutive elements. Binary search halves a sorted array.';
  assert.equal(algorithmLab(text, {focus: 'Implement binary search in C++'}), null);
  assert.equal(algorithmLab(text, {focus: 'Runtime complexity'}), null);
  assert.equal(algorithmLab(text, {focus: 'bubble sort'}), null);
  assert.equal(algorithmLab('The island of Java has a queue at the ferry terminal.'), null);
  assert.equal(algorithmLab('We saw a stack of books.'), null);
  assert.equal(algorithmLab('Acids and bases', {title:'Binary search'}), null);
  const chosen = algorithmLab(text, {focus: 'binary search'});
  assert.deepEqual(chosen.trials.map(t => t.tool.operation), ['binary']);
  assert.ok(text.includes(chosen.trials[0].evidence));
  assert.equal(reviewDeck(chosen).trials[0].evidence, undefined);
  assert.equal(algorithmLab('A binary search tree has nodes with smaller keys on the left.').trials[0].tool.operation, 'bst');
});

test('binary search uses the passage example and requires both probes and range decisions', () => {
  const text = 'Binary search on a sorted array [1, 3, 7, 9, 13, 16, 20]. Target = 13.';
  const { tool } = algorithmLab(text).trials[0];
  assert.deepEqual(tool, {operation: 'binary', values: [1,3,7,9,13,16,20], target:13});
  const frames = algorithmTrace(tool);
  assert.deepEqual(frames.map(f => f.answer), [3,'Keep right',5,'Keep left',4,'Found',null]);
  assert.deepEqual(frames[4].range, [4,4]);
  const miss = algorithmTrace({...tool, target:8});
  assert.match(miss.at(-1).prompt, /No match/);
  assert.deepEqual(miss.at(-1).range, [3,2]);
  const linear = algorithmTrace({operation:'linear', values:[5,2,5,3], target:2});
  assert.deepEqual(linear.map(f => f.answer), [0,'Advance',1,'Found',null]);
});

test('sorting moves produce sorted snapshots with duplicates and negative numbers', () => {
  for (const operation of ['bubble','insertion','selection','quick','merge']) {
    for (const values of [[3,1,2], [4,-3,3,-3,2,8,0,3], [9,8,7,6,5,4], [5,5,5]]) {
      const frames = algorithmTrace({operation, values});
      assert.deepEqual(frames[0].values, values);
      assert.deepEqual(frames.at(-1).values, [...values].sort((a, b) => a-b));
      for (const frame of frames.slice(0,-1)) {
        assert.ok(frame.answer >= 0 && frame.answer < values.length);
        assert.ok(!frame.done?.includes(frame.answer));
        if (frame.range) assert.ok(frame.range[0] <= frame.answer && frame.range[1] >= frame.answer);
      }
    }
  }
});

test('tree search, graph traversal, shortest paths and removal order use independent rules', () => {
  const trace = operation => algorithmTrace({operation}, () => .3);
  const order = operation => trace(operation).slice(0,-1).map(f => f.answer);
  assert.deepEqual(order('bfs'), [0,1,2,3,4,5,6]);
  assert.deepEqual(order('dfs'), [0,1,3,4,2,5,6]);
  assert.deepEqual(order('preorder'), order('dfs'));
  assert.deepEqual(order('postorder'), [3,4,1,5,6,2,0]);
  assert.deepEqual(order('inorder'), [3,1,4,0,5,2,6]);
  assert.deepEqual(order('bst'), [0,1,4]);
  assert.deepEqual(trace('dijkstra').at(-1).distances, [0,2,1,4,5]);
  const inserts = trace('stack').filter(f => f.extra).map(f => Number(f.extra.split(' ')[1]));
  assert.deepEqual(trace('queue').at(-1).trail, inserts);
  assert.deepEqual(trace('stack').at(-1).trail, [inserts[2],inserts[3],inserts[4],inserts[1],inserts[0]]);
});

test('wrong moves preserve the board, redraws resume the current probe and only completion passes', t => {
  function node(tag, text, className) {
    return { tag, text, className, children: [], classList: { add() {} },
      setAttribute() {}, append(...nodes) { this.children.push(...nodes); },
      replaceChildren() { this.children = []; }, querySelector() { return null; } };
  }
  global.element = node;
  global.button = (text, cls, click) => Object.assign(node('button', text, cls), { click });
  t.after(() => { delete global.element; delete global.button; });
  const trial = {condition:'Binary search', tool:{operation:'binary', values:[1,3,7], target:7}};
  const state = {}, outcome = [];
  function mount() {
    const host = node();
    renderAlgorithmBoard(host, trial, state, ok => outcome.push(ok));
    return host.children[0];
  }
  let board = mount();
  const click = (cls,index) => board.children.find(n => n.className === cls).children[index].click();
  click('algo-array', 2);
  assert.equal(state.cursor, 0);
  click('algo-array', 1);
  board = mount();
  assert.equal(state.cursor, 1);
  click('action-row', 2);
  click('algo-array', 2);
  assert.deepEqual(outcome, [false]);
  click('action-row', 1);
  assert.deepEqual(outcome, [false,true]);
});

test('linked slots, collision wraparound, two pointers and sliding windows trace the expected state', () => {
  const linked = algorithmTrace({operation:'linked'});
  const order = linked.slice(0, -1).map(f => f.answer);
  for (let i = 0; i < order.length; i++) {
    assert.equal(linked[i].links[order[i]], '→ ' + (order[i + 1] ?? '∅'));
  }
  const hashed = algorithmTrace({operation:'hash'}, () => .99);
  assert.deepEqual(hashed.slice(0,3).map(f => f.answer), [6,6,0]);
  assert.equal(hashed.at(-1).values.filter(v => v !== '·').length, 5);
  const pair = algorithmTrace({operation:'pair'}, () => .4);
  assert.equal(pair.at(-2).answer, 'Pair found');
  const window = algorithmTrace({operation:'window',values:[-5,-2,-3,-4,-9]});
  assert.deepEqual(window.map(f => f.answer), ['-10','-9','-16',1,null]);
});

test('all 20 operation families are discoverable and generate finite traces', () => {
  const examples = {
    linear:'linear search', binary:'binary search', bubble:'Bubble sort', selection:'Selection sort',
    quick:'quicksort', insertion:'Insertion sort', merge:'merge sort', linked:'linked list',
    hash:'hash table', pair:'Two pointers', window:'Sliding window sum', bst:'binary search tree',
    bfs:'Breadth first search', dfs:'DFS graph traversal', preorder:'pre-order traversal',
    inorder:'inorder traversal', postorder:'postorder traversal', dijkstra:'Dijkstra’s algorithm',
    queue:'Queue data structure', stack:'Stack data structure',
  };
  for (const [op,text] of Object.entries(examples)) {
    const trial = algorithmLab(text).trials[0];
    assert.equal(trial.tool.operation, op);
    for (const seed of [0, .25, .67, .999]) {
      const frames = algorithmTrace(trial.tool, () => seed);
      assert.ok(frames.length > 1 && frames.length < 50);
      assert.equal(frames.at(-1).answer, null);
      for (const f of frames.slice(0,-1)) {
        if (typeof f.answer === 'number') assert.ok(f.values[f.answer] != null && !f.done?.includes(f.answer));
        else assert.ok(f.numeric || f.extra === f.answer || f.choices?.includes(f.answer));
      }
    }
  }
});
