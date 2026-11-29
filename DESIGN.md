---
name: OrbIt Command Center
description: Desktop app that hangs content on a 5-screen info-orbs device, set out as a small gallery wall
colors:
  graphite: "oklch(24% 0.006 255)"
  graphite-muted: "oklch(46% 0.008 255)"
  gallery-white: "oklch(97.4% 0.002 255)"
  label-stock: "oklch(99.5% 0.001 255)"
  side-room: "oklch(94.6% 0.004 255)"
  pencil-line: "oklch(45% 0.01 255 / 16%)"
  wash: "oklch(45% 0.01 255 / 7%)"
  dark-glass: "oklch(15% 0.003 255)"
  signal: "oklch(50% 0.08 62)"
  signal-active: "oklch(42% 0.08 60)"
  trim: "oklch(74% 0.065 72)"
  trim-edge: "oklch(63% 0.07 65)"
  marker-orange: "oklch(64% 0.17 45)"
  marker-ink: "oklch(50% 0.16 42)"
  live-green: "oklch(55% 0.12 150)"
  alert-red: "oklch(52% 0.19 27)"
  after-hours-wall: "oklch(21% 0.005 260)"
  after-hours-label: "oklch(25.5% 0.006 260)"
  after-hours-side-room: "oklch(18% 0.005 260)"
  after-hours-ink: "oklch(92% 0.004 255)"
  after-hours-muted: "oklch(72% 0.006 255)"
  after-hours-pencil-line: "oklch(90% 0.01 255 / 13%)"
  after-hours-wash: "oklch(90% 0.01 255 / 7%)"
  after-hours-glass: "oklch(11% 0.003 260)"
  after-hours-signal: "oklch(76% 0.08 72)"
  after-hours-signal-active: "oklch(84% 0.07 74)"
  after-hours-trim: "oklch(50% 0.055 68)"
  after-hours-trim-edge: "oklch(40% 0.045 64)"
  after-hours-orange: "oklch(72% 0.16 50)"
  after-hours-marker-ink: "oklch(76% 0.15 52)"
  after-hours-live-green: "oklch(72% 0.13 150)"
  after-hours-alert-red: "oklch(70% 0.17 27)"
  lamp-light: "oklch(94% 0.01 250 / 7%)"
typography:
  headline:
    fontFamily: "Archivo, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 650
    lineHeight: 1.15
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Archivo, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 650
    lineHeight: 1.2
  space-tab:
    fontFamily: "Archivo, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
    fontSize: "1rem"
    fontWeight: 500
  wall-label:
    fontFamily: "Archivo, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 650
    lineHeight: 1.25
  wall-label-detail:
    fontFamily: "Archivo, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.3
  group-label:
    fontFamily: "Archivo, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 650
    letterSpacing: "0.08em"
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: "24px"
  label:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 500
  mono:
    fontFamily: "ui-monospace, 'Cascadia Code', Consolas, 'SFMono-Regular', monospace"
    fontSize: "0.8125rem"
    fontWeight: 400
    letterSpacing: "0.02em"
    fontFeature: "tnum"
  reading:
    fontFamily: "ui-monospace, 'Cascadia Code', Consolas, 'SFMono-Regular', monospace"
    fontSize: "3rem"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.02em"
    fontFeature: "tnum"
rounded:
  label: "2px"
  control: "4px"
  panel: "6px"
  pill: "999px"
  work: "50%"
spacing:
  xs: "0.25rem"
  sm: "0.5rem"
  md: "0.75rem"
  lg: "1.25rem"
  xl: "2rem"
