<script lang="ts">
	import { createEventDispatcher } from "svelte"
	import { ChannelName } from "../editor/triggerNames"
	export let value = 0
	export let max = 999
	export let freeGroup: (() => number) | null = null
	export let showFind = false
	// the number is a colour channel: special channels are written as their names
	export let channel = false
	const dispatch = createEventDispatcher<{ change: number; find: void }>()
	const Clamp = (Raw: number) => Math.max(0, Math.min(max, Math.floor(Raw) || 0))
	$: Named = channel && ChannelName(value) !== String(value)
	// stepping away from a named channel starts again at channel 1
	const Step = (Direction: number) => dispatch("change", Named ? 1 : Clamp(value + Direction))
</script>

<div class="row">
	<button class:wiggle_button={true} class="arrow" aria-label="Previous" on:click={() => Step(-1)}><img src="/gd/editor/btn/edit_leftBtn_001.png" alt="" /></button>
	<div class="cluster">
		{#if freeGroup}
			<button class:wiggle_button={true} class="side" aria-label="Next free group" on:click={() => dispatch("change", Clamp(freeGroup()))}><img src="/gd/editor/btn/GJ_idNextBtn_001.png" alt="" /></button>
		{/if}
		<div class="field" class:joinedleft={!!freeGroup} class:joinedright={showFind}>
			{#if Named}
				<input type="text" value={ChannelName(value)} on:change={(e) => dispatch("change", Clamp(+e.currentTarget.value || value))} />
			{:else}
				<input type="number" min="0" {max} {value} on:change={(e) => dispatch("change", Clamp(+e.currentTarget.value))} />
			{/if}
		</div>
		{#if showFind}
			<button class:wiggle_button={true} class="side" aria-label="Group ID names" on:click={() => dispatch("find")}><img src="/gd/editor/btn/GJ_idSearchBtn_001.png" alt="" /></button>
		{/if}
	</div>
	<button class:wiggle_button={true} class="arrow flip" aria-label="Next" on:click={() => Step(1)}><img src="/gd/editor/btn/edit_leftBtn_001.png" alt="" /></button>
</div>

<style>
	.row {
		display: flex;
		align-items: center;
		gap: var(--id-gap, 11px);
	}
	.cluster {
		display: flex;
		align-items: center;
	}
	.arrow,
	.side {
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
	}
	.arrow img {
		height: var(--id-arrow, 52px);
		display: block;
	}
	.side img {
		height: var(--id-field, 58px);
		display: block;
	}
	.arrow.flip img {
		transform: scaleX(-1);
	}
	.field {
		display: flex;
		align-items: center;
		background: rgba(0, 0, 0, 0.43);
		height: var(--id-field, 58px);
		border-radius: 10px;
	}
	.field.joinedleft {
		border-top-left-radius: 0;
		border-bottom-left-radius: 0;
	}
	.field.joinedright {
		border-top-right-radius: 0;
		border-bottom-right-radius: 0;
	}
	input {
		width: var(--id-width, 102px);
		height: 100%;
		box-sizing: border-box;
		background: none;
		border: 0;
		color: #fff;
		font-family: Pusab, sans-serif;
		font-size: var(--id-font, 32px);
		line-height: 2;
		text-align: center;
		-moz-appearance: textfield;
		appearance: textfield;
	}
	input::-webkit-outer-spin-button,
	input::-webkit-inner-spin-button {
		appearance: none;
		margin: 0;
	}
</style>
