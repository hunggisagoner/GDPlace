<script lang="ts" context="module">
	let CopiedColour: number[] | null = null
</script>

<script lang="ts">
	import { createEventDispatcher } from "svelte"
	import GDDialog from "./GDDialog.svelte"
	import GDText from "./GDText.svelte"
	import GDButton from "./GDButton.svelte"
	import GDGreyButton from "./GDGreyButton.svelte"
	import GDSlider from "./GDSlider.svelte"
	import GDGroupId from "./GDGroupId.svelte"
	import GDTick from "./GDTick.svelte"
	import GDAt from "./GDAt.svelte"
	import ColourWheel from "./ColourWheel.svelte"
	import GroupNamesDialog from "./GroupNamesDialog.svelte"
	import { toast } from "./notify"
	import { ReadTrig, WriteTrig } from "../editor/trigValues"
	import { SPECIAL_COLOUR_CHANNELS } from "../editor/triggerNames"
	import { PULSE_LEGACY_TIMES, PULSE_LEGACY_COLOURS } from "../editor/triggerForms"

	export let mode = 0
	export let speed = 0
	export let trig = ""
	export let freeGroup: () => number = () => 1
	export let freeChannel: () => number = () => 1
	export let groupUsage: () => Record<number, number> = () => ({})

	const dispatch = createEventDispatcher<{ change: { mode: number; speed: number; trig: string }; close: void }>()
	const Legacy = PULSE_LEGACY_COLOURS[speed % 10]
	// 0 fade out, 1 fade in, 2 hold, 3-5 rgb, 6 target type (0 group, 1 channel), 7 part, 8 touch, 9 spawn, 10 multi,
	// 11 mode (0 colour, 1 HSV), 12 hue, 13 saturation, 14 brightness, 15 additive bits, 16 colour id, 17 static HSV, 18 exclusive
	const DEFAULTS = [PULSE_LEGACY_TIMES[Math.floor(speed / 10) % 10], 0, 0, (Legacy >> 16) & 255, (Legacy >> 8) & 255, Legacy & 255, 0, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0]
	$: V = ReadTrig(trig, DEFAULTS)
	const Put = (Changes: Record<number, number>) => {
		trig = WriteTrig(V, Changes)
		dispatch("change", { mode, speed, trig })
	}
	const SetTarget = (Id: number) => {
		mode = Math.max(0, Math.min(9999, Id))
		dispatch("change", { mode, speed, trig })
	}
	$: Hex = [3, 4, 5].map((Slot) => Math.max(0, Math.min(255, Math.round(V[Slot]))).toString(16).padStart(2, "0")).join("")
	const SetRgb = (Slot: number, Raw: number) => Put({ [Slot]: Math.max(0, Math.min(255, Math.round(Raw) || 0)) })
	const SetHex = (Raw: string) => {
		const Clean = Raw.replace(/[^0-9a-fA-F]/g, "").slice(0, 6)
		if (Clean.length === 6) Put({ 3: parseInt(Clean.slice(0, 2), 16), 4: parseInt(Clean.slice(2, 4), 16), 5: parseInt(Clean.slice(4, 6), 16) })
	}
	const Copy = () => {
		CopiedColour = [V[3], V[4], V[5]]
		toast.push("Copied")
	}
	const Paste = () => {
		if (CopiedColour) Put({ 3: CopiedColour[0], 4: CopiedColour[1], 5: CopiedColour[2] })
		else toast.push("Copy a colour first.")
	}
	const SetTime = (Slot: number, Raw: number) => Put({ [Slot]: Math.max(0, Math.min(999, Number.isFinite(Raw) ? Raw : 0)) })
	const Label = (Id: number) => SPECIAL_COLOUR_CHANNELS.find((Entry) => Entry.id === Id)?.label ?? (Id === 1005 ? "P1" : Id === 1006 ? "P2" : String(Id))
	const SPECIALS = [...SPECIAL_COLOUR_CHANNELS, { label: "P1", id: 1005 }, { label: "P2", id: 1006 }]
	const Step = (Id: number, Direction: number) => Math.max(0, Math.min(999, (Id > 999 ? (Direction < 0 ? 1000 : 0) : Id) + Direction))
	let Special: "" | "target" | "copy" = ""
	let NamesOpen = false
	const TIMES = [{ slot: 1, label: "Fade In:" }, { slot: 2, label: "Hold:" }, { slot: 0, label: "Fade Out:" }]
	const HELP = [
		[{ text: "Applies a temporary " }, { text: "color effect", color: "#40e348" }, { text: " to a group or channel. Set which using " }, { text: "Target Type", color: "#ffff00" }, { text: "." }],
		[{ text: "If set to group, you can toggle between main and detail colors." }],
		[{ text: "Color Mode", color: "#60abef" }, { text: " tints the target to the selected color." }],
		[{ text: "HSV Mode", color: "#ff00ff" }, { text: " modifies the base color's hue, saturation, and brightness values." }],
		[{ text: "Exclusive", color: "#ff5a5a" }, { text: " disables all other pulses using the same ID when activated (not visible in editor)." }],
	]
