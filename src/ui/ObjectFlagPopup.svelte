<!-- "Setup Object": Edit Special of orbs and teleport portals, laid out like the game's window -->
<script lang="ts">
	import { createEventDispatcher } from "svelte"
	import GDDialog from "./GDDialog.svelte"
	import GDTick from "./GDTick.svelte"
	import GDText from "./GDText.svelte"
	import GDAt from "./GDAt.svelte"
	import GDGroupId from "./GDGroupId.svelte"
	import { ReadTrig, WriteTrig } from "../editor/trigValues"

	export let id = 0
	export let trig = ""
	export let freeGroup: () => number = () => 1

	const dispatch = createEventDispatcher<{ change: string; close: void }>()
	// 0 multi activate, 1 target group, 2 activate the group (toggle orb)
	$: V = ReadTrig(trig, [0, 0, 1])
	const Put = (Changes: Record<number, number>) => {
		trig = WriteTrig(V, Changes)
		dispatch("change", trig)
	}
	const HasMulti = id !== 2902
	const HasTarget = id === 3027 || id === 1594 || id === 2902
	const HasActivate = id === 1594
	const Height = 311 + (HasTarget ? 150 : 0) + (HasActivate ? 70 : 0)
</script>

<GDDialog title="Setup Object" titleFont="white" titleTop={30} width={446} height={Height} showInfo={false} on:close>
	{#if HasMulti}<GDTick x={87} y={154} label={"Multi\nActivate"} checked={!!V[0]} on:toggle={(e) => Put({ 0: e.detail ? 1 : 0 })} />{/if}
	{#if HasTarget}
		<GDAt x={223} y={HasMulti ? 222 : 110}><GDText font="gold" text="Target Group ID:" size={30} /></GDAt>
		<GDAt x={223} y={HasMulti ? 290 : 180}><GDGroupId value={V[1]} {freeGroup} on:change={(e) => Put({ 1: e.detail })} /></GDAt>
	{/if}
	{#if HasActivate}<GDTick x={87} y={378} label={"Activate\nGroup"} checked={!!V[2]} on:toggle={(e) => Put({ 2: e.detail ? 1 : 0 })} />{/if}
</GDDialog>
