<script lang="ts">
	// the square grey button of the Geometry Dash editor (cyan when selected)
	import GDText from "./GDText.svelte"
	import { FitText } from "./fitText"
	export let label = ""
	export let width = 65
	export let height = 52
	export let size = 24
	export let font: "gold" | "white" = "gold"
	export let selected = false
</script>

<button type="button" class="grey wiggle_button" class:selected style:width="{width}px" style:height="{height}px" on:click>
	<span use:FitText={label}><GDText {font} text={label} {size} align="center" /></span>
</button>

<style>
	.grey {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 2px 0 0;
		background: none;
		cursor: pointer;
		border-style: solid;
		border-width: 13px;
		border-image: url(/gd/ui/GJ_button_04-clean.png) 52 fill / 13px stretch;
	}
	.grey.selected {
		border-image-source: url(/ui/panel/GJ_button_02.png);
		border-image-slice: 20 fill;
	}
	.grey span {
		flex: none;
	}
	.grey :global(.gdtext) {
		white-space: nowrap;
		flex: none;
	}
</style>