</script>

<GDDialog title="" width={1007} height={694} helpLines={HELP} on:close={() => !Special && !NamesOpen && dispatch("close")}>
	<GDAt x={355} y={32}><GDText font="white" text="Setup Pulse Effect" size={40} /></GDAt>
	{#if !V[11]}
		<div class="panel" style="left: 63px; top: 66px; width: 584px; height: 325px"></div>
		<div class="swatch" style="background: #{Hex}"></div>
		{#each ["R", "G", "B"] as Name, Index}
			<GDAt x={210} y={142 + Index * 63}><GDText font="gold" text={Name + ":"} size={28} /></GDAt>
			<GDAt x={266} y={139 + Index * 63}><input class="box" style="width: 68px; height: 40px; font-size: 24px" type="text" maxlength="3" aria-label={Name} value={V[3 + Index]} on:change={(e) => SetRgb(3 + Index, +e.currentTarget.value)} /></GDAt>
		{/each}
		<GDAt x={124} y={330}><GDText font="gold" text="HEX:" size={28} /></GDAt>
		<GDAt x={232} y={328}><input class="box" style="width: 135px; height: 40px; font-size: 24px; text-transform: uppercase" type="text" maxlength="6" aria-label="Hex" value={Hex.toUpperCase()} on:change={(e) => SetHex(e.currentTarget.value)} /></GDAt>
		<GDAt x={485} y={229}><ColourWheel hex={Hex} on:colour={(e) => SetHex(e.detail)} /></GDAt>
		<GDAt x={929} y={53}><GDButton color="grey" fixedWidth={122} fixedHeight={62} label="Copy" textSize={28} on:click={Copy} /></GDAt>
		<GDAt x={929} y={143}><GDButton color="grey" fixedWidth={122} fixedHeight={62} label="Paste" textSize={28} on:click={Paste} /></GDAt>
	{:else}
		<div class="panel" style="left: 75px; top: 92px; width: 515px; height: 306px"></div>
		<GDAt x={332} y={119}><GDText font="white" text={"Hue: " + Math.round(V[12])} size={28} /></GDAt>
		<GDAt x={560} y={122}><button class="img wiggle_button" aria-label="Reset HSV" on:click={() => Put({ 12: 0, 13: 1, 14: 1, 15: 0 })}><img src="/gd/editor/btn/GJ_trashBtn_001.png" alt="" width="44" /></button></GDAt>
		<GDAt x={332} y={167}><div style="width: 400px"><GDSlider height={24} value={(V[12] + 180) / 360} on:input={(e) => Put({ 12: Math.round(e.detail * 360) - 180 })} /></div></GDAt>
		<GDTick x={134} y={214} checked={!!(V[15] & 4)} on:toggle={() => Put({ 15: V[15] ^ 4, 13: V[15] & 4 ? 1 : 0 })} />
		<GDAt x={362} y={215}><GDText font="white" text={"Saturation: " + (V[15] & 4 ? "+" : "x") + V[13].toFixed(2)} size={28} /></GDAt>
		<GDAt x={332} y={262}><div style="width: 400px"><GDSlider height={24} value={V[15] & 4 ? (V[13] + 1) / 2 : V[13] / 2} on:input={(e) => Put({ 13: V[15] & 4 ? e.detail * 2 - 1 : e.detail * 2 })} /></div></GDAt>
		<GDTick x={134} y={310} checked={!!(V[15] & 8)} on:toggle={() => Put({ 15: V[15] ^ 8, 14: V[15] & 8 ? 1 : 0 })} />
		<GDAt x={362} y={311}><GDText font="white" text={"Brightness: " + (V[15] & 8 ? "+" : "x") + V[14].toFixed(2)} size={28} /></GDAt>
		<GDAt x={332} y={357}><div style="width: 400px"><GDSlider height={24} value={V[15] & 8 ? (V[14] + 1) / 2 : V[14] / 2} on:input={(e) => Put({ 14: V[15] & 8 ? e.detail * 2 - 1 : e.detail * 2 })} /></div></GDAt>

		<GDTick x={845} y={53} label={"Static\nHSV"} size={19} checked={!!V[17]} on:toggle={(e) => Put({ 17: e.detail ? 1 : 0 })} />
		<GDAt x={934} y={153}><button class="img wiggle_button" aria-label="Special colours" on:click={() => (Special = "copy")}><img src="/gd/editor/btn/GJ_plus2Btn_001.png" alt="" width="44" /></button></GDAt>
		<GDAt x={820} y={177}><GDText font="gold" text="Color ID" size={28} /></GDAt>
		<GDAt x={820} y={243}>
			<div class="stepper">
				<button class="img wiggle_button" aria-label="Previous colour" on:click={() => Put({ 16: Step(V[16], -1) })}><img src="/gd/editor/btn/edit_leftBtn_001.png" alt="" height="50" /></button>
				<input class="box" style="width: 112px; height: 66px" type="text" aria-label="Color ID" value={Label(V[16])} on:change={(e) => Put({ 16: Math.max(0, Math.min(999, parseInt(e.currentTarget.value) || 0)) })} />
				<button class="img wiggle_button flip" aria-label="Next colour" on:click={() => Put({ 16: Step(V[16], 1) })}><img src="/gd/editor/btn/edit_leftBtn_001.png" alt="" height="50" /></button>
			</div>
		</GDAt>
	{/if}

	{#if !V[6]}
		<GDTick x={691} y={53} label={"Main\nOnly"} size={19} checked={V[7] === 1} on:toggle={(e) => Put({ 7: e.detail ? 1 : 0 })} />
		<GDTick x={691} y={120} label={"Detail\nOnly"} size={19} checked={V[7] === 2} on:toggle={(e) => Put({ 7: e.detail ? 2 : 0 })} />
	{/if}

	{#each TIMES as Time, Index}
		<div class="right" style="right: {1007 - 405}px; top: {421 + Index * 61}px"><GDText font="gold" text={Time.label} size={28} /></div>
		<GDAt x={215} y={448 + Index * 61}><div style="width: 390px"><GDSlider height={24} value={Math.min(10, V[Time.slot]) / 10} on:input={(e) => SetTime(Time.slot, Math.round(e.detail * 200) / 20)} /></div></GDAt>
		<GDAt x={525} y={446 + Index * 61}><input class="box" style="width: 135px; height: 45px" type="text" inputmode="decimal" aria-label={Time.label} value={V[Time.slot]} on:change={(e) => SetTime(Time.slot, parseFloat(e.currentTarget.value.replace(",", ".")))} /></GDAt>
	{/each}

	<GDAt x={826} y={315}><GDText font="gold" text="Pulse Mode" size={28} /></GDAt>
	<GDAt x={748} y={369}><GDGreyButton label="Color" width={133} height={54} size={30} font="white" selected={!V[11]} on:click={() => Put({ 11: 0 })} /></GDAt>
	<GDAt x={906} y={369}><GDGreyButton label="HSV" width={133} height={54} size={30} font="white" selected={!!V[11]} on:click={() => Put({ 11: 1 })} /></GDAt>
	<GDAt x={826} y={428}><GDText font="gold" text="Target Type" size={28} /></GDAt>
	<GDAt x={748} y={481}><GDGreyButton label="Channel" width={133} height={54} size={24} font="white" selected={!!V[6]} on:click={() => Put({ 6: 1 })} /></GDAt>
	<GDAt x={906} y={481}><GDGreyButton label="Group" width={133} height={54} size={28} font="white" selected={!V[6]} on:click={() => Put({ 6: 0 })} /></GDAt>

	<GDAt x={826} y={562}><GDText font="gold" text={V[6] ? "Channel ID" : "Group ID"} size={28} /></GDAt>
	{#if V[6]}
		<GDAt x={940} y={560}><button class="img wiggle_button" aria-label="Special channels" on:click={() => (Special = "target")}><img src="/gd/editor/btn/GJ_plus2Btn_001.png" alt="" width="36" /></button></GDAt>
	{/if}
	<GDAt x={826} y={627}><GDGroupId value={mode} max={9999} freeGroup={V[6] ? freeChannel : freeGroup} showFind={true} on:change={(e) => SetTarget(e.detail)} on:find={() => (NamesOpen = true)} /></GDAt>

	<GDTick x={30} y={640} label={"Touch\nTriggered"} size={19} checked={!!V[8]} on:toggle={(e) => Put({ 8: e.detail ? 1 : 0, 9: e.detail ? 0 : V[9] })} />
	<GDTick x={231} y={640} label={"Spawn\nTriggered"} size={19} checked={!!V[9]} on:toggle={(e) => Put({ 9: e.detail ? 1 : 0, 8: e.detail ? 0 : V[8] })} />
	{#if V[8] || V[9]}
		<GDTick x={613} y={531} checked={!!V[10]} on:toggle={(e) => Put({ 10: e.detail ? 1 : 0 })} />
		<GDAt x={640} y={576}><GDText font="white" text={"Multi\nTrigger"} size={18} /></GDAt>
	{/if}
	<GDTick x={613} y={638} checked={!!V[18]} on:toggle={(e) => Put({ 18: e.detail ? 1 : 0 })} />
	<GDAt x={636} y={675}><GDText font="white" text="Exclusive" size={18} /></GDAt>
</GDDialog>

{#if Special}
	<GDDialog title="Special Color Select" width={804} height={558} infoAt="right" helpLines={[[{ text: "Select a special color channel as the target color ID." }]]} on:close={() => (Special = "")}>
		{#each SPECIALS as Entry, Index}
			<GDAt x={164 + (Index % 4) * 157} y={168 + Math.floor(Index / 4) * 112}>
				<GDGreyButton label={Entry.label} width={124} height={64} size={28} font="white" selected={(Special === "target" ? mode : V[16]) === Entry.id} on:click={() => (Special === "target" ? SetTarget(Entry.id) : Put({ 16: Entry.id }))} />
			</GDAt>
		{/each}
	</GDDialog>
{/if}

{#if NamesOpen}
	<GroupNamesDialog selected={mode} freeGroup={V[6] ? freeChannel : freeGroup} {groupUsage} on:use={(e) => { SetTarget(e.detail); NamesOpen = false }} on:close={() => (NamesOpen = false)} />
{/if}

<style>
	.panel {
		position: absolute;
		background: rgba(0, 0, 0, 0.3);
		border-radius: 18px;
	}
	.swatch {
		position: absolute;
		left: 93px;
		top: 94px;
		width: 54px;
		height: 81px;
	}
	.right {
		position: absolute;
		translate: 0 -50%;
		width: max-content;
	}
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
	.stepper {
		display: flex;
		align-items: center;
		gap: 24px;
	}
</style>
