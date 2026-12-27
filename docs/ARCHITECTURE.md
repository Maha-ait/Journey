# Architecture

Journey is a local-first active-recall study workspace. This document maps the current implementation in `study-browser/` so contributors can find the right module quickly.

## Process model

| Process | Files | Role |
|---|---|---|
| Electron main | `main.cjs` | Creates the window, manages browser tabs as `WebContentsView`s, runs IPC handlers, calls study/lab/compiler modules. |
| Preload bridge | `preload.cjs` | Exposes a minimal `window.browser` API via `contextBridge`; no Node access in the renderer. |
| Renderer | `index.html`, `ui.js`, `style.css`, board/workshop/socratic modules | Browser chrome and the study sidebar UI. |
| Study logic (main) | `study.cjs`, `text-lab.cjs`, `lab-design.cjs`, `simulation-plan.cjs`, `algorithm-design.cjs`, `coverage.cjs`, `providers.cjs` | Prompt construction, model calls, schema checks, validation and repair. |
| Compiler | `compiler.cjs`, `languages.js` | Runs single-file programming exercises through WSL 2 + Bubblewrap. |

## Main pieces

### Browser and capture

- `main.cjs` creates a `BrowserWindow` and one `WebContentsView` per tab, tracks URL/title/loading/notice state and pushes state to the renderer (`browser:state`).
- `capture.js` runs in the page/selection context to extract readable content and code samples while excluding private fields (`script`, inputs, hidden/inert nodes, editable regions, etc.). It recognizes language tags/aliases to detect code samples.
- Instagram and Snapchat hosts are blocked and shown as a blocked notice.

### Lesson planning

- `coverage.cjs` splits captured text into sentences/sections, extracts key terms and matches definitions. It detects when a passage fits a built-in board and can assemble a local lesson without any model call.
- `lab-design.cjs` defines JSON schemas for valid activities and tools, builds prompts, and validates or recovers model output. Activities pair a *prediction/attempt* with a tool or self-check.
- `text-lab.cjs` orchestrates design: local boards first where applicable, otherwise Gemini then Ollama, with bounded retries and strict validation; it falls back to a graph/coding/concept-map workshop when generation fails.
- `simulation-plan.cjs` converts suitable readings into a bounded state-machine model (up to 5 quantities/states, 6 actions, arithmetic/comparison rules) or a one-variable formula lab. Validation checks citations and searches for a reachable goal. The runtime interprets rules; it never `eval`s model output.
- `algorithm-design.cjs` maps algorithm topics in a reading to concrete operations (e.g., binary search, linked-list traversal, hash-table insertion).

### Practice runtime and boards

- `lab-view.js` / `lab-tools.js` / `lab-checks.js` render the lab steps, record attempts, and run local checks (numeric expression parser, code output comparison, ordering, self-assessment).
- Deterministic boards: `science.js` + `science-board.js`, `balance.js`, `graph-board.js`, `algorithm-board.js`, `simulation.js` + `simulation-board.js`, `workshop.js`.
- `socratic.js` supplies follow-up questions when an attempt is wrong or a learner is unsure.
- `quiz-engine.js` powers the page-quiz flow (adapted from PageQuizzer).

### Models and providers

- `providers.cjs` calls Gemini (`generativelanguage.googleapis.com`) or Ollama (`http://127.0.0.1:11434`) with structured JSON schemas where supported. Gemini timeout is 45 s; local Ollama allows up to 300 s.
- Model names default to `gemini-3.5-flash-lite` and `qwen3:8b` and can be overridden with `GEMINI_MODEL` / `OLLAMA_MODEL`.
- Keys supplied through Settings live in memory only; `GEMINI_API_KEY` in the environment is read at startup.

### Programming exercises

- `compiler.cjs` writes a single source file inside a `bubblewrap` sandbox in WSL 2 (`Ubuntu`), applies resource limits and runs the toolchain for the detected language.
- HTML/CSS exercises render in a sandboxed Chromium frame with scripts and external resources disabled, plus a small CSS diagnostics view.
- TypeScript exercises compile with `tsc` (5.9) and run the emitted CommonJS with Node.js.

### Persistence

Stored in the renderer's `localStorage` (local to the device/profile):

| Key | Contents |
|---|---|
| `study-profile-v1` | Learner name, goal, daily minutes, review style |
| `study-progress-v1` | Lesson/mastery progress |
| `study-saved-labs-v1` | Saved lessons for replay without a model call |

Saved lessons exclude original passages, raw notes, typed answers, drawings and chat. API keys are never written to storage.

## Tests

- `test-lab.cjs`, `test-algorithm.cjs`, `test-workshop.cjs`, `test-simulation.cjs`, `test-coverage.cjs` — headless planning, validation, numeric checks and simulation tests run by `npm test`.
- `test-browser.cjs` — launches Electron with simulated model responses to test the end-to-end browser/sidebar flow (`npm run test:browser`).
- `test-compiler.cjs` — compiler checks; `--toolchains` exercises installed WSL toolchains.
- `prototypes/chem-lab/test-chem.cjs` — deterministic chemistry model check.

## Design constraints worth preserving

- Model output is untrusted input: validate schemas, citation passage IDs and tool inputs; never execute generated code or arbitrary expressions.
- Keep deterministic checks local and independent of model availability.
- Preserve the session/persistence boundary: raw source material and learner work stay ephemeral; only explicitly saved lessons and profile settings persist.
- Cap model tool calls per lesson (the current UI allows two optional AI follow-ups per lesson) and reuse the last build for identical inputs until cleared.
