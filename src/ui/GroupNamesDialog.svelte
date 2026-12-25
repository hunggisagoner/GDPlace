<script lang="ts">
	import { createEventDispatcher } from "svelte"
	import GDDialog from "./GDDialog.svelte"
	import GDText from "./GDText.svelte"
	import GDButton from "./GDButton.svelte"
	import { GroupNames, SetGroupName, RemoveGroupName, RefreshGroups } from "../editor/groupNames"

	export let selected = 1
	export let freeGroup: () => number = () => 1
	export let groupUsage: () => Record<number, number> = () => ({})

	const MaxGroupId = 999
	const MaxNameLength = 20
	const dispatch = createEventDispatcher<{ use: number; close: void }>()

	let SearchText = ""
	const SORT_MODES = ["ID", "Name", "Use"]
	let SortMode = 0
	let UsageCounts = groupUsage()
	RefreshGroups(true).then(() => (UsageCounts = groupUsage()))
	let CurrentId = selected > 0 ? Math.min(MaxGroupId, selected) : 1
	let NameText = ""

	$: NameEntries = Object.entries($GroupNames).map(([GroupId, Name]) => ({ GroupId: Number(GroupId), Name }))
	$: FilteredEntries = NameEntries.filter((Entry) => {
		const Query = SearchText.trim().toLowerCase()
		return !Query || Entry.Name.toLowerCase().includes(Query) || String(Entry.GroupId).includes(Query)
	}).sort((First, Second) => {
		if (SortMode === 1) return First.Name.localeCompare(Second.Name) || First.GroupId - Second.GroupId
		if (SortMode === 2) return (UsageCounts[Second.GroupId] ?? 0) - (UsageCounts[First.GroupId] ?? 0) || First.GroupId - Second.GroupId
		return First.GroupId - Second.GroupId
	})
	$: ExistingName = $GroupNames[CurrentId] ?? ""
	$: NameOwnerId = NameText.trim() ? NameEntries.find((Entry) => Entry.GroupId !== CurrentId && Entry.Name.toLowerCase() === NameText.trim().toLowerCase())?.GroupId ?? 0 : 0

	const SetCurrentId = (Raw: number) => (CurrentId = Math.max(1, Math.min(MaxGroupId, Math.floor(Raw) || 1)))
	// characters the game font cannot show (Vietnamese letters, emoji...) never make it into the box.
	// Waits for the input method to finish a letter, so Telex typing is not broken into pieces
	const KeepFontSafe = (Event: any) => {
		if (Event.isComposing) return
		NameText = NameText.replace(/[^\x20-\x7e]/g, "")
	}
	const AddName = async () => {
		const CleanName = NameText.replace(/[^\x20-\x7e]/g, "").trim().slice(0, MaxNameLength)
		if (!CleanName || NameOwnerId) return
		if (await SetGroupName(CurrentId, CleanName)) NameText = ""
	}
</script>

