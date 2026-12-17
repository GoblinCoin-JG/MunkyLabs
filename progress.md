Original prompt: Let's go ahead and fix those two issues and then test the real Codex integration using my existing ChatGPT login.

The Director smoke test compares native Windows paths to URL paths. The cartridge controller compares each frame with the previous frame, so a change inside its 80 ms reporting interval can disappear from the UI. Reproduce each issue, verify the fixes with Playwright, then check ChatGPT-backed studio requests using a disposable Windward session.

- Matched virtual Director bundles by their native basename and respected CHROMIUM_PATH. The Windows failure was reproduced before the patch.
- A first-frame slider test using Playwright's clock failed on the old runtime. The controller now compares against the last reported status and flushes pending changes when paused.
- All 26 Node tests, production build, studio and custom Playwright suites, and the full runtime suite passed. Repeated the cartridge suite four times and the Director suite in 3D. The standalone Flight and Aurora Loom screenshots and text state matched their input.
- The live check uses a new blank project after automatic review blocked sending an existing project's screenshot. With API keys disabled, the real ChatGPT login proposed a sunset setting and design note. Both appeared after approval. Codex also correctly described the two shapes and positions on a synthetic bitmap.
- Generated the observatory artwork through Art direction, verified palette extraction and reloaded the reference. Generated Star Relay, revised it into Moon Relay and generated Orbit Sketch. Both games reached 3/3 and restarted. The tool showed 1 and 7 orbits at the slider limits and survived a reload.
- Verified throttling, pause, resume and reset with the standalone tool. Imported test-results/verify/Twilight-Studio.munky.json in a fresh browser, reloaded, launched all three builds and won both games with pointer input.
- No outstanding fixes for these issues. Future Windows runs should set CHROMIUM_PATH to the installed Chrome executable. Live tests use the signed-in plan, so keep routine regression checks offline.

## Persistent project architecture

Give each game an independent local workspace with source, assets, documentation and named versions. Preserve existing IndexedDB projects, the portable build and earlier bug fixes. Exercise all new filesystem operations in temporary roots.

- Added a local workspace service and a folder for each game under ~/MunkyLabs/Projects. MUNKYLABS_WORKSPACES can select another location or disable disk storage. Saves publish project.json after the source, images, Markdown and snapshots are on disk.
- Added first-use migration, browser recovery, Project files previews and folder path copying. Project history can restore a version with a safety snapshot or open a separate copy. Archiving retains all data. Competing saves can be recovered with Keep both copies.
- All 30 Node tests, production build, workspace, studio, custom and runtime browser suites passed. Verified the standalone Flight controls and text state, desktop and mobile previews, and offline version persistence without server calls.
- Tested migration, a server restart with a fresh browser, saved build playback, version restore, archive recovery and competing edits in temporary libraries. Reimported Twilight Studio through the development server, confirmed three builds on disk, reloaded, adjusted Orbit Sketch and decoded the saved observatory artwork.
- Use the studio to edit projects. Direct disk edits and garbage collection are not supported yet. Copy the whole folder while idle to back up versions. The portable app keeps browser storage. The real library was left untouched.

## One current game

Remove Codex builds from Project Tools, move custom tool creation into Tool Workshop, and have Codex work directly on the current game. Preserve existing projects and old game sources. Verify that the game in chat, Playtest, export and disk storage is the same one.

- Moved visual tools into Tool workshop and connected the current game to chat, review, source revisions, history, Playtest, documentation, the workspace launcher and HTML export. Older games are selectable in Project history.
- The first 32 unit tests passed, as did the production build and workspace restart tests. Played the workspace launcher with the skill client. Imported Twilight Studio and selected Moon Relay, played it, ran Orbit Sketch and switched back to the puzzle template.
- Screenshot inspection caught a broken test fixture that emitted an escaped newline. Strengthened the browser check to require the revised hint and an actual score change before it passes.
- The updated browser tests passed for both source and template edits. Confirmed the sunset command changed the built-in 3D source settings without switching players. The desktop and mobile workshop views, current game previews, saved launcher and restored versions were checked in isolated projects. The production build, 32 tests, workspace restart, runtime, offline, studio and custom browser suites passed.
- Live verification used the existing ChatGPT sign-in with API keys disabled and no real projects. Chat proposed a 2D edit. The first full generation timed out at four minutes. A smaller live edit to a synthetic playable project succeeded. Lighthouse Pulse won after three taps before the change, then four after applying and reloading. Verified one game ID, changed source on disk and a checkpoint of the original.
- Built-in 3D games retain their template and routes. Custom source edits use the isolated 2D player, with explicit review and start. Large generated drafts may require smaller requests. No further changes pending for the requested workflow.

## Optional demo and recovery

Start empty without creating a demo. Compare unsynced projects before recovery. Preserve unique edits and back up all original folders before consolidating the Windward duplicates.

- Added the empty project chooser for desktop and mobile. Creation and import work without a sample. Choosing Windward reuses its workspace and history. A fresh browser skips the demo even when another browser has it open.
- Recovery compares saved content, including embedded sample artwork, tracks the revision behind pending edits, and reuses matching recoveries. Independent changes survive. Reset file previews when selecting another file to prevent displaying an earlier source as an image.
- Consolidated eight Windward folders into one workspace, preserving the three edits and an Original demo checkpoint. Verified the backup of all 64 original files and both editable exports. Replayed stale browser saves in isolated libraries with the saved demo both archived and open. No duplicates were created.
- All 34 unit tests, the production build, the workspace, studio and custom browser suites, the portable build and the runtime checks passed. Workspace tests cover canceled creation, import, legacy caches, cross-browser demo selection and conflicting one-field edits.

## Work toward a polished studio

Work through the milestones from blank projects to visual direction. New projects should start with the creator's concept. A user should be able to generate and refine game source, connect a custom tool, direct an edit from a screenshot, reopen the same game and export it.

- Added a blank concept stage, optional templates and a build view with 2D and 3D direction. Kept the initial brief available for the first game and the design interview independent of a template. Used isolated libraries for the creation, editing, recovery and export scenarios.

- Added a Windows launcher and npm run studio. Tested a real stale build on a private port with project storage disabled. The launcher rebuilt, served the studio HTML and passed its readiness check.
- The Codex editor now works across a main file and named source files. A project-specific brief prioritizes locked decisions, current controls, linked tools, art direction, recent notes and discussion. Previews can run during navigation within a tab. Applying checks the source identity, and the studio retains a checkpoint. A new version comparison lets creators switch between saved and draft playtests and see changed files, controls or art. A failed playtest stays blocked when reopened. Restoring an older conversation drops late replies.
- Custom games can draw 2D commands and perspective WebGL 2 scenes with depth, camera, lighting and fog. Named local images can be used as sprites or overlays. The renderer receives pixels, and source requests send names and keys unless the creator attaches a picture. Checked both the on-disk artwork and a standalone export after replacement. Local file imports use the studio's raster resizing.
- Matched a custom tool to the game's settings, reviewed the value change, and confirmed it affected play, the project history and the HTML export. Live documentation shows the active game, files, images and connections. Tools transfer numeric values only.
- Director supports selecting a live 3D solid, annotating a frame and sending its image, object identity and camera context for revision. Added recording and frame markup for custom playtests. Clips live in memory. Recorded frames have no scene trace, so object selection is offered on live captures only. Chrome can return a header-only clip when stopped quickly. Decode before opening review and offer a longer retry if no frames are available.
- Verified the real ChatGPT-backed Codex path on original synthetic briefs for Rooftop Harvest and Harbor Kitchen. The initial 3D request timed out. Using low reasoning effort on first previews and medium on revisions completed the same brief on retry. Directed an edit of the chef's coat to violet. Verified the saved source history, reload and three served orders. The wildlife scenario is a hand-authored runtime fixture. It stays out of the project library.
- Exercised the garden, kitchen, wildlife and artwork scenes using the game Playwright client. The first three reached 3/3 and the sprite test reached 1/1. Screens and structured state are in the ignored test-results/verify directory.
- Further product work includes richer tool connections beyond numbers, imported 3D assets and audio, and resumable background tasks. These are outside the current tab-scoped workflow.

- Final checks passed with 54 unit tests, the production build, workspace migration and recovery, full concept workflow, 3D director, image imports, preview jobs, studio and custom browser suites, runtime and director checks, and the portable HTML browser-only save check. Tested full storage warnings, the comparison with six and eight item goals, and stale replies after restore. The launcher readiness check passed. The real library still contains one game-windward folder.

## Game-specific editors and production polish

User request on December 16, 2026. Start with making the tools adapt to each game beyond sliders, then work through the remaining milestones toward a polished product.

