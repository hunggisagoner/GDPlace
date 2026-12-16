<script lang="ts">
	import { createEventDispatcher } from "svelte"
	export let checked = false
	export let label = ""
	const dispatch = createEventDispatcher<{ toggle: boolean }>()
</script>

<button type="button" role="checkbox" aria-checked={checked} class="row" on:click={() => dispatch("toggle", !checked)}>
	<img class="box" draggable="false" alt="" src={checked ? "/gd/editor/btn/GJ_checkOn_001.png" : "/gd/editor/btn/GJ_checkOff_001.png"} />
	<span class="label">{label}</span>
</button>

<style>
	.row {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
		text-align: left;
	}
	.box {
		width: 54px;
		height: 54px;
		object-fit: contain;
	}
	.label {
		font-family: Pusab, sans-serif;
		font-size: 25px;
		line-height: 1.1;
		color: #fff;
		white-space: pre-line;
		-webkit-text-stroke: 0.14em #000;
		paint-order: stroke fill;
	}
</style>
