<script lang="ts">
	import { createEventDispatcher } from "svelte"
	import GDDialog from "./GDDialog.svelte"
	import GDText from "./GDText.svelte"
	import GDSlider from "./GDSlider.svelte"
	import GDGroupId from "./GDGroupId.svelte"
	import GDCheckRow from "./GDCheckRow.svelte"

	export let mode = 0
	export let speed = 0
	export let trig = ""
	export let freeGroup: () => number = () => 1

	const dispatch = createEventDispatcher<{ change: { mode: number; speed: number; trig: string }; close: void }>()
	const DELAYS = [0, 0.25, 0.5, 1, 2, 3, 4, 6, 8, 10]

	$: Defaults = [DELAYS[speed % 10], 0, 0]
	$: Values = Defaults.map((Fallback, Index) => {
		const Parsed = parseFloat(trig.split(",")[Index])
		return Number.isFinite(Parsed) ? Parsed : Fallback
	})
	const Save = (Index: number, Raw: number) => {
		const Next = Values.slice()
		Next[Index] = Raw
		trig = Next.map((Entry) => String(Math.round(Entry * 10000) / 10000)).join(",")
		dispatch("change", { mode, speed, trig })
	}
	const Flag = (Bit: number) => (Values[2] & Bit) !== 0
	const ToggleFlag = (Bit: number) => Save(2, Flag(Bit) ? Values[2] & ~Bit : Values[2] | Bit)
	const Clamp = (Raw: number, Low: number, High: number) => Math.max(Low, Math.min(High, Number.isFinite(Raw) ? Raw : 0))
	const SetGroup = (Raw: number) => {
		mode = Raw
		dispatch("change", { mode, speed, trig })
	}
	const HELP = [
		[{ text: "Activates other triggers simultaneously regardless of X position." }],
		[{ text: "These triggers need to use " }, { text: "Group ID", color: "#40ff40" }, { text: " and have " }, { text: "Spawn Trigger", color: "#ffff00" }, { text: " enabled." }],
		[{ text: "Preview Disable", color: "#60b0ff" }, { text: " disables activation while not playtesting in editor." }],
		[{ text: "Spawn Ordered", color: "#ff40ff" }, { text: " spawns the triggers in order from left to right." }],
		[{ text: "Use remapping (page 2) to copy a Spawn setup to another group." }],
	]
</script>

<GDDialog title="Spawn Group" width={840} height={580} helpLines={HELP} on:close>
	<div class="at" style="left: 420px; top: 134px"><GDText font="gold" text="Group ID" size={30} /></div>
	<div class="at" style="left: 420px; top: 190px"><GDGroupId value={mode} on:change={(e) => SetGroup(e.detail)} /></div>

	<div class="at left chat" style="left: 50px; top: 360px; transform: translateY(-50%)">Delay:</div>
	<input class="num at" style="left: 200px; top: 360px; transform: translate(-50%, -50%)" type="text" inputmode="decimal" value={Values[0]} on:change={(e) => Save(0, Clamp(parseFloat(e.currentTarget.value.replace(",", ".")) || 0, 0, 9999))} />
	<div class="slide at" style="left: 350px; top: 360px; transform: translate(-50%, -50%)"><GDSlider height={26} value={Clamp(Values[0], 0, 10) / 10} on:input={(e) => Save(0, Math.round(e.detail * 1000) / 100)} /></div>
	<div class="at left chat" style="left: 470px; top: 360px; transform: translateY(-50%)">+-</div>
	<input class="num at" style="left: 570px; top: 360px; transform: translate(-50%, -50%)" type="text" inputmode="decimal" value={Values[1]} on:change={(e) => Save(1, Clamp(parseFloat(e.currentTarget.value.replace(",", ".")) || 0, 0, 9999))} />
	<div class="slide at" style="left: 720px; top: 360px; transform: translate(-50%, -50%)"><GDSlider height={26} value={Clamp(Values[1], 0, 10) / 10} on:input={(e) => Save(1, Math.round(e.detail * 1000) / 100)} /></div>

	<div class="at left" style="left: 560px; top: 100px"><GDCheckRow label={"Preview\nDisable"} checked={Flag(1)} on:toggle={() => ToggleFlag(1)} /></div>
	<div class="at left" style="left: 560px; top: 180px"><GDCheckRow label={"Spawn\nOrdered"} checked={Flag(2)} on:toggle={() => ToggleFlag(2)} /></div>
	<div class="at left" style="left: 560px; top: 260px"><GDCheckRow label={"Reset\nRemap"} checked={Flag(4)} on:toggle={() => ToggleFlag(4)} /></div>

	<div class="at left" style="left: 50px; top: 470px; transform: translateY(-50%)"><GDCheckRow label={"Touch\nTrigger"} checked={Flag(8)} on:toggle={() => ToggleFlag(8)} /></div>
	<div class="at left" style="left: 50px; top: 535px; transform: translateY(-50%)"><GDCheckRow label={"Spawn\nTrigger"} checked={Flag(16)} on:toggle={() => ToggleFlag(16)} /></div>
</GDDialog>

<style>
	.at {
		position: absolute;
		transform: translateX(-50%);
	}
	.at.left {
		transform: none;
	}
	.chat {
		font-family: ChatFont, Helvetica, Arial, sans-serif;
		font-size: 26px;
		color: #fff;
	}
	.num {
		width: 118px;
		height: 50px;
		box-sizing: border-box;
		background: rgba(0, 0, 0, 0.43);
		border-radius: 8px;
		border: 0;
		color: #fff;
		font-family: Pusab, sans-serif;
		font-size: 24px;
		text-align: center;
		-moz-appearance: textfield;
		appearance: textfield;
		line-height: 2;
	}
	.num::-webkit-outer-spin-button,
	.num::-webkit-inner-spin-button {
		appearance: none;
		margin: 0;
	}
	.slide {
		width: 134px;
	}
</style>
