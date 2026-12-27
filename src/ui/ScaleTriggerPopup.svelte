<!-- "Setup Scale Command", laid out like the game's window -->
<script lang="ts">
	import { createEventDispatcher } from "svelte"
	import GDDialog from "./GDDialog.svelte"
	import GDText from "./GDText.svelte"
	import GDSlider from "./GDSlider.svelte"
	import GDGroupId from "./GDGroupId.svelte"
	import GDTick from "./GDTick.svelte"
	import GDAt from "./GDAt.svelte"
	import GroupNamesDialog from "./GroupNamesDialog.svelte"
	import EasingDialog from "./EasingDialog.svelte"
	import { ReadTrig, WriteTrig } from "../editor/trigValues"
	import { EASING_NAMES } from "../editor/triggerForms"

	export let mode = 0
	export let speed = 0
	export let trig = ""
	export let freeGroup: () => number = () => 1
	export let groupUsage: () => Record<number, number> = () => ({})

	const dispatch = createEventDispatcher<{ change: { mode: number; speed: number; trig: string }; close: void }>()
	// 0 scale x, 1 duration, 2 easing, 3 touch, 4 spawn, 5 multi, 6 scale y, 7 center, 8 easing rate (0 = usual),
	// 9 div by x, 10 div by y, 11 only move, 12 relative scale, 13 relative rotation
	// (triggers placed before this window stored nothing and scaled 1.5 over 1 second)
	$: First = ReadTrig(trig, [1.5])[0]
	$: V = ReadTrig(trig, [1.5, 1, 0, 0, 0, 1, First, 0, 0, 0, 0, 0, 0, 0])
	const Put = (Changes: Record<number, number>) => {
		trig = WriteTrig(V, Changes)
		dispatch("change", { mode, speed, trig })
	}
	const Within = (Slot: number, Raw: number, Low: number, High: number) => Put({ [Slot]: Math.max(Low, Math.min(High, Number.isFinite(Raw) ? Raw : 1)) })
	const Read = (Event: Event) => parseFloat((Event.currentTarget as HTMLInputElement).value.replace(",", "."))
	const SetTarget = (Id: number) => {
		mode = Id
		dispatch("change", { mode, speed, trig })
	}
	let EasingOpen = false
	let Naming = -1 // which id the names list fills: -1 none, 0 the target group, 7 the center group
	const Named = (Id: number) => {
		if (Naming === 0) SetTarget(Id)
		else Put({ [Naming]: Id })
		Naming = -1
	}
	const SIZES = [{ slot: 0, label: "ScaleX:", div: 9, divLabel: "Div by Value X", left: 0 }, { slot: 6, label: "ScaleY:", div: 10, divLabel: "Div by Value Y", left: 461 }]
	const HELP = [
		[{ text: "Scales", color: "#40e348" }, { text: " a specific " }, { text: "Target Group ID", color: "#ffff00" }, { text: "." }],
		[{ text: "Center Group ID", color: "#60abef" }, { text: " specifies a target object to use as the center. If none is set, all objects use their own center." }],
		[{ text: "Duration", color: "#ff00ff" }, { text: " specifies how long the scaling lasts." }],
		[{ text: "Div by Value X/Y", color: "#ff5a5a" }, { text: " divides the current scale by the values." }],
		[{ text: "Only Move", color: "#ffa54b" }, { text: " makes the objects move as if they were scaled." }],
		[{ text: "Relative Rotation", color: "#9632ff" }, { text: " rotates the X- and Y-axis too." }],
		[{ text: "Relative Scale", color: "#40c8ff" }, { text: " bases scaling on the reference object." }],
	]
</script>