- Working plan. Give games validated, editable data and useful native editors, then let a visual tool propose changes to that data. Play changes before applying, preserve version history and keep project boundaries. Follow through on imported 3D artwork, sound, durable generation, documentation, usability and browser verification. Run tests against disposable libraries.

## Game-specific tools and live data verification

- Games can declare editable forms, catalogs, routes and tile maps. Project tools reflect the active game. Editors support validation, drag and keyboard interaction, grouped undo and redo, tab draft recovery, testing and change review. Applying creates a project version and stores each data system in a separate checked JSON file.
- A custom visual tool can read a selected system and propose data changes from pointer input. The host checks its binding, current source and complete schema before applying. Codex requests use just the selected data, without authority to attach their own editor.
- Compiled studio tests covered Juniper Market (catalog, route, rules, chart, earlier price, saved JSON, 16-coin offline sale) and Tidepool (paint, fill, keyboard, 390px, 10 petals offline). The web game client finished the two-sale test at 32/24 and verified the painted level at 10/70.
- A live ChatGPT Codex smoke test created Sunshine Tea Stand and a matching visual Tea Menu in a temporary workspace. Table price 3 → 6 paid six in the preview. The generated canvas tool proposed seven and the game paid seven in a second playtest. The disposable workspace was removed, outside the user library.
- Next steps include static imported model geometry, sound, durable generation and UX/release verification.

## Imported models and sound

- Local media inspector for custom games and tools with rotatable OBJ and GLB preview, per-model tint, sound waveform, playback and clip level. Models normalize to plain triangle-only OBJ. Sound files decode locally to canonical mono PCM WAV. The server stores the checked files by content hash. Source generation sees selected keys and titles only.
- Added instanced imported geometry to WebGL, double-sided picking, validated sound and tone events, loop playback and opt-in host audio with voice limits. Recording can include the active game audio track. Studio, review and standalone all use the same player.
- Tests passed for a concave arch, a GLB gem behind the opening, invalid geometry and PCM, offline snapshots, browser audio metering, pause, mute, project save and backup, previous tints, clip capture, Director selection and standalone playback. The 0.7s recording was below the recorder recommendation. The 2.45s check passed. The client completed the Celadon Gate fixture at 4/4.
- Next milestone is resumable, opt-in localhost Codex generation with explicit pass limits, intermediate source checks and no game updates until review.

## Resumable Codex generation

- Local Codex plus workspace folders offer an optional background mode. One to three explicitly selected passes build, review controls and refine visuals. API and portable editions keep the in-tab path. The browser stores the pending request and local media in IndexedDB. The loopback service keeps checked source checkpoints under .preview-jobs. Seven-day retention is enforced on access. No auto-retry or auto-apply.
- Tests against the real HTTP service with simulated Codex responses covered permissions, request budget, invalid source, restart, stop and explicit resume. The compiled app recovered from closing all tabs twice and restarting after completion. Pass 2 of 3 was applied with the original model and sound preserved. A separate run stopped during pass two, resumed only the missing pass and discarded without changing the game. Default tab-only preview suite passed. Offline player reached 3/3 with the selected pass.
- Next, add scene layout authoring, a safeguard for broken project-tool dependencies and more creative continuity and usability checks.

## 3D layout authoring and design continuity

- New scene system and layout command share the same named objects across the Director, WebGL rendering, game logic and a native scene tool. Select a model or primitive, drag on a horizontal plane, snap, orbit, switch to top view, focus, duplicate, change dimensions and role, nudge, test and review. Kept the editor view independent from the camera used to play.
- The live ChatGPT login successfully made Three Steps to the Sea with two background passes, an imported synthetic arch and a local chime after closing the starting tab. Reopened and ran the game to 3/3, found the Port layout editor and repeated 3/3 offline. The separate Coral pier regression moved a destination from x=-2 to x=1, verified a six-step goal in test and offline, and checked the previous version. Fixed a rapid audio pause/resume/mute race and a final checkpoint write timing issue. Five consecutive recovery runs and all 69 tests passed.
- Change review highlights affected game editors, linked tools and locked document facts. The creator can ask for revisions or explicitly approve linked changes. Game revisions can reconnect inactive editors by targeting current data. Automatically generated detail lines persist in history, Markdown and Codex context, without claiming to detect semantic conflicts in prose. Compiled browser tests exercised the complete workflow.
- In progress next. Visual mission planning from storyboard beats, a compiled game data table for review and synchronization, studio identity and general onboarding, usability, reliability, docs and release verification.

## Visual missions and linked captures

- Capturing a 3D selection now persists a reference to its project game, scene editor and object. Reopen that selection from the beat. Missing links are marked. Plan up to 16 objectives in storyboard order, with required goals and triggers, optional outcomes and suggested scene targets. The explicitly requested, numbered reference sheet is assembled locally and can be removed before sending.
- Game requests validate the plan separately from the model's code and install a host-controlled Mission steps table. Later changes to the storyboard can be reviewed against the actual game, tested and applied with a checkpoint without another generation. New mechanics still require source logic. A prepared brief does not call the model until submitted.
- Three unit checks passed. Compiled browser exercise covered object picking, storyboard linkage, responsive layout, attaching a sheet, a simulated CLI patch, a second trigger and a prior version, with the same 2/2 result in the offline export and the official game client.
- Next focus is making each workspace feel like its own creative studio and improving preproduction, playtesting and release verification.

## Project identity and search

- Each project uses its cover or a deterministic landscape from its own name and colors in the sidebar and custom player. Added live previews, sample swatches from cover art, heading fonts and contrast checks. Editing the brief no longer silently switches the chosen theme. Art direction includes storyboard frames and shows the sample collection only on request.
- Ctrl/Cmd+K opens project search. Find a note, reference, decision, objective, table row, scene object, game tool or command by name or content. The search index excludes source, conversations and binary data. Fixed a null canvas reference on direct navigation.
- Browser checks passed for mouse, keyboard and narrow screens, selecting a specific row and object, and maintaining a taken frame and style across app restarts. Unit checks covered relevance, privacy and color contrast. A second mission run passed with the new launcher and prepared briefs in view.
- Next priority is repeatable local playtesting, including reviewed Codex-authored test plans, draft comparisons and evidence.

## Repeatable playtest checks

- Saved input sequences are local game-specific JSON files with goals, steps and assertions, included in project backups, documentation and bounded game context. Run a sequence on the actual isolated player with a 60 Hz clock and seeded test randomness. Script simultaneous buttons, waits and taps. Scrub the resulting frames, click to insert another tap, compare draft or tuned controls with the saved game and prepare a correction with a selected frame. Regular gameplay is unseeded. Screen recordings remain separate.
- The optional Codex action planner sees only the current game source and requested check. No generated plan is executed until reviewed and run. Tests reject invalid input and bound runs to 40 actions and 30 simulated seconds. Full browser check detected a deliberate boundary error, where both versions reported 3/3 yet only the original won. Verified saved checks, keyboard search, persistence and evidence with a simulated Codex response.
- Live ChatGPT-authenticated Codex proposed three separate one-frame Space presses and a win condition on the temporary Coral pier fixture. The actual game completed 3/3, the plan was saved and its source stayed identical. Neither API billing nor user projects were used.
- Next work is deeper design continuity and preproduction tools, then packaging, failure handling, documentation and the release test pass.

## Design review and game data

- Separate project-level readings capture linked values at lock or approval. Live revisions, card edits and missing links show up in the document, context and exported Markdown. Acknowledging a change leaves the original section intact. Directory entries open their scene object, table row, linked design section or playtest.
- Local questions adapt to the concept, systems and references. An optional Codex text review excludes chat, code and media, supports concerns, section edits with live links and personalized questions. Selected drafts get a checkpoint. Stale, duplicate and locked updates are rejected again on save. Two direct suites and compiled concept/production flows passed. The previous continuity regression also passed.
- Started npm run verify. This local release command finds Chromium or Edge, builds both editions, checks the launcher and runs the browser and service suites using temporary libraries. No model login is required.

## Release testing, recovery and guided design

- First complete release run passed 24/29. The two adaptation tests now exercise the linked-change review. The recorder waits for the cold encoder to deliver frames after Stop, while freezing video and muting the audio track. A 470 ms capture, both Director views, the custom 3D player and both adaptation tests passed on rerun.
- Added history comparison with an isolated playable preview. Editable full backups use pooled long strings, SHA-256, per-project schema validation, 128 MB packed / 512 MB expanded / 500 versions, and collision review. A 3D fixture with OBJ, audio, a locked decision and two versions moved intact between temporary libraries. Restored the initial concept at 375 px and verified the outgoing game checkpoint. No real workspaces were used.
- The interview remembers draft answers, preserves independent edits and locked or approved decisions, links optional follow-up questions to game data and avoids duplicate writes. Shared section title normalization protects locked headings with alternate capitalization or spaces. Interview service, browser and studio tests passed. Added a persistent save issue banner for small screens and fixed the backup progress cancel action.
- Next work covers independent variations on one saved game with Codex, side-by-side tests and keeping desired prototypes in history.

