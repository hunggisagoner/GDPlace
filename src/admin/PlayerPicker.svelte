<script lang="ts">
	// who an admin action is for: chosen players or everyone, optionally only accounts registered before a moment
	import { onMount } from "svelte"
	import { api } from "../backend/init"
	import GDText from "../ui/GDText.svelte"
	import GDGreyButton from "../ui/GDGreyButton.svelte"
	import GDButton from "../ui/GDButton.svelte"

	type Player = { username: string; createdAt: number; banned: number; admin: number; placeTimer: number | null; deleteTimer: number | null; turns: number }
	export type Event_ = { id: number; placeTimer: number | null; deleteTimer: number | null; until: number; createdBefore: number | null; players: number | null }

	export let events: Event_[] = []
	export let serverOffset = 0
	export let plans: any[] = []

	export let everyone = false
	export let chosen: string[] = []
	let cutoff: "any" | "now" | "date" = "any"
	let date = ""
	let query = ""
	let players: Player[] = []
	let more = false
	let total = 0
	let failed = ""
	let request = 0
	let timer: ReturnType<typeof setTimeout>

	export async function reload(append = false) {
		const mine = ++request
		try {
			const r = await api<any>("admin", { action: "players", q: query, offset: append ? players.length : 0 })
			if (mine !== request) return // a newer search has started
			players = append ? [...players, ...r.players] : r.players
			more = r.more
			total = r.total
			events = r.events
			plans = r.plans ?? []
			serverOffset = r.serverTime - Date.now()
			failed = ""
		} catch (err) {
			failed = err?.message ?? "error"
		}
	}
	const search = () => {
		clearTimeout(timer)
		timer = setTimeout(() => reload(), 300)
	}

	// null (with a reason) when the choice is not complete
	export function target(): { value: { everyone: boolean; names: string[]; before: number | null }; words: string } | { error: string } {
		if (!everyone && !chosen.length) return { error: "Choose at least one player" }
		let before: number | null = null
		if (cutoff === "now") before = Date.now() + serverOffset
		if (cutoff === "date") {
			before = new Date(date).getTime()
			if (!Number.isFinite(before)) return { error: "Pick the date and time" }
		}
		const who = everyone ? "everyone" : chosen.length === 1 ? chosen[0] : `${chosen.length} players`
		const when = cutoff === "now" ? " registered until now" : cutoff === "date" ? ` registered before ${new Date(before).toLocaleString()}` : ""
		return { value: { everyone, names: everyone ? [] : chosen, before }, words: who + when }
	}

	const toggle = (name: string) => (chosen = chosen.includes(name) ? chosen.filter((n) => n !== name) : [...chosen, name])
	const note = (p: Player) =>
		[p.turns ? `+${p.turns} turns` : "", p.placeTimer != null ? `place ${p.placeTimer}s` : "", p.deleteTimer != null ? `delete ${p.deleteTimer}s` : "", p.admin ? "admin" : "", p.banned ? "banned" : ""].filter(Boolean).join(", ")

	onMount(() => reload())
</script>

<div class="picker">
	<div class="line">
		<GDGreyButton label="Chosen" width={150} height={50} selected={!everyone} on:click={() => (everyone = false)} />
		<GDGreyButton label="Everyone" width={150} height={50} selected={everyone} on:click={() => (everyone = true)} />
	</div>

	<GDText font="gold" text="Registered" size={24} />
	<div class="line">
		<GDGreyButton label="Any time" width={130} height={46} size={20} selected={cutoff === "any"} on:click={() => (cutoff = "any")} />
		<GDGreyButton label="Until now" width={130} height={46} size={20} selected={cutoff === "now"} on:click={() => (cutoff = "now")} />
		<GDGreyButton label="Before date" width={130} height={46} size={20} selected={cutoff === "date"} on:click={() => (cutoff = "date")} />
	</div>
	{#if cutoff === "date"}
		<input class="gdbox date" type="datetime-local" bind:value={date} />
	{/if}

	<GDText font="gold" text={everyone ? `Players ${total}` : `Chosen ${chosen.length} of ${total}`} size={24} />
	<input class="gdbox" type="text" placeholder="Search a player" bind:value={query} on:input={search} />
	<div class="list">
		{#each players as p (p.username)}
			<button type="button" class="row" role={everyone ? undefined : "checkbox"} aria-checked={everyone ? undefined : chosen.includes(p.username)} disabled={everyone} on:click={() => toggle(p.username)}>
				{#if !everyone}<img draggable="false" alt="" src={chosen.includes(p.username) ? "/ui/CheckboxON.png" : "/ui/CheckboxOFF.png"} />{/if}
				<span class="name"><GDText font={p.admin ? "gold" : "white"} text={p.username} size={22} /></span>
				<span class="note">{note(p)}</span>
			</button>
		{:else}
			<span class="note">{failed ? `Could not load: ${failed}` : "No players"}</span>
		{/each}
		{#if more}
			<GDButton label="More" textSize={18} on:click={() => reload(true)} />
		{/if}
	</div>
</div>

<style>
	.picker { display: flex; flex-direction: column; align-items: center; gap: 8px; width: 100%; }
	.line { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
	.gdbox { box-sizing: border-box; width: 100%; height: 46px; border: 0; border-radius: 12px; background: rgba(0, 0, 0, 0.43); color: #fff; font-family: chatFont, Pusab, sans-serif; font-size: 20px; text-align: center; outline: none; }
	.gdbox.date { max-width: 300px; color-scheme: dark; }
	.gdbox::placeholder { color: #f0c9a8; }
	.list { box-sizing: border-box; width: 100%; max-height: 220px; overflow-y: auto; display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 6px; border-radius: 12px; background: rgba(0, 0, 0, 0.3); }
	.row { flex: none; display: flex; align-items: center; gap: 10px; width: 100%; padding: 4px 8px; border: 0; border-radius: 8px; background: rgba(0, 0, 0, 0.18); cursor: pointer; text-align: left; }
	.row:disabled { cursor: default; }
	.row img { width: 28px; height: 28px; object-fit: contain; flex: none; }
	.name { flex: 1 0 auto; white-space: nowrap; }
	.name :global(*) { white-space: nowrap; }
	.note { min-width: 0; color: #ffe3c8; font: 15px chatFont, sans-serif; text-align: right; }
</style>
