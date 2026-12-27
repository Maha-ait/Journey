const http = require('node:http');
const { readFile, stat } = require('node:fs/promises');
const { extname, join, normalize, resolve } = require('node:path');

const ROOT = resolve(__dirname);
const PORT = Number(process.env.PORT) || 4174;
const COMMANDS = [
  { id: 'init', command: 'tsc --init', purpose: 'Create a tsconfig.json file.', when: 'Start a new TypeScript project.' },
  { id: 'watch', command: 'tsc --watch', purpose: 'Recompile when a TypeScript file changes.', when: 'Work while the compiler stays running.' },
  { id: 'noemit', command: 'tsc --noEmit', purpose: 'Type-check without writing JavaScript files.', when: 'Check a project or CI run without build output.' },
];

let session = {
  geminiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  ollamaUrl: process.env.OLLAMA_URL || 'http://127.0.0.1:11434',
  ollamaModel: process.env.OLLAMA_MODEL || 'qwen3:8b',
};

const labSchema = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    objective: { type: 'string' },
    levels: {
      type: 'array', minItems: 3, maxItems: 3,
      items: {
        type: 'object',
        properties: {
          command: { type: 'string', enum: COMMANDS.map(item => item.command) },
          title: { type: 'string' },
          prompt: { type: 'string' },
          options: { type: 'array', minItems: 4, maxItems: 4, items: { type: 'string' } },
          correctIndex: { type: 'integer', minimum: 0, maximum: 3 },
          hint: { type: 'string' },
          explanation: { type: 'string' },
        },
        required: ['command', 'title', 'prompt', 'options', 'correctIndex', 'hint', 'explanation'],
      },
    },
    commandCards: {
      type: 'array', minItems: 3, maxItems: 3,
      items: {
        type: 'object',
        properties: {
          command: { type: 'string', enum: COMMANDS.map(item => item.command) },
          purpose: { type: 'string' },
          when: { type: 'string' },
        },
        required: ['command', 'purpose', 'when'],
      },
    },
  },
  required: ['title', 'objective', 'levels', 'commandCards'],
};

const fallbackLab = {
  title: 'TypeScript command basics',
  objective: 'Use three tsc commands to start, watch, and type-check a TypeScript project.',
  levels: [
    {
      command: 'tsc --init',
      title: 'Start a project',
      prompt: 'You have a new folder with src/index.ts. Which command creates a tsconfig.json so the compiler knows how to build the project?',
      options: ['tsc --init', 'tsc --watch', 'tsc --noEmit', 'node src/index.ts'],
      correctIndex: 0,
      hint: 'The command that starts a new config is short and literal.',
      explanation: 'tsc --init writes a commented tsconfig.json with common compiler options. Run it once when you start a TypeScript project.',
    },
    {
      command: 'tsc --watch',
      title: 'Keep the compiler awake',
      prompt: 'You are editing src/index.ts and want TypeScript to compile again whenever you save. Which command?',
      options: ['tsc --noEmit', 'tsc --init', 'tsc --watch', 'npm install typescript'],
      correctIndex: 2,
      hint: 'The word in the command is about watching files.',
      explanation: 'tsc --watch starts a long-running compiler session. It recompiles when files change, so you do not have to run tsc manually after every edit.',
    },
    {
      command: 'tsc --noEmit',
      title: 'Check without output',
      prompt: 'You want type errors but no .js files written to disk. Which command?',
      options: ['tsc --init', 'tsc --watch', 'tsc --noEmit', 'tsc --outFile'],
      correctIndex: 2,
      hint: 'The command says “no emit” — no files out.',
      explanation: 'tsc --noEmit runs type checking and skips JavaScript output. It is common in CI and in projects where another bundler writes the final files.',
    },
  ],
  commandCards: COMMANDS.map(item => ({ command: item.command, purpose: item.purpose, when: item.when })),
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function send(response, status, body, type = 'application/json; charset=utf-8') {
  response.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  response.end(body);
}

async function readBody(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 40000) throw new Error('Request too large.');
  }
  return body;
}

const systemPrompt = [
  'You are building a short TypeScript command lab for a beginner.',
  'The learner has a deterministic terminal simulator for exactly three commands: tsc --init, tsc --watch, tsc --noEmit.',
  'Create exactly three levels, one per command, from recall to application.',
  'Each level needs four distinct options, one unambiguous correct answer, a hint that does not reveal the answer, and a concise explanation.',
  'Do not invent command output or file names beyond tsconfig.json, src/index.ts, and .js output.',
  'Return only the requested JSON.',
].join(' ');

async function callGemini(payload) {
  if (!session.geminiKey) throw new Error('No Gemini key configured.');
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(session.geminiModel)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': session.geminiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: JSON.stringify(payload) }] }],
      generationConfig: {
        temperature: 0.3,
        maxOutputTokens: 2200,
        responseMimeType: 'application/json',
        responseJsonSchema: labSchema,
      },
    }),
    signal: AbortSignal.timeout(45000),
  });
  if (!response.ok) throw new Error(`Gemini returned ${response.status}.`);
  const data = await response.json();
  const text = data.candidates?.[0]?.content?.parts
    ?.filter(part => !part.thought)
    .map(part => part.text || '')
    .join('')
    .trim();
  if (!text) throw new Error('Gemini returned no content.');
  return text;
}

