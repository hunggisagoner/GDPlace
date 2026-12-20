<script lang="ts">
	import { createEventDispatcher } from "svelte"

	export let Value = 0
	export let Decimals = 2
	export let Prefix = ""

	const dispatch = createEventDispatcher<{ commit: number }>()
	let Text = ""
	let Focused = false

	$: if (!Focused) Text = Prefix + Value.toFixed(Decimals)

	const Commit = () => {
		const Parsed = parseFloat(Text.replace(Prefix, "").replace(",", "."))
		Focused = false
		if (Number.isFinite(Parsed)) dispatch("commit", Parsed)
		Text = Prefix + Value.toFixed(Decimals)
	}

	const OnFocus = (Event_: FocusEvent) => {
		Focused = true
		Text = Text.replace(Prefix, "")
		;(Event_.currentTarget as HTMLInputElement).select()
	}
	const OnKeyDown = (Event_: KeyboardEvent) => {
		Event_.stopPropagation()
		if (Event_.key === "Enter") (Event_.currentTarget as HTMLInputElement).blur()
	}
</script>

<input
	class="number_field"
	type="text"
	inputmode="decimal"
	bind:value={Text}
	on:focus={OnFocus}
	on:blur={Commit}
	on:keydown={OnKeyDown}
/>

<style>
	.number_field {
		font-family: chatFont, Pusab, sans-serif;
		font-size: 20px;
		color: #fff;
		width: 84px;
		text-align: center;
		padding: 4px 8px;
		border: 0;
		border-radius: 10px;
		background: rgba(0, 0, 0, 0.4);
		outline: none;
		-webkit-text-stroke: 0;
		pointer-events: auto;
	}
	.number_field:focus {
		background: rgba(0, 0, 0, 0.65);
	}
</style>
