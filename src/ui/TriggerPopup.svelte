<!-- Trigger popup: every trigger has its own options (target group, value, ...), stored in startMode / startSpeed.
     The encodings are the same ones the playtest and the Timeline use (see triggerInfo.ts). -->
<script lang="ts">
	import { createEventDispatcher, onMount } from "svelte"
	import GDDialog from "./GDDialog.svelte"
	import GDGroupId from "./GDGroupId.svelte"
	import GDSlider from "./GDSlider.svelte"
	import GDText from "./GDText.svelte"
	import GDButton from "./GDButton.svelte"
	import { TRIGGER_NAMES } from "../editor/triggerNames"

	export let id = 0
	export let mode = 0
	export let speed = 0
	export let trig = ""

	const dispatch = createEventDispatcher<{ change: { mode: number; speed: number; trig: string }; close: void }>()

	const NAMES: Record<number, string> = { ...TRIGGER_NAMES, 899: "Colour trigger", 29: "BG colour trigger", 30: "Ground colour trigger", 900: "Ground 2 colour trigger", 901: "Move trigger", 1049: "Toggle trigger", 1007: "Alpha trigger", 1006: "Pulse trigger", 1268: "Spawn trigger" }
	const DIRS = ["Up", "Down", "Left", "Right"]
	const DISTS = [30, 60, 150, 300, 600]
	const TIMES = [0.25, 0.5, 1, 2, 4]
	const FADES = [0, 0.5, 1, 2, 4]
	const COLOURS = ["White", "Red", "Orange", "Yellow", "Green", "Cyan", "Blue", "Purple", "Magenta", "Black"]
	const PULSE_TIMES = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8]
	const DELAYS = [0, 0.25, 0.5, 1, 2, 3, 4, 6, 8, 10]
	const COLOUR_FADES = [0, 0.5, 1, 2, 3, 5, 8, 10, 15, 20]

	const WORKING = new Set([3011, 3012, 3013, 3014, 2062, 899, 29, 30, 900, 901, 1006, 1007, 1049, 1268, 1346, 2067, 1616, 1347, 1814, 1916, 2015, 2900, 1817, 1811, 1611, 1917, 1932, 3006, 3007, 3008, 3009, 3024, 2919, 2920, 2921, 2922, 1914, 2914, 2915, 2912, 2910, 2916, 2913, 2909, 2905, 2907, 2911, 2924, 1520, 1913, 1935, 1912, 1812, 1612, 1613, 2066])
	const known = WORKING.has(id)
	const clamp = (v: number, hi: number) => Math.max(0, Math.min(hi, Math.floor(v) || 0))
	const set = (m: number, s: number) => {
		trig = ""
		mode = m
		speed = s
		dispatch("change", { mode, speed, trig })
	}
	const setGroup = (g: number) => set(clamp(g, 999), speed)

	// the packed option in startSpeed, one helper per trigger
	$: dir = speed % 4
	$: dist = Math.floor(speed / 4) % 5
	$: time = Math.floor(speed / 20) % 5
	$: alpha = speed % 11
	$: fade = Math.floor(speed / 11) % 5
	$: colour = speed % 10
	$: pulseTime = Math.floor(speed / 10) % 10

	$: isColour = [899, 29, 30, 900].includes(id)
	$: hasGroup = !isColour && ![1520, 1913, 1935, 1612, 1613, 1916, 2066, 2015, 2900, 1817, 1811, 1611, 1917, 1932, 2919, 2920, 2921, 2922, 2914, 2915, 2912, 2910, 2916, 2913, 2909, 2905, 2907, 2911, 2924].includes(id)
	$: title = NAMES[id] ?? `Trigger ${id}`

	const EXACT: Record<number, { label: string; max: number; min: number }[]> = {
		901: [{ label: "Move X (units)", min: -3000, max: 3000 }, { label: "Move Y (units)", min: -3000, max: 3000 }, { label: "Time (s)", min: 0, max: 30 }],
		1007: [{ label: "Opacity (0 to 1)", min: 0, max: 1 }, { label: "Fade time (s)", min: 0, max: 30 }],
		1268: [{ label: "Delay (s)", min: 0, max: 60 }],
		1006: [{ label: "Fade out (s)", min: 0, max: 30 }],
		899: [{ label: "Fade time (s)", min: 0, max: 60 }],
		29: [{ label: "Fade time (s)", min: 0, max: 60 }],
		30: [{ label: "Fade time (s)", min: 0, max: 60 }],
		900: [{ label: "Fade time (s)", min: 0, max: 60 }],
		1346: [{ label: "Degrees", min: -3600, max: 3600 }, { label: "Time (s)", min: 0, max: 30 }, { label: "Easing ID (0 none, 1-3 ease, 4-6 elastic, 7-9 bounce, 10-12 expo, 13-15 sine, 16-18 back)", min: 0, max: 18 }, { label: "Touch triggered (1 on, 0 off)", min: 0, max: 1 }, { label: "Spawn triggered (1 on, 0 off)", min: 0, max: 1 }],
		2067: [{ label: "Scale (x)", min: 0.1, max: 10 }, { label: "Time (s)", min: 0, max: 30 }, { label: "Easing ID (0 none, 1-3 ease, 4-6 elastic, 7-9 bounce, 10-12 expo, 13-15 sine, 16-18 back)", min: 0, max: 18 }, { label: "Touch triggered (1 on, 0 off)", min: 0, max: 1 }, { label: "Spawn triggered (1 on, 0 off)", min: 0, max: 1 }],
		1520: [{ label: "Strength", min: 0, max: 50 }, { label: "Time (s)", min: 0, max: 30 }],
		1913: [{ label: "Zoom (x)", min: 0.3, max: 4 }, { label: "Time (s)", min: 0, max: 30 }, { label: "Easing ID (0 none, 1-3 ease, 4-6 elastic, 7-9 bounce, 10-12 expo, 13-15 sine, 16-18 back)", min: 0, max: 18 }, { label: "Touch triggered (1 on, 0 off)", min: 0, max: 1 }, { label: "Spawn triggered (1 on, 0 off)", min: 0, max: 1 }],
		2015: [{ label: "Degrees", min: -3600, max: 3600 }, { label: "Time (s)", min: 0, max: 30 }, { label: "Easing ID (0 none, 1-3 ease, 4-6 elastic, 7-9 bounce, 10-12 expo, 13-15 sine, 16-18 back)", min: 0, max: 18 }, { label: "Touch triggered (1 on, 0 off)", min: 0, max: 1 }, { label: "Spawn triggered (1 on, 0 off)", min: 0, max: 1 }],
		2900: [{ label: "Degrees", min: -3600, max: 3600 }, { label: "Time (s)", min: 0, max: 30 }, { label: "Easing ID (0 none, 1-3 ease, 4-6 elastic, 7-9 bounce, 10-12 expo, 13-15 sine, 16-18 back)", min: 0, max: 18 }, { label: "Touch triggered (1 on, 0 off)", min: 0, max: 1 }, { label: "Spawn triggered (1 on, 0 off)", min: 0, max: 1 }],
		1817: [{ label: "Item ID", min: 0, max: 9999 }, { label: "Add to count", min: -9999, max: 9999 }],
		1811: [{ label: "Item ID", min: 0, max: 9999 }, { label: "Target count", min: -9999, max: 9999 }, { label: "Mode (0 equal, 1 more than, 2 less than)", min: 0, max: 2 }, { label: "Target group", min: 0, max: 999 }, { label: "Activate group (1 on, 0 off)", min: 0, max: 1 }],
		1611: [{ label: "Item ID", min: 0, max: 9999 }, { label: "Target count", min: -9999, max: 9999 }, { label: "Target group", min: 0, max: 999 }, { label: "Activate group (1 on, 0 off)", min: 0, max: 1 }],
		1932: [{ label: "Stop jump (1 on, 0 off)", min: 0, max: 1 }, { label: "Stop move (1 on, 0 off)", min: 0, max: 1 }],
		3006: [{ label: "Move X at centre", min: -9999, max: 9999 }, { label: "Move Y at centre", min: -9999, max: 9999 }, { label: "Length (units, 0 = half screen)", min: 0, max: 9999 }, { label: "Deadzone (0 to 1)", min: 0, max: 1 }],
		3011: [{ label: "Move X at centre", min: -9999, max: 9999 }, { label: "Move Y at centre", min: -9999, max: 9999 }, { label: "Length (units, 0 = half screen)", min: 0, max: 9999 }, { label: "Deadzone (0 to 1)", min: 0, max: 1 }],
		3007: [{ label: "Degrees at centre", min: -3600, max: 3600 }, { label: "Length (units, 0 = half screen)", min: 0, max: 9999 }, { label: "Deadzone (0 to 1)", min: 0, max: 1 }],
		3012: [{ label: "Degrees at centre", min: -3600, max: 3600 }, { label: "Length (units, 0 = half screen)", min: 0, max: 9999 }, { label: "Deadzone (0 to 1)", min: 0, max: 1 }],
		3008: [{ label: "Scale at centre (x)", min: 0.1, max: 10 }, { label: "Length (units, 0 = half screen)", min: 0, max: 9999 }, { label: "Deadzone (0 to 1)", min: 0, max: 1 }],
		3013: [{ label: "Scale at centre (x)", min: 0.1, max: 10 }, { label: "Length (units, 0 = half screen)", min: 0, max: 9999 }, { label: "Deadzone (0 to 1)", min: 0, max: 1 }],
		3009: [{ label: "Opacity at centre (0 to 1)", min: 0, max: 1 }, { label: "Length (units, 0 = half screen)", min: 0, max: 9999 }, { label: "Deadzone (0 to 1)", min: 0, max: 1 }],
		3014: [{ label: "Opacity at centre (0 to 1)", min: 0, max: 1 }, { label: "Length (units, 0 = half screen)", min: 0, max: 9999 }, { label: "Deadzone (0 to 1)", min: 0, max: 1 }],
		2919: [{ label: "Grayscale (0 to 1)", min: 0, max: 1 }, { label: "Time (s)", min: 0, max: 30 }, { label: "Easing ID (0 none, 1-3 ease, 4-6 elastic, 7-9 bounce, 10-12 expo, 13-15 sine, 16-18 back)", min: 0, max: 18 }, { label: "Touch triggered (1 on, 0 off)", min: 0, max: 1 }, { label: "Spawn triggered (1 on, 0 off)", min: 0, max: 1 }],
		2920: [{ label: "Sepia (0 to 1)", min: 0, max: 1 }, { label: "Time (s)", min: 0, max: 30 }, { label: "Easing ID (0 none, 1-3 ease, 4-6 elastic, 7-9 bounce, 10-12 expo, 13-15 sine, 16-18 back)", min: 0, max: 18 }, { label: "Touch triggered (1 on, 0 off)", min: 0, max: 1 }, { label: "Spawn triggered (1 on, 0 off)", min: 0, max: 1 }],
		2921: [{ label: "Invert (0 to 1)", min: 0, max: 1 }, { label: "Time (s)", min: 0, max: 30 }, { label: "Easing ID (0 none, 1-3 ease, 4-6 elastic, 7-9 bounce, 10-12 expo, 13-15 sine, 16-18 back)", min: 0, max: 18 }, { label: "Touch triggered (1 on, 0 off)", min: 0, max: 1 }, { label: "Spawn triggered (1 on, 0 off)", min: 0, max: 1 }],
		2922: [{ label: "Hue (degrees)", min: -360, max: 360 }, { label: "Time (s)", min: 0, max: 30 }, { label: "Easing ID (0 none, 1-3 ease, 4-6 elastic, 7-9 bounce, 10-12 expo, 13-15 sine, 16-18 back)", min: 0, max: 18 }, { label: "Touch triggered (1 on, 0 off)", min: 0, max: 1 }, { label: "Spawn triggered (1 on, 0 off)", min: 0, max: 1 }],
		2062: [{ label: "Left edge (1 on, 0 off)", min: 0, max: 1 }, { label: "Right edge (1 on, 0 off)", min: 0, max: 1 }, { label: "Up edge (1 on, 0 off)", min: 0, max: 1 }, { label: "Down edge (1 on, 0 off)", min: 0, max: 1 }, { label: "Unlock (1 on, 0 off)", min: 0, max: 1 }],
		1914: [{ label: "Exit static (1 on, 0 off)", min: 0, max: 1 }],
		2914: [{ label: "Blur strength", min: 0, max: 40 }, { label: "Time (s)", min: 0, max: 30 }, { label: "Easing ID (0 none, 1-3 ease, 4-6 elastic, 7-9 bounce, 10-12 expo, 13-15 sine, 16-18 back)", min: 0, max: 18 }, { label: "Touch triggered (1 on, 0 off)", min: 0, max: 1 }, { label: "Spawn triggered (1 on, 0 off)", min: 0, max: 1 }],
		2915: [{ label: "Blur strength", min: 0, max: 40 }, { label: "Time (s)", min: 0, max: 30 }, { label: "Easing ID (0 none, 1-3 ease, 4-6 elastic, 7-9 bounce, 10-12 expo, 13-15 sine, 16-18 back)", min: 0, max: 18 }, { label: "Touch triggered (1 on, 0 off)", min: 0, max: 1 }, { label: "Spawn triggered (1 on, 0 off)", min: 0, max: 1 }],
		2912: [{ label: "Pixel size", min: 0, max: 100 }, { label: "Time (s)", min: 0, max: 30 }, { label: "Easing ID (0 none, 1-3 ease, 4-6 elastic, 7-9 bounce, 10-12 expo, 13-15 sine, 16-18 back)", min: 0, max: 18 }, { label: "Touch triggered (1 on, 0 off)", min: 0, max: 1 }, { label: "Spawn triggered (1 on, 0 off)", min: 0, max: 1 }],
		2910: [{ label: "Colour split (px)", min: 0, max: 50 }, { label: "Time (s)", min: 0, max: 30 }, { label: "Easing ID (0 none, 1-3 ease, 4-6 elastic, 7-9 bounce, 10-12 expo, 13-15 sine, 16-18 back)", min: 0, max: 18 }, { label: "Touch triggered (1 on, 0 off)", min: 0, max: 1 }, { label: "Spawn triggered (1 on, 0 off)", min: 0, max: 1 }],
		2916: [{ label: "Bulge (0 to 0.9)", min: 0, max: 0.9 }, { label: "Time (s)", min: 0, max: 30 }, { label: "Easing ID (0 none, 1-3 ease, 4-6 elastic, 7-9 bounce, 10-12 expo, 13-15 sine, 16-18 back)", min: 0, max: 18 }, { label: "Touch triggered (1 on, 0 off)", min: 0, max: 1 }, { label: "Spawn triggered (1 on, 0 off)", min: 0, max: 1 }],
		2913: [{ label: "Circle size (0 to 1)", min: 0.05, max: 1 }, { label: "Time (s)", min: 0, max: 30 }, { label: "Easing ID (0 none, 1-3 ease, 4-6 elastic, 7-9 bounce, 10-12 expo, 13-15 sine, 16-18 back)", min: 0, max: 18 }, { label: "Touch triggered (1 on, 0 off)", min: 0, max: 1 }, { label: "Spawn triggered (1 on, 0 off)", min: 0, max: 1 }],
		2909: [{ label: "Glitch amount", min: 0, max: 20 }, { label: "Time (s)", min: 0, max: 30 }, { label: "Easing ID (0 none, 1-3 ease, 4-6 elastic, 7-9 bounce, 10-12 expo, 13-15 sine, 16-18 back)", min: 0, max: 18 }, { label: "Touch triggered (1 on, 0 off)", min: 0, max: 1 }, { label: "Spawn triggered (1 on, 0 off)", min: 0, max: 1 }],
		2905: [{ label: "Strength", min: 0, max: 1 }, { label: "Time (s)", min: 0.1, max: 30 }, { label: "Easing ID (0 none, 1-3 ease, 4-6 elastic, 7-9 bounce, 10-12 expo, 13-15 sine, 16-18 back)", min: 0, max: 18 }, { label: "Touch triggered (1 on, 0 off)", min: 0, max: 1 }, { label: "Spawn triggered (1 on, 0 off)", min: 0, max: 1 }],
		2907: [{ label: "Strength", min: 0, max: 1 }, { label: "Time (s)", min: 0.1, max: 30 }, { label: "Easing ID (0 none, 1-3 ease, 4-6 elastic, 7-9 bounce, 10-12 expo, 13-15 sine, 16-18 back)", min: 0, max: 18 }, { label: "Touch triggered (1 on, 0 off)", min: 0, max: 1 }, { label: "Spawn triggered (1 on, 0 off)", min: 0, max: 1 }],
		2911: [{ label: "Glitch and split amount", min: 0, max: 20 }, { label: "Time (s)", min: 0, max: 30 }, { label: "Easing ID (0 none, 1-3 ease, 4-6 elastic, 7-9 bounce, 10-12 expo, 13-15 sine, 16-18 back)", min: 0, max: 18 }, { label: "Touch triggered (1 on, 0 off)", min: 0, max: 1 }, { label: "Spawn triggered (1 on, 0 off)", min: 0, max: 1 }],
		2924: [{ label: "Split position (0.05 to 0.95)", min: 0.05, max: 0.95 }, { label: "Time (s)", min: 0, max: 30 }, { label: "Easing ID (0 none, 1-3 ease, 4-6 elastic, 7-9 bounce, 10-12 expo, 13-15 sine, 16-18 back)", min: 0, max: 18 }, { label: "Touch triggered (1 on, 0 off)", min: 0, max: 1 }, { label: "Spawn triggered (1 on, 0 off)", min: 0, max: 1 }],
		2066: [{ label: "Gravity (negative = up)", min: -10, max: 10 }],
		1935: [{ label: "Speed (x)", min: 0.1, max: 4 }],
		1912: [{ label: "Second group", min: 0, max: 999 }],
		1347: [{ label: "Follow group ID", min: 0, max: 999 }, { label: "Move time (s)", min: 0, max: 99 }, { label: "X mod", min: -100, max: 100 }, { label: "Y mod", min: -100, max: 100 }],
		1814: [{ label: "Move time (s)", min: 0, max: 99 }, { label: "Speed", min: -100, max: 100 }, { label: "Delay (s)", min: 0, max: 99 }, { label: "Offset", min: -9999, max: 9999 }, { label: "Max speed", min: 0, max: 100 }],
		1916: [{ label: "Offset X (10 = 1 block)", min: -9999, max: 9999 }, { label: "Offset Y (10 = 1 block)", min: -9999, max: 9999 }, { label: "Move time (s)", min: 0, max: 99 }, { label: "Easing ID (0 none, 1-3 ease, 4-6 elastic, 7-9 bounce, 10-12 expo, 13-15 sine, 16-18 back)", min: 0, max: 18 }, { label: "Touch triggered (1 on, 0 off)", min: 0, max: 1 }, { label: "Spawn triggered (1 on, 0 off)", min: 0, max: 1 }],
	}
	$: exactFields = EXACT[id] ?? []
	$: packedDefaults = id === 901
		? [(dir === 2 ? -1 : dir === 3 ? 1 : 0) * DISTS[dist], (dir === 0 ? 1 : dir === 1 ? -1 : 0) * DISTS[dist], TIMES[time]]
		: id === 1007 ? [alpha / 10, FADES[fade]]
		: id === 1268 ? [DELAYS[speed % 10]]
		: id === 1006 ? [PULSE_TIMES[pulseTime]]
		: id === 1346 ? [90, 1, 0, 0, 0]
		: id === 2067 ? [1.5, 1, 0, 0, 0]
		: id === 1520 ? [3, 1]
		: id === 1913 ? [1.5, 1, 0, 0, 0]
		: id === 2015 || id === 2900 ? [90, 1, 0, 0, 0]
		: id === 1817 ? [1, 1]
		: id === 1811 ? [1, 1, 0, 0, 1]
		: id === 1611 ? [1, 1, 0, 1]
		: id === 1932 ? [0, 0]
		: id === 3006 ? [0, 0, 0, 1]
		: id === 3011 ? [0, 0, 0, 1]
		: id === 3007 ? [0, 0, 1]
		: id === 3012 ? [0, 0, 1]
		: id === 3008 ? [1, 0, 1]
		: id === 3013 ? [1, 0, 1]
		: id === 3009 ? [1, 0, 1]
		: id === 3014 ? [1, 0, 1]
		: id === 2919 || id === 2920 || id === 2921 ? [1, 1, 0, 0, 0]
		: id === 2922 ? [90, 1, 0, 0, 0]
		: id === 2062 ? [0, 0, 0, 0, 0]
		: id === 1914 ? [0]
		: id === 2914 || id === 2915 || id === 2910 ? [4, 1, 0, 0, 0]
		: id === 2912 ? [8, 1, 0, 0, 0]
		: id === 2916 ? [0.5, 1, 0, 0, 0]
		: id === 2913 ? [0.6, 1, 0, 0, 0]
		: id === 2909 ? [4, 1, 0, 0, 0]
		: id === 2905 ? [1, 1, 0, 0, 0]
		: id === 2907 ? [1, 1, 0, 0, 0]
		: id === 2911 ? [4, 1, 0, 0, 0]
		: id === 2924 ? [0.5, 1, 0, 0, 0]
		: id === 2066 ? [1]
		: id === 1935 ? [0.5]
		: id === 1912 ? [0]
		: id === 1347 ? [0, 0, 1, 1]
		: id === 1814 ? [0, 1, 0, 0, 0]
		: id === 1916 ? [0, 0, 0, 0, 0, 0]
		: [COLOUR_FADES[speed % 10]]
	$: exactValues = trig ? trig.split(",").map((x) => parseFloat(x)) : packedDefaults
	const setExact = (index: number, raw: number) => {
		const field = exactFields[index]
		const next = exactFields.map((_, i) => (i === index ? Math.max(field.min, Math.min(field.max, Number.isFinite(raw) ? raw : 0)) : Number.isFinite(exactValues[i]) ? exactValues[i] : packedDefaults[i]))
		trig = next.map((x) => String(Math.round(x * 100) / 100)).join(",")
		dispatch("change", { mode, speed, trig })
	}
	onMount(() => {
		if (id === 1007 && !trig && !speed) {
			trig = "1,0.5"
			dispatch("change", { mode, speed, trig })
		}
	})
	$: ChoiceRows = id === 901 ? [
			{ label: "Direction", names: DIRS, current: dir, apply: (i: number) => set(mode, i + 4 * dist + 20 * time) },
			{ label: "Distance", names: DISTS.map(String), current: dist, apply: (i: number) => set(mode, dir + 4 * i + 20 * time) },
			{ label: "Time", names: TIMES.map(String), current: time, apply: (i: number) => set(mode, dir + 4 * dist + 20 * i) },
		]
		: id === 1049 ? [{ label: "State", names: ["On", "Off"], current: speed ? 0 : 1, apply: (i: number) => set(mode, i === 0 ? 1 : 0) }]
		: id === 1006 ? [{ label: "Colour", names: COLOURS, current: colour, apply: (i: number) => set(mode, i + 10 * pulseTime) }]
		: id === 899 ? [{ label: "Changes", names: ["Background", "Ground"], current: mode, apply: (i: number) => set(i, speed) }]
		: []
	$: GenericValue = !exactFields.length && !ChoiceRows.length && !isColour
	$: DialogHeight = 230 + (hasGroup ? 150 : 0) + ChoiceRows.length * 100 + exactFields.length * 125 + (GenericValue ? 120 : 0) + (known ? 0 : 60)
	const HELP = [[{ text: "Set the options of this trigger." }], [{ text: "Group ID", color: "#ffff00" }, { text: " is the group of objects it affects." }]]
