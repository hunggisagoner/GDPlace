<script lang="ts" context="module">
	// what the Copy button took, shared by every time the window is opened
	let Clipboard: { layer: number; layer2: number; zLayer: number; zOrder: number; groups: number[]; enterChannel: number; material: number } | null = null
</script>

<script lang="ts">
	import { createEventDispatcher } from "svelte"
	import GDDialog from "./GDDialog.svelte"
	import GDText from "./GDText.svelte"
	import GDStepper from "./GDStepper.svelte"
	import GDGreyButton from "./GDGreyButton.svelte"
	import GDButton from "./GDButton.svelte"
	import GroupNamesDialog from "./GroupNamesDialog.svelte"
	import { toast } from "./notify"
	import { RefreshGroups } from "../editor/groupNames"
	import { GD_Z_LAYERS, GROUP_PARENT_BIT, MAX_GROUPS, Z_LAYERS, type GDObject } from "../editor/object"
	import { GetGroupOffset, SetGroupOffset } from "../editor/groupOffset"

	export let object: GDObject
	export let single = true
	export let freeGroup: () => number = () => 1
	export let freeLayer: () => number = () => 1
	export let freeChannel: () => number = () => 1
	export let groupUsage: () => Record<number, number> = () => ({})

	const dispatch = createEventDispatcher<{ edit: (o: GDObject) => void; options: void; close: void }>()

	let Shown = object.clone() // what the window displays: every change is applied to it and to the selection
	let Pick = 0 // the number in the Add Group ID box
	let Open: "" | "config" | "offset" | "names" | "channel" = ""
	RefreshGroups()
	let Offset = GetGroupOffset()

	const Edit = (Change: (o: GDObject) => void) => {
		Change(Shown)
		Shown = Shown
		dispatch("edit", Change)
	}
	// also skips the groups this object already has (a new object is not part of the level yet)
	const NextFreeGroup = () => {
		let Id = freeGroup()
		while (Id < 999 && Shown.HasGroup(Id)) Id++
		Pick = Id
	}
	const AddGroup = () => {
		const Id = Pick
		if (!Id) return
		if (Shown.Groups().length >= MAX_GROUPS && !Shown.HasGroup(Id)) return void toast.push(`An object can have up to ${MAX_GROUPS} groups.`)
		Edit((o) => o.SetGroups([...o.Groups(), Id]))
	}
	const RemoveGroup = (Id: number) => Edit((o) => o.SetGroups(o.Groups().filter((Other) => Other !== Id)))
	// P: the number in the box becomes a group of this object, with this object as its parent
	const AddParent = () => {
		const Id = Pick
		if (!Id) return
		if (!single) return void toast.push("Select a single object to make it the group parent.")
		if (Shown.Groups().length >= MAX_GROUPS && !Shown.HasGroup(Id)) return void toast.push(`An object can have up to ${MAX_GROUPS} groups.`)
		Edit((o) => {
			const Parents = o.Groups().filter((Other) => o.IsParentOf(Other))
			o.SetGroups([...o.Groups(), Id])
			o.parentGroups = [...new Set([...Parents, Id])]
			o.optionFlags &= ~(1 << GROUP_PARENT_BIT)
		})
	}
	const Copy = () => {
		Clipboard = { layer: Shown.editorLayer, layer2: Shown.editorLayer2, zLayer: Shown.zLayer, zOrder: Shown.zOrder, groups: Shown.Groups(), enterChannel: Shown.enterChannel, material: Shown.material }
		toast.push("Copied")
	}
	const Paste = () => {
		const From = Clipboard
		if (!From) return void toast.push("Copy an object first.")
		Edit((o) => {
			o.editorLayer = From.layer
			o.editorLayer2 = From.layer2
			o.zLayer = From.zLayer
			o.zOrder = From.zOrder
			o.SetGroups(From.groups)
			o.enterChannel = From.enterChannel
			o.material = From.material
		})
	}
	const Soon = () => void toast.push("Coming soon")

	const PINK = "hue-rotate(115deg) saturate(1.1) brightness(1.08)"
	const TEAL_ARROW = "/editor/btn/GJ_arrow_02_001.png"
	const Z_LEFT = [21, 100, 179, 258, 337, 413, 490, 567, 646]
	const SIDE = [
		{ label: "Copy", top: 1, run: Copy },
		{ label: "Paste", top: 69, run: Paste },
		{ label: "Extra", top: 136, run: () => dispatch("options") },
		{ label: "Extra2", top: 204, run: () => (Open = "config") },
		{ label: "Anim", top: 272, run: Soon },
	]
	const HELP = [
		[{ text: "Add", color: "#40e348" }, { text: " assigns up to 10 groups to the selected object(s)." }],
		[{ text: "P", color: "#ffff00" }, { text: " sets a single object as group parent." }],
		[{ text: "Editor L1 and L2", color: "#60abef" }, { text: " places the object(s) on an editor layer." }],
		[{ text: "Z layer", color: "#ff00ff" }, { text: " sets the draw layer of the object(s). T layers are above, while B layers are below the player." }],
		[{ text: "Z order", color: "#ff5a5a" }, { text: " sets the draw order of the object(s) within the Z layer." }],
		[{ text: "CH", color: "#9632ff" }, { text: " sets the channel of the object(s)." }],
		[{ text: "ORD", color: "#ffa54b" }, { text: " sets the order of the object(s)." }],
		[{ text: "Extra", color: "#29bef2" }, { text: " has more advanced options." }],
		[{ text: "Preview", color: "#40e348" }, { text: " makes touch toggled triggers preview in editor." }],
		[{ text: "Playback", color: "#ffff00" }, { text: " starts playback from this object." }],
	]
	const CONFIG_HELP = [
		[{ text: "Enter Channel", color: "#40e348" }, { text: " is used to set a specific enter effect." }],
		[{ text: "Material", color: "#ffff00" }, { text: " is used to link with specific events." }],
		[{ text: "ControlID", color: "#60abef" }, { text: " allows you to reference specific objects when using remapping." }],
	]
	const OFFSET_HELP = [[{ text: "This lets you set a Group ID offset that Next Free will take into account and start from. Useful for collaborations." }]]