## Comparison lab

- Added optional two or three independent Codex edits starting from the same saved custom game. The localhost queue runs them serially, preserves local assets and supports explicit resume after interruption. Routine refinement passes still use the previous pass.
- Added synchronized side-by-side test players, shared fixed-step controls, saved-check replay, tuning and data transfer between compatible settings, named prototype versions and explicit review before applying. A phone layout stacks the players. Selecting history loads only the earlier game in the comparison, leaving the current project intact.
- Browser fixture ran three simulated edits, tapped and pressed Space in both players, combined A’s configuration and rules with C’s code, got 6 vs 8 on the same check, and scored 8 in phone and standalone playback. The official Playwright skill client produced 32 / 60 after four Space presses. Reviewed comparison and phone screenshots. Background tests, including stop and resume and independent input identity, passed.

## Playtest evidence, project files and the first run

- Added a first-difference summary to playtest checks. A creator can request a Codex review of the recorded inputs and reported states, include one optional frame, jump to the relevant steps, attach a finding to a beat and prepare the next check or edit. A live ChatGPT CLI run on an isolated fixture correctly reported the missing win at 3/3 without changing source or history.
- Project files can search by title or path, open related editors and checks, rotate a model, inspect waveforms and download the normalized OBJ and WAV. The browser suite verified byte-for-byte downloads and a failed mobile save followed by a successful retry.
- Updated the library, project picker, in-app help, connection details and README. Checked the empty desktop and mobile library, help, creation, migration, archive, conflicts and optional demo behavior on temporary workspaces. No user projects were used in the release checks.
- Running the complete offline release gate again after adding comparison, history, playtest feedback, interview and file coverage.

## Preserving work between the editor, chat and project history

- Fixed follow-up briefs disappearing on a pass change. Unsent text is scoped to each project and tool in the tab. Switching away from a comparison keeps unsaved work behind a confirmation. Restoring a version prevents competing edits, including a late chat reply. Round-tripped full history in separate offline browser profiles, played an earlier 3D game and verified project search shortcuts. Reran the one regression that failed on the previous release build.
- Added the World page in Design doc. Creators can annotate game records, characters, places, references and beats, link them, recover a disconnected entry, and include the result in search, design reviews, Markdown and chat. Verified a renamed lighthouse, a removed location, reconnecting its character and editing on a phone viewport.
- Chat can now propose a typed data change or prepare a linked visual tool brief. Review is always explicit. A real signed-in ChatGPT CLI request on a synthetic Juniper Market workspace changed the mint price from 4 to 9 and season to summer. A click earned 9 with unchanged game source and one history checkpoint. The next request prepared a 30-day simulator for the crop table without starting generation.
- Built-in data editors recover tab drafts and compare them with newer saved values. Independent changes can merge, conflicts offer both choices, and unclear matches allow a download. The browser test kept a 9-coin change from chat and a separate 15-coin edit after reloading.
- Visual tools can read up to five supporting data sets alongside one editable target. Refresh all inputs together, or keep the stored copy if one becomes disconnected. Previews and proposals reject stale data. The synthetic harvest forecast combined two editors, changed from 120 to 240 to 300 coins, then rejected a write to the supporting rules in its offline HTML. The skill client independently showed the 300-coin forecast.

## Recorded inputs and 2D direction

- Playtest checks can record game inputs at a fixed 60 Hz, including WASD, keys held together, timed waits, taps, pointer movement and drags. Reuses the comparison players’ input handling. Stops at a win, 40 actions or 30 seconds. Existing scripted steps still release for an extra frame. Recordings become editable new checks only when the creator chooses Use recording.
- Tested a moving glider with an input digest, overlapping keys, pause, resume and a long drag. The check reproduced the same score, frame count and digest both before and after reload. A phone-sized run saved a separate check. Unit tests cover exact frame reconstruction, time bounds, long holds and invalid traces.
- Custom games can supply up to 160 named 2D hit regions on each live frame through directorTargets. Older games support a pixel marker. Captures can open matching cells, fields, named rows and route points. A stable name or ID follows a sort. Ambiguous rows fall back to the whole table. The World guide and mission planner use captured links.
- Verified tile 4-3 by position, keyboard painting and undo, a reordered crop row, a rule switch, mobile selection, an untagged 2D frame and 72 regions in the standalone player. The game skill client reported five petals and the comparison game reached 32/60. Renamed a colliding chat shortcut and checked that the 3D lighthouse link selects the correct object and the whole mission still finishes offline.

## Tool planning using current gameplay

- Linked tool requests supply the current game logic and controls as a source reference. The reference drops media and unrelated system declarations. The model sees complete data for the selected inputs plus the usual project context. Logic or control changes invalidate an outdated preview and give existing tools a prompt to check their calculations. Chat can now preselect multiple read-only inputs and detects stale supporting values.
- Added Find tool ideas to Tool workshop. On-device ideas use actual fields and editor types. Explicit Codex analysis reads the saved game source, systems and project brief to propose visual tools or new game editors. Saving an idea to the canvas retains the target game and selected data. The creator still chooses when to prepare and generate a preview.
- Live ChatGPT CLI verification with a temporary game and no API fallback produced 30-Day Crop Revenue. Codex selected crops and the read-only rules. It generated a chart of one bundle per day. The tool changed from 120 to 240 when I turned on double earnings and reloaded, then to 300 when I increased Mint from 4 to 5. The in-game preview paid ten and applying kept the game source identical. Only the synthetic test folder was removed. The real library still has a single game-windward folder with its original write time.

## Responsive game tools, balancing and playtest reports

- The release run after tool planning passed all 39 steps including 106 unit and service tests. Exercised 66 combinations of studio pages and viewport sizes with a separate synthetic project. Fixed overflowing route points at phone widths, changed narrow editable tables to stacked records, improved tool card layout and exposed more tools on short laptop screens. Verified 320px, 390px and 1000×720 in the game editor browser suite and reviewed screenshots across six widths.
- Playtest checks can replay the saved set of checks locally in sequence against the saved game and a draft. The report highlights new failures, displays the first action where values differ, downloads a text summary and reruns the selected check with frames. Tested stop, repeat, unsaved changes, downloads and a 3D regression where the same 3/3 score no longer triggered a win.
- Balance values adapts to table and route fields. Search, filter by choices or switches, select rows, preview additions, percentages, fixed values and progressions with range and step warnings. One update forms one undo step in a draft. Balanced Mint and Plum to 6 and 12 coins while excluding Squash. Compared the saved 4 and proposed 6 with the same inputs from the data review, with no writes to the game. Skipped a stop while spreading four waypoints. Added tests for valid fine steps, off-grid rejection and endpoint rounding.

## Feel, mission paths and safe application

- In Comparison lab, Explore gameplay feel offers immediate variations on one actual setting. The optional source-only feel request proposes up to three checked combinations of existing controls, choices, flags and numeric rules. Invalid, identical and out-of-range profiles are rejected. A missing control can be requested in an editable brief. Prepared text survives reload. Verified the request and two example profiles with a simulated provider, tried both versions with identical inputs and saved a 10-coin option in history. Used Balance values on the right version to earn 14 in the standalone export. The skill client reported 28/24 after two sales.
- Added mission unlock rules, an interactive plan preview, a dedicated step editor and live unlock descriptions in the design doc, World guide and game context. Explicit requirements use stable beat IDs, and the game receives checked step numbers. The controller shares the same progression logic as the preview. Upgrading a linear mission requires a new game preview. Later rule changes can sync without a source edit. Existing linear missions still work.
- Exercised alternate paths and mandatory stops, cycle and missing-link errors, reload, smartphone layout, a generated game revision at a simulated CLI boundary, the linked-data impact warning, restart, and check creation without overwriting an unsaved plan. The standalone player won via the garden. The game skill client finished via the canal with 3 of 4 stops on an alternate path.
- Found that a bad drawing command in a draft could reach Apply before Play. Apply now runs startup and 200 ms of gameplay in an isolated player for drafts, tuning and proposed game data. Only explicit actions run code. Deliberately tested time-dependent rendering errors in a game, proposed data and a visual tool. No saved data or history changed on failure or cancellation. A corrected draft saved exactly one version.

## Game palette and playtest evidence

