# Study Browser

Study Browser is a standalone Windows app with browser tabs and a built-in Study sidebar. Instagram and Snapchat are blocked inside the app.

1. Open `dist\Study Browser\Study Browser.exe`. Keep the files beside the executable in the same folder.
2. For model-designed activities or AI feedback, set up one or both models. Supported science and algorithm boards also work offline. In **Settings**, connect Gemini with a [Gemini API key](https://aistudio.google.com/apikey) for this session. For local use, start Ollama and run `ollama pull qwen3:8b`. Use **Check Ollama** to check the installed model.
3. In **Learn**, **Page so far** is selected by default. It uses page text from the start through the current visible text; anything below the current viewport is excluded. It refreshes when you select **Generate lab**. Choose **Visible section** to use the part you have scrolled to, or **Highlighted text** to use a selection. Paste any related notes in the box underneath. **Pasted text only** skips the browser page. Check the source summary and select **Generate lab**.
4. Use **Skill to practice** to narrow the lesson when needed. A Japanese course page should teach actual Japanese. When a page only introduces a topic, generated practice examples are labeled separately.
5. Work in the tool selected for your reading. **Get a hint or review my work** offers a local hint and optional AI feedback. Edit an answer to retry.
6. **Save and practice again** starts a new round. **Save for next time** keeps it in Learn and History. You can also finish or repeat without saving.

## Follow the questions

Leave the focus field blank to practice across the captured material. The current excerpt appears first. Use the activity count beside the heading to see the lesson outline or switch to another unfinished activity. The next activity follows reading order and returns to skipped work before the round can finish.

Each practical activity has three questions. Predict what will happen, then try the tool. Explain the observed result using evidence and apply the idea to a new case. You can type or reason aloud. The follow-up changes if your result surprised you or you are unsure. Mark the activity for review if you cannot explain it yet. Written predictions, reflections and original excerpts are not saved.

The planner combines detected tools and can request multiple simulations for distinct mechanisms. It looks for headings, definitions and sections throughout the captured text. Material without its own tool can receive a separate concept-map exercise. Automatic grouping may miss ideas or split related ones. The outline covers the captured text, which may be shorter than the full article.

## Simulate this reading

Open Learn and choose the source as usual. **Simulate this reading** asks for a model of the selected material even when the app recognizes a built-in subject. A passage with actions, constraints and outcomes works best. **Generate lab** also requests a simulation for unrecognized subjects, quantitative relationships and processes when a specialized board has not already been selected.

- Try a story where a passenger boat has to return empty, a system that trades resources, or a procedure with different outcomes depending on the current state. The planner derives objects and actions from your passage.
- Highlight a stand-alone equation such as `Yield = baskets * units - waste` and leave notes and focus blank to use the local equation parser. It accepts one to three input names and explicit operators. The practice range and starting values are generated.
- Try actions, undo or reset, inspect the result history, then check your goal. **Inspect rules and assumptions** shows the conditions and updates for each action. Compare them with **From your reading** before relying on a generated model. Saved simulations replay offline without original excerpts.
- A model may specify up to five bounded quantities or categorical states and six actions. Rules use arithmetic and comparisons. Each action reads the previous snapshot, then applies all of its changes together. The app checks cited text and searches a bounded set of states for a reachable goal. The app never executes model-generated scripts.
- These checks cannot guarantee that the model understood every sentence. Where a supported model cannot be established, the usual repair and self-assessment options apply. Some readings lack enough information to define a simulation.

## Labs in Learn

- **Science** lets you aim a cannon, adjust a spring, test a circuit, move a piston, mix virtual solutions and compare measurements. These are simplified models with explicit assumptions and generated practice targets. The balance board reads small molecular equations from the text. It accepts three to five species, plain formulas, an arrow and reachable coefficients from 1 through 8. It does not predict reactions or support charges and parentheses.
- **Algorithms** checks moves on arrays, graphs, trees and other structures. Choose a middle element, eliminate a range, follow a pointer or update a path cost. Some array boards accept your own values. Specify a programming language and an implementation goal in the skill field for a coding exercise.

- **Programming** gives you a task, editor, test input when needed, and a target. **Run & check** uses the same local toolchains as Quiz. For console programs, a successful build and run must match the target, allowing a final newline. The check tests that example only. Use AI review for feedback on your approach. HTML and CSS render live in a sandboxed Chromium frame. Inspect element names and parsed CSS rules, try narrower widths and compare the visible result yourself. Scripts and external resources are disabled. These are partial diagnostics, not a complete standards validator. Flutter checks the build.
- **Poetry** shows the cited lines. Explain the meaning, interpret a specific image and support your reading with words from the text. Compare with one interpretation or request feedback. Reopen the original poem for saved practice.
- **Math** includes Graph studio for two curves, a draggable trace, approximate tangents, signed areas and detected crossings. Graphs use numerical sampling. Check discontinuities and tangencies separately. You also get a drawing board, typed working and a final answer field. Numeric checks accept equivalent fractions and arithmetic expressions. Compare your steps with the worked solution. Proofs and symbolic answers use self-assessment. Drawings remain on the device and are never graded.
- **Other topics** can use a formula with a slider and live graph, a timeline or procedure to reorder, or a scenario with custom response fields. Japanese language practice keeps its phrase boards. Previously saved card lessons still open in their original format.

## Progress and privacy

Each task needs two consecutive successful rounds without hints, AI help or retries. Open answers use your own assessment. In card lessons, each pair needs two independent rounds and the final step needs a confident self-check. The memory game is unscored.

Only saving a lesson writes its generated activities, explanations, next steps and progress to local storage. Generated text can contain words from the reading. The app excludes original passage fields, raw notes, URLs, typed answers, drawings and chat. Anyone using this device profile can access saved lessons. Resume without a model call from Learn or History. Remove individual saved lessons in History, or clear them by resetting the learner profile.

**New lab** returns to the source editor. Switching tabs or navigating clears the current lab and keeps pasted notes in memory. Finishing, clearing the session or closing the app clears the draft.

## How labs work

The browser first checks the selected reading for supported local tools. It uses the primary passage for these boards, and includes supplementary notes when asking a model to design an activity. For model-designed labs, Gemini (`gemini-3.5-flash-lite`) runs first when configured. If there is no key, a request fails, or the lab fails validation, the app uses Ollama (`qwen3:8b`) at `http://127.0.0.1:11434`. The planner removes JSON wrappers, keeps independently valid activities with primary citations and retries malformed Ollama replies once. If validation still fails, a local graph, coding or concept-map workshop allows self-assessment. Course advertisements may need a more focused passage. A disconnected provider or timeout can still interrupt generation. The model name overrides are `GEMINI_MODEL` and `OLLAMA_MODEL`. A key can also be supplied at startup via `GEMINI_API_KEY`. Disconnecting clears the in-app key. An environment variable set outside the app can supply it again on the next launch.

Generating a lab uses the chosen text and notes, the optional skill and the page title in Page so far mode. Gemini receives up to 9,000 combined characters and Ollama up to 4,000. When Page so far exceeds those limits, older text is trimmed first while keeping the latest text and space for notes. The planner can substitute a short topic description for course advertising. Visible section can miss embedded viewers. Highlight or paste a passage for precise control.

Repeating the same build on the same page reuses the last result until it is cleared. Hints, local checks, retries and saved reviews require no further model calls. A new lesson allows two optional AI questions or reviews in total. These can send the question, typed work, program output, prior turns and related lesson context. Local generation can take several minutes.

The app verifies passage IDs and tool inputs. Model-generated targets and explanations can contain mistakes. Compare the explanation with the original source when available.

**Quiz** and **Chat** also use the two providers. They share readable page content and code examples when requested. Completed quiz scores are stored locally.

## Programming questions

On a page with a recognized code sample, **Quiz → Generate Quiz** makes five questions about the page. Q1 is multiple choice, Q2 asks you to complete a flowchart, and Q3–Q5 are practical exercises in the detected language. Select a question to open its activity in the Quiz sidebar. **Return to quiz** keeps answers and code drafts for the current quiz.

**Hint** asks the tutor for a clue. **Answer** asks for an explanation and a solution or correction. Both share the task, current code, and test case. After a local run they also share matching compiler diagnostics and program output.

HTML and CSS open an offline Chromium preview. CSS uses the exercise's HTML test input. JavaScript exercises use Node.js for console programs. TypeScript exercises compile `main.ts` with `tsc`, then run the emitted CommonJS file with Node.js. Native toolchains run in an isolated WSL 2 distribution named `Ubuntu` with Bubblewrap and Python 3. Programs are single-file and use local standard libraries.

| Language | Toolchain inside Ubuntu |
| --- | --- |
| C and C++ | `gcc` and `g++` |
| Java | `openjdk-21-jdk-headless`, with entry class `Main` |
| Python | `python3` |
| Rust | `rustc` and `gcc` |
| JavaScript | `nodejs` |
| TypeScript | TypeScript 5.9 compiler at `$HOME/.local/typescript/bin/tsc`, plus `nodejs` |
| Swift | `swiftc` from `swiftlang` on Ubuntu 26.04, or Swift installed under `/opt/swift` |
| Kotlin | [Kotlin CLI compiler](https://kotlinlang.org/docs/command-line.html) under `/opt/kotlinc` plus OpenJDK |
| Flutter | Offline Flutter SDK and starter project, described below |

TypeScript exercises use the compiler unpacked at `$HOME/.local/typescript/bin/tsc` inside Ubuntu. The compiler must be TypeScript 5.x; the app passes `--target ES2022 --module commonjs`.

Flutter exercises compile a debug bundle with the [Flutter CLI](https://docs.flutter.dev/reference/flutter-cli). Install the Linux SDK under `/opt/flutter` and give your WSL user write access to the three setup directories. From Ubuntu, warm the SDK and create an empty project once:

```sh
export PUB_CACHE=/opt/study-browser-pub-cache
/opt/flutter/bin/flutter --suppress-analytics precache --linux
/opt/flutter/bin/flutter --suppress-analytics create --empty --platforms=linux --project-name study_browser_exercise /opt/study-browser-flutter
cd /opt/study-browser-flutter
/opt/flutter/bin/flutter --suppress-analytics build bundle --debug --no-pub --target-platform=linux-x64
```

The app replaces `lib/main.dart` inside an ephemeral copy of the project metadata. The exercise returns bundle compiler output. Flutter widget preview requires running a Flutter app on a separate target.

## Learner profile

On first launch, Study Browser asks for a local learner profile: a name, a goal, a daily time budget, and a review spacing style. The profile is stored on this device; it does not create an account.

Use **Settings → Learner profile** to edit or reset your preferences. The daily budget guides the number of model-designed tasks. Both providers can return multiple activities for a reading. The lesson can be longer when extra sections or local tools are available.

## Development

Run `npm install` and `npm start` from this directory. Run `npm test` for planning, numerical and interaction checks, and `npm run test:browser` for an isolated Electron test with simulated model responses. On Windows, run `pwsh -File package-windows.ps1` to rebuild the portable app. Test the packaged files with `npm run test:browser -- --packaged`. Run `node test-compiler.cjs` for the basic compiler checks, or add `--toolchains` for the extended set.

The active page workflow follows [Google’s sidebar example](https://github.com/google/llm-sidebar-with-context). The sidebar’s quiz flow and engine are adapted from [PageQuizzer](https://github.com/johnmarkos/page-quizzer). See `THIRD-PARTY-NOTICES.txt` for the license.