components:
  button:
    backgroundColor: "{colors.label-stock}"
    textColor: "{colors.graphite}"
    rounded: "{rounded.control}"
    padding: "0.6em 1.2em"
  button-apply:
    backgroundColor: "{colors.graphite}"
    textColor: "{colors.gallery-white}"
    rounded: "{rounded.control}"
    padding: "0 0.6rem 0 0.9rem"
    height: "2rem"
  button-apply-hover:
    backgroundColor: "{colors.signal-active}"
  apply-count:
    backgroundColor: "{colors.marker-orange}"
    textColor: "{colors.graphite}"
    rounded: "{rounded.pill}"
    height: "1.3rem"
  input:
    backgroundColor: "{colors.label-stock}"
    textColor: "{colors.graphite}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
  space-tab:
    textColor: "{colors.graphite-muted}"
    typography: "{typography.space-tab}"
    padding: "0 0.75rem"
    height: "3rem"
  space-tab-selected:
    textColor: "{colors.graphite}"
  screen-work:
    backgroundColor: "{colors.dark-glass}"
    rounded: "{rounded.work}"
    width: "150px"
  wall-label:
    backgroundColor: "{colors.label-stock}"
    textColor: "{colors.graphite}"
    typography: "{typography.wall-label}"
    rounded: "{rounded.label}"
    padding: "0.4rem 0.55rem 0.45rem"
    width: "150px"
  shelf-thumb:
    backgroundColor: "{colors.dark-glass}"
    rounded: "{rounded.work}"
    size: "64px"
  control-picker-option:
    backgroundColor: "{colors.label-stock}"
    textColor: "{colors.graphite}"
    rounded: "{rounded.control}"
    height: "2.5rem"
  app-menu-item:
    textColor: "{colors.graphite}"
    rounded: "{rounded.control}"
    padding: "0 0.65rem"
    height: "2.1rem"
  app-menu-item-hover:
    backgroundColor: "{colors.wash}"
  appearance-mode:
    textColor: "{colors.graphite}"
    rounded: "{rounded.control}"
    padding: "0 0.6rem"
    height: "2rem"
  appearance-mode-active:
    backgroundColor: "{colors.graphite}"
    textColor: "{colors.gallery-white}"
  accent-swatch:
    backgroundColor: "{colors.trim}"
    rounded: "{rounded.work}"
    size: "28px"
---

# Design System: OrbIt Command Center

## Overview

**Creative North Star: "The Hanging Plan"**

The orb is treated as a small gallery wall. Its five round screens hang at one sightline across the top left of the Screens space. Each sits over a printed wall label that says what it shows and where the content comes from. Under the wall runs a strip of trim, the room's accent colour, and below it a shelf holding the Library items that fit the selected screen, and down the right is a quieter side room with that screen's settings. Owners hang work from their collection and edit it in place. The rest of the interface is deliberately plain, so the five screens are what stands out.

The materials are physical and few: a clean, nearly neutral gallery white, graphite ink, white label stock, black glass for a screen that's off, one trim colour the owner chooses (oak unless they pick another), and one marker orange that only ever means "changed here, not on the orb yet". The neutrals carry no warmth or tint of their own, so the screens and the trim carry the colour. Light mode is the gallery by day. Dark mode is the same room after hours: a neutral charcoal wall, label stock one step lighter, and a faint neutral pool of lamp light over each work. Both themes are first-class and are built from the same token names.

The world refuses the category default, a dark sidebar dev-tool with a stacked rail of every feature. It also avoids generic SaaS dashboard polish and toylike smart-home chrome, which PRODUCT.md rules out.

The **Library** and **Feeds** follow the Screens space's arrangement: what's there (works hung in a grid, or live readings in a list) on the left, the picked one's details in a side room down the right. The **Orb** space is a record, like the one a collection keeps for an object: sections of label/value pairs divided by hairlines.

**Key Characteristics:**
- Four spaces (Screens, Library, Feeds, Orb) set like room names on a floor plan; the current one carries a rule in the accent under it.
- Only works cast a shadow: the five screens, and the round works standing for them (shelf thumbs, Library works and previews, the Orb portrait), plus layers that float above the page. Every control and panel is pinned flat.
- Wall labels in Archivo. Controls and body text stay in the platform sans, and mono is kept for live device data.
- State is shown as marks as well as colour: a filled dot means it's on the orb, and a hollow orange ring means it changed here.
- The accent is the room's trim: six choices (Oak by default, Slate, Sage, Plum, Graphite, Cyan), none of them orange.
- Near-neutral OKLCH neutrals (hue 255 by day, 255 to 260 after hours, chroma 0.001 to 0.01) in both themes. No browns, no warm cast.

