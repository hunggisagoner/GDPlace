<script lang="ts">
	// swipe over the level to paint grid cells; used for locking and for reporting an area
	import { areaPicker, editorView } from "../backend/state"
	import { toRects } from "../utils/cells"
	import GDButton from "./GDButton.svelte"
	import GDText from "./GDText.svelte"
	import GDGreyButton from "./GDGreyButton.svelte"

	const MAX_CELLS = 2000
	let mode: "paint" | "erase" | "move" = "paint"
	let cells = new Set<string>()
	let pointer: number | null = null
	let last = { x: 0, y: 0, cx: 0, cy: 0 }

	$: if ($areaPicker) start()
	function start() {
		mode = "paint"
		cells = new Set()
		pointer = null
		editorView.mark?.([])
	}

	function paint(x: number, y: number) {
		const c = editorView.cellAt?.(x, y)
		if (!c || c.x < 0 || c.y < 0) return
		const key = `${c.x},${c.y}`
		if (mode === "erase") cells.delete(key)
		else if (cells.size < MAX_CELLS) cells.add(key)
	}
	const show = () => {
		cells = cells
		editorView.mark?.(toRects(cells))
	}
	function down(e: PointerEvent) {
		if (pointer !== null) return
		pointer = e.pointerId
		;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
		last = { x: e.pageX, y: e.pageY, cx: e.pageX, cy: e.pageY }
		if (mode !== "move") {
			paint(e.pageX, e.pageY)
			show()
		}
	}
	function move(e: PointerEvent) {
		if (e.pointerId !== pointer) return
		const dx = e.pageX - last.x, dy = e.pageY - last.y
		if (mode === "move") editorView.pan?.(dx, dy)
		else {
			// a fast swipe skips cells: walk the line in small steps
			const steps = Math.max(Math.ceil(Math.hypot(dx, dy) / 4), 1)
			for (let i = 1; i <= steps; i++) paint(last.x + (dx * i) / steps, last.y + (dy * i) / steps)
			show()
		}
		last.x = e.pageX
		last.y = e.pageY
	}
	const up = (e: PointerEvent) => e.pointerId === pointer && (pointer = null)

	function finish(ok: boolean) {
		const picker = $areaPicker
		const rects = ok ? toRects(cells) : null
		areaPicker.set(null)
		editorView.mark?.([])
		picker?.done(rects)
	}
</script>

<svelte:window on:keydown={(e) => $areaPicker && e.key === "Escape" && finish(false)} />

{#if $areaPicker}
	<div class="sheet" on:pointerdown={down} on:pointermove={move} on:pointerup={up} on:pointercancel={up} />
	<div class="bar">
		<GDText font="gold" text={`${$areaPicker.title} (${cells.size})`} size={20} />
		<div class="buttons">
			{#each [["paint", "Paint"], ["erase", "Erase"], ["move", "Move"]] as [id, label]}
				<GDGreyButton {label} width={90} height={42} size={18} selected={mode === id} on:click={() => (mode = id)} />
			{/each}
			<GDButton label="OK" color="green" textSize={18} disabled={!cells.size} on:click={() => finish(true)} />
			<GDButton label="Cancel" color="red" textSize={18} on:click={() => finish(false)} />
		</div>
	</div>
{/if}

<style>
	.sheet { position: fixed; inset: 0; z-index: 55; touch-action: none; cursor: crosshair; }
	.bar { position: fixed; z-index: 56; bottom: 10px; left: 50%; transform: translateX(-50%); width: max-content; max-width: calc(100vw - 16px); display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 8px 12px; border-radius: 14px; background: rgba(0, 0, 0, 0.7); }
	.bar :global(.grey.selected) { border-image-source: url(/ui/GreenButton.png); border-image-slice: 20 fill; }
	.buttons { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; }
</style>
