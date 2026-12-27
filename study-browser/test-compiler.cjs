const assert = require('node:assert/strict');
const { compilerInput, runCode } = require('./compiler.cjs');

const runCpp = (code, stdin = '') => runCode(compilerInput('cpp', code, stdin));

async function checkCompiler() {
  const good = await runCpp(`#include <iostream>
#include <fstream>
int main() {
  int value;
  std::cin >> value;
  std::cout << value * 2 << ' ' << std::ifstream("/mnt/c/Windows/win.ini").good();
}`, '21');
  assert.equal(good.compiler.status, 0);
  assert.deepEqual(good.program, { status: 0, output: '42 0' });

  const invalid = await runCpp('int main() { return missing; }');
  assert.match(invalid.compiler.output, /main\.cpp:1:\d+: error:/);
  assert.equal(invalid.program, null);

  const runtime = await runCpp('int main() { volatile int zero = 0; return 1 / zero; }');
  assert.match(runtime.program.output, /main\.cpp:1:\d+: runtime error: division by zero/);
  const c = await runCode(compilerInput('c', '#include <stdio.h>\nint main(void) { puts("C works"); }', ''));
  assert.equal(c.program.output.trim(), 'C works');
  const python = await runCode(compilerInput('python', 'print(input()[::-1])', 'level'));
  assert.equal(python.program.output.trim(), 'level');
  console.log('C, C++, and Python verified, including input, diagnostic lines, and filesystem isolation.');

  if (process.argv.includes('--toolchains')) {
    const samples = {
      java: 'public class Main { public static void main(String[] args) { System.out.println("works"); } }',
      kotlin: 'fun main() { println("works") }',
      rust: 'fn main() { println!("works"); }',
      swift: 'print("works")',
      javascript: 'console.log("works")',
      typescript: 'const message: string = "works"; console.log(message);',
    };
    for (const [language, code] of Object.entries(samples)) {
      const result = await runCode(compilerInput(language, code, ''));
      assert.equal(result.compiler.status, 0, `${language}: ${result.compiler.output}`);
      assert.equal(result.program?.output.trim(), 'works', language);
      console.log(`${language} compiled and ran.`);
    }
    const typescriptInput = await runCode(compilerInput('typescript',
      'const text: string = require("fs").readFileSync(0, "utf8").trim();\nconsole.log(text.toUpperCase());', 'level'));
    assert.equal(typescriptInput.compiler.status, 0, typescriptInput.compiler.output);
    assert.equal(typescriptInput.program.output.trim(), 'LEVEL');
    console.log('TypeScript compiled and ran with stdin.');
    const flutter = await runCode(compilerInput('flutter',
      "import 'package:flutter/material.dart';\nvoid main() => runApp(const MaterialApp(home: Text('works')));", ''));
    assert.equal(flutter.compiler.status, 0, flutter.compiler.output);
    assert.equal(flutter.program, null);
    console.log('Flutter bundle compiled.');
  }
}

checkCompiler().catch(error => { console.error(error); process.exitCode = 1; });
