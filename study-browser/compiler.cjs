const { execFile } = require('node:child_process');
const { languages, isMarkup } = require('./languages.js');

const CODE_LIMIT = 22000;
const INPUT_LIMIT = 4000;

// Runs inside Bubblewrap. Source and stdin arrive as data over a pipe.
const runner = String.raw`
import ctypes, json, os, resource, shutil, subprocess, sys, tempfile

def run(args, seconds, stdin=None):
    with tempfile.TemporaryFile(dir='.') as output:
        try:
            status = subprocess.run(args, input=stdin or b'', stdout=output,
                                    stderr=subprocess.STDOUT, timeout=seconds).returncode
        except subprocess.TimeoutExpired:
            status = None
        except FileNotFoundError as error:
            return dict(status=127, output=f'Install {error.filename} in WSL Ubuntu to use this toolchain.')
        output.seek(0)
        text = output.read(12001)
        suffix = '\n[Output truncated]' if len(text) > 12000 else ''
        return dict(status=status, output=text[:12000].decode('utf-8', 'replace') + suffix)

request = json.load(sys.stdin)
language = request['language']
memory = 2 ** 31 if language in ('java', 'kotlin', 'rust', 'swift', 'javascript', 'typescript', 'flutter') else 2 ** 29
resource.setrlimit(resource.RLIMIT_FSIZE, (2 ** 26, 2 ** 26))
resource.setrlimit(resource.RLIMIT_AS, (memory, memory))
resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
resource.setrlimit(resource.RLIMIT_NOFILE, (64, 64))
resource.setrlimit(resource.RLIMIT_NPROC, (96, 96))
# Keep the program from reopening the runner's result pipe through /proc.
ctypes.CDLL(None).prctl(4, 0, 0, 0, 0)  # PR_SET_DUMPABLE

def build_flutter():
    template = '/opt/study-browser-flutter'
    sdk = '/opt/flutter'
    cache = sdk + '/bin/cache'
    dart = cache + '/dart-sdk/bin/dart'
    files = ('pubspec.yaml', 'pubspec.lock', '.dart_tool/package_config.json')
    if not os.path.isfile(dart) or any(not os.path.isfile(f'{template}/{file}') for file in files):
        return dict(status=127, output='Set up the offline Flutter SDK and sample project in WSL Ubuntu as described in the Study Browser README.')
    os.mkdir('.dart_tool')
    os.mkdir('lib')
    for file in files:
        shutil.copyfile(f'{template}/{file}', file)
    graph = '.dart_tool/package_graph.json'
    if os.path.isfile(f'{template}/{graph}'):
        shutil.copyfile(f'{template}/{graph}', graph)
    with open('lib/main.dart', 'w', encoding='utf-8') as source:
        source.write(request['code'])
    os.environ.update(FLUTTER_ROOT=sdk, FLUTTER_ALREADY_LOCKED='true', PUB_CACHE='/opt/study-browser-pub-cache', CI='true',
                      GIT_CONFIG_COUNT='1', GIT_CONFIG_KEY_0='safe.directory', GIT_CONFIG_VALUE_0=sdk)
    return run([dart, cache + '/flutter_tools.snapshot', '--suppress-analytics', 'build', 'bundle',
                '--debug', '--no-pub', '--target-platform', 'linux-x64'], 32)

def compile_and_run():
    sanitize = ['-Wall', '-Wextra', '-g', '-fsanitize=undefined', '-fno-sanitize-recover=all']
    jvm = ['-Xmx192m', '-XX:+UseSerialGC', '-XX:-UseCompressedOops', '-XX:-UseCompressedClassPointers',
           '-XX:ActiveProcessorCount=2', '-XX:ReservedCodeCacheSize=32m']
    node = ['node', '--jitless', '--no-expose-wasm', '--max-old-space-size=96']
    commands = {
        'c': ('main.c', ['gcc', '-std=c17', *sanitize, 'main.c', '-lm', '-o', 'main'], ['./main']),
        'cpp': ('main.cpp', ['g++', '-std=c++20', *sanitize, 'main.cpp', '-o', 'main'], ['./main']),
        'java': ('Main.java', ['javac', *['-J' + arg for arg in jvm], 'Main.java'], ['java', *jvm, '-cp', '.', 'Main']),
        'kotlin': ('Main.kt', ['kotlinc', *['-J' + arg for arg in jvm], 'Main.kt', '-include-runtime', '-d', 'main.jar'],
                   ['java', *jvm, '-jar', 'main.jar']),
        'python': ('main.py', ['python3', '-I', '-m', 'py_compile', 'main.py'], ['python3', '-I', 'main.py']),
        'rust': ('main.rs', ['rustc', '--edition=2021', 'main.rs', '-o', 'main'], ['./main']),
        'swift': ('main.swift', ['swiftc', '-module-cache-path', '/tmp/module-cache', 'main.swift', '-o', 'main'], ['./main']),
        'javascript': ('main.js', [*node, '--check', 'main.js'], [*node, 'main.js']),
        'typescript': ('main.ts', ['node', request.get('tsc', '/usr/local/bin/tsc'), '--target', 'ES2022',
                        '--module', 'commonjs', '--outDir', 'out', 'main.ts', 'globals.d.ts'], [*node, 'out/main.js']),
    }
    if language == 'typescript':
        with open('globals.d.ts', 'w', encoding='utf-8') as shim:
            shim.write('declare const process: any;\ndeclare const require: any;\ndeclare const module: any;\n'
                       'declare const __dirname: string;\ndeclare const Buffer: any;\n')
    name, build, execute = commands[language]
    with open(name, 'w', encoding='utf-8') as source:
        source.write(request['code'])
    compiler = run(build, 23 if language in ('kotlin', 'swift', 'typescript') else 10)
    program = None
    if compiler['status'] == 0:
        os.environ['UBSAN_OPTIONS'] = 'print_stacktrace=1'
        program = run(execute, 4, request['stdin'].encode('utf-8'))
    return dict(compiler=compiler, program=program)

result = dict(compiler=build_flutter(), program=None) if language == 'flutter' else compile_and_run()
print(json.dumps(result))
`;

