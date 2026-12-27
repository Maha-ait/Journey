# TS Command Lab

A small lab for three TypeScript basics commands:

1. `tsc --init`
2. `tsc --watch`
3. `tsc --noEmit`

The terminal is deterministic. The AI writes the lesson around those commands.

## Run

```powershell
cd prototypes/typescript-lab
npm start
```

Open:

```text
http://127.0.0.1:4174
```

## The lab

The virtual project starts with:

```text
src/index.ts
package.json
```

The terminal teaches the effect of each command:

- `tsc --init` creates `tsconfig.json`
- `tsc --watch` starts watching for changes
- `tsc --noEmit` type-checks and writes no JavaScript
- `tsc` emits `src/index.js`
- `stop` ends watch mode
- `cat tsconfig.json` shows the generated config
- `help` lists commands

The progress bar fills when all three commands are tried.

## AI builder: option one

The builder uses the rank-1 pair:

1. **Gemini 3.5 Flash-Lite** — primary
2. **Ollama Qwen3 8B** — fallback
3. Built-in lesson — last resort

Set a free Gemini key:

```powershell
$env:GEMINI_API_KEY = "your-free-key"
npm start
```

Or paste a key into the page.

Get a key:

```text
https://aistudio.google.com/apikey
```

Optional Ollama fallback:

```powershell
$env:OLLAMA_MODEL = "qwen3:8b"
npm start
```

The server tries:

```text
Gemini → Ollama → built-in lesson
```

The chemistry is replaced here by a deterministic terminal. The model is **not** allowed to invent command output or file contents. It only writes the three-level lesson and command cards. The schema is validated before rendering.

## Files

- `index.html` — terminal and lesson UI
- `styles.css` — visual system
- `app.js` — terminal simulation and lesson rendering
- `server.cjs` — static server, provider fallback, schema validation
- `package.json`
