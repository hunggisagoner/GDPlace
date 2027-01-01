<script lang="ts">
    import { fade } from "svelte/transition"
    import { notices, toast } from "./notify"
    import { gdPopIn } from "./gdAnim"
    import GDText from "./GDText.svelte"
    import GDButton from "./GDButton.svelte"

    $: current = $notices[0]
    // Same unit as the other GD panels: g = min(1dvh, 0.563vw), i.e. the screen is ~100g tall.
    // Sizes are written in g with a readable minimum, so desktop and phones keep the same proportions.
    let vw = 800
    let vh = 600
    $: g = Math.min(vh / 100, vw * 0.00563)
    $: titleSize = Math.round(Math.max(26, Math.min(44, g * 6.4)))
    $: bodySize = Math.round(Math.max(18, Math.min(30, g * 4.4)))
    $: btnSize = Math.round(Math.max(24, Math.min(36, g * 5.2)))
    $: k = Math.max(0.62, Math.min(1, g / 5.6)) // frame border scale

    const close = () => {
        if (!current) return
        current.answer?.(!!current.single)
        toast.pop(current.id)
    }
    const accept = () => {
        if (!current) return
        current.answer?.(true)
        toast.pop(current.id)
    }
    // a popup opened from a window is narrower than that window
    const BelowParent = (Node: HTMLElement) => {
        const Parent = Array.from(document.querySelectorAll(".overlay .gdpanel")).pop()?.getBoundingClientRect()
        if (Parent) Node.style.setProperty("--parent", `${Math.max(280, Math.round(Parent.width * 0.9))}px`)
    }
</script>

<svelte:window
    bind:innerWidth={vw}
    bind:innerHeight={vh}
    on:keydown={(e) => {
        if (current && (e.key === "Enter" || e.key === "Escape")) {
            e.preventDefault()
            if (e.key === "Enter" && current.answer && !current.single) accept()
            else close()
        }
    }}
/>

<!-- no closing animation: a notice that follows at once (confirm -> "Saved") left an invisible screen over everything -->
{#if current}
    {#key current.id}
        <div class="backdrop" in:fade={{ duration: 160 }}>
            <!-- Use the provided square01_001-hd Geometry Dash notification frame -->
            <div
                class="notif {current.kind}"
                class:help={!!current.lines}
                use:BelowParent
                role="alertdialog"
                style="--nk: {k}"
                in:gdPopIn
            >
                <GDText font="gold" text={current.title} size={titleSize} />
                {#if current.lines}
                    <div class="helptext" style:font-size="{Math.round(bodySize * 0.82)}px">
                        {#each current.lines as line}
                            <p>{#each line as part}<span style:color={part.color ?? "#fff"}>{part.text}</span>{/each}</p>
                        {/each}
                    </div>
                {:else}
                    <GDText
                        font="chat"
                        text={current.msg}
                        size={bodySize}
                        maxWidth={520}
                        align="center"
                    />
                {/if}
                {#if current.answer && !current.single}
                    <div class="answers">
                        <GDButton label="Yes" color="green" textSize={btnSize} on:click={accept} />
                        <GDButton label="No" color="red" textSize={btnSize} on:click={close} />
                    </div>
                {:else}
                    <GDButton label="OK" color="green" textSize={btnSize} on:click={close} />
                {/if}
            </div>
        </div>
    {/key}
{/if}

<style>
    .backdrop {
        position: fixed;
        inset: 0;
        z-index: 9500; /* above everything, including the loading screen */
        display: flex;
        justify-content: center;
        align-items: center;
        padding: 20px;
        background: rgba(0, 0, 0, 0.55);
    }
    /* Geometry Dash dialog: the frame is 9-sliced (corners keep their size) and wraps its content. */
    .notif {
        position: relative;
        box-sizing: border-box;
        width: fit-content;
        min-width: min(330px, 88vw);
        max-width: min(640px, 94vw, var(--parent, 100vw));
        max-height: 92dvh;
        border-style: solid;
        border-width: calc(34px * var(--nk, 1));
        border-image: url("/ui/square01_001-clean.png") 60 fill / calc(34px * var(--nk, 1)) stretch;
        /* flat navy under the slices hides hairline seams */
        background: linear-gradient(#002446, #002446) no-repeat center / calc(100% - 40px) calc(100% - 40px);
        padding: 0 14px 6px;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 14px;
        text-align: center;
        isolation: isolate;
    }
    .notif :global(.gdtext) {
        position: relative;
        z-index: 1;
    }
    .notif.help {
        width: min(950px, 94vw, var(--parent, 100vw));
        max-width: min(94vw, var(--parent, 100vw));
    }
    .helptext {
        position: relative;
        z-index: 1;
        overflow-y: auto;
        min-height: 0;
        font-family: Helvetica, Arial, sans-serif;
        line-height: 1.38;
        letter-spacing: 0.01em;
        text-wrap: balance;
        color: #fff;
    }
    .helptext p {
        margin: 0;
    }
    .answers {
        display: flex;
        gap: 14px;
        z-index: 1;
    }
    .notif :global(.gdbtn) {
        flex: 0 0 auto;
        z-index: 1;
    }
</style>
