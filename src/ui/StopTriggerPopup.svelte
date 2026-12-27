<script lang="ts">
	import { createEventDispatcher } from "svelte"
	import GDDialog from "./GDDialog.svelte"
	import GDText from "./GDText.svelte"
	import GDGroupId from "./GDGroupId.svelte"
	import GDTick from "./GDTick.svelte"
	import GDAt from "./GDAt.svelte"
	import GroupNamesDialog from "./GroupNamesDialog.svelte"
	import { ReadTrig, WriteTrig } from "../editor/trigValues"

	export let mode = 0
	export let speed = 0
	export let trig = ""
	export let freeGroup: () => number = () => 1
	export let groupUsage: () => Record<number, number> = () => ({})

	const dispatch = createEventDispatcher<{ change: { mode: number; speed: number; trig: string }; close: void }>()
	let NamesOpen = false
	// command, touch, spawn, multi, use control id
	$: V = ReadTrig(trig, [0, 0, 0, 1, 0])
	const Put = (Changes: Record<number, number>) => {
		trig = WriteTrig(V, Changes)
		dispatch("change", { mode, speed, trig })
	}
	const SetTarget = (Id: number) => {
		mode = Id
		dispatch("change", { mode, speed, trig })
	}
	const COMMANDS = ["Stop", "Pause", "Resume"]
	const HELP = [
		[{ text: "Stops", color: "#40e348" }, { text: " triggers from being active permanently." }],
		[{ text: "TargetID", color: "#ffff00" }, { text: " must be a group on the trigger(s) that you want to stop." }],
		[{ text: "If you only want to stop certain triggers within a group, use " }, { text: "Control ID", color: "#60abef" }, { text: "." }],
		[{ text: "Hint: Unlike Group ID, Control ID can be remapped." }],
		[{ text: "Pause/Resume works on: Pulse, Col, Alpha, Move, Rotate, Scale, Spawn, Follow, FollowPY" }],
	]
</script>

<GDDialog title="Stop Trigger" titleFont="white" titleTop={30} width={715} height={536} helpLines={HELP} on:close>
	<GDAt x={198} y={108}><GDText font="gold" text={V[4] ? "ControlID" : "TargetID"} size={36} /></GDAt>
	<GDAt x={198} y={167}><GDGroupId value={mode} {freeGroup} showFind={true} on:change={(e) => SetTarget(e.detail)} on:find={() => (NamesOpen = true)} /></GDAt>
	<GDTick x={435} y={167} label={"Use\nControl ID"} checked={!!V[4]} on:toggle={(e) => Put({ 4: e.detail ? 1 : 0 })} />

	{#each COMMANDS as Name, Index}
		<GDAt x={187 + Index * 169} y={265}><GDText font="white" text={Name} size={30} /></GDAt>
		<GDTick x={164 + Index * 169} y={313} checked={V[0] === Index} on:toggle={() => Put({ 0: Index })} />
	{/each}

	<GDTick x={19} y={425} label={"Touch\nTrigger"} checked={!!V[1]} on:toggle={(e) => Put({ 1: e.detail ? 1 : 0, 2: e.detail ? 0 : V[2] })} />
	<GDTick x={19} y={492} label={"Spawn\nTrigger"} checked={!!V[2]} on:toggle={(e) => Put({ 2: e.detail ? 1 : 0, 1: e.detail ? 0 : V[1] })} />
	{#if V[1] || V[2]}
		<GDTick x={520} y={492} label={"Multi\nTrigger"} checked={!!V[3]} on:toggle={(e) => Put({ 3: e.detail ? 1 : 0 })} />
	{/if}
</GDDialog>

{#if NamesOpen}
	<GroupNamesDialog selected={mode} {freeGroup} {groupUsage} on:use={(e) => { SetTarget(e.detail); NamesOpen = false }} on:close={() => (NamesOpen = false)} />
{/if}
