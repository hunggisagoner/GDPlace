<script lang="ts">
	import { createEventDispatcher } from "svelte"
	import GDDialog from "./GDDialog.svelte"
	import GDText from "./GDText.svelte"
	import GDSlider from "./GDSlider.svelte"
	import GDGroupId from "./GDGroupId.svelte"
	import GDTick from "./GDTick.svelte"
	import GDAt from "./GDAt.svelte"
	import GroupNamesDialog from "./GroupNamesDialog.svelte"
	import { ReadTrig, WriteTrig } from "../editor/trigValues"
	import { EASING_NAMES } from "../editor/triggerForms"

	export let mode = 0
	export let speed = 0
	export let trig = ""
	export let freeGroup: () => number = () => 1
	export let groupUsage: () => Record<number, number> = () => ({})

	const dispatch = createEventDispatcher<{ change: { mode: number; speed: number; trig: string }; close: void }>()
	// 0 degrees, 1 time (-1 forever), 2 easing, 3 touch, 4 spawn, 5 multi, 6 x360, 7 center, 8 lock, 9 aim, 10 follow, 11 dynamic,
	// 12 rot target, 13 rot offset, 14 p1, 15 p2, 16-19 min x, max x, min y, max y, 20 easing rate (0 = usual)
	const DEFAULTS = [90, 0.5, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
	$: V = ReadTrig(trig, DEFAULTS)
	const Put = (Changes: Record<number, number>) => {
		trig = WriteTrig(V, Changes)
		dispatch("change", { mode, speed, trig })
	}
	const Within = (Slot: number, Raw: number, Low: number, High: number) => Put({ [Slot]: Math.max(Low, Math.min(High, Number.isFinite(Raw) ? Raw : 0)) })
	const Read = (Event: Event) => parseFloat((Event.currentTarget as HTMLInputElement).value.replace(",", "."))
	const SetTarget = (Id: number) => {
		mode = Id
		dispatch("change", { mode, speed, trig })
	}
	let Page = 0
	let RateOpen = false
	let Naming = -1 // which id the names list fills: -1 none, 0 the target group, otherwise a slot
	const Named = (Id: number) => {
		if (Naming === 0) SetTarget(Id)
		else Put({ [Naming]: Id })
		Naming = -1
	}
	$: Tracking = !!(V[9] || V[10])
	const MODES = [{ slot: 9, label: "Aim\nMode" }, { slot: 10, label: "Follow\nMode" }, { slot: 11, label: "Dynamic\nMode" }, { slot: 8, label: "Lock Obj\nRotation" }]
	const BOUNDS = [{ slot: 16, label: "MinX ID:", x: 310, y: 197 }, { slot: 17, label: "MaxX ID:", x: 670, y: 197 }, { slot: 18, label: "MinY ID:", x: 310, y: 377 }, { slot: 19, label: "MaxY ID:", x: 670, y: 377 }]
	const HELP = [
		[{ text: "Rotates", color: "#40e348" }, { text: " a group of objects a given amount of degrees." }],
		[{ text: "Target Group ID", color: "#ffff00" }, { text: " is the group of objects being rotated." }],
		[{ text: "Center Group ID", color: "#60abef" }, { text: " defines the center to rotate around." }],
		[{ text: "Aim Mode", color: "#ff00ff" }, { text: " rotates the objects to face a given target object." }],
		[{ text: "Follow Mode", color: "#ff5a5a" }, { text: " follows the rotation of a given target object. Use " }, { text: "Dynamic Mode", color: "#ffa54b" }, { text: " to update locations in real-time for the previous 2 options." }],
		[{ text: "Use " }, { text: "Move Time", color: "#9632ff" }, { text: " -1 for an infinite action." }],
	]
</script>

<GDDialog title="Setup Rotate Command" titleFont="white" titleTop={30} width={986} height={694} sideRoom={60} helpLines={HELP} on:close={() => Naming < 0 && dispatch("close")}>
	<div class="side" style="left: -35px"><button class="img wiggle_button" aria-label="Previous page" on:click={() => (Page = 1 - Page)}><img src="/ui/panel/GJ_arrow_01_001.png" alt="" height="56" /></button></div>
	<div class="side flip" style="left: 1020px"><button class="img wiggle_button" aria-label="Next page" on:click={() => (Page = 1 - Page)}><img src="/ui/panel/GJ_arrow_01_001.png" alt="" height="56" /></button></div>

	{#if Page === 0}
		{#if Tracking}
			<GDAt x={310} y={85}><GDText font="gold" text="Rot Target ID:" size={30} /></GDAt>
			<GDAt x={310} y={145}><GDGroupId value={V[12]} {freeGroup} showFind={true} on:change={(e) => Put({ 12: e.detail })} on:find={() => (Naming = 12)} /></GDAt>
			<GDAt x={670} y={85}><GDText font="gold" text="Rot Offset:" size={30} /></GDAt>
			<GDAt x={670} y={145}><input class="box" type="text" inputmode="decimal" aria-label="Rot offset" value={V[13].toFixed(2)} on:change={(e) => Within(13, Read(e), -360, 360)} /></GDAt>
			<GDTick x={851} y={77} label="P1" checked={!!V[14]} on:toggle={(e) => Put({ 14: e.detail ? 1 : 0, 15: 0 })} />
			<GDTick x={851} y={144} label="P2" checked={!!V[15]} on:toggle={(e) => Put({ 15: e.detail ? 1 : 0, 14: 0 })} />
		{:else}
			<GDAt x={90} y={125}><span class="plain">Degrees:</span></GDAt>
			<GDAt x={222} y={122}><input class="box" type="text" inputmode="decimal" aria-label="Degrees" value={V[0].toFixed(2)} on:change={(e) => Within(0, Read(e), -36000, 36000)} /></GDAt>
			<GDAt x={402} y={122}><div style="width: 140px"><GDSlider height={20} value={(Math.max(-360, Math.min(360, V[0])) + 360) / 720} on:input={(e) => Put({ 0: Math.round(e.detail * 720) - 360 })} /></div></GDAt>
			<GDAt x={570} y={125}><span class="plain">x360:</span></GDAt>
			<GDAt x={682} y={122}><input class="box" type="text" inputmode="numeric" aria-label="Times 360" value={V[6]} on:change={(e) => Within(6, Math.round(Read(e)), -100, 100)} /></GDAt>
			<GDAt x={863} y={122}><div style="width: 140px"><GDSlider height={20} value={(Math.max(-10, Math.min(10, V[6])) + 10) / 20} on:input={(e) => Put({ 6: Math.round(e.detail * 20) - 10 })} /></div></GDAt>
		{/if}

		{#each MODES as Mode, Index}
			<GDTick x={63 + Index * 225} y={239} label={Mode.label} size={20} checked={!!V[Mode.slot]} on:toggle={(e) => Put(Mode.slot === 9 && e.detail ? { 9: 1, 10: 0 } : Mode.slot === 10 && e.detail ? { 10: 1, 9: 0 } : { [Mode.slot]: e.detail ? 1 : 0 })} />
		{/each}

		<GDAt x={177} y={350}><GDText font="gold" text="Move Time:" size={30} /></GDAt>
		<GDAt x={347} y={347}><input class="box" type="text" inputmode="decimal" aria-label="Move time" value={V[1].toFixed(2)} on:change={(e) => Within(1, Read(e), -1, 999)} /></GDAt>
		<GDAt x={266} y={403}><div style="width: 300px"><GDSlider height={22} value={Math.max(0, Math.min(10, V[1])) / 10} on:input={(e) => Put({ 1: Math.round(e.detail * 200) / 20 })} /></div></GDAt>

		<GDAt x={634} y={339}><button class="img wiggle_button" aria-label="Easing rate" on:click={() => (RateOpen = !RateOpen)}><img src="/ui/corner/settings.png" alt="" width="40" /></button></GDAt>
		<GDAt x={725} y={339}><GDText font="gold" text="Easing" size={32} /></GDAt>
		<GDAt x={826} y={339}>
			{#if RateOpen}
				<input class="box" style="width: 70px; height: 34px; font-size: 18px" type="text" inputmode="decimal" aria-label="Easing rate value" value={V[20] || 2} on:change={(e) => Within(20, Read(e), 0.1, 20)} />
			{:else}
				<span class="rate">{(V[20] || 2).toFixed(2)}</span>
			{/if}
		</GDAt>
		<GDAt x={549} y={390}><button class="img wiggle_button" aria-label="Previous easing" on:click={() => Put({ 2: (V[2] + 18) % 19 })}><img src="/ui/panel/GJ_arrow_01_001.png" alt="" height="44" /></button></GDAt>
		<GDAt x={727} y={390}><GDText font="white" text={EASING_NAMES[V[2]] ?? "None"} size={30} /></GDAt>
		<GDAt x={907} y={390}><div class="flip"><button class="img wiggle_button" aria-label="Next easing" on:click={() => Put({ 2: (V[2] + 1) % 19 })}><img src="/ui/panel/GJ_arrow_01_001.png" alt="" height="44" /></button></div></GDAt>

		<GDAt x={310} y={478}><GDText font="gold" text="Target Group ID:" size={30} /></GDAt>
		<GDAt x={310} y={538}><GDGroupId value={mode} {freeGroup} showFind={true} on:change={(e) => SetTarget(e.detail)} on:find={() => (Naming = 0)} /></GDAt>
		<GDAt x={670} y={478}><GDText font="gold" text="Center Group ID:" size={30} /></GDAt>
		<GDAt x={670} y={538}><GDGroupId value={V[7]} {freeGroup} showFind={true} on:change={(e) => Put({ 7: e.detail })} on:find={() => (Naming = 7)} /></GDAt>
	{:else}
		{#each BOUNDS as Bound}
			<GDAt x={Bound.x} y={Bound.y}><GDText font="gold" text={Bound.label} size={30} /></GDAt>
			<GDAt x={Bound.x} y={Bound.y + 60}><GDGroupId value={V[Bound.slot]} {freeGroup} showFind={true} on:change={(e) => Put({ [Bound.slot]: e.detail })} on:find={() => (Naming = Bound.slot)} /></GDAt>
		{/each}
	{/if}

	<GDTick x={19} y={650} label={"Spawn\nTrigger"} size={20} checked={!!V[4]} on:toggle={(e) => Put({ 4: e.detail ? 1 : 0, 3: e.detail ? 0 : V[3] })} />
	<GDTick x={221} y={650} label={"Touch\nTrigger"} size={20} checked={!!V[3]} on:toggle={(e) => Put({ 3: e.detail ? 1 : 0, 4: e.detail ? 0 : V[4] })} />
	{#if V[3] || V[4]}
		<GDTick x={630} y={650} label={"Multi\nTrigger"} size={20} checked={!!V[5]} on:toggle={(e) => Put({ 5: e.detail ? 1 : 0 })} />
	{/if}
</GDDialog>

{#if Naming >= 0}
	<GroupNamesDialog selected={Naming ? V[Naming] : mode} {freeGroup} {groupUsage} on:use={(e) => Named(e.detail)} on:close={() => (Naming = -1)} />
{/if}

<style>
	.side {
		position: absolute;
		top: 347px;
		translate: -50% -50%;
	}
	.flip :global(img) {
		transform: scaleX(-1);
	}
	.img {
		display: flex;
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
	}
	.plain {
		color: #fff;
		font: 26px Helvetica, Arial, sans-serif;
	}
	.rate {
		padding: 2px 8px;
		border-radius: 6px;
		background: rgba(0, 0, 0, 0.4);
		color: #fff;
		font: bold 16px Helvetica, Arial, sans-serif;
	}
</style>
