<script lang="ts">
	// "Edit Object" of an ordinary object, like Geometry Dash: Detail / Base colour channel, Text of a text object,
	// the colour and HSV windows, the custom channel list and the single colour setting (gear).
	import { createEventDispatcher } from "svelte"
	import GDDialog from "./GDDialog.svelte"
	import GDText from "./GDText.svelte"
	import GDButton from "./GDButton.svelte"
	import GDCheckbox from "./GDCheckbox.svelte"
	import GDSlider from "./GDSlider.svelte"
	import GDNumberField from "./GDNumberField.svelte"
	import ColourWheel from "./ColourWheel.svelte"
	import { toast } from "./notify"
	import { COLOUR_AS_BASE_BIT, COLOUR_AS_DETAIL_BIT, EffectiveHex, type GDObject } from "../editor/object"

	export let object: GDObject
	export let tintable = true
	export let freeChannel: () => number
	export let channelColours: Record<number, string> = {}

	const dispatch = createEventDispatcher<{ edit: (o: GDObject) => void; channel: { channel: number; hex: string }; split: void; picker: boolean; close: void }>()
	const Edit = (Change: (o: GDObject) => void) => dispatch("edit", Change)

	// objects with a second colour have a real picture in objects/detail (the others have a 4px placeholder)
	let TwoColours = false
	let Probed = -1
	$: if (object.id !== Probed) {
		Probed = object.id
		const Picture = new Image()
		Picture.onload = () => (TwoColours = Picture.naturalWidth > 4)
		Picture.onerror = () => (TwoColours = false)
		Picture.src = `/objects/detail/${object.id}.png`
	}
	$: IsText = object.id === 914
	$: AsDetail = (object.optionFlags & (1 << COLOUR_AS_DETAIL_BIT)) !== 0
	$: AsBase = (object.optionFlags & (1 << COLOUR_AS_BASE_BIT)) !== 0

	let Tab: "base" | "detail" | "text" = "base"
	$: Shown = Tab === "text" && IsText ? "text" : TwoColours ? (Tab === "text" ? "base" : Tab) : AsDetail ? "detail" : "base"
	$: Detail = Shown === "detail"
	$: Title = Detail ? "Detail" : "Base"
	$: Channel = Detail ? object.detailChannel : object.mainChannel
	$: Colour = Detail ? object.detailColor : object.mainColor
	$: Custom = Channel > 0 && Channel < 1000
	$: Hex = (EffectiveHex(Channel, Colour.hex || "ffffff") || "ffffff").toLowerCase()
	$: Table = channelColours

	let View: "" | "gear" | "colour" | "hsv" | "both" | "browse" = ""

	const Pick = (Target: number) => Edit((o) => (Detail ? (o.detailChannel = Target) : (o.mainChannel = Target)))
	const SetHex = (Value: string) => {
		const Clean = Value.toLowerCase().replace(/[^0-9a-f]/g, "")
		if (Clean.length !== 6) return
		if (Custom) {
			Table = { ...Table, [Channel]: Clean }
			dispatch("channel", { channel: Channel, hex: Clean })
			Edit(() => {})
		} else {
			if (Colour.blending && Clean === "000000") return
			Edit((o) => ((Detail ? o.detailColor : o.mainColor).hex = Clean))
		}
	}
	const Style = (Change: { opacity?: number; blending?: boolean }) => Edit((o) => Object.assign(Detail ? o.detailColor : o.mainColor, Change))
	const Rgb = (Index: number) => parseInt(Hex.slice(Index * 2, Index * 2 + 2), 16)
	const SetRgb = (Index: number, Value: number) => {
		const Parts = [Rgb(0), Rgb(1), Rgb(2)]
		Parts[Index] = Math.max(0, Math.min(255, Math.round(Value)))
		SetHex(Parts.map((Part) => Part.toString(16).padStart(2, "0")).join(""))
	}

	let Clipboard = ""
	const CopyHex = () => {
		Clipboard = Hex
		toast.push("Copied")
	}
	const PasteHex = () => (Clipboard ? SetHex(Clipboard) : void toast.push("Copy a colour first."))
	let CopyFrom = false
	const CopyChannel = (Target: number) => {
		if (Table[Target]) SetHex(Table[Target])
		else toast.push("That channel has no colour yet.")
	}
	// Copy / Paste beside the menu: both colours and both channels of an object
	let Held: { main: number; detail: number; mainHex: string; detailHex: string } | null = null
	const CopyColours = () => {
		Held = { main: object.mainChannel, detail: object.detailChannel, mainHex: object.mainColor.hex, detailHex: object.detailColor.hex }
		toast.push("Copied")
	}
	const PasteColours = () => {
		const From = Held
		if (!From) return void toast.push("Copy an object first.")
		Edit((o) => {
			o.mainChannel = From.main
			o.detailChannel = From.detail
			o.mainColor.hex = From.mainHex
			o.detailColor.hex = From.detailHex
		})
	}

	// ---- HSV: shifts the colour of this object only, from the colour it had when the window was opened ----
	let H = 0, S = 1, V = 1
	let AddS = false, AddV = false
	let Start = "ffffff"
	const OpenHsv = (Next: "hsv" | "both") => {
		Start = Hex
		H = 0
		S = AddS ? 0 : 1
		V = AddV ? 0 : 1
		View = Next
	}
	const Shift = (From: string) => {
		const [r, g, b] = [0, 2, 4].map((i) => parseInt(From.slice(i, i + 2), 16) / 255)
		const Max = Math.max(r, g, b), Delta = Max - Math.min(r, g, b)
		let h = !Delta ? 0 : Max === r ? ((g - b) / Delta) % 6 : Max === g ? (b - r) / Delta + 2 : (r - g) / Delta + 4
		h = (((h * 60 + H) % 360) + 360) % 360
		const s = Math.max(0, Math.min(1, AddS ? (Max ? Delta / Max : 0) + S : (Max ? Delta / Max : 0) * S))
		const v = Math.max(0, Math.min(1, AddV ? Max + V : Max * V))
		const f = (n: number) => {
			const k = (n + h / 60) % 6
			return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))).toString(16).padStart(2, "0")
		}
		return f(5) + f(3) + f(1)
	}
	// the object leaves its channel: a shifted colour is its own
	const ApplyHsv = () => {
		const Next = Shift(Start)
		const Target = Detail
		Edit((o) => {
			if (Target) o.detailChannel = 0
			else o.mainChannel = 0
			const C = Target ? o.detailColor : o.mainColor
			if (!(C.blending && Next === "000000")) C.hex = Next
		})
	}
	const ResetHsv = () => {
		H = 0
		S = AddS ? 0 : 1
		V = AddV ? 0 : 1
		ApplyHsv()
	}

	const SetRole = (Bit: number) =>
		Edit((o) => {
			o.optionFlags &= ~((1 << COLOUR_AS_BASE_BIT) | (1 << COLOUR_AS_DETAIL_BIT))
			if (Bit >= 0) o.optionFlags |= 1 << Bit
		})

	// ---- text object ----
	const KERNING_MIN = -10, KERNING_MAX = 20
	$: Kerning = object.TriggerValue(0, 0)
	const SetText = (Value: string) => Edit((o) => (o.text = Value.replace(/[\u0000-\u001f]/g, "").slice(0, 40)))
	const SetKerning = (Fraction: number) => {
		const Next = Math.round(KERNING_MIN + Fraction * (KERNING_MAX - KERNING_MIN))
		if (Next !== Kerning) Edit((o) => (o.trig = Next ? String(Next) : ""))
	}

	let Page = 0
	const PER_PAGE = 24
	const PAGES = Math.ceil(999 / PER_PAGE)

	const SPECIAL = [
		{ label: "P-Col 1", id: 1005 },
		{ label: "P-Col 2", id: 1006 },
		{ label: "Light BG", id: 1007 },
		{ label: "Default", id: 0 },
	]
	const HELP = [
		[{ text: "Choose the " }, { text: "colour channel", color: "#40e348" }, { text: " of the object. The square at the bottom right changes the channel's colour." }],
		[{ text: "Next Free", color: "#ffff00" }, { text: " takes a channel nobody uses yet (up to 999)." }],
		[{ text: "HSV", color: "#60abef" }, { text: " changes hue, saturation and brightness of this object only." }],
		[{ text: "Copy and Paste", color: "#ff00ff" }, { text: " put the same colours on other objects." }],
		[{ text: "Channel colours are shared by everyone on the map." }],
	]
	const GEAR_HELP = [[{ text: "Choose whether a one colour object counts as base or detail colour." }]]
