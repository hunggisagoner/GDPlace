// The options of every trigger that has a GD style window. "slot" is the position of the value in the object's trig list
// (slots are only ever added at the end, so older levels keep their meaning).
export type FormNumber = { slot: number; label: string; min: number; max: number; def: number; slideMin?: number; slideMax?: number; step?: number }
export type TriggerForm = {
	title: string
	target?: string // label of the target group (stored in startMode); leave out when the trigger has no target
	help: string
	ids?: { slot: number; label: string }[] // extra group ids stored in trig
	numbers?: FormNumber[]
	choices?: { slot: number; label: string; names: string[]; def?: number }[]
	checks?: { slot: number; label: string; def?: number }[]
	easing?: number // slot of the easing id
	rate?: number // slot of the easing rate (0 = the usual one)
	colour?: [number, number, number] // slots of red, green, blue
	activation?: [number, number, number] // slots of touch, spawn, multi
}

export const EASING_NAMES = ["None", "Ease In Out", "Ease In", "Ease Out", "Elastic In Out", "Elastic In", "Elastic Out", "Bounce In Out", "Bounce In", "Bounce Out", "Expo In Out", "Expo In", "Expo Out", "Sine In Out", "Sine In", "Sine Out", "Back In Out", "Back In", "Back Out"]

export const PULSE_LEGACY_TIMES = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8]
export const PULSE_LEGACY_COLOURS = [0xffffff, 0xff0000, 0xff8000, 0xffff00, 0x00ff00, 0x00ffff, 0x0066ff, 0x8000ff, 0xff00ff, 0x000000]

const Shot = (slot: number, label: string, def: number, min: number, max: number, slideMin = min, slideMax = max, step = 0.05): FormNumber => ({ slot, label, def, min, max, slideMin, slideMax, step })

const Offset = (title: string, help: string): TriggerForm => ({
	title,
	help,
	numbers: [Shot(0, "Offset X", 0, -9999, 9999, -100, 100, 1), Shot(1, "Offset Y", 0, -9999, 9999, -100, 100, 1), Shot(2, "Move Time", 0, 0, 999, 0, 10)],
	easing: 3,
	rate: 7,
	activation: [4, 5, 6],
})

const Turn = (title: string): TriggerForm => ({
	title,
	help: "Turns the view of the camera.",
	numbers: [Shot(0, "Degrees", 90, -36000, 36000, -360, 360, 1), Shot(1, "Move Time", 1, 0, 999, 0, 10)],
	easing: 2,
	rate: 6,
	activation: [3, 4, 5],
})

const Area = (title: string, values: FormNumber[]): TriggerForm => ({
	title,
	target: "Target Group ID",
	help: "The effect is full near the middle of the screen and fades out over its length. Deadzone is the part that stays full. Length 0 means half the screen.",
	numbers: [...values, Shot(values.length, "Length", 0, 0, 9999, 0, 600, 1), Shot(values.length + 1, "Deadzone", 1, 0, 1)],
	activation: [values.length + 2, values.length + 3, values.length + 4],
})
const AreaMove = [Shot(0, "Move X", 0, -9999, 9999, -300, 300, 1), Shot(1, "Move Y", 0, -9999, 9999, -300, 300, 1)]
const AreaTurn = [Shot(0, "Degrees", 0, -3600, 3600, -360, 360, 1)]
const AreaSize = [Shot(0, "Scale", 1, 0.1, 10, 0, 3)]
const AreaFade = [Shot(0, "Opacity", 1, 0, 1)]

const Count = (slot: number, label: string, def: number): FormNumber => Shot(slot, label, def, label === "Item ID" ? 0 : -9999, 9999, 0, 100, 1)

const Time = (slot: number, def = 1, label = "Move Time"): FormNumber => ({ slot, label, min: 0, max: 999, def, slideMax: 10, step: 0.05 })