</script>

<GDDialog title="" width={872} height={694} infoAt="right" sideRoom={100} helpLines={HELP} on:close={() => !Open && dispatch("close")}>
	<div class="at" style="left: 151px; top: 37px"><GDText font="gold" text="Editor L" size={39} /></div>
	<button class="at img wiggle_button" style="left: 266px; top: 33px" aria-label="Free editor layer" on:click={() => { const L = freeLayer(); Edit((o) => (o.editorLayer = L)) }}><img src="/editor/btn/GJ_plus2Btn_001.png" alt="" width="38" /></button>
	<div class="at" style="left: 432px; top: 37px"><GDText font="gold" text="Editor L2" size={39} /></div>
	<button class="at img wiggle_button" style="left: 556px; top: 33px" aria-label="Free editor layer 2" on:click={() => { const L = freeLayer(); Edit((o) => (o.editorLayer2 = L)) }}><img src="/editor/btn/GJ_plus2Btn_001.png" alt="" width="38" /></button>
	<div class="at" style="left: 714px; top: 37px"><GDText font="gold" text="Z Order" size={39} /></div>

	<div class="at" style="left: 153px; top: 101px"><GDStepper arrow={TEAL_ARROW} value={Shown.editorLayer} max={9999} on:change={(e) => Edit((o) => (o.editorLayer = e.detail))} /></div>
	<div class="at" style="left: 434px; top: 101px"><GDStepper arrow={TEAL_ARROW} tint={PINK} value={Shown.editorLayer2} max={9999} on:change={(e) => Edit((o) => (o.editorLayer2 = e.detail))} /></div>
	<div class="at" style="left: 716px; top: 101px"><GDStepper arrow={TEAL_ARROW} value={Shown.zOrder} min={-1} max={121} on:change={(e) => Edit((o) => (o.zOrder = e.detail))} /></div>

	<div class="at" style="left: 433px; top: 169px"><GDText font="gold" text="Add Group ID" size={39} /></div>
	<button class="at img wiggle_button" style="left: 601px; top: 166px" aria-label="Group ID offset" on:click={() => (Open = "offset")}>
		<img src="/ui/corner/settings.png" alt="" width="42" />
	</button>

	<div class="at" style="left: 255px; top: 236px"><GDStepper value={Pick} span={332} arrowHeight={46} boxWidth={230} boxHeight={66} onNext={NextFreeGroup} onFind={() => (Open = "names")} on:change={(e) => (Pick = e.detail)} /></div>
	<div class="at" style="left: 581px; top: 236px"><GDGreyButton label="Add" width={146} height={53} size={40} on:click={AddGroup} /></div>
	<div class="at" style="left: 714px; top: 236px"><GDGreyButton label="P" width={68} height={53} size={40} on:click={AddParent} /></div>

	<div class="groups">
		{#each Shown.Groups() as Id (Id)}
			{#if Shown.IsParentOf(Id)}
				<GDButton color="purple" label={String(Id)} fixedWidth={146} fixedHeight={56} textSize={32} on:click={() => RemoveGroup(Id)} />
			{:else}
				<GDGreyButton label={String(Id)} width={146} height={56} size={32} font="white" on:click={() => RemoveGroup(Id)} />
			{/if}
		{/each}
	</div>

	<div class="at zname" style="left: 433px; top: 494px">
		<GDText font="gold" text="Z Layer" size={39} />
		<span class="zvalue">({GD_Z_LAYERS[Shown.zLayer] ?? 0})</span>
	</div>
	{#each Z_LAYERS as Layer, Index}
		<div class="corner" style="left: {Z_LEFT[Index]}px; top: 527px"><GDGreyButton label={Layer.label} font="white" selected={Shown.zLayer === Layer.value} on:click={() => Edit((o) => (o.zLayer = Layer.value))} /></div>
	{/each}
	<div class="corner" style="left: 727px; top: 527px"><GDGreyButton label="Default" width={123} font="white" selected={!Shown.zLayer} on:click={() => Edit((o) => (o.zLayer = 0))} /></div>

	{#each SIDE as Button}
		<div class="corner" style="left: 886px; top: {Button.top}px"><GDGreyButton label={Button.label} width={79} size={21} on:click={Button.run} /></div>
	{/each}
	<div class="at" style="left: 924px; top: 613px"><GDText font="gold" text="Trace In" size={21} /></div>
	<button class="at img wiggle_button" style="left: 924px; top: 652px" aria-label="Trace In" on:click={Soon}><img src="/ui/CheckboxOFF.png" alt="" width="48" /></button>
</GDDialog>

{#if Open === "config" || Open === "channel"}
	<GDDialog title="Config 2" titleFont="white" titleTop={32} width={716} height={520} helpLines={CONFIG_HELP} on:close={() => Open === "config" && (Open = "")}>
		<div class="at" style="left: 175px; top: 104px"><GDText font="gold" text="Enter Channel:" size={30} /></div>
		<div class="at" style="left: 176px; top: 156px"><GDStepper value={Shown.enterChannel} span={232} arrowHeight={36} boxWidth={160} boxHeight={47} onNext={() => { const C = freeChannel(); Edit((o) => (o.enterChannel = C)) }} onFind={() => (Open = "channel")} on:change={(e) => Edit((o) => (o.enterChannel = e.detail))} /></div>
		<div class="at" style="left: 535px; top: 104px"><GDText font="gold" text="Material:" size={30} /></div>
		<div class="at" style="left: 536px; top: 156px"><GDStepper value={Shown.material} max={9999} span={188} arrowHeight={38} boxWidth={110} boxHeight={47} on:change={(e) => Edit((o) => (o.material = e.detail))} /></div>
		<div class="at" style="left: 358px; top: 268px"><GDText font="gold" text="Control ID:" size={30} /></div>
		<div class="at" style="left: 358px; top: 320px"><GDStepper value={Shown.controlId} max={9999} span={188} arrowHeight={38} boxWidth={110} boxHeight={47} on:change={(e) => Edit((o) => (o.controlId = e.detail))} /></div>
	</GDDialog>
{/if}
{#if Open === "channel"}
	<GroupNamesDialog selected={Shown.enterChannel} {freeGroup} {groupUsage} on:use={(e) => { Edit((o) => (o.enterChannel = e.detail)); Open = "config" }} on:close={() => (Open = "config")} />
{:else if Open === "offset"}
	<GDDialog title="GroupID Offset" titleTop={55} width={582} height={446} infoAt="right" helpLines={OFFSET_HELP} on:close={() => (Open = "")}>
		<div class="at" style="left: 290px; top: 178px"><GDStepper arrow="/ui/panel/GJ_arrow_01_001.png" value={Offset} span={290} boxWidth={158} on:change={(e) => { Offset = e.detail; SetGroupOffset(Offset) }} /></div>
	</GDDialog>
{:else if Open === "names"}
	<GroupNamesDialog selected={Pick} {freeGroup} {groupUsage} on:use={(e) => { Pick = e.detail; Open = "" }} on:close={() => (Open = "")} />
{/if}

<style>
	.at {
		position: absolute;
		translate: -50% -50%;
		width: max-content;
	}
	.corner {
		position: absolute;
	}
	.img {
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
		display: flex;
	}
	.groups {
		position: absolute;
		left: 30px;
		top: 308px;
		width: 810px;
		height: 153px;
		box-sizing: border-box;
		padding: 14px 18px;
		display: grid;
		grid-template-columns: repeat(5, 146px);
		grid-auto-rows: 56px;
		gap: 12px 10px;
		justify-content: center;
		align-content: center;
		background: rgba(0, 0, 0, 0.2);
		border-radius: 24px;
	}
	.zname {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.zvalue {
		position: absolute;
		left: calc(100% + 10px);
		color: #000;
		font: 20px Helvetica, Arial, sans-serif;
	}
</style>
