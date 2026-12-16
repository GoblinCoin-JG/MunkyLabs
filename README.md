# MunkyLabs

MunkyLabs is a browser-based studio for designing and prototyping original web games. The included Windward project follows a glider courier between floating islands. It is a working example you can change, duplicate or replace.

## Try it

Open the portable **MunkyLabs.html** in a recent desktop browser. It contains the application, sample art and runtimes. If your browser restricts local files, serve just the offline directory with `python3 -m http.server 4179 --directory offline --bind 127.0.0.1` and open the MunkyLabs.html entry on that server. The portable version runs locally without model calls. Use the server edition below for live AI.

- Open the Windward project menu to create a project, import an editable backup or switch projects. The optional design interview turns your own answers into notes and proposed design sections.
- Drag, resize, lock, duplicate or connect canvas items. Double-click to edit. Drop or paste art. Select a reference and discuss it, or turn it into a storyboard beat. V selects, H pans, D draws, N adds a note and 0 fits the board.
- In **Art direction**, compare two references, sample colors and set a cover. **Studio settings** can match the studio colors to that cover. Each project remembers its own tools, style and collaboration mode.
- The design document links to current game settings, canvas items and missions. Review, lock or verify a section and export it as Markdown. The creator assigns review status. Source changes update linked values and the history. Written prose is revised separately.
- **Playtest** opens the project's built-in prototype. Use arrows or WASD, Space to boost or jump, R to restart, P to pause and C to capture. In the puzzle, switch tiles with a click or the keyboard. The 3D scene needs WebGL 2. Environment geometry is decorative.
- Mark up a frame and save it as a beat. Pick captured locations as waypoints to create a playable route. Reorder beats, revisit a spot or send a marked image and its coordinates to chat. Locations follow the original prototype and world seed. Puzzle captures are visual only. Recordings are silent canvas clips up to 90 seconds in browsers with MediaRecorder. Download the clip before leaving the view. Annotated stills persist with the project.
- **Tool workshop** saves sets of game settings, compares presets and reuses tools across projects through a browser-local library. Apply preview changes to update Playtest.
- **Codex builds** makes independent, custom 2D games and visual tools. Pick New 2D game or New visual tool, then Try example to run Pondlight or Aurora Loom without a key. Press Start, adjust parameters, save the result or send a frame to the canvas. Saved custom builds run in their own view. Each has a standalone HTML export. The top Playtest button elsewhere runs the selected built-in prototype.
- Save a named version through **Project history**. **Open copy** creates a separate game. **Restore** saves your current state as **Before restore** and returns to the selected version. Undo and redo cover the current session.
- **Project files** shows where your project is saved. The portable and static editions use browser storage. Export an editable JSON backup before clearing site data or changing browsers. JSON includes the current project, saved builds, images and chat. Named versions, the shared tool library and recordings stay separate. The import limit is 100 MiB.

## Server edition

Use Node.js 24 with npm, then run from the repository root.

```sh
npm ci
npm run dev
```

Vite uses port 3000. For local-only access append `-- --host 127.0.0.1`. The scripts bundle the standalone players before starting. For a compiled preview run `npm run build` then `npm run preview`. Run `npm run offline` to package the portable file in `offline/`.

### Local project folders

Open the server edition on localhost. On first use, open the same browser and URL you used previously so the studio can copy existing projects and named versions from IndexedDB. Projects from a different origin or the portable edition can also be transferred using **Export → Studio project** and **Import**. Wait for **Saved** before closing the tab.

The default library is `~/MunkyLabs/Projects` under your operating system account. To change it, set `MUNKYLABS_WORKSPACES` to an absolute folder outside the repository in `.env.local` and restart. Set it to `off` for browser storage only. Folder access requires a direct same-origin loopback connection, independent of the AI provider. The library contains personal work, chat and images. Keep it private.

Select **Project files** to copy the folder path and preview source, art and Markdown. Each game has a stable `game-<id>` directory that survives renaming.

| Location | Contents |
| --- | --- |
| `project.json` | Current project state, links between files, revision ID and named version index |
| `src/` | Built-in prototype setup, player bundle and HTML launcher, plus the JavaScript source of each saved custom game or tool |
| `assets/` | Images from references, covers, canvas cards, storyboard frames and chat attachments |
| `docs/` | Markdown design document with relative links to project images |
| `versions/` | Named snapshots that reference the exact source, documentation and assets from that save |

The studio writes changed files first, then replaces `project.json` in one operation. Filenames contain a content hash so different versions can share unchanged files. Treat the files as read-only and make changes through the studio. External edits can break version integrity. To back up all versions, copy the whole project folder while the studio is idle. To play the built-in prototype outside the studio, open the HTML file listed under **Launch prototype**. Custom builds still run through the QuickJS player and have their own **Export HTML** command.

