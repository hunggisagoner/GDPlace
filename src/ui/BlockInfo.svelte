<script lang="ts">
	// who placed a block and who changed it last, with report / profile buttons
	import { api } from "../backend/init"
	import { currentUserData } from "../backend/auth"
	import { blockInfo, reportFor, staffOpen } from "../backend/state"
	import { getUsernameBadge, getUsernameStyle } from "../backend/database"
	import { nameCss } from "../utils/nameStyle"
	import GDPanel from "./GDPanel.svelte"
	import GDText from "./GDText.svelte"
	import GDButton from "./GDButton.svelte"
	import UserBadge from "./UserBadge.svelte"

	$: staff = !!($currentUserData?.data?.admin || $currentUserData?.data?.moderator)
	$: me = $currentUserData?.data?.username
	const date = (t: number) => new Date(t).toLocaleString()
	const close = () => blockInfo.set(null)
	const load = (key: string) => api<any>(`placed?key=${encodeURIComponent(key)}`)
	function report(username: string) {
		reportFor.set({ username, x: $blockInfo.x, y: $blockInfo.y })
		close()
	}
	function profile(username: string) {
		staffOpen.set(username)
		close()
	}
	const people = (info: any) => [
		{ title: "Placed by", name: info.username, at: info.at, extra: `${info.blocks} blocks placed${info.joined ? `, joined ${new Date(info.joined).toLocaleDateString()}` : ""}` },
		...(info.editedBy ? [{ title: "Last edited by", name: info.editedBy, at: info.editedAt, extra: "" }] : []),
	]
</script>

<svelte:window on:keydown={(e) => $blockInfo && e.key === "Escape" && close()} />

{#if $blockInfo}
	<!-- svelte-ignore a11y-click-events-have-key-events -->
	<div class="overlay" on:click|self={close}>
		<GDPanel variant="brown" fit={true} width="min(520px, 100%)">
			<div class="body">
				{#await load($blockInfo.key)}
					<span class="said">Loading...</span>
				{:then info}
					{#if info.username}
						{#each people(info) as p}
							<div class="person">
								<GDText font="gold" text={p.title} size={24} />
								<div class="name">
									{#await getUsernameBadge(p.name) then badge}{#if badge}<UserBadge {badge} />{/if}{/await}
									{#await getUsernameStyle(p.name) then style}<span class="who" style={nameCss(style)}>{p.name}</span>{/await}
								</div>
								<span class="said">{date(p.at)}</span>
								{#if p.extra}<span class="said">{p.extra}</span>{/if}
								<div class="buttons">
									{#if me && p.name !== me}<GDButton label="Report" color="red" textSize={18} on:click={() => report(p.name)} />{/if}
									{#if staff}<GDButton label="Open profile" color="green" textSize={18} on:click={() => profile(p.name)} />{/if}
								</div>
							</div>
						{/each}
						{#if !info.editedBy}<span class="said">Nobody has edited it since</span>{/if}
					{:else}
						<span class="said">This block is not placed yet</span>
					{/if}
				{:catch}
					<span class="said">Could not load</span>
				{/await}
			</div>
			<button slot="corner" class="close invis_button wiggle_button" aria-label="Close" on:click={close}>
				<img draggable="false" src="/ui/panel/GJ_closeBtn_001.png" alt="" />
			</button>
		</GDPanel>
	</div>
{/if}

<style>
	.overlay { --ui-zoom: 0.75; position: fixed; inset: 0; box-sizing: border-box; z-index: 60; display: flex; align-items: center; justify-content: center; padding: 36px 12px 12px; background: rgba(0, 0, 0, 0.45); }
	.body { display: flex; flex-direction: column; align-items: center; gap: 12px; width: min(460px, 85vw); padding: 10px 4px; box-sizing: border-box; }
	.person { display: flex; flex-direction: column; align-items: center; gap: 4px; width: 100%; padding: 10px; box-sizing: border-box; border-radius: 12px; background: rgba(0, 0, 0, 0.3); }
	.name { display: flex; align-items: center; gap: 6px; }
	.who { font: 28px Pusab, sans-serif; color: #fff; }
	.said { color: #fff; font: 19px chatFont, sans-serif; text-align: center; }
	.buttons { display: flex; gap: 8px; }
	.close { --g: min(1dvh, 0.563vw); position: absolute; top: calc(var(--bw, 24px) * -0.8 - 4.9 * var(--g)); left: calc(var(--bw, 24px) * -0.8 - 4.75 * var(--g)); width: calc(9.5 * var(--g)); height: calc(9.8 * var(--g)); min-width: 30px; cursor: pointer; z-index: 3; }
	.close img { width: 100%; height: 100%; object-fit: contain; }
</style>
