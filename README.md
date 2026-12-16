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
- Save a named version through **Project history** and open a copy to experiment. Undo and redo cover the current session. The project, local history, versions and chats use IndexedDB in this browser. The tool library uses local storage. Clearing site data, moving to another browser or switching origins can leave projects inaccessible. Export a studio JSON backup before changing environments. Backups include chat and the current project, excluding other versions, global tools and video clips. The import limit is 100 MiB. Avoid editing the same project in multiple tabs.

## Server edition

Use Node.js 24 with npm, then run from the repository root.

```sh
npm ci
npm run dev
```

Vite uses port 3000. For local-only access append `-- --host 127.0.0.1`. The scripts bundle the standalone players before starting. For a compiled preview run `npm run build` then `npm run preview`. Run `npm run offline` to package the portable file in `offline/`.

### Live AI

Set **OPENAI_API_KEY** in the server's environment or an untracked .env.local file, then restart the server. Never put credentials in chat, front-end variables or project files. Use an API project with access to the selected models. Requests are billable. The server needs outbound HTTPS to api.openai.com. For an environment-provided HTTPS proxy on Node 24, start the process with NODE_USE_ENV_PROXY=1.

- **OPENAI_CODEX_MODEL** defaults to gpt-5-codex through the Responses API for planning, generation and revisions.
- **OPENAI_IMAGE_MODEL** defaults to gpt-image-1 for concept images through the Images API.
- The connection indicator shows configuration. Submitting a request tests provider access. The server sends the brief, relevant project context, recent chat and any selected reference to OpenAI. Custom build revisions also send the prior build source. The art generator sends its prompt.
- **Local** uses a limited command parser. Try “Try a sunset sky”, “Create a flight tuning tool”, “Add a note about a hidden harbor”, “Give my studio a forest theme”, or “Summarize my game”. Local commands have no vision, open-ended reasoning or generative capabilities.
- Collaborator asks before applying proposals. Executor applies direct changes immediately. Autonomous allows a broader plan to apply automatically. These modes affect chat. Custom programs always have a separate review and explicit start step.
- The server edition is for a single creator. Live routes require same-origin loopback access by default. For a private authenticated HTTPS reverse proxy, set MUNKYLABS_ORIGIN to its exact HTTPS origin without trailing slash and preserve Host. The proxy must provide authentication and isolate users. Keep the development and preview servers off the public Internet. Static hosting alone provides local commands.

## Design and validation

React and TypeScript provide the UI. The 2D and 3D engines in src/engine use Canvas and Three.js. The studio and server validate typed actions before patching project state. Generated games and visual tools run in a limited QuickJS guest in a Web Worker with no guest DOM, network or file APIs. The renderer accepts bounded 2D drawing commands at 960 × 540. Custom builds are constrained prototypes. Arbitrary 3D generation, a distribution platform, accounts and multiuser synchronization are outside this build.

```sh
npm test
npm run build
npm run test:runtime
# With the studio running in another terminal
npm run test:studio
npm run test:custom
```

The browser suites use the installed Chromium at /usr/bin/chromium by default. Set CHROMIUM_PATH or STUDIO_URL to change the executable or test server. Tests use local commands or mocked OpenAI responses so they don't need paid credentials. Use a Chromium installation with WebGL 2 and MediaRecorder. The integrated suite exercises the canvas, chat edits, version creation, live document, tuning, saves, capture, playable waypoints, project transfer, design interview and mobile navigation.
