<script lang="ts">
    import GDPanel from "./GDPanel.svelte"
    import { gdPopIn, gdPopOut } from "./gdAnim"
    import GDText from "./GDText.svelte"
    import GDButton from "./GDButton.svelte"
    import { appReady } from "../editor/app"
    import { canEdit } from "../backend/auth"
    import { UPDATE_LOG } from "../updatelog"

    const SEEN_KEY = "gdplace_updatelog_seen"
    const latest = UPDATE_LOG[0]?.version ?? ""

    let isOpen = false
    let seen = ""
    try {
        seen = localStorage.getItem(SEEN_KEY) ?? ""
    } catch {}
    $: unread = latest !== "" && seen !== latest

    const openLog = () => {
        isOpen = true
        page = 0
        seen = latest
        try {
            localStorage.setItem(SEEN_KEY, latest)
        } catch {}
    }
    const closeLog = () => {
        isOpen = false
    }
    let page = 0
    let ViewportWidth = 1280
    let ViewportHeight = 720
    $: U = Math.min(ViewportWidth / 568, ViewportHeight / 320)
    $: entry = UPDATE_LOG[page]
    const turnPage = (direction: number) => {
        page = (page + direction + UPDATE_LOG.length) % UPDATE_LOG.length
    }
</script>

<svelte:window
    bind:innerWidth={ViewportWidth}
    bind:innerHeight={ViewportHeight}
    on:keydown={(e) => {
        if (e.key === "Escape") isOpen = false
        else if (isOpen && e.key === "ArrowLeft") turnPage(-1)
        else if (isOpen && e.key === "ArrowRight") turnPage(1)
    }}
/>