- Added a project game palette with five roles, sampled colors, contrast preview, canvas sources and an editable game brief. Save to the design doc or test against live game fields, tables, routes, scene tints and starter colors. Map matching colors together or split them. Applying to a game saves the previous version separately from the project palette.
- Browser tests checked an actual changed pixel, two independently assigned rows, preserved source, saved history, reload, project search, 320px phone layout, an unsent brief and a local starter preview. The standalone player showed the pink markers and the skill client earned 4/24 on a sale. Fixed the older tool and game smoke test to wait for both startup checks and verify that opening or discarding a draft starts no code.

## Playtest evidence and adjustment recovery

- The Director can open any recorded check frame with its 2D targets, 3D objects, delivered taps and drags. An optional review with a shared frame may suggest a bounded area on that exact image. Removed invalid or off-frame suggestions and tested selecting a lighthouse, undoing a mark and preparing a revision. Only the specifically selected image and the bounded check evidence reach the provider.
- Stop keeps a running custom game in its editor. Back returns to the previous workspace. Tab-scoped Resume adjustments restores checked control changes and unapplied tool proposals for a matching game, tool or draft. Verified reload, discard and resume with two saves that preserved the original settings and data.
- A game can now report up to eight named measurements each frame. Playtest checks chart measurements and positions after each action. Set upper or lower bounds on final measurements, rerun or inspect a comparison and see the first difference. Missing measurements fail the expectation. Tested two 12-point runs that ended with stock of 9 versus 6. Inspected the skill client result with nine baskets. The release gate through this milestone passed 45 of 45 steps including 124 unit and service tests.

## Group layout and reusable project assets

- The 3D object editor can move, rotate, scale and tint a group in one draft step. It previews a line, grid, ring or deterministic scatter. Copies have new keys. Selecting a new rotation leaves the scatter positions unchanged. The same WebGL renderer and data checks power both views. Checked invalid geometry, ID collisions, odd ring counts, group scaling, undo and recovery, phone widths and previous versions. Played a scene with 11 objects to 5/5 in the studio and standalone skill client.
- Art direction accepts a model and sound library before a game exists. Files can be reused from a game or tool with independent tint and volume settings. Project files collects aliases for identical stored content. Search for a file under any current name. Art and game briefs include images in saved tools too. A single project request for a preview shares keys and names only. Checked a concept and its history backup, malformed imports, rotation, a sound waveform, explicit replacement, removal from the library, a 320px picker and original source preservation. Played the export to 4/4. Re-ran the existing sound, file browser and artwork suites.

## Visual tools with several editable connections

- Additional game data is read-only when included. The creator can check Allow edits for specific additional keys. A single gesture can revise several editors. Schema, size, stale version, mission and model checks guard the combined proposal. Test, playtest checks, linked design impacts, session recovery, review and one checkpoint cover the entire proposed change. Old tools retain their existing single-target permissions.
- Tested a rejected change to a read-only route, duplicates, bad values, an additional-only update, a budget-sensitive swap, preview, reload and resume. Used one real local ChatGPT Codex request with API fallback disabled and an isolated market project. Codex built Juniper Festival Market. Clicking Start festival changed the base Mint price from 4 to 6 and enabled a double payout. The actual game paid 12, and a single version preserved the previous game. The route and game code stayed identical. No synthetic game was added to the real project library.

## Chat changes and playtest-driven fixes

- A single chat proposal can target multiple game editors. The studio distributes the context across relevant editors and rows, checks every value and version and offers one combined review. Verified a two-editor price and festival bonus request, unchanged source, one checkpoint and a payout of 12. The multi-editor chat test uses a simulated provider.
- Saved playtest checks can drive a source repair. The creator can inspect the first request, specify what to preserve, stop the request or opt into a second revision if some checks still fail. Replay every saved check on each candidate with the original controls, data, assets and identity. Compare each result before opening the draft. A failed player blocks a candidate. Working tests that stopped passing are highlighted. A selected draft retains its check summary across reload and signals later changes to settings or checks. The request builder allocates space for all 24 checks.
- The simulated repair suite stopped an in-flight attempt, caught a new failure on the keyboard, retried from the saved code and verified recovery and explicit apply. A real signed-in Codex attempt restored tapping to a synthetic market with three saved checks. All three passed after revision. Applying preserved the original tests and game data and created one checkpoint. The standalone game reached 24/24 with alternating taps and Space in the skill client. The saved project library was never used.

## Connected tools and per-project layout

- Tool workshop explains the purpose of each saved custom tool, the parts of a game it reads or edits and any broken or stale connections. Search those details in the workshop or project search. A saved tool can open a connected editor. An editor can open tools with access to its saved data.
- Each project can pin, reorder and hide its own shortcuts, including native editors, tools and older template panels. Changing visibility leaves the tool and its files intact. Search and Tool workshop still open hidden tools. Validated backed-up keys and checked undo, redo, cancel, reload, temporarily missing inputs, navigation from a read-only tool input, filtering, and a 320px display with an isolated workspace.

## 2D layouts connected to the actual game

- Added stage systems for 2D objects and local artwork. The game and editor share a layer renderer, rotation and dimensions. Skip IDs for collected objects. Generated tools and chat use the same checked system. The game decides how movement and collisions use it. Search, the world guide, color editing and Director captures resolve stable layer IDs.
- The editor supports grid and keyboard movement, handles for turning and scaling, assignments to artwork, image aspect ratio, temporary layer locks, group movement, duplication and alignment. Verified bounds on relative movement, undo per gesture, invalid data and missing art, tap and capture, changed layer order, 320px layout, reload, one checkpoint, and the saved standalone player. The layout fixture uses bundled sample art in a disposable test only. The moved lantern was collected at its new location and the exported game reached 3/3 in both the browser suite and skill client.

## Finding and recovering work in progress

- The browser can recover chat text, including a follow-up typed while a request fails. Reusing the last unanswered question avoids duplicates. Restoring a sent image needs an explicit click. No unsent reference image is silently added to a new request.
- Keep staged game or tool files separately in IndexedDB for up to seven days, scoped by this tab, the project and the destination. Show the file list before resuming. Changed assignments require the corresponding version. Saving artwork or media directly now passes the same startup check as applying a preview. A simulated image decode failure left the saved artwork unchanged.
- Work in progress shows game and tool previews, unsent text, chat proposals, editor drafts, tuned settings and file selections. Opening it reads local data without executing the player. Interactive tool data choices can be resumed after review against the same game logic and schema.
- Ran all 51 verification steps through 2D stage editing. Subsequent recovery and work list browser suites verified failed chat, typed follow-ups, attachment handling, two simultaneous previews, explicit tool access, no extra requests, unchanged saved data and small-screen layouts. Rerun the complete release suite after the remaining changes.

## Tile maps and playable route checks

- In a game’s grid editor, Plan a map can generate islands, mazes and scatter from a seed. The layout only repaints two chosen tile types. A route study marks isolated walkable tiles, checks corners on diagonal steps and can connect two points by repainting the fewest barriers along a cardinal route.
- Try the route in the game converts a path into editable steps, using taps or holds and simultaneous keys for diagonals. The creator can compare the actual saved game with the proposed board in Playtest checks. Saving a check is separate from changing game data.
- Passed five map tests, including a 48 × 32 board, recovery, mouse, keyboard and 320px browser checks. In the isolated Tern Crossing example, four tiles connected a generated map. An 18-action replay failed at the water on the old board and reached the lighthouse in the planned game. Saving and exporting kept the source and special tiles. The standalone player and web game client both won 1/1 on the same route.

## Making an offline player

- Player setup customizes the current game's title, cover, credits, instructions, controls and counters. It previews the actual isolated player at multiple sizes including phone portrait and landscape. Optional launch pages defer guest code until Play. A custom label changes the displayed button without remapping the underlying key.
- Verified built-in and custom games through both offline launchers, direct downloads, history, defaults and full screen. Cover images are kept in local workspace storage and deduplicated in backups.
- Check saved game builds an offline file, tries the saved game locally and runs saved checks. It flags pending work and links to individual failures before download. A broken startup stops the suite. The isolated browser test caught a low payout, opened that exact check, and passed after an edit. These are scripted checks and do not guarantee playability.

## Sprite sheets and named clips

- Select Animate in the scene artwork dialog. Set a 2–256 frame grid with up to eight named clips, drag the preview playhead, pick frame ranges, and choose loop, play once or bounce. Save the animation without changing the source. In 2D placement each layer can override the default clip. Fit image ratio uses one frame and Hide handles previews the motion.
- Sprites use simulation time or a game-supplied elapsed time. Imported images stay on the host and Codex receives key, label and frame settings. Replacing a sheet can preserve the layout. Artwork validation, project library, staging, history, backups and offline export retain the definitions.
- Eight frame/layout unit tests and the existing artwork and 2D browser suites passed. An eight-frame lossless PNG in a temporary game produced distinct layer animations. The browser sampled the expected colors before and during an action and confirmed that only metadata reached a model stub. The exported game and standalone client both reached 1/1 after Space.

