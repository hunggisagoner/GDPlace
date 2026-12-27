<!-- a checkbox at a fixed spot of a setup window: x is the left edge of the box, y its middle -->
<script lang="ts">
	import { createEventDispatcher } from "svelte"
	import GDText from "./GDText.svelte"
	export let x = 0
	export let y = 0
	export let checked = false
	export let label = ""
	export let size = 22
	const dispatch = createEventDispatcher<{ toggle: boolean }>()
</script>

<button type="button" role="checkbox" aria-checked={checked} aria-label={label.replace("\n", " ")} style="left: {x}px; top: {y}px" on:click={() => dispatch("toggle", !checked)}>
	<img draggable="false" alt="" src={checked ? "/ui/CheckboxON.png" : "/ui/CheckboxOFF.png"} />
	{#if label}<GDText font="white" text={label} {size} />{/if}
</button>

<style>
	button {
		position: absolute;
		translate: 0 -50%;
		display: flex;
		align-items: center;
		gap: 16px;
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
		text-align: left;
		width: max-content;
	}
	img {
		width: 46px;
		height: 46px;
		object-fit: contain;
	}
</style>