function compilerInput(language, code, stdin, allowEmpty = false) {
  if (!Object.hasOwn(languages, language)) throw new Error('Choose a supported programming language.');
  if (typeof code !== 'string' || (!allowEmpty && !code.trim()) || code.length > CODE_LIMIT || code.includes('\0')) {
    throw new Error(`Enter ${languages[language]} source up to ${CODE_LIMIT.toLocaleString()} characters.`);
  }
  if (typeof stdin !== 'string' || stdin.length > INPUT_LIMIT) {
    throw new Error(`Program input must be ${INPUT_LIMIT.toLocaleString()} characters or fewer.`);
  }
  return { language, code: code.toWellFormed().replace(/\r\n?/g, '\n'), stdin: stdin.toWellFormed() };
}

let wslHome;

function wslHomePath() {
  if (wslHome) return Promise.resolve(wslHome);
  return new Promise((resolve, reject) => {
    execFile('wsl.exe', ['--distribution', 'Ubuntu', '--cd', '/', '--exec', 'printenv', 'HOME'],
      { timeout: 30000, maxBuffer: 20000, windowsHide: true }, (error, stdout) => {
        const value = stdout?.trim();
        if (error || !value) {
          reject(new Error(error?.killed ? 'Ubuntu took too long to start. Try the compiler again.' :
            'Unable to start WSL Ubuntu for the TypeScript compiler. Check that Ubuntu is available.'));
          return;
        }
        wslHome = value;
        resolve(value);
      });
  });
}

async function runCode(input) {
  if (isMarkup(input.language)) throw new Error('Use the HTML or CSS preview in the sidebar.');
  const toolPaths = ['/usr/bin', '/usr/local/bin', '/opt/swift/usr/bin', '/opt/kotlinc/bin'];
  const typescriptRoot = input.language === 'typescript' ? `${await wslHomePath()}/.local/typescript` : '';
  const mounts = ['/etc/alternatives', '/etc/java-17-openjdk', '/etc/java-21-openjdk', '/etc/java-25-openjdk',
    '/opt/swift', '/opt/kotlinc', '/opt/flutter', '/opt/study-browser-flutter', '/opt/study-browser-pub-cache',
    ...(typescriptRoot ? [typescriptRoot] : [])];
  return new Promise((resolve, reject) => {
    const child = execFile('wsl.exe', ['--distribution', 'Ubuntu', '--cd', '/', '--exec',
      '/usr/bin/timeout', '--kill-after=1s', '37s', '/usr/bin/bwrap', '--unshare-all', '--unshare-user',
      '--disable-userns', '--new-session', '--die-with-parent', '--clearenv', '--setenv', 'PATH', toolPaths.join(':'),
      '--setenv', 'HOME', '/tmp', '--setenv', 'LC_ALL', 'C.UTF-8',
      '--ro-bind', '/usr', '/usr', ...mounts.flatMap(path => ['--ro-bind-try', path, path]),
      ...(input.language === 'flutter' ? ['--overlay-src', '/opt/flutter/bin/cache', '--tmp-overlay', '/opt/flutter/bin/cache'] : []),
      '--symlink', 'usr/bin', '/bin', '--symlink', 'usr/lib', '/lib', '--symlink', 'usr/lib64', '/lib64',
      '--size', '268435456', '--tmpfs', '/tmp', '--dev', '/dev', '--proc', '/proc', '--chdir', '/tmp',
      '--', '/usr/bin/python3', '-I', '-c', runner],
    { timeout: 45000, maxBuffer: 200000, windowsHide: true }, (error, stdout, stderr) => {
      if (error?.killed || error?.code === 124 || error?.code === 137) {
        return reject(new Error('The compiler sandbox timed out. Try a smaller program.'));
      }
      if (!error) {
        try { return resolve(JSON.parse(stdout)); }
        catch { return reject(new Error('The compiler sandbox returned unreadable output.')); }
      }
      const detail = (stderr || stdout).replace(/\0/g, '').trim().slice(0, 350);
      reject(new Error(`The local compiler needs WSL Ubuntu, Bubblewrap, Python 3, and the language toolchain.${detail ? ` ${detail}` : ''}`));
    });
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify(typescriptRoot ? { ...input, tsc: `${typescriptRoot}/bin/tsc` } : input), 'utf8');
  });
}

module.exports = { compilerInput, runCode };
