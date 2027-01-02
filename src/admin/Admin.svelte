<script lang="ts">
    import { toast } from "../ui/notify"
    import { api } from "../backend/init"
    import { currentUserData } from "../backend/auth"
    import {
        editorState,
        streamLink,
        refreshState,
        adminSettings,
        levelSize,
        globalMessage,
    } from "../backend/state"
    import { toastErrorTheme, toastSuccessTheme } from "../const"
    import GDCheckbox from "../ui/GDCheckbox.svelte"
    import GDText from "../ui/GDText.svelte"
    import GDButton from "../ui/GDButton.svelte"
    import UserBadge from "../ui/UserBadge.svelte"
    import { getUsernameBadge, forgetUserLook } from "../backend/database"
    import GDPanel from "../ui/GDPanel.svelte"
    import GDDialog from "../ui/GDDialog.svelte"
    import GDSlider from "../ui/GDSlider.svelte"
    import GDGreyButton from "../ui/GDGreyButton.svelte"
    import ColourWheel from "../ui/ColourWheel.svelte"
    import PlayerPicker from "./PlayerPicker.svelte"
    import LevelTools from "./LevelTools.svelte"
    import { staffOpen } from "../backend/state"
    import { exportLevel } from "../editor/exportGmd"
    import { RefreshGroups } from "../editor/groupNames"
    import { levelStringFromFile, parseGroupNames, parseLevelString } from "../editor/importLevel"
    import objectList from "../objects.json"
    import {
        MAX_STOPS,
        defaultStyle,
        encodeNameStyle,
        nameCss,
        parseNameStyle,
        type NameStyle,
    } from "../utils/nameStyle"

    let open = false

    // the admin menu is a window of big buttons; each one opens its own popup
    const MENU = [
        { id: "players", label: "Players", icon: "GJ_profileButton_001" },
        { id: "events", label: "Events", icon: "GJ_bigStar_001" },
        { id: "timers", label: "Timers", icon: "GJ_timeIcon_001" },
        { id: "message", label: "Message", icon: "GJ_chatBtn_001" },
        { id: "stream", label: "Stream", icon: "gj_twitchIcon_001" },
        { id: "level", label: "Level", icon: "GJ_creatorBtn_001" },
        { id: "zones", label: "Lock areas", icon: "GJ_safeBtn_001" },
        { id: "backups", label: "Backups", icon: "GJ_manageBackupBtn_001" },
        { id: "log", label: "Log", icon: "GJ_listsBtn_001" },
        { id: "reports", label: "Reports", icon: "GJ_reportBtn_001" },
        { id: "stats", label: "Stats", icon: "GJ_statsBtn_001" },
    ]
    let tab = "" // "" = the menu itself
    // what to do with the chosen players
    const SUBS = [
        { id: "mod", label: "Moderate" },
        { id: "gifts", label: "Gifts" },
        { id: "look", label: "Look" },
        { id: "activity", label: "Activity" },
    ]
    let sub = "mod"
    // moderators only get what looks after players
    $: isAdmin = !!$currentUserData?.data?.admin
    $: isStaff = isAdmin || !!$currentUserData?.data?.moderator
    $: menu = isAdmin ? MENU : MENU.filter((m) => ["players", "reports", "stats"].includes(m.id))
    $: subs = isAdmin ? SUBS : SUBS.filter((t) => t.id === "mod" || t.id === "activity")
    // "Profile" on a block opens that player here
    $: if ($staffOpen && isStaff) openPlayer($staffOpen)
    function openPlayer(name: string) {
        staffOpen.set("")
        open = true
        tab = "players"
        everyone = false
        chosen = [name]
    }
    // events planned for later
    let eventStart = ""
    let eventDaily = false
    let plans = []
    const planStop = (id: number) => run({ action: "planStop", id }, "Remove this planned event?", "Removed")
    const planLine = (p) =>
        [p.placeTimer != null ? `place ${p.placeTimer}s` : "", p.deleteTimer != null ? `delete ${p.deleteTimer}s` : ""].filter(Boolean).join(", ") +
        `, ${p.daily ? "every day at " + new Date(p.startAt).toLocaleTimeString() : new Date(p.startAt).toLocaleString()}, ${p.minutes} min` +
        (p.players != null ? `, ${p.players} players` : "")
    function startEvent() {
        const startAt = eventStart ? new Date(eventStart).getTime() + serverOffset : 0
        forPlayers("event", { placeTimer: eventPlace, deleteTimer: eventDelete, minutes: eventMinutes, startAt, daily: eventDaily }, (who) => `${startAt || eventDaily ? "Plan" : "Start"} the event for ${who}?`, startAt || eventDaily ? "Event planned" : "Event started")
    }
    const BANS = [
        { minutes: "60", label: "1 hour" },
        { minutes: "1440", label: "1 day" },
        { minutes: "10080", label: "7 days" },
        { minutes: "0", label: "Forever" },
    ]
    let banMinutes = "1440"
    let banReason = ""
    let warnText = ""
    const HELP: Record<string, string[]> = {
        players: ["Tick players in the list, or pick Everyone, then choose what to do below. Owners, and yourself, are protected.", "Moderate: ban for a while with a reason, warn, hide from the live playtest, reset name colour and badge.", "Gifts: a turn places one object without waiting. Set timers with both boxes empty resets them.", "Look: badge and name colour. Activity: what one player did."],
        events: ["An event shortens the wait for a while, then ends by itself.", "Leave a timer empty to keep it as it is.", "Any time includes accounts created during the event."],
        timers: ["Seconds a player waits between two placements or deletions.", "Players with a personal timer ignore the place timer.", "Objects per chunk: most objects one 20x20 block area can hold. Empty = default."],
        message: ["The message is shown to everyone (max 300 characters).", "A planned message goes out at its time, when somebody is online.", "Reload after an update so everyone gets the latest version. Their camera, selected object and menu are kept."],
        level: ["The size is applied when you leave the field. Everyone's page reloads.", "Maintenance: turn Editing enabled off and write the notice players see.", "Objects outside a smaller area are kept but cannot be placed."],
        stream: ["Saved once it is a complete http:// or https:// link.", "Leave empty to remove it. It shows at the top of the editor for everyone."],
        zones: ["Only admins can place, delete or edit inside a locked area.", "Numbers are grid cells. Use what is on screen fills them in."],
        backups: ["The 10 newest backups are kept.", "Restore replaces the whole level and reloads everyone."],
        log: ["The last 100 admin actions."],
        reports: ["Sent by players from the chat window. Go takes you there, Done closes it."],
        stats: ["Online: players signed in with the page open in the last 2 minutes.", "Top builders count the blocks placed in the period shown."],
    }

    // the name colour type is picked with two arrows
    const TYPE_NAMES: Record<string, string> = { linear: "Linear", radial: "Radial", conic: "Sweep" }
    const stepType = (By: number) => {
        const Types = ["linear", "radial", "conic"] as const
        style.t = Types[(Types.indexOf(style.t) + By + Types.length) % Types.length]
    }
    let Picking = -1 // the gradient colour whose wheel is open

    // Gifts and Events act on the players chosen in the list
    let picker: PlayerPicker
    let events = []
    let serverOffset = 0
    let turns = "5"
    let groupPlace = ""
    let groupDelete = ""
    let eventPlace = ""
    let eventDelete = ""
    let eventMinutes = "60"
    const LENGTHS = [
        { minutes: "15", label: "15 min" },
        { minutes: "60", label: "1 hour" },
        { minutes: "360", label: "6 hours" },
        { minutes: "1440", label: "1 day" },
    ]
    async function run(body: any, question: string, done: string) {
        if (question && !(await toast.ask(question))) return
        try {
            const r = await api<any>("admin", body)
            toast.push(r?.count != null ? `${done} (${r.count})` : done, toastSuccessTheme)
            await picker?.reload()
            await refreshState()
        } catch (err) {
            toast.push(`Failed! (${err?.message ?? "error"})`, toastErrorTheme)
        }
    }
    // words(who) is the confirm question: "" = no need to ask
    function forPlayers(action: string, extra: object, words: (who: string) => string, done: string) {
        const t = picker.target()
        if ("error" in t) return toast.push(t.error, toastErrorTheme)
        return run({ action, target: t.value, ...extra }, words(t.words), done)
    }
    const stopEvent = (id: number) => run({ action: "eventStop", id }, "Stop this event now?", "Event stopped")
    const eventLine = (e) =>
        [e.placeTimer != null ? `place ${e.placeTimer}s` : "", e.deleteTimer != null ? `delete ${e.deleteTimer}s` : ""].filter(Boolean).join(", ") +
        `, ${e.players != null ? `${e.players} players` : e.createdBefore ? `registered before ${new Date(e.createdBefore).toLocaleDateString()}` : "everyone"}` +
        `, ${Math.max(Math.ceil((e.until - (Date.now() + serverOffset)) / 60000), 0)} min left`

    async function reloadEveryone() {
        if (await toast.ask("Reload the page for everyone online? Their position, selected object and menu are kept."))
            call({ action: "reloadAll" }, "Reload sent to everyone")
    }
    $: page = MENU.find((m) => m.id === tab)

    // --- messages planned ahead ---
    let planned: { id: number; text: string; at: number; daily: number }[] = []
    let sendAt = ""
    let sendDaily = false
    let clockOffset = 0 // server clock minus this computer's
    $: if (tab === "message") loadPlanned()
    async function loadPlanned() {
        try {
            const r = await api<any>("admin", { action: "notices" })
            planned = r.notices
            clockOffset = r.serverTime - Date.now()
        } catch (err) {
            toast.push(`Failed! (${err?.message ?? "error"})`, toastErrorTheme)
        }
    }
    async function planMessage() {
        if (!messageText.trim()) return toast.push("Write a message first", toastErrorTheme)
        if (!sendAt) return toast.push("Pick the time first", toastErrorTheme)
        await call({ action: "noticePlan", text: messageText, at: new Date(sendAt).getTime() + clockOffset, daily: sendDaily }, "Message planned")
        await loadPlanned()
    }
    // to the whole minute: the measured clock offset is a few ms off
    const plannedTime = (at: number) => new Date(Math.round((at - clockOffset) / 60000) * 60000)
    async function removePlanned(id: number) {
        await call({ action: "noticeRemove", id }, "Planned message removed")
        await loadPlanned()
    }

    // --- general settings (always loaded from the server when the panel opens) ---
    let placeTimer = ""
    let deleteTimer = ""
    let chunkLimit = ""
    let editingEnabled = true
    let notice = ""
    let stream = ""
    let levelWidth = ""
    let levelHeight = ""

    // --- per-user tools + global message (drafts, kept across page refreshes) ---
    // name colour / gradient being edited (see src/utils/nameStyle.ts)
    let style: NameStyle = defaultStyle()
    let userPlaceTimer = ""
    let userDeleteTimer = ""
    let messageText = ""

    const DRAFT_KEY = "gdplace_admin_draft"
    try {
        const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "{}")
        style = parseNameStyle(d.color) ?? defaultStyle()
        userPlaceTimer = d.userPlaceTimer ?? ""
        userDeleteTimer = d.userDeleteTimer ?? ""
        messageText = d.messageText ?? ""
    } catch {}
    function saveDraft(...v: string[]) {
        try {
            localStorage.setItem(
                DRAFT_KEY,
                JSON.stringify({
                    color: v[0],
                    userPlaceTimer: v[1],
                    userDeleteTimer: v[2],
                    messageText: v[3],
                })
            )
        } catch {}
    }
    $: colorRaw = encodeNameStyle(style)
    $: saveDraft(
        String(colorRaw ?? ""),
        String(userPlaceTimer ?? ""),
        String(userDeleteTimer ?? ""),
        String(messageText ?? "")
    )

    function syncFromServer() {
        const s = $editorState
        if (!s) return
        placeTimer = String(s.placeTimer)
        deleteTimer = String(s.deleteTimer)
        editingEnabled = s.canEdit
        notice = $adminSettings?.maintenanceText ?? ""
        stream = $streamLink || ""
        levelWidth = $levelSize ? String($levelSize.width) : ""
        levelHeight = $levelSize ? String($levelSize.height) : ""
        chunkLimit =
            $adminSettings?.chunkObjectLimit != null
                ? String($adminSettings.chunkObjectLimit)
                : ""
    }

    async function openPanel() {
        tab = ""
        open = true
        syncFromServer() // instant, from what the page already has
        await refreshState() // then the freshest values
        syncFromServer()
    }

    let exporting = false
    async function doExport(format: "gdlvl" | "gmd") {
        if (exporting) return
        exporting = true
        try {
            const n = await exportLevel(format)
            toast.push(`Exported ${n} objects to gdplace.${format}`, toastSuccessTheme)
        } catch (err) {
            toast.push(`Export failed! (${err?.message ?? "error"})`, toastErrorTheme)
        }
        exporting = false
    }

    // ---- level import (.gdlvl / .gmd) ----
    let importing = false
    let importProgress = ""
    let replaceLevel = false
    let importInput: HTMLInputElement
    const objectInfo = new Map<number, { tintable: boolean; solid: boolean }>(
        (objectList as any[]).map((o) => [o.id, { tintable: !!o.tintable, solid: !!o.solid }])
    )

    async function doImport(e: Event) {
        const input = e.currentTarget as HTMLInputElement
        const file = input.files?.[0]
        input.value = ""
        if (!file || importing) return
        importing = true
        try {
            if (file.size > 40_000_000) throw new Error("File is too big")
            const level = await levelStringFromFile(await file.text())
            const { texts, unknown, total } = parseLevelString(level, objectInfo)
            if (!texts.length) throw new Error(`No usable objects (${total} read, ${unknown} unknown)`)
            const warn = replaceLevel ? "\n\nThis REPLACES the whole current level. This cannot be undone." : ""
            if (!(await toast.ask(`Import ${texts.length} objects from ${file.name}?${unknown ? ` (${unknown} unknown objects are skipped)` : ""}${warn}`))) return
            let imported = 0
            let skipped = 0
            for (let i = 0; i < texts.length; i += 95) {
                importProgress = `${Math.min(i + 95, texts.length)} / ${texts.length}`
                const res = (await api("admin", {
                    action: "importLevel",
                    texts: texts.slice(i, i + 95),
                    clear: replaceLevel && i === 0,
                })) as { imported: number; skipped: number }
                imported += res.imported
                skipped += res.skipped
            }
            const names = parseGroupNames(level)
            if (Object.keys(names).length) {
                await api("admin", { action: "importGroupNames", names })
                await RefreshGroups(true)
            }
            await api("admin", { action: "reloadAll" }) // everybody loads the new level
            toast.push(
                `Imported ${imported} objects${skipped + unknown ? `, skipped ${skipped + unknown} (unknown or outside the build area)` : ""}`,
                toastSuccessTheme
            )
        } catch (err: any) {
            toast.push(`Import failed! (${err?.message ?? "error"})`, toastErrorTheme)
        }
        importing = false
        importProgress = ""
    }

    // badges an admin can give: the number is what the server stores (0 = none)
    const BADGES = [
        { n: 0, label: "None" },
        { n: 1, label: "Moderator" },
        { n: 2, label: "Elder Mod" },
        { n: 3, label: "Leaderboard Mod" },
        { n: 4, label: "Rate Advisor" },
    ]
    // Players and Name colour act on the players chosen in the list, too
    let chosen: string[] = []
    let everyone = false
    $: single = !everyone && chosen.length === 1 ? chosen[0] : ""
    let targetBadge = -1 // the badge of the one chosen player (-1 = unknown or several)
    $: readBadge(single)
    async function readBadge(who: string) {
        targetBadge = -1
        if (!who) return
        forgetUserLook(who)
        const n = await getUsernameBadge(who)
        if (who === single) targetBadge = n
    }
    async function giveBadge(bd: { n: number; label: string }) {
        await forPlayers("bulk", { todo: "badge", badge: bd.n }, (who) => (single ? "" : `Change the badge of ${who}?`), "Badge set")
        chosen.forEach(forgetUserLook)
        readBadge(single)
    }

    async function call(body: any, okMsg: string) {
        try {
            await api("admin", body)
            if (okMsg) toast.push(okMsg, toastSuccessTheme) // no popup when there is no message (the badge buttons)
            await refreshState()
        } catch (err) {
            toast.push(`Failed! (${err?.message ?? "error"})`, toastErrorTheme)
        }
    }

    // Every setting is applied to the server and to this page as soon as it is changed:
    // typing is debounced (600ms), toggles / Enter / leaving the field apply immediately.
    const timers: Record<string, any> = {}
    const positive = ["placeTimer", "deleteTimer", "chunkObjectLimit", "levelWidth", "levelHeight"]
    function apply(key: string, raw: any, immediate = false) {
        let value = raw == null ? "" : String(raw).trim()
        clearTimeout(timers[key])

        // A stream URL is saved as soon as it is a complete link (after a short pause in typing), or
        // when the field is left / Enter is pressed. A half typed link is never sent (no 400 flood) and
        // shows no error until the field is left.
        if (key === "streamLink" && value !== "") {
            try {
                const parsed = new URL(value)
                if (
                    !["https:", "http:"].includes(parsed.protocol) ||
                    !parsed.hostname ||
                    parsed.username ||
                    parsed.password ||
                    value.length > 300
                ) throw new Error("Use a valid http:// or https:// link (max 300 characters)")
                value = parsed.toString()
            } catch (err) {
                if (!immediate) return // still typing
                toast.push(
                    err?.message?.startsWith("Use a valid")
                        ? err.message
                        : "Enter a complete link beginning with https:// or http://",
                    toastErrorTheme
                )
                return
            }
        }
        if (positive.includes(key) && value !== "" && !(+value >= 0)) return
        const run = async () => {
            try {
                await api("admin", { action: "set", key, value })
                await refreshState()
                toast.push("Saved", toastSuccessTheme)
            } catch (err) {
                toast.push(`Failed! (${err?.message ?? "error"})`, toastErrorTheme)
            }
        }
        if (immediate) run()
        else timers[key] = setTimeout(run, key === "streamLink" ? 900 : 600)
    }

    // ---------- name colour / gradient editor ----------
    const PRESETS: { name: string; st: NameStyle }[] = [
        { name: "Rainbow", st: { ...defaultStyle(), t: "linear", a: 90, st: [["ff3b3b", 0], ["ffd93b", 20], ["4dff6a", 40], ["3bd9ff", 60], ["6a4dff", 80], ["ff3bd9", 100]].map(([c, p]) => ({ c: c as string, p: p as number })) } },
        { name: "Sunset", st: { ...defaultStyle(), a: 90, st: [{ c: "ff5f6d", p: 0 }, { c: "ffc371", p: 100 }] } },
        { name: "Ocean", st: { ...defaultStyle(), a: 135, st: [{ c: "00c6ff", p: 0 }, { c: "0072ff", p: 100 }] } },
        { name: "Gold", st: { ...defaultStyle(), a: 180, st: [{ c: "fff27a", p: 0 }, { c: "ffb300", p: 100 }] } },
        { name: "Spin", st: { ...defaultStyle(), t: "conic", a: 0, s: 90, st: [{ c: "ff3bd9", p: 0 }, { c: "3bd9ff", p: 50 }, { c: "ff3bd9", p: 100 }] } },
        { name: "Stripes", st: { ...defaultStyle(), a: 45, r: true, l: 20, st: [{ c: "ffffff", p: 0 }, { c: "ff4d6d", p: 100 }] } },
    ]
    const applyPreset = (p: { st: NameStyle }) => (style = { ...p.st, st: p.st.st.map((x) => ({ ...x })) })
    const clamp = (v: any, min: number, max: number) => Math.min(max, Math.max(min, Number.isFinite(+v) ? +v : min))
    function addStop() {
        if (style.st.length >= MAX_STOPS) return
        const last = style.st[style.st.length - 1]
        style.st = [...style.st, { c: last.c, p: Math.min(100, last.p + 10) }]
    }
    function removeStop(i: number) {
        if (style.st.length > 1) style.st = style.st.filter((_, k) => k !== i)
    }
    const reverseStops = () =>
        (style.st = style.st.map((x) => ({ c: x.c, p: 100 - x.p })).reverse())
    const evenStops = () => {
        const n = style.st.length
        style.st = style.st.map((x, i) => ({ c: x.c, p: n === 1 ? 0 : Math.round((i * 1000) / (n - 1)) / 10 }))
    }
    function setHex(i: number, v: string) {
        const h = v.trim().replace(/^#/, "").toLowerCase()
        if (/^[0-9a-f]{6}$/.test(h)) {
            style.st[i].c = h
            style = style
        }
    }
    async function loadCurrent() {
        if (!single) {
            toast.push("Choose one player first", toastErrorTheme)
            return
        }
        try {
            const r = await api<{ color: string | null }>(`color?u=${encodeURIComponent(single)}`)
            style = parseNameStyle(r.color) ?? defaultStyle()
            toast.push(r.color ? "Loaded the current colour" : "This player has no colour yet", toastSuccessTheme)
        } catch (err) {
            toast.push(`Failed! (${err?.message ?? "error"})`, toastErrorTheme)
        }
    }

    async function sendMessage() {
        if (!messageText.trim()) {
            toast.push("Write a message first", toastErrorTheme)
            return
        }
        await call({ action: "broadcast", text: messageText }, "Message sent to everyone")
    }
</script>

<svelte:window
    on:keydown={(e) => {
        // the menu window closes itself; Escape in a popup goes back to the menu
        if (e.key === "Escape" && open && tab && Picking < 0) tab = ""
    }}
/>

{#if isStaff}
    <div class="all">
        <button
            class="corner_btn right admin_button invis_button wiggle_button"
            style="--col: 2"
            aria-label="Admin panel"
            on:click={openPanel}
        >
            <img draggable="false" src="/ui/corner/admin.png" alt="" />
        </button>

        {#if open && !page}
            <GDDialog title="Admin" nested={false} width={1100} height={560} showOk={false} showInfo={false} closeButton={true} on:close={() => (open = false)}>
                <div class="menu_grid">
                    {#each menu as m}
                        <button type="button" class="tile invis_button wiggle_button" on:click={() => { everyone = false; tab = m.id }}>
                            <span class="tile_icon"><img draggable="false" src="/frames/GJ_GameSheet03/{m.icon}.png" alt="" /></span>
                            <GDText font="gold" text={m.label} size={m.label.length > 8 ? 26 : 32} />
                        </button>
                    {/each}
                </div>
            </GDDialog>
        {:else if open}
            <!-- svelte-ignore a11y-click-events-have-key-events -->
            <div class="overlay" on:click|self={() => (tab = "")}>
                <GDPanel variant="brown" fit={true} width="min(760px, 100%)">
                    <div class="admin_panel">
                        <button type="button" class="help_btn invis_button wiggle_button" aria-label="Help" on:click={() => toast.help(HELP[tab].map((Line) => [{ text: Line }]), page.label)}>
                            <img draggable="false" src="/editor/btn/GJ_infoIcon_001.png" alt="" />
                        </button>
                        <div class="title">
                            <GDText font="gold" text={page.label} size={36} />
                        </div>

                        {#if tab === "timers"}
                            <label class="field">
                                <GDText font="gold" text="Place timer" size={26} />
                                <input class="gdbox" type="number" min="1" bind:value={placeTimer} on:input={(e) => apply("placeTimer", e.currentTarget.value)} on:change={(e) => apply("placeTimer", e.currentTarget.value, true)} />
                            </label>
                            <label class="field">
                                <GDText font="gold" text="Delete timer" size={26} />
                                <input class="gdbox" type="number" min="1" bind:value={deleteTimer} on:input={(e) => apply("deleteTimer", e.currentTarget.value)} on:change={(e) => apply("deleteTimer", e.currentTarget.value, true)} />
                            </label>
                            <label class="field">
                                <GDText font="gold" text="Objects per chunk" size={26} />
                                <input class="gdbox" type="number" min="1" placeholder="Default" bind:value={chunkLimit} on:input={(e) => apply("chunkObjectLimit", e.currentTarget.value)} on:change={(e) => apply("chunkObjectLimit", e.currentTarget.value, true)} />
                            </label>
                        {/if}

                        {#if tab === "level"}
                            <label class="field">
                                <GDText font="gold" text="Width (grid cells)" size={26} />
                                <input class="gdbox" type="number" min="10" max="20000" bind:value={levelWidth} on:change={(e) => apply("levelWidth", e.currentTarget.value, true)} />
                            </label>
                            <label class="field">
                                <GDText font="gold" text="Height (grid cells)" size={26} />
                                <input class="gdbox" type="number" min="10" max="2000" bind:value={levelHeight} on:change={(e) => apply("levelHeight", e.currentTarget.value, true)} />
                            </label>
                            <div class="check">
                                <GDCheckbox labelFont="white" label="Editing enabled" checked={editingEnabled} on:toggle={(e) => { editingEnabled = e.detail; apply("canEdit", e.detail ? "1" : "0", true) }} />
                            </div>
                            <label class="field wide">
                                <GDText font="gold" text="Maintenance notice" size={24} />
                                <input class="gdbox" type="text" maxlength="120" placeholder="Shown while editing is off" bind:value={notice} on:change={(e) => apply("maintenanceText", e.currentTarget.value, true)} />
                            </label>
                            <div class="btns">
                                <GDButton label={exporting ? "Exporting..." : "Export .gdlvl"} color="green" textSize={24} disabled={exporting} on:click={() => doExport("gdlvl")} />
                                <GDButton label={exporting ? "Exporting..." : "Export .gmd"} color="green" textSize={24} disabled={exporting} on:click={() => doExport("gmd")} />
                            </div>
                            <div class="btns">
                                <GDButton label={importing ? `Importing ${importProgress}` : "Import .gdlvl / .gmd"} color="green" textSize={24} disabled={importing} on:click={() => importInput.click()} />
                                <input
                                                            bind:this={importInput}
                                                            type="file"
                                                            accept=".gdlvl,.gmd,.txt"
                                                            style="display:none"
                                                            on:change={doImport}
                                                        />
                            </div>
                            <div class="check">
                                <GDCheckbox labelFont="white" label="Replace the current level" checked={replaceLevel} on:toggle={(e) => (replaceLevel = e.detail)} />
                            </div>
                        {/if}

                        {#if tab === "stream"}
                            <label class="field wide">
                                <GDText font="gold" text="Stream link" size={26} />
                                <input class="gdbox" type="url" maxlength="300" inputmode="url" autocomplete="url" placeholder="https://example.com/stream" bind:value={stream} on:input={(e) => apply("streamLink", e.currentTarget.value)} on:change={(e) => apply("streamLink", e.currentTarget.value, true)} />
                            </label>
                            <div class="btns">
                                <GDButton label="Save" color="green" textSize={30} fixedWidth={170} on:click={() => apply("streamLink", stream, true)} />
                                <GDButton label="Remove" color="red" textSize={30} fixedWidth={170} on:click={() => { stream = ""; apply("streamLink", "", true) }} />
                            </div>
                        {/if}

                        {#if tab === "message"}
                            <label class="field wide">
                                <GDText font="gold" text="Message to everyone" size={26} />
                                <textarea class="gdbox area" rows="4" maxlength="300" placeholder="Type a message..." bind:value={messageText} />
                            </label>
                            {#if $globalMessage}
                                <div class="field wide"><GDText font="chat" text={`Active now: ${$globalMessage.text}`} size={20} color="#9fe870" maxWidth={520} /></div>
                            {/if}
                            <div class="btns">
                                <GDButton label="Send" color="green" textSize={30} fixedWidth={170} on:click={sendMessage} />
                                <GDButton label="Clear" color="red" textSize={30} fixedWidth={170} on:click={() => call({ action: "clearBroadcast" }, "Message cleared")} />
                            </div>
                            <label class="field wide">
                                <GDText font="gold" text="Send later at" size={24} />
                                <input class="gdbox date" type="datetime-local" bind:value={sendAt} />
                            </label>
                            <div class="check">
                                <GDCheckbox labelFont="white" label="Repeat every day" checked={sendDaily} on:toggle={(e) => (sendDaily = e.detail)} />
                            </div>
                            <div class="btns">
                                <GDButton label="Plan message" color="green" textSize={24} on:click={planMessage} />
                            </div>
                            {#if planned.length}
                                <div class="field wide">
                                    <GDText font="gold" text="Planned messages" size={26} />
                                    {#each planned as p (p.id)}
                                        <div class="event_row">
                                            <span class="event_text">{p.daily ? "every day at " + plannedTime(p.at).toLocaleTimeString() : plannedTime(p.at).toLocaleString()}: {p.text}</span>
                                            <GDButton label="Remove" color="red" textSize={18} on:click={() => removePlanned(p.id)} />
                                        </div>
                                    {/each}
                                </div>
                            {/if}
                            <div class="btns">
                                <GDButton label="Reload everyone's page" color="green" textSize={24}  on:click={reloadEveryone} />
                            </div>
                        {/if}

                        {#if tab === "events" || tab === "players"}
                            {#key tab}
                                <PlayerPicker bind:this={picker} bind:events bind:plans bind:serverOffset bind:chosen bind:everyone />
                            {/key}
                        {/if}

                        {#if tab === "players"}
                            <div class="btns subs">
                                {#each subs as t}
                                    <GDGreyButton label={t.label} width={130} height={52} size={22} selected={sub === t.id} on:click={() => (sub = t.id)} />
                                {/each}
                            </div>
                        {/if}

                        {#if tab === "players" && sub === "gifts"}
                            <label class="field">
                                <GDText font="gold" text="Place turns" size={26} />
                                <input class="gdbox" type="number" min="1" max="1000" bind:value={turns} />
                            </label>
                            <div class="btns">
                                <GDButton label="Give turns" color="green" textSize={24} on:click={() => forPlayers("grant", { turns }, (who) => `Give ${turns} turns to ${who}?`, "Turns given")} />
                                <GDButton label="Take back" color="red" textSize={24} on:click={() => forPlayers("revoke", {}, (who) => `Take the unused turns back from ${who}?`, "Turns taken back")} />
                            </div>
                            <label class="field">
                                <GDText font="gold" text="Place timer" size={26} />
                                <input class="gdbox" type="number" min="0" placeholder="Default" bind:value={groupPlace} />
                            </label>
                            <label class="field">
                                <GDText font="gold" text="Delete timer" size={26} />
                                <input class="gdbox" type="number" min="1" placeholder="Default" bind:value={groupDelete} />
                            </label>
                            <div class="btns">
                                <GDButton label="Set timers" color="green" textSize={24} on:click={() => forPlayers("groupTimer", { placeTimer: groupPlace, deleteTimer: groupDelete }, (who) => `Change the timers of ${who}?`, "Timers set")} />
                                <GDButton label="Reset timers" color="red" textSize={24} on:click={() => forPlayers("groupTimer", { placeTimer: "", deleteTimer: "" }, (who) => `Reset the timers of ${who}?`, "Timers reset")} />
                            </div>
                        {/if}

                        {#if tab === "events"}
                            <label class="field">
                                <GDText font="gold" text="Place timer" size={26} />
                                <input class="gdbox" type="number" min="1" placeholder="No change" bind:value={eventPlace} />
                            </label>
                            <label class="field">
                                <GDText font="gold" text="Delete timer" size={26} />
                                <input class="gdbox" type="number" min="1" placeholder="No change" bind:value={eventDelete} />
                            </label>
                            <label class="field wide">
                                <GDText font="gold" text="Minutes" size={26} />
                                <input class="gdbox short" type="number" min="1" max="10080" bind:value={eventMinutes} />
                            </label>
                            <div class="btns">
                                {#each LENGTHS as l}
                                    <GDGreyButton label={l.label} width={100} height={46} size={20} selected={String(eventMinutes) === l.minutes} on:click={() => (eventMinutes = l.minutes)} />
                                {/each}
                            </div>
                            <label class="field wide">
                                <GDText font="gold" text="Start at (empty = now)" size={24} />
                                <input class="gdbox date" type="datetime-local" bind:value={eventStart} />
                            </label>
                            <div class="check">
                                <GDCheckbox labelFont="white" label="Repeat every day" checked={eventDaily} on:toggle={(e) => (eventDaily = e.detail)} />
                            </div>
                            <div class="btns">
                                <GDButton label={eventStart || eventDaily ? "Plan event" : "Start event"} color="green" textSize={26} on:click={startEvent} />
                            </div>
                            <div class="field wide">
                                <GDText font="gold" text="Running events" size={26} />
                                {#each events as e (e.id)}
                                    <div class="event_row">
                                        <span class="event_text">{eventLine(e)}</span>
                                        <GDButton label="Stop" color="red" textSize={18} on:click={() => stopEvent(e.id)} />
                                    </div>
                                {:else}
                                    <span class="event_text">None</span>
                                {/each}
                            </div>
                            <div class="field wide">
                                <GDText font="gold" text="Planned events" size={26} />
                                {#each plans as p (p.id)}
                                    <div class="event_row">
                                        <span class="event_text">{planLine(p)}</span>
                                        <GDButton label="Remove" color="red" textSize={18} on:click={() => planStop(p.id)} />
                                    </div>
                                {:else}
                                    <span class="event_text">None</span>
                                {/each}
                            </div>
                        {/if}

                        {#if tab === "players" && sub === "mod"}
                            <div class="field wide">
                                <GDText font="gold" text="Ban" size={26} />
                                <div class="btns">
                                    {#each BANS as l}
                                        <GDGreyButton label={l.label} width={100} height={46} size={20} selected={banMinutes === l.minutes} on:click={() => (banMinutes = l.minutes)} />
                                    {/each}
                                </div>
                                <input class="gdbox" type="text" maxlength="300" placeholder="Reason (shown to them)" bind:value={banReason} />
                            </div>
                            <div class="btns">
                                <GDButton label="Ban" color="red" textSize={24} fixedWidth={220} on:click={() => forPlayers("bulk", { todo: "ban", minutes: banMinutes, text: banReason }, (who) => `Ban ${who}?`, "Banned")} />
                                <GDButton label="Unban" color="green" textSize={24} fixedWidth={220} on:click={() => forPlayers("bulk", { todo: "unban" }, (who) => `Unban ${who}?`, "Unbanned")} />
                            </div>
                            {#if isAdmin}
                            <div class="btns">
                                <GDButton label="Make admin" color="green" textSize={24} fixedWidth={220} on:click={() => forPlayers("bulk", { todo: "makeAdmin" }, (who) => `Give admin rights to ${who}?`, "Admin added")} />
                                <GDButton label="Remove admin" color="red" textSize={24} fixedWidth={220} on:click={() => forPlayers("bulk", { todo: "removeAdmin" }, (who) => `Remove admin rights from ${who}?`, "Admin removed")} />
                            </div>
                            <div class="btns">
                                <GDButton label="Make moderator" color="green" textSize={24} fixedWidth={220} on:click={() => forPlayers("bulk", { todo: "makeMod" }, (who) => `Make ${who} a moderator?`, "Moderator added")} />
                                <GDButton label="Remove moderator" color="red" textSize={22} fixedWidth={220} on:click={() => forPlayers("bulk", { todo: "removeMod" }, (who) => `Remove ${who} as moderator?`, "Moderator removed")} />
                            </div>
                            {/if}
                            <div class="btns">
                                <GDButton label="Mute chat" color="red" textSize={22} on:click={() => forPlayers("bulk", { todo: "mute" }, (who) => `Stop ${who} from using the chat?`, "Muted")} />
                                <GDButton label="Unmute chat" color="green" textSize={22} on:click={() => forPlayers("bulk", { todo: "unmute" }, () => "", "Unmuted")} />
                            </div>
                            <div class="field wide">
                                <GDText font="gold" text="Warning" size={26} />
                                <input class="gdbox" type="text" maxlength="300" placeholder="Only they see it" bind:value={warnText} />
                                <div class="btns">
                                    <GDButton label="Send warning" color="green" textSize={24} on:click={() => forPlayers("bulk", { todo: "warn", text: warnText }, (who) => `Send this warning to ${who}?`, "Warning sent")} />
                                </div>
                            </div>
                            <div class="btns">
                                <GDButton label="Hide in playtest" color="red" textSize={22} on:click={() => forPlayers("bulk", { todo: "hide" }, (who) => `Hide ${who} from other players in playtest?`, "Hidden")} />
                                <GDButton label="Show in playtest" color="green" textSize={22} on:click={() => forPlayers("bulk", { todo: "show" }, () => "", "Shown again")} />
                                {#if isAdmin}<GDButton label="Reset look" color="red" textSize={22} on:click={() => forPlayers("bulk", { todo: "reset" }, (who) => `Remove the name colour and badge of ${who}?`, "Look reset")} />{/if}
                            </div>
                        {/if}

                        {#if tab === "players" && sub === "look"}
                            <div class="field wide">
                                <GDText font="gold" text="Badge" size={26} />
                                <div class="btns">
                                    {#each BADGES as bd}
                                        <button type="button" class="badge_btn wiggle_button" class:active={targetBadge === bd.n} aria-pressed={targetBadge === bd.n} on:click={() => giveBadge(bd)}>
                                            {#if bd.n}<UserBadge badge={bd.n} size={1.6} />{/if}<GDText font="white" text={bd.label} size={20} />
                                        </button>
                                    {/each}
                                </div>
                            </div>
                        {/if}

                        {#if tab === "players" && sub === "look"}
                            <div class="preview_box">
                                <span class="preview_name" style={nameCss(style)}>{single || "Preview"}</span>
                            </div>
                            <div class="btns">
                                {#each PRESETS as p}
                                    <GDButton label={p.name} color="green" textSize={22} on:click={() => applyPreset(p)} />
                                {/each}
                            </div>
                            <div class="field wide">
                                <GDText font="gold" text="Gradient type" size={26} />
                                <div class="stepper">
                                    <button type="button" class="invis_button wiggle_button" aria-label="Previous type" on:click={() => stepType(-1)}><img draggable="false" src="/editor/btn/edit_leftBtn_001.png" alt="" /></button>
                                    <span class="step_value"><GDText font="white" text={TYPE_NAMES[style.t]} size={30} /></span>
                                    <button type="button" class="invis_button wiggle_button flip" aria-label="Next type" on:click={() => stepType(1)}><img draggable="false" src="/editor/btn/edit_leftBtn_001.png" alt="" /></button>
                                </div>
                            </div>
                            {#if style.t !== "radial"}
                            <div class="field wide">
                                <GDText font="gold" text={`Rotation: ${Math.round(style.a)}`} size={26} />
                                <div class="slide"><GDSlider height={26} value={((style.a % 360) + 360) % 360 / 360} on:input={(e) => (style.a = Math.round(e.detail * 359))} /></div>
                            </div>
                            <div class="btns">
                                {#each [0, 45, 90, 135, 180, 225, 270, 315] as a}
                                    <GDGreyButton label={String(a)} width={64} height={46} size={20} selected={Math.round(style.a) % 360 === a} on:click={() => (style.a = a)} />
                                {/each}
                            </div>
                            <div class="field wide">
                                <GDText font="gold" text={`Spin: ${style.s === 0 ? "off" : style.s}`} size={26} />
                                <div class="slide"><GDSlider height={26} value={(style.s + 360) / 720} on:input={(e) => (style.s = Math.round((e.detail * 720 - 360) / 5) * 5)} /></div>
                            </div>
                            {/if}
                            {#if style.t !== "linear"}
                            <div class="field wide">
                                <GDText font="gold" text={`Centre X: ${Math.round(style.x)}%`} size={26} />
                                <div class="slide"><GDSlider height={26} value={style.x / 100} on:input={(e) => (style.x = Math.round(e.detail * 100))} /></div>
                            </div>
                            <div class="field wide">
                                <GDText font="gold" text={`Centre Y: ${Math.round(style.y)}%`} size={26} />
                                <div class="slide"><GDSlider height={26} value={style.y / 100} on:input={(e) => (style.y = Math.round(e.detail * 100))} /></div>
                            </div>
                            {/if}
                            <div class="check">
                                <GDCheckbox labelFont="white" label="Repeat the gradient" checked={style.r} on:toggle={(e) => (style.r = e.detail)} />
                            </div>
                            {#if style.r}
                            <div class="field wide">
                                <GDText font="gold" text={`Repeat length: ${Math.round(style.l)}%`} size={26} />
                                <div class="slide"><GDSlider height={26} value={(style.l - 2) / 198} on:input={(e) => (style.l = Math.round(2 + e.detail * 198))} /></div>
                            </div>
                            {/if}
                            <div class="field wide">
                                <GDText font="gold" text={`Colours ${style.st.length}/${MAX_STOPS}`} size={26} />
                                {#each style.st as stop, i}
                                    <div class="stop_row">
                                        <button type="button" class="swatch wiggle_button" aria-label="Pick colour" style="background: #{stop.c}" on:click={() => (Picking = i)}></button>
                                        <input class="gdbox hex" type="text" maxlength="7" value={stop.c} on:change={(e) => { setHex(i, e.currentTarget.value); e.currentTarget.value = style.st[i].c }} />
                                        {#if style.st.length > 1}
                                            <div class="stop_slider"><GDSlider height={22} value={stop.p / 100} on:input={(e) => { stop.p = Math.round(e.detail * 200) / 2; style = style }} /></div>
                                            <span class="pct"><GDText font="white" text={`${stop.p}%`} size={20} /></span>
                                            <button type="button" class="trash invis_button wiggle_button" aria-label="Remove colour" on:click={() => removeStop(i)}><img draggable="false" src="/frames/GJ_GameSheet03/GJ_trashBtn_001.png" alt="" /></button>
                                        {/if}
                                    </div>
                                {/each}
                            </div>
                            <div class="btns">
                                <GDButton label="Add colour" color="green" textSize={22}  on:click={addStop} />
                                <GDButton label="Reverse" color="green" textSize={22}  on:click={reverseStops} />
                                <GDButton label="Space evenly" color="green" textSize={22}  on:click={evenStops} />
                            </div>
                            <div class="btns">
                                <GDButton label="Set colour" color="green" textSize={24}  on:click={() => forPlayers("bulk", { todo: "color", color: colorRaw }, (who) => `Set this name colour for ${who}?`, "Colour set")} />
                                <GDButton label="Load current" color="green" textSize={24}  on:click={loadCurrent} />
                                <GDButton label="Reset colour" color="red" textSize={24}  on:click={() => forPlayers("bulk", { todo: "color", color: "" }, (who) => `Reset the name colour of ${who}?`, "Colour reset")} />
                            </div>
                        {/if}

                        {#if tab === "players" && sub === "activity"}
                            <LevelTools tool="activity" player={single} on:jump={() => (open = false)} />
                        {/if}
                        {#if tab === "zones" || tab === "backups" || tab === "log" || tab === "reports" || tab === "stats"}
                            {#key tab}
                                <LevelTools tool={tab} on:jump={() => (open = false)} />
                            {/key}
                        {/if}

                    </div>
                    <button slot="corner" class="gd_close invis_button wiggle_button" aria-label="Back to the admin menu" on:click={() => (tab = "")}>
                        <img draggable="false" src="/ui/panel/GJ_closeBtn_001.png" alt="" />
                    </button>
                </GDPanel>
            </div>
            {#if Picking >= 0 && style.st[Picking]}
                <GDDialog title="Select Color" width={520} height={520} showInfo={false} on:close={() => (Picking = -1)}>
                    <div class="wheel"><ColourWheel hex={style.st[Picking].c} on:colour={(e) => setHex(Picking, e.detail)} /></div>
                </GDDialog>
            {/if}
        {/if}
    </div>
{/if}

<style>
    /* same layout rules as the Settings button/panel so the two match */
    .all {
        position: absolute;
        width: 100%;
        height: 100vh;
        height: 100dvh;
        pointer-events: none;
        /* no z-index here on purpose: the button and the panel overlay set their own, so the
           button can drop behind the editor UI on phones without dragging the panel with it */
    }
    .all * {
        pointer-events: auto;
    }

    /* position, size and image come from the shared .corner_btn rules (global.css) */
    /* phone layout (same query as mobileScreenQuery in Editor.svelte): sit BEHIND the editor UI
       (z-index 10-20) but above the canvas */
    @media (max-height: 600px), (orientation: portrait) {
        .admin_button {
            z-index: 5;
        }
    }

    .overlay {
        --ui-zoom: 0.75; /* like the Settings window: the content is a bit smaller than the frame's units */
        position: fixed;
        inset: 0;
        width: 100%;
        height: 100vh;
        height: 100dvh;
        box-sizing: border-box;
        overflow: hidden;
        z-index: 60;
        background: rgba(0, 0, 0, 0.45);
        display: flex;
        justify-content: center;
        align-items: center;
        padding: 36px 12px 12px; /* room above the window for the X on its corner */
    }
    .overlay :global(.gdpanel) {
        max-height: calc(100dvh - 56px);
    }
    @media (max-width: 640px) {
        /* phones: the frame spans the whole screen width, only the black area stretches */
        .overlay {
            padding: 20px;
        }
    }

    .gd_close {
        --g: min(1dvh, 0.563vw);
        position: absolute;
        /* the middle of the X sits on the rounded corner of the frame */
        top: calc(var(--bw, 24px) * -0.8 - 4.9 * var(--g));
        left: calc(var(--bw, 24px) * -0.8 - 4.75 * var(--g));
        width: calc(9.5 * var(--g));
        height: calc(9.8 * var(--g));
        z-index: 3;
        cursor: pointer;
    }
    .gd_close img {
        width: 100%;
        height: 100%;
        object-fit: contain;
    }
    .menu_grid {
        position: absolute;
        inset: 110px 40px 36px;
        display: grid;
        grid-template-columns: repeat(6, 1fr);
        grid-template-rows: repeat(2, 1fr);
        gap: 22px;
    }
    .tile {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 12px;
        padding: 0;
        border-radius: 18px;
        background: rgba(0, 0, 0, 0.25);
        cursor: pointer;
    }
    .tile_icon { height: 100px; display: flex; align-items: center; }
    .tile_icon img { width: 88px; height: 88px; object-fit: contain; }
    .admin_panel {
        --g: min(1dvh, 0.563vw);
        position: relative;
        width: calc(120 * var(--g)); /* only as wide as its content, like the Settings window */
        max-width: 100%;
        margin: 0 auto;
        padding: 4px 10px 10px;
        box-sizing: border-box;
        /* rows of cards: short fields sit two per row on wide screens, everything else takes a full row */
        display: flex;
        flex-direction: row;
        flex-wrap: wrap;
        align-items: flex-start;
        justify-content: center;
        gap: 12px;
    }
    .admin_panel > * {
        flex: 1 1 100%;
        min-width: 0;
    }
    .title {
        padding-top: 4px;
        display: flex;
        justify-content: center;
    }

    .preview_name {
        display: inline-block;
        font-family: Pusab, Cabin, sans-serif;
        font-size: 36px;
        line-height: 1.2;
        padding: 0 4px;
        filter: drop-shadow(0 2px 3px #000a);
    }

    /* Geometry Dash look: gold titles, dark rounded boxes, no cards */
    .field { display: flex; flex-direction: column; align-items: center; gap: 8px; min-width: 0; }
    .admin_panel > .field { flex: 0 1 260px; }
    .admin_panel > .field.wide { flex: 1 1 100%; }
    .check { display: flex; justify-content: center; }
    .btns { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 8px 14px; width: 100%; }
    .gdbox {
        box-sizing: border-box;
        width: 100%;
        min-width: 0;
        height: 54px;
        border: 0;
        border-radius: 12px;
        background: rgba(0, 0, 0, 0.43);
        color: #fff;
        font-family: chatFont, Pusab, sans-serif;
        font-size: 24px;
        text-align: center;
        outline: none;
        appearance: textfield;
        -moz-appearance: textfield;
    }
    .gdbox::-webkit-inner-spin-button { -webkit-appearance: none; }
    .gdbox:focus { background: rgba(0, 0, 0, 0.62); }
    .gdbox::placeholder { color: #f0c9a8; }
    .gdbox.area { height: 130px; padding: 10px 14px; text-align: left; resize: none; }
    .gdbox.hex { width: 110px; height: 44px; font-size: 20px; text-transform: lowercase; }
    .title { box-sizing: border-box; width: 100%; padding: 4px 50px 0; }
    .slide { width: 100%; max-width: 440px; }
    .help_btn { position: absolute; right: 0; top: 0; width: 44px; height: 44px; padding: 0; }
    .help_btn img { width: 100%; height: 100%; }
    .preview_box { width: 100%; box-sizing: border-box; padding: 14px 10px; border-radius: 12px; background: rgba(0, 0, 0, 0.43); text-align: center; }
    .stepper { display: flex; align-items: center; justify-content: center; gap: 18px; }
    .stepper button { width: 34px; padding: 0; }
    .stepper img { width: 100%; display: block; }
    .stepper .flip img { transform: scaleX(-1); }
    .step_value { min-width: 150px; display: flex; justify-content: center; }
    .stop_row { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 10px; width: 100%; }
    .stop_slider { flex: 1 1 140px; }
    .pct { min-width: 56px; }
    .swatch { width: 44px; height: 44px; border: 3px solid #fff; border-radius: 8px; padding: 0; cursor: pointer; }
    .trash { width: 38px; height: 38px; padding: 0; }
    .trash img { width: 100%; height: 100%; object-fit: contain; }
    .badge_btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 0 4px;
        background: none;
        cursor: pointer;
        border: 12px solid transparent;
        border-image: url(/ui/GJ_button_04-clean.png) 52 fill / 12px stretch;
    }
    .badge_btn.active,
    .admin_panel :global(.grey.selected) { border-image-source: url(/ui/GreenButton.png); border-image-slice: 20 fill; }
    .gdbox.short { max-width: 200px; }
    .event_row { display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 100%; padding: 6px 10px; border-radius: 10px; background: rgba(0, 0, 0, 0.3); }
    .event_text { color: #fff; font: 18px chatFont, sans-serif; }
    .wheel { position: absolute; left: 0; right: 0; top: 95px; display: flex; justify-content: center; }
</style>
