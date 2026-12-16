<script lang="ts">
	import { createEventDispatcher } from "svelte"
	import GDDialog from "./GDDialog.svelte"
	import GDText from "./GDText.svelte"
	import GDGroupId from "./GDGroupId.svelte"
	import GDCheckRow from "./GDCheckRow.svelte"

	export let mode = 0
	export let speed = 0
	export let trig = ""
	export let freeGroup: () => number = () => 1

	const dispatch = createEventDispatcher<{ change: { mode: number; speed: number; trig: string }; close: void }>()

	$: Flags = Math.max(0, parseInt(trig.split(",")[0]) || 0)
	const Flag = (Bit: number) => (Flags & Bit) !== 0
	const ToggleFlag = (Bit: number) => {
		trig = String(Flag(Bit) ? Flags & ~Bit : Flags | Bit)
		dispatch("change", { mode, speed, trig })
	}
	const SetGroup = (Raw: number) => {
		mode = Raw
		dispatch("change", { mode, speed, trig })
	}
	const SetActivate = (On: boolean) => {
		speed = On ? 1 : 0
		dispatch("change", { mode, speed, trig })
	}
	const HELP = [
		[{ text: "Toggles off", color: "#40ff40" }, { text: " a group of objects." }],
		[{ text: "Use " }, { text: "Activate Group", color: "#ffff00" }, { text: " to toggle on instead." }],
		[{ text: "Objects that are toggled off are invisible and untouchable." }],
		[{ text: "Triggers that are toggled off do not activate." }],
	]
</script>

<GDDialog title="Toggle Group" width={640} height={520} helpLines={HELP} on:close>
	<div class="at" style="left: 320px; top: 134px"><GDText font="gold" text="Group ID" size={30} /></div>
	<div class="at" style="left: 320px; top: 190px"><GDGroupId value={mode} on:change={(e) => SetGroup(e.detail)} /></div>
	<div class="at mid" style="left: 320px; top: 290px"><GDCheckRow label="Activate Group" checked={!!speed} on:toggle={(e) => SetActivate(e.detail)} /></div>
	<div class="at left mid" style="left: 50px; top: 365px"><GDCheckRow label={"Touch\nTrigger"} checked={Flag(8)} on:toggle={() => ToggleFlag(8)} /></div>
	<div class="at left mid" style="left: 50px; top: 425px"><GDCheckRow label={"Spawn\nTrigger"} checked={Flag(16)} on:toggle={() => ToggleFlag(16)} /></div>
</GDDialog>

<style>
	.at {
		position: absolute;
		transform: translateX(-50%);
	}
	.at.left {
		transform: none;
	}
	.mid {
		transform: translateY(-50%);
	}
	.at.mid:not(.left) {
		transform: translate(-50%, -50%);
	}
</style>
