'use strict';

// Each entry maps a reading to a supported operation, never to executable page code.
const operations = [
  ['linked', /\b(?:singly[ -])?linked[ -]lists?\b/i, 'Linked list',
    'Start at the head and follow each next pointer through the scattered memory slots.',
    'Look below the current node for the address of the next one.',
    'Each node stores a value and a link. Physical neighbors in memory do not determine the traversal order.'],
  ['hash', /\b(?:linear probing|open addressing|hash[ -]?tables?|hashing)\b/i, 'Hash table',
    'Insert each key into a seven-slot table. Start at key mod 7 and resolve collisions by linear probing.',
    'When the calculated slot is occupied, advance by one. Wrap around after slot 6.',
    'A hash chooses the starting slot. Linear probing searches consecutive slots until an empty one is found.'],
  ['pair', /\b(?:two[ -]pointers?|pair sum|two[ -]sum)\b/i, 'Two pointers',
    'Find a pair with the target sum in an ascending array. Move just one pointer at a time.',
    'Does the current sum need to rise or fall?',
    'When the sum is too small, even the largest partner cannot make the left value work. When too large, the right value cannot work.'],
  ['window', /\bsliding[ -]window\b/i, 'Sliding window',
    'Find the largest sum of three consecutive values. Slide the highlighted window one place at a time.',
    'Subtract the leaving value and add the incoming one.',
    'Consecutive windows share two entries. Only the outgoing and incoming values change the running sum.'],
  ['binary', /\bbinary[ -]search\b(?![ -]tree)/i, 'Binary search',
    'Probe an ordered array and eliminate ranges until you find the target or rule it out.',
    'Compare the middle value with the target. Which side could still contain it?',
    'Every comparison eliminates the midpoint and the impossible half. This relies on sorted data.'],
  ['linear', /\b(?:linear|sequential)[ -]search\b/i, 'Linear search',
    'Inspect the array from the left and stop at the first match.',
    'Which index comes immediately after the last one you checked?',
    'Linear search checks consecutive entries. A miss requires inspecting every entry.'],
  ['bubble', /\bbubble[ -]?sort\b/i, 'Bubble sort',
    'Compare neighbors to move the largest remaining value to the right on every pass.',
    'Which of the two neighbors belongs on the left?',
    'Adjacent swaps carry the largest remaining value to the end. A pass with no swaps proves the list is sorted.'],
  ['insertion', /\binsertion[ -]?sort\b/i, 'Insertion sort',
    'Insert each highlighted value into the sorted region on its left.',
    'Find the first larger value or leave the key in place.',
    'Shifting larger entries right creates one open position for the key. The sorted prefix grows by one.'],
  ['selection', /\bselection[ -]?sort\b/i, 'Selection sort',
    'Choose a value for each open position until the array is sorted.',
    'Find the smallest remaining value.',
    'Each swap places the minimum of the unsorted region at its front. The completed prefix stays fixed.'],
  ['merge', /\bmerge[ -]?sort\b/i, 'Merge sort',
    'Merge runs from the bottom up. Build each output from the two highlighted heads.',
    'Take the smaller head. When values tie, take the left one first.',
    'Merging sorted runs produces a longer sorted run. Doubling the run length eventually covers the array.'],
  ['quick', /\bquick[ -]?sort\b/i, 'Quicksort',
    'Partition each range around its last value. Place the pivot before solving the two subranges.',
    'Count entries strictly smaller than the pivot within the active range.',
    'After partitioning, smaller values are to the left and the rest are to the right. Each side can be sorted independently.'],
  ['bfs', /\b(?:breadth[ -]?first(?:[ -](?:search|traversal))?|bfs|level[ -]order traversal)\b/i, 'Breadth-first search',
    'Visit nodes by distance from the root. Discover siblings from left to right.',
    'A queue processes the earliest discovered node first.',
    'Breadth-first search visits each level before the next. On an unweighted graph this reaches nodes in order of shortest path length.'],
  ['dfs', /\b(?:depth[ -]?first(?:[ -](?:search|traversal))?|dfs)\b/i, 'Depth-first search',
    'Visit each node on arrival. Explore the left branch fully before backtracking.',
    'Descend to the first unvisited child. Return to the parent at a dead end.',
    'Depth-first search follows a branch before returning to explore another. The active path behaves like a stack.'],
  ['inorder', /\bin[ -]?order traversal\b/i, 'Inorder traversal',
    'Walk the tree in left, root, right order.',
    'Visit the left subtree before its parent and the right subtree after.',
    'Inorder traversal reads a binary search tree in sorted order.'],
  ['preorder', /\bpre[ -]?order traversal\b/i, 'Preorder traversal',
    'Walk the tree in root, left, right order.',
    'Visit the parent before either child.',
    'Preorder records each root before traversing its left and right subtrees.'],
  ['postorder', /\bpost[ -]?order traversal\b/i, 'Postorder traversal',
    'Walk the tree in left, right, root order.',
    'A parent waits for both subtrees to finish.',
    'Postorder processes both subtrees before their parent.'],
  ['bst', /\b(?:binary[ -]search[ -]trees?|bst)\b/i, 'Binary search tree',
    'Find a key by following one branch at each comparison.',
    'Start at the root. Smaller values are on the left and larger ones are on the right.',
    'Each comparison rules out a whole subtree. A balanced tree keeps the search path short.'],
  ['dijkstra', /\bdijkstra(?:[’\x27]s)?\b/i, 'Dijkstra’s algorithm',
    'Settle nodes in order of shortest distance from A. Edge labels are costs.',
    'Choose the lowest tentative total distance. Break ties alphabetically.',
    'With nonnegative costs, the smallest unsettled distance is final. Relaxing its edges can improve neighboring estimates.'],
  ['stack', /\b(?:stack data structure|last[ -]in[, ]+[ -]?first[ -]out|lifo|stacks?)\b/i, 'Stack',
    'Run the operation stream. Add incoming values and remove the correct item on each pop.',
    'The top is on the right. Which item arrived last?',
    'A stack removes the most recently pushed item first.'],
  ['queue', /\b(?:queue data structure|first[ -]in[, ]+[ -]?first[ -]out|fifo|queues?)\b/i, 'Queue',
    'Run the operation stream. Add incoming values and remove the correct item on each dequeue.',
    'Items arrive on the right. Which item has waited longest?',
    'A queue removes the earliest item still waiting.'],
];

