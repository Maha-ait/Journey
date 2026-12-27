# Journey

**Journey turns the page you are reading into a short, practical lab — and makes you attempt it before showing the answer.**

Journey is a local-first active-recall study workspace. The current app, **Study Browser** (`study-browser/`), is a Windows desktop browser with a built-in study sidebar: open any article, textbook page or course lesson, capture the passage you are reading, and get a mission that asks you to *predict → try → explain → transfer* using interactive boards, code, math, or generated simulations. No account is required, and the deterministic boards work offline.

<p>
  <img alt="Electron" src="https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=white">
  <img alt="Node.js" src="https://img.shields.io/badge/Node.js-22.12%2B-339933?logo=node.js&logoColor=white">
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows-0078D4">
  <img alt="License" src="https://img.shields.io/badge/license-MIT-blue">
</p>

## Why Journey

Reading feels like learning, but recognition is not recall. Journey is built around a simple loop:

```text
Read in the browser  →  capture the passage  →  attempt a practical lab  →  explain with evidence  →  save progress
```

- **Active recall first.** Every activity asks you to commit to a prediction or produce an answer before the tool reveals evidence.
- **A lab for the material, not a fixed subject list.** The planner picks from built-in deterministic boards when it recognizes the material, and can request a bounded, validated simulation for unrecognized processes — generated code is never executed.
- **Proof, not multiple choice.** Activities pair a hands-on board or code run with written explanations and a transfer question. A multiple-choice click alone is not treated as proof.
- **Two free AI options, zero required.** Gemini is the primary model when a key is supplied for the session; a local Ollama model is the fallback. If neither is available, supported boards and local simulations still work.
- **Local by default.** The learner profile, saved labs and progress stay on the device. Original passages, raw notes, typed answers, drawings and chat are not saved with a lesson.

## Repository layout

```text
.
├── study-browser/             Main Windows app (Electron)
│   ├── main.cjs, preload.cjs  Main process, tabs, IPC bridge
│   ├── ui.js, style.css       Renderer: sidebar, browser chrome, onboarding
│   ├── capture.js             Extracts the active passage / code from the page
│   ├── lab-*.js, *-board.js   Lab planner, runtime and interactive boards
│   ├── text-lab.cjs, study.cjs, providers.cjs   AI providers and validated generation
│   ├── compiler.cjs           Sandboxed code runner (WSL 2 + Bubblewrap)
│   ├── lesson-path.js         Local profile, lesson path and progress
│   ├── test-*.cjs             Automated checks
│   └── README.md              Full user guide
├── prototypes/
│   ├── chem-lab/              Standalone acid/base/salt lab (Node HTTP server)
│   └── typescript-lab/        Standalone TypeScript command-terminal lab
├── docs/ARCHITECTURE.md       How the pieces fit together
└── .github/workflows/         CI
```

## Quick start

### Requirements

- Windows 10/11
- Node.js **22.12 or newer** (required by Electron 45)

### Run the Study Browser

```bash
cd study-browser
npm install
npm start
```

On first launch, Study Browser asks for a local learner profile: name, goal, daily time budget and review spacing. Nothing is sent anywhere.

Optional setup:

