<script lang="ts">
	import { createEventDispatcher } from "svelte"
	import GDDialog from "./GDDialog.svelte"
	import GDText from "./GDText.svelte"
	import GDButton from "./GDButton.svelte"

	export let mainChannel = 0
	export let detailChannel = 0
	export let freeChannel: () => number = () => 11
	export let channelColours: Record<number, string> = {}
	export let canEditChannels = false

	const dispatch = createEventDispatcher<{ change: { mainChannel: number; detailChannel: number }; colour: { channel: number; hex: string }; close: void }>()
	let Detail = false
	$: Current = Detail ? detailChannel : mainChannel
	const Pick = (Channel: number) => {
		if (Detail) detailChannel = Channel
		else mainChannel = Channel
		dispatch("change", { mainChannel, detailChannel })
	}
	const SPECIAL = [
		{ label: "P-Col 1", id: 1005 },
		{ label: "P-Col 2", id: 1006 },
		{ label: "Light BG", id: 1007 },
		{ label: "Default", id: 0 },
	]
	const HELP = [
		[{ text: "Pick the colour channel of the object." }],
		[{ text: "Colour triggers change every object that uses the same channel.", color: "#40ff40" }],
		[{ text: "Default", color: "#ffff00" }, { text: " keeps the object's own colour." }],
	]
</script>

<GDDialog title={Detail ? "Detail Color" : "Base Color"} width={1000} height={640} helpLines={HELP} on:close>
	<div class="tabs">
		<GDButton color={Detail ? "purple" : "green"} label="Base" on:click={() => (Detail = false)} />
		<GDButton color={Detail ? "green" : "purple"} label="Detail" on:click={() => (Detail = true)} />
	</div>
	<div class="row special">
		{#each SPECIAL as Entry}
			<GDButton color={Current === Entry.id ? "green" : "purple"} label={Entry.label} textSize={22} on:click={() => Pick(Entry.id)} />
		{/each}
	</div>
	<div class="row numbers">
		{#each Array.from({ length: 10 }, (_, Index) => Index + 1) as Channel}
			<GDButton color={Current === Channel ? "green" : "purple"} label={String(Channel)} textSize={24} on:click={() => Pick(Channel)} />
		{/each}
	</div>
	<div class="row free"><GDButton color="purple" label="Next Free" textSize={24} on:click={() => Pick(freeChannel())} /></div>
	{#if Current > 0 && Current < 1000}
		<div class="swatch" style="background: #{channelColours[Current] ?? "ffffff"}"></div>
		{#if canEditChannels}
			<input class="hex" type="text" maxlength="6" value={channelColours[Current] ?? "ffffff"} on:change={(e) => { const Clean = e.currentTarget.value.replace(/[^0-9a-fA-F]/g, "").toLowerCase(); if (Clean.length === 6) dispatch("colour", { channel: Current, hex: Clean }) }} />
		{/if}
	{/if}
	<div class="current"><GDText font="gold" text={Current > 0 ? String(Current) : "0"} size={44} /></div>
</GDDialog>

<style>
	.tabs {
		position: absolute;
		left: 50%;
		top: 120px;
		transform: translateX(-50%);
		display: flex;
		gap: 16px;
	}
	.row {
		position: absolute;
		left: 50%;
		transform: translateX(-50%);
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 10px;
	}
	.special {
		top: 220px;
	}
	.numbers {
		top: 320px;
		width: 760px;
	}
	.free {
		top: 450px;
	}
	.swatch {
		position: absolute;
		right: 80px;
		top: 330px;
		width: 70px;
		height: 70px;
		border: 4px solid #000;
		box-sizing: border-box;
		border-radius: 8px;
	}
	.hex {
		position: absolute;
		right: 40px;
		top: 560px;
		width: 160px;
		height: 50px;
		box-sizing: border-box;
		background: rgba(0, 0, 0, 0.43);
		border: 0;
		border-radius: 10px;
		color: #fff;
		font-family: Pusab, sans-serif;
		font-size: 24px;
		text-align: center;
		line-height: 2;
	}
	.current {
		position: absolute;
		right: 80px;
		top: 440px;
	}
</style>
