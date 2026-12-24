<script lang="ts">
	import { createEventDispatcher } from "svelte"
	import GDDialog from "./GDDialog.svelte"
	import GDText from "./GDText.svelte"
	import GDSlider from "./GDSlider.svelte"
	import GDButton from "./GDButton.svelte"
	import ColourWheel from "./ColourWheel.svelte"
	import GDCheckbox from "./GDCheckbox.svelte"
	import { SPECIAL_COLOUR_CHANNELS, ColourTriggerChannel } from "../editor/triggerNames"

	export let id = 899
	export let mode = 0
	export let speed = 0
	export let trig = ""
	export let hex = "ffffff"
	export let opacity = 1
	export let blending = false
	const OriginalHex = hex

	const FADES = [0, 0.5, 1, 2, 3, 5, 8, 10, 15, 20]
	const dispatch = createEventDispatcher<{ change: { mode: number; speed: number; trig: string }; colour: string; style: { opacity: number; blending: boolean }; close: void }>()

	$: Channels = [0, 2, 4].map((Offset) => parseInt(hex.slice(Offset, Offset + 2), 16) || 0)
	const SPECIAL_CHANNELS = SPECIAL_COLOUR_CHANNELS
	let SpecialOpen = false
	let CopySpecialOpen = false
	$: FadeTime = trig ? parseFloat(trig.split(",")[0]) || 0 : FADES[speed % 10]
	$: Channel = ColourTriggerChannel(id, mode, trig)
	const FlagAt = (Index: number) => parseInt((trig || "").split(",")[Index]) || 0
	const FloatAt = (Index: number, Fallback: number) => {
		const Parsed = parseFloat((trig || "").split(",")[Index])
		return Number.isFinite(Parsed) ? Parsed : Fallback
	}
	$: Flags = { CopyColour: FlagAt(2), PlayerColour: FlagAt(3), Touch: FlagAt(4), Spawn: FlagAt(5), Multi: FlagAt(6), CopyId: FlagAt(7) || 1, Hue: FloatAt(8, 0), Saturation: FloatAt(9, 1), Brightness: FloatAt(10, 1), Bits: FlagAt(11) }
	const BuildTrig = (Fade: number, ChannelId: number, Current: { CopyColour: number; PlayerColour: number; Touch: number; Spawn: number; Multi: number; CopyId: number; Hue: number; Saturation: number; Brightness: number; Bits: number }) =>
		[Fade, ChannelId, Current.CopyColour, Current.PlayerColour, Current.Touch, Current.Spawn, Current.Multi, Current.CopyId, Current.Hue, Current.Saturation, Current.Brightness, Current.Bits].join(",")
	const SetFlag = (Name: "CopyColour" | "PlayerColour" | "Touch" | "Spawn" | "Multi" | "CopyId" | "Hue" | "Saturation" | "Brightness" | "Bits", Value: number) => {
		trig = BuildTrig(FadeTime, Channel, { ...Flags, [Name]: Value })
		dispatch("change", { mode, speed, trig })
	}
	const SetTriggerMode = (Mode: "Touch" | "Spawn", Enabled: boolean) => {
		const Touch = Mode === "Touch" ? (Enabled ? 1 : 0) : Enabled ? 0 : Flags.Touch
		const Spawn = Mode === "Spawn" ? (Enabled ? 1 : 0) : Enabled ? 0 : Flags.Spawn
		trig = BuildTrig(FadeTime, Channel, { ...Flags, Touch, Spawn, Multi: Touch || Spawn ? Flags.Multi : 0 })
		dispatch("change", { mode, speed, trig })
	}
	const ToggleBit = (Bit: number) => SetFlag("Bits", Flags.Bits ^ Bit)
	const ResetHsv = () => {
		trig = BuildTrig(FadeTime, Channel, { ...Flags, Hue: 0, Saturation: 1, Brightness: 1, Bits: Flags.Bits & 1 })
		dispatch("change", { mode, speed, trig })
	}
	let CopiedHex = ""
	const DefaultHex = () => "ffffff"
	$: CopyLabel = SPECIAL_CHANNELS.find((Entry) => Entry.id === Flags.CopyId)?.label ?? String(Flags.CopyId)
	$: ChannelLabel = SPECIAL_CHANNELS.find((Entry) => Entry.id === Channel)?.label ?? String(Channel)
	const SteppedChannel = (Current: number, Direction: number) => {
		const Base = Current > 999 ? (Direction < 0 ? 1000 : 0) : Current
		return Math.max(0, Math.min(999, Base + Direction))
	}
	const SetChannel2 = (Raw: number) => {
		const Next = Math.max(0, Math.min(9999, Number.isFinite(Raw) ? Math.floor(Raw) : 0))
		trig = BuildTrig(FadeTime, Next, Flags)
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
		trig = BuildTrig(Math.max(0, Math.min(60, Math.round(Raw * 100) / 100 || 0)), Channel, Flags)
		dispatch("change", { mode, speed, trig })
	}
	const SetChanges = (Target: number) => {
		mode = Target
		dispatch("change", { mode, speed, trig })
	}
	const CopyColour = () => {
		CopiedHex = hex
		try {
			navigator.clipboard?.writeText(hex)
		} catch (Failure) {}
	}
	const PasteColour = () => {
		if (CopiedHex) dispatch("colour", CopiedHex)
	}
	const SetOpacity = (Raw: number) => {
		opacity = Math.max(0.2, Math.min(1, Math.round(Raw * 100) / 100))
		dispatch("style", { opacity, blending })
	}
	const SetBlending = (Next: boolean) => {
		blending = Next
		dispatch("style", { opacity, blending })
	}
	const SPECIAL_HELP = [[{ text: "Select a special color channel as the target color ID." }]]
	const LABELS = ["R", "G", "B"]
	const HELP = [
		[{ text: "Change the attributes of a " }, { text: "color channel", color: "#40ff40" }, { text: ". Each color channel is separated by a " }, { text: "Color ID", color: "#ffff00" }, { text: ", which goes up to 999." }],
		[{ text: "This color channel can then be set in specific objects." }],
		[{ text: "Copy Color", color: "#40c8ff" }, { text: " inherits color from another channel." }],
	]
