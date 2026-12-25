<script lang="ts">
	// left arrow, number box, right arrow: placed by the distance between the two arrow centres
	import { createEventDispatcher } from "svelte"
	export let value = 0
	export let min = 0
	export let max = 999
	export let arrow = "/gd/editor/btn/edit_leftBtn_001.png"
	export let tint = "none"
	export let span = 198
	export let arrowHeight = 56
	export let boxWidth = 112
	export let boxHeight = 68
	export let onNext: (() => void) | null = null
	export let onFind: (() => void) | null = null
	const dispatch = createEventDispatcher<{ change: number }>()
	const Set = (Raw: number) => dispatch("change", Math.max(min, Math.min(max, Math.floor(Raw) || 0)))
</script>

<div class="stepper" style:width="{span}px" style:height="{boxHeight}px">
	<button class:wiggle_button={true} class="arrow" style="left: 0" aria-label="Previous" on:click={() => Set(value - 1)}><img src={arrow} alt="" style:height="{arrowHeight}px" style:filter={tint} /></button>
	<div class="box" style:width="{boxWidth}px">
		{#if onNext}<button class:wiggle_button={true} class="side" aria-label="Next free" on:click={onNext}><img src="/gd/editor/btn/GJ_idNextBtn_001.png" alt="" style:height="{boxHeight}px" /></button>{/if}
		<input type="number" {min} {max} {value} on:change={(e) => Set(+e.currentTarget.value)} />
		{#if onFind}<button class:wiggle_button={true} class="side" aria-label="Group ID names" on:click={onFind}><img src="/gd/editor/btn/GJ_idSearchBtn_001.png" alt="" style:height="{boxHeight}px" /></button>{/if}
	</div>
	<button class:wiggle_button={true} class="arrow right" style="left: 100%" aria-label="Next" on:click={() => Set(value + 1)}><img src={arrow} alt="" style:height="{arrowHeight}px" style:filter={tint} /></button>
</div>

<style>
	.stepper {
		position: relative;
		display: flex;
		justify-content: center;
	}
	.arrow,
	.side {
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
		display: flex;
		flex: none;
	}
	.arrow {
		position: absolute;
		top: 50%;
		translate: -50% -50%;
	}
	.arrow.right img {
		transform: scaleX(-1);
	}
	.box {
		display: flex;
		align-items: center;
		height: 100%;
		background: rgba(0, 0, 0, 0.4);
		border-radius: 10px;
	}
	input {
		flex: 1;
		min-width: 0;
		height: 100%;
		background: none;
		border: 0;
		padding: 0;
		color: #fff;
		font-family: Pusab, sans-serif;
		font-size: 32px;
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
