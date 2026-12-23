<script lang="ts">
	import { createEventDispatcher } from "svelte"
	import GDDialog from "./GDDialog.svelte"
	import GDText from "./GDText.svelte"
	import GDCheckRow from "./GDCheckRow.svelte"

	export let mode = 0
	export let speed = 0
	export let trig = ""

	const MODE_SPRITES = ["gm_iconBtn", "gm_shipBtn", "gm_ballBtn", "gm_birdBtn", "gm_robotBtn", "gm_spiderBtn"]
	const SPEED_SPRITES = ["02", "01", "03", "04", "05"]

	const dispatch = createEventDispatcher<{ change: { mode: number; speed: number; trig: string }; close: void }>()
	const Pick = (NewMode: number, NewSpeed: number) => {
		mode = NewMode
		speed = NewSpeed
		dispatch("change", { mode, speed, trig })
	}
	$: Flags = Math.max(0, parseInt(trig.split(",")[0]) || 0)
	const ToggleFlag = (Bit: number) => {
		trig = (Flags & Bit) !== 0 ? (Flags & ~Bit ? String(Flags & ~Bit) : "") : String(Flags | Bit)
		dispatch("change", { mode, speed, trig })
	}
	const HELP = [
		[{ text: "Start Pos", color: "#ffff00" }, { text: " sets the gamemode and speed the player starts with." }],
		[{ text: "Flip", color: "#40ff40" }, { text: " starts with upside-down gravity, " }, { text: "Mini", color: "#40ff40" }, { text: " starts as a small player." }],
		[{ text: "Pick one " }, { text: "Gamemode", color: "#40ff40" }, { text: " and one " }, { text: "Speed", color: "#40ff40" }, { text: "." }],
	]
</script>

<GDDialog title="Start Pos" width={760} height={640} helpLines={HELP} on:close>
	<div class="stack">
		<GDText font="gold" text="Gamemode" size={34} />
		<div class="row">
			{#each MODE_SPRITES as Sprite, Index}
				<button class:wiggle_button={true} class="pick" aria-label={Sprite} on:click={() => Pick(Index, speed)}><img src="/gd/editor/btn/{Sprite}_{mode === Index ? 'on' : 'off'}_001.png" alt="" /></button>
			{/each}
		</div>
		<GDText font="gold" text="Speed" size={34} />
		<div class="row">
			{#each SPEED_SPRITES as Sprite, Index}
				<button class:wiggle_button={true} class="pick speed" class:off={speed !== Index} aria-label={Sprite} on:click={() => Pick(mode, Index)}><img src="/gd/editor/btn/speed_{Sprite}_001.png" alt="" /></button>
			{/each}
		</div>
		<div class="flags">
			<GDCheckRow label="Flip" checked={(Flags & 1) !== 0} on:toggle={() => ToggleFlag(1)} />
			<GDCheckRow label="Mini" checked={(Flags & 2) !== 0} on:toggle={() => ToggleFlag(2)} />
		</div>
	</div>
</GDDialog>

<style>
	.stack {
		position: absolute;
		left: 40px;
		right: 40px;
		top: 100px;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 18px;
	}
	.flags {
		display: flex;
		gap: 80px;
	}
	.row {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 14px;
		height: 120px;
	}
	.pick {
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
	}
	.pick img {
		height: 84px;
		display: block;
	}
	.pick.speed img {
		height: 100px;
	}
	.pick.off {
		opacity: 0.45;
	}
</style>
