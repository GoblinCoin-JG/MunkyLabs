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
