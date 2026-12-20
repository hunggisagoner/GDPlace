// Update log shown by the scroll button (top-left, under the music button).
// Add a new entry at the TOP of the list for every update: the newest entry is the one that makes the
// little red "!" appear on the button for players who have not read it yet.
export type UpdateEntry = {
    version: string
    date: string
    title: string
    changes: string[]
}

export const UPDATE_LOG: UpdateEntry[] = [
    {
        version: "2.1.15",
        date: "Dec 20, 2026",
        title: "Warp buttons and bounce",
        changes: [
            "Warp buttons now work like in Geometry Dash: Lock keeps the object in place while rotating, Anchor keeps the opposite corner or side still while you drag, and Grid snaps the size to the grid with a small click. Position lock is off by default.",
            "The Scale panels are smaller, stay attached to the object and the number boxes are now soft rounded boxes.",
            "The layer selector sits a little lower so the Place button no longer covers it.",
            "In Warp, the corner buttons now scale the object when dragged in any direction: left, right, up or down.",
            "The News window and other windows now pop open with an elastic bounce, and buttons grow and bounce back when pressed, like in Geometry Dash.",
        ],
    },
    {
        version: "2.1.14",
        date: "Dec 19, 2026",
        title: "Warp controls",
        changes: [
            "In Warp, dragging a corner now scales the whole object in any direction.",
            "The side buttons only change the width or only the height, depending on which side you drag. The circle in the middle is the point the object rotates around.",
        ],
    },
    {
        version: "2.1.13",
        date: "Dec 19, 2026",
        title: "Glow, particles and music preview",
        changes: [
            "Objects that have a glow in Geometry Dash now show it in the editor.",
            "Orbs, pads and portals now show their particles in the editor. You can turn them off with the Particle button in the View tab.",
            "While the music plays, the green line now triggers colour, move, rotate, scale, alpha, toggle and spawn triggers as it passes them.",
            "Exported levels now keep Scale X/Y, Warp, trigger settings, colours and object options.",
            "Playtest hitboxes now follow Scale X/Y and Warp.",
        ],
    },
    {
        version: "2.1.12",
        date: "Dec 19, 2026",
        title: "Edit fixes",
        changes: [
            "Deselecting now undoes any edits you made but did not place yet, so objects no longer stay changed until you refresh.",
            "Warp now lets you drag each corner of an object on its own, just like the Geometry Dash editor. The Warp buttons and the Scale panels sit right above the object and move with it.",
            "The Scale button resizes the whole object with one slider, and Scale X/Y has separate X and Y sliders. The padlock uses the Geometry Dash warp lock icon.",
        ],
    },
    {
        version: "2.1.11",
        date: "Dec 18, 2026",
        title: "Scale, Scale X/Y and Warp",
        changes: [
            "Scale, Scale X/Y and Warp now work: select an object, open the Edit tab and tap the button.",
            "Scale and Scale X/Y open a panel with sliders, values and reset buttons, just like the Geometry Dash editor. Warp shows the Geometry Dash handles around the object: drag the corners and edges to scale, the rectangle handles to warp, and turn on the rotate button for a rotation handle.",
            "The padlock keeps every selected object in its place while it changes; unlock it to spread them out from the middle of the selection.",
        ],
    },
    {
        version: "2.1.10",
        date: "Dec 18, 2026",
        title: "Edit Group window",
        changes: ["The Edit Group window is tidier: the Z Order value is no longer hidden behind the OK button, and Editor Layer has its full name."],
    },
    {
        version: "2.1.9",
        date: "Dec 18, 2026",
        title: "Placing fixes",
        changes: [
            "Your name no longer disappears and slides in again after you place or edit something.",
            "With a wait time, tapping another spot now simply moves the block you are holding instead of showing an error.",
            "After you place a moved or edited object it is deselected cleanly.",
        ],
    },
    {
        version: "2.1.8",
        date: "Dec 18, 2026",
        title: "Popup fix",
        changes: ["The Select Color window of trigger objects now shows in full on phones."],
    },
    {
        version: "2.1.7",
        date: "Dec 18, 2026",
        title: "Place turns",
        changes: [
            "With a wait time you can now place only one block per turn.",
            "Everyone can edit triggers, orbs and portals on placed objects.",
            "Setting an object's group, layer or Z order does not use your place turn.",
            "Moving or editing a placed object asks you first, because it uses your place turn.",
        ],
    },
    {
        version: "2.1.6",
        date: "Dec 18, 2026",
        title: "News button",
        changes: ["Before you sign in, the News button sits in the top left corner, and it slides to its usual place once you sign in."],
    },
    {
        version: "2.1.5",
        date: "Dec 18, 2026",
        title: "Move objects & View tab",
        changes: [
            "Everyone can now select a placed object, move, rotate, flip or scale it, then press Place. It uses your normal wait time.",
            "Go to layer and the Edit group and Edit object buttons now work as soon as you select an object.",
            "Buttons you cannot use are now greyed out instead of showing a message.",
            "The View tab buttons for Hitbox, LDM, Ground, O.Info, Grid and Ignore Damage now work, and they were removed from Settings.",
            "The full screen button is now also shown before you sign in, and the sign-in hint moved to the corner.",
        ],
    },
    {
        version: "2.1.4",
        date: "Dec 17, 2026",
        title: "Editor shortcuts",
        changes: ["Added Geometry Dash editor shortcuts: Ctrl+C / Ctrl+V copy and paste, Delete removes the selection, Esc deselects, F1 / F2 switch object tabs, + / - zoom, and Enter starts a playtest."],
    },
    {
        version: "2.1.3",
        date: "Dec 17, 2026",
        title: "Orb & portal particles",
        changes: ["Orbs now have small coloured particles circling them in a playtest, and portals give off glowing particles like in the game."],
    },
    {
        version: "2.1.2",
        date: "Dec 17, 2026",
        title: "Toggle size & hitboxes",
        changes: ["The Toggle trigger is now the same size as the other triggers.", "Show hitboxes now also outlines portals.", "Selected objects stay green while you move them."],
    },
    {
        version: "2.1.1",
        date: "Dec 17, 2026",
        title: "Playtest fix",
        changes: ["Fixed the second playtest freezing with no buttons when Show hitboxes was on."],
    },
    {
        version: "2.1.0",
        date: "Dec 17, 2026",
        title: "Edit tab speed & look",
        changes: ["The Edit tab opens faster on busy levels.", "The Place button cooldown timer now fits inside the button.", "Gold titles now have the darker gold on top, like the game.", "The new-update mark sits closer to the News button.", "The News window is now as large as in the game."],
    },
    {
        version: "2.0.9",
        date: "Dec 17, 2026",
        title: "Edit tab on placed objects",
        changes: ["The Edit tab arrows and tools now work on objects you have selected: move them, then press Place to save the change.", "Fixed windows being cut short on small phone screens."],
    },
    {
        version: "2.0.8",
        date: "Dec 17, 2026",
        title: "Toggle trigger look",
        changes: ["The Toggle trigger is now red, and turns green when Activate Group is on."],
    },
    {
        version: "2.0.7",
        date: "Dec 17, 2026",
        title: "Triggers, effects & polish",
        changes: [
            "Triggers you have already placed or lined up can now be edited with Edit Object.",
            "Pads and orbs now burst with particles when you hit them in a playtest, and Show Hitboxes also outlines pads, orbs, portals, hazards and blocks.",
            "Your name now slides in at the top, and the Playtest stop and move buttons pop in and out.",
            "The full screen button on phones is bigger and easier to see, and the News window is smaller on phones.",
            "The fine move steps use a stronger yellow arrow.",
        ],
    },
    {
        version: "2.0.6",
        date: "Dec 16, 2026",
        title: "Edit tab tweaks",
        changes: ["The Edit tab now starts on the 1 block move step.", "The three fine move steps use plain yellow arrows.", "Removed the page dots under the object list."],
    },
    {
        version: "2.0.5",
        date: "Dec 16, 2026",
        title: "Placement fixes",
        changes: ["Fixed an error that stopped blocks from being placed.", "Deselect now also clears every block you have lined up before pressing Place."],
    },
    {
        version: "2.0.4",
        date: "Dec 16, 2026",
        title: "News window",
        changes: ["The News window is more compact on phones, and its corner decorations are larger."],
    },
    {
        version: "2.0.3",
        date: "Dec 16, 2026",
        title: "Z Order",
        changes: ["Edit Group now has a Z Order setting."],
    },
    {
        version: "2.0.2",
        date: "Dec 16, 2026",
        title: "New update window",
        changes: ["The update log is now a News window with a new icon, and the Latest tag has a spinning rainbow."],
    },
    {
        version: "2.0.1",
        date: "Dec 16, 2026",
        title: "Login fix",
        changes: ["Logging in with your Geometry Dash account should now fail less often."],
    },
    {
        version: "2.0.0",
        date: "Dec 16, 2026",
        title: "New editor tools & triggers",
        changes: [
            "Trigger windows now look like the ones in Geometry Dash: Spawn, Toggle, Move, Alpha and Colour (with a colour wheel and Color ID).",
            "New Edit Group, Object Options and Edit Special windows, plus Base / Detail colour channels.",
            "Gamemode portals now have a floor and a ceiling in the playtest. Turn on Free Mode in Edit Object to remove them.",
            "Orbs can be set to Multi Activate in Edit Special. New Gravity trigger.",
            "Swipe in the Edit tab now draws a selection box and selects every object inside it. Swipe in the Build tab only places objects.",
            "Editor layers go up to 9999, and Go To Layer jumps to the layer of the selected object.",
            "Copy + Paste puts the copy where the original is. Paste, Paste State and Paste Color only light up once you have copied something.",
            "You can scroll the object list with the mouse wheel.",
            "Changes to your name colour or badge now show up by themselves, without refreshing the page.",
        ],
    },
]