function algorithmLab(reading, context = {}) {
  const { title = '', focus = '' } = context;
  if (!reading.trim() || /\b(?:implement\w*|coding|code|write a program|debug\w*|python|javascript|typescript|java|rust|html|css|complexity|big[ -]?o|proof)\b|c\+\+/i.test(focus)) return null;
  const selected = operations.filter(([, pattern]) => pattern.test(focus));
  if (focus && !selected.length && !/\b(?:algorithm\w*|data structures?|sorting|searching|traversal|trace|visuali[sz]\w*|dry run)\b/i.test(focus)) return null;
  const matches = [];
  for (const spec of selected.length ? selected : operations) {
    const [op, pattern] = spec;
    const occurrences = Array.from(reading.matchAll(new RegExp(pattern, 'gi')));
    if (!occurrences.length) continue;
    // Headers and sidebars often repeat algorithm names. Prefer an actual worked example.
    const excerpts = occurrences.map(hit => {
      const text = reading.slice(Math.max(0, hit.index - 110), hit.index + hit[0].length + 290).trim();
      const details = text.match(/\b(?:array|elements?|indices|index|target|sorted|sorting|swap|traversal|nodes?|searches|divide|midpoint|pivot|edges?|push|pop|fifo|lifo|enqueue|dequeue)\b/gi);
      return { text, quality: (details?.length || 0) + (/\[\s*-?\d+\s*,/.test(text) ? 6 : 0) };
    });
    const { text: evidence, quality } = excerpts.sort((a,b) => b.quality - a.quality)[0];
    if (op === 'window' && !/\b(?:array|subarray|sum|algorithm|sequence|substring)\b/i.test(evidence)) continue;
    if (op === 'hash' && (!/\b(?:tables?|keys?|collisions?|probing|slots?|buckets?|addressing)\b/i.test(evidence) ||
      /\b(?:quadratic probing|separate chaining|double hashing)\b/i.test(evidence) && !/linear probing/i.test(evidence))) continue;
    if (op === 'stack' && !/\b(?:push|pop|lifo|last[ -]in|stack data structure)\b/i.test(evidence)) continue;
    if (op === 'queue' && (!/\b(?:enqueue|dequeue|fifo|first[ -]in|queue data structure)\b/i.test(evidence) || /\bpriority queue\b/i.test(evidence))) continue;
    if (['bfs', 'dfs', 'bst', 'dijkstra'].includes(op) && !/\b(?:algorithm\w*|graphs?|trees?|travers\w+|search|nodes?|vertices|paths?|queue|stack)\b/i.test(evidence)) continue;
    if (!selected.length && !pattern.test(title) && occurrences.length < 2 && !quality && reading.length > 130) continue;
    const score = (pattern.test(title) ? 10 : 0) + Math.min(occurrences.length, 6) + (quality ? 2 : 0);
    matches.push({ spec, score, evidence, position:occurrences[0].index });
  }
  if (!matches.length) return null;
  matches.sort((a, b) => b.score - a.score);
  const primary = matches[0];
  const related = context.coverage ? matches.sort((a,b)=>a.position-b.position) :
    matches.filter(({score}) => selected.length || score === primary.score).slice(0, 2);
  const trials = related.map(({ spec: [operation, , condition, situation, hint, explanation], evidence,position }) => {
    const tool = { operation };
    // Restrict extracted examples to small integer arrays that fit the board.
    if (['binary', 'linear', 'window', 'bubble', 'insertion', 'selection', 'merge', 'quick'].includes(operation)) {
      const array = evidence.match(/\[\s*(-?\d{1,2}(?:\s*,\s*-?\d{1,2}){2,7})\s*\]/);
      const numbers = array?.[1].split(',').map(Number);
      const sorted = numbers?.every((n, i) => !i || n >= numbers[i - 1]);
      if (numbers && (operation === 'linear' || (operation === 'window' ? numbers.length > 3 : operation === 'binary' ? sorted : !sorted))) {
        tool.values = numbers;
        const target = evidence.match(/\b(?:target|key|find|search for|x)\s*(?:is|=|:)?\s*(-?\d{1,2})\b/i);
        if (target && ['binary', 'linear'].includes(operation)) tool.target = Number(target[1]);
      }
    }
    return { kind: 'algorithm', condition, situation, hint, explanation, outcome: explanation,
      source: context.source || 'reading', evidence, generated: true, tool,position };
  });
  return { practical: true, title: trials.map(t => t.condition).join(' · '),
    mission: 'Run the algorithm by hand. Each move changes the board.',
    nextTopic: 'Try a different input and compare the number of moves.', trials };
}

module.exports = { algorithmLab };
