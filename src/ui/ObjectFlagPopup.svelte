<script lang="ts">
	import { createEventDispatcher } from "svelte"
	import GDDialog from "./GDDialog.svelte"
	import GDCheckRow from "./GDCheckRow.svelte"

	export let title = ""
	export let label = ""
	export let enabled = false
	export let helpLines: { text: string; color?: string }[][] = []

	const dispatch = createEventDispatcher<{ change: boolean; close: void }>()
</script>

<GDDialog {title} width={640} height={400} {helpLines} on:close>
	<div class="row"><GDCheckRow {label} checked={enabled} on:toggle={(e) => { enabled = e.detail; dispatch("change", enabled) }} /></div>
</GDDialog>

<style>
	.row {
		position: absolute;
		left: 50%;
		top: 190px;
		transform: translate(-50%, -50%);
	}
</style>