<GDDialog title="Group ID Names" width={807} height={647} titleTop={51} showOk={false} showInfo={false} closeButton={true} on:close>
	<div class="at centred" style="left: 141px; top: 122px"><GDText font="gold" text="Search:" size={34} /></div>
	<input class="field at" style="left: 222px; top: 88px; width: 405px; height: 63px" type="text" placeholder="Filter by name or ID" maxlength="20" bind:value={SearchText} />
	<div class="at" style="left: 653px; top: 92px"><GDButton color="grey" fixedWidth={119} fixedHeight={55} label={"Sort: " + SORT_MODES[SortMode]} textSize={29} on:click={() => (SortMode = (SortMode + 1) % SORT_MODES.length)} /></div>

	<div class="list at" style="left: 31px; top: 169px; width: 742px; height: 351px">
		{#if FilteredEntries.length === 0}
			<div class="empty">{NameEntries.length ? "No matching names." : "No names yet. Add one below."}</div>
		{/if}
		{#each FilteredEntries as Entry (Entry.GroupId)}
			<div class="row">
				<span class="rowid"><GDText font="white" text={Entry.GroupId + ":"} size={40} /></span>
				<span class="rowname"><GDText font="blue" text={Entry.Name} size={40} /></span>
				<button class:wiggle_button={true} class="use" aria-label="Use group" on:click={() => dispatch("use", Entry.GroupId)}><img src="/gd/editor/btn/useBtn.png" alt="" /></button>
				<button class:wiggle_button={true} class="remove" aria-label="Delete name" on:click={() => RemoveGroupName(Entry.GroupId)}><img src="/gd/editor/btn/GJ_deleteBtn_001.png" alt="" /></button>
			</div>
		{/each}
	</div>

	<button class:wiggle_button={true} class="at pick" style="left: 47px; top: 569px" aria-label="Previous" on:click={() => SetCurrentId(CurrentId - 1)}><img src="/gd/frames/GJ_GameSheet03/GJ_arrow_03_001.png" alt="" /></button>
	<input class="field at number" style="left: 87px; top: 538px; width: 90px; height: 63px" type="text" inputmode="numeric" value={CurrentId} on:change={(e) => SetCurrentId(parseInt(e.currentTarget.value))} />
	<button class:wiggle_button={true} class="at pick flip" style="left: 217px; top: 569px" aria-label="Next" on:click={() => SetCurrentId(CurrentId + 1)}><img src="/gd/frames/GJ_GameSheet03/GJ_arrow_03_001.png" alt="" /></button>
	<button class:wiggle_button={true} class="at pick" style="left: 278px; top: 569px" aria-label="Next free group" on:click={() => SetCurrentId(freeGroup())}><img class="plusimg" src="/gd/editor/btn/GJ_plus2Btn_001.png" alt="" /></button>
	<input class="field at" style="left: 326px; top: 538px; width: 269px; height: 63px" type="text" placeholder="Name" maxlength={MaxNameLength} bind:value={NameText} on:input={KeepFontSafe} on:keydown={(e) => e.key === "Enter" && AddName()} />
	<div class="at" style="left: 626px; top: 537px"><GDButton color="green" fixedWidth={146} fixedHeight={65} label="Add" textSize={52} on:click={AddName} /></div>
	{#if NameOwnerId}
		<div class="hint at centred" style="left: 402px; top: 617px">Name used by ID {NameOwnerId}</div>
	{:else if ExistingName}
		<div class="hint at centred" style="left: 402px; top: 617px">ID {CurrentId} already named "{ExistingName}" - Add will rename it</div>
	{/if}
</GDDialog>

<style>
	.at {
		position: absolute;
	}
	.centred {
		translate: -50% -50%;
	}
	.field {
		box-sizing: border-box;
		background: rgba(0, 0, 0, 0.43);
		border: 0;
		border-radius: 10px;
		color: #fff;
		font-family: Pusab, sans-serif;
		font-size: 28px;
		line-height: 2;
		text-align: center;
		padding: 0 12px;
	}
	.field::placeholder {
		color: #4a8cff;
		opacity: 1;
	}
	.field.number {
		font-size: 38px;
		padding: 0;
	}
	.list {
		box-sizing: border-box;
		background: rgba(0, 0, 0, 0.25);
		border-radius: 10px;
		padding: 11px;
		overflow-y: auto;
	}
	.empty {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		font-family: ChatFont, sans-serif;
		font-size: 19px;
		color: #c9a48f;
	}
	.row {
		position: relative;
		height: 50px;
		margin-bottom: 6px;
		background: rgba(0, 0, 0, 0.4);
		border-radius: 4px;
		display: flex;
		align-items: center;
	}
	.rowid {
		position: absolute;
		left: 65px;
	}
	.rowname {
		position: absolute;
		left: 113px;
	}
	.use,
	.remove,
	.pick {
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
	}
	.use {
		position: absolute;
		right: 62px;
		top: 7px;
	}
	.use img {
		height: 36px;
		display: block;
	}
	.remove {
		position: absolute;
		right: 16px;
	}
	.remove img {
		height: 36px;
		display: block;
	}
	.pick {
		translate: -50% -50%;
	}
	.pick img {
		height: 42px;
		display: block;
	}
	.pick img.plusimg {
		height: 44px;
	}
	.pick.flip img {
		transform: scaleX(-1);
	}
	.hint {
		font-family: ChatFont, sans-serif;
		font-size: 17px;
		color: #d4b8a6;
		white-space: nowrap;
	}
</style>