<GDDialog title="Setup Scale Command" titleFont="white" titleTop={30} width={986} height={694} helpLines={HELP} on:close={() => Naming < 0 && !EasingOpen && dispatch("close")}>
	{#each SIZES as Size}
		<GDAt x={193 + Size.left} y={113}><GDText font="gold" text={Size.label} size={32} /></GDAt>
		<GDAt x={358 + Size.left} y={111}><input class="box" style="width: 141px; height: 61px; font-size: 32px" type="text" inputmode="decimal" aria-label={Size.label} value={V[Size.slot].toFixed(3)} on:change={(e) => Within(Size.slot, Read(e), 0.01, 100)} /></GDAt>
		<GDAt x={267 + Size.left} y={175}><div style="width: 337px"><GDSlider height={17} value={Math.min(3, V[Size.slot]) / 3} on:input={(e) => Put({ [Size.slot]: Math.max(0.05, Math.round(e.detail * 60) / 20) })} /></div></GDAt>
		<GDTick x={131 + Size.left} y={235} label={Size.divLabel} size={20} checked={!!V[Size.div]} on:toggle={(e) => Put({ [Size.div]: e.detail ? 1 : 0 })} />
	{/each}

	<GDAt x={173} y={306}><button class="img wiggle_button" aria-label="Easing settings" on:click={() => (EasingOpen = true)}><img src="/ui/corner/settings.png" alt="" width="40" /></button></GDAt>
	<GDAt x={264} y={306}><GDText font="gold" text="Easing" size={32} /></GDAt>
	<GDAt x={88} y={356}><button class="img wiggle_button" aria-label="Previous easing" on:click={() => Put({ 2: (V[2] + 18) % 19 })}><img src="/ui/panel/GJ_arrow_01_001.png" alt="" height="44" /></button></GDAt>
	<GDAt x={265} y={358}><GDText font="white" text={EASING_NAMES[V[2]] ?? "None"} size={30} /></GDAt>
	<GDAt x={446} y={356}><div class="flip"><button class="img wiggle_button" aria-label="Next easing" on:click={() => Put({ 2: (V[2] + 1) % 19 })}><img src="/ui/panel/GJ_arrow_01_001.png" alt="" height="44" /></button></div></GDAt>

	<GDAt x={178} y={451}><GDText font="gold" text="Duration:" size={32} /></GDAt>
	<GDAt x={358} y={449}><input class="box" style="width: 141px; height: 61px; font-size: 32px" type="text" inputmode="decimal" aria-label="Duration" value={V[1].toFixed(2)} on:change={(e) => Within(1, Read(e), 0, 999)} /></GDAt>
	<GDAt x={267} y={512}><div style="width: 337px"><GDSlider height={17} value={Math.min(10, V[1]) / 10} on:input={(e) => Put({ 1: Math.round(e.detail * 200) / 20 })} /></div></GDAt>

	<GDAt x={749} y={325}><GDText font="gold" text="Center Group ID:" size={30} /></GDAt>
	<GDAt x={749} y={392}><GDGroupId value={V[7]} {freeGroup} showFind={true} on:change={(e) => Put({ 7: e.detail })} on:find={() => (Naming = 7)} /></GDAt>
	<GDAt x={749} y={482}><GDText font="gold" text="Target Group ID:" size={30} /></GDAt>
	<GDAt x={749} y={550}><GDGroupId value={mode} {freeGroup} showFind={true} on:change={(e) => SetTarget(e.detail)} on:find={() => (Naming = 0)} /></GDAt>

	<GDTick x={19} y={582} label={"Touch\nTrigger"} size={20} checked={!!V[3]} on:toggle={(e) => Put({ 3: e.detail ? 1 : 0, 4: e.detail ? 0 : V[4] })} />
	<GDTick x={19} y={650} label={"Spawn\nTrigger"} size={20} checked={!!V[4]} on:toggle={(e) => Put({ 4: e.detail ? 1 : 0, 3: e.detail ? 0 : V[3] })} />
	<GDTick x={221} y={582} label={"Only\nMove"} size={20} checked={!!V[11]} on:toggle={(e) => Put({ 11: e.detail ? 1 : 0 })} />
	{#if V[3] || V[4]}
		<GDTick x={221} y={650} label={"Multi\nTrigger"} size={20} checked={!!V[5]} on:toggle={(e) => Put({ 5: e.detail ? 1 : 0 })} />
	{/if}
	<GDTick x={581} y={650} label={"Relative\nScale"} size={20} checked={!!V[12]} on:toggle={(e) => Put({ 12: e.detail ? 1 : 0 })} />
	<GDTick x={772} y={650} label={"Relative\nRotation"} size={20} checked={!!V[13]} on:toggle={(e) => Put({ 13: e.detail ? 1 : 0 })} />
</GDDialog>

{#if EasingOpen}
	<EasingDialog easing={V[2]} rate={V[8]} duration={V[1]} on:easing={(e) => Put({ 2: e.detail })} on:rate={(e) => Put({ 8: e.detail })} on:duration={(e) => Put({ 1: e.detail })} on:close={() => (EasingOpen = false)} />
{/if}

{#if Naming >= 0}
	<GroupNamesDialog selected={Naming ? V[Naming] : mode} {freeGroup} {groupUsage} on:use={(e) => Named(e.detail)} on:close={() => (Naming = -1)} />
{/if}

<style>
	.img {
		display: flex;
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
	}
	.flip :global(img) {
		transform: scaleX(-1);
	}
</style>