## Colors

The palette is clean and restrained: a near-neutral gallery-white family with graphite ink, one trim colour the owner picks, and three status colours that each keep one meaning.

### Primary
- **The Trim** (`trim`, `trim-edge`, after hours `after-hours-trim`, `after-hours-trim-edge`): the room's accent as a broad band. It fills the 8px strip under the wall (6px in the tray flyout, plus its pointer under the picked screen) and the strip in the Appearance preview, with a 1px `trim-edge` line at its foot. The frontmatter values are Oak's, the default.
- **Signal** (`signal`, `signal-active`, after hours `after-hours-signal`, `after-hours-signal-active`): the same accent as a thin line, kept darker by day and lighter after hours so it stands out from the wall. It draws the active tab's underline (space tabs and Library tabs), the selected screen's ring, picked labels and rows, the selected picker option, focus outlines and the editor's save button. Apply's hover fill is `signal-active`.
- **The six accents** live in `src/lib/theme.ts` (`ACCENTS`), each with light and dark `signal`, `active`, `trim` and `edge` tones: Oak (hue 60 to 74, the default), Slate (250 to 252), Sage (148 to 150), Plum (330), Graphite (255, near-zero chroma) and Cyan (208 to 210). `useApplyTheme` writes the chosen set to `--color-signal`, `--color-signal-active`, `--color-trim` and `--color-trim-edge` on the root. Older stored accents migrate (theme store v2): teal becomes Sage, violet becomes Plum, everything else becomes Oak.

### Secondary
- **Marker Orange** (`marker-orange`, after hours `after-hours-orange`): means "changed, not on the orb yet" and nothing else. It is used for the hollow state ring on a changed screen's label, the count badge on Apply, and the text-selection tint. **Marker Ink** (`marker-ink`, after hours `after-hours-marker-ink`) is the same hue darkened enough to read as text. It colours a changed screen's label detail line and the text caret.

### Tertiary
- **Live Green** (`live-green`, after hours `after-hours-live-green`): the device is connected. It appears as the dot beside the device name in the top bar.
- **Alert Red** (`alert-red`, after hours `after-hours-alert-red`): errors and destructive buttons (Delete, Discard changes).

### Neutral
- **Graphite** / **After-hours Ink** (`graphite`, `after-hours-ink`): text, and the fill of Apply, the active Appearance mode and the active profile tag in the flyout. It is ink, not the accent.
- **Gallery White** / **After-hours Wall** (`gallery-white`, `after-hours-wall`): the ground of the wall, the top bar and the status bar.
- **Label Stock** (`label-stock`, `after-hours-label`): wall labels, fields, buttons, menus and dialogs.
- **Side Room** (`side-room`, `after-hours-side-room`): the settings panel beside the wall, one step off the ground.
- **Graphite Muted** / **After-hours Muted** (`graphite-muted`, `after-hours-muted`): secondary text, hints, unselected tabs and the label detail line.
- **Pencil Line** (`pencil-line`, `after-hours-pencil-line`): every hairline (control edges, label edges, panel dividers). **Wash** (`wash`, `after-hours-wash`): pressed and open-menu backgrounds, and a menu row on hover.
- **Dark Glass** (`dark-glass`, `after-hours-glass`): the face of a screen or shelf thumb before its preview paints.
- **Lamp Light** (`lamp-light`): exists only after hours (transparent by day). It is a faint neutral radial pool on the wall above and behind each screen that fades out before the label.

### Named Rules
**The Marker Rule.** Marker orange means one thing: a change that hasn't been applied to the orb. It is never used as an accent, a hover, a brand colour or decoration. If something orange isn't waiting to be applied, it's a bug.

**The Trim Rule.** The accent is the room's trim, and only the trim and the selection lines take it. Broad bands (the strip, the pointer, the preview strip) use the `trim` tone; thin lines (rings, tab rules, focus, picked edges) use the `signal` tone. Neutrals, status colours and graphite fills never follow the accent.

