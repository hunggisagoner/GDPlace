<!-- GD style "Setup ... Command" window, built from the description in triggerForms.ts -->
<script lang="ts">
	import { createEventDispatcher } from "svelte"
	import GDDialog from "./GDDialog.svelte"
	import GDText from "./GDText.svelte"
	import GDSlider from "./GDSlider.svelte"
	import GDStepper from "./GDStepper.svelte"
	import GDGroupId from "./GDGroupId.svelte"
	import GDCheckbox from "./GDCheckbox.svelte"
	import GDGreyButton from "./GDGreyButton.svelte"
	import GroupNamesDialog from "./GroupNamesDialog.svelte"
	import EasingDialog from "./EasingDialog.svelte"
	import { GroupNames } from "../editor/groupNames"
	import { TRIGGER_FORMS, EASING_NAMES, PULSE_LEGACY_TIMES, PULSE_LEGACY_COLOURS, type FormNumber } from "../editor/triggerForms"

	export let id = 0
	export let mode = 0
	export let speed = 0
	export let trig = ""
	export let freeGroup: () => number = () => 1
	export let groupUsage: () => Record<number, number> = () => ({})

	const dispatch = createEventDispatcher<{ change: { mode: number; speed: number; trig: string }; close: void }>()
	const Form = TRIGGER_FORMS[id]
	let NamesOpen = false
	let EasingOpen = false

	// what an empty slot stands for
	const Defaults: number[] = []
	for (const Field of Form.numbers ?? []) Defaults[Field.slot] = Field.def
	for (const Choice of Form.choices ?? []) Defaults[Choice.slot] = Choice.def ?? 0
	for (const Check of Form.checks ?? []) Defaults[Check.slot] = Check.def ?? 0
	if (id === 1006) {
		Defaults[0] = PULSE_LEGACY_TIMES[Math.floor(speed / 10) % 10]
		const Hex = PULSE_LEGACY_COLOURS[speed % 10]
		Defaults[3] = (Hex >> 16) & 255
		Defaults[4] = (Hex >> 8) & 255
		Defaults[5] = Hex & 255
	}
	if (Form.activation) Defaults[Form.activation[2]] = 1
	const Length = 1 + Math.max(0, ...Object.keys(Defaults).map(Number), ...(Form.ids ?? []).map((f) => f.slot), ...(Form.checks ?? []).map((f) => f.slot), ...(Form.activation ?? []), Form.easing ?? 0, Form.rate ?? 0)

	$: Stored = trig ? trig.split(",").map((x) => parseFloat(x)) : []
	// older scale triggers have one factor: it is used for both sides
	$: Values = Array.from({ length: Length }, (_, i) => (Number.isFinite(Stored[i]) ? Stored[i] : id === 2067 && i === 6 && Number.isFinite(Stored[0]) ? Stored[0] : Defaults[i] ?? 0))

	const Put = (Changes: Record<number, number>) => {
		const Next = Values.map((x, i) => Math.round((Changes[i] ?? x) * 100) / 100)
		trig = Next.join(",")
		dispatch("change", { mode, speed, trig })
	}
	const SetNumber = (Field: FormNumber, Raw: number) => Put({ [Field.slot]: Math.max(Field.min, Math.min(Field.max, Number.isFinite(Raw) ? Raw : Field.def)) })
	const SetTarget = (Group: number) => {
		mode = Group
		dispatch("change", { mode, speed, trig })
	}
	const SlideValue = (Field: FormNumber, Value: number) => {
		const Low = Field.slideMin ?? Field.min
		const High = Field.slideMax ?? Field.max
		return (Math.max(Low, Math.min(High, Value)) - Low) / (High - Low)
	}
	const Slide = (Field: FormNumber, Ratio: number) => {
		const Low = Field.slideMin ?? Field.min
		const Step = Field.step ?? 0.01
		SetNumber(Field, Math.round((Low + Ratio * ((Field.slideMax ?? Field.max) - Low)) / Step) * Step)
	}
	const SetActivation = (Slot: number, Enabled: boolean) => {
		const [Touch, Spawn] = Form.activation!
		const Changes: Record<number, number> = { [Slot]: Enabled ? 1 : 0 }
		// a trigger is either touched or spawned, never both
		if (Enabled && Slot === Touch) Changes[Spawn] = 0
		if (Enabled && Slot === Spawn) Changes[Touch] = 0
		Put(Changes)
	}
	$: HexColour = Form.colour ? "#" + Form.colour.map((Slot) => Math.max(0, Math.min(255, Values[Slot])).toString(16).padStart(2, "0")).join("") : "#ffffff"
	const SetColour = (Hex: string) => Put({ [Form.colour![0]]: parseInt(Hex.slice(1, 3), 16), [Form.colour![1]]: parseInt(Hex.slice(3, 5), 16), [Form.colour![2]]: parseInt(Hex.slice(5, 7), 16) })
	$: TargetLabel = id === 1006 ? (Values[6] ? "Channel ID" : "Group ID") : Form.target
	$: Active = Form.activation ? !!(Values[Form.activation[0]] || Values[Form.activation[1]]) : false

	const Rows = Math.ceil((Form.numbers?.length ?? 0) / 2)
	const Height = 120 + (Form.target || Form.ids ? 120 : 0) + (Form.choices?.length ?? 0) * 100 + Rows * 118 + (Form.easing !== undefined ? 92 : 0) + (Form.colour ? 90 : 0) + (Form.checks?.length ? 64 : 0) + (Form.activation ? 92 : 0)
