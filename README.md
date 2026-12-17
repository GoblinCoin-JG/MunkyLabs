# MunkyLabs

MunkyLabs is a browser-based studio for designing and prototyping original web games. Windward is an optional demo that follows a glider courier between floating islands.

## Start the studio

On Windows, double-click **Launch MunkyLabs.cmd**. On other desktops, run `npm run studio` in the project folder. The first run on a fresh checkout requires Node.js 22.18 or newer and `npm ci`. The launcher checks installed packages and verifies the compiled page, editors, styles and fonts. If a file is missing, changed or out of date, it rebuilds the studio before opening [localhost](http://localhost:3000). Keep the terminal open while working. It uses your existing Codex ChatGPT sign-in and falls back to local tools if you’re signed out. It never switches to API billing. Use `npm run studio -- --check` to check the installation and build without starting a server.

For a portable copy, open **offline/MunkyLabs.html** in a recent desktop browser. It includes the studio, sample art and players. If your browser restricts local files, serve the offline folder with `python3 -m http.server 4179 --directory offline --bind 127.0.0.1` and open [MunkyLabs.html](http://127.0.0.1:4179/MunkyLabs.html). The portable studio uses browser storage and local commands. Use the server edition for live Codex.

Press **?** or open **Help & shortcuts** for the current area. Search for an instruction, a tool name or a field label. For example, “sale price” can take you straight to a game’s crop table. Use **Ctrl+K** or **⌘K** to search the contents of the project.

Use **Skip to workspace** at the start of the keyboard tab order to move past the sidebar. In a Codex menu, use the up and down arrows to choose an action and Enter to select it. Escape closes the open menu or dialog. On a narrow screen, a second Escape closes the side panel. While the menu or chat covers the workspace, the canvas ignores its shortcuts.

### Review a feature

Open **Overview** from the sidebar in an existing project. Each project can track one featured mechanic. Saving its guide or posting its first request makes Overview the opening page for that project. Your canvas and tools remain available.

1. Open **Feature guide** to describe what a player does and write a check per line. A project with a production plan starts with the first task. For a playable example, the optional Windward project has a **Flight boost** guide linked to Flight lab.
2. Choose **Leave feedback**. The original description, checks and current game settings stay with the thread. Save a reply or acknowledge the request. Your comments stay local.
3. Select the requests you want in **Codex queue**. Review the brief, copy or download it, and mark the work in progress. For a concept or custom game, **Prepare game edit** can open a brief that fits the editor when there is no pending preview. You still decide whether to submit it.
4. After a change, open the request in **Feedback**. Choose **Record response**, describe the actual change or paste the developer's report, add verification steps and choose **Mark ready for review**. Recording a response never edits game files.
5. Compare the reported settings with the response. **Play current build** opens the game. Return to the request, check the steps and record the manual result. Resolve it or write a reply and choose **Request changes**. You can reopen resolved requests with a reason.

Use **Find in project** to search the guide, reports and replies. Project backups include the review history. Restoring an older game version keeps the current discussion. Before the first build you can review plans, but playtest results require a playable game.

### Make your first playable scene

1. Choose **New project**. **I have an idea** accepts a rough description. **Help me find an idea** offers three pitches based on optional preferences, with local suggestions available offline. **Give me a blank workspace** needs only an optional name. Windward remains a separate, optional demo.
2. With a connection, choose **Develop with Codex** to turn a brief into a workspace. Review the canvas notes, design doc, art direction, first task, and starting data for one or two game-specific editors. Request revisions or deselect editors before choosing **Create project**. Closing the dialog leaves one resumable idea in this tab. Creating a blank project preserves it. You can also create directly from your brief without contacting a model.
3. In a planned workspace, open an editor from **Project tools**. **Prepare first prototype** in chat opens an editable game brief with your planned task and editors selected. Review what to include before sending. Creating a project never starts a game build. The design interview is available in **Studio settings**. Use **Read more** for a long note, including a locked one. Double-click an unlocked note to edit it. Drop or paste a picture onto the canvas, then select it to discuss it or add it to the storyboard. In **Art direction**, compare references and set a cover. Studio settings can sample its colors.
4. Open **Build game**. Choose **2D**, **3D** or **Let Codex choose**. Try “Use the mouse to plant and harvest herbs. Give me an editable table of plants, growing times and prices.” Select **Generate preview**. For a local start, open **Choose a playable template** to try the built-in games, change the goal or board size and shuffle the scenery. **Use this template** starts the game in the current project. You can also play a layout or canvas story locally.
5. Select **Start game** and try the controls. **Focus preview** keeps the player and settings in view. Exit focus or press Escape to return without restarting. Review **What changed** and any effects on tools or design decisions. **Apply to game** keeps the game in this project and saves the previous state in history. **Discard** leaves the saved game intact.
6. When you apply a draft, settings or proposed game data, or save a change to a game’s artwork, models or sounds, the studio tests the first frames in an isolated local player. You can cancel before saving. On failure, go back to the preview or prepare a correction. This short startup check cannot test every control, path or outcome.
7. Return to **Current game** to make another change, or discuss it in chat and choose **Preview edit**. Switch between **Saved version** and **Draft** to play each from the start. **Playtest** and **Export → Playable game** use the saved version.

Use **Ctrl / ⌘ K** to find a tool, object, row, section, mission beat or check in this project. Press **?** to open Help & shortcuts. On the idea canvas use V to select, H to pan, D to draw, N to add a note and 0 to fit the board.

### Play a layout without writing code

1. In a blank project, open **Build game** and choose **2D layout** or **3D layout**. Name roles for the objects, arrange them and choose **Save and add actions**. **Keep for later** lets you resume the unfinished plan here or in **Tool workshop** in the same tab. Try a fruit role for two apples and a market role for a stall.
2. To reopen a saved plan, choose **Play layout** in **Tool workshop** or select the plan under **Play a layout** in **Build game**. Pick the fruit role and choose **Collect**. For the market, set **Visit** and choose fruit under **Requires**. This makes the player collect both apples before visiting the stall. Choose how many points each earns. The preview runs locally.
3. **Collect** removes an object. **Visit** leaves it in place. Both award points once. **Inspect** shows a message. **Reset** clears the player’s progress for this run. **Scenery** has no action. To win, complete all scoring objects. A prerequisite needs a role with at least one scoring object and cannot lead back to itself.
4. Tap an object or cycle with the left and right arrows and press Space. Up and down orbit the 3D scene. A tap uses the visible frame, including the object's current rotation and position. An image uses its whole rectangle. A closer 3D surface or a higher layer can block the object behind it.
5. **Review game** prepares the current project's first playable draft. **Apply to game** installs your layout, **Object actions** and **Scene style**. Other plans stay in the workshop. Reopen the actions to change requirements or points, or select an object name to jump to the layout. Use scene style to change the sky, guidance and ending. The game supports saving progress and offline play.

You can ask Codex for further changes. The specialized role editor relies on the original interaction code. After custom code changes, the underlying actions remain editable as a table if the game keeps that data.

### Play a story on the idea canvas

Open **Idea canvas → Canvas paths**. Choose an opening card. Use **Connect to card** for an existing idea or **Add scene** to create a new linked note. An arrow gives the player a choice. Open the choice to edit its label, require an earlier visit or place a numbered marker. Clear **Use this choice** to keep a decorative connector on the board. A card with no outgoing choices is an ending.

**Play path** lets you follow the choices. **Back one** also undoes visits. For example, link a pier to the ticket office and back to the pier. Add a ferry to another island, with **Visit first** set to the ticket office. The ferry becomes available after you return. Open **Routes to endings** to see the shortest route found for each ending. The route search stops after 4,096 combinations of scenes and required visits.

**Save path** saves the notes and arrows in the project without changing the game. Before a project has a game, **Preview as game** builds an editable story locally. This copies the connected cards into two data editors, **Story scenes** and **Story choices**. The local builder accepts up to 23 scenes, 64 choices with six per scene, and eight distinct images or sketches. It uses the first 48 characters of a title and 180 of narration. Long lines may be shortened on screen. It tests the shortest route found to each reachable ending up to 40 choices. When you apply, you can save those routes in Playtest checks. Keep the same scene keys when editing scene names.

In **Story scenes**, follow a choice, change the narration, illustration or tint, and select a new opening scene. In **Story choices**, add a destination, reorder choices, or select a choice and place its marker on the picture. **Test route** turns the path into editable playtest inputs. When you have a proposed change, run the same route against both versions. **All rows** opens the underlying table. Scene keys must be unique and every destination and prerequisite needs a scene. Review unreachable scenes and overlapping markers before applying.

For a game built this way, change the canvas, save the path and choose **Preview path update** to compare it with the saved game. Applying refreshes the game in place. You can replace the unchanged generated route checks. Edited or independent checks stay in place. When the game has separate edits or uses other source, **Prepare game brief** puts the route into an editable request for the current game. Review it before sending. No request runs when you open a brief.

### Plan work from the design document

Open **Design doc → Production** to keep a plan for one project. Use the suggested first task, add your own or choose **Plan a task** on a design decision or canvas card. State what you’ll be able to see or play when the task is done. Link decisions, canvas cards, storyboard beats, editors, tools or saved checks. Use prerequisites to describe what comes first. The next task favors work in progress with no unfinished prerequisites.

**Plan with Codex** prepares a message. Review it and send to request up to six proposed tasks. Select **Review tasks** to choose which ones to keep. A dependent task includes its prerequisites. A batch saves one checkpoint. Even in Autonomous mode a task proposal waits for your review. The suggestion itself never runs a game edit.

**Run linked checks** replays checks linked from tasks or design decisions. Record the results to keep a summary. Changes to a game or check can make a result outdated. Warnings stay visible on finished tasks. Select **Needs attention** to find missing links and checks that have no current pass. **Discuss** and **Prepare game brief** include text from linked items, which you can edit before sending.

When you start from **Prepare game brief**, the draft stays linked to that task through reloads. Use **Test task checks** to compare just that task’s playtests, then **Use results in review**. Choose **Record results with game** to keep the proposed results. **On apply** lets you change the task status. Both choices reset if you change the draft or reopen it. Applying saves the revision and any choices together with a single recovery point. Rewriting a task or its checks breaks the link so an earlier draft can’t update it.

Your plan is part of the workspace, backups, search and Markdown export. It can hold 80 tasks, each with up to eight linked items and eight prerequisites.

### Design a template level

If you started with a built-in template, open its designer in **Project tools** or choose **Tool workshop → Design level**. The editor follows the type of game. It works offline.

- In **Puzzle designer**, paint the starting lights on a 2 × 2 to 5 × 5 board. **Make moves** also switches the neighboring lights. **Show solution** and **Next move** walk through a shortest solution. If the pattern is impossible, **Find a fix** previews changes to the fewest starting lights. Compare the outlined changes. **Use in draft** keeps a suggestion as one undoable edit. You need a solvable board with some lights on to apply it.
- In **Platform designer**, drag each landing to set its height and type the platform width. Check the jumps with the game's speed and gravity.
- In **Flight path**, move and reorder the targets. A 3D flight has separate altitude and left/right views. Select a point and use the arrow keys to nudge it. Hold Shift for larger steps.

Use **Review level** to try a draft. The preview uses your new layout even if a storyboard route is active. To use the level in the saved game, confirm turning off that route. The captures and notes stay in the storyboard. **Apply to game** saves a checkpoint and changes just this project. Drafts can be reopened under **Work in progress** in the same tab. Ctrl+Z and Ctrl+Y step through changes while you edit.

A different board size or target count can make the game show a generated level. The original design stays available under **Edit saved design**. To replace it with a generated level, choose **Use generated level**, review and apply. To return to an earlier design after applying, use **Project history**.

### Get tools that fit the game

**Tool workshop** suggests editors based on your project. Ask for “a tile brush for the garden”, “a draggable delivery route” or “a 3D layout for the market stalls”. Apply the resulting game preview. Open its editors in **Project tools** to change fields, reorder rows, paint a board or arrange objects. Test the changes, review their effects and apply them. Editing supported game data works locally.

To decide what a game should expose before requesting any code, choose **Tool workshop → Plan an editor**. Start with an item table, rules, tile map, route, behavior graph, 2D layout or 3D layout. Name the editor, describe how it should affect play and try the starting values. Change the fields, roles, events or tile types to match your idea. **Keep for later** leaves the unfinished plan in this tab. **Save plan** includes it in project history, backups and the design document.

With Codex connected, choose **Plan an editor → Describe an editor**. Ask for the controls you want or select **Suggest from my project**. Pick a type or let Codex choose. For example, try “A tide calendar with morning and evening heights for each day. Mark the days the ferry can run.” Choose **Review context** before **Draft editor**. This request includes the instructions and a project summary. No source or media files are attached. Try the controls and edit the data in the normal workshop.

**Refine with Codex** includes the current unsaved plan in the next request. Its type, name and description stay in place. Check the proposed fields and starting values. You can undo and redo a revision before leaving the editor. **Work in progress** recovers an unfinished plan or the unsent first brief on reload in the same tab, when browser storage is available. Adding a plan to a game takes a separate review. In the portable studio you can design all seven types by hand.

If your values are already in a spreadsheet, choose **Plan an editor → From spreadsheet**. Paste a range or open a UTF-8 CSV or TSV. Check the inferred types before creating the plan. You can turn a column into a choice list. Tables support up to 12 columns and 64 rows. Use **Spreadsheet** inside an existing item table or route to export the draft, append, replace or match rows by a unique value. Review highlighted changes and choose **Use in draft**. Undo and playtest work before saving. A .munky.csv file preserves protected text when reopened in MunkyLabs. Formulas are treated as text.

Choose **Use in game brief**. You can include several plans in one request. **Review context** shows the selected data. Applying the preview moves matching plans into Project tools. If you updated a plan while Codex worked, your newer plan stays in the workshop. The studio installs the supplied values and structure. Test how the generated game uses them. A game can have six editors and up to 32,000 characters of editor data. Add imported images and models after connecting a layout.

Next to **Project tools**, select **Arrange project tools**. Pin and reorder favorites or hide shortcuts. The layout saves with this project. Hidden tools are available in the workshop and through project search. Tool workshop shows what each custom tool edits and reads, including connections that need attention. Open an editor from a saved tool or use **Connected tools** inside an editor to go the other way. Tools read the saved version of the data.

For a game with phases or changing characters, ask for “an editable behavior graph for the bakery. Start with baking, open the shop after four seconds or at the bell, and close when the buns sell out. Let me set the price in each state.” The game supplies the events and decides how to use each state. The editor lets you change the starting state, timers, event destinations, colors and game-specific values. **Try behavior** tests just the transitions. Send an event or advance time to follow a path. Then try it in the game. In **Playtest checks**, choose **Behavior state** to check where a sequence finishes. Removing a state flags saved checks that need a new destination.

Open **Balance values** on a table or route. Choose a numeric column and select the rows you want to change. You can filter by a category, a switch or a search term. Compare the current and proposed values, then update your draft to try them. **Progression** spreads values evenly from the first selected row to the last. The chart reports values rounded to a step or limited to the allowed range. One undo restores all the affected rows. In the review, **Playtest checks** can compare saved and proposed data before you apply.

In a tile editor, choose **Plan a map**. Design a maze, island chain or scatter using two tile types from the game. Other tiles stay in place. Set the walkable tiles and select the start and end. The route display marks isolated areas with a cross. **Connect route** shows a possible four-direction path that repaints the fewest barriers. Update the map draft to keep the change or cancel to leave the board alone. One undo reverses the whole map edit.

For a game that starts at A and uses the arrow keys, choose **Try the route in the game**. Adjust how long each move takes or hold keys along straight sections. Prepare a playtest, choose what to check, and run both versions. You can save this sequence independently of the map. A geometric route cannot account for your game's timing, inventory or special movement rules.

For a 2D game, ask for “a 2D object layout with layers for scenery, platforms and rewards. Use those positions for collisions and collection.” In the layout, drag to move, use the square to resize and turn the circle to rotate. Hold Shift for a straight move, proportional resize or 15° turns. Arrow keys nudge the selected object. Under **Appearance**, choose a simple shape or any image assigned to the game. **Layers** can protect a backdrop against accidental movement for this editing session. Use **Select several** to move, align, space or duplicate a group. Layer order controls drawing. A Director capture links back to a placed object even after a reorder. Collision rules depend on how the game uses the layout.

For motion in either layout, select an object and choose **Animate object**. Pick **Slide**, **Bob**, **Spin** or **Circuit**. Drag a numbered point, set the travel time and choose how the speed changes. In 3D, drag across the ground plane and set the height with **Height Y**. Try **Play once**, **Repeat** or **Back and forth**. **To start** adds a return segment. Scrub the timeline, then choose **Use motion** and **Test in game**. The layout shows each object at rest. Moving the object moves the whole path, with each point limited to the layout bounds. Use **Edit motion** to update or remove it.

Each path can have up to 16 points. Times are in seconds, with an optional initial delay. Turns use degrees relative to the resting angle. The game and its layout drawing commands receive the same current positions and rotations on each frame. If game logic copied a starting position only once, ask Codex to follow the moving object during play. Check positions with a recorded playtest or **Compare measurements**. Paths move entire objects, including placed models and animated sprites.

In a 3D layout, open **Arrange objects**. Select a group by name, role or shape. Move, rotate, resize or tint it together. A line or grid starts with the original group. A ring or scatter keeps the original at the center and adds copies around it. Each copy has its own ID. The same seed gives the same scatter, so you can vary tint and rotation without moving the objects. Inspect spacing in **Top view**, then **Update layout draft**. A single undo reverses the whole operation. Play before applying to check how your rules use the new objects.

Choose **Find tool ideas** to explore visual tools for your actual tables, maps and rules. **Ask Codex for ideas** can also study the game source and suggest making a hardcoded mechanic editable. Open a suggestion’s brief or save it to the idea canvas. You can reopen the note later with its data connections intact. Neither operation starts generation.

In chat, name the item and value you want to change. Try “Make mint sell for 9 coins and grow in summer.” One chat request can cover several editors, such as “Set mint to 6 coins, double festival earnings and move the barn to X 24.” **Review values** opens a combined change list and a test player. Only **Apply to game** changes the saved data. Asking for a custom interface instead gives you **Open tool brief**. Check the request and selected data before choosing **Generate**.

For a dedicated interface, use **Design visual tool** in an editor or **Tool workshop → New custom tool**. Choose the data you want to edit. Under **Additional game data**, include other values needed for calculations. Extra inputs start read-only. Turn on **Allow edits** for each additional editor you want to change. A tool can then change several parts of the game together. The studio checks every value before showing the combined result. Review all changes, play the game with the proposed values and apply them in one version. For example, select crop prices, include the festival rules and ask for “a chart of earnings for each crop over 30 days including festival bonuses. Let me change the prices.” Codex receives a read-only copy of the current game source to reference its calculations. Check any assumptions in a simulation against real play. The saved tool reads the latest values each time you open it. If it was built using older code or settings, **Prepare a tool update** starts a brief to review its calculations. You review its changes before they reach the game. If a required editor changes shape or disappears, the tool can display its stored copy while you reconnect it. **Connect controls** pairs compatible numeric settings. **Try example** runs an independent local tool.

In **Design doc**, link sections to game data or canvas items. Approve or lock a decision to monitor linked values. Review flagged changes before acknowledging them. The studio updates the values and leaves your written decisions intact. Use **Design review** for follow-up questions or request feedback from Codex. Choose which proposed sections to save. You can also export the document as Markdown.

Use **Design doc → World** to keep track of people, places and their relationships. Connect notes to specific game entries, artwork and storyboard beats. When a link goes missing, reconnect it to the new entry. Search across your project with **Ctrl+K** or **⌘K**.

**Trace connections** in the World guide shows a shortest path between connected subjects. In a game data editor, choose **Trace saved connections** to start from that editor. Filter by subject type or arrow direction and turn off author relationships to see only links the studio derives. A sale price might connect to a balance experiment, its saved playtest, a locked decision and a production task. Open the destination, select any step to inspect it, or choose **Discuss path in Codex** to prepare a message. This view uses saved data. Test the game to confirm how a change affects play.

### Personalize a studio

A new project suggests a style from its name and brief. Choose a thumbnail to set the scenery, colors and type together, or set them individually. **Studio settings** lets you change this later. A custom cover takes priority. Uncheck **Use project cover** to see the built-in scenery without removing your picture.

Use **Set picture focus** to keep a subject in view when the sidebar, library or title screen crops an image. Tap the picture or use the arrow keys. Hold Shift for larger steps. Home centers it again. In **Export → Player setup**, **Use studio art** copies the current cover or renders your selected scenery as a PNG. Set the player’s focus separately for different screen shapes. Later studio changes leave that saved title image intact.

### Try a palette in the game

In **Art direction → Game palette**, start from the game's existing colors, a canvas palette or **Use in game palette** on a reference image. Edit five color roles, swap them or enter a hex color. The sample scene shows the text contrast on both background and surface. **Save game palette** adds your art direction to the design document and future briefs. This leaves your studio theme and game intact.

Use **Map to game** to replace editable colors in a table, route, scene or set of rules. Choose which colors to keep and which to replace. You can split matching colors to give individual items different roles. Test the result, then apply to one editor at a time. Starter games expose their sky and accent instead. If your game draws other colors directly in its code, **Prepare palette request** opens a game brief asking Codex to make them editable.

### Bring in your own media

Open **Art direction → Model and sound library** to collect models and clips before the first playable scene. In **Models & sound**, select **Choose from this project** to search the library or the other games and tools in this project. Preview a file, then choose a free key or replace a specific key. A replacement keeps the existing key and takes the new file’s title and settings. Each use is independent. A library edit or removal leaves the game intact. The workspace stores identical asset files once and lists other names in **Project files**. The library has the same model and audio limits as one game.

In the game or tool brief, choose **Game art**, **Tool art** or **Models & sound**. Give the assets clear names and refer to the displayed keys in the brief. For example, “Use art1 for the gardener and play sound1 when a plant is ready.” Search project images by title, game or tool. **Replace** can change an existing image without generating code. Removing a saved key requires a preview. **Enable game audio** turns on sound for play.

In **Game art** or **Tool art**, choose **Animate** on an image with equally spaced frames. Set columns and rows to match the artwork. Choose a first and last frame, a name and a speed from 1 to 60 frames per second. **Loop** repeats, **Bounce** plays forward and back, and **Play once** holds the last frame. The first clip is the default. Use **Make default** to change it. Set the same first and last frame for a still pose. A sheet supports 2–256 cells, at most 32 per side and up to eight clips. The lossless PNG option is useful for pixel art. Choose it before uploading.

Select **Use animation**, then **Save artwork** or **Use in next preview**. Existing sprites automatically play the default clip. In a 2D layout select **Animation** for individual layers and **Hide handles** to preview. **Fit image ratio** uses a single frame. For changes during play, ask Codex “Play the Wave clip on art1 from the start when a visitor arrives, and Idle when they leave.” The brief includes the sheet dimensions and clip definitions. Reusing an animated image copies its clips. When replacing an image, check that the new grid and any clip names used in the source still match.

| Per game or tool | Supported media |
| --- | --- |
| 8 images | PNG, JPEG or WebP from your device or project. The studio resizes to at most 1,536 pixels on the longest side, with 10 million encoded characters in total. |
| 4 models | Static OBJ or binary GLB geometry, up to 20,000 vertices and 16,000 triangles each. Imports use a single tint and omit textures, rigs and animation tracks. |
| 6 sounds | Browser-decodable WAV, MP3 or Ogg, up to 30 seconds each and 90 seconds in total. Stored as mono WAV at 24 kHz. |

### Test alternatives and direct changes

- In **Current game**, **Stop** returns a running custom preview to its start screen without closing the editor. **Back** returns to your previous workspace. Starting from **Playtest** lets you try the saved game and return to the editor you left.
- When you leave tuned settings or unapplied edits from a visual tool, **Resume adjustments** can recover them in the same tab for the matching version. Playtest starts with saved values until you explicitly resume. Making new adjustments replaces the previous set. Browser storage limits can prevent recovery.
- **Generation** defaults to this tab. Keep it open while Codex works. You can switch projects and return through **View generation**. Completed previews can recover on reload in this tab. Larger drafts, including their artwork, models and sounds, use temporary browser storage for up to seven days. Wait for the recovery message to clear before reloading. A storage warning means you need to apply the draft to keep it. Reloading does not repeat a request or reattach a reference.
- With the local Codex server, optional background runs continue after you close the tab. Leave the server running and return in the same browser. Choose one build or up to two additional source reviews for controls and polish. After an interruption you can resume unfinished passes explicitly. Drafts expire after seven days. Every pass uses a separate request and needs your review.
- With a saved custom game, **Compare different ideas** generates two or three alternatives from the same starting point, one request at a time. Save or discard pending edits first. **Comparison lab** sends the same inputs to two versions, including earlier games from history. Keep favorites and combine compatible settings or data with the right-hand version. Review the result before applying.
- In **Comparison lab → Explore gameplay feel**, try nearby values locally or describe how the game should respond and select **Suggest settings**. For example, “Give me less lift at first and a longer glide after I release the key.” Codex can propose up to three combinations of existing controls, switches and rules. Compare them using the same inputs, adjust data with **Tune and combine settings**, or keep a named version in history. **Prepare control request** adds a request to the game brief for mechanics that need new controls. Generating code is a separate action.
- After **Run both**, use **Compare visuals** to see where the two games look different even when the score matches. Slide the divider or highlight changed pixels in pink. Select a region and jump to the first visible change. Choose a frame to annotate and save it with the findings to Storyboard. The comparison uses local 480 × 270 snapshots taken after matching actions. Compression, animation and small timing differences can affect the results.
- Open **Playtest checks → Play with Codex** to let Codex respond to the game as it changes. Choose a goal such as finishing, reaching a score or entering a behavior state. Set a limit of one to five requests, then start. Each request uses your connected account and shares your instructions, previous inputs, score, target, win, hint, measurements and active behavior states. Source files and player saves stay local. **Share the current frame each turn** optionally includes a 480 × 270 image with any visible text and art. It starts off for each run.
- The game pauses between turns. Codex can choose up to six actions per turn. The player checks your goal after each action and stops on success, a win, the request limit or 30 seconds of simulated play. Stop at any time. If a request fails, completed actions remain available. **Use as check** replays the inputs locally. Edit and save the new check if useful. **Plan with Codex** is a separate, single request to suggest a sequence from the game source.
- Open **Playtest checks → Record inputs** in a custom game. Press a game key or tap to start, or choose **Start timer** to include an initial wait. Record up to 30 seconds or 40 actions, including drags and simultaneous keys. **Use recording** prepares a new check. Choose the outcome, run it and save it. You can also enter keys, taps and waits yourself or ask Codex for suggested actions. Compare a draft with the saved game, inspect where their results first differ and save a frame as evidence. An optional Codex review can explain a failure and suggest a follow-up check. You decide whether to prepare a revision.
- In **Comparison lab → Balance experiment**, select a control, rule, table row, route point, map tile or object. Try a numeric range, a switch or several options. Replay up to three saved checks against the current value and up to eight alternatives. Inspect the final readings and any new failures. **Save CSV** downloads the results. **Try on right** takes a candidate to side-by-side play. Test it before saving or applying.
- **Save setup** adds a named experiment to Project tools. Pin or hide it like other tools, or press Ctrl+K to find it. Reopening uses the current game. A uniquely named row can move. Reconnect an ambiguous or missing item, an incompatible setting or a deleted check in **Comparison lab → Saved experiments**. **Update setup** keeps the shortcut. Remove the setup there without removing the checks.
- If a saved check fails on the saved game, choose **Run saved checks → Test a fix with Codex**. Apply or discard any pending drafts first. Review the first request, add guidance and keep the tab open. Codex receives the source, project context and text from the checks. The studio replays every saved check locally on each proposed source revision, keeping your data, assets, controls and checks intact. A second attempt is optional and runs only if checks fail. Compare the results and choose a draft to play. Only **Apply to game** changes your saved source.
- After replay, **Compare measurements** plots a reading after each action. Select a tracked 2D target or 3D object and an axis to compare its positions. Missing or ambiguous object readings leave gaps. Choose a game measurement like fuel or remaining stock to set a minimum or maximum final value. A missing final reading fails that condition. If you need a new value, try asking Codex “Report remaining stock, daily sales and profit as game measurements.” A game can report up to eight numbers per frame.
- **Mark up frame** opens the Director on an individual check result. Yellow shows taps and drags. Select a tracked 2D target or 3D object and add your notes. A Codex review shares actions, reported scores, goals, wins, hints and named measurements. When you opt to include one frame, Codex can suggest an area on that image. Remove suggestions with **Undo mark**. Add the result to Storyboard or prepare a revision with the marked image. The review does not send 3D geometry or the Director’s object list.
- With two or more checks saved for a game, **Run saved checks** tests them all locally and flags new failures. Choose **Inspect** to replay a result with frames and jump to the first difference between versions. Use **Save report** for a text file with the input sequence, expected outcomes and actual results.
- In **Design doc**, edit a section and select **Link playtest checks**. After saving, **Run linked checks** tests each connected check once. **Record results** stores the latest outcome per check with a checkpoint. Game or check edits mark earlier results out of date. The checks never change a section’s approval or lock. Select a result to open its inputs. **Compare linked checks** in a proposal runs both versions without overwriting evidence. The Markdown export includes recorded outcomes.
- During play, choose **Direct this moment** to mark up a frame. Use **Select 2D target** to choose a named region or mark a pixel. In a live 3D scene, **Select scene object** captures the object’s identity and location. If the game links that subject to data, open the matching row, tile, rule or 3D object from the storyboard. **Save & ask Codex** saves a storyboard beat and prepares a message that you can edit before sending. Video clips keep the picture. Select objects from live frames or recorded input checks.
- In **Storyboard**, plan the objective, trigger, target and outcome of each beat. Prepare a game preview to turn the plan into a playable mission. You can sync compatible mission data after the game supports it. A new kind of trigger can require a source revision.
- In **Plan mission**, use **Unlock step** to choose storyboard order, mission start, all selected steps or any selected step. **Preview mission paths** lets you try the sequence without a game or an AI request. Complete every flagged end step to finish. The planner points out circular or missing links. The first time you add branches to a linear game, generate a preview to connect its logic. **Mission steps** then lets you edit objectives and triggers by name. Use the storyboard for structure changes and review any differences before syncing.
- **Record** and **Stop recording** capture play in supported browsers. Scrub and mark up a frame or download the clip before switching views or versions. Saved stills stay in the project. Clips are temporary.
- Built-in games use arrows or WASD, Space to boost or jump, R to restart, P to pause and C to capture. In the puzzle, switch tiles with the mouse or keyboard. For a built-in route, reorder captured locations as waypoints. Locations depend on the original prototype and seed. Puzzle captures are visual only. WebGL 2 is required for 3D.

### Finish the player

**Export → Player setup** controls the downloadable game and the launcher inside its workspace. Optional start screens can include a creator credit, instructions and artwork. Choose only material you want players to receive. The studio stores a copy of selected title artwork. With the start screen on, the game waits for **Play**. The score display and settings panel can be hidden. You can show touch buttons, hide them or let the player choose automatically. The action button sends Space even if you rename it. These controls do not change the game’s internal interface or rules.

Choose **Test player** and switch between the available space, phone width and landscape. The preview runs the saved game with the proposed player settings. **Save player** creates a version before updating the project. Choose **Use defaults → Save player** to restore the original presentation.

Games built from **Canvas paths** support saving progress. For a custom game, ask Codex to let players save and resume. Start the game and look for **Game progress** in the playtest toolbar or **Progress** in the offline player. Choose **Save here** to keep one slot in this browser, or **Download save** for a portable .munky-save.json file. Keep a copy of the matching game. A change to source, game data or control definitions can make a file incompatible. The control values must match when you load it. Browser storage may be unavailable or cleared, especially for local files. Downloaded saves and browser slots are separate from the project, version history and backups.

Use **Save and resume after this action** in a playtest check to try loading an in-memory checkpoint before playing the rest of the test. It starts a fresh game and checks the restored checkpoint, score, goal and completion state. It leaves the browser slot and files alone. Saving a player’s progress requires explicit game support. The player also keeps mission and behavior progress. Game code supplies up to 8 KB of plain checkpoint data and must restore its own variables, including any random sequence it needs to continue.

**Export → Check saved game** builds the HTML locally, tests startup and replays any saved checks for a custom game. A failed check can be opened by name. Review pending editor changes or previews before downloading if you want them in the game. A successful startup and test run still need an actual playthrough.

### Protect your work

Wait for **Saved** before closing. Use **Project files** to check where your work lives, find a source file, inspect art or listen to a sound. If saving fails, review the message and retry. Export before clearing browser data or changing browsers.

If an editor fails to open, use **Download project** to keep the current project before reloading. This emergency download excludes versions and unapplied drafts. If other editors still open, return to the idea canvas and use **Full backup** to include saved history. If the problem persists, close the local server and start **Launch MunkyLabs.cmd** again to rebuild damaged studio files. This rebuild leaves your project folders alone.

Open **Work in progress** in the sidebar or project search to pick up a preview, a draft, a chat proposal or a staged file selection. Tool briefs can keep the data connections you selected. Choose **Resume connections** after checking the list of editors the tool can read and change. If the game’s logic or data structure changes, select the connections again.

The current tab can recover unsent chat text, game and tool briefs and unfinished edits in the built-in data editors after a reload. If chat was interrupted, you can reuse the last question. Files staged with **Use in next preview** stay in a temporary browser cache for up to seven days. Choose **Resume files** in the same tab to use them again. Attach an unsent reference picture again if you want Codex to see it. If the game changed in the meantime, choose **Combine edits** or resolve conflicting values. Download your earlier draft if the rows or fields no longer match. Always apply work you want to put in a version or backup.

If a tab closes during a save conflict, look for **Unsaved edits from other tabs** in **Project files** in the same browser profile at the same address. Use **Download edits** to keep a local backup or **Keep in history** to add a verified snapshot and any pending named versions. This leaves the current game unchanged. For a tab that is still open, review the conflict there.

Choose **Check project files** to verify the current workspace. The studio reads the recorded file hashes and checks that the project can open. It looks for missing content in the saved HTML player, the other project files and the open browser copy. **Choose backup** lets you check another version of the same project without importing it. Restore exact matches in place. Changed files are left untouched. When a listed project cannot open, select it from the library to check its files or download an intact earlier version. Recovery requires a readable project index. Keep a separate full backup in case the index or shared files are damaged.

When the saved game changes during a revision, choose **Combine game edits** in the draft. The studio compares both versions with the starting game. It keeps independent edits and asks you to choose between overlapping values. Ambiguous rows, structural changes and edits to the same source file can require choosing an entire editor or file. **Preview combined game** lets you check the result before saving. **Back to original draft** returns to the earlier proposal. Leaving the editor drops the temporary combination. Canvas conversions, changed storyboard missions and previews for a different game cannot be combined this way.

When two windows edit the same project folder or the same project in browser storage, open **Review save → Combine edits**. Independent changes are selected for you. Review them and decide which overlapping edits to keep. For compatible versions of the same game, you can keep individual controls, fields, cells and map tiles. Reordered or ambiguous rows and large repaints stay together as one editor. If the program or its structure changed, choose the game and its tools together. Use **Compare fields** for details. Where available, play both originals and the combined game before saving.

If two newly created notes share a spot, **Separate new notes in the same spot** shows which notes would move to a nearby free space. Clear the option to keep the original placement. Locked notes, rotated notes and artwork stay put.

**Save combined project** keeps one project and preserves both originals in **Project history**. If a newer version arrives, use **Refresh comparison** to review it. Keep the tab open until the save finishes. For disk projects, **Keep both copies** creates an independent project if you want a separate direction.

Larger browser saves store repeated media and scripts once and split the library into smaller pieces. The browser writes them together. If the write fails, the last completed save stays available. You can open existing browser saves and older project backups in this version. Keep a **Full backup** before switching versions or browsers. Your browser still limits local storage.

In the portable studio, changes to separate projects in the same browser save independently. Reload after saving to see projects and versions added by another window. If a project was removed in another tab, new edits stay separate until you choose **Save in browser again**. If storage fills up, keep the tab open, download a backup, free space and choose **Retry save**. Clearing site data can erase the entire browser library.

In **Project history**, name versions, compare the changes and play an older version before deciding. **Restore** saves your outgoing state as **Before restore**. **Open copy** creates a separate project. Older games can become current through **Earlier games → Use as current**. Undo and redo cover the current session.

| Export | What it contains |
| --- | --- |
| **Playable game** | A standalone HTML player for the saved game, without the editable workspace or conversations. |
| **Studio project** | An editable `.munky.json` file with the current project, saved games, tools, assets, notes and conversations. Up to 100 MiB on import. |
| **Full backup** | A `.munky.history.json` file that adds up to 500 saved versions. Repeated large values are shared. Limits are 128 MiB in the file, 512 MiB expanded and 100 MiB per snapshot. |

**Import project** checks the backup before loading it. If a project with the same name or identity exists, open it or deliberately name a separate copy. Backups exclude unapplied previews, recording clips and your browser’s shared tool library and profile. Treat them as private files.

## Server edition

For development with hot reload, run from the repository root with Node.js 22.18 or newer and npm.

```sh
npm ci
npm run dev
```

Vite uses port 3000. For local-only access append `-- --host 127.0.0.1`. The scripts bundle the standalone players before starting. For a compiled preview run `npm run build` then `npm run preview`. Run `npm run offline` to package the portable file in `offline/`.

### Local project folders

Open the server edition on localhost. On first use, open the same browser and URL you used previously so the studio can copy existing projects and named versions from IndexedDB. Projects from a different origin or the portable edition can also be transferred using **Export → Full backup** and **Import project**. Wait for **Saved** before closing the tab. While a large history is being transferred, the studio shows how many versions have reached the folder. If the connection is interrupted, choose **Review save → Retry save** in that tab. The studio checks the last write before continuing.

The default library is `~/MunkyLabs/Projects` under your operating system account. To change it, set `MUNKYLABS_WORKSPACES` to an absolute folder outside the repository in `.env.local` and restart. Set it to `off` for browser storage only. Folder access requires a direct same-origin loopback connection, independent of the AI provider. The library contains personal work, chat and images. Keep it private.

Select **Project files** to copy the folder path, search the file list and preview code, documentation, art, models and sound. You can download the normalized asset or open a linked editor from there. Each game has a stable `game-<id>` directory that survives renaming.

| Location | Contents |
| --- | --- |
| `project.json` | Current project state, links between files, revision ID and named version index |
| `src/` | The playable HTML launcher, template settings or custom JavaScript entry point and supporting files, saved tool sources, editable game data and playtest checks. A blank concept has no launcher. |
| `assets/` | Images from references, covers, title screens, canvas cards, storyboard frames, game and tool artwork and chat attachments, plus normalized OBJ models and WAV clips |
| `docs/` | Markdown design document with relative links to project images |
| `versions/` | Named snapshots that reference the exact source, documentation and assets from that save |

The studio writes changed files first, then replaces `project.json` in one operation. Filenames contain a content hash so different versions can share unchanged files. Treat the files as read-only and make changes through the studio. External edits can break version integrity. To back up all versions, copy the whole project folder while the studio is idle. Open **Launch current game** or **Launch prototype** to play outside the studio. The project keeps one active source. When `activeGameId` is present it selects the custom game by ID. A project flagged as a concept retains compatibility settings in its manifest and has no playable game. Other projects use the built-in settings. Visual tools have their own **Export HTML** command.

**Studio settings → Archive** hides a disk project and retains its files. Restore it from the project picker. Archiving your last game returns you to **Your projects**. Choosing **Open Windward demo** there reopens your saved demo and its history if you have one. Removing a named version removes its index entry. Existing files stay on disk, including files from earlier saves. Old source and asset files have no automatic cleanup.

The browser caches the active project and pending edits. Project files from other games load when you open them. If the server received an edit before the tab closed, the studio compares the actual saved content on reopen. Edits based on the current revision save in place. With a known starting revision, conflicting work stays in review after a reload in the same tab. An older cache without a comparison copy or edits to an archived project can still be recovered as a separate project. The reusable tool library and profile remain browser-local.

If a write fails, keep the tab open. Export a JSON backup before leaving. After fixing the connection or storage problem, use **Review save → Retry save**. If a reply was interrupted, the studio checks the game and any new checkpoint against the contents of the folder. An exact match can finish the save without writing it again. A competing edit stays in review. The server can recover a save lock after confirming that the previous local writer has exited. Never remove a lock while a studio server might be using that folder. A lock from another computer or a legacy `.saving` file needs manual inspection with all studio servers stopped. Keep this library on one computer.

Background Codex runs keep completed source drafts under `.preview-jobs` in the library root. The browser keeps the request, attachments and a private lookup key. Drafts become unavailable after seven days. Starting another run cleans up expired cache files. A server restart interrupts active generation. Reopen the same browser profile and address to review completed passes, then explicitly resume unfinished work if you want to continue.

### Use your Codex login on localhost

The server edition includes the official Codex CLI. Run it as the same operating system user who signed into Codex with ChatGPT. With no API key configured, `npm run dev` automatically checks that login. To use ChatGPT even if your shell already has an API key, start the studio with the following command.

```sh
npm run dev:codex
```

Open the local URL printed by Vite. The **ChatGPT** badge in the chat panel means the CLI found your sign-in. If the badge says **Local**, run `npx codex login status` in the project folder. If necessary run `npx codex login`, choose **Sign in with ChatGPT**, then click **Local → Check connection**. A browser session alone may require this one-time CLI login. If you use a custom `CODEX_HOME`, start MunkyLabs in the same environment.

Chat, screenshot feedback, design proposals, game edits and custom tools use your Codex session. Your plan’s model access and usage limits apply. Concept art also requires a plan with image generation and a Codex session that returns an inline image. If an image is unavailable you can still upload references. A failed Codex request never retries against the API.

The CLI manages its own credentials. MunkyLabs asks it for the login type, model list and configured defaults and starts a fresh, ephemeral, read-only thread for each request. Only direct same-origin localhost clients may use the login. Static HTML, forwarded requests and the managed Codex cloud environment cannot use it.

### Choose the Codex model and reasoning effort

Open **Codex connection** from the project library, select the model below the chat header, or expand **Model & effort** in New Project or a game or tool brief. The menus show the models and effort levels offered by your local ChatGPT login. Choose **Check connection** to refresh them after switching accounts.

**Default** follows the model configured in Codex. **Automatic by task** uses the configured effort for chat and art requests, Low for planning and first builds, and Medium for game or tool revisions. When you choose another model, automatic mode uses its recommended effort for chat and art, and for any task level the model lacks. A specific effort overrides automatic mode for new requests. Higher settings can take longer. Running builds keep their selections through the remaining passes.

Changes save immediately for all projects in this browser at this studio address. **Restore defaults** clears the selections. They stay separate from the global Codex configuration and project backups. The offline edition and API-key connections have separate settings.

### Review a Codex request

When connected, use the scan icon beside chat or a proposed game edit, or **Review context** in a game or tool brief. Review the overview, attached picture, project summary and text fields in **Request JSON** before sending. The preview runs locally and omits studio instructions. Select each idea to see its own request. For a series of passes you can review the first one. Later passes include the preceding draft.

**Use these settings** filters optional summary sections for this project in this tab. You can also remove previous messages from chat history. Reloading restores the settings when tab storage is available. **Restore all** includes the full set of categories again. Saving these choices creates no project version and sends no request.

The project and active game details still appear. Shared text may repeat information from an excluded section. A selected reference, the message and task inputs are separate. For example, a game revision includes the source and game data. A connected tool uses the game source and full selected tables. A request to refine a planned editor includes its fields and starting values. A design review includes editable document sections and game links. Filtering a summary does not remove these inputs. Check each request before sending.

### Other connection options

Set `MUNKYLABS_AI` in an untracked `.env.local` and restart with `npm run dev` to choose a provider. Use `codex` to always use your local sign-in, `local` to keep the studio on built-in commands, or `api` to select API billing. The default preserves the API connection when `OPENAI_API_KEY` is set. The `dev:codex` shortcut overrides both settings for that run.

For API billing, supply **OPENAI_API_KEY** in the server's environment or `.env.local`. Requests use your API project's quota. The server needs outbound HTTPS to api.openai.com. For an environment-provided HTTPS proxy on Node 24, start the process with NODE_USE_ENV_PROXY=1. Never put credentials in chat, front-end variables or project files.

- **OPENAI_CODEX_MODEL** defaults to gpt-5-codex through the Responses API for planning, generation and revisions. This setting applies only in API mode.
- **OPENAI_IMAGE_MODEL** defaults to gpt-image-1 for concept images through the Images API. This setting applies only in API mode.
- The connection indicator shows configuration. Submitting a request tests provider access. Chat can send the brief, recent messages, relevant project context including selected game records, and attached references to OpenAI. **Preview edit** makes a separate request. Game and tool revisions, workshop analysis, gameplay feel suggestions and playtest planning include source and editable values. Linked tool generation also uses the game’s source. Asset names, keys and sprite clip settings describe local files. Attaching a reference or selected frame shares the picture. Art generation sends the prompt.
- A design review sends text. A playtest review sends the recorded actions and states, plus a single frame if selected. Extra passes and independent ideas use additional requests.
- **Local** uses a limited command parser. Try “Try a sunset sky”, “Create a flight tuning tool”, “Add a note about a hidden harbor”, “Give my studio a forest theme”, or “Summarize my game”. Local commands have no vision, open-ended reasoning or generative capabilities.
- Collaborator asks before applying proposals. Executor applies direct changes immediately. Autonomous allows a broader plan to apply automatically. These modes affect chat. Game data proposals, custom game edits and tool generation always require review.
- The server edition is for a single creator. Live routes require same-origin loopback access by default. For API mode behind a private authenticated HTTPS reverse proxy, set MUNKYLABS_ORIGIN to its exact HTTPS origin without trailing slash and preserve Host. The proxy must provide authentication and isolate users. Keep the development and preview servers off the public Internet. Static hosting alone provides local commands.

## Design and validation

React and TypeScript provide the UI. The 2D and 3D engines in src/engine use Canvas and Three.js. The studio and server validate typed actions before patching project state. Generated games and visual tools run in a limited QuickJS guest in a Web Worker with no guest DOM, network or file APIs. Each custom game or tool has a main script and up to twelve named supporting files. The scripts share a scope with the main script last. The server validates edits in the assembled source, preserving unmodified files. Each file is limited to 32,000 characters, with 128,000 total. Codex uses a working brief of up to 20,000 characters alongside the request and existing source. It prioritizes locked design decisions and includes relevant recent discussion, history, tools, artwork names, board notes and storyboard details. Long collections can be shortened. The creator remains responsible for approving design decisions.

The player supports 960 × 540 drawing commands, keyboard and pointer input, local images, short sounds, synthesized tones and camera-based WebGL 2 scenes. New canvas stories and local layout games wrap their captions to fit the available width. Long text can end in an ellipsis. Custom games and tools can request wrapped captions with up to 240 characters across six lines. The 3D renderer supports up to 384 opaque primitives or mesh instances plus lighting, fog and depth-tested object selection. The player samples authored object paths on the game clock. Game code handles other movement and collisions. A custom game can expose up to six structured data sets with a combined 32,000-character limit. A linked visual tool receives one editable data set and up to five additional inputs from the same game. You can explicitly allow editing individual inputs when building or revising a tool. The host validates each proposed edit against its schema and the creator reviews the effect on the game.

Playtest checks replay up to 40 actions over 30 simulated seconds at 60 frames per second with a seeded random sequence. Checks can verify game-reported outcomes. They cannot establish that a game is fun, that a visual composition works, or that every path is reachable. Try the game yourself before sharing.

### Run the release checks

```sh
npm run verify
```

This rebuilds both players, type-checks the studio, creates the web and portable builds, checks the launcher, runs unit and service tests, then exercises the runtimes and browser suites. Use a recent Chrome, Edge or Chromium with WebGL 2 and MediaRecorder. Set `CHROMIUM_PATH` to the executable if automatic detection fails. Release checks use isolated workspaces, local commands and simulated provider responses. They require no paid credentials. They do not verify your live login or make live model requests.

For a narrower check, run `npm test` for unit and service tests, `npm run test:runtime` for player checks, or one of the `test:*` scripts in `package.json` after building. For instance, `npm run test:levels` exercises all four template designers and their exported players, `npm run test:systems` exercises the game editors and `npm run test:history` exercises backups and recovery.