**The Same Room Rule.** Dark mode isn't an inverted light mode. It is the same room after hours, so it keeps the same token names, the same neutral hue band (255 to 260, no browns), the same orange and the same accent in its after-hours tones, and adds a faint lamp light. Any new neutral token needs a value in the light block and the two dark blocks (system preference and the forced `data-theme="dark"`) in `src/styles/gallery.css`; any new accent tone needs a light and a dark value in `src/lib/theme.ts`.

## Typography

**Display Font:** Archivo (self-hosted variable woff2, weights 400–700, latin and latin-ext subsets, in `src/assets/fonts`), falling back to the platform sans.
**Body Font:** the platform sans stack (`-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif`).
**Label/Mono Font:** `ui-monospace, 'Cascadia Code', Consolas, 'SFMono-Regular', monospace`.

**Character:** Archivo is the type printed on the gallery's walls. It is a compact grotesk used at 650 for labels and headings. The platform sans is what you operate with, so controls look native to the desktop.

### Hierarchy
- **Headline** (650, 1.375rem, −0.01em): the editor's title in its trail and each space's heading.
- **Title** (650, 1.125rem): the settings panel's headings ("Screen 4 shows", "Custom settings").
- **Space tab** (500, or 650 when selected, 1rem): the four spaces in the top bar.
- **Wall label** (650, 0.8125rem, line-height 1.25): the control name on each label. The **detail line** (400, 0.75rem, 1.3, clamped to two lines) under it comes from `wallLabelDetail()` and reads like "Drawing “Status”", "Following btc", "Chicago".
- **Group label** (650, 0.75rem, 0.08em tracking, uppercase): the heading of a group (shelf, control-picker group, Orb space section, profile menu). It is the heading itself, never a line placed above another heading.
- **Body** (400, 16px / 24px): running text, inputs and buttons.
- **Label** (500, 0.8125rem): field captions and hints.
- **Mono** (0.8125rem, tabular numbers): screen index, feed ids, status bar readings and the JSON editor.
- **Reading** (mono, 3rem, 600): the one live value the Feeds side room shows for the picked feed. It's the only display-size number in the app; the list's values use mono at `--text-md`.

### Named Rules
**The Printed / Operated Rule.** Archivo is for what the wall prints: labels, headings, tabs, the editor trail and shelf names. Anything you click or type into (buttons, inputs, selects, picker options) stays in the platform sans.

**The Never-Shrink-Input Rule.** Inputs, selects and textareas never go below 16px (`--text-base`), even inside a 13px field caption. This rule carries over from the previous system and `.field input/select/textarea` still enforces it.

**The One Mono Rule.** Monospace means "this is data from the device or a feed": the screen index, a feed id in a label, IP, uptime, heap, RSSI, and raw JSON. It is never used for decoration.

## Layout

