<script lang="ts">
    import GDPanel from "./GDPanel.svelte"
    import GDText from "./GDText.svelte"
    import GDButton from "./GDButton.svelte"
    import { appReady } from "../editor/app"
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
    $: entry = UPDATE_LOG[page]
    const turnPage = (direction: number) => {
        page = (page + direction + UPDATE_LOG.length) % UPDATE_LOG.length
    }
</script>

<svelte:window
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
                <div class="news">
                    <div class="frame"></div>
                    <img class="deco tl" draggable="false" src="/ui/panel/dailyLevelCorner_001.png" alt="" />
                    <img class="deco tr" draggable="false" src="/ui/panel/dailyLevelCorner_001.png" alt="" />
                    <img class="deco bl" draggable="false" src="/ui/panel/dailyLevelCorner_001.png" alt="" />
                    <img class="deco br" draggable="false" src="/ui/panel/dailyLevelCorner_001.png" alt="" />

                    <div class="title"><GDText font="gold" text="News" size={52} /></div>
                    <div class="pager"><GDText font="gold" text={`${page + 1} of ${UPDATE_LOG.length}`} size={26} /></div>

                    <button class="close_x invis_button" aria-label="Close" on:click={closeLog}>
                        <img draggable="false" src="/ui/panel/GJ_closeBtn_001.png" alt="" />
                    </button>

                    {#if UPDATE_LOG.length > 1}
                        <button class="arrow prev invis_button" aria-label="Newer" on:click={() => turnPage(-1)}>
                            <img draggable="false" src="/ui/panel/GJ_arrow_01_001.png" alt="" />
                        </button>
                        <button class="arrow next invis_button" aria-label="Older" on:click={() => turnPage(1)}>
                            <img draggable="false" src="/ui/panel/GJ_arrow_01_001.png" alt="" />
                        </button>
                    {/if}

                    <div class="box">
                        {#key page}
                            <div class="scroll">
                                <div class="date_row">
                                    <GDText font="gold" text={entry.date} size={25} />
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
    .corner_btn > img.badge {
        position: absolute;
        top: -6px;
        right: -4px;
        width: auto;
        height: 46%;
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
        padding: 12px;
    }

    .news {
        position: relative;
        width: min(900px, calc(100vw - 120px));
        height: min(550px, calc(100dvh - 24px));
    }
    .frame {
        position: absolute;
        inset: 0;
        border: 26px solid transparent;
        border-image: url(/ui/panel/GJ_square01.png) 52 fill / 26px stretch;
        box-sizing: border-box;
    }
    .deco {
        position: absolute;
        width: 76px;
        height: 76px;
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
        top: 42px;
        transform: translate(-50%, -50%);
    }
    .pager {
        position: absolute;
        right: 90px;
        top: 62px;
        transform: translateY(-50%);
    }
    .close_x {
        position: absolute;
        left: 20px;
        top: 20px;
        width: 44px;
        transform: translate(-50%, -50%);
    }
    .close_x img {
        display: block;
        width: 100%;
    }
    .arrow {
        position: absolute;
        top: 50%;
        width: 40px;
        transform: translateY(-50%);
    }
    .arrow img {
        display: block;
        width: 100%;
    }
    .arrow.prev {
        left: -52px;
    }
    .arrow.next {
        right: -52px;
    }
    .arrow.next img {
        transform: scaleX(-1);
    }
    .box {
        position: absolute;
        left: 80px;
        right: 80px;
        top: 90px;
        bottom: 22px;
        box-sizing: border-box;
        background: #844022;
        border: 4px solid #8c3b15;
        border-radius: 20px;
        overflow: hidden;
    }
    .scroll {
        height: 100%;
        box-sizing: border-box;
        overflow-y: auto;
        padding: 22px 44px 20px 30px;
        scrollbar-width: thin;
        scrollbar-color: #ffffff38 transparent;
        touch-action: pan-y;
        -webkit-overflow-scrolling: touch;
    }
    .date_row {
        display: flex;
        align-items: center;
        gap: 12px;
    }
    .entry_title {
        margin-top: 18px;
        color: #fff;
        font: 34px/1.15 Pusab, ChatFont, sans-serif;
        -webkit-text-stroke: 2px #000;
        paint-order: stroke fill;
    }
    .version {
        margin-top: 6px;
        color: #ffffffaa;
        font: 18px ChatFont, Cabin, sans-serif;
    }
    .note {
        margin: 16px 0 0;
        color: #fff;
        font: 20px/1.4 ChatFont, Cabin, sans-serif;
    }

    @media (max-width: 700px), (max-height: 500px) {
        .news {
            width: min(540px, 70vw);
            height: min(300px, 72dvh);
        }
        .frame {
            border-width: 18px;
            border-image-width: 18px;
        }
        .deco {
            width: 56px;
            height: 56px;
        }
        .title {
            top: 30px;
            scale: 0.62;
        }
        .pager {
            right: 40px;
            top: 44px;
            scale: 0.6;
            transform-origin: right center;
        }
        .close_x {
            left: 14px;
            top: 14px;
            width: 34px;
        }
        .arrow {
            width: 28px;
        }
        .arrow.prev {
            left: -34px;
        }
        .arrow.next {
            right: -34px;
        }
        .box {
            left: 20px;
            right: 20px;
            top: 54px;
            bottom: 16px;
            border-width: 3px;
            border-radius: 14px;
        }
        .scroll {
            padding: 14px 20px 14px 18px;
        }
        .entry_title {
            margin-top: 12px;
            font-size: 20px;
        }
        .version {
            font-size: 14px;
        }
        .note {
            margin-top: 10px;
            font-size: 14px;
        }
    }

    @property --rainbow-angle {
        syntax: "<angle>";
        inherits: false;
        initial-value: 0deg;
    }
    .new {
        --rainbow-angle: 0deg;
        padding: 2px 10px 1px;
        border: 2px solid #000;
        border-radius: 9px;
        background: conic-gradient(from var(--rainbow-angle), #ff3b3b, #ffd21f, #5bd62f, #26d7ff, #4a5cff, #d34aff, #ff3b3b);
        color: #fff;
        font: 14px/1.2 Pusab, ChatFont, sans-serif;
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