</script>

<GDDialog title={Shown === "text" ? "Insert Text" : `${Title} Color`} width={1000} height={660} sideRoom={150} helpLines={HELP} infoAt="right" on:close>
	<div class="tabs">
		{#if TwoColours}
			<GDButton color={Shown === "detail" ? "purple" : "grey"} label="Detail" fixedWidth={220} fixedHeight={74} textSize={38} on:click={() => (Tab = "detail")} />
			<GDButton color={Shown === "base" ? "purple" : "grey"} label="Base" fixedWidth={180} fixedHeight={74} textSize={38} on:click={() => (Tab = "base")} />
		{:else}
			<GDButton color={Shown !== "text" ? "purple" : "grey"} label={AsDetail ? "Detail" : "Base"} fixedWidth={230} fixedHeight={74} textSize={38} on:click={() => (Tab = "base")} />
		{/if}
		<button class="gear invis_button wiggle_button" aria-label="Settings" on:click={() => (View = "gear")}><img src="/frames/GJ_GameSheet03/GJ_optionsBtn02_001.png" alt="" /></button>
	</div>
	{#if IsText}
		<div class="texttab"><GDButton color={Shown === "text" ? "purple" : "grey"} label="Text" fixedWidth={230} fixedHeight={74} textSize={38} on:click={() => (Tab = "text")} /></div>
	{/if}
	<div class="side top">
		<GDButton color="grey" label="Copy" fixedWidth={136} fixedHeight={64} textSize={28} on:click={CopyColours} />
		<GDButton color="grey" label="Paste" fixedWidth={136} fixedHeight={64} textSize={28} on:click={PasteColours} />
	</div>
	<div class="side bottom"><GDButton color="grey" label="Browse" fixedWidth={136} fixedHeight={64} textSize={24} on:click={() => ((Page = Custom ? Math.floor((Channel - 1) / PER_PAGE) : 0), (View = "browse"))} /></div>

	{#if Shown === "text"}
		<input class="textbox" type="text" maxlength="40" placeholder="Text" value={object.text} on:input={(e) => SetText(e.currentTarget.value)} />
		<button class="trash invis_button wiggle_button" aria-label="Clear the text" on:click={() => SetText("")}><img src="/frames/GJ_GameSheet03/GJ_trashBtn_001.png" alt="" /></button>
		<div class="kern_label"><GDText font="white" text={`Kerning: ${Kerning}`} size={40} /></div>
		<div class="kern"><GDSlider height={40} value={(Kerning - KERNING_MIN) / (KERNING_MAX - KERNING_MIN)} on:input={(e) => SetKerning(e.detail)} /></div>
		<div class="split"><GDButton color="grey" label="Split" fixedWidth={150} fixedHeight={72} textSize={32} on:click={() => dispatch("split")} /></div>
	{:else}
		<button class="hsv invis_button wiggle_button" aria-label="HSV" on:click={() => OpenHsv("hsv")}><img src="/editor/btn/GJ_hsvBtn_001.png" alt="" /></button>
		<div class="row special">
			{#each SPECIAL as Entry}
				<GDButton color={Channel === Entry.id ? "blue" : "grey"} label={Entry.label} fixedWidth={200} fixedHeight={64} textSize={28} on:click={() => Pick(Entry.id)} />
			{/each}
		</div>
		<div class="row numbers">
			{#each [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as Number_}
				<GDButton color={Channel === Number_ ? "blue" : "grey"} label={String(Number_)} fixedWidth={122} fixedHeight={64} textSize={28} on:click={() => Pick(Number_)} />
			{/each}
		</div>
		<div class="free"><GDButton color="grey" label="Next Free" fixedWidth={176} fixedHeight={64} textSize={24} on:click={() => Pick(freeChannel())} /></div>
		<div class="current"><GDText font="gold" text={String(Channel)} size={46} /></div>
		{#if tintable}
			<button class="plus invis_button wiggle_button" aria-label="Colour and HSV" on:click={() => OpenHsv("both")}><img src="/editor/btn/GJ_plusBtn_001.png" alt="" /></button>
			<button class="swatch invis_button wiggle_button" aria-label="Select colour" style="background: #{Hex}" on:click={() => dispatch("picker", Detail)}></button>
		{/if}
	{/if}
</GDDialog>

{#if View === "gear"}
	<GDDialog title="Settings" width={880} height={540} helpLines={GEAR_HELP} on:close={() => (View = "")}>
		<div class="roles">
			{#each [["Default", -1], ["Base", COLOUR_AS_BASE_BIT], ["Detail", COLOUR_AS_DETAIL_BIT]] as [Name, Bit]}
				<div class="role">
					<GDText font="white" text={String(Name)} size={30} />
					<GDCheckbox checked={Bit === -1 ? !AsBase && !AsDetail : Bit === COLOUR_AS_BASE_BIT ? AsBase : AsDetail} on:toggle={() => SetRole(Number(Bit))} />
				</div>
			{/each}
		</div>
	</GDDialog>
{:else if View === "colour" || View === "hsv" || View === "both"}
	<GDDialog title={View === "hsv" ? `${Title} HSV` : "Select Color"} width={1000} height={680} showInfo={false} on:close={() => (View = "")}>
		<div class="scroll" class:plain={View !== "both"}>
			{#if View !== "hsv"}
				<div class="colour_page">
					<div class="preview" style="background: #{Hex}"></div>
					<div class="rgb">
						{#each ["R", "G", "B"] as Name, Index}
							<div><GDText font="gold" text={`${Name}:`} size={28} /><GDNumberField Value={(Hex, Rgb(Index))} Decimals={0} on:commit={(e) => SetRgb(Index, e.detail)} /></div>
						{/each}
					</div>
					<div class="hexbox">
						<GDText font="gold" text="HEX:" size={28} />
						<input type="text" maxlength="6" spellcheck="false" value={Hex.toUpperCase()} on:change={(e) => SetHex(e.currentTarget.value)} />
					</div>
					<div class="wheel"><ColourWheel hex={Hex} on:colour={(e) => SetHex(e.detail)} /></div>
					<div class="buttons">
						<GDButton color="grey" label="Copy" fixedWidth={150} fixedHeight={66} textSize={30} on:click={CopyHex} />
						<GDButton color="grey" label="Paste" fixedWidth={150} fixedHeight={66} textSize={30} on:click={PasteHex} />
						<GDButton color="grey" label="Default" fixedWidth={150} fixedHeight={66} textSize={24} on:click={() => SetHex("ffffff")} />
					</div>
					<div class="opacity">
						<GDText font="gold" text={`Opacity: ${Colour.opacity.toFixed(2)}`} size={32} />
						<GDSlider height={32} value={(Colour.opacity - 0.2) / 0.8} on:input={(e) => Style({ opacity: Math.round((0.2 + e.detail * 0.8) * 100) / 100 })} />
					</div>
					<div class="checks">
						<div class="check"><GDCheckbox checked={CopyFrom} on:toggle={() => (CopyFrom = !CopyFrom)} /><GDText font="white" text="Copy Color" size={24} /></div>
						{#if CopyFrom}<div class="copyfrom"><GDText font="white" text="from channel" size={20} /><GDNumberField Value={1} Decimals={0} on:commit={(e) => CopyChannel(e.detail)} /></div>{/if}
						<div class="check"><GDCheckbox checked={Colour.blending} on:toggle={() => Hex !== "000000" && Style({ blending: !Colour.blending })} /><GDText font="white" text="Blending" size={24} /></div>
						<div class="check"><GDCheckbox checked={Hex === "7dff00"} on:toggle={() => SetHex("7dff00")} /><GDText font="white" text="Player Color 1" size={22} /></div>
						<div class="check"><GDCheckbox checked={Hex === "00ffff"} on:toggle={() => SetHex("00ffff")} /><GDText font="white" text="Player Color 2" size={22} /></div>
					</div>
				</div>
			{/if}
			{#if View !== "colour"}
				<div class="hsv_page">
					{#if View === "both"}<div class="hsv_title"><GDText font="gold" text={`${Title} HSV`} size={40} /></div>{/if}
					<div class="hsv_board">
						<button class="trash invis_button wiggle_button" aria-label="Reset HSV" on:click={ResetHsv}><img src="/frames/GJ_GameSheet03/GJ_trashBtn_001.png" alt="" /></button>
						<div class="line"><GDText font="white" text="Hue:" size={30} /><GDNumberField Value={H} Decimals={0} on:commit={(e) => ((H = Math.max(-180, Math.min(180, Math.round(e.detail)))), ApplyHsv())} /></div>
						<GDSlider fill={false} height={32} value={(H + 180) / 360} on:input={(e) => ((H = Math.round(e.detail * 360 - 180)), ApplyHsv())} />
						<div class="line">
							<GDCheckbox checked={AddS} on:toggle={() => ((AddS = !AddS), (S = AddS ? 0 : 1), ApplyHsv())} />
							<GDText font="white" text="Saturation:" size={30} /><GDNumberField Value={S} on:commit={(e) => ((S = Math.max(AddS ? -1 : 0, Math.min(AddS ? 1 : 2, e.detail))), ApplyHsv())} />
						</div>
						<GDSlider fill={false} height={32} value={AddS ? (S + 1) / 2 : S / 2} on:input={(e) => ((S = Math.round((AddS ? e.detail * 2 - 1 : e.detail * 2) * 100) / 100), ApplyHsv())} />
						<div class="line">
							<GDCheckbox checked={AddV} on:toggle={() => ((AddV = !AddV), (V = AddV ? 0 : 1), ApplyHsv())} />
							<GDText font="white" text="Brightness:" size={30} /><GDNumberField Value={V} on:commit={(e) => ((V = Math.max(AddV ? -1 : 0, Math.min(AddV ? 1 : 2, e.detail))), ApplyHsv())} />
						</div>
						<GDSlider fill={false} height={32} value={AddV ? (V + 1) / 2 : V / 2} on:input={(e) => ((V = Math.round((AddV ? e.detail * 2 - 1 : e.detail * 2) * 100) / 100), ApplyHsv())} />
					</div>
				</div>
			{/if}
		</div>
	</GDDialog>
{:else if View === "browse"}
	<GDDialog title="Select Custom Color:" width={1010} height={700} showInfo={false} on:close={() => (View = "")}>
		<button class="arrow left invis_button wiggle_button" aria-label="Previous page" on:click={() => (Page = (Page + PAGES - 1) % PAGES)}><img src="/frames/GJ_GameSheet03/GJ_arrow_03_001.png" alt="" /></button>
		<button class="arrow right invis_button wiggle_button" aria-label="Next page" on:click={() => (Page = (Page + 1) % PAGES)}><img src="/frames/GJ_GameSheet03/GJ_arrow_03_001.png" alt="" /></button>
		<div class="channels">
			{#each Array.from({ length: PER_PAGE }, (_, i) => Page * PER_PAGE + i + 1).filter((i) => i <= 999) as Number_ (Number_)}
				<button class="channel invis_button wiggle_button" on:click={() => (Pick(Number_), (View = ""))}>
					<GDText font="white" text={`Col ${Number_}`} size={20} />
					<span class:picked={Channel === Number_} style="background: #{Table[Number_] ?? 'ffffff'}"></span>
				</button>
			{/each}
		</div>
	</GDDialog>
{/if}

<style>
	.tabs, .texttab { position: absolute; top: -62px; display: flex; align-items: center; gap: 40px; }
	.tabs { left: 0; }
	.texttab { right: 0; }
	.gear { width: 74px; height: 74px; }
	.gear img, .hsv img, .plus img, .trash img, .arrow img { width: 100%; height: 100%; object-fit: contain; }
	.side { position: absolute; right: -158px; display: flex; flex-direction: column; gap: 22px; }
	.side.top { top: -100px; }
	.side.bottom { bottom: -40px; }
	.hsv { position: absolute; left: 24px; top: 24px; width: 82px; height: 82px; }
	.row { position: absolute; left: 30px; right: 30px; display: flex; flex-wrap: wrap; justify-content: space-between; }
	.special { top: 185px; }
	.numbers { top: 298px; left: 74px; right: 74px; display: grid; grid-template-columns: repeat(5, 1fr); justify-items: center; row-gap: 48px; }
	.free { position: absolute; left: 24px; bottom: 26px; }
	.current { position: absolute; right: 130px; bottom: 40px; }
	.swatch { position: absolute; right: 24px; bottom: 24px; width: 86px; height: 86px; border: 4px solid #000; border-radius: 12px; box-sizing: border-box; }
	.plus { position: absolute; right: 8px; bottom: 112px; width: 36px; height: 36px; }
	.textbox { position: absolute; left: 160px; top: 150px; width: 670px; height: 84px; box-sizing: border-box; border: 0; border-radius: 12px; background: rgba(0, 0, 0, 0.43); color: #6fb0ff; font-family: Pusab, sans-serif; font-size: 36px; text-align: center; line-height: 2; }
	.texttab ~ .trash, .trash { position: absolute; width: 66px; height: 66px; }
	.textbox + .trash { left: 865px; top: 159px; }
	.kern_label { position: absolute; left: 0; right: 0; top: 345px; display: flex; justify-content: center; }
	.kern { position: absolute; left: 265px; width: 470px; top: 430px; }
	.split { position: absolute; right: 24px; bottom: 30px; }
	.roles { position: absolute; left: 60px; right: 60px; top: 180px; display: flex; justify-content: space-between; }
	.role, .check { display: flex; align-items: center; gap: 12px; }
	.role { flex-direction: column; min-width: 160px; }
	.scroll { position: absolute; left: 0; right: 0; top: 100px; height: 480px; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; }
	.scroll.plain { overflow: hidden; }
	.colour_page { position: relative; height: 480px; }
	.preview { position: absolute; left: 22px; top: -70px; width: 80px; height: 120px; }
	.rgb { position: absolute; left: 30px; top: 65px; display: flex; gap: 14px; }
	.rgb div, .hexbox { display: flex; flex-direction: column; align-items: center; width: 84px; }
	.hexbox { position: absolute; left: 100px; top: 170px; width: 140px; }
	.hexbox input { width: 140px; height: 48px; border: 0; border-radius: 8px; background: rgba(0, 0, 0, 0.43); color: #fff; font-family: Pusab, sans-serif; font-size: 24px; text-align: center; line-height: 2; }
	.wheel { position: absolute; left: 330px; top: 0; transform: scale(1.15); transform-origin: top left; }
	.buttons { position: absolute; right: 24px; top: 0; display: flex; flex-direction: column; gap: 24px; }
	.opacity { position: absolute; right: 30px; top: 290px; width: 270px; display: flex; flex-direction: column; align-items: center; gap: 14px; }
	.checks { position: absolute; left: 20px; bottom: 6px; width: 320px; display: flex; flex-direction: column; gap: 6px; }
	.copyfrom { display: flex; align-items: center; gap: 8px; }
	.copyfrom :global(input), .rgb :global(input) { width: 84px; }
	.hsv_page { position: relative; height: 480px; }
	.hsv_title { display: flex; justify-content: center; }
	.hsv_board { position: absolute; left: 110px; right: 110px; bottom: 6px; padding: 14px 80px; border-radius: 22px; background: rgba(0, 0, 0, 0.25); display: flex; flex-direction: column; gap: 10px; }
	.hsv_board .trash { right: 14px; top: 12px; }
	.line { display: flex; align-items: center; justify-content: center; gap: 14px; }
	.arrow { position: absolute; top: 310px; width: 90px; height: 90px; }
	.arrow.left { left: 40px; }
	.arrow.right { right: 40px; transform: scaleX(-1); }
	.channels { position: absolute; left: 155px; right: 155px; top: 120px; display: grid; grid-template-columns: repeat(6, 1fr); row-gap: 26px; }
	.channel { display: flex; flex-direction: column; align-items: center; gap: 8px; }
	.channel span { width: 70px; height: 70px; border: 4px solid #000; border-radius: 12px; box-sizing: border-box; }
	.channel span.picked { border-color: #40e348; }
</style>
