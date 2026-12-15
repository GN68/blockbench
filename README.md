# Blockbench GNfied
##### pronounced (Ji-en-if-ied)

This is my (GN68) personal Blockbench fork, it contains ALOOT of breaking changes blockbench will probably never add, mainly Quality of Life changes that really annoy me to the core, so ill have them in a fork for myself:

- Graph Editor now supports independent vertical zoom and 2D panning
  - Hold `Ctrl` + Middle Mouse Button and drag to zoom per-axis on both the Graph Editor and Timeline, use `Alt` + Scroll / `Ctrl` + `Shift` + Scroll for vertical zoom, or press `Home` to re-frame the view
- `Ctrl` + Scroll now zooms the Timeline / Graph Editor instead of changing webpage zoom
  - Blocks Chromiums native page zoom so scrolling with `Ctrl` reliably zooms the animation editor around your cursor
- `Ctrl` + `G` now groups the selected elements instead of adding an empty group
  - Swapped with `Ctrl` + `Shift` + `G` (which now adds an empty group)
- Creating a Generic Model skips the Project Properties dialog
- Rotation gizmo now displays true ZYX gimbal axes when Rotation Space is set to Parent
  - Each ring tilts according to the parent rotation order so the gizmo accurately reflects which axis will actually rotate
- Keyframe panel now shows the active object and tracks live value at the current timeline time
  - Displays interpolated values at the playhead even when no keyframe is selected, and editing any value automatically inserts a keyframe at that time
- Remapped gizmo tools to `1`–`4` and added Blender-style modal Grab (`G`), Rotate (`R`), Trackball (`R` `R`), and Scale (`S`)
  - Press `X`, `Y`, or `Z` (or `Shift` + axis for plane lock) to lock axes while respecting the editors grid/rotation snap
- Replaced the unsaved textures popup with a non-blocking toast notification
  - Saving no longer interrupts you with modal dialogs for textures without a file path, while still notifying you which textures arent saved
- Disabled VSync and set the default Max FPS to 120
  - Added Electron GPU flags (`disable-gpu-vsync`, `disable-frame-rate-limit`) and `high-performance` WebGL preference to reduce input delay
- Middle Mouse Button is now the default for camera orbit, pan (`Shift+MMB`), and zoom (`Ctrl+MMB`)
  - This is to avoid overlapping with the select keybind, allowing you to actually move the camera even when your screen is covered by elements
- Enabled `canvas_unselect` (unselect on background click) by default
  - Clicking empty background space in the viewport now deselects out of the box without needing to dig through settings
- Compacted the Outliner list rows, scaled down row icons, and added alternating row shading
  - Reduced row height from `28px` to `20px` with smaller icons and tighter indentation so large hierarchies with many groups fit cleanly, and darkened every other visible row with a translucent black tint (`rgba(0, 0, 0, 0.14)`) so it adapts to any theme
- Compacted panel header bars across all panels
  - Reduced `.panel_tab_bar` height from `40px` to `24px` with scaled tab labels and header controls to reclaim vertical space (especially in the Timeline and stacked side panels)
- Force-disabled Electron auto-updates
  - Removed `autoUpdater.checkForUpdates()` and disabled automatic downloads/installs on quit so the fork never nags or overwrites itself with upstream releases
- Auto-remove empty Timeline tracks when switching selection
  - Selecting an element still reveals its track in the Timeline, but if no keyframes were added to it, switching to another element automatically removes the empty track to keep the Timeline clutter-free
- Graph Editor Amplify sliders now scale Bezier curve handles too
  - Scaling selected Bezier keyframes vertically with the amplify bar proportionally adjusts their left/right Bezier handle offsets along the active axis instead of leaving them static
- Auto-smooth Bezier handles on switch + **Smooth Bezier Handles** timeline tool
  - Uses Blender's Auto-Clamped (`HD_AUTO_ANIM`) F-Curve handle math (2D bisector tangents, `2.5614` handle ratio, overshoot clamping, and loop-seam wrapping for looping animations) whenever switching keyframes to Bezier or clicking the Timeline toolbar button
- Left / Right arrow keys now step the Timeline playhead instead of nudging selected keyframes
  - Rebound `timeline_frame_back` / `timeline_frame_forth` to `Left` / `Right` arrows (and moved keyframe nudging to `Alt` + `Left` / `Right`)
- Added **Loop First Frame to Last** tool to the Timeline toolbar
  - Duplicates all frame-0 keyframes across the active animation to the animation's end time in one click for seamless looping
- Prevented confirming modal `G` / `R` / `S` transforms with a click from reselecting in the viewport
  - Captures `pointerdown` and swallows the trailing pointer/mouse/click events when confirming or cancelling a modal transform so your selection never changes or clears
- Locked elements can still be selected from the Outliner or via parent selection
  - Locking now only blocks direct clicking and box-selecting in the 3D Viewport instead of forcibly deselecting locked elements/groups everywhere
- Updated Record GIF dialog defaults for animation workflows
  - Default length mode is now **Animation Length**, default FPS is **50**, and **Play Animation** is enabled by default
- Moved the 3D Viewport Orbit Gizmo to the top-right corner
  - Positioned right below the preview options toolbar (matching Blender's viewport gizmo layout) instead of the bottom-right corner

Blockbench is a free and open source model editor for low-poly models with pixel art textures.
Models can be exported into standardized formats, to be shared, rendered, 3D-printed, or used in game engines. There are also multiple dedicated formats for Minecraft Java and Bedrock Edition with format-specific features. 

> [!NOTE]
> I will never PR any of these changes to base Blockbench, so if you like a feature and want it in base Blockbench, feel free to steal the idea from here and make a PR onto base Blockbench yourself, no need for my permission


# Blockbench

Blockbench features a modern and beginner friendly interface, but also offers lots of customization and advanced features for experienced 3D artists. Plugins can extend the functionality of the program even further.

Website and download: [blockbench.net](https://www.blockbench.net)


![Interface](https://web.blockbench.net/content/front_page_app.png)



## Contribution

[![Contributor Covenant](https://img.shields.io/badge/Contributor%20Covenant-2.0-4baaaa.svg)](CODE_OF_CONDUCT.MD)

Check out the [Contribution Guidelines](CONTRIBUTING.md).



## Launching Blockbench

To launch Blockbench from source, you can clone the repository, navigate to the correct branch and launch the program in development mode using the instructions below.
If you just want to use the latest version, please download the app from the website.

### Setup Repository
* Install [NodeJS](https://nodejs.org/en/).
* Then install all dependencies via
`npm install`


### Run in Electron
Use this command or press Ctrl + Shift + B to launch Blockbench in Electron:

`npm run dev`

To enable debugging in VS Code, switch to the **Run & Debug** tab, select the **"Debug Renderer"** configuration, and press the green arrow button to launch.
Now you can set breakpoints and debug inside VSCode.


### Run the web app
Use this command to launch the web app locally:

`npm run serve`

Now you can open the web app in your browser under http://localhost:3000


## Plugins

Blockbench supports Javascript-based plugins. Learn more about creating plugins on [https://www.blockbench.net/wiki/docs/plugin](https://www.blockbench.net/wiki/docs/plugin).



## License

* The Blockbench source-code is licensed under the GPL license version 3. See `LICENSE.MD`.
* Modifications to the source code can be made under the terms of that license.
* Blockbench plugins (external scripts) and themes (theme files to customize the design) that interact with the Blockbench API are an exception. Plugins and themes can be created and/or published as open source, proprietary or paid software.
* All assets created with Blockbench (models, textures, animations, screenshots etc.) are your own!
