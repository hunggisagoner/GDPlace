<script lang="ts">
	import { createEventDispatcher } from "svelte"
	export let value = 0
	export let max = 999
	const dispatch = createEventDispatcher<{ change: number; free: void }>()
	const Clamp = (Raw: number) => Math.max(0, Math.min(max, Math.floor(Raw) || 0))
</script>

<div class="row">
	<button class:wiggle_button={true} class="arrow" aria-label="Previous" on:click={() => dispatch("change", Clamp(value - 1))}><img src="/gd/editor/btn/edit_leftBtn_001.png" alt="" /></button>
	<div class="field">
		<input type="number" min="0" {max} {value} on:change={(e) => dispatch("change", Clamp(+e.currentTarget.value))} />
	</div>
	<button class:wiggle_button={true} class="arrow flip" aria-label="Next" on:click={() => dispatch("change", Clamp(value + 1))}><img src="/gd/editor/btn/edit_leftBtn_001.png" alt="" /></button>
</div>

<style>
	.row {
		display: flex;
		align-items: center;
		gap: 11px;
	}
	.arrow {
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
	}
	.arrow img {
		height: 52px;
		display: block;
	}
	.arrow.flip img {
		transform: scaleX(-1);
	}
	.field {
		display: flex;
		align-items: center;
		background: rgba(0, 0, 0, 0.43);
		height: 58px;
		border-radius: 10px;
	}
	input {
		width: 102px;
		height: 100%;
		box-sizing: border-box;
		background: none;
		border: 0;
		color: #fff;
		font-family: Pusab, sans-serif;
		font-size: 32px;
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
