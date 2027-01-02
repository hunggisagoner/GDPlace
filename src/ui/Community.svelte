<script lang="ts">
	// the chat button (chat, leaderboard, reporting) and the countdown of a running or coming event
	import { onDestroy } from "svelte"
	import { api } from "../backend/init"
	import { currentUserData } from "../backend/auth"
	import { editorView, liveEvent, editorState, areaPicker, reportFor } from "../backend/state"
	import { getUsernameBadge } from "../backend/database"
	import { nameCss, parseNameStyle } from "../utils/nameStyle"
	import { toast } from "./notify"
	import { toastErrorTheme, toastSuccessTheme } from "../const"
	import GDPanel from "./GDPanel.svelte"
	import GDText from "./GDText.svelte"
	import GDButton from "./GDButton.svelte"
	import GDGreyButton from "./GDGreyButton.svelte"
	import UserBadge from "./UserBadge.svelte"

	let open = false
	let tab: "chat" | "top" | "report" = "chat"
	$: signedIn = !!$currentUserData?.data
	$: staff = !!($currentUserData?.data?.admin || $currentUserData?.data?.moderator)
	const failed = (err: any) => toast.push(err?.message ?? "error", toastErrorTheme)

	// ---- chat: refreshed only while it is on screen ----
	let messages: any[] = []
	let text = ""
	let list: HTMLDivElement
	let sending = false
	async function loadChat() {
		try {
			const r = await api<{ messages: any[] }>("chat")
			const down = !list || list.scrollHeight - list.scrollTop - list.clientHeight < 40
			const fresh = r.messages.at(-1)?.id !== messages.at(-1)?.id
			messages = r.messages
			if (down && fresh) requestAnimationFrame(() => list && (list.scrollTop = list.scrollHeight))
		} catch {}
	}
	async function send() {
		if (!text.trim() || sending) return
		sending = true
		try {
			await api("chat", { text })
			text = ""
			await loadChat()
		} catch (err) {
			failed(err)
		}
		sending = false
	}
	async function remove(id: number) {
		try {
			await api("admin", { action: "chatDelete", id })
			await loadChat()
		} catch (err) {
			failed(err)
		}
	}
	let timer: ReturnType<typeof setInterval>
	$: {
		clearInterval(timer)
		if (open && tab === "chat") {
			loadChat()
			timer = setInterval(() => document.hidden || loadChat(), 4000)
		}
	}

	// ---- leaderboard ----
	const SPANS = [
		{ id: "day", label: "Today" },
		{ id: "week", label: "Week" },
		{ id: "all", label: "All time" },
	]
	let span = "day"
	let top: { username: string; n: number }[] = []
	$: if (open && tab === "top") loadTop(span)
	async function loadTop(s: string) {
		try {
			top = (await api<any>(`leaderboard?span=${s}`)).top
		} catch (err) {
			failed(err)
		}
	}

	// ---- report: a player, an area painted on the level, or both ----
	let what = ""
	let target = ""
	let spot: { x: number; y: number } | null = null // the reported block
	let rects: [number, number, number, number][] = []
	$: if ($reportFor) openReport($reportFor)
	function openReport(r: { username: string; x?: number; y?: number }) {
		target = r.username
		spot = r.x != null ? { x: r.x, y: r.y } : null
		rects = []
		tab = "report"
		open = true
		reportFor.set(null)
	}
	function pickArea() {
		open = false
		areaPicker.set({
			title: "Paint the area",
			done: (picked) => {
				if (picked) rects = picked
				open = true
			},
		})
	}
	const clearReport = () => {
		target = ""
		spot = null
		rects = []
	}
	async function sendReport() {
		if (!target && !rects.length) return toast.push("Paint an area first", toastErrorTheme)
		try {
			const at = rects.length ? { x: rects[0][0] * 30, y: rects[0][1] * 30 } : spot
			await api("report", { text: what, target, rects, ...at })
			what = ""
			clearReport()
			toast.push("Report sent", toastSuccessTheme)
		} catch (err) {
			failed(err)
		}
	}

	// editing switched off by an admin: say so, with the admin's notice
	$: paused = $editorState && $editorState.canEdit === false ? $editorState.notice || "Editing is paused" : ""

	// ---- event countdown ----
	let now = Date.now()
	const clock = setInterval(() => (now = Date.now()), 1000)
	onDestroy(() => {
		clearInterval(clock)
		clearInterval(timer)
	})
	const left = (ms: number) => {
		const s = Math.max(Math.ceil(ms / 1000), 0)
		const h = Math.floor(s / 3600)
		return `${h ? `${h}:` : ""}${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`
	}
	$: banner = (() => {
		const e = $liveEvent
		if (!e || e.endsAt <= now) return ""
		const what = [e.placeTimer != null ? `place ${e.placeTimer}s` : "", e.deleteTimer != null ? `delete ${e.deleteTimer}s` : ""].filter(Boolean).join(", ")
		return e.startsAt > now ? `Event in ${left(e.startsAt - now)}: ${what}` : `Event: ${what}, ${left(e.endsAt - now)} left`
	})()