The Screens space is a grid: the wall and shelf in a fluid column on the left, and the side room on the right (`minmax(340px, 400px)`).
- **Wall:** five columns of equal width with a 1.25rem gap, `max-width: 860px`, centred, and 2rem gutters. Screens are fluid up to 150px square and all sit on one sightline. The trim strip (8px) runs under them out to the gutters.
- **Shelf:** a rack that fills automatically (`minmax(88px, 1fr)`) of 64px round thumbs with names. The item currently on the screen is ringed, and "New drawing" or "Add files" closes the row as a dashed circle.
- **Side room:** a compact "Screen N shows [preview] [name] [Change]" row. Change opens the grouped picker (Clocks / Data / Media / Other, two columns). The control's settings follow, divided by a hairline.
- **Editors** (drawing, clock face) open full-window over the space they came from. They have a header with Back, a trail ("Screens / Screen 4 / Status"), and a centred stage up to 1200px wide.
- **Library:** a bar with the heading and collection tabs (Pictures / Drawings / Clock faces, each with a mono count; only the collections the firmware can show), over a grid of works (`minmax(132px, 1fr)`, 112px circles, 1.75rem / 1.25rem gaps) and a side room (`minmax(300px, 360px)`) with the picked work's details. The grid and the side room scroll apart. Below 860px the side room drops under the grid, and picking a work scrolls it into view.
- **Feeds:** a bar with the heading and one line on what feeds are, over the Library's two columns: a list on the left (grouped This PC / Other apps / Not publishing; every row on one column grid of name, reading, range bar, age and screens) and the side room on the right with the reading, how fresh it is, Show on a screen, and "Add your own" (the address other apps post to, with an example to copy) at its foot. Below 860px the range bar column goes and the side room drops under the list.
- **Orb:** a bar with the firmware name, address, and Read the layout again / Disconnect at the right, over "On the orb" (the five screens as the orb has them now, 72px discs with their number and control, applied state only) and a two-column record (Now, What it is) and full-width sections (What it can show, as small flat printed tags on a wash with no edge, so they never read as buttons; Its buttons, on firmware that takes presses). Up to 1100px wide; one column below 860px.
- **Tray flyout** (400×640): the same wall at a quick visit's size. Orb name and signal; profiles as quiet tags (the active one filled graphite); five 58px screens on the wall with a 6px trim strip under them and a trim pointer (16×8px) hanging from it under the picked screen; then the side room's tone holding a compact shelf (its "New" slots, like every editor opened in the flyout, hand over to the main window, which opens the editor on that screen; if one is already open there, it stays and a notice says to finish it first), the picked screen's settings and the feeds; Discard all and Apply with its count along the foot.
- **Top bar** (3rem): app mark, tabs, then device, profile menu, Discard all and Apply on the right. When nothing is pending, Apply is replaced by "Orb matches what you see". The **status bar** at the bottom holds device readings.
- **Responsive:** below 1240px the app name is hidden and below 1000px the device name is hidden (the status bar still shows it). Below 900px the side room drops under the shelf. Below 860px the tabs move to their own row under the bar, so Apply keeps the top-right corner.

Spacing rhythm: 0.25 / 0.5 / 0.75 / 1.25 / 2rem. The 1.25rem step sets gaps and the 2rem step sets gutters.

## Elevation & Depth

Depth is mostly hybrid and comes from tone. Shadows are neutral, never brown. The ground and the side room sit one lightness step apart and are divided by pencil-line hairlines. Real shadow is limited to the works on the wall and to layers that float above the page.

### Shadow Vocabulary
- **Work** (`--shadow-work`: `0 10px 22px -6px var(--color-shadow), 0 2px 4px oklch(25% 0.02 255 / 10%)`, where `--color-shadow` is a neutral `oklch(25% 0.02 255 / 16%)`; deeper after hours, at hue 260): the five hung screens. A shelf thumb carries a smaller version (`0 6px 14px -4px var(--color-shadow)`).
- **Float** (`--shadow-float`: `0 12px 32px oklch(25% 0.02 255 / 18%)`): the profile menu panel and the app menu. Older floating layers (drawer, dialog, toast, settings menu) keep their own soft shadows from `App.css`.
- **Selection ring** (not a shadow but drawn with one): a gap the colour of the wall, then a 2px ring in the accent (`0 0 0 5px bg, 0 0 0 7px signal` on a screen, a 3px gap and 5px ring on a shelf thumb).

### Named Rules
**The Only Works Cast Shadows Rule.** Controls (buttons, inputs, selects, textareas) are label stock pinned flat, with a hairline edge and `box-shadow: none`. Panels and sections never get a shadow. A shadow means either "a work on the wall" or "this floats above the page". This tightens the old Flat Panel rule, which still allowed shadows on buttons.

## Shapes

- **Works are circles** (50%): screens, shelf thumbs, the current-content preview, the "new" dashed circle and the Appearance preview's screens. The circle belongs to the hardware, and nothing else on the page is round except small marks, the Apply count pill and the accent swatches (which stand for the trim).
- **Labels are nearly square** (2px): card stock, not a chip.
- **Controls** use a 4px radius and **floating panels** use 6px. Corners stay tight everywhere, with no bubbly radii.
- **Rules, not boxes:** the selected tab is shown with a 2px underline in the accent, the wall's foot with an 8px trim strip, and the editor header with a hairline under it.

## Components

