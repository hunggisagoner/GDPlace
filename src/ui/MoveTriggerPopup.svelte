<script lang="ts">
	import { ToBody } from "./ToBody"
	import { createEventDispatcher } from "svelte"
	import GDPanel from "./GDPanel.svelte"
	import GDText from "./GDText.svelte"
	import GDButton from "./GDButton.svelte"
	import GDSlider from "./GDSlider.svelte"

	export let mode = 0
	export let speed = 0
	export let trig = ""

	const dispatch = createEventDispatcher<{ change: { mode: number; speed: number; trig: string }; close: void }>()

	const DISTS = [30, 60, 150, 300, 600]
	const TIMES = [0.25, 0.5, 1, 2, 4]
	$: packedDirection = speed % 4
	$: packedDistance = DISTS[Math.floor(speed / 4) % 5]
	$: packedTime = TIMES[Math.floor(speed / 20) % 5]
	$: Defaults = [
		packedDirection === 2 ? -packedDistance : packedDirection === 3 ? packedDistance : 0,
		packedDirection === 0 ? packedDistance : packedDirection === 1 ? -packedDistance : 0,
		packedTime,
		0,
		0,
		0,
		0,
	]
	$: Values = Defaults.map((Fallback, Index) => {
		const Parsed = parseFloat(trig.split(",")[Index])
		return Number.isFinite(Parsed) ? Parsed : Fallback
	})

	const Save = (Index: number, Raw: number) => {
		const Next = Values.slice()
		Next[Index] = Raw
		trig = Next.map((Entry) => String(Math.round(Entry * 100) / 100)).join(",")
		dispatch("change", { mode, speed, trig })
	}
	const Clamp = (Raw: number, Low: number, High: number) => Math.max(Low, Math.min(High, Number.isFinite(Raw) ? Raw : 0))
	const SetGroup = (Raw: number) => {
		mode = Math.floor(Clamp(Raw, 0, 999))
		dispatch("change", { mode, speed, trig })
	}
	const ToggleFlag = (Index: number, PeerIndex: number | null, Choice: number) => {
		const Next = Values.slice()
		Next[Index] = Next[Index] === Choice ? 0 : Choice
		if (Index === 5 || Index === 6) Next[Index] = Values[Index] === Choice ? 0 : Choice
		if (PeerIndex !== null && Next[PeerIndex] && Index !== PeerIndex) Next[PeerIndex] = Next[PeerIndex]
		trig = Next.map((Entry) => String(Math.round(Entry * 100) / 100)).join(",")
		dispatch("change", { mode, speed, trig })
	}

	let ViewportWidth = 1280
	let ViewportHeight = 720
	$: Scale = Math.min(1, (ViewportWidth - 40) / 980, (ViewportHeight - 40) / 780)
</script>

<svelte:window bind:innerWidth={ViewportWidth} bind:innerHeight={ViewportHeight} />

