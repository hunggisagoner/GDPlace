<script lang="ts">
	import { createEventDispatcher, onMount } from "svelte"
	import GDDialog from "./GDDialog.svelte"
	import GDText from "./GDText.svelte"
	import GDSlider from "./GDSlider.svelte"
	import GDGroupId from "./GDGroupId.svelte"
	import GDCheckbox from "./GDCheckbox.svelte"
	import GroupNamesDialog from "./GroupNamesDialog.svelte"
	import { GroupNames } from "../editor/groupNames"

	export let mode = 0
	export let speed = 0
	export let trig = ""
	export let freeGroup: () => number = () => 1
	export let groupUsage: () => Record<number, number> = () => ({})

	const LEGACY_FADES = [0, 0.5, 1, 2, 4]
	const dispatch = createEventDispatcher<{ change: { mode: number; speed: number; trig: string }; close: void }>()

	let NamesOpen = false

	$: StoredValues = trig ? trig.split(",") : []
	const NumberAt = (Values: string[], Index: number, Fallback: number) => {
		const Parsed = parseFloat(Values[Index])
		return Number.isFinite(Parsed) ? Parsed : Fallback
	}
	$: Opacity = Math.max(0, Math.min(1, NumberAt(StoredValues, 0, (speed % 11) / 10)))
	$: FadeTime = Math.max(0, NumberAt(StoredValues, 1, LEGACY_FADES[Math.floor(speed / 11) % 5]))
	$: Touch = NumberAt(StoredValues, 2, 0) ? 1 : 0
	$: Spawn = NumberAt(StoredValues, 3, 0) ? 1 : 0
	$: Multi = NumberAt(StoredValues, 4, 0) ? 1 : 0
	$: GroupName = $GroupNames[mode] ?? ""

	const Emit = (NextOpacity: number, NextFade: number, NextTouch: number, NextSpawn: number, NextMulti: number) => {
		trig = [NextOpacity, NextFade, NextTouch, NextSpawn, NextMulti].join(",")
		dispatch("change", { mode, speed, trig })
	}
	const SetGroup = (GroupId: number) => {
		mode = GroupId
		dispatch("change", { mode, speed, trig })
	}
	const SetOpacity = (Raw: number) => Emit(Math.max(0, Math.min(1, Math.round(Raw * 100) / 100)), FadeTime, Touch, Spawn, Multi)
	const SetFade = (Raw: number) => Emit(Opacity, Math.max(0, Math.min(60, Math.round(Raw * 100) / 100 || 0)), Touch, Spawn, Multi)
	const SetTriggerMode = (Name: "Touch" | "Spawn", Enabled: boolean) => {
		const NextTouch = Name === "Touch" ? (Enabled ? 1 : 0) : Enabled ? 0 : Touch
		const NextSpawn = Name === "Spawn" ? (Enabled ? 1 : 0) : Enabled ? 0 : Spawn
		Emit(Opacity, FadeTime, NextTouch, NextSpawn, NextTouch || NextSpawn ? Multi : 0)
	}
	const HELP = [[{ text: "Changes the " }, { text: "opacity", color: "#40ff40" }, { text: " of a group. If any objects in the group have a color channel with opacity, the values are multiplied." }]]

	onMount(() => {
		if (!trig && !speed) Emit(1, 0.5, 0, 0, 0)
	})
</script>

<GDDialog title="Setup Opacity Effect" width={807} height={647} titleTop={29} titleFont="white" helpLines={HELP} on:close>
	<div class="at centred" style="left: 400px; top: 102px; width: max-content"><GDText font="gold" text="Group ID" size={46} /></div>
	<div class="at centred group" style="left: 401px; top: 175px">
		<GDGroupId value={mode} {freeGroup} showFind={true} on:change={(e) => SetGroup(e.detail)} on:find={() => (NamesOpen = true)} />
	</div>
	{#if GroupName}
		<div class="at centred groupname" style="left: 401px; top: 233px">{GroupName}</div>
	{/if}

	<div class="at centred" style="left: 285px; top: 281px; width: max-content"><GDText font="gold" text="Fade Time:" size={44} /></div>
	<input class="at box" style="left: 424px; top: 243px; width: 157px; height: 68px" type="text" inputmode="decimal" value={FadeTime.toFixed(2)} on:change={(e) => SetFade(parseFloat(e.currentTarget.value.replace(",", ".")) || 0)} />
	<div class="at centred" style="left: 403px; top: 348px; width: 369px"><GDSlider height={22} value={Math.min(FadeTime, 20) / 20} on:input={(e) => SetFade(Math.round(e.detail * 400) / 20)} /></div>

	<div class="at centred" style="left: 399px; top: 416px; width: max-content"><GDText font="gold" text={"Opacity: " + Opacity.toFixed(2)} size={50} /></div>
	<div class="at centred" style="left: 403px; top: 462px; width: 468px"><GDSlider height={22} value={Opacity} on:input={(e) => SetOpacity(e.detail)} /></div>

	<div class="at centred left bigcheck" style="left: 17px; top: 536px"><GDCheckbox labelFont="white" checked={!!Touch} label={"Touch\nTrigger"} size={22} on:toggle={(e) => SetTriggerMode("Touch", e.detail)} /></div>
	<div class="at centred left bigcheck" style="left: 17px; top: 603px"><GDCheckbox labelFont="white" checked={!!Spawn} label={"Spawn\nTrigger"} size={22} on:toggle={(e) => SetTriggerMode("Spawn", e.detail)} /></div>
	{#if Touch || Spawn}
		<div class="at centred left bigcheck" style="left: 621px; top: 603px"><GDCheckbox labelFont="white" checked={!!Multi} label={"Multi\nTrigger"} size={22} on:toggle={(e) => Emit(Opacity, FadeTime, Touch, Spawn, e.detail ? 1 : 0)} /></div>
	{/if}
</GDDialog>

{#if NamesOpen}
	<GroupNamesDialog selected={mode} {freeGroup} {groupUsage} on:use={(e) => { SetGroup(e.detail); NamesOpen = false }} on:close={() => (NamesOpen = false)} />
{/if}

<style>
	.at {
		position: absolute;
	}
	.centred {
		translate: -50% -50%;
	}
	.centred.left {
		translate: 0 -50%;
	}
	.group {
		--id-gap: 34px;
		--id-field: 68px;
		--id-arrow: 42px;
		--id-width: 145px;
		--id-font: 40px;
	}
	.bigcheck {
		transform-origin: 0 50%;
		scale: 1.3;
	}
	.groupname {
		font-family: ChatFont, sans-serif;
		font-size: 19px;
		color: #40ff40;
		max-width: 300px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.box {
		box-sizing: border-box;
		background: rgba(0, 0, 0, 0.43);
		border: 0;
		border-radius: 10px;
		color: #fff;
		font-family: Pusab, sans-serif;
		font-size: 36px;
		line-height: 1.6;
		text-align: center;
		padding: 0;
	}
	.at :global(.slider) {
		--slider-w: 100%;
		margin: 0;
	}
</style>
