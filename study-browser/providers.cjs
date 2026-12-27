const DEFAULT_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const LOCAL_MODEL = process.env.OLLAMA_MODEL || 'qwen3:8b';
const localUrl = 'http://127.0.0.1:11434/api/';

async function localReady() {
  try {
    const response = await fetch(localUrl + 'tags', { redirect: 'error', signal: AbortSignal.timeout(2500) });
    return response.ok && (await response.json()).models.some(item => item.name === LOCAL_MODEL);
  } catch { return false; }
}

async function request(provider, config, { instruction, localInstruction, data, localData, schema, localSchema, limit }) {
  const local = provider === 'Ollama';
  const model = local ? LOCAL_MODEL : config.model;
  const input = JSON.stringify(local && localData ? localData : data);
  const url = local ? localUrl + 'chat' :
    'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
  const headers = { 'Content-Type': 'application/json' };
  if (!local) headers['x-goog-api-key'] = config.key;
  const body = local ? {
    model, stream: false, think: false, format: localSchema || schema,
    messages: [{ role: 'system', content: localInstruction || instruction }, { role: 'user', content: input }],
    options: { temperature: 0.2, num_predict: limit || 4096 },
  } : {
    systemInstruction: { parts: [{ text: instruction }] },
    contents: [{ role: 'user', parts: [{ text: input }] }],
    generationConfig: schema ? { responseMimeType: 'application/json', responseJsonSchema: schema } : undefined,
  };
  const timer = AbortSignal.timeout(local ? 300000 : 45000);
  const response = await fetch(url, {
    method: 'POST', headers, body: JSON.stringify(body), redirect: 'error',
    signal: config.signal ? AbortSignal.any([timer, config.signal]) : timer,
  });
  if (!response.ok) return { error: provider + ' returned HTTP ' + response.status };
  let result;
  try { result = await response.json(); }
  catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return { output:'', model };
  }
  if (!result || typeof result !== 'object') return { output:'', model };
  const output = local ? result.message?.content ?? result.response :
    result.candidates?.[0]?.content?.parts?.filter(part => !part.thought).map(part => part.text || '').join('');
  return { output: typeof output === 'string' ? output.trim() :
    output && typeof output === 'object' ? JSON.stringify(output) : '', model };
}

// Strip presentation wrappers only. Never execute text or infer missing source ids.
function structuredReply(output) {
  const start = output.indexOf('{');
  const end = output.lastIndexOf('}');
  if (start < 0 || end <= start) return output;
  const json = output.slice(start, end + 1);
  return json.replace(/"(?:[^"\\]|\\.)*"|,\s*(?=[}\]])/g, token => token.startsWith(',') ? '' : token);
}

// Keep validation inside the retry boundary. Never expose response bodies or credentials in errors.
async function generate(config, prompt, validate = value => value) {
  const notes = [];
  const providers = config.key ? ['Gemini', 'Ollama'] : ['Ollama'];
  let repair;
  for (const provider of providers) {
    config.signal?.throwIfAborted();
    let reply;
    try {
      reply = await request(provider, config, repair || prompt);
    } catch (error) {
      config.signal?.throwIfAborted();
      notes.push(provider + (error.name === 'TimeoutError' ? ' timed out' : ' is unavailable'));
      continue;
    }
    config.signal?.throwIfAborted();
    if (reply.error) { notes.push(reply.error); continue; }
    let value;
    try { if (reply.output) value = validate(prompt.recoverLab ? structuredReply(reply.output) : reply.output, provider); }
    catch (error) { if (!(error instanceof SyntaxError)) throw error; }
    if (value) return { value, provider, model: reply.model, notes };
    if (!prompt.recoverLab) {
      if (prompt.localClue && provider==='Ollama') return {provider:'On-device hint',value:prompt.localClue,notes};
      notes.push(provider + ' did not return a valid answer');
      continue;
    }
    notes.push(provider + ' could not validate the lesson');
    if (provider === 'Ollama' && !repair) {
      const extra = ' Rebuild from the supplied passages. Return only complete JSON matching the schema. Use a valid integer passage id from the primary reading. Keep all text short.';
      repair = { ...prompt, localInstruction: (prompt.localInstruction || prompt.instruction) + extra,
        limit: Math.max(1800, prompt.limit || 0) };
      providers.push(provider);
    }
  }
  if (prompt.recoverLab && notes.some(n => n.includes('could not validate'))) {
    const error = new Error('The models could not complete a validated lesson.');
    error.code = 'LAB_FORMAT';
    throw error;
  }
  throw new Error(notes.join('. ') + '. Check Settings or try a clearer passage.');
}

module.exports = { generate, localReady, DEFAULT_MODEL, LOCAL_MODEL };