### Buttons
- **Shape:** 4px radius with a 1px pencil-line edge and no shadow.
- **Default:** label stock with graphite text. On hover, the edge darkens to 38% graphite. Focus-visible shows a 2px accent outline offset by 1px. Disabled buttons are at 50% opacity.
- **Apply (the one filled button):** graphite fill with wall-coloured text, 2rem tall. It carries the pending count as a marker-orange pill with dark text. On hover the fill moves to the accent's `signal-active` tone.
- **Quiet:** Discard all, Change, Undo this screen and the profile trigger have no fill.
- **Editor save** ("Save and use on screen 4"): filled with the accent.
- **Destructive:** alert-red text and edge.

### Wall label (signature)
- Label stock card up to 150px wide, 2px radius, hairline edge, Archivo.
- The first line holds the mono index, the control name (650) and a state mark at the right. The second line is the detail in muted text (mono when it names a feed).
- **Changed:** the mark becomes a hollow orange ring and the detail line turns marker ink. **Selected:** the edge takes the accent at 70%.
- In the tray flyout the label loses its card and detail line and keeps only the index and name (two lines at most, centred); a change not applied puts the hollow mark and marker ink on the name.

### Library work and details
- **Work:** a 112px circle with the work shadow, lifting 3px on hover and ringed in the accent when picked, over a label (Archivo, 2px, hairline; the accent edge when picked) with the name and where it is.
- **Where it is:** "On screen 1" with a filled mark for screens the orb has; "Screen 4, not applied" with a hollow orange mark in marker ink for screens it's on only in a change not applied yet. The same split shows in the details.
- **New slot:** a dashed circle over a dashed label ("Add pictures", "New drawing", "New clock face"); pictures also drop anywhere on the collection.
- **Details (side room):** a 180px preview, Name (renames on Enter or leaving the field), facts, **Put on a screen**, then Crop… (pictures) or Edit (drawings, clock faces), then Delete….
- **Put on a screen:** five 2.5rem square controls (4px radius) with the mono screen index. Pressed (graphite fill) means the orb has the work on that screen; a marker-orange edge means it's there only in a change not applied yet. Each names what that screen shows now and what pressing it changes ("Screen 4 shows Custom: switch it to Pictures with Lake"), echoed in the hint under the row. Pressing hangs the work as a change and takes you to that screen on the wall.
- **Delete:** a quiet "Delete…" opens a confirm that says what happens to screens showing it; "Delete from the app" arms after 400ms so a double click isn't a decision, and the confirm scrolls into view.

### Feed row and reading
- **Row:** a full-width button on the list's column grid, divided from the next by a hairline: the feed id (mono, 600) over its label; the reading (mono, `--text-md`, right-aligned); a 4px range bar in graphite on a wash track; the age (mono, xs); and where it's shown, in the Library's applied/waiting marks. Picked: label-stock fill and an accent hairline inset. A feed not posted for over a minute steps back to muted ink (its bar fades further), and its details say it's gone quiet in graphite at 600, with the reading in muted ink. Never marker orange: that only means a change not applied.
- **Times:** a feed holding a moment in Unix seconds (a name ending in "At", like `claude.sessionResetsAt`; `lib/feedFormat.ts`) reads as how long until it ("2h 41m", "3d 6h", "passed"), with the moment itself under its name ("at Wed 9:44 PM"). It has no range bar, and in place of Show on a screen a note says a gauge can't show a time; gauges' feed lists and the gauge shelf leave times out. The value column cuts any long reading with an ellipsis rather than spilling into the bar.
- **Reading:** the id, the value in the Reading style, the publisher's label, a 6px range bar with its ends under it. Each new value settles in (a 4px drop and fade-up over 0.4s; none under reduced motion).
- **Show on a screen:** the Library's Put on a screen control; pressing makes that screen a gauge following the feed (a gauge keeps its style and only changes what it follows).
- **Add your own:** the example command on one line in a label-stock block, scrolling sideways rather than breaking mid-argument.
- **On the Screens shelf:** a Gauge screen's shelf carries the feeds as 64px discs showing their live readings; the one it follows is ringed.

