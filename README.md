# Atelier Canvas

Arrange, crop and present image moodboards in existing Obsidian Canvas files. Requires Obsidian 1.15.1 or later on desktop.

## Install or update

1. Create `.obsidian/plugins/atelier-canvas/` in your vault. Copy the three plugin files from this repository into that folder. The folder should directly contain `main.js`, `manifest.json`, and `styles.css`.
2. For an upgrade, disable Atelier first and replace only those three files. Keep `data.json` for saved crops and arrangements.
3. Restart Obsidian and enable **Atelier Canvas** in **Settings → Community plugins**.

## Canvas controls

Hover the right edge or select images to reveal the controls. The four Atelier icons sit between zoom and undo. In **Settings → Hotkeys**, search for Atelier Canvas to assign your own shortcuts.

- **Arrange images** opens an inspector beside the rail for two or more image cards. Drag its header to reposition it. Press Escape to close it.
- **Crop image** opens for a single selected image. You can also double-click an image. Zoom and drag to frame it, then choose Apply. Reset crop restores the original framing.
- **Extract palette** creates up to five swatches below one or more selected images.
- **Present** fits the board and hides controls. Press Escape to return.

Right-click selected images to access the applicable editing tools. For an unmodified pane run **Atelier Canvas: Toggle moodboard styling in this pane**.

## Live arrangements

Select only image cards. Opening the inspector leaves them in place. Changing the settings moves them automatically. Use ⌘Z on Mac or Ctrl+Z on Windows to undo a layout change. Escape closes the inspector and keeps completed edits.

1. **Group** is optional. Choose **+ Add** for each grouping. Drag handles to change priority, or focus a handle and use the arrow keys. Each lower group works within its parent.
2. **Sort** sets the order within each group. Use the arrow to reverse it.
3. **Layout** places the ordered cards. Choose Grid for aligned rows, Masonry for shortest-column placement, or Color Map for hue columns. An explicit sort overrides vertical brightness order on Color Map. Editing other controls first defaults to Grid.
4. Adjust **Columns** and **Gap** with the steppers or type a value and press Enter.

Layouts begin at the selection’s upper left. Cards share an average width and keep their proportions. Allow space around the selection. Other cards stay put.

Reselect the same cards in any order to restore their settings. If you include an entire saved arrangement plus new cards, the inspector inherits its settings. Click **Rearrange** to use them unchanged, or edit a setting to arrange immediately. If the selection contains multiple complete arrangements, the largest supplies the settings.

A new arrangement permanently replaces every saved arrangement it overlaps on that board. Rearranging 5 of 17 cards removes the old 17-card arrangement and leaves the other 12 where they are. Opening the inspector alone changes nothing. Undo restores positions only. It does not restore discarded arrangements. Older stacks are shown as groups first, with the first sort and first layout. Editing replaces that selection’s old stack. Opening alone does not rewrite it.

## Choosing a rule

**Group by** separates similar images with extra space. Palette compares multiple common colors. Color Clusters uses the overall color impression. Temperature, Brightness, Saturation and Contrast each use three bands. Orientation uses portrait, square and landscape. Aspect Ratio groups by the closest common frame shape. Both use the original image dimensions. Visual Density estimates how many strong edges are present. Texture estimates fine detail. These are approximate, especially for grainy images and subtle colors.

**Sort by** orders images along a spectrum, dark to light, muted to vivid or cool to warm.

**Layout** offers Grid, Masonry and Color Map. Try Palette → Brightness → Grid. The arrangement runs locally and analyzes the full source images even if you applied crops.

## Color layouts

Choose a layout in **Arrange** each time you want to move selected images. No automatic sorting happens when a board opens.

- **Hue** orders images from red through violet across rows, followed by neutral images.
- **Color Clusters** groups similar colors and lightness together with extra space between groups.
- **Color Map** places hues in columns, with light images higher and dark ones lower within each column. Neutrals share the rightmost column. Use more columns for finer hue separation.

Atelier analyzes full local images, including areas outside a crop. It gives vivid colors extra weight when estimating hue. Multicolored images may sort differently than expected. Increasing spacing or columns may move cards beyond the current viewport. Use Zoom to fit to see the complete result.

Palette extraction samples the full source images locally. Colors are approximate. Each swatch is a native text card with a matching custom color and an inline code label. The colored border and hex value remain available without Atelier. Editing the hex text alone does not change the card color.

## Privacy

Atelier analyzes images locally. It has no telemetry or external API calls. Obsidian stores vault-relative board paths, card IDs, crops, arrangements and panel position in the plugin’s local `data.json`. Your sync settings may copy that file to other devices. Keep it out of public repositories and bug reports. Share only the three plugin files when distributing the plugin.

## Files and compatibility

- No conversion is required. Layout changes and new palette cards are saved by Obsidian in the existing board. Obsidian can normalize JSON formatting on save.
- Crop settings are stored by board path and card ID in `.obsidian/plugins/atelier-canvas/data.json`. Back up or sync this file for crops on another desktop. Sharing the board alone shows the full images. Use **Reset crop** instead of Undo. Source files stay intact.
- Image actions work on local PNG, JPEG, GIF, WebP, AVIF, BMP and SVG file cards that Obsidian can decode. Embedded web pages and pictures inside Markdown notes are outside the selection tools.
- Presentation fits the board, temporarily locks it and restores its prior lock and viewport on exit. If fullscreen is unavailable it presents in the pane.
- Tested on macOS in a separate Obsidian vault. This version uses internal Canvas methods and CSS selectors that may change with Obsidian releases. If controls disappear after an update, disable Atelier to return to native Canvas.
