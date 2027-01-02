<script lang="ts">
	// activity of one player, locked areas, backups, the admin log, reports and server numbers
	import { createEventDispatcher } from "svelte"
	import { api } from "../backend/init"
	import { editorView, refreshState, zones } from "../backend/state"
	import { toast } from "../ui/notify"
	import { toastErrorTheme, toastSuccessTheme } from "../const"
	import GDText from "../ui/GDText.svelte"
	import GDButton from "../ui/GDButton.svelte"

	export let tool: "activity" | "zones" | "backups" | "log" | "reports" | "stats"
	export let player = "" // activity: whose

	const dispatch = createEventDispatcher<{ jump: void }>()
	const date = (t: number) => (t ? new Date(t).toLocaleString() : "never")
	const failed = (err: any) => toast.push(`Failed! (${err?.message ?? "error"})`, toastErrorTheme)

	// ---- activity ----
	let activity: any = null
	$: if (tool === "activity") loadActivity(player)
	async function loadActivity(name: string) {
		activity = null
		if (!name) return
		try {
			const r = await api<any>("admin", { action: "activity", username: name })
			if (name === player) activity = r
		} catch (err) {
			failed(err)
		}
	}
	const VERB: Record<string, string> = { place: "placed", delete: "deleted", recolor: "recoloured", transform: "edited" }
	function jump(x: number, y: number) {
		editorView.go?.(x, y)
		dispatch("jump")
	}

	// ---- locked areas (grid cells) ----
	let zoneName = ""
	let box = { x1: "", y1: "", x2: "", y2: "" }
	const fromScreen = () => {
		const v = editorView.cells?.()
		if (v) box = { x1: String(v.x1), y1: String(v.y1), x2: String(v.x2), y2: String(v.y2) }
	}
	async function change(body: any, question: string, done: string) {
		if (question && !(await toast.ask(question))) return
		try {
			const r = await api<any>("admin", body)
			toast.push(r?.count != null ? `${done} (${r.count})` : done, toastSuccessTheme)
			await refreshState()
			if (tool === "backups") await loadBackups()
		} catch (err) {
			failed(err)
		}
	}

	// ---- reports ----
	let reports: any[] = []
	async function loadReports() {
		try {
			reports = (await api<any>("admin", { action: "reports" })).reports
		} catch (err) {
			failed(err)
		}
	}
	$: if (tool === "reports") loadReports()
	async function closeReport(id: number) {
		try {
			await api("admin", { action: "reportDone", id })
			await loadReports()
		} catch (err) {
			failed(err)
		}
	}

	// ---- server numbers ----
	let stats: any = null
	async function loadStats() {
		try {
			stats = await api<any>("admin", { action: "stats" })
		} catch (err) {
			failed(err)
		}
	}
	$: if (tool === "stats") loadStats()
	$: most = Math.max(1, ...(stats?.perHour ?? []))

	// ---- backups ----
	let backups: any[] = []
	let backupName = ""
	async function loadBackups() {
		try {
			backups = (await api<any>("admin", { action: "backups" })).backups
		} catch (err) {
			failed(err)
		}
	}
	$: if (tool === "backups") loadBackups()

	// ---- admin log ----
	let log: any[] = []
	async function loadLog() {
		try {
			log = (await api<any>("admin", { action: "audit" })).log
		} catch (err) {
			failed(err)
		}
	}
	$: if (tool === "log") loadLog()
</script>