async function callOllama(payload) {
  const response = await fetch(`${session.ollamaUrl.replace(/\/$/, '')}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: session.ollamaModel,
      stream: false,
      format: labSchema,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: JSON.stringify(payload) },
      ],
      options: { temperature: 0.3 },
    }),
    signal: AbortSignal.timeout(300000),
  });
  if (!response.ok) throw new Error(`Ollama returned ${response.status}.`);
  const data = await response.json();
  const text = data.message?.content;
  if (!text) throw new Error('Ollama returned no content.');
  return text;
}

function validLab(lab) {
  if (!lab || typeof lab !== 'object') return false;
  if (typeof lab.title !== 'string' || typeof lab.objective !== 'string') return false;
  if (!Array.isArray(lab.levels) || lab.levels.length !== 3) return false;
  for (const level of lab.levels) {
    if (!level || typeof level.title !== 'string' || typeof level.prompt !== 'string' ||
        !COMMANDS.some(item => item.command === level.command) ||
        !Array.isArray(level.options) || level.options.length !== 4 ||
        !Number.isInteger(level.correctIndex) || level.correctIndex < 0 || level.correctIndex > 3 ||
        typeof level.hint !== 'string' || typeof level.explanation !== 'string') return false;
  }
  if (!Array.isArray(lab.commandCards) || lab.commandCards.length !== 3) return false;
  return lab.commandCards.every(card => card && COMMANDS.some(item => item.command === card.command));
}

async function buildLab(topic) {
  const payload = { topic, commands: COMMANDS };
  const errors = [];
  if (session.geminiKey) {
    try {
      const text = await callGemini(payload);
      const lab = JSON.parse(text);
      if (validLab(lab)) return { lab, source: 'gemini', model: session.geminiModel };
      errors.push('Gemini returned an invalid lab.');
    } catch (error) { errors.push(`Gemini: ${error.message}`); }
  }
  try {
    const text = await callOllama(payload);
    const lab = JSON.parse(text);
    if (validLab(lab)) return { lab, source: 'ollama', model: session.ollamaModel };
    errors.push('Ollama returned an invalid lab.');
  } catch (error) { errors.push(`Ollama: ${error.message}`); }
  return { lab: fallbackLab, source: 'built-in', model: 'local fallback', notes: errors };
}

async function handleConfig(request, response) {
  try {
    const data = JSON.parse((await readBody(request)) || '{}');
    if (typeof data.geminiKey === 'string') {
      const key = data.geminiKey.trim();
      if (key && (key.length < 10 || key.length > 300)) throw new Error('Enter a valid Gemini API key.');
      session.geminiKey = key;
    }
    if (typeof data.geminiModel === 'string' && /^[a-zA-Z0-9_.-]{1,90}$/.test(data.geminiModel)) {
      session.geminiModel = data.geminiModel;
    }
    if (typeof data.ollamaModel === 'string' && /^[a-zA-Z0-9_.:/-]{1,120}$/.test(data.ollamaModel)) {
      session.ollamaModel = data.ollamaModel;
    }
    return send(response, 200, JSON.stringify({ ok: true, gemini: Boolean(session.geminiKey), ollamaModel: session.ollamaModel }));
  } catch (error) {
    return send(response, 400, JSON.stringify({ error: error.message }));
  }
}

async function handleBuild(request, response) {
  try {
    const data = JSON.parse((await readBody(request)) || '{}');
    const topic = typeof data.topic === 'string' ? data.topic.trim().slice(0, 200) : 'TypeScript basics commands';
    const result = await buildLab(topic);
    return send(response, 200, JSON.stringify(result));
  } catch (error) {
    return send(response, 500, JSON.stringify({ error: error.message }));
  }
}

async function serveStatic(request, response) {
  const url = new URL(request.url, 'http://localhost');
  const requested = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
  const path = normalize(join(ROOT, requested));
  if (!path.startsWith(ROOT)) return send(response, 403, 'Forbidden', 'text/plain; charset=utf-8');
  try {
    const info = await stat(path);
    if (!info.isFile()) throw new Error('Not a file');
    const data = await readFile(path);
    send(response, 200, data, MIME[extname(path)] || 'application/octet-stream');
  } catch {
    send(response, 404, 'Not found', 'text/plain; charset=utf-8');
  }
}

const server = http.createServer((request, response) => {
  if (request.method === 'POST' && request.url === '/api/config') return handleConfig(request, response);
  if (request.method === 'POST' && request.url === '/api/build-lab') return handleBuild(request, response);
  if (request.method === 'GET' && request.url === '/api/status') {
    return send(response, 200, JSON.stringify({
      gemini: Boolean(session.geminiKey),
      geminiModel: session.geminiModel,
      ollamaUrl: session.ollamaUrl,
      ollamaModel: session.ollamaModel,
      commands: COMMANDS,
    }));
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    send(response, 405, 'Method not allowed', 'text/plain; charset=utf-8');
    return;
  }
  serveStatic(request, response);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`TS Command Lab running at http://127.0.0.1:${PORT}`);
  console.log(session.geminiKey
    ? `Builder: Gemini ${session.geminiModel} → Ollama ${session.ollamaModel} → built-in.`
    : `Builder: Ollama ${session.ollamaModel} → built-in. Add GEMINI_API_KEY for the primary model.`);
});