{#if $appReady}
    <div class="all">
        <button
            class="corner_btn left invis_button wiggle_button"
            class:news_guest={!$canEdit}
            class:news_btn_move={true}
            style="--row: 0"
            aria-label="Update log"
            on:click={openLog}
        >
            <img draggable="false" src="/ui/corner/updatelog.png" alt="" />
            {#if unread}
                <img class="badge" draggable="false" src="/ui/corner/exMark.png" alt="" aria-hidden="true" />
            {/if}
        </button>

        {#if isOpen}
            <!-- svelte-ignore a11y-click-events-have-key-events -->
            <div class="overlay" on:click|self={closeLog}>
                <div class="news" in:gdPopIn out:gdPopOut>
                    <div class="frame"></div>
                    <img class="deco tl" draggable="false" src="/ui/panel/dailyLevelCorner_001.png" alt="" />
                    <img class="deco tr" draggable="false" src="/ui/panel/dailyLevelCorner_001.png" alt="" />
                    <img class="deco bl" draggable="false" src="/ui/panel/dailyLevelCorner_001.png" alt="" />
                    <img class="deco br" draggable="false" src="/ui/panel/dailyLevelCorner_001.png" alt="" />

                    <div class="title"><GDText font="gold" text="News" size={Math.round(19.5 * U)} /></div>
                    <div class="pager"><GDText font="gold" text={`${page + 1} of ${UPDATE_LOG.length}`} size={Math.round(10.5 * U)} /></div>

                    <button class:wiggle_button={true} class="close_x invis_button" aria-label="Close" on:click={closeLog}>
                        <img draggable="false" src="/ui/panel/GJ_closeBtn_001.png" alt="" />
                    </button>

                    {#if UPDATE_LOG.length > 1}
                        <button class:wiggle_button={true} class="arrow prev invis_button" aria-label="Newer" on:click={() => turnPage(-1)}>
                            <img draggable="false" src="/ui/panel/GJ_arrow_01_001.png" alt="" />
                        </button>
                        <button class:wiggle_button={true} class="arrow next invis_button" aria-label="Older" on:click={() => turnPage(1)}>
                            <img draggable="false" src="/ui/panel/GJ_arrow_01_001.png" alt="" />
                        </button>
                    {/if}

                    <div class="box">
                        {#key page}
                            <div class="scroll">
                                <div class="date_row">
                                    <GDText font="gold" text={entry.date} size={Math.round(10 * U)} />
                                    {#if page === 0}
                                        <span class="new">Latest</span>
                                    {/if}
                                </div>
                                <div class="entry_title">{entry.title}</div>
                                <div class="version">v{entry.version}</div>
                                {#each entry.changes as change}
                                    <p class="note">{change}</p>
                                {/each}
                            </div>
                        {/key}
                    </div>
                </div>
            </div>
        {/if}
    </div>
{/if}

<style>
    /* no box and no stacking context of its own: the button sits at the shared corner level and can never
       cover the Settings / login / Admin windows. Only its own window (.overlay) is on top. */
    .all {
        display: contents;
    }
    .all * {
        pointer-events: auto;
    }

    /* shown while the newest entry has not been opened yet. */
    /* GD's exMark_001 sprite (GJ_GameSheet03) instead of a number / "!" in a circle */
    :global(html body .corner_btn.left.news_btn_move) { transition: left 0.9s cubic-bezier(0.19, 1, 0.22, 1), top 0.9s cubic-bezier(0.19, 1, 0.22, 1), scale 0.4s var(--bounce-out), filter 0.14s ease-out; }
    :global(html body .corner_btn.left.news_btn_move:enabled:hover) { transition: left 0.9s cubic-bezier(0.19, 1, 0.22, 1), top 0.9s cubic-bezier(0.19, 1, 0.22, 1), scale 0.2s var(--bounce-out), filter 0.14s ease-out; }
    :global(html body .corner_btn.left.news_btn_move:enabled:active) { transition: left 0.9s cubic-bezier(0.19, 1, 0.22, 1), top 0.9s cubic-bezier(0.19, 1, 0.22, 1), scale 0.3s var(--bounce-out), filter 0.14s ease-out; }
    :global(html body .corner_btn.left.news_guest:not(.keep)) { left: calc(8 * var(--u)); top: calc(8 * var(--u)); }
    .corner_btn > img.badge {
        position: absolute;
        top: -2px;
        right: 4px;
        width: auto;
        height: 40%;
        object-fit: contain;
        pointer-events: none;
        filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.6));
    }

    .overlay {
        position: fixed;
        inset: 0;
        width: 100%;
        height: 100vh;
        height: 100dvh;
        box-sizing: border-box;
        overflow: hidden;
        z-index: 60;
        background: rgba(0, 0, 0, 0.39);
        display: flex;
        justify-content: center;
        align-items: center;
        padding: 0;
    }

    .news {
        --u: min(calc(100vw / 568), calc(100dvh / 320));
        position: relative;
        width: calc(420 * var(--u));
        height: calc(280 * var(--u));
    }
    .frame {
        position: absolute;
        inset: 0;
        border: calc(11 * var(--u)) solid transparent;
        border-image: url(/ui/panel/GJ_square01.png) 52 fill / calc(11 * var(--u)) stretch;
        box-sizing: border-box;
    }
    .deco {
        position: absolute;
        width: calc(44 * var(--u));
        height: calc(44 * var(--u));
        pointer-events: none;
    }
    .deco.tl {
        left: 0;
        top: 0;
        transform: scaleY(-1);
    }
    .deco.tr {
        right: 0;
        top: 0;
        transform: scale(-1, -1);
    }
    .deco.bl {
        left: 0;
        bottom: 0;
    }
    .deco.br {
        right: 0;
        bottom: 0;
        transform: scaleX(-1);
    }
    .title {
        position: absolute;
        left: 50%;
        top: calc(19 * var(--u));
        transform: translate(-50%, -50%);
    }
    .pager {
        position: absolute;
        right: calc(41 * var(--u));
        top: calc(25 * var(--u));
        transform: translateY(-50%);
    }
    .close_x {
        position: absolute;
        left: calc(5 * var(--u));
        top: calc(6 * var(--u));
        width: calc(35 * var(--u));
        translate: -50% -50%;
    }
    .close_x img {
        display: block;
        width: 100%;
    }
    .arrow {
        position: absolute;
        top: 50%;
        width: calc(29 * var(--u));
        translate: 0 -50%;
    }
    .arrow img {
        display: block;
        width: 100%;
    }
    .arrow.prev {
        left: calc(-43 * var(--u));
    }
    .arrow.next {
        right: calc(-43 * var(--u));
    }
    .arrow.next img {
        transform: scaleX(-1);
    }
    .box {
        position: absolute;
        left: calc(39 * var(--u));
        right: calc(38 * var(--u));
        top: calc(35 * var(--u));
        bottom: calc(10 * var(--u));
        box-sizing: border-box;
        background: #844022;
        border: calc(2 * var(--u)) solid #8c3b15;
        border-radius: calc(9 * var(--u));
        overflow: hidden;
    }
    .scroll {
        height: 100%;
        box-sizing: border-box;
        overflow-y: auto;
        padding: calc(10 * var(--u)) calc(18 * var(--u)) calc(9 * var(--u)) calc(13 * var(--u));
        scrollbar-width: thin;
        scrollbar-color: #ffffff38 transparent;
        touch-action: pan-y;
        -webkit-overflow-scrolling: touch;
    }
    .date_row {
        display: flex;
        align-items: center;
        gap: calc(5 * var(--u));
    }
    .entry_title {
        margin-top: calc(8 * var(--u));
        color: #fff;
        font: calc(13.5 * var(--u)) / 1.15 Pusab, ChatFont, sans-serif;
        -webkit-text-stroke: calc(0.9 * var(--u)) #000;
        paint-order: stroke fill;
    }
    .version {
        margin-top: calc(3 * var(--u));
        color: #ffffffaa;
        font: calc(8 * var(--u)) ChatFont, Cabin, sans-serif;
    }
    .note {
        margin: calc(7 * var(--u)) 0 0;
        color: #fff;
        font: calc(10.5 * var(--u)) / 1.4 ChatFont, Cabin, sans-serif;
    }

    @property --rainbow-angle {
        syntax: "<angle>";
        inherits: false;
        initial-value: 0deg;
    }
    .new {
        --rainbow-angle: 0deg;
        padding: calc(1 * var(--u)) calc(5 * var(--u)) calc(0.5 * var(--u));
        border: calc(1 * var(--u)) solid #000;
        border-radius: calc(4 * var(--u));
        background: conic-gradient(from var(--rainbow-angle), #ff3b3b, #ffd21f, #5bd62f, #26d7ff, #4a5cff, #d34aff, #ff3b3b);
        color: #fff;
        font: calc(6 * var(--u)) / 1.2 Pusab, ChatFont, sans-serif;
        -webkit-text-stroke: 0.8px #000;
        paint-order: stroke fill;
        animation: rainbow_spin 3s linear infinite;
    }
    @keyframes rainbow_spin {
        to {
            --rainbow-angle: 360deg;
        }
    }
</style>
