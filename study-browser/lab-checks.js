// The same small arithmetic grammar checks answers and drives experiment plots.
// Never evaluate a page, model response, or learner entry as JavaScript.
function labNumber(value, x, bindings) {
  if (typeof value !== 'string' || value.length > 180) return NaN;
  const expression = value.trim().toLowerCase().replace(/[−–]/g, '-').replace(/×/g, '*')
    .replace(/÷/g, '/').replace(/²/g, '^2').replace(/³/g, '^3');
  const tokens = expression.match(/\d*\.?\d+(?:e[+-]?\d+)?|pi|sqrt|sin|cos|tan|abs|exp|log|ln|\S/g) || [];
  let i = 0;
  function factor() {
    const token = tokens[i++];
    if (token === '-') return -factor();
    if (token === '+') return factor();
    let n;
    if (token === '(' || /^(sqrt|sin|cos|tan|abs|exp|log|ln)$/.test(token)) {
      if (token !== '(' && tokens[i++] !== '(') return NaN;
      n = sum();
      if (tokens[i++] !== ')') return NaN;
      if (token !== '(') n = Math[token === 'ln' ? 'log' : token === 'log' ? 'log10' : token](n);
    } else if (bindings && Object.hasOwn(bindings,token)) n=bindings[token];
    else if (token === 'x') n = x ?? NaN;
    else if (token === 'pi' || token === 'π') n = Math.PI;
    else n = Number(token);
    if (tokens[i] === '%') { i++; n /= 100; }
    if (tokens[i] === '^') { i++; n **= factor(); }
    return Number.isFinite(n) ? n : NaN;
  }
  function product() {
    let n = factor();
    while (tokens[i] === '*' || tokens[i] === '/') {
      const op = tokens[i++];
      const operand = factor();
      if (op === '/' && operand === 0) return NaN;
      n = op === '*' ? n * operand : n / operand;
    }
    return n;
  }
  function sum() {
    let n = product();
    while (tokens[i] === '+' || tokens[i] === '-') {
      const op = tokens[i++];
      const term = product();
      n = op === '+' ? n + term : n - term;
    }
    return n;
  }
  const result = sum();
  return i === tokens.length && Number.isFinite(result) ? result : NaN;
}

function sameLabNumber(entry, expected) {
  const actual = labNumber(entry.replace(/^\s*[a-z]\s*=\s*/i, ''));
  return Number.isFinite(actual) && Number.isFinite(expected) &&
    Math.abs(actual - expected) <= 1e-9 * Math.max(Math.abs(actual), Math.abs(expected));
}

function checkLabRun(result, expected) {
  const { compiler, program } = result;
  if (compiler.status !== 0) return { ok: false, message: compiler.status === null ?
    'Compilation timed out.' : 'Fix the first compiler error and run again.', output: compiler.output };
  if (program?.status !== 0) return { ok: false, message: program?.status === null ?
    'Your program timed out. Check for a loop that never ends.' : 'The program did not finish successfully.',
    output: program?.output || compiler.output };
  const normalize = text => text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  const output = normalize(program.output);
  const target = normalize(expected);
  if (output === target) return { ok: true, message: 'Compiled successfully. Your output matches the target.', output };
  const lines = output.split('\n');
  const wanted = target.split('\n');
  let line = 0;
  while (lines[line] === wanted[line]) line++;
  const reason = lines[line] == null ? 'is missing' : wanted[line] == null ? 'is extra' :
    lines[line].trim() === wanted[line].trim() ? 'has different spacing' : 'differs from the target';
  return { ok: false, message: 'Compiled successfully. Line ' + (line + 1) + ' ' + reason + '.', output };
}

if (typeof module !== 'undefined') module.exports = { labNumber, sameLabNumber, checkLabRun };