## Turning canvas ideas into a first game

- Through the animation milestone, the complete offline verification passed all 57 steps including 158 unit and service tests. The verification used temporary projects.
- Canvas paths turns arrows into choices with optional labels, illustration markers and prerequisites. Walk the route, rewind visits, inspect unreachable endings or start with a blank canvas. Branch search is bounded. Only the connected story goes into a local preview. The creator can also prepare a text brief for a new or existing game.
- Local story games use fixed source, two editable data tables, user illustrations, named measurements and Director targets. The studio tests shortest routes up to 40 choices. Applying can include those checks. Later updates use the same game, skip independent edits, keep manually changed checks and capture previous versions. No automatic creation of projects.
- Five graph and persistence tests and two temporary studio runs passed. After a ticket-office loop the ferry marker unlocked. A second ending led home. Applying a changed choice kept one project and game with two checks. The offline export and web game client reached the Island ending in three actions.

## Design decisions with playable evidence

- A section can link artwork, sprite clips and playtest checks. Run linked checks once per game, compare a proposal against the saved game, then explicitly record the latest outcomes and save a version. The design document, Markdown, export check and project context show relevant links. No automatic approval of a design decision.
- Three regression tests covered signature changes, malformed or stale results, shared links and replacement artwork. A local studio run recorded 1/2 then 2/2 for a locked section without changing its status. Checked earlier versions, warnings on delete, stale game and check edits, export and responsive layouts. Fixed the document’s fixed-height buttons clipping the result text and added layout assertions at desktop and 320px.

## Scene and choice editors for local stories

- Story scenes now presents editable narration and scene art beside the game’s outgoing choices. Story choices can move a marker, edit visit requirements, add or reorder a branch and prepare a shortest route for testing. All rows stays available. Data validation targets the studio’s fixed story player only. It checks the final tables together, flags duplicate or missing keys, and reports unreachable paths and marker overlaps.
- Draft scene text has an exit warning. Direct game edits leave the original cards intact. The player reached a renamed ending in one tap on a marker. The same prepared test failed as expected with the saved prerequisite, then passed on the proposal. All seven canvas tests and the first standalone check passed.

## Adaptive balance experiments

- Comparison lab can replay up to three saved checks on the current game and up to eight variations on one numeric setting, switch, choice, table value, waypoint, 2D/3D object or map tile. Readings include actions, completion and named game measures. Inspect each result, compare side by side, export CSV and explicitly apply or save a prototype.
- Saved experiment setups become project tools, searchable and pinnable. They follow uniquely identified rows. Missing or ambiguous rows, a changed range, or removed checks require reconnecting. A project file and Markdown document the setup. Checks and project history remain independent from the tool.
- The isolated market trial ran 12 replays with competing goals. Price 8 passed both. The applied change had one version and won 24/24 in standalone play. Phone layout, CSV, cancel, pin, reorder, deliberate disconnection, repair and deletion passed. Six experiment tests and workspace regression tests passed, including artwork and playtest review status after media extraction.

## Reviewing the inputs sent to Codex

- Chat, edit proposals, game briefs and tool briefs can show the prepared message, image, source, data links, summary and exact text fields before sending. Optional summary categories are per project in this tab. The chat setting for discussion drops both copies of history. Required task inputs stay visible, including explicitly selected editor data.
- All 40 related service tests passed. Reviewed the desktop and 320px dialogs. Four captured model inputs in a disposable workspace with a simulated provider matched the inspection JSON, including two independent approaches. The reference image matched separately, and tool requests contained no imported files. Previewing did not contact the provider or create a version.

## Following game data as it changes

- Balance experiments now require reconnection when the original row had an ambiguous label and that group changes. Removing all but one of two identical names cannot silently retarget an experiment. Seven isolated tests passed. Opening and editing player presentations no longer compares full poster data through JSON on each change.

## Production plan and Codex task proposals

- Design doc → Production now tracks up to 80 tasks with prerequisites and links to decisions, storyboard beats, canvas cards, game editors, tools and current playtest results. A completed task can still flag a missing link or a failing or stale check. Project search, generated Markdown, workspace files, version recovery and filtered Codex context include planned work.
- Codex can propose a small dependency-ordered plan in chat. Review, change and keep selected tasks even in Autonomous mode. A task can prepare a brief, open the editor or run its checks. Planning cannot directly change game source.
- Five production tests and browser scenarios for a blank concept and market game passed. A separate live ChatGPT run proposed three tasks with valid dependencies linked to Crop catalog and Festival rules. Saving the plan added one checkpoint, left the game unchanged and prepared a brief after reopening the project.

## Recovering completed previews

- Large previews save the game and its media to temporary browser storage. Only this tab keeps their lookup key. Small previews remain in session storage. Attachments, in-flight work and retries stay out of recovery. Orphaned media expires after seven days. The interface reports saving or insufficient space and warns before leaving.
- Recovered a 6 MB game and draft with two original sounds and no loose reference. A separate tab had no pending preview. Tested storage failure, reload, discard and applying once. An interrupted move to the background retained both tested canvas routes across a canceled request, failed write, stopped run and reload. Browsers did not submit a second request.
- Release run through Production passed 63/63 steps including 186 unit and service tests. Handoff and large preview tests ran separately.

## Personalized project artwork

- Studio settings offers five local vector scenes, automatic suggestions when creating a project and a custom cover override. Settings and player artwork each have keyboard and pointer framing. Library summaries preserve theme colors before a project opens. Use studio art in Player setup takes a snapshot independent of later studio changes.
- Checked the artwork selector, six temporary projects in the library, 320px phone layout, keyboard control, cover and title framing, offline artwork and historical versions. Forty focused service tests passed. The interview, search and both player suites passed. Screenshots include identity-library, identity-new, identity-orbit and identity-title.

## Behavior graphs and checks

- A game can declare a behavior editor with up to 20 states, a timer and two incoming game events per state, plus custom values. The engine owns the clock and transitions. An isolated simulator, state graph, editor and redirect controls work with the same rules. Playtest checks can verify a final state. Review flags deleted state targets. Balance experiments only vary timers on timed states.
- A temporary Copper Oven game moved its first transition from four seconds to one and the normal price from four to six. The saved state check distinguished them. The offline player won at 12/12. A live signed-in Codex run generated the 3D Star Harbor beacon and its editable behavior. Changing the reward from three to six and playing the export with the skill client reached 12/12. Screens include behavior-editor, behavior-dependency, livebehavior-graph and livebehavior-pulse.

## Recovering changed games during a revision

- Combine game edits compares a custom game draft against the saved game and its original base. Preserve disjoint changes, follow unique row IDs, choose individual overlaps, prefer entire editors for ambiguous structure, validate media and replay startup before applying. Returning to the original draft leaves the saved game alone. Changed mission input, other game identities, tool connections and canvas conversions retain their safeguards.
- The browser test combined earlier behavior edits and a new closing message with the chosen price after two reloads and a return to the draft. The previous version remained available. One request and one extra version yielded a playable 12/12 export. Five focused reconciliation tests passed. Screens include combine-chosen and combine-mobile.

## Planning an editor before the game

- Tool workshop → Plan an editor offers all seven schema types as real local tools. Customize columns, roles, events, tiles and sizes. Unfinished work resumes from Work in progress. Saved plans stay in project history, source files, design export, backup and search. Explicitly selected data appears in Review context and survives background passes. Applying installs the original editor and consumes only exact matches. Later changes to a plan remain in the workshop.
- In an isolated test, tried all seven, resumed from a reload, added a Rarity field and checked that only Gem values and Daily rules crossed the request boundary. Removed plan titles from project log entries to keep unselected names private in this flow. Two passes installed the selected data. The third table stayed in the workshop. Confirmed the old concept and all three plans in history. A local change produced 12 points in two actions in the export.
- A real ChatGPT-authenticated Codex request generated Aurora Orchard from a planned table with custom Flavor options. Edited the Star plum from 3 to 6 points, confirmed unchanged source and three versions in the temporary project. Two taps won 12/12 in the studio. Two Space presses won 12/12 in the standalone skill client. See liveplan-author, liveplan-scored and polish-liveplan-playcheck/shot-0.

## Visual playtest comparison

- After Run both, compare captured frames by corresponding action. The slider and pixel difference overlay run entirely in the browser. Isolate a region, ignore small color changes, move to the first visible change and add a marked version of either frame to Storyboard. Exclude unmatched actions when one player stopped earlier.
- Tested a lamp color edit that did not change the score or status. Detected the first change after Space, none on the lower half. Adjusted sensitivity, picked an area by reverse drag and saved its mark as evidence. No game changes and no Codex access. Checked a phone width of 320 pixels.

