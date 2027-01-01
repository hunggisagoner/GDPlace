<script lang="ts">
	import { ToBody } from "./ToBody"
	import { createEventDispatcher } from "svelte"
	import GDPanel from "./GDPanel.svelte"
	import GDText from "./GDText.svelte"
	import GDButton from "./GDButton.svelte"
	import { toast } from "./notify"

	export let title = ""
	export let width = 860
	export let height = 520
	export let helpTitle = "Help"
	export let showOk = true
	export let showInfo = true
	export let closeButton = false
	export let titleTop = 40
	export let titleFont: "gold" | "white" = "gold"
	export let infoAt: "left" | "title" | "right" = "left"
	export let sideRoom = 0 // room for buttons that stick out to the right
	export let nested = true // false: never sized down to a window that is (still) open behind it
	export let helpLines: { text: string; color?: string }[][] = []

	const dispatch = createEventDispatcher<{ close: void }>()
	const ShowHelp = () => {
		toast.help(helpLines, helpTitle)
	}
	let Overlay: HTMLDivElement
	let ViewportWidth = 1280
	let ViewportHeight = 720
	// a window opened from another window is always drawn smaller than it (read before this one is in the page)
	const Parent = nested && Array.from(document.querySelectorAll(".overlay .gdpanel")).pop()?.getBoundingClientRect()
	$: Room = Math.min(1, (ViewportWidth - 40) / (width + 40 + sideRoom * 2), (ViewportHeight - 40) / (height + 110))
	$: Limit = Parent ? Math.min((Parent.width * 0.9) / width, (Parent.height * 0.9) / height) : 1
	$: Scale = Math.max(0.2, Math.floor(Math.min(Room, Limit) * 20) / 20)
</script>

<svelte:window
	bind:innerWidth={ViewportWidth}
	bind:innerHeight={ViewportHeight}
	on:keydown={(e) => {
		// only the window on top closes
		const Stages = document.querySelectorAll(".overlay > .stage")
		if (e.key === "Escape" && Stages[Stages.length - 1]?.parentElement === Overlay) {
			dispatch("close")
		}
	}}
/>

<!-- svelte-ignore a11y-click-events-have-key-events -->
<div class="overlay" bind:this={Overlay} use:ToBody on:click|self={() => dispatch("close")}>
	<div class="stage" style:--k={Scale} style:width="{width}px" style:height="{height}px">
		<GDPanel variant="brown" fit={false} width="{width}px">
			<div class="board" style:width="{width}px" style:height="{height}px">
				<div class="title" style:top="{titleTop}px" hidden={!title}>
					<GDText font={titleFont} text={title} size={44} />
					{#if showInfo && infoAt === "title"}<button class:wiggle_button={true} class="info beside" aria-label="Help" on:click={ShowHelp}><img src="/editor/btn/GJ_infoIcon_001.png" alt="" /></button>{/if}
				</div>
				{#if showInfo && infoAt !== "title"}<button class:wiggle_button={true} class="info {infoAt}" aria-label="Help" on:click={ShowHelp}><img src="/editor/btn/GJ_infoIcon_001.png" alt="" /></button>{/if}
				<slot />
				{#if closeButton}<button class:wiggle_button={true} class="closex" aria-label="Close" on:click={() => dispatch("close")}><img src="/ui/panel/GJ_closeBtn_001.png" alt="" /></button>{/if}
				{#if showOk}<div class="ok"><GDButton color="green" label="OK" fixedWidth={123} fixedHeight={64} textSize={38} on:click={() => dispatch("close")} /></div>{/if}
			</div>
		</GDPanel>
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
		--bw: 40px;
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
		width: max-content;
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
	.closex {
		position: absolute;
		left: 8px; /* the middle of the X sits on the rounded corner */
		top: 8px;
		width: 78px;
		height: 78px;
		translate: -50% -50%;
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
		z-index: 2;
	}
	.closex img {
		width: 100%;
		height: 100%;
	}
	.info.beside {
		left: auto;
		right: calc(100% + 18px);
		top: 50%;
		translate: 0 -50%;
	}
	.info.right {
		left: auto;
		right: 16px;
		top: 16px;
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
</style>
