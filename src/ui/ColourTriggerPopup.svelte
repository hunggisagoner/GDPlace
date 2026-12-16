<script lang="ts">
	import { createEventDispatcher } from "svelte"
	import GDDialog from "./GDDialog.svelte"
	import GDText from "./GDText.svelte"
	import GDSlider from "./GDSlider.svelte"
	import GDButton from "./GDButton.svelte"
	import ColourWheel from "./ColourWheel.svelte"

	export let id = 899
	export let mode = 0
	export let speed = 0
	export let trig = ""
	export let hex = "ffffff"
	const OriginalHex = hex

	const FADES = [0, 0.5, 1, 2, 3, 5, 8, 10, 15, 20]
	const dispatch = createEventDispatcher<{ change: { mode: number; speed: number; trig: string }; colour: string; close: void }>()

	$: Channels = [0, 2, 4].map((Offset) => parseInt(hex.slice(Offset, Offset + 2), 16) || 0)
	const DefaultChannels: Record<number, number> = { 29: 1000, 30: 1001, 900: 1009 }
	const SPECIAL_CHANNELS = [
		{ label: "BG", id: 1000 },
		{ label: "G1", id: 1001 },
		{ label: "G2", id: 1009 },
		{ label: "Line", id: 1002 },
		{ label: "3DL", id: 1003 },
		{ label: "Obj", id: 1004 },
		{ label: "MG", id: 1013 },
	]
	let SpecialOpen = false
	$: FadeTime = trig ? parseFloat(trig.split(",")[0]) || 0 : FADES[speed % 10]
	$: Channel = (() => {
		const Parsed = parseInt(trig.split(",")[1])
		return Parsed > 0 ? Parsed : (DefaultChannels[id] ?? (mode ? 1001 : 1000))
	})()
	$: ChannelLabel = SPECIAL_CHANNELS.find((Entry) => Entry.id === Channel)?.label ?? String(Channel)
	const SetChannel2 = (Raw: number) => {
		const Next = Math.max(1, Math.min(9999, Math.floor(Raw) || 1))
		trig = `${FadeTime},${Next}`
		mode = Next === 1001 || Next === 1009 ? 1 : 0
		dispatch("change", { mode, speed, trig })
	}
	const SetChannel = (Index: number, Amount: number) => {
		const Next = [...Channels]
		Next[Index] = Math.max(0, Math.min(255, Math.round(Amount)))
		dispatch("colour", Next.map((Part) => Part.toString(16).padStart(2, "0")).join(""))
	}
	const SetHex = (Raw: string) => {
		const Clean = Raw.replace(/[^0-9a-fA-F]/g, "").slice(0, 6).toLowerCase()
		if (Clean.length === 6) dispatch("colour", Clean)
	}
	const SetFade = (Raw: number) => {
		trig = `${Math.max(0, Math.min(60, Math.round(Raw * 100) / 100 || 0))},${Channel}`
		dispatch("change", { mode, speed, trig })
	}
	const SetChanges = (Target: number) => {
		mode = Target
		dispatch("change", { mode, speed, trig })
	}
	const LABELS = ["R", "G", "B"]
	const HELP = [
		[{ text: "Change the attributes of a colour." }],
		[{ text: "Pick the colour with " }, { text: "R G B", color: "#ffff00" }, { text: " or " }, { text: "HEX", color: "#ffff00" }, { text: "." }],
		[{ text: "Fade Time", color: "#40ff40" }, { text: " is how long the colour takes to change." }],
	]
</script>