<div class="overlay" use:ToBody on:click|self={() => dispatch("close")}>
	<div class="stage" style:--k={Scale}>
		<GDPanel variant="brown" fit={false} width="940px">
			<div class="board">
				<div class="at" style="left: 470px; top: 50px"><GDText font="gold" text="Setup Move Command" size={50} /></div>

				<div class="at" style="left: 50px; top: 130px; transform: translateY(-50%)"><GDText font="chat" text="Move X:" size={24} color="#fff" /></div>
				<input class="num at" style="left: 220px; top: 130px" type="number" value={Values[0]} on:change={(e) => Save(0, Clamp(+e.currentTarget.value, -99999, 99999))} />
				<div class="slide at" style="left: 370px; top: 130px"><GDSlider height={26} value={(Clamp(Values[0], -100, 100) + 100) / 200} on:input={(e) => Save(0, Math.round(e.detail * 200 - 100))} /></div>

				<div class="at" style="left: 480px; top: 130px; transform: translateY(-50%)"><GDText font="chat" text="Move Y:" size={24} color="#fff" /></div>
				<input class="num at" style="left: 620px; top: 130px" type="number" value={Values[1]} on:change={(e) => Save(1, Clamp(+e.currentTarget.value, -99999, 99999))} />
				<div class="slide at" style="left: 760px; top: 130px"><GDSlider height={26} value={(Clamp(Values[1], -100, 100) + 100) / 200} on:input={(e) => Save(1, Math.round(e.detail * 200 - 100))} /></div>

				<div class="at" style="left: 320px; top: 215px"><GDText font="gold" text="Lock X:" size={30} /></div>
				<button class:wiggle_button={true} class="check at" style="left: 160px; top: 270px" on:click={() => ToggleFlag(5, null, 1)}><img src={Values[5] === 1 ? "/ui/CheckboxON.png" : "/ui/CheckboxOFF.png"} alt="" /><span>Player</span></button>
				<button class:wiggle_button={true} class="check at" style="left: 360px; top: 270px" on:click={() => ToggleFlag(5, null, 2)}><img src={Values[5] === 2 ? "/ui/CheckboxON.png" : "/ui/CheckboxOFF.png"} alt="" /><span>Camera</span></button>

				<div class="at" style="left: 640px; top: 215px"><GDText font="gold" text="Lock Y:" size={30} /></div>
				<button class:wiggle_button={true} class="check at" style="left: 550px; top: 270px" on:click={() => ToggleFlag(6, null, 1)}><img src={Values[6] === 1 ? "/ui/CheckboxON.png" : "/ui/CheckboxOFF.png"} alt="" /><span>Player</span></button>
				<button class:wiggle_button={true} class="check at" style="left: 730px; top: 270px" on:click={() => ToggleFlag(6, null, 2)}><img src={Values[6] === 2 ? "/ui/CheckboxON.png" : "/ui/CheckboxOFF.png"} alt="" /><span>Camera</span></button>

				<div class="at" style="left: 60px; top: 370px; transform: translateY(-50%)"><GDText font="chat" text="Move Time:" size={24} color="#fff" /></div>
				<input class="num at" style="left: 335px; top: 370px" type="text" inputmode="decimal" value={Values[2]} on:change={(e) => Save(2, Clamp(parseFloat(e.currentTarget.value.replace(",", ".")) || 0, 0, 999))} />
				<div class="slide wide at" style="left: 245px; top: 420px"><GDSlider height={26} value={Clamp(Values[2], 0, 10) / 10} on:input={(e) => Save(2, Math.round(e.detail * 100) / 10)} /></div>

				<button class:wiggle_button={true} class="check at" style="left: 60px; top: 530px" on:click={() => Save(3, Values[3] ? 0 : 1)}><img src={Values[3] ? "/ui/CheckboxON.png" : "/ui/CheckboxOFF.png"} alt="" /><span>Touch<br />Trigger</span></button>
				<button class:wiggle_button={true} class="check at" style="left: 60px; top: 600px" on:click={() => Save(4, Values[4] ? 0 : 1)}><img src={Values[4] ? "/ui/CheckboxON.png" : "/ui/CheckboxOFF.png"} alt="" /><span>Spawn<br />Trigger</span></button>

				<div class="at" style="left: 700px; top: 490px"><GDText font="gold" text="Target Group ID" size={30} /></div>
				<div class="at stepper" style="left: 700px; top: 550px">
					<button class:wiggle_button={true} class="arrow" aria-label="Previous group" on:click={() => SetGroup(mode - 1)}></button>
					<input class="num" type="number" min="0" max="999" value={mode} on:change={(e) => SetGroup(+e.currentTarget.value)} />
					<button class:wiggle_button={true} class="arrow flip" aria-label="Next group" on:click={() => SetGroup(mode + 1)}></button>
				</div>

				<div class="at" style="left: 470px; top: 600px"><GDButton color="green" label="OK" on:click={() => dispatch("close")} /></div>
			</div>
		</GDPanel>
	</div>
</div>

<style>
	@keyframes overlay_fade {
		from { background: rgba(0, 0, 0, 0); }
	}
	.overlay {
		animation: overlay_fade 0.2s ease-out;
		position: fixed;
		inset: 0;
		z-index: 2550;
		display: flex;
		align-items: center;
		justify-content: center;
		background: rgba(0, 0, 0, 0.45);
	}
	.stage :global(.gdpanel) {
		max-height: none;
	}
	.stage {
		width: 940px;
		height: 670px;
		transform: scale(var(--k));
		flex: none;
	}
	.board {
		position: relative;
		width: 940px;
		height: 670px;
	}
	.at {
		position: absolute;
		transform: translateX(-50%);
	}
	.num {
		width: 118px;
		height: 50px;
		box-sizing: border-box;
		background: rgba(0, 0, 0, 0.43);
		border: 0;
		border-radius: 10px;
		color: #fff;
		font-family: chatFont, sans-serif;
		font-size: 26px;
		text-align: center;
		-moz-appearance: textfield;
		appearance: textfield;
	}
	.num::-webkit-outer-spin-button,
	.num::-webkit-inner-spin-button {
		appearance: none;
		margin: 0;
	}
	.slide {
		width: 200px;
	}
	.slide.wide {
		width: 400px;
	}
	.check {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 0;
		border: 0;
		background: none;
		color: #fff;
		font-family: chatFont, sans-serif;
		font-size: 22px;
		text-align: left;
		cursor: pointer;
		transform: translateX(0);
	}
	.check img {
		width: 46px;
		height: 46px;
	}
	.stepper {
		display: flex;
		align-items: center;
		gap: 14px;
	}
	.arrow {
		width: 46px;
		height: 46px;
		border: 0;
		background: url("/gd/editor/edit/GJ_arrow_01_001.png") center / contain no-repeat;
		cursor: pointer;
		rotate: 0deg;
	}
	.arrow.flip {
		rotate: 180deg;
	}
</style>