## Task review on a game revision
- A local task link follows Prepare game brief through foreground or background previews. A changed or removed task or check disables updates to the plan. Right before applying a proposal the creator can compare just those checks, record their proposed column and choose a status. Changing the game, switching projects or reloading invalidates those opt-ins. The game update and any opted-in evidence and status share one named history checkpoint.
- The prior release check passed 70/70 steps including 210 unit/service tests. The new task browser run reloaded a proposed sale, ran only its linked playtest, retuned for 9 coins, reran and chose In review. The earlier 4-coin game, task and evidence were recoverable from one version. Verified desktop and 362px layouts. Production and linked results browser suites also passed.

## Data from spreadsheets
- Plan an editor offers local creation from a pasted range or UTF-8 CSV or TSV. Column types, number precision, color, toggle and explicit choice lists are reviewable. Existing general tables and routes support append, replace, partial updates using a unique field and protected CSV export. A single import can be undone and recovered like a manual change. Story and mission editors keep their specialized controls.
- Five unit tests and browser tests covered mixed quotes, format errors, duplicate matches, ID preservation, choice lists, mobile layout and game data. The browser preserved a five-field seed plan and recovered imported prices after reload. The offline export and skill client both won at 24/24 from two 12-coin sales. No generated files were placed in the real library.

## In-game progress and repeatable resume tests
- Explicit JSON checkpoints let a custom game continue in the studio or standalone after a browser reload. Games created from canvas paths report the current scene and visited scenes. A browser slot and a portable .munky-save.json file support compatible source, data and settings. Loading validates the file, mission order, behavior clocks and pending signals. A staging worker has to reproduce the checkpoint, score, goal and win status before the handoff. Player saves stay out of history, inspector status and project backups.
- Save and resume after this action in Playtest checks exercises a real worker restart in memory. An interrupted or skipped save fails, and export validation repeats saved actions. Added five unit tests and browser tests for invalid files, normal play continuing after rejection, game control compatibility, deletion, a gate that needs a visit, a pending mission and saved playtest checks. Verified export and skill client for Island 1/1 and Sunrise counter 7/7.
- One isolated live ChatGPT request through the studio preserved a pasted three-row table in Last Train to Starlight. Verified a 3/15 studio save loaded in the offline HTML, 8/15 on the second stop, and 15/15 at the ending. Skill client also won at 15/15. This surfaced an old instruction that always requested sliders. Removed it and added coverage for the optional controls guidance. The test project and all player saves stayed out of the real library.

## Object motion inside 2D and 3D layouts

- Select one layer or object, then Animate object. Four starting paths, drag handles, a time scrubber, 3D orbit, delay, relative turns, five speed curves, timed points, return trips and undo work locally. Review and apply through the existing layout. Motion follows the object when moved. Native motion uses the same clock and pose for drawing, game input data, picking and resuming. Linked tools that only know the original fields keep each motion by ID.
- Added five tests for path limits, interpolation, editing, backup, legacy tool compatibility and conflicts. Caught and fixed a floating-point offset at the end of a return trip. Both synthetic games passed browser checks for editing, timing, history, an in-memory resume partway through travel, clicking in the live preview and offline player, and standalone object positions. Inspected desktop and mobile. The skill client won both at 1/1, with the lantern at X 640 and the gate at (1, 2, -1).

## A new project's first playable choice

- Fit handwritten notes to the existing card and offer a full reader for overflow on phone and desktop. Tested a two-sentence concept, a 28-line note, a minimum-size card, and a locked note. Adjusted the text clipping after a screenshot revealed an overlap.
- Build game now lets a creator play the four original templates before committing to one. Settings and the gallery share starting values. Swapping the template or game options updates the live preview. Fixed a clipped restart action at 320px. Cancel produced no changes. Applying a 4 × 4 puzzle made one history checkpoint, kept the concept and used the same project ID. Passed the studio regression suite.

## Playable layouts and object actions

- Saved stages and scenes can become a local game in the current workspace. Give an object points, an interaction, a hint and a prerequisite. Review before applying, revise choices from the draft and open its connected layout later. Changes stay in ordinary editable game data with history. No new project is created. Five unit tests cover the rules, built-in game connection and data integrity.
- Fixed rapid key presses getting lost between frames with a dedicated press flag. Picking uses visible rotated shapes in 2D and nearest objects in 3D. Both synthetic flows passed twice through setup, locked actions, review, reload, in-place edit and offline pointer play. The standalone skill client scored 12/12 in both layouts with three presses of Space. Inspected both final frames.

## Play with Codex

- Added a bounded player that acts on the game state over one to five requests. Input, frame and response limits run on both sides. Play pauses during each decision. Sharing the latest screen is off by default and resets on every run. The source and save data are excluded. Completed actions can become a local check after success, cancellation, a provider error or a stopped run.
- Service tests cover state projection, release frames, final states, blocked moves and invalid responses. Studio checks cover cancellation with a partial sequence, rate limits, an already-met goal without a request, optional pictures, mobile scrubbing, local replay, reload and offline play. Measurement, manual, recording, behavior, save and resume, visual comparison and repair regressions passed. 237 unit and service tests passed.
- Real test through the existing ChatGPT Codex login with no API fallback. Used only a temporary synthetic Signal Garden project with explicit frame sharing. Space revealed a new hint. The next request chose ArrowLeft. Two requests reached the goal. Saved the sequence, reopened and replayed the check, then won 2/2 in the offline HTML. Inspected the desktop, phone and offline frames.

## Getting to the first playtest

- Build game opens the same 2D and 3D designers as Tool workshop. Saved plans can lead straight into adding actions. Kept the in-progress brief and layout across changes of view. Brought the local options into the initial laptop viewport.
- Condensed the draft header, grouped source names and added Focus preview, with settings, an exit button and an Escape shortcut. The player scrolls into view once on start. Interrupted adjustment and draft flows still return to the full editor. Starting a game still requires an explicit click.
- Both synthetic first-build tests resumed the editor in both directions, showed Start game, fit the controls at 1280 × 720, opened and closed Director, won a local run, left focus at full score, inspected the 320px layout and applied to the original project. Verified the plan picker, first-run templates, note reading and object actions again.

## Connections across the project

- Added Trace connections to the World guide. Follow saved reads and writes, game rows, checks, tasks, decisions and experiment inputs in either direction, with separate filters for studio and authored relationships. Go straight to a destination, inspect any step or prepare an editable Codex question.
- Kept task, check and experiment subject names current when the project changes. Passed five focused unit tests and the trace, World and project search browser checks.

## Conflicting edits and save recovery

- Review save → Combine edits can keep both versions' work in one project. A three-way comparison uses the actual starting revision. It suggests independent changes, asks about overlaps and shows text, images, positions and other detail. Matching game programs support individual values, motion tracks and painted tiles. Ambiguous structures stay together. The player can preview either game and the combined result.
- The server reconstructs choices against the reviewed disk revision and publishes two checkpoints with the merged head. Checked that the server returns live code and editor data instead of packed file names. A private browser record protects a conflicted tab against later edits in another window on reload. Keep both copies remains an explicit alternative.
- Replaced the save marker with a lock that can recover after the owning local process exits. A separate writer process exited abruptly during tests. Eight rounds of recovery, competing writers and refusal to replace unknown or legacy locks passed. All 28 focused workspace, merge and lock tests passed.
- Browser tests retained four notes through stale review, reload and merge. The second case previewed competing sales of 7 and 11 coins. A combined preview used the selected price with the other writer’s route. It preserved both versions plus the starting 4-coin checkpoint. The exported game paid 7 without a reload. Checked the mobile and desktop comparisons visually.
- Replayed the Signal Garden inputs in the standalone web game client and inspected the final frame, 2/2 won.

## File recovery, help and startup checks

- Project files checks each file used by the current revision. Recovery restores missing bytes only when their digest matches, using the saved player, other files, a browser copy or a selected backup. A broken project can start the file check from the library. Changed files are left alone. A readable index is required. Checked missing media, editor data, source and history in isolated folders with new browser profiles.
- A closed or open conflicted tab can leave unsaved changes in browser storage. Download the edits including named versions or preserve them under Project history without replacing the saved game. Confirmed that a newer draft arriving during a save survived until separately preserved.
- Added searchable, context-sensitive Help & shortcuts. Tested searches using field names, tile types and a project-specific tool, including the data each tool can read or edit. An unapplied edit stayed in the draft through navigation.
- The Windows launcher verifies a SHA-256 build index before serving the studio. The release test detected both a missing editor file and a one-byte change in a private copy. Browser tests interrupted three editor responses, downloaded the current editable project, returned to the canvas and another editor, then reloaded the missing view. The saved revision stayed intact.
- Tested 66 combined studio navigation and responsive views at six widths including 320 px. No unintended page overflow. Also rechecked the new-project screens and reviewed the phone recovery view.

