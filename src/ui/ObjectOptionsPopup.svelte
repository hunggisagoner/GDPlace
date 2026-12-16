<script lang="ts">
	import { createEventDispatcher } from "svelte"
	import GDDialog from "./GDDialog.svelte"
	import GDCheckRow from "./GDCheckRow.svelte"
	import GDButton from "./GDButton.svelte"
	import { OBJECT_OPTION_NAMES } from "../editor/object"

	export let flags = 0

	const dispatch = createEventDispatcher<{ change: number; colour: void; close: void }>()
	const Toggle = (Bit: number) => {
		flags = flags ^ (1 << Bit)
		dispatch("change", flags)
	}
	const HELP = [
		[{ text: "Hide", color: "#40ff40" }, { text: " hides the object while playtesting." }],
		[{ text: "NoTouch", color: "#ff4040" }, { text: " and " }, { text: "Passable", color: "#ff4040" }, { text: " make the player go through the object." }],
		[{ text: "The other options are stored with the object." }],
	]
</script>

<GDDialog title="Object Options" width={1100} height={760} helpLines={HELP} on:close>
	<div class="grid">
		{#each OBJECT_OPTION_NAMES as Name, Bit}
			<GDCheckRow label={Name} checked={(flags & (1 << Bit)) !== 0} on:toggle={() => Toggle(Bit)} />
		{/each}
	</div>
	<div class="colour"><GDButton color="purple" label="Colours" textSize={24} on:click={() => dispatch("colour")} /></div>
</GDDialog>

<style>
	.colour {
		position: absolute;
		left: 50px;
		bottom: 24px;
	}
	.grid {
		position: absolute;
		left: 50px;
		top: 130px;
		right: 50px;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		row-gap: 6px;
		column-gap: 20px;
		transform-origin: top left;
		zoom: 0.8;
	}
</style>
