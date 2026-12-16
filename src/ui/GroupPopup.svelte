<script lang="ts">
	import { createEventDispatcher } from "svelte"
	import GDDialog from "./GDDialog.svelte"
	import GDText from "./GDText.svelte"
	import GDGroupId from "./GDGroupId.svelte"
	import GDButton from "./GDButton.svelte"

	export let editorLayer = 0
	export let group = 0
	export let zLayer = 0
	export let zOrder = 0

	const dispatch = createEventDispatcher<{ change: { editorLayer: number; group: number; zLayer: number; zOrder: number }; close: void }>()
	const Z_LAYERS = [
		{ label: "B4", value: -3 },
		{ label: "B3", value: -2 },
		{ label: "B2", value: -1 },
		{ label: "B1", value: 0 },
		{ label: "T1", value: 1 },
		{ label: "T2", value: 2 },
		{ label: "T3", value: 3 },
	]
	const Emit = () => dispatch("change", { editorLayer, group, zLayer, zOrder })
	const HELP = [
		[{ text: "Editor L", color: "#40ff40" }, { text: " chooses the editor layer the object belongs to." }],
		[{ text: "Group ID", color: "#ffff00" }, { text: " is the group the object is part of; triggers target it." }],
		[{ text: "Z Layer", color: "#60b0ff" }, { text: " decides what is drawn in front: B = behind the player, T = in front." }],
	]
</script>

<GDDialog title="Edit Group" width={840} height={620} helpLines={HELP} on:close>
	<div class="at" style="left: 210px; top: 120px"><GDText font="gold" text="Editor L" size={30} /></div>
	<div class="at" style="left: 210px; top: 176px"><GDGroupId value={editorLayer} max={9999} on:change={(e) => { editorLayer = e.detail; Emit() }} /></div>
	<div class="at" style="left: 630px; top: 120px"><GDText font="gold" text="Add Group ID" size={30} /></div>
	<div class="at" style="left: 630px; top: 176px"><GDGroupId value={group} on:change={(e) => { group = e.detail; Emit() }} /></div>
	<div class="at" style="left: 420px; top: 300px"><GDText font="gold" text="Z Layer" size={30} /></div>
	<div class="at" style="left: 420px; top: 470px"><GDText font="gold" text="Z Order" size={30} /></div>
	<div class="at" style="left: 420px; top: 526px"><GDGroupId value={Math.max(0, zOrder)} max={121} on:change={(e) => { zOrder = e.detail; Emit() }} /></div>
	<div class="zrow">
		{#each Z_LAYERS as Layer}
			<GDButton color={zLayer === Layer.value ? "green" : "purple"} label={Layer.label} on:click={() => { zLayer = Layer.value; Emit() }} />
		{/each}
	</div>
</GDDialog>

<style>
	.at {
		position: absolute;
		transform: translateX(-50%);
	}
	.zrow {
		position: absolute;
		left: 50%;
		top: 400px;
		transform: translate(-50%, -50%) scale(1.1);
		display: flex;
		gap: 8px;
	}
</style>