## Portability, multi-tab saves and final checks

- The release run through panel recovery passed all 84 steps, including 257 unit and service tests. Created an offline walkthrough from 18 screenshots. Navigation, zoom, keyboard operation and local-only access passed at six sizes. The tour is a local artifact in offline/Studio-tour.html and opens without creating a project.
- Moved a generated Juniper Festival Market tool, a marked storyboard frame and a saved keyboard-and-tap win check from an isolated workspace to a fresh offline browser profile. The same tool changed a 4-coin sale to 12 in the studio, then 16 in the portable copy. Two checks, original code, prior prices, a 32/24 standalone win and the unchanged disk game verified that the data connections survived.
- Reproduced two browser-only failures. A stale window could replace an entire library, silently dropping the first tab’s notes. Retry save did not work after storage space became available. Browser saves now use an atomic read and update, preserving changes in other projects and protecting a competing version for review. Browser edits can be combined in place. Closed-tab recovery works here too. Stale removal is refused and later edits to a removed project require explicit restoration.
- Tested a storage failure, two independent projects, a third change arriving during review, protected drafts across reload, keeping the closed tab's work in history and restoring a removed project with its five named versions. Added six unit tests for browser data and two for note placement. After a merge, new notes from different tabs can move apart in the same canvas. Existing layers, locks and drawings stay put. The review lists proposed positions and lets the creator disable the moves.
- Handwritten titles now use free lines within the original card, and the confirmation no longer covers the toolbar. Checked the merged canvas and the reader on a locked short card. All 448 edited TypeScript, JavaScript, CSS, test and related checked files passed Prettier. The expanded run's 265 unit and service tests passed without skips.

## Large browser saves and keyboard navigation

- Reproduced a failed import in an isolated Chrome profile. A 3.33 MiB backup with 52 versions expanded to 155.68 MiB. A single IndexedDB record was too large. Added shared text and media storage for larger browser saves, including private conflict recovery. Small saves and existing records still load directly. Browser storage limits still apply.
- Reopened and exported all 52 versions, then compared the code, both sounds and 26 cards in every snapshot. A separate 145 MiB test forced a failed write after two chunks. Another window read the previous edit, retry kept the pending work and removal released both chunks. Four storage unit tests cover Unicode, repeated values, literal markers and incomplete or malformed records.
- Reopened the older Twilight Studio backup in a clean offline profile. Used Moon Relay as the current game and won 3/3. Opened Orbit Sketch after a reload. All three original scripts, the exact artwork, the new head and the earlier game survived a full export.
- Keyboard audit reproduced lost focus after Escape, a note shortcut behind the phone menu and invisible focus rings on white themes. Dialogs close before unmount. Mobile panels take focus and disable the covered workspace. Added Skip to workspace, chat menu navigation and more contrast for light themes. Tested phone and desktop keyboard paths with a white accent. Confirmed focus restoration in search, settings, the phone menu, chat and the active editor. The temporary import status no longer covers panel controls.

## Interrupted writes

- The earlier 85-step verification run passed in 1,347 seconds with 265 passing unit and service tests. Reproduced a separate same-window issue with a simulated connection loss after the server accepted the fourth checkpoint. Opening a fresh window recovered all 12 checkpoints. Retry in the original window incorrectly offered Combine edits for the already saved work.
- For an interrupted save the studio remembers the expected state until it receives a confirmation. Retry checks the full current project and version list, then loads a new checkpoint to check its exact data under the same revision. This is local to the studio. Disk revision checks stay in force.
- A six-version transfer now retries in the originating window and exports all original sounds and source. Four unit tests exercise missing and mismatched data, new history, edited checkpoints with the same name and a changing revision. The browser test simulates failures before and after first creation, a game switch, a named checkpoint, a subsequent local edit and another writer. A successful write was never repeated, and the second writer’s version stayed on disk for review.

## Import progress and editor drafts

- History transfers show the number of versions written to the project folder. Tested an interrupted import of 32 versions with three sounds each in an isolated browser profile. Stopped after the fourth checkpoint and reopened in a fresh profile. The rest saved in about 14 seconds. A new full backup matched the source and all three sounds, with one project in the library.
- Tool workshop → Plan an editor → Describe an editor accepts a request for any of the seven editor types or lets Codex choose. Review context previews the instructions, filtered project summary and one selected draft on revision. No program or media attachment is needed. The server and studio check the data before opening the editor. Refinement stays in plan undo history. Saving a plan is separate from applying it to a game.
- Five new tests cover editor request boundaries, malformed output, primitive shapes, draft identity and round trips for all seven types. A browser test at desktop and phone sizes recovered an unsent brief, verified request filtering, rejected an invalid response, stopped a pending request, revised a table with a switch, tested undo and redo, reloaded the draft and saved it. Disk contents stayed identical until Save plan.

- Verified the previous release gate at 87 of 87 in 1,325 seconds, with all 269 unit and service tests passing. With the existing Codex ChatGPT login and no API key, the real editor planner chose a 3D layout from a synthetic harbor concept. A second request added another lantern. Undid and restored it, saved and assigned actions, applied one game in one temporary project, then tried the pier first (0), both lanterns (3, 6), and the pier (10/10) in an offline export. The game skill client won the same scene using Space.

## Legible labels in games and tools

- The new caption command measures words on the host and wraps them into one to six lines. The player limits width, text length and work per frame. Added tests for emoji, scripts without spaces, overflow, caching and stale source compatibility. A pixel check showed three lines within the expected bounds in the studio and offline.
- New canvas games and local layouts use captions. Left additional room around new 3D layouts with a starting zoom of 100%. Confirmed the original source hashes still match older saved stories and games. Replayed the real editor’s layout and actions with the revised player. The label “Golden Festival Lantern” and the longer ending both fit, and both live and offline action tests still win.

- During the caption check I found a JavaScript escape in generated story source that treated a lowercase s as whitespace. The corrected literal preserved the displayed sentences in both the English and Japanese dense-story samples with all six choices visible. Reran the story editor with the rebuilt runtime.

## Template-specific level design

- Project tools and Tool workshop now open a puzzle board, platform designer, 2D flight route or 3D flight path for the current template. Saved levels go into the game, its version history, design facts, backups and offline players. A project with a generated game still shows its own game tools. The user must confirm releasing an active storyboard route before applying a replacement. The app retains the captures and notes.
- A session draft can contain a work-in-progress light puzzle. Show solution steps through a shortest solution. The preview and apply actions reject impossible and already cleared starts. Independent exhaustive enumeration matched 66,064 boards across sizes 2 to 4. Seeded tests also exercise 5 × 5 boards.
- The flight and platform graphs support dragging, keyboard nudges, numeric input, grouping a drag into one undo, inserting, reordering, deleting and aligning points. Design links notice moved targets without a change in count. A change in size can park a design until that size is restored. Applying a generated level keeps the earlier design in history.
- Eight model tests and four browser flows exercised draft recovery, undo and redo, preview, review, history, search and the standalone exports. The platformer and puzzle also restored a generated level. Two offline players per game were exercised, both the workspace file and the user export. The independent game-testing client completed the light puzzle at 16/16 and the three courses at 3/3. Inspected the ending screenshots for all four. Phone review actions stack at 320 pixels wide.

- A second writer changed a puzzle from a generated 3×3 to 5×5 while a previously saved 4×4 was being edited. The next review required acknowledgment, reset that choice after backing out, and kept both 4×4 designs plus the other writer's changes in the same project. Tested the largest designs in a 320-pixel viewport. All 30 points remained editable. Horizontal scroll padding leaves a 15-pixel margin for keyboard focus on the last point.

## Repairing an unsolvable light puzzle

- Find a fix proposes a nearby nonempty pattern. It tries changes to individual starting lights, without treating them as player moves. The first preview favors retaining painted lights. The user can step through all minimal options or keep the original. Use in draft is one undoable operation. Leaving during a preview retains the original pattern.
- Tests cover the parity classes for every supported size. A separate exhaustive check compared every 4×4 pattern to a table generated by enumerating all button press combinations. Of 65,536 starts, 4,096 were already solvable, 49,144 needed one edit and 12,296 needed two. All 213,004 minimal suggestions matched, including their move counts. Empty boards remain drafts.
- The browser tests exercised one- and two-light repairs, changing the proposal, cancel, draft acceptance, undo and redo, and a page reload while previewing. After a solution finishes, the guide now confirms the end of the sequence.

