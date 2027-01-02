<script lang="ts">
	// activity of one player, locked areas, backups, the admin log, reports and server numbers
	import { createEventDispatcher } from "svelte"
	import { api } from "../backend/init"
	import { areaPicker, editorView, refreshState, staffOpen, zones, type Zone } from "../backend/state"
	import { toast } from "../ui/notify"
	import { toastErrorTheme, toastSuccessTheme } from "../const"
	import GDText from "../ui/GDText.svelte"
	import GDButton from "../ui/GDButton.svelte"
	import GDGreyButton from "../ui/GDGreyButton.svelte"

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

	// ---- locked areas (painted grid cells) ----
	let zoneName = ""
	function paintZone() {
		const name = zoneName
		dispatch("jump") // close the menu so the level can be painted
		areaPicker.set({
			title: "Paint the locked area",
			done: (rects) => rects && change({ action: "zoneAdd", name, rects }, "", "Area locked"),
		})
	}
	// the rectangles of one painted area are listed as one
	$: areas = Object.values(
		$zones.reduce((all, z) => {
			;(all[z.grp ?? z.id] ??= { id: z.grp ?? z.id, name: z.name, parts: [] }).parts.push(z)
			return all
		}, {} as Record<number, { id: number; name: string; parts: Zone[] }>)
	)
	function showZone(parts: Zone[]) {
		const p = parts[0]
		editorView.mark?.(parts.map((z) => [z.x1, z.y1, z.x2, z.y2]))
		setTimeout(() => editorView.mark?.([]), 5000)
		jump(((p.x1 + p.x2) / 2) * 30, ((p.y1 + p.y2) / 2) * 30)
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
	function showReport(r: any) {
		if (r.rects) {
			editorView.mark?.(r.rects)
			setTimeout(() => editorView.mark?.([]), 5000)
		}
		jump(r.x, r.y)
	}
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
	let span: "day" | "week" = "day"
	async function loadStats(s = span) {
		try {
			const r = await api<any>("admin", { action: "stats", span: s })
			if (s === span) stats = r
		} catch (err) {
			failed(err)
		}
	}
	$: if (tool === "stats") loadStats(span)
	$: most = Math.max(1, ...(stats?.bars ?? []))
	$: unit = stats?.bars.length === 7 ? "d" : "h"
	$: top = Math.ceil(most / 4) * 4 // y axis: four whole-number steps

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
		<input class="gdbox" type="text" maxlength="40" placeholder="Name of the area" bind:value={zoneName} />
		<GDButton label="Paint the area" color="green" textSize={26} on:click={paintZone} />
		<div class="list">
			{#each areas as z (z.id)}
				<div class="row">
					<span class="text grow">{z.name}: {z.parts.reduce((n, p) => n + (p.x2 - p.x1) * (p.y2 - p.y1), 0)} cells</span>
					<GDButton label="Go" color="green" textSize={18} on:click={() => showZone(z.parts)} />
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
					<span class="text grow"><b>{r.username}</b>{#if r.target} reports <b>{r.target}</b>{/if} at {Math.floor(r.x / 30)}, {Math.floor(r.y / 30)} · {date(r.at)}<br />{r.text}</span>
					{#if r.target}<GDButton label="Profile" color="green" textSize={18} on:click={() => staffOpen.set(r.target)} />{/if}
					<GDButton label="Go" color="green" textSize={18} on:click={() => showReport(r)} />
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
			<div class="line">
				<GDGreyButton label="24 hours" width={130} height={44} size={20} selected={span === "day"} on:click={() => (span = "day")} />
				<GDGreyButton label="7 days" width={130} height={44} size={20} selected={span === "week"} on:click={() => (span = "week")} />
			</div>
			<div class="chart">
				<div class="title"><GDText font="gold" text={unit === "d" ? "Placed Per Day" : "Placed Per Hour"} size={22} /></div>
				<div class="axisname"><GDText font="gold" text="Blocks" size={15} /></div>
				<div class="plot">
					{#each [4, 3, 2, 1, 0] as t}
						<div class="tick" style="bottom: {t * 25}%"><span>{(top / 4) * t}</span></div>
					{/each}
					<div class="bars">
						{#each stats.bars as n, i}
							<div class="col" title="{stats.bars.length - 1 - i}{unit} ago: {n}">
								{#if n}
									<div class="bar" style="height: {(n / top) * 100}%; --hue: {n === most ? 120 : 30 + (n / most) * 45}">
										<div class="value"><GDText font="white" text={String(n)} size={15} /></div>
									</div>
								{/if}
								<span class="hour" class:odd={unit === "h" && (23 - i) % 2}>{stats.bars.length - 1 - i}</span>
							</div>
						{/each}
					</div>
				</div>
				<div class="axisfoot"><GDText font="gold" text={unit === "d" ? "Days Ago" : "Hours Ago"} size={18} /></div>
			</div>
			<GDText font="gold" text="Top builders" size={22} />
			<div class="list">
				{#each stats.top as p, i}
					<div class="row"><span class="text grow">{i + 1}. {p.username}</span><span class="text">{p.n}</span></div>
				{:else}
					<span class="text">Nothing placed yet</span>
				{/each}
			</div>
			<GDText font="gold" text="Online now" size={22} />
			<span class="text">{stats.onlineNames.join(", ") || "Nobody"}</span>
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
	.num { display: flex; flex-direction: column; align-items: center; gap: 4px; flex: 1 0 auto; min-width: 72px; max-width: 150px; }
	.num :global(*) { flex-wrap: nowrap; white-space: nowrap; }
	.gdbox { box-sizing: border-box; width: 100%; height: 46px; border: 0; border-radius: 12px; background: rgba(0, 0, 0, 0.43); color: #fff; font-family: chatFont, Pusab, sans-serif; font-size: 20px; text-align: center; outline: none; }
	.gdbox::placeholder { color: #f0c9a8; }
	.list { box-sizing: border-box; width: 100%; max-height: 260px; overflow-y: auto; display: flex; flex-direction: column; gap: 4px; padding: 6px; border-radius: 12px; background: rgba(0, 0, 0, 0.3); }
	.list.tall { max-height: 460px; }
	.row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 4px 8px; border-radius: 8px; background: rgba(0, 0, 0, 0.18); }
	.text { color: #fff; font: 17px chatFont, sans-serif; text-align: center; }
	/* GD level-stats chart: dark inset panel, dashed grid, outlined gradient bars */
	.chart { box-sizing: border-box; width: min(660px, 100vw); max-width: 100%; padding: 0 12px 6px; border: 4px solid #000; border-radius: 16px; background: #532d1c; box-shadow: 0 0 0 3px #c57a47; display: flex; flex-direction: column; }
	.title { align-self: center; padding: 6px 24px; border-radius: 0 0 10px 10px; background: #2e1810; }
	.axisname { align-self: flex-start; margin-top: -8px; }
	.plot { position: relative; height: clamp(90px, 27vh, 200px); margin: 16px 0 24px 40px; border-left: 3px solid #a8744a; border-bottom: 3px solid #a8744a; }
	.tick { position: absolute; left: 0; right: 0; border-top: 2px dashed rgba(190, 130, 80, 0.45); height: 0; }
	.tick span { position: absolute; right: 100%; top: -10px; margin-right: 8px; color: #ffc57a; font: 15px Arial, sans-serif; }
	.bars { position: absolute; inset: 0; display: flex; gap: 3px; padding: 0 3px; }
	.col { position: relative; flex: 1; min-width: 0; display: flex; align-items: flex-end; }
	.bar { position: relative; box-sizing: border-box; width: 100%; min-height: 8px; border: 3px solid #000; border-bottom: 0; border-radius: 3px 3px 0 0; background: linear-gradient(hsl(var(--hue), 100%, 68%), hsl(var(--hue), 100%, 50%) 30%, hsl(var(--hue), 90%, 45%)); }
	.value { position: absolute; bottom: 100%; left: 50%; transform: translateX(-50%); margin-bottom: 4px; }
	.hour { position: absolute; top: 100%; left: 50%; transform: translateX(-50%); margin-top: 7px; color: #ffc57a; font: 14px Arial, sans-serif; }
	.axisfoot { align-self: center; }
	@media (max-width: 900px) { .value { zoom: 0.8; } .hour.odd { display: none; } }
	.grow { flex: 1 1 200px; text-align: left; }
</style>
