<!-- centres its content on a point of a setup window -->
<script lang="ts">
	export let x = 0
	export let y = 0
</script>

<div style="left: {x}px; top: {y}px"><slot /></div>

<style>
	div {
		position: absolute;
		translate: -50% -50%;
		width: max-content;
		display: flex;
		justify-content: center;
		--id-field: 54px;
		--id-width: 112px;
		--id-gap: 22px;
		--id-arrow: 40px;
	}
	div :global(.box) {
		box-sizing: border-box;
		width: 125px;
		height: 54px;
		padding: 0;
		border: 0;
		border-radius: 10px;
		background: rgba(0, 0, 0, 0.43);
		color: #fff;
		font-family: Pusab, sans-serif;
		font-size: 30px;
		line-height: 2;
		text-align: center;
	}
	div :global(.slider) {
		--slider-w: 100%;
		margin: 0;
	}
</style>
