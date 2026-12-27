# Trigger rules

Rules for adding or changing a trigger in GD Place. Check the code before relying on any line here. How to add a trigger step by step: `trigger-howto.md`.

## Popup UI
- Never draw a sprite (in CSS, SVG, canvas or a text symbol). Use the game sprites already in `public/gd` (taken from web-dashers, see `WEB_DASHERS_NOTICE.md`); if one is missing, take it from that repo or ask.
- Match the game's screen for that trigger. If a screenshot of the game's popup is missing, ask for it. Do not invent a layout.
- Dialogs use `GDDialog`. The info button opens the game's help text as a notification. Use `infoAt="title"` for the top-left layout, `infoAt="right"` for nested dialogs.
- Gold labels use `GDText font="gold"`. White Pusab labels (checkbox captions) use `GDText font="white"` / `GDCheckbox labelFont="white"`.
- Grey buttons are `GDButton color="grey"` with `fixedWidth` and `fixedHeight`, all the same size inside a group. The selected state of a choice button is `color="blue"`.
- Every text input in Pusab needs `line-height: 2`. With a smaller line height Chrome cuts the top of the letters.
- A stretched sprite button (`GDButton` blue or grey) fills the middle with a flat colour under the sprite. That colour must be clipped to `content-box` with side padding smaller than the sprite corner, or square corners show outside the rounded outline.
- Number inputs are text inputs. Accept `,` and `.` as the decimal separator and always show a dot.
- HEX values are shown in capitals.
- Opacity cannot go below 0.2 (the server rejects less).
- Every clickable button carries the `wiggle_button` class. Do not give a button its own `transition` on `scale`/`transform`. If a button needs a `transition` for another property, list `scale` and `filter` in it too, using `var(--bounce-out)`, and give the hover and active states their own transition line.
- Centre buttons with the `translate` property, not `transform: translate(...)`, so the hover scale keeps the centre.

## Easing
- Every popup with an easing has a gear beside it that opens `EasingDialog`: all curves with a moving preview, the duration and the ease rate.
- With easing None the ease rate is dimmed and cannot be changed.
- The curves live in `src/editor/easing.ts` (`EaseProgress`), shared by playtest and the preview. The rate is GD key 85 and has its own slot in each trigger (0 = the usual 2).
- Scale layout: 0 scale x, 1 duration, 2 easing, 3 touch, 4 spawn, 5 multi, 6 scale y, 7 center, 8 rate, 9 div x, 10 div y, 11 only move, 12 relative scale, 13 relative rotation. Keys 150/151, 153/154, 133, 577, 452 (checked against the gmdkit package). A scale trigger multiplies the size the group has now. Relative Scale is saved and exported but not yet played in playtest.

## Trigger values
- A trigger stores its settings in `trig`, a comma separated list read with `TriggerValue(index, default)`. The server accepts at most 12 values for colour triggers. Changing the layout needs the Worker regex and `validateObject` checked.
- Colour trigger layout: 0 fade, 1 channel, 2 copy colour, 3 player colour (0/1/2), 4 touch, 5 spawn, 6 multi, 7 copy channel, 8 hue, 9 saturation, 10 brightness, 11 bits (1 = not legacy HSV, 2 copy opacity, 4 saturation add, 8 brightness add).
- Special colour channels: BG 1000, G1 1001, G2 1009, Line 1002, Obj 1004, 3DL 1003, MG 1013, MG2 1014.
- A new Colour trigger (899) starts at Color ID 0, with `trig` `0,0`, set where the object is picked in the editor (`NewObjectTrigValues`). Old triggers with empty `trig` keep their old target (BG or ground).
- The Color ID and Channel ID plus/minus buttons only step through 1 to 999. Special channels are chosen only from the Special Color Select dialog.

## Touch, Spawn and Multi
- Touch Trigger and Spawn Trigger are mutually exclusive: turning one on turns the other off.
- The Multi Trigger checkbox appears when Touch Trigger or Spawn Trigger is on, in the same place for both, and is cleared when both are off.
- A Touch Trigger draws a teal square around its own object, 30 units from the centre on every side (60 x 60), in the editor. Playtest fires the trigger when the player centre is inside that square.
- Touch fires once per entry unless Multi Trigger is on. Spawn triggers fire when a Spawn trigger calls their group, once unless Multi Trigger is on.

## Group ID and names
- A group trigger popup uses `GDGroupId` with `freeGroup` (teal Next Free button) and `showFind` (green Search button). Search opens `GroupNamesDialog`. The name of the chosen group shows in green under the Group ID.
- Group names are stored in the browser through `src/editor/groupNames.ts`.
- A name belongs to one group only. Typing a name another group already uses shows "Name used by ID <id>" under the dialog and Add does nothing. Typing a new name for a group that already has one shows `ID <id> already named "<name>" - Add will rename it`.
- The Sort button cycles ID, Name, Use. Use sorts the most used group first, counting objects in the group and group triggers that target it.
- Use on a row sets the Group ID of the trigger popup and closes the names dialog, which returns to that popup.
- The popup follows the game's layout from a screenshot of that trigger: `AlphaTriggerPopup.svelte` is the model for a group trigger popup.

## Labels on the placed trigger
- The label sits on the trigger sprite, in Pusab white with a black outline.
- Colour triggers, and Pulse triggers aimed at a channel, show the channel number, or the special channel name (BG, G1, G2, Line, Obj, 3DL, MG, MG2, P1, P2).
- Triggers that target a group always show the group, including 0. Other triggers show the number only when it is above 0.

## Playtest
- Every setting a popup can change must work in playtest, or the person who asked for it must be told it does not yet. Do not leave a setting that silently does nothing.

## Export and import
- Export (`exportGmd.ts`) and import (`importLevel.ts`) must keep the game's own object keys exactly. Never invent, renumber or reuse a key for something else.
- A new trigger setting is added to export and import together, with the same key in both, in the same change.
- Keys already used in the code: 7/8/9 colour red/green/blue, 10 fade or duration, 23 target colour channel, 35 opacity, 17 blending, 51 target group, 56 activate, 63 spawn delay, 68 degrees, 11 touch triggered, 62 spawn triggered, 87 multi trigger, 15 Player Color 1, 16 Player Color 2, 50 copied colour channel, 49 copied colour HSV text, 60 copy opacity.
- Key numbers were checked against the MIT licensed key table in SPWN-language (`libraries/std/constants.spwn`). Check new keys there before using them.
- The HSV text (key 49) is `hue a saturation a brightness a saturation-add a brightness-add`, for example `0a1a1a0a0`.
- If the real key of a setting is not known, do not guess it. Leave the setting out of export and import and write `TODO: verify` here. Not exported or imported yet: the Colour trigger Legacy HSV box (its key is not confirmed; key 48 in the table belongs to the Pulse trigger).

## Every push
- Add or merge a player-facing line in `src/updatelog.ts`. Small updates on the same day go under one entry for that date.