</script>

{#if banner || paused}
	<div class="event_banner">
		{#if paused}<GDText font="gold" text={paused} size={18} />{/if}
		{#if banner}<GDText font="gold" text={banner} size={18} />{/if}
	</div>
{/if}

<button class="corner_btn right invis_button wiggle_button" style="--col: {staff ? 3 : 2}" aria-label="Chat and leaderboard" on:click={() => (open = true)}>
	<img draggable="false" src="/frames/GJ_GameSheet03/GJ_chatBtn_001.png" alt="" />
</button>

{#if open}
	<!-- svelte-ignore a11y-click-events-have-key-events -->
	<div class="overlay community" on:click|self={() => (open = false)}>
		<GDPanel variant="brown" fit={true} width="min(620px, 100%)">
			<div class="body">
				<div class="line">
					<GDGreyButton label="Chat" width={120} height={50} selected={tab === "chat"} on:click={() => (tab = "chat")} />
					<GDGreyButton label="Top" width={120} height={50} selected={tab === "top"} on:click={() => (tab = "top")} />
					<GDGreyButton label="Report" width={120} height={50} selected={tab === "report"} on:click={() => (tab = "report")} />
				</div>

				{#if tab === "chat"}
					<div class="list" bind:this={list}>
						{#each messages as m (m.id)}
							<div class="msg">
								<!-- svelte-ignore a11y-click-events-have-key-events -->
								<span class="who" style={nameCss(parseNameStyle(m.color))} title="Report" on:click={() => signedIn && m.username !== $currentUserData.data.username && openReport({ username: m.username })}>{#if m.badge}<UserBadge badge={m.badge} />{/if}{m.username}</span>
								<span class="said">{m.text}</span>
								{#if staff}<button type="button" class="del" aria-label="Remove message" on:click={() => remove(m.id)}>✕</button>{/if}
							</div>
						{:else}
							<span class="said">No messages yet</span>
						{/each}
					</div>
					{#if signedIn}
						<form class="send" on:submit|preventDefault={send}>
							<input class="gdbox" type="text" maxlength="200" placeholder="Say something" bind:value={text} />
							<GDButton label="Send" color="green" textSize={22} type="submit" />
						</form>
					{:else}
						<span class="said">Sign in to write</span>
					{/if}
				{:else if tab === "top"}
					<div class="line">
						{#each SPANS as s}
							<GDGreyButton label={s.label} width={110} height={44} size={20} selected={span === s.id} on:click={() => (span = s.id)} />
						{/each}
					</div>
					<div class="list">
						{#each top as p, i}
							<div class="rank">
								<GDText font="gold" text={`${i + 1}.`} size={22} />
								<!-- svelte-ignore a11y-click-events-have-key-events -->
								<span class="name" title="Report" on:click={() => signedIn && p.username !== $currentUserData.data.username && openReport({ username: p.username })}>{#await getUsernameBadge(p.username) then badge}{#if badge}<UserBadge {badge} />{/if}{/await}<GDText font="white" text={p.username} size={22} /></span>
								<GDText font="gold" text={String(p.n)} size={22} />
							</div>
						{:else}
							<span class="said">Nothing placed yet</span>
						{/each}
					</div>
				{:else if signedIn}
					{#if target}
						<div class="line">
							<GDText font="gold" text={`Reporting ${target}`} size={22} />
							<GDButton label="Remove" color="red" textSize={16} on:click={clearReport} />
						</div>
					{:else}
						<span class="said">Paint the area with the problem. To report a player, tap their name in the chat.</span>
					{/if}
					<GDButton label={rects.length ? "Area picked, change it" : "Pick area"} color="green" textSize={22} on:click={pickArea} />
					<input class="gdbox" type="text" maxlength="300" placeholder="What happened?" bind:value={what} />
					<GDButton label="Send report" color="green" textSize={24} on:click={sendReport} />
				{:else}
					<span class="said">Sign in to report</span>
				{/if}
			</div>
			<button slot="corner" class="close invis_button wiggle_button" aria-label="Close" on:click={() => (open = false)}>
				<img draggable="false" src="/ui/panel/GJ_closeBtn_001.png" alt="" />
			</button>
		</GDPanel>
	</div>
{/if}

<style>
	.event_banner { position: fixed; top: calc(90 * var(--u)); left: 50%; transform: translateX(-50%); z-index: 7; display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 2px 14px; border-radius: 10px; background: rgba(0, 0, 0, 0.55); pointer-events: none; white-space: nowrap; }
	.overlay { --ui-zoom: 0.75; position: fixed; inset: 0; box-sizing: border-box; z-index: 60; display: flex; align-items: center; justify-content: center; padding: 36px 12px 12px; background: rgba(0, 0, 0, 0.45); }
	.body { display: flex; flex-direction: column; align-items: center; gap: 12px; width: min(620px, 90vw); padding: 6px 4px 10px; box-sizing: border-box; }
	/* selected = green, as everywhere in the menus */
	.community :global(.grey.selected) { border-image-source: url(/ui/GreenButton.png); border-image-slice: 20 fill; }
	.line { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
	.list { box-sizing: border-box; width: 100%; height: min(360px, 45vh); overflow-y: auto; display: flex; flex-direction: column; gap: 4px; padding: 8px; border-radius: 12px; background: rgba(0, 0, 0, 0.35); }
	.who[title], .name[title] { cursor: pointer; }
	.msg { display: flex; align-items: baseline; gap: 8px; font: 19px chatFont, sans-serif; }
	.who { flex: none; font-family: Pusab, sans-serif; display: inline-flex; align-items: center; gap: 3px; color: #ffd84d; }
	.said { color: #fff; font: 19px chatFont, sans-serif; text-align: center; overflow-wrap: anywhere; }
	.msg .said { flex: 1; min-width: 0; text-align: left; }
	.del { border: 0; background: none; color: #ff8a8a; font-size: 18px; cursor: pointer; }
	.send { display: flex; gap: 8px; width: 100%; align-items: center; }
	.gdbox { box-sizing: border-box; flex: 1; width: 100%; min-width: 0; height: 48px; border: 0; border-radius: 12px; background: rgba(0, 0, 0, 0.43); color: #fff; font-family: chatFont, sans-serif; font-size: 20px; text-align: center; outline: none; }
	.gdbox::placeholder { color: #f0c9a8; }
	.send .gdbox { flex: 1; }
	.body > .gdbox { flex: none; }
	.rank { display: flex; align-items: center; gap: 10px; padding: 4px 10px; border-radius: 8px; background: rgba(0, 0, 0, 0.2); }
	.rank .name { flex: 1; display: flex; align-items: center; gap: 4px; }
	.close { --g: min(1dvh, 0.563vw); position: absolute; top: calc(var(--bw, 24px) * -0.8 - 4.9 * var(--g)); left: calc(var(--bw, 24px) * -0.8 - 4.75 * var(--g)); width: calc(9.5 * var(--g)); height: calc(9.8 * var(--g)); min-width: 30px; cursor: pointer; z-index: 3; }
	.close img { width: 100%; height: 100%; object-fit: contain; }
</style>
