<!-- "Camera Mode": Edit Object of a gamemode portal, laid out like the game's window -->
<script lang="ts">
	import { createEventDispatcher } from "svelte"
	import GDDialog from "./GDDialog.svelte"
	import GDTick from "./GDTick.svelte"
	import GDText from "./GDText.svelte"
	import GDAt from "./GDAt.svelte"
	import GDSlider from "./GDSlider.svelte"
	import { ReadTrig, WriteTrig } from "../editor/trigValues"

	export let trig = ""

	const dispatch = createEventDispatcher<{ change: string; close: void }>()
	// 0 free mode, 1 edit camera settings, 2 easing, 3 padding, 4 disable grid snap
	$: V = ReadTrig(trig, [0, 0, 10, 0.5, 0])
	const Put = (Changes: Record<number, number>) => {
		trig = WriteTrig(V, Changes)
		dispatch("change", trig)
	}
	const HELP = [
		[{ text: "Toggles " }, { text: "Free Mode", color: "#40e348" }, { text: ". This removes the borders for certain game modes." }],
		[{ text: "Edit Camera Settings", color: "#ffff00" }, { text: " allows you to edit camera movement in Free Mode. " }, { text: "Padding", color: "#60abef" }, { text: " is how close the player has to be to the top or bottom for the camera to follow." }],
		[{ text: "Disable GridSnap", color: "#ff00ff" }, { text: " removes default snapping to nearest grid space for the camera center." }],
	]
</script>

<GDDialog title="Camera Mode" titleTop={42} width={894} height={624} helpLines={HELP} on:close>
	<GDTick x={670} y={42} label={"Disable\nGridSnap"} size={20} checked={!!V[4]} on:toggle={(e) => Put({ 4: e.detail ? 1 : 0 })} />
	<GDTick x={153} y={154} label={"Free Mode"} size={24} checked={!!V[0]} on:toggle={(e) => Put({ 0: e.detail ? 1 : 0 })} />
	<GDTick x={491} y={154} label={"Edit Camera\nSettings"} size={24} checked={!!V[1]} on:toggle={(e) => Put({ 1: e.detail ? 1 : 0 })} />
	<GDAt x={443} y={271}><GDText font="gold" text={`Easing: ${Math.round(V[2])}`} size={38} /></GDAt>
	<GDAt x={446} y={334}><div style="width: 470px"><GDSlider height={24} disabled={!V[1]} value={V[2] / 50} on:input={(e) => Put({ 2: Math.max(1, Math.round(e.detail * 50)) })} /></div></GDAt>
	<GDAt x={443} y={406}><GDText font="gold" text={`Padding: ${V[3].toFixed(2)}`} size={38} /></GDAt>
	<GDAt x={446} y={469}><div style="width: 470px"><GDSlider height={24} disabled={!V[1]} value={V[3]} on:input={(e) => Put({ 3: Math.round(e.detail * 100) / 100 })} /></div></GDAt>
</GDDialog>
