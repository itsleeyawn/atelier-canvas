# Atelier Canvas

Make moodboards in Obsidian Canvas. Arrange references by color, crop without changing the originals, and turn a photograph into a palette of editable cards. Keep using your existing `.canvas` files.

**[Download the public beta](https://github.com/itsleeyawn/atelier-canvas/releases/tag/2.1.2)** · Desktop only · Obsidian 1.15.1 or later

![A light Obsidian canvas with five Hiroshige prints arranged around a cat looking across the Asakusa rice fields](images/overview.png)

## Install

1. Download [atelier-canvas.zip](https://github.com/itsleeyawn/atelier-canvas/releases/download/2.1.2/atelier-canvas.zip) and unzip it.
2. Place the `atelier-canvas` folder inside your vault’s `.obsidian/plugins/` folder. It should directly contain `main.js`, `manifest.json` and `styles.css`.
3. Restart Obsidian and enable **Atelier Canvas** under **Settings → Community plugins**.

Upgrading? Disable Atelier first and replace only the three plugin files. Keep `data.json` for your saved crops and layouts.

## Arrange a board

Select two or more image cards and click the grid icon on the right. Try **Sort → Brightness** and **Layout → Masonry** with two columns. The inspector updates the board as you edit.

![The dark Canvas inspector arranging four landscape prints by brightness in two masonry columns](images/arrange.png)

| Control | What it does |
| --- | --- |
| **Group** | Separate images by palette, temperature, orientation, texture and more. Drag groups into priority order. Each rule works within the group above it. |
| **Sort** | Order each group by hue, brightness, saturation or temperature. Use the arrow to reverse the order. |
| **Layout** | Choose aligned rows with Grid, fill the shortest column with Masonry, or place hues side by side with Color Map. |
| **Columns and Gap** | Adjust the number of columns and the space between cards. |

Only the selected cards move. Leave room around them for the new layout. Press **Esc** to close the inspector or use **Undo** to restore card positions.

### Add more references

Reselect an entire arrangement with your new images and click **Rearrange** to reuse its settings. If several complete arrangements are selected, the largest supplies the settings.

**An arrangement replaces any saved arrangements it overlaps.** If you rearrange five of seventeen cards, the other twelve stay in place and the original seventeen-card arrangement is forgotten. Undo restores positions only. Opening the inspector alone changes nothing.

## Work with images

- **Crop** — Double-click an image, zoom and drag, then choose **Apply**. Use **Reset crop** to restore the original framing.
- **Extract palette** — Select one or more images and click the palette icon. Atelier adds up to five native color cards with hex values. Analysis uses the full image, including areas outside a crop.
- **Present** — Click the play icon to fit the board and hide the controls. Press **Esc** to restore the previous view.

Hover near the right edge to reveal the controls. You can also right-click image cards or search for Atelier Canvas in the command palette. Assign shortcuts under **Settings → Hotkeys**.

## Files and privacy

Atelier analyzes images locally. It has no telemetry or external API calls. It works with local PNG, JPEG, WebP, GIF, AVIF, BMP and SVG image cards that Obsidian can decode.

Obsidian saves card positions and palette cards in the board. Atelier stores crop settings, arrangement rules, vault-relative board paths, card IDs and panel position in `.obsidian/plugins/atelier-canvas/data.json`. Your sync settings may copy that file to other devices. Keep it out of public repositories and bug reports. Sharing the board alone leaves original image framing intact.

## Beta notes

Tested on macOS. Windows and Linux are unverified. Atelier uses internal Canvas controls that may change with Obsidian updates. Run **Toggle moodboard styling in this pane** for the standard view, or disable the plugin if an update breaks the controls.

[Report an issue](https://github.com/itsleeyawn/atelier-canvas/issues) with your Obsidian version, operating system and steps to reproduce. Please remove private notes and file paths from screenshots.

## Credits and license

The screenshots show nineteenth-century woodblock prints by Utagawa Hiroshige from the Art Institute of Chicago’s public-domain collection. [Asakusa Rice Fields](https://www.artic.edu/artworks/13192), [Yoshiwara](https://www.artic.edu/artworks/18290), [Shirasuka](https://www.artic.edu/artworks/18307), [Kuwana](https://www.artic.edu/artworks/18329) and [Miya](https://www.artic.edu/artworks/18327).

Atelier Canvas is released under the [MIT License](LICENSE).