</script>

<GDDialog title={Form.title} titleFont="white" width={940} height={Height} titleTop={28} helpLines={[[{ text: Form.help }]]} on:close={() => !EasingOpen && !NamesOpen && dispatch("close")}>
	<div class="body">
		{#if Form.target || Form.ids}
			<div class="row ids">
				{#if Form.target}<div class="column">
					<GDText font="gold" text={TargetLabel ?? ""} size={32} />
					<GDGroupId value={mode} {freeGroup} showFind={!(id === 1006 && Values[6])} on:change={(e) => SetTarget(e.detail)} on:find={() => (NamesOpen = true)} />
					{#if $GroupNames[mode] && !(id === 1006 && Values[6])}<div class="groupname">{$GroupNames[mode]}</div>{/if}
				</div>{/if}
				{#each Form.ids ?? [] as Extra}
					<div class="column">
						<GDText font="gold" text={Extra.label} size={32} />
						<GDGroupId value={Values[Extra.slot]} on:change={(e) => Put({ [Extra.slot]: e.detail })} />
					</div>
				{/each}
			</div>
		{/if}
		{#each Form.choices ?? [] as Choice}
			<div class="column">
				<GDText font="gold" text={Choice.label} size={28} />
				<div class="row tight">
					{#each Choice.names as Name, Index}
						<GDGreyButton label={Name} width={170} height={52} size={28} selected={Values[Choice.slot] === Index} on:click={() => Put({ [Choice.slot]: Index })} />
					{/each}
				</div>
			</div>
		{/each}
		{#if Form.numbers}
			<div class="grid">
				{#each Form.numbers as Field}
					<div class="column">
						<div class="row tight">
							<GDText font="gold" text={Field.label + ":"} size={30} />
							<input class="box" type="text" inputmode="decimal" aria-label={Field.label} value={Values[Field.slot]} on:change={(e) => SetNumber(Field, parseFloat(e.currentTarget.value.replace(",", ".")))} />
						</div>
						<div class="bar"><GDSlider height={20} value={SlideValue(Field, Values[Field.slot])} on:input={(e) => Slide(Field, e.detail)} /></div>
					</div>
				{/each}
			</div>
		{/if}
		{#if Form.easing !== undefined}
			<div class="row">
				<button class="gear wiggle_button" aria-label="Easing settings" on:click={() => (EasingOpen = true)}><img src="/ui/corner/settings.png" alt="" /></button>
				<GDText font="gold" text="Easing:" size={30} />
				<div class="easing">
					<GDStepper value={Values[Form.easing]} max={18} span={400} boxWidth={290} on:change={(e) => Put({ [Form.easing ?? 0]: e.detail })} />
					<div class="easename">{EASING_NAMES[Values[Form.easing]] ?? "None"}</div>
				</div>
			</div>
		{/if}
		{#if Form.colour}
			<div class="row">
				<GDText font="gold" text="Colour:" size={30} />
				<input class="colour" type="color" aria-label="Pulse colour" value={HexColour} on:input={(e) => SetColour(e.currentTarget.value)} />
			</div>
		{/if}
		{#if Form.checks}
			<div class="row">
				{#each Form.checks as Check}
					<GDCheckbox labelFont="white" size={24} label={Check.label} checked={!!Values[Check.slot]} on:toggle={(e) => Put({ [Check.slot]: e.detail ? 1 : 0 })} />
				{/each}
			</div>
		{/if}
		{#if Form.activation}
			<div class="row activation">
				<GDCheckbox labelFont="white" size={24} label={"Touch\nTrigger"} checked={!!Values[Form.activation[0]]} on:toggle={(e) => SetActivation(Form.activation?.[0] ?? 0, e.detail)} />
				<GDCheckbox labelFont="white" size={24} label={"Spawn\nTrigger"} checked={!!Values[Form.activation[1]]} on:toggle={(e) => SetActivation(Form.activation?.[1] ?? 0, e.detail)} />
				{#if Active}
					<GDCheckbox labelFont="white" size={24} label={"Multi\nTrigger"} checked={!!Values[Form.activation[2]]} on:toggle={(e) => Put({ [Form.activation?.[2] ?? 0]: e.detail ? 1 : 0 })} />
				{/if}
			</div>
		{/if}
	</div>
</GDDialog>

{#if EasingOpen}
	<EasingDialog easing={Values[Form.easing ?? 0]} rate={Values[Form.rate ?? 0]} duration={Values[Form.numbers?.find((f) => f.label === "Move Time")?.slot ?? 0]} on:easing={(e) => Put({ [Form.easing ?? 0]: e.detail })} on:rate={(e) => Put({ [Form.rate ?? 0]: e.detail })} on:duration={(e) => Put({ [Form.numbers?.find((f) => f.label === "Move Time")?.slot ?? 0]: e.detail })} on:close={() => (EasingOpen = false)} />
{/if}

{#if NamesOpen}
	<GroupNamesDialog selected={mode} {freeGroup} {groupUsage} on:use={(e) => { SetTarget(e.detail); NamesOpen = false }} on:close={() => (NamesOpen = false)} />
{/if}

<style>
	.body {
		position: absolute;
		left: 30px;
		right: 30px;
		top: 76px;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 16px;
	}
	.row {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 40px;
	}
	.row.ids {
		align-items: flex-start;
		gap: 90px;
	}
	.row.tight {
		gap: 14px;
	}
	.column {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 8px;
	}
	.grid {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 14px 60px;
	}
	.grid .column {
		width: 380px;
	}
	.bar {
		width: 340px;
	}
	.bar :global(.slider) {
		--slider-w: 100%;
		margin: 0;
	}
	.box {
		width: 130px;
		height: 56px;
		box-sizing: border-box;
		background: rgba(0, 0, 0, 0.43);
		border: 0;
		border-radius: 10px;
		color: #fff;
		font-family: Pusab, sans-serif;
		font-size: 28px;
		line-height: 2;
		text-align: center;
		padding: 0;
	}
	.gear {
		display: flex;
		padding: 0;
		margin-right: -26px;
		border: 0;
		background: none;
		cursor: pointer;
	}
	.gear img {
		width: 40px;
	}
	.easing {
		position: relative;
		padding: 0 24px;
	}
	.easing :global(input) {
		color: transparent;
	}
	.easename {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		pointer-events: none;
		color: #fff;
		font-family: Pusab, sans-serif;
		font-size: 24px;
	}
	.colour {
		width: 130px;
		height: 56px;
		padding: 4px;
		border: 0;
		border-radius: 10px;
		background: rgba(0, 0, 0, 0.43);
		cursor: pointer;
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
</style>