</script>

<GDDialog title={title} width={760} height={DialogHeight} helpLines={HELP} on:close>
	<div class="stack">
		{#if hasGroup}
			<div class="block"><GDText font="gold" text="Group ID" size={38} /><GDGroupId value={mode} on:change={(e) => setGroup(e.detail)} /></div>
		{/if}
		{#each ChoiceRows as row}
			<div class="block">
				<GDText font="gold" text={row.label} size={30} />
				<div class="choices">
					{#each row.names as name, i}<GDButton color={row.current === i ? "green" : "purple"} label={name} textSize={18} on:click={() => row.apply(i)} />{/each}
				</div>
			</div>
		{/each}
		{#each exactFields as field, index}
			<div class="vfield">
				<div class="vhead">
					<GDText font="gold" text={field.label.replace(/ \(.*\)/, "")} size={30} />
					<input class="num" type="text" inputmode="decimal" value={exactValues[index] ?? 0} on:change={(e) => setExact(index, parseFloat(e.currentTarget.value.replace(",", ".")) || 0)} />
				</div>
				<div class="vbar"><GDSlider height={26} value={(Math.max(field.min, Math.min(field.max, exactValues[index] ?? 0)) - field.min) / (field.max - field.min)} on:input={(e) => setExact(index, Math.round((field.min + e.detail * (field.max - field.min)) * 100) / 100)} /></div>
			</div>
		{/each}
		{#if GenericValue}
			<div class="block"><GDText font="gold" text="Value" size={30} /><GDGroupId value={speed} max={99} on:change={(e) => set(mode, clamp(e.detail, 99))} /></div>
		{/if}
		{#if !known}
			<div class="note">Saved with the level. The playtest does not run this trigger yet.</div>
		{/if}
	</div>
</GDDialog>

<style>
	.stack {
		position: absolute;
		left: 40px;
		right: 40px;
		top: 100px;
		display: flex;
		flex-direction: column;
		gap: 22px;
		align-items: center;
	}
	.block {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 10px;
	}
	.choices {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		justify-content: center;
	}
	.field {
		display: flex;
		align-items: center;
		gap: 16px;
		width: 100%;
	}
	.name {
		width: 230px;
		color: #fff;
		font-family: ChatFont, Helvetica, Arial, sans-serif;
		font-size: 24px;
	}
	.num {
		width: 118px;
		height: 50px;
		box-sizing: border-box;
		background: rgba(0, 0, 0, 0.43);
		border: 0;
		border-radius: 10px;
		color: #fff;
		font-family: Pusab, sans-serif;
		font-size: 26px;
		text-align: center;
		line-height: 2;
	}
	.bar {
		width: 200px;
	}
	.vfield {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 10px;
	}
	.vhead {
		display: flex;
		align-items: center;
		gap: 20px;
	}
	.vbar {
		width: 380px;
	}
	.note {
		color: #fff;
		font-family: chatFont, sans-serif;
		font-size: 22px;
		text-align: center;
	}
	input[type="number"] {
		-moz-appearance: textfield;
		appearance: textfield;
	}
	input[type="number"]::-webkit-outer-spin-button,
	input[type="number"]::-webkit-inner-spin-button {
		appearance: none;
		margin: 0;
	}
</style>
