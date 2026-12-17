import { ArrowUpRight, BookOpen, Boxes, Gamepad2, HardDrive, Keyboard, Play, Shapes, Video } from 'lucide-react'
import type { ReactNode } from 'react'
import { SearchHelp, Topic } from './SearchHelp'
import { levelNames } from '../engine/levels'
import { levelId } from '../workshop/levelDesign'
import { currentGame } from '../model'
import { Modal, CodexLogo } from '../ui'
import type { PanelProps, Project } from '../types'

type Props = {
  project?: Project
  area?: import('../types').View | 'build'
  systemKey?: string
  custom?: string
  openTool?: (id: string) => void
  close: () => void
  disk: boolean
  open: (
    to: 'new' | 'connection' | 'files' | 'export' | 'settings' | 'interview' | 'history' | 'find' | 'progress',
  ) => void
  navigate?: PanelProps['navigate']
  build?: () => void
}
function Jump({ onClick, children }: { onClick?: () => void; children: ReactNode }) {
  return onClick ? (
    <button className="ml-link" onClick={onClick}>
      {children}
      <ArrowUpRight size={14} />
    </button>
  ) : null
}

export function Guide({
  project,
  close,
  disk,
  open,
  navigate,
  build,
  area = 'canvas',
  systemKey,
  custom,
  openTool,
}: Props) {
  const game = project && currentGame(project)
  const settings = game?.systems?.[0]
  return (
    <Modal title="Help & shortcuts" wide close={close}>
      <div className="studio-help">
        <SearchHelp
          project={project}
          custom={custom}
          openTool={(id) => (id === custom ? close() : openTool?.(id))}
          active={systemKey}
          go={(s) => (s.key === systemKey ? close() : navigate?.('tools', 'system/' + s.key))}
        >
          <Topic first={area === 'overview'} title="Review a feature" icon={BookOpen}>
            <p>
              Open <b>Overview</b> to describe a feature, write a playtest and leave feedback. Select requests in{' '}
              <b>Codex queue</b> to copy a brief. Saving a comment never starts work.
            </p>
            <p>
              Open the request to record a response and verification steps. Check the game, save your result and
              resolve the request or ask for another change. Restoring a game keeps the discussion.
            </p>
          </Topic>
          <Topic first={area === 'canvas'} title="Start with an idea" icon={Shapes}>
            <p>
              Choose <b>New project</b> to describe an idea, explore three suggestions or open a blank workspace.
              With a connection, ask Codex to develop your idea. Review the notes, first task and editor plans. You
              can refine the proposal or uncheck any editor before creating your project. The design interview
              remains available in Studio settings.
            </p>
            <p>
              Paste a reference on the Idea canvas or double-click a note to edit it. Select a card to resize it,
              discuss it with Codex or turn it into a storyboard beat. Art direction lets you choose a cover and
              sample its colors. In Game palette, assign colors to the background, text and other roles. Save the
              palette for future briefs. Use Map to game to test changes to editable colors and review them before
              applying.
            </p>
            <p>
              In <b>Studio settings</b>, choose a scenery thumbnail, colors and headings. If you have a cover, use{' '}
              <b>Set picture focus</b> to keep the subject visible when the frame changes. Turn off{' '}
              <b>Use project cover</b> to show the scenery and keep the picture.
            </p>
            <p>
              Open <b>Canvas paths</b> on the idea canvas to turn linked cards into choices. Pick the opening
              scene, add a marker or require an earlier visit. Choose <b>Play path</b> to try it. On a concept,{' '}
              <b>Save path</b> and <b>Preview as game</b> create a local draft with editable scenes, choices and
              tested routes. In the game, open <b>Story scenes</b> to change narration or <b>Story choices</b> to
              move markers and edit branches. Use <b>Test route</b> to compare a route with the saved game.
            </p>
            {project ? (
              <>
                <Jump onClick={() => navigate?.('canvas')}>Idea canvas</Jump>
                <Jump onClick={() => open('interview')}>Open design interview</Jump>
                <Jump onClick={() => navigate?.('art')}>Art direction</Jump>
              </>
            ) : (
              <Jump onClick={() => open('new')}>New project</Jump>
            )}
          </Topic>
          <Topic first={area === 'build'} title="Build and revise your game" icon={Gamepad2}>
            <p>
              In <b>Build game</b>, describe one playable moment, its controls and how to win. Choose 2D, 3D or let
              Codex choose. Try the preview, then apply it to the same project. Select{' '}
              <b>Choose a playable template</b> to try the built-in games locally. Use a template to keep it in
              this project.
            </p>
            <p>
              <b>Current game</b> opens your saved game. Enter a change in the brief, start the draft and review
              the differences. Choose <b>Focus preview</b> to keep the player and settings in view. Exit focus or
              press Escape to return to the review without restarting. Applying a change saves a version first.
              Playtest and playable exports use the saved game.
            </p>
            <p>
              While connected, choose the scan icon beside chat or <b>Review context</b> on a game or tool brief.
              Check the text, references and data before sending. Filter the project summary in this tab. Required
              inputs such as the current game source for edits stay included.
            </p>
            <p>
              Keep this tab open for ordinary requests. Completed previews can recover here after a reload,
              including large drafts with media for up to seven days. Wait for the recovery copy to finish saving.
              If storage fails, apply work you want to keep.
            </p>
            <p>
              On the local Codex server, choose a background run to continue after closing the tab. Keep the server
              running and return in this browser. Drafts expire after seven days. Extra passes review the source
              and still need playtesting.
            </p>
            <p>
              Open <b>Work in progress</b> for unfinished edits, chat proposals and unsent text. Review earlier
              tool connections before you resume them. Choose <b>Resume files</b> to bring back artwork, models and
              sounds staged for a preview within the last seven days. Reattach reference pictures you want to share
              with Codex. Apply work you want to include in versions and backups.
            </p>
            <p>
              If the saved game changed during a revision, choose <b>Combine game edits</b>. Review the changes on
              both sides, select the values to keep and test the combined game before applying. Leaving this
              preview keeps the original draft.
            </p>
            <Jump onClick={build}>{project?.concept ? 'Build game' : 'Current game'}</Jump>
            {project && <Jump onClick={() => open('settings')}>Studio settings</Jump>}
          </Topic>
          <Topic first={area === 'tools' && !systemKey && !custom} title="Make a tool for your game" icon={Boxes}>
            {project && !project.concept && !game && (
              <>
                <p>
                  Open <b>{levelNames[project.game.kind]}</b> in Project tools.{' '}
                  {project.game.kind === 'puzzle'
                    ? 'Paint a board and step through a shortest solution. If the pattern is impossible, choose Find a fix to preview the smallest change. Use in draft keeps your choice.'
                    : project.game.kind === 'platformer'
                      ? 'Drag the landings and set each platform width. Try each jump in the preview.'
                      : 'Drag targets into position and reorder them. In 3D you can also set the offset to either side.'}{' '}
                  Choose <b>Review level</b> to play the draft. <b>Apply to game</b> saves a version first. Use{' '}
                  <b>Work in progress</b> to resume changes in this tab.
                </p>
                <Jump onClick={() => navigate?.('tools', levelId(project.game.kind))}>
                  Open {levelNames[project.game.kind]}
                </Jump>
              </>
            )}
            <p>
              Choose <b>Tool workshop → Plan an editor</b> to set up fields, a map, route, behavior or layout
              before you have a game. Give it a name and try the starting values. Choose <b>Save plan</b> to keep
              it in the project. <b>Use in game brief</b> lets you include selected plans in a Codex request. Apply
              the preview to move matching plans into Project tools.
            </p>
            <p>
              With Codex connected, choose <b>Plan an editor → Describe an editor</b>. Ask for the values you want
              to control, such as “Set tide heights for the week and mark which days the ferry runs.” Choose{' '}
              <b>Review context</b> to check what will be sent, then <b>Draft editor</b>. Try the controls.
              <b> Refine with Codex</b> includes this draft with your next instructions. You can undo the revision
              before saving the plan.
            </p>
            <p>
              In a blank project, choose <b>Build game → 2D layout</b> or <b>3D layout</b>, arrange the objects and
              select <b>Save and add actions</b>. You can also choose <b>Play layout</b> on a saved plan in Tool
              workshop. Assign actions by role. For example, collect all the fruit before visiting a market. Pick
              the market role, set <b>Visit</b> and choose fruit under <b>Requires</b>. Tap objects or use left,
              right and Space. Up and down orbit a 3D scene. Choose <b>Review game</b>, then apply it to keep your
              layout, actions and scene style.
            </p>
            <p>
              <b>From spreadsheet</b> in the plan picker accepts pasted cells or a CSV. Use <b>Spreadsheet</b> in a
              table or route to update matching rows. Review the highlighted cells and test the draft.
            </p>
            <p>
              In <b>Tool workshop</b>, choose an editor suggestion or describe what you need. Try “Let me paint the
              starting board” or “Give me a table for items and prices.” Review the game preview and apply it to
              add the editor to Project tools.
            </p>
            <p>
              Next to <b>Project tools</b>, choose <b>Arrange project tools</b>. Pin and reorder favorites or hide
              shortcuts for this project. Tool workshop shows what each custom tool reads and edits. Use{' '}
              <b>Connected tools</b> inside an editor to open a tool that uses its saved data.
            </p>
            <p>
              Open an editor to change rules, drag route points, edit tables, paint tiles or arrange 3D objects.
              Test and review before applying. You can also ask chat for changes across editors in one request,
              then choose <b>Review values</b>.
            </p>
            <p>
              Ask for a behavior graph to change what happens when an event arrives or time runs out. For example,
              open a shop on a bell or after four seconds. Use <b>Try behavior</b> to test transitions, then play
              your game. Select <b>Behavior state</b> in Playtest checks to verify a final state.
            </p>
            <p>
              In a tile editor, select <b>Plan a map</b> to make islands, design a maze or check a route using the
              game’s tiles. Choose which tiles are walkable. Use <b>Connect route</b> to preview a crossing. If the
              game uses arrow keys and starts at A, prepare a playtest and compare both boards.
            </p>
            <p>
              Choose <b>Balance values</b> on a route or table to adjust a group of entries. Preview a percentage
              or a progression, update your draft, then use <b>Playtest checks</b> in the review to compare the new
              values with the saved game.
            </p>
            <p>
              In a <b>2D layout</b>, drag objects and resize or turn them with the handles. Choose{' '}
              <b>Appearance</b> to use artwork assigned to the game. Lock a backdrop in Layers or use{' '}
              <b>Select several</b> to move and align a group.
            </p>
            <p>
              Select an object in a 2D or 3D layout and choose <b>Animate object</b>. Drag numbered points or type
              positions. In 3D, set the height with Y. Set the travel time, speed curve and turn for each point.
              Scrub or play, then choose <b>Use motion</b> and <b>Test in game</b>. Moving the object moves its
              path. Use <b>Edit motion</b> to revise or remove it.
            </p>
            <p>
              In a 3D layout, choose <b>Arrange objects</b> to select a group and move it together. Try a line,
              grid, ring or scatter. Check the preview from above and update the draft. One undo reverses the
              entire change.
            </p>
            <p>
              Use <b>Find tool ideas</b> in the workshop to explore suggestions or save a brief on the canvas.
              Choose <b>Design visual tool</b> to build your own interface. Use <b>Additional game data</b> to
              include values for calculations. A chart could edit crop prices and read festival rules to calculate
              bonuses. Turn on <b>Allow edits</b> for festival rules to adjust the bonus too. Test and apply the
              changes together. Numeric tools also support Connect controls.
            </p>
            {settings && (
              <Jump onClick={() => navigate?.('tools', 'system/' + settings.key)}>Open {settings.title}</Jump>
            )}
            {project && <Jump onClick={() => navigate?.('tools')}>Open Tool workshop</Jump>}
          </Topic>
          <Topic first={area === 'art'} title="Bring in art, models and sound" icon={Video}>
            <p>
              Start in <b>Art direction → Model and sound library</b> to collect assets before the game exists. Use{' '}
              <b>Choose from this project</b> to reuse files in a game or tool. Each use has its own settings.
              Search Project files by any saved name.
            </p>
            <p>
              In a game or custom tool brief, add images with <b>Game art</b> or <b>Tool art</b>. In{' '}
              <b>Models &amp; sound</b>, import static OBJ or GLB geometry and short WAV, MP3 or Ogg clips. Use the
              displayed keys in your instructions. Choose Enable game audio to hear sound during play.
            </p>
            <p>
              Choose <b>Animate</b> for a sheet of equally spaced frames. Set the grid and click the first and last
              frames of a clip. Choose its speed and playback. Select <b>Use animation</b>, then save the artwork.
              A 2D layer can pick a clip by name. Ask Codex to change clips during play.
            </p>
            <p>
              Codex gets asset names, keys and animation settings. To share a picture or frame, attach it
              explicitly. Imported geometry uses one tint, without rigs, imported textures or animation tracks.
            </p>
            <Jump onClick={build}>Open game brief</Jump>
          </Topic>
          <Topic first={area === 'storyboard' || area === 'play'} title="Play, compare and direct" icon={Play}>
            <p>
              For a saved custom game, use <b>Comparison lab</b> to send the same inputs to two versions. Combine
              compatible values and keep a favorite in history. To ask for two or three alternatives, choose{' '}
              <b>Compare different ideas</b> under Generation with a saved game on the local Codex server.
            </p>
            <p>
              In <b>Explore gameplay feel</b>, try nearby values locally or describe the change to Codex and choose{' '}
              <b>Suggest settings</b>. Use <b>Prepare control request</b> to ask for additional controls in your
              game brief.
            </p>
            <p>
              In <b>Balance experiment</b>, replay up to three saved checks at several prices, speeds, rules or
              other settings. Inspect the results and choose <b>Try on right</b> to play a candidate. Use{' '}
              <b>Save setup</b> to keep an experiment in Project tools. Use Save CSV to keep the numbers.
            </p>
            <p>
              In <b>Playtest checks</b>, choose <b>Record inputs</b> to capture a short run with game keys, taps or
              drags. Choose <b>Use recording</b>, set the expected result and replay it before saving. Ask Codex to
              suggest steps or review recorded results. Choose <b>Run saved checks</b> to compare results, inspect
              failures or save a report.
            </p>
            <p>
              Choose <b>Play with Codex</b> for a test that adapts to each result. Set a goal and a limit of one to
              five requests. Each turn shares your instructions, inputs and game status. Sharing the current frame
              is optional. Stop any time and choose <b>Use as check</b> to replay completed actions locally.
            </p>
            <p>
              If a saved check fails on the saved game, open <b>Test a fix with Codex</b>. Review the request,
              choose one or two attempts and keep this tab open. Every attempt replays all saved checks with the
              original game data and settings. Choose a draft to play and review before applying.
            </p>
            <p>
              After <b>Run both</b>, use <b>Compare visuals</b> to slide between frames or highlight changed
              pixels. Select an area to focus on and choose a frame to mark for Storyboard.
            </p>
            <p>
              After a run, <b>Compare measurements</b> plots the score, values reported by this game and object
              positions after each action. Use a final value as a test condition or <b>Mark up frame</b> to review
              pointer paths and mark areas to change. If you include a frame for Codex, you can review suggested
              highlights and remove them before saving.
            </p>
            <p>
              Use <b>Direct this moment</b> to mark up a frame. Select a 2D target or a 3D object to capture its
              location. Open linked game data from the storyboard. Download recordings before leaving the player.
              Arrange saved frames in Storyboard and describe each objective, trigger and outcome to prepare a
              mission. Choose <b>Unlock step</b> for alternate paths. <b>Preview mission paths</b> lets you try the
              plan before generating a game.
            </p>
            {project && !project.concept && <Jump onClick={() => navigate?.('play')}>Open player</Jump>}
            {project && <Jump onClick={() => navigate?.('storyboard')}>Open storyboard</Jump>}
          </Topic>
          <Topic first={area === 'doc'} title="Keep design decisions up to date" icon={BookOpen}>
            <p>
              Link sections in the design doc to notes and game data. Approve or lock a decision to track its
              references. Review changed values before acknowledging them. Use <b>Design review</b> for follow-up
              questions and optional Codex feedback. Choose which drafts to save.
            </p>
            <p>
              In <b>Design doc → Production</b>, give each task a goal. Use <b>Plan a task</b> on a canvas item or
              design decision, or review a proposal from <b>Plan with Codex</b>. Link other tasks as prerequisites.
              Use <b>Run linked checks</b> to verify the saved game. Choose <b>Prepare game brief</b> to carry a
              task into the game review. Compare its checks and choose whether to record results and change status
              when applying the draft.
            </p>
            <p>
              In <b>Design doc → World</b>, add characters and places, give them notes and connect them to specific
              objects, rows and storyboard beats. If an item goes missing, reconnect it to the right subject.
            </p>
            {project && <Jump onClick={() => navigate?.('doc')}>Open design doc</Jump>}
            {project && <Jump onClick={() => navigate?.('doc', undefined, 'production/')}>Production plan</Jump>}
            <p>
              Select <b>Trace connections</b> to see how a decision, game object, tool, experiment or check
              connects to other work. Follow an arrow to inspect a subject, open the destination or prepare a
              question for Codex. From an editor, choose <b>Trace saved connections</b> to use the saved game data.
            </p>
            {project && <Jump onClick={() => navigate?.('doc', undefined, 'world/')}>World guide</Jump>}
          </Topic>
          <Topic title="Save, transfer and restore" icon={HardDrive}>
            <p>
              {disk
                ? 'Project folders and history save on this computer. Project files shows your folder and the latest saved assets.'
                : 'Projects save in this browser. Export a backup before clearing site data or changing browsers.'}{' '}
              Wait for <b>Saved</b> before closing. If saving fails, open Project files to review the issue.
            </p>
            <p>
              If two windows edit the same game, open <b>Review save → Combine edits</b>. Choose between
              overlapping changes and check the suggested edits. If two new notes share a spot, review their
              placement. For playable changes, try both originals and the combined game. Saving keeps both
              originals in Project history.
              {disk && (
                <>
                  {' '}
                  Use <b>Keep both copies</b> to make a separate project.
                </>
              )}
            </p>
            <p>
              {disk ? (
                <>
                  Choose <b>Check project files</b> in Project files to find missing or changed files. The studio
                  can restore a missing file from a saved player or backup if the content matches exactly.{' '}
                </>
              ) : (
                <>
                  If another tab deleted your project, choose <b>Save in browser again</b> to restore your edits.
                  If browser storage is full, export your work, free space and choose <b>Retry save</b>.{' '}
                </>
              )}
              If another tab closed during a save conflict, look under{' '}
              <b>Project files → Unsaved edits from other tabs</b>. Choose <b>Keep in history</b> to preserve its
              work without changing the open game.
            </p>
            <p>
              <b>Project history</b> lets you compare or play a version before restoring it. Restore keeps your
              outgoing work. Open copy creates a separate project.
            </p>
            <p>
              In <b>Export → Player setup</b>, choose a start screen and touch controls. <b>Use studio art</b>{' '}
              copies your cover or scenery. You can adjust its framing separately. Test the game at different
              sizes, then save the player. <b>Check saved game</b> tests startup and replays saved checks locally.
            </p>
            <p>
              Use <b>Game progress</b> during a supported playtest or <b>Progress</b> in the exported game. Save in
              this browser or download a file. Use the same game revision and settings to load it. Ask Codex for
              save support on longer games. Choose <b>Save and resume after this action</b> inside a playtest check
              to test a checkpoint without affecting real saves.
            </p>
            <p>
              Choose <b>Export → Full backup</b> for the editable project, assets, conversations and saved
              versions. Use Studio project for just the current state or Playable game to share the saved game
              without the workspace. A backup excludes unapplied drafts and recording clips.
            </p>
            {project && (
              <>
                <Jump onClick={() => open('files')}>Project files</Jump>
                <Jump onClick={() => open('progress')}>Work in progress</Jump>
                <Jump onClick={() => open('history')}>Project history</Jump>
                <Jump onClick={() => open('export')}>Export</Jump>
              </>
            )}
          </Topic>
          <Topic title="Keyboard shortcuts" icon={Keyboard}>
            <dl>
              {[
                ['Skip to workspace', 'First Tab · Enter'],
                ['Move through chat choices', '↑ / ↓'],
                ['Close a menu or dialog', 'Esc'],
                ['Search this project', 'Ctrl / ⌘ K'],
                ['Toggle sidebar', 'Ctrl / ⌘ \\'],
                ['Help', '?'],
                ['Undo / redo', 'Ctrl / ⌘ Z / Shift Z'],
                ['Select on the canvas', 'V'],
                ['Pan', 'H or hold Space'],
                ['Draw', 'D'],
                ['New note', 'N'],
                ['Zoom', '+ / − or scroll'],
                ['Fit board', '0'],
                ['Delete selection', 'Delete'],
              ].map(([label, key]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>
                    <kbd>{key}</kbd>
                  </dd>
                </div>
              ))}
            </dl>
            {project && <Jump onClick={() => open('find')}>Search this project</Jump>}
          </Topic>
        </SearchHelp>
        <button className="ml-btn" onClick={() => open('connection')}>
          <CodexLogo />
          Codex connection
        </button>
      </div>
    </Modal>
  )
}