export const TRIGGER_FORMS: Record<number, TriggerForm> = {
	1913: {
		title: "Setup Zoom Trigger",
		help: "Zooms the camera in or out.",
		numbers: [Shot(0, "Zoom", 1.5, 0.3, 4), Shot(1, "Move Time", 1, 0, 999, 0, 10)],
		easing: 2,
		rate: 6,
		activation: [3, 4, 5],
	},
	1914: {
		title: "Setup Static Camera",
		target: "Target Group ID",
		help: "Holds the camera on a group. Exit Static gives the camera back to the player.",
		checks: [{ slot: 0, label: "Exit Static" }],
		activation: [1, 2, 3],
	},
	1916: Offset("Setup Offset Trigger", "Moves the camera away from the player. 10 units are one block."),
	2901: Offset("Setup Gameplay Offset", "Moves where the player sits on the screen. 10 units are one block."),
	2015: Turn("Setup Camera Rotate"),
	2900: Turn("Setup Game Rotate"),
	2062: {
		title: "Setup Camera Edge",
		target: "Target Group ID",
		help: "The camera does not go past the group on the chosen sides. Unlock removes all edges.",
		checks: [{ slot: 0, label: "Left" }, { slot: 1, label: "Right" }, { slot: 2, label: "Up" }, { slot: 3, label: "Down" }, { slot: 4, label: "Unlock" }],
		activation: [5, 6, 7],
	},
	1595: {
		title: "Setup Touch Trigger",
		target: "Target Group ID",
		help: "After this trigger is passed, the jump button controls the group. With Hold Mode the change is undone when you let go.",
		choices: [{ slot: 0, label: "Toggle Mode", names: ["Flip", "On", "Off"] }],
		checks: [{ slot: 1, label: "Hold Mode" }],
		activation: [2, 3, 4],
	},
	1817: {
		title: "Setup Pickup Trigger",
		help: "Adds to the count of an item.",
		numbers: [Count(0, "Item ID", 1), Count(1, "Count", 1)],
		activation: [2, 3, 4],
	},
	1611: {
		title: "Setup Count Trigger",
		help: "Waits until the item reaches the count, then turns the group on or off.",
		ids: [{ slot: 2, label: "Target Group ID" }],
		numbers: [Count(0, "Item ID", 1), Count(1, "Target Count", 1)],
		checks: [{ slot: 3, label: "Activate Group", def: 1 }],
		activation: [4, 5, 6],
	},
	1811: {
		title: "Setup Instant Count",
		help: "Checks the count of an item right away, then turns the group on or off.",
		ids: [{ slot: 3, label: "Target Group ID" }],
		numbers: [Count(0, "Item ID", 1), Count(1, "Target Count", 1)],
		choices: [{ slot: 2, label: "Compare", names: ["Equals", "Larger", "Smaller"] }],
		checks: [{ slot: 4, label: "Activate Group", def: 1 }],
		activation: [5, 6, 7],
	},
	1912: {
		title: "Setup Random Trigger",
		target: "Group ID 1",
		help: "Spawns one of two groups. Chance is how often group 1 is picked.",
		ids: [{ slot: 0, label: "Group ID 2" }],
		numbers: [Shot(1, "Chance", 50, 0, 100, 0, 100, 1)],
		activation: [2, 3, 4],
	},
	1932: {
		title: "Setup Player Control",
		help: "Stops the player from jumping or moving.",
		checks: [{ slot: 0, label: "Stop Jump" }, { slot: 1, label: "Stop Move" }],
		activation: [2, 3, 4],
	},
	3006: Area("Setup Area Move", AreaMove),
	3007: Area("Setup Area Rotate", AreaTurn),
	3008: Area("Setup Area Scale", AreaSize),
	3009: Area("Setup Area Fade", AreaFade),
	3011: Area("Edit Area Move", AreaMove),
	3012: Area("Edit Area Rotate", AreaTurn),
	3013: Area("Edit Area Scale", AreaSize),
	3014: Area("Edit Area Fade", AreaFade),
	3024: { title: "Setup Area Stop", target: "Target Group ID", help: "Ends the area effects of a group.", activation: [0, 1, 2] },
	1616: {
		title: "Setup Stop Command",
		target: "Target Group ID",
		help: "Stops, pauses or resumes the move, rotate, scale and follow commands running on a group.",
		choices: [{ slot: 0, label: "Command", names: ["Stop", "Pause", "Resume"] }],
		activation: [1, 2, 3],
	},
	1006: {
		title: "Setup Pulse Effect",
		target: "Target ID",
		help: "Makes a group or a colour channel flash with a colour.",
		choices: [
			{ slot: 6, label: "Target Type", names: ["Group", "Channel"] },
			{ slot: 7, label: "Colour Part", names: ["Both", "Main", "Detail"] },
		],
		numbers: [Time(1, 0, "Fade In"), Time(2, 0, "Hold"), Time(0, 0.5, "Fade Out")],
		colour: [3, 4, 5],
		activation: [8, 9, 10],
	},
	1346: {
		title: "Setup Rotate Command",
		target: "Target Group ID",
		help: "Rotates a group. With a Center Group ID the group turns around that group.",
		ids: [{ slot: 7, label: "Center Group ID" }],
		numbers: [
			{ slot: 0, label: "Degrees", min: -36000, max: 36000, def: 90, slideMin: -360, slideMax: 360, step: 1 },
			{ slot: 6, label: "Times 360", min: -100, max: 100, def: 0, slideMin: -10, slideMax: 10, step: 1 },
			Time(1),
		],
		easing: 2,
		checks: [{ slot: 8, label: "Lock Object Rotation" }],
		activation: [3, 4, 5],
	},
	2067: {
		title: "Setup Scale Command",
		target: "Target Group ID",
		help: "Scales a group to a size. With a Center Group ID the group scales from that group.",
		ids: [{ slot: 7, label: "Center Group ID" }],
		numbers: [
			{ slot: 0, label: "Scale X", min: 0.1, max: 10, def: 1.5, slideMax: 3, step: 0.05 },
			{ slot: 6, label: "Scale Y", min: 0.1, max: 10, def: 1.5, slideMax: 3, step: 0.05 },
			Time(1),
		],
		easing: 2,
		activation: [3, 4, 5],
	},
	1347: {
		title: "Setup Follow Command",
		target: "Target Group ID",
		help: "The target group copies the movement of the follow group.",
		ids: [{ slot: 0, label: "Follow Group ID" }],
		numbers: [
			{ slot: 2, label: "X Mod", min: -100, max: 100, def: 1, slideMin: -2, slideMax: 2, step: 0.05 },
			{ slot: 3, label: "Y Mod", min: -100, max: 100, def: 1, slideMin: -2, slideMax: 2, step: 0.05 },
			Time(1, 0),
		],
		activation: [4, 5, 6],
	},
	1814: {
		title: "Setup Follow Player Y",
		target: "Target Group ID",
		help: "The group follows the player up and down.",
		numbers: [
			{ slot: 1, label: "Speed", min: -100, max: 100, def: 1, slideMin: 0, slideMax: 2, step: 0.05 },
			Time(2, 0, "Delay"),
			{ slot: 3, label: "Offset", min: -9999, max: 9999, def: 0, slideMin: -300, slideMax: 300, step: 1 },
			{ slot: 4, label: "Max Speed", min: 0, max: 100, def: 0, slideMax: 20, step: 0.5 },
			Time(0, 0),
		],
		activation: [5, 6, 7],
	},
	1520: {
		title: "Setup Shake Effect",
		help: "Shakes the camera. Interval is the time between two jolts.",
		numbers: [
			{ slot: 0, label: "Strength", min: 0, max: 50, def: 3, slideMax: 20, step: 0.5 },
			{ slot: 2, label: "Interval", min: 0, max: 10, def: 0, slideMax: 1, step: 0.01 },
			Time(1, 1, "Duration"),
		],
		activation: [3, 4, 5],
	},
}