<GDDialog title="Select Color" width={920} height={620} helpLines={HELP} on:close>
	<div class="swatch at" style="left: 46px; top: 118px; background: {'#' + hex}"></div>
	<div class="swatch at" style="left: 46px; top: 164px; background: {'#' + OriginalHex}"></div>
	<div class="at" style="left: 460px; top: 230px; transform: translate(-50%, -50%)"><ColourWheel {hex} on:colour={(e) => dispatch("colour", e.detail)} /></div>

	{#each LABELS as Label, Index}
		<div class="at" style="left: {60 + Index * 76}px; top: 222px; transform: translate(-50%, -50%)"><GDText font="gold" text={Label + ":"} size={22} /></div>
		<input class="box at" style="left: {60 + Index * 76}px; top: 260px; width: 68px" type="text" maxlength="3" value={Channels[Index]} on:change={(e) => SetChannel(Index, parseInt(e.currentTarget.value) || 0)} />
	{/each}
	<div class="at" style="left: 136px; top: 312px; transform: translate(-50%, -50%)"><GDText font="gold" text="HEX:" size={22} /></div>
	<input class="box at" style="left: 136px; top: 350px; width: 152px" type="text" maxlength="6" value={hex} on:change={(e) => SetHex(e.currentTarget.value)} />

	{#if id !== 29 && id !== 30}
		<div class="at" style="left: 760px; top: 443px; transform: translate(-50%, -50%)"><GDText font="gold" text="Color ID" size={32} /></div>
		<button class="at plus" style="left: 870px; top: 443px" aria-label="Special colours" on:click={() => (SpecialOpen = true)}><img src="/gd/editor/btn/GJ_plus2Btn_001.png" alt="" /></button>
		<div class="at stepper" style="left: 760px; top: 500px; transform: translate(-50%, -50%)">
			<button aria-label="Previous" on:click={() => SetChannel2(Channel - 1)}><img src="/gd/editor/btn/edit_leftBtn_001.png" alt="" /></button>
			<input class="idbox" type="text" value={ChannelLabel} on:change={(e) => SetChannel2(parseInt(e.currentTarget.value) || Channel)} />
			<button class="flip" aria-label="Next" on:click={() => SetChannel2(Channel + 1)}><img src="/gd/editor/btn/edit_leftBtn_001.png" alt="" /></button>
		</div>
	{/if}
	{#if SpecialOpen}
		<div class="special">
			<GDText font="gold" text="Special Color Select" size={34} />
			<div class="choices wrap">
				{#each SPECIAL_CHANNELS as Entry}
					<GDButton color={Channel === Entry.id ? "green" : "purple"} label={Entry.label} textSize={24} on:click={() => { SetChannel2(Entry.id); SpecialOpen = false }} />
				{/each}
			</div>
			<GDButton color="green" label="OK" on:click={() => (SpecialOpen = false)} />
		</div>
	{/if}

	<div class="at" style="left: 390px; top: 450px; transform: translate(-50%, -50%)"><GDText font="gold" text="Fade Time:" size={32} /></div>
	<input class="box at" style="left: 560px; top: 450px; width: 110px; height: 55px; font-size: 28px" type="number" step="0.05" min="0" max="60" value={FadeTime} on:change={(e) => SetFade(+e.currentTarget.value)} />
	<div class="at" style="left: 460px; top: 505px; width: 330px; transform: translate(-50%, -50%)"><GDSlider height={26} value={Math.min(FadeTime, 20) / 20} on:input={(e) => SetFade(Math.round(e.detail * 400) / 20)} /></div>
</GDDialog>

<style>
	.at {
		position: absolute;
	}
	.swatch {
		width: 42px;
		height: 42px;
		transform: translate(-50%, -50%);
		border: 2px solid #000;
		box-sizing: border-box;
	}
	.box {
		height: 50px;
		box-sizing: border-box;
		transform: translate(-50%, -50%);
		background: rgba(0, 0, 0, 0.43);
		border: 0;
		border-radius: 10px;
		color: #fff;
		font-family: Pusab, sans-serif;
		font-size: 22px;
		text-align: center;
	}
	.plus,
	.stepper button {
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
		transform: translate(-50%, -50%);
	}
	.stepper {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.stepper button {
		transform: none;
	}
	.plus img {
		height: 46px;
	}
	.stepper img {
		height: 52px;
	}
	.stepper .flip img {
		transform: scaleX(-1);
	}
	.idbox {
		width: 92px;
		height: 60px;
		box-sizing: border-box;
		background: rgba(0, 0, 0, 0.43);
		border: 0;
		border-radius: 10px;
		color: #fff;
		font-family: Pusab, sans-serif;
		font-size: 26px;
		text-align: center;
	}
	.special {
		position: absolute;
		inset: 60px 100px;
		z-index: 5;
		background: #a0522d;
		border: 6px solid #5a2d12;
		border-radius: 20px;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: space-around;
	}
	.wrap {
		flex-wrap: wrap;
		justify-content: center;
		max-width: 600px;
	}
	.choices {
		display: flex;
		gap: 12px;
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
