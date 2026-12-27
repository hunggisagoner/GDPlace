<!-- the game's easing window: every curve with a moving preview square, the duration and the easing rate -->
<script lang="ts">
	import { createEventDispatcher, onMount } from "svelte"
	import GDDialog from "./GDDialog.svelte"
	import GDText from "./GDText.svelte"
	import GDSlider from "./GDSlider.svelte"
	import GDAt from "./GDAt.svelte"
	import { EaseProgress } from "../editor/easing"

	export let easing = 0
	export let rate = 0 // 0 = the usual rate, 2
	export let duration = 0.5

	const dispatch = createEventDispatcher<{ easing: number; rate: number; duration: number; close: void }>()
	const NAMES = ["None", "Ease In Out", "Ease In", "Ease Out", "Elastic In Out", "Elastic In", "Elastic Out", "Bounce In Out", "Bounce In", "Bounce Out", "Exponential In Out", "Exponential In", "Exponential Out", "Sine In Out", "Sine In", "Sine Out", "Back In Out", "Back In", "Back Out"]
	const Column = (Index: number) => 137 + (Index % 4) * 207
	const Row = (Index: number) => Math.floor(Index / 4) * 101

	$: Rate = rate > 0 ? rate : 2
	const Within = (Raw: number, Low: number, High: number) => Math.round(Math.max(Low, Math.min(High, Number.isFinite(Raw) ? Raw : Low)) * 100) / 100
	const Read = (Event: Event) => parseFloat((Event.currentTarget as HTMLInputElement).value.replace(",", "."))

	// the preview squares: run for the duration, rest a moment, start again
	let Clock = 0
	let Started = 0
	const Restart = () => (Started = performance.now())
	onMount(() => {
		let Frame = 0
		Restart()
		const Tick = (Now: number) => {
			Clock = Math.max(0, Now - Started) / 1000
			Frame = requestAnimationFrame(Tick)
		}
		Frame = requestAnimationFrame(Tick)
		return () => cancelAnimationFrame(Frame)
	})
	$: Length = Math.max(0.2, duration)
	$: Time = Math.min(1, (Clock % (Length + 0.6)) / Length)
	// the square travels the middle of its cell; elastic and back curves may overshoot it
	$: Places = NAMES.map((_, Kind) => 50 + (Kind ? EaseProgress(Kind, Time, Rate) : Time) * 67)
</script>

<GDDialog title="" width={896} height={695} showInfo={false} on:close>
	{#each NAMES as Name, Index}
		<GDAt x={Column(Index)} y={44 + Row(Index)}><span class="name" class:chosen={easing === Index}>{Name}</span></GDAt>
		<GDAt x={Column(Index)} y={92 + Row(Index)}>
			<button class="cell" class:chosen={easing === Index} aria-label={Name} aria-pressed={easing === Index} on:click={() => dispatch("easing", Index)}>
				<span class="square" style="left: {Places[Index]}px"></span>
			</button>
		</GDAt>
	{/each}
	<GDAt x={758} y={498}><button class="img wiggle_button" aria-label="Restart preview" on:click={Restart}><span class="replay">↻</span></button></GDAt>

	<GDAt x={131} y={596}><GDText font="gold" text="Duration:" size={28} /></GDAt>
	<GDAt x={271} y={595}><input class="box" style="width: 111px; height: 47px; font-size: 26px" type="text" inputmode="decimal" aria-label="Duration" value={duration.toFixed(2)} on:change={(e) => dispatch("duration", Within(Read(e), 0, 999))} /></GDAt>
	<GDAt x={201} y={644}><div style="width: 262px"><GDSlider height={16} value={Math.min(10, duration) / 10} on:input={(e) => dispatch("duration", Math.round(e.detail * 200) / 20)} /></div></GDAt>

	<!-- the rate means nothing without an easing: dimmed and locked -->
	<div class="rate" class:off={!easing}>
		<GDAt x={617} y={596}><GDText font="gold" text="Ease Rate:" size={28} /></GDAt>
		<GDAt x={766} y={595}><input class="box" style="width: 111px; height: 47px; font-size: 26px" type="text" inputmode="decimal" aria-label="Ease rate" disabled={!easing} value={Rate.toFixed(2)} on:change={(e) => dispatch("rate", Within(Read(e), 0.1, 20))} /></GDAt>
		<GDAt x={695} y={644}><div style="width: 262px"><GDSlider height={16} disabled={!easing} value={Math.min(4, Rate) / 4} on:input={(e) => dispatch("rate", Within(e.detail * 4, 0.1, 4))} /></div></GDAt>
	</div>
</GDDialog>

<style>
	.name {
		color: #fff;
		font-family: Pusab, sans-serif;
		font-size: 20px;
		line-height: 2;
		-webkit-text-stroke: 3px #000;
		paint-order: stroke fill;
		white-space: nowrap;
	}
	.name.chosen {
		color: #5cff5c;
	}
	.cell {
		position: relative;
		width: 185px;
		height: 63px;
		padding: 0;
		border: 0;
		border-radius: 12px;
		background: rgba(0, 0, 0, 0.22);
		overflow: hidden;
		cursor: pointer;
	}
	.cell.chosen {
		background: rgba(0, 0, 0, 0.45);
	}
	.square {
		position: absolute;
		top: 19px;
		width: 22px;
		height: 22px;
		translate: -50% 0;
		box-sizing: border-box;
		border: 1px solid #fff;
		background: linear-gradient(#000 20%, #6b3f2a);
	}
	.img {
		display: flex;
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
	}
	.replay {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 62px;
		height: 62px;
		box-sizing: border-box;
		border: 4px solid #fff;
		border-radius: 50%;
		background: linear-gradient(#a6ff40, #3a9b12);
		box-shadow: 0 0 0 2px #000;
		color: #fff;
		font: bold 44px/1 sans-serif;
		text-shadow: 0 2px 0 #000;
	}
	.rate.off {
		filter: brightness(0.55);
		pointer-events: none;
	}
</style>