### Screen (hung work)
- A black-glass circle with the work shadow. On hover it lifts 3px. When selected it shows a wall-coloured gap plus a 2px accent ring. Unselected screens stay at full strength, because every work on a wall is still a work.
- **Motion:** a screen whose content changes settles once (a 6px drop, 0.45s, `cubic-bezier(0.16, 1, 0.3, 1)`). Editors rise 14px into place (0.4s), and the space they covered settles back on return (0.35s). Under reduced motion all of these are turned off.

### Inputs / Fields
- **Style:** label stock, 4px radius, hairline edge, 16px text, orange caret.
- **Focus:** the edge and a 2px outline both take the accent.

### Navigation
- **Space tabs:** Archivo at 1rem with no box, in muted ink. The selected tab is graphite at 650 with a 2px accent (`signal`) rule on the bar's bottom edge. The Library's collection tabs work the same way. When no device is connected, the tabs are inert at 45% opacity.
- **Editor header:** Back to [where you came from] plus a slash-separated trail. If there are unsaved changes, the first press of Back turns the button into "Discard changes".

### Control picker
- Group labels (Clocks / Data / Media / Other) over a two-column grid of 2.5rem label-stock options. The selected option gets an accent edge plus a 1px inset accent ring and 650 weight.

### App menu
- The icon at the top left opens a menu of plain rows, not bordered buttons: full width, 2.1rem tall, platform sans at 500, no edge, on label stock with the float shadow and a 6px radius.
- **Hover / focus:** a wash fills the row; keyboard focus adds a 2px inset accent ring. A hairline divides the orb's actions (Refresh from orb, Disconnect) from the app's (Appearance…, About…).
- The profile menu keeps its own treatment.

### Appearance panel
- Opened from the app menu, with "‹ Settings" to go back. Section headings use the group-label style.
- **Mode:** three buttons (Light, Dark, System), 2rem tall with no fill; the active one is filled graphite with wall-coloured text.
- **Accent:** six 28px circular swatches, each filled with that accent's light `trim` tone. The chosen one has a 2px label-stock gap and a 2px graphite ring, and its name shows at the right of the section heading.
- **Preview:** three 40px screens on a patch of wall over a 6px strip of the trim, the middle one ringed in the accent, captioned "Trims the shelf, the selected screen and the active tab."

### State marks
- A 9px dot. Filled (40% graphite) means it's on the orb. A hollow ring with a 2px marker-orange edge means it changed here. The same mark appears beside "Orb matches what you see" in the top bar. Inside text lines (the Library's and Feeds' "where it is", a flyout label) it shrinks to 7px, filled at 45% graphite, the hollow ring the same.

## Do's and Don'ts

### Do:
- **Do** use marker orange only for unapplied changes, in both themes.
- **Do** give every new colour token a light value and both dark values (system preference and the forced `data-theme="dark"`), and every accent a light and a dark set of `signal`, `active`, `trim` and `edge`.
- **Do** keep neutrals near-neutral (hue 255 to 260, chroma 0.01 or less) and let the screens and the trim carry the colour.
- **Do** use the `trim` tone for broad bands and the `signal` tone for thin lines.
- **Do** set printed things (labels, headings, tabs) in Archivo and keep controls in the platform sans.
- **Do** keep inputs at 16px or larger.
- **Do** keep shadows to the hung works, shelf thumbs and floating layers. Pin everything else flat with a hairline.
- **Do** keep a label's detail line specific ("Drawing “Status”", "3 pictures, every 30s") rather than repeating the control name.
- **Do** switch off the settle and rise motion under `prefers-reduced-motion`.

### Don't:
- **Don't** offer orange or amber as an accent, because it would read as "not applied".
- **Don't** warm the neutrals or the shadows (no browns or beige); oak lives only in the accent's tones.
- **Don't** fill buttons or panels with the accent beyond the editor's save button and Apply's hover.
- **Don't** add a stacked sidebar of every feature. The spaces are reached from the top bar.
- **Don't** put a shadow on buttons, inputs, panels or sections.
- **Don't** use monospace for anything that isn't device or feed data.
- **Don't** round corners past 6px on anything that isn't a circular work, mark or the count pill.
- **Don't** dim unselected screens when one is selected.