## Local package checks

- Tested 66 views across six widths with no page or stage overflow. The idea canvas remains pannable. Verified the 22-screen read-only studio tour at six widths, including enlargement, keyboard navigation, decoding and no network requests.
- Thirteen selected Edge suites passed. The portable transfer of a previously generated custom tool kept two historical versions and a recorded check. The exported game paid 16 coins per sale and finished at 32/24. The older Twilight Studio archive reopened both games and its custom tool.
- Packed the studio and the tour separately from the source. The source snapshot uses an explicit list of app files, setup notes and license notices. It excludes user projects, logs, live request traces, installed packages, environment files other than the blank example, and generated players. Verified each extracted file by SHA-256. On Windows the dependency lock installed in a clean project folder with spaces. A first launch rebuilt the missing app and loaded the local page with access to the user's workspaces disabled.
- From a disconnected browser, opened the tour from the extracted portable package, used its studio link, started a blank project, used the puzzle template, repaired a design, stepped through the solution, won, applied the game, reloaded it and read a full backup with two previous versions.

- Repeated the extracted walkthrough on Edge. With touch emulation at 390 px and 2× device scale, selected the second repair to a 5×5 pattern, stepped through the 11-move solution, tapped the same cells in preview, won and reopened the saved board. These checks exercised desktop browsers with a simulated mobile viewport.

## Startup and help

- Moved search, help, work in progress, player setup and merge review out of the startup bundle. The first Suspense trial delayed the first help dialog by about 300 ms. The studio now opens a cancellable native dialog and shows each panel as soon as its module arrives. Cached panels open directly. Neither the original build warning threshold nor the local login flow changed.
- Compared nine pairs of fresh pages in alternating order. Startup JavaScript and CSS dropped from 858,014 to 773,710 bytes. The library appeared after a median 232 ms, previously 240 ms. The first guide opening took 85.6 ms, previously 47 ms. Reopening the guide took 9.9 ms. Timings are local observations with other checks running. Both bundle warnings cleared.
- A delayed response after Escape kept the guide closed and restored the trigger's focus. A missing search file offered a project backup and returned to the current game. Other dialogs still opened. Regression coverage checks that these panels are not requested on initial load.
- The packaged walkthrough found template instructions were invisible to Help search. The index now expands groups of instructions and shortcuts, keeps inline formatting in place and matches action names. Verified the direct link to each designer by name and to Puzzle designer by searching for Find a fix. The saved design reopened without modifying the project.

## Packaging and project isolation

- Reopened three unfinished drafts in one disconnected tab after switching projects and reloading. The crop table retained a price of 8, the puzzle kept a single light on a 4×4 board, and the first ring in a 3D route retained an offset of 31. Only the market exposed its generated festival calculator. Pinning the calculator and hiding the route persisted. The project briefs suggested different styles for a coastal flight and a night sky, and the chosen orchard theme stayed with the market. Windward remained an optional fourth card.
- Tested the reverse transfer from a portable game to an installation built from the source ZIP. A full backup included the custom editor, a recorded check, an original frame and its annotation, and two checkpoints. The test used accented and Japanese text in the project, storyboard, version label and folder. Closing the server and opening the project in a fresh browser retained the frame and checks. Changing the payout from 12 to 16 created a third checkpoint. Two labels pointed to the same saved state, so three checkpoints used two snapshot files.
- The fresh browser exposed a layout shift. The search button depended on styles from the on-demand dialog. First use moved it 14 px sideways and 12 px down and changed its height from 24 to 36 px. Moved the permanent button styles to the shell. The new search regression test first reproduced the issue, then passed with stable bounds at 1440 px and usable expanded and collapsed buttons at 1024 px. The dialog and its private styles still load on request.
- Measured the toolbar and sidebar at 13 viewport sizes, including collapsed and phone layouts. In 22 configurations, loading 16 optional style sheets in forward and reverse order caused no changes in 2,452 comparisons and no page overflow. Repeated the same test on the build extracted from the final source package.

- The last working-folder rebuild matched the freshly installed source across 69 indexed files, the standalone studio and both players. The Windows launcher passed its installation check. The extracted launcher's status endpoint reported Codex available using the existing ChatGPT sign-in with API keys empty and project access off. No prompt was sent during the status check.
- Repeated the extracted tour, desktop walkthrough, 390 px touch puzzle and three personalized workspaces without network access in both Chrome and Edge. The installed edition also passed the reverse transfer after the sidebar fix. Eight Edge suites rechecked the level designers, missing editor recovery, keyboard focus, contextual Help, merge review, work in progress, player setup and project search.
- Reran the initial page measurements on the two packages. The permanent button styles added 876 bytes to the first page. The final initial JavaScript and CSS totaled 774,586 bytes, 9.7% below the pre-split 858,014 bytes. Across nine alternating pairs the first Help opening was 89 ms before the button fix and 90.6 ms after, measured with other suites running. The earlier build loaded Help up front and opened it in 47 ms.
- Compared the extracted files and the compressed entries of the two delivered ZIPs to the SHA-256 manifests. All 513 source files and four portable files matched. No fixture projects, saved login data, local profile paths, dependency installations or test results were included.

- The final 513-file source snapshot passed npm run verify in 1,517 seconds. All 90 steps passed, including 292 unit and service tests with zero skipped, four runtime checks and 78 browser and studio suites. The installed working folder also passed all 292 tests and the launcher check. The verification report, UTF-8 release log, SHA-256 records and both packages are local. Removed the disposable package installs, fixture workspaces and redundant staging archives after verification. The user's library still has one unchanged Windward project.

## New project redesign · December 16, 2026

- Replaced the creation form and Starting game choice with I have an idea, Help me find an idea and Give me a blank workspace. Manual and blank creation are local. A draft lasts in the current tab, independent of the project library. The design interview remains available through Studio settings.
- Added a planning endpoint for three pitches or a revisable proposal. It receives the new idea and selected preferences, plus the previous proposal and notes when revising. The result contains no executable game. Review the proposed notes, first task and starting data before creating. The seven existing editor types are available for plans.
- Store selected plans in the project, expose them through Project tools, link design document sections to canvas notes and the first task to the core loop. Prepare first prototype fills a game brief, attaches the task and selects the plans for review. Creating a project never triggers a build.
- Exercised real signed-in Codex discovery, development and revision in an isolated browser. The Moonmint Caravan gained Sky Mint in the herb data. Replayed the same replies after the final UI changes and verified both editor selections and the first task in the game brief.
- Passed the production and offline builds, launcher check, 298 unit and service tests, and focused browser coverage for creation, workspaces, concept builds, editors, UI, help and portable use. Chrome and Edge covered all three paths, cancellation, an invalid response, backtracking, undo, reload and duplicate name handling with a temporary library. Verified desktop and phone widths. This was a focused run, separate from the earlier release checks.
- New archives are in test-results/verify/onboarding-package. Read back all 521 source entries and four portable entries and verified the names and SHA-256 hashes.

## Codex model and reasoning effort · December 16, 2026

- The studio reads the signed-in CLI’s model list and configured defaults. Only model names, supported effort levels and defaults reach the page. The provider and login are unchanged.
- Added controls in Codex connection, New Project, game and tool briefs, with a settings shortcut in chat. Changes apply to future Codex requests across projects on this browser origin. Automatic mode retains the previous task choices. Explicit selections override them and are validated server-side. Each background job keeps its selection through all passes.
- Verified the configured default with a read-only thread. A live request in a disposable browser successfully switched to GPT-6.2-Sol at Medium, produced three lantern puzzle pitches and used no project folders. Restored defaults there. No global configuration changes.
- Passed 302 unit and service tests, production and portable builds, launcher readiness and the model settings walkthrough in Chrome and Edge. Covered reload, unsupported choices, multiple tabs, 390px width, request preview, background work and reset. Checked all 527 source ZIP entries against SHA-256 hashes in test-results/verify/model-settings.

## Feature review · Milestone 1 · December 16, 2026

- Overview is available from the sidebar. Saving a feature or posting feedback makes it the opening page for that project. The guided example is 3D flight boost. A first production task can seed the guide for other games. Blank projects can define their own player action.
- Each thread keeps its original checks and build context, replies, recorded developer responses, manual verification and owner decisions. Search, version restore, backups and concurrent changes account for review records. The queue exports selected requests and can prefill the existing game editor for concepts and custom games. Live batch execution remains a later milestone.
- All 306 unit and service tests passed. The review browser test used a disposable library to prove restart, selection, actual Tailwind settings, return from playtest, resolution, reopening, search, restore and a separate Recruitment concept. No live Codex request or user game edit was needed. Also passed the search, help, keyboard, history, merge, workspaces, portable and onboarding browser suites.