**Studio settings → Archive** hides a disk project and retains its files. Restore it from the project picker. Removing a named version removes its index entry. Existing files stay on disk, including files from earlier saves. There is no automated cleanup yet.

The browser caches the active project and pending edits. Project files from other games load when you open them. If another session saves first, open **Project files → Keep both copies** to preserve your edits in an independent project. If a write fails, **Retry save** after fixing the folder or export a JSON backup. A crash during a write may leave a `.saving` lock. Only remove that lock after stopping all studio servers using the folder. The reusable tool library and profile remain browser-local.

### Use your Codex login on localhost

The server edition includes the official Codex CLI. Run it as the same operating system user who signed into Codex with ChatGPT. With no API key configured, `npm run dev` automatically checks that login. To use ChatGPT even if your shell already has an API key, start the studio with the following command.

```sh
npm run dev:codex
```

Open the local URL printed by Vite. The **ChatGPT** badge in the chat panel means the CLI found your sign-in. If the badge says **Local**, run `npx codex login status` in the project folder. If necessary run `npx codex login`, choose **Sign in with ChatGPT**, then click **Local → Check connection**. A browser session alone may require this one-time CLI login. If you use a custom `CODEX_HOME`, start MunkyLabs in the same environment.

Chat, screenshot feedback, design proposals and custom builds use your Codex session. Your plan’s model access and usage limits apply. Concept art also requires a plan with image generation and a Codex session that returns an inline image. If an image is unavailable you can still upload references. A failed Codex request never retries against the API.

The CLI manages its own credentials. MunkyLabs asks it for the login type and starts a fresh, ephemeral, read-only thread for each request. Only direct same-origin localhost clients may use the login. Static HTML, forwarded requests and the managed Codex cloud environment cannot use it.

### Other connection options

Set `MUNKYLABS_AI` in an untracked `.env.local` and restart with `npm run dev` to choose a provider. Use `codex` to always use your local sign-in, `local` to keep the studio on built-in commands, or `api` to select API billing. The default preserves the API connection when `OPENAI_API_KEY` is set. The `dev:codex` shortcut overrides both settings for that run.

For API billing, supply **OPENAI_API_KEY** in the server's environment or `.env.local`. Requests use your API project's quota. The server needs outbound HTTPS to api.openai.com. For an environment-provided HTTPS proxy on Node 24, start the process with NODE_USE_ENV_PROXY=1. Never put credentials in chat, front-end variables or project files.

- **OPENAI_CODEX_MODEL** defaults to gpt-5-codex through the Responses API for planning, generation and revisions. This setting applies only in API mode.
- **OPENAI_IMAGE_MODEL** defaults to gpt-image-1 for concept images through the Images API. This setting applies only in API mode.
- The connection indicator shows configuration. Submitting a request tests provider access. The server sends the brief, relevant project context, recent chat and any selected reference to OpenAI. Custom build revisions also send the prior build source. The art generator sends its prompt.
- **Local** uses a limited command parser. Try “Try a sunset sky”, “Create a flight tuning tool”, “Add a note about a hidden harbor”, “Give my studio a forest theme”, or “Summarize my game”. Local commands have no vision, open-ended reasoning or generative capabilities.
- Collaborator asks before applying proposals. Executor applies direct changes immediately. Autonomous allows a broader plan to apply automatically. These modes affect chat. Custom programs always have a separate review and explicit start step.
- The server edition is for a single creator. Live routes require same-origin loopback access by default. For API mode behind a private authenticated HTTPS reverse proxy, set MUNKYLABS_ORIGIN to its exact HTTPS origin without trailing slash and preserve Host. The proxy must provide authentication and isolate users. Keep the development and preview servers off the public Internet. Static hosting alone provides local commands.

## Design and validation

React and TypeScript provide the UI. The 2D and 3D engines in src/engine use Canvas and Three.js. The studio and server validate typed actions before patching project state. Generated games and visual tools run in a limited QuickJS guest in a Web Worker with no guest DOM, network or file APIs. The renderer accepts bounded 2D drawing commands at 960 × 540. Custom builds are constrained prototypes. Arbitrary 3D generation, a distribution platform, accounts and multiuser synchronization are outside this build.

```sh
npm test
npm run build
npm run test:workspaces
npm run test:runtime
# With the studio running in another terminal
npm run test:studio
npm run test:custom
```

The browser suites use the installed Chromium at /usr/bin/chromium by default. Set CHROMIUM_PATH or STUDIO_URL to change the executable or test server. Tests use local commands or simulated API and CLI responses so they don't need paid credentials. Use a Chromium installation with WebGL 2 and MediaRecorder. The integrated suite exercises the canvas, chat edits, version creation, live document, tuning, saves, capture, playable waypoints, project transfer, design interview and mobile navigation. The workspace suite starts its own preview server with a temporary library. It checks browser migration, restart, source and image previews, the offline launcher, restoring versions, archiving and conflicting edits.