- **Gemini (primary):** open **Settings** in the app and paste a [Gemini API key](https://aistudio.google.com/apikey) for the session, or set `GEMINI_API_KEY` before launch. The default model is `gemini-3.5-flash-lite` (override with `GEMINI_MODEL`).
- **Ollama (local fallback):** install Ollama, then `ollama pull qwen3:8b` and keep Ollama running. The app checks `http://127.0.0.1:11434` (override the model with `OLLAMA_MODEL`).
- **Native code exercises:** require WSL 2 with an `Ubuntu` distribution, `bubblewrap`, `python3` and the relevant toolchains (GCC, OpenJDK 21, Rust, Node.js, TypeScript 5.9 `tsc`, Swift, Kotlin, Flutter). See `study-browser/README.md` for the exact setup. Without them, every other lab, board and simulation still works.

### Run the prototypes

```bash
# Acid / base / salt lab → http://127.0.0.1:4173
cd prototypes/chem-lab
npm start

# TypeScript command lab → http://127.0.0.1:4174
cd prototypes/typescript-lab
npm start
```

Both prototypes use only Node's built-in HTTP server; no install step is needed. An AI key is optional and only affects lesson text.

## What you can do in Study Browser

- **Browser:** tabbed Chromium browsing with address/search bar; Instagram and Snapchat are blocked inside the app so focus stays on study material.
- **Learn:** capture **Page so far**, **Visible section**, **Highlighted text**, or pasted notes; narrow with *Skill to practice*; generate a lab; work through hands-on activities with hints and feedback; save the lesson to practice again later.
- **Built-in boards:** science workbenches (projectile, spring, circuit, gas piston, solution mixing), an equation-balance board, algorithm traces (arrays, graphs, linked lists, hash tables and more), graph studio, poetry, math, concept maps, ordering/sequence tasks, formula experiments and Japanese phrase practice.
- **Simulate this reading:** asks the planner for a bounded state-machine simulation when no built-in board fits. The app validates citations and rules, searches for a reachable goal, and replays saved simulations offline without the original passage.
- **Programming:** write and run single-file exercises in C/C++, Java, Python, Rust, JavaScript, TypeScript, Swift, Kotlin, HTML/CSS (sandboxed preview) or Flutter; get local compiler feedback plus optional AI review.
- **Quiz and Chat:** generate a page quiz, ask for code hints or explanations, and ask page-grounded questions in the sidebar.
- **History and progress:** saved lessons can be resumed without a model call; tasks need two consecutive successful rounds without hints, AI help or retries (open answers rely on a self-check).
- **Settings:** edit or reset the learner profile, connect Gemini for the session, and check Ollama status.

The complete user guide is [`study-browser/README.md`](study-browser/README.md).

## How it works

1. **Capture** — `capture.js` extracts readable text (or a code sample) from the active page within the selected scope.
2. **Plan** — `coverage.cjs` and the board modules detect material that matches a built-in board. Otherwise `text-lab.cjs` asks Gemini (then Ollama) for a structured activity set that cites the captured passage; responses are schema-checked, repaired within strict bounds, and rejected if citations or tool contracts are invalid. A local workshop/concept-map fallback is always available.
3. **Practice** — `lab-view.js` and the board/workshop modules run the activity. Boards are deterministic implementations; generated simulations run in a small interpreter limited to bounded numbers, finite states, arithmetic and guarded transitions.
4. **Verify** — numeric, code, ordering, equation and rule checks are computed locally. Open explanations and transfer answers use self-assessment or optional AI review.
5. **Remember** — `lesson-path.js` and `lesson-practice.js` store the profile, lesson progress and saved activities in `localStorage`. Saved lessons deliberately omit original passages, raw notes, typed answers, drawings and chat.

Architecture details and the module map are in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Privacy and safety

- **No account, no telemetry.** The learner profile is a local preference record, not a login.
- **Session-only secrets.** A Gemini key entered in Settings is kept in memory for the session; **Disconnect** clears it. Environment variables you set yourself are read again at next launch.
- **What gets saved:** only when you explicitly save a lesson — generated activities, explanations, next steps and progress, stored locally. Raw page text, URLs, notes, answers, drawings and chat are excluded.
- **Model boundaries:** models design activities and write feedback; deterministic app code owns numerical checks, code execution, board mechanics and answer validation. AI output can still be wrong — compare it with the source.
- **No generated code execution.** Software simulations are interpreted as data, not executed. Page code exercises run only through the sandboxed compiler path.
- **Content blockers:** Instagram and Snapchat are blocked inside the app.
- **Never commit API keys.** Use the Settings panel or environment variables.

## Testing

```bash
cd study-browser

# Headless planning, numerical and interaction tests (58 tests)
npm test

# Isolated Electron browser test with simulated model responses
npm run test:browser

# Optional compiler checks
node test-compiler.cjs

# Prototype checks
cd ../prototypes/chem-lab && npm test
```

CI runs the headless tests on every push and pull request. The Electron browser test and the extended compiler toolchain checks need a desktop session / installed toolchains and are run locally.

### Packaging (Windows)

```powershell
cd study-browser
pwsh -File package-windows.ps1
```

This builds the portable app under `dist/Study Browser/` (ignored by git). See `study-browser/README.md` for details.

## Status and limitations

- Journey is a working prototype under active development; the code in `study-browser/` is the reference implementation.
- Only Windows is packaged today; the Electron app may run elsewhere but is not tested there.
- Built-in boards cover specific domains (physics-style science models, algorithms, chemistry, math, poetry, etc.). The general simulation planner works best on passages with actions, constraints and outcomes; some readings cannot be modeled and fall back to workshops.
- Native code exercises rely on toolchains installed inside WSL 2; TypeScript 5.9 and Flutter paths are specific to that environment.
- Generated activities can contain mistakes. Local checks verify structure, citations and certain answers, not the truth of every model-written sentence.
- The prototypes in `prototypes/` are earlier proofs of concept; `chem-lab` uses Gemini only (no Ollama fallback).
- No spaced-repetition scheduler (FSRS/SM-2) or cloud sync is implemented yet; the profile stores review preferences only.

## Roadmap

- Durable concept/mastery profile with evidence and misconception tracking.
- Real spaced-review scheduling driven by the learner's review-style preference.
- Timer-based check-ins and goal follow-up plans.
- More deterministic board types (labeling, comparison, case/decision, project milestones).
- Broader automated coverage, including Electron end-to-end runs in CI.

## Credits and license

Journey is released under the [MIT License](LICENSE).

Third-party acknowledgements:

- The active-page workflow follows Google's [LLM sidebar with context](https://github.com/google/llm-sidebar-with-context) example.
- The sidebar quiz flow and `quiz-engine.js` are adapted from [PageQuizzer](https://github.com/johnmarkos/page-quizzer) by John Markos O'Neill (MIT). See [`study-browser/THIRD-PARTY-NOTICES.txt`](study-browser/THIRD-PARTY-NOTICES.txt).
- Built with [Electron](https://www.electronjs.org/) and [`@mozilla/readability`](https://github.com/mozilla/readability); see `study-browser/package-lock.json` and each package's license.

---

Built by [Maha Lakshmi N](https://github.com/Maha-ait).