</script>

<GDDialog title="Select Color" width={920} height={620} helpLines={HELP} infoAt="title" on:close>
	{#if !Flags.CopyColour}
		<div class="compare at"><div style="flex: 7; background: {'#' + hex}"></div><div style="flex: 3; background: {'#' + OriginalHex}"></div></div>
	{/if}
	{#if Flags.CopyColour}
		<div class="hsvpanel at"></div>
		<div class="at" style="left: 305px; top: 100px; transform: translate(-50%, -50%); width: max-content"><GDText font="gold" text={"Hue: " + Math.round(Flags.Hue)} size={28} /></div>
		<button class:wiggle_button={true} class="at plus" style="left: 512px; top: 102px" aria-label="Reset HSV" on:click={ResetHsv}><img src="/gd/editor/btn/GJ_trashBtn_001.png" alt="" /></button>
		<div class="at" style="left: 305px; top: 143px; width: 363px; transform: translate(-50%, -50%)"><GDSlider height={26} value={(Flags.Hue + 180) / 360} on:input={(e) => SetFlag("Hue", Math.round(e.detail * 360) - 180)} /></div>
		<div class="at" style="left: 119px; top: 188px; transform: translate(0, -50%)"><GDCheckbox checked={!!(Flags.Bits & 4)} on:toggle={() => ToggleBit(4)} /></div>
		<div class="at" style="left: 177px; top: 188px; transform: translate(0, -50%); width: max-content"><GDText font="gold" text={"Saturation: x" + Flags.Saturation.toFixed(2)} size={28} /></div>
		<div class="at" style="left: 305px; top: 231px; width: 363px; transform: translate(-50%, -50%)"><GDSlider height={26} value={Math.min(1, Flags.Saturation / 2)} on:input={(e) => SetFlag("Saturation", Math.round(e.detail * 200) / 100)} /></div>
		<div class="at" style="left: 119px; top: 276px; transform: translate(0, -50%)"><GDCheckbox checked={!!(Flags.Bits & 8)} on:toggle={() => ToggleBit(8)} /></div>
		<div class="at" style="left: 177px; top: 276px; transform: translate(0, -50%); width: max-content"><GDText font="gold" text={"Brightness: x" + Flags.Brightness.toFixed(2)} size={28} /></div>
		<div class="at" style="left: 305px; top: 320px; width: 363px; transform: translate(-50%, -50%)"><GDSlider height={26} value={Math.min(1, Flags.Brightness / 2)} on:input={(e) => SetFlag("Brightness", Math.round(e.detail * 200) / 100)} /></div>
		<div class="at" style="left: 666px; top: 65px; transform: translate(0, -50%)"><GDCheckbox labelFont="white" checked={!(Flags.Bits & 1)} label={"Legacy\nHSV"} size={22} on:toggle={() => ToggleBit(1)} /></div>
		<button class:wiggle_button={true} class="at plus" style="left: 870px; top: 70px" aria-label="Special colours" on:click={() => (CopySpecialOpen = true)}><img src="/gd/editor/btn/GJ_plus2Btn_001.png" alt="" /></button>
		<div class="at" style="left: 766px; top: 126px; transform: translate(-50%, -50%); width: max-content"><GDText font="gold" text="Channel ID" size={32} /></div>
		<div class="at stepper" style="left: 768px; top: 186px; transform: translate(-50%, -50%)">
			<button class:wiggle_button={true} aria-label="Previous" on:click={() => SetFlag("CopyId", SteppedChannel(Flags.CopyId, -1))}><img src="/gd/editor/btn/edit_leftBtn_001.png" alt="" /></button>
			<input class="idbox" type="text" value={CopyLabel} on:change={(e) => SetFlag("CopyId", Math.max(1, Math.min(9999, parseInt(e.currentTarget.value) || Flags.CopyId)))} />
			<button class:wiggle_button={true} class="flip" aria-label="Next" on:click={() => SetFlag("CopyId", SteppedChannel(Flags.CopyId, 1))}><img src="/gd/editor/btn/edit_leftBtn_001.png" alt="" /></button>
		</div>
		<div class="at" style="left: 666px; top: 272px; transform: translate(0, -50%)"><GDCheckbox labelFont="white" checked={!!(Flags.Bits & 2)} label="Copy Opacity" size={22} on:toggle={() => ToggleBit(2)} /></div>
	{:else}
	<div class="at" style="left: 457px; top: 235px; transform: translate(-50%, -50%)"><ColourWheel {hex} on:colour={(e) => dispatch("colour", e.detail)} /></div>
	{/if}

	{#if !Flags.CopyColour}
	{#each LABELS as Label, Index}
		<div class="at" style="left: {55 + Index * 87}px; top: 163px; transform: translate(-50%, -50%)"><GDText font="gold" text={Label + ":"} size={22} /></div>
		<input class="box at" style="left: {55 + Index * 87}px; top: 202px; width: 66px" type="text" maxlength="3" value={Channels[Index]} on:change={(e) => SetChannel(Index, parseInt(e.currentTarget.value) || 0)} />
	{/each}
	<div class="at" style="left: 141px; top: 253px; transform: translate(-50%, -50%)"><GDText font="gold" text="HEX:" size={22} /></div>
	<input class="box at" style="left: 142px; top: 293px; width: 128px; text-transform: uppercase" type="text" maxlength="6" value={hex.toUpperCase()} on:change={(e) => SetHex(e.currentTarget.value)} />
	{/if}

	{#if id !== 29 && id !== 30}
		<div class="at" style="left: 764px; top: 437px; transform: translate(-50%, -50%)"><GDText font="gold" text="Color ID" size={32} /></div>
		<button class:wiggle_button={true} class="at plus" style="left: 879px; top: 437px" aria-label="Special colours" on:click={() => (SpecialOpen = true)}><img src="/gd/editor/btn/GJ_plus2Btn_001.png" alt="" /></button>
		<div class="at stepper" style="left: 768px; top: 498px; transform: translate(-50%, -50%)">
			<button class:wiggle_button={true} aria-label="Previous" on:click={() => SetChannel2(SteppedChannel(Channel, -1))}><img src="/gd/editor/btn/edit_leftBtn_001.png" alt="" /></button>
			<input class="idbox" type="text" value={ChannelLabel} on:change={(e) => SetChannel2(Number.isNaN(parseInt(e.currentTarget.value)) ? Channel : parseInt(e.currentTarget.value))} />
			<button class:wiggle_button={true} class="flip" aria-label="Next" on:click={() => SetChannel2(SteppedChannel(Channel, 1))}><img src="/gd/editor/btn/edit_leftBtn_001.png" alt="" /></button>
		</div>
	{/if}
	{#if SpecialOpen}
		<GDDialog title="Special Color Select" width={720} height={460} helpLines={SPECIAL_HELP} infoAt="right" on:close={() => (SpecialOpen = false)}>
			{#each SPECIAL_CHANNELS as Entry, Index}
				<div class="at" style="left: {148 + (Index % 4) * 141}px; top: {149 + Math.floor(Index / 4) * 97}px; transform: translate(-50%, -50%)">
					<GDButton color={Channel === Entry.id ? "blue" : "grey"} fixedWidth={110} fixedHeight={58} label={Entry.label.toUpperCase()} textSize={28} on:click={() => SetChannel2(Entry.id)} />
				</div>
			{/each}
		</GDDialog>
	{/if}

	{#if CopySpecialOpen}
		<GDDialog title="Special Color Select" width={720} height={460} helpLines={SPECIAL_HELP} infoAt="right" on:close={() => (CopySpecialOpen = false)}>
			{#each SPECIAL_CHANNELS as Entry, Index}
				<div class="at" style="left: {148 + (Index % 4) * 141}px; top: {149 + Math.floor(Index / 4) * 97}px; transform: translate(-50%, -50%)">
					<GDButton color={Flags.CopyId === Entry.id ? "blue" : "grey"} fixedWidth={110} fixedHeight={58} label={Entry.label.toUpperCase()} textSize={28} on:click={() => SetFlag("CopyId", Entry.id)} />
				</div>
			{/each}
		</GDDialog>
	{/if}
	{#if Flags.Touch || Flags.Spawn}
	<div class="at" style="left: 18px; top: 395px; transform: translate(0, -50%)"><GDCheckbox labelFont="white" checked={!!Flags.Multi} label={"Multi Trigger"} size={22} on:toggle={(e) => SetFlag("Multi", e.detail ? 1 : 0)} /></div>
	{/if}
	{#if !Flags.CopyColour}
	<div class="at" style="left: 849px; top: 40px; transform: translate(-50%, -50%)"><GDButton color="grey" fixedWidth={118} fixedHeight={62} label="Copy" textSize={26} on:click={CopyColour} /></div>
	<div class="at" style="left: 849px; top: 121px; transform: translate(-50%, -50%)"><GDButton color="grey" fixedWidth={118} fixedHeight={62} label="Paste" textSize={26} on:click={PasteColour} /></div>
	<div class="at" style="left: 849px; top: 204px; transform: translate(-50%, -50%)"><GDButton color="grey" fixedWidth={118} fixedHeight={62} label="Default" textSize={22} on:click={() => dispatch("colour", DefaultHex())} /></div>
	{/if}

	<div class="at" style="left: 766px; top: 344px; width: max-content; transform: translate(-50%, -50%)"><GDText font="gold" text={"Opacity: " + opacity.toFixed(2)} size={30} /></div>
	<div class="at" style="left: 766px; top: 382px; width: 247px; transform: translate(-50%, -50%)"><GDSlider height={26} value={opacity} on:input={(e) => SetOpacity(e.detail)} /></div>

	<div class="at" style="left: 331px; top: 455px; transform: translate(-50%, -50%)"><GDText font="gold" text="Fade Time:" size={32} /></div>
	<input class="box at" style="left: 530px; top: 451px; width: 150px; height: 55px; font-size: 28px" type="text" inputmode="decimal" value={FadeTime.toFixed(2)} on:change={(e) => SetFade(parseFloat(e.currentTarget.value.replace(",", ".")) || 0)} />
	<div class="at" style="left: 439px; top: 509px; width: 340px; transform: translate(-50%, -50%)"><GDSlider height={26} value={Math.min(FadeTime, 20) / 20} on:input={(e) => SetFade(Math.round(e.detail * 400) / 20)} /></div>

	<div class="at" style="left: 18px; top: 453px; transform: translate(0, -50%)"><GDCheckbox labelFont="white" checked={!!Flags.CopyColour} label={"Copy Color"} size={22} on:toggle={(e) => SetFlag("CopyColour", e.detail ? 1 : 0)} /></div>
	<div class="at" style="left: 18px; top: 516px; transform: translate(0, -50%)"><GDCheckbox labelFont="white" checked={blending} label={"Blending"} size={22} on:toggle={(e) => SetBlending(e.detail)} /></div>
	<div class="at" style="left: 18px; top: 581px; transform: translate(0, -50%)"><GDCheckbox labelFont="white" checked={Flags.PlayerColour === 1} label={"Player\nColor 1"} size={22} on:toggle={(e) => SetFlag("PlayerColour", e.detail ? 1 : 0)} /></div>
	<div class="at" style="left: 218px; top: 581px; transform: translate(0, -50%)"><GDCheckbox labelFont="white" checked={Flags.PlayerColour === 2} label={"Player\nColor 2"} size={22} on:toggle={(e) => SetFlag("PlayerColour", e.detail ? 2 : 0)} /></div>
	<div class="at" style="left: 571px; top: 581px; transform: translate(0, -50%)"><GDCheckbox labelFont="white" checked={!!Flags.Touch} label={"Touch\nTrigger"} size={22} on:toggle={(e) => SetTriggerMode("Touch", e.detail)} /></div>
	<div class="at" style="left: 757px; top: 581px; transform: translate(0, -50%)"><GDCheckbox labelFont="white" checked={!!Flags.Spawn} label={"Spawn\nTrigger"} size={22} on:toggle={(e) => SetTriggerMode("Spawn", e.detail)} /></div>
</GDDialog>

<style>
	.at {
		position: absolute;
	}
	.compare {
		left: 16px;
		top: 18px;
		width: 62px;
		height: 92px;
		display: flex;
		flex-direction: column;
		border: 2px solid #000;
		box-sizing: border-box;
	}
	.hsvpanel {
		left: 69px;
		top: 75px;
		width: 471px;
		height: 282px;
		background: rgba(0, 0, 0, 0.43);
		border-radius: 14px;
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
		line-height: 2;
		padding: 0;
	}
	.plus,
	.stepper button {
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
		translate: -50% -50%;
	}
	.stepper {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.stepper button {
		translate: none;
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
		width: 118px;
		height: 60px;
		box-sizing: border-box;
		background: rgba(0, 0, 0, 0.43);
		border: 0;
		border-radius: 10px;
		color: #fff;
		font-family: Pusab, sans-serif;
		font-size: 26px;
		text-align: center;
		line-height: 2;
		padding: 0;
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
