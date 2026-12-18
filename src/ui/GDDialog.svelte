<script lang="ts">
	import { ToBody } from "./ToBody"
	import { createEventDispatcher } from "svelte"
	import GDPanel from "./GDPanel.svelte"
	import GDText from "./GDText.svelte"
	import GDButton from "./GDButton.svelte"

	export let title = ""
	export let width = 860
	export let height = 520
	export let helpTitle = "Help"
	export let helpLines: { text: string; color?: string }[][] = []

	const dispatch = createEventDispatcher<{ close: void }>()
	let helpOpen = false
	let ViewportWidth = 1280
	let ViewportHeight = 720
	$: Scale = Math.min(1, (ViewportWidth - 40) / (width + 40), (ViewportHeight - 40) / (height + 110))
</script>

<svelte:window
	bind:innerWidth={ViewportWidth}
	bind:innerHeight={ViewportHeight}
	on:keydown={(e) => {
		if (e.key === "Escape") {
			if (helpOpen) helpOpen = false
			else dispatch("close")
		}
	}}
/>

<!-- svelte-ignore a11y-click-events-have-key-events -->
<div class="overlay" use:ToBody on:click|self={() => dispatch("close")}>
	<div class="stage" style:--k={Scale} style:width="{width}px" style:height="{height}px">
		<GDPanel variant="brown" fit={false} width="{width}px">
			<div class="board" style:width="{width}px" style:height="{height}px">
				<div class="title"><GDText font="gold" text={title} size={44} /></div>
				<button class="info" aria-label="Help" on:click={() => (helpOpen = true)}><img src="/gd/editor/btn/GJ_infoIcon_001.png" alt="" /></button>
				<slot />
				<div class="ok"><GDButton color="green" label="OK" on:click={() => dispatch("close")} /></div>
			</div>
		</GDPanel>
		{#if helpOpen}
			<!-- svelte-ignore a11y-click-events-have-key-events -->
			<div class="help_overlay" on:click|self={() => (helpOpen = false)}>
				<GDPanel variant="blue" fit={true} width="{Math.min(width - 40, 900)}px">
					<div class="help">
						<GDText font="gold" text={helpTitle} size={40} align="center" maxWidth={400} />
						<div class="lines">
							{#each helpLines as line}
								<p>{#each line as part}<span style:color={part.color ?? "#fff"}>{part.text}</span>{/each}</p>
							{/each}
						</div>
						<GDButton color="green" label="OK" on:click={() => (helpOpen = false)} />
					</div>
				</GDPanel>
			</div>
		{/if}
	</div>
</div>

<style>
	@keyframes overlay_fade {
		from { background: rgba(0, 0, 0, 0); }
	}
	.overlay {
		animation: overlay_fade 0.2s ease-out;
		position: fixed;
		inset: 0;
		z-index: 2550;
		display: flex;
		align-items: center;
		justify-content: center;
		background: rgba(0, 0, 0, 0.45);
	}
	.stage :global(.gdpanel) {
		max-height: none !important;
	}
	.stage {
		--ui-zoom: 1;
		position: relative;
		transform: scale(var(--k));
		flex: none;
	}
	.stage :global(.inner) {
		overflow: visible;
		padding: 0;
		zoom: 1;
	}
	.board {
		position: relative;
		margin: calc(var(--bw) * -1);
	}
	.title {
		position: absolute;
		left: 50%;
		top: 40px;
		white-space: nowrap;
		transform: translate(-50%, -50%);
	}
	.info {
		position: absolute;
		left: 16px;
		top: 16px;
		width: 44px;
		height: 44px;
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
	}
	.info img {
		width: 100%;
		height: 100%;
	}
	.ok {
		position: absolute;
		left: 50%;
		bottom: 18px;
		transform: translateX(-50%);
	}
	.help_overlay {
		position: absolute;
		inset: -200px;
		display: flex;
		align-items: center;
		justify-content: center;
		background: rgba(0, 0, 0, 0.4);
	}
	.help {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 14px;
		padding: 18px 26px 22px;
		text-align: center;
	}
	.lines p {
		margin: 4px 0;
		font-family: ChatFont, "Helvetica Neue", Helvetica, Arial, sans-serif;
		font-size: 30px;
		line-height: 1.2;
		color: #fff;
	}
</style>