<div class="tools">
	{#if tool === "activity"}
		{#if !player}
			<span class="text">Tick one player to see what they did</span>
		{:else if activity}
			<span class="text">Placed {activity.placed} · Deleted {activity.deleted} · Edited {activity.edited}</span>
			<span class="text">Joined {date(activity.createdAt)} · Last action {date(activity.last)}</span>
			<div class="list">
				{#each activity.recent as r}
					<div class="row">
						<span class="text grow">{VERB[r.kind] ?? r.kind} at {Math.floor(r.x / 30)}, {Math.floor(r.y / 30)} · {date(r.at)}</span>
						<GDButton label="Go" color="green" textSize={18} on:click={() => jump(r.x, r.y)} />
					</div>
				{:else}
					<span class="text">Nothing yet</span>
				{/each}
			</div>
		{/if}
	{:else if tool === "zones"}
		<GDText font="gold" text="Lock an area" size={26} />
		<GDButton label="Use what is on screen" color="green" textSize={22} on:click={fromScreen} />
		<div class="line">
			{#each [["x1", "Left"], ["x2", "Right"], ["y1", "Bottom"], ["y2", "Top"]] as [key, label]}
				<label class="num">
					<GDText font="gold" text={label} size={20} />
					<input class="gdbox" type="number" bind:value={box[key]} />
				</label>
			{/each}
		</div>
		<input class="gdbox" type="text" maxlength="40" placeholder="Name of the area" bind:value={zoneName} />
		<GDButton label="Lock" color="green" textSize={26} on:click={() => change({ action: "zoneAdd", name: zoneName, ...box }, "", "Area locked")} />
		<div class="list">
			{#each $zones as z (z.id)}
				<div class="row">
					<span class="text grow">{z.name}: {z.x1}, {z.y1} to {z.x2}, {z.y2}</span>
					<GDButton label="Go" color="green" textSize={18} on:click={() => jump(((z.x1 + z.x2) / 2) * 30, ((z.y1 + z.y2) / 2) * 30)} />
					<GDButton label="Unlock" color="red" textSize={18} on:click={() => change({ action: "zoneRemove", id: z.id }, `Unlock ${z.name}?`, "Area unlocked")} />
				</div>
			{:else}
				<span class="text">No locked areas</span>
			{/each}
		</div>
	{:else if tool === "backups"}
		<input class="gdbox" type="text" maxlength="40" placeholder="Name of the backup" bind:value={backupName} />
		<GDButton label="Back up the level now" color="green" textSize={24} on:click={() => change({ action: "backup", name: backupName }, "", "Backup saved")} />
		<div class="list">
			{#each backups as b (b.id)}
				<div class="row">
					<span class="text grow">{b.name} · {b.count} objects · {date(b.at)} · {b.by}</span>
					<GDButton label="Restore" color="green" textSize={18} on:click={() => change({ action: "restore", id: b.id }, `Replace the whole level with "${b.name}"? The current level is backed up first.`, "Level restored")} />
					<GDButton label="Delete" color="red" textSize={18} on:click={() => change({ action: "backupDelete", id: b.id }, `Delete the backup "${b.name}"?`, "Backup deleted")} />
				</div>
			{:else}
				<span class="text">No backups yet</span>
			{/each}
		</div>
	{:else if tool === "reports"}
		<div class="list tall">
			{#each reports as r (r.id)}
				<div class="row">
					<span class="text grow"><b>{r.username}</b> at {Math.floor(r.x / 30)}, {Math.floor(r.y / 30)} · {date(r.at)}<br />{r.text}</span>
					<GDButton label="Go" color="green" textSize={18} on:click={() => jump(r.x, r.y)} />
					<GDButton label="Done" color="red" textSize={18} on:click={() => closeReport(r.id)} />
				</div>
			{:else}
				<span class="text">No open reports</span>
			{/each}
		</div>
	{:else if tool === "stats"}
		{#if stats}
			<div class="line">
				{#each [["Online", stats.online], ["Players", stats.players], ["New today", stats.newToday], ["Objects", stats.objects], ["Reports", stats.reports]] as [label, n]}
					<div class="num"><GDText font="gold" text={String(label)} size={20} /><GDText font="white" text={String(n)} size={34} /></div>
				{/each}
			</div>
			<GDText font="gold" text="Placed per hour, last 24 hours" size={22} />
			<div class="bars">
				{#each stats.perHour as n, i}
					<div class="bar" style="height: {Math.max((n / most) * 100, 2)}%" title="{23 - i}h ago: {n}"></div>
				{/each}
			</div>
			<span class="text">Busiest hour: {Math.max(0, ...stats.perHour)}</span>
		{/if}
	{:else}
		<div class="list tall">
			{#each log as l}
				<div class="row">
					<span class="text grow">{date(l.at)} · <b>{l.by}</b> · {l.action} · {l.detail}</span>
				</div>
			{:else}
				<span class="text">Nothing yet</span>
			{/each}
		</div>
	{/if}
</div>

<style>
	.tools { display: flex; flex-direction: column; align-items: center; gap: 10px; width: 100%; }
	.line { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; width: 100%; }
	.num { display: flex; flex-direction: column; align-items: center; gap: 4px; width: 110px; }
	.gdbox { box-sizing: border-box; width: 100%; height: 46px; border: 0; border-radius: 12px; background: rgba(0, 0, 0, 0.43); color: #fff; font-family: chatFont, Pusab, sans-serif; font-size: 20px; text-align: center; outline: none; }
	.gdbox::placeholder { color: #f0c9a8; }
	.list { box-sizing: border-box; width: 100%; max-height: 260px; overflow-y: auto; display: flex; flex-direction: column; gap: 4px; padding: 6px; border-radius: 12px; background: rgba(0, 0, 0, 0.3); }
	.list.tall { max-height: 460px; }
	.row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 4px 8px; border-radius: 8px; background: rgba(0, 0, 0, 0.18); }
	.text { color: #fff; font: 17px chatFont, sans-serif; text-align: center; }
	.bars { display: flex; align-items: flex-end; gap: 3px; width: 100%; height: 140px; padding: 8px; box-sizing: border-box; border-radius: 12px; background: rgba(0, 0, 0, 0.3); }
	.bar { flex: 1; border-radius: 3px 3px 0 0; background: #7ade2d; }
	.grow { flex: 1 1 200px; text-align: left; }
</style>
