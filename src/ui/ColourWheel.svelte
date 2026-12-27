<script lang="ts">
	import { createEventDispatcher, onMount } from "svelte"

	export let hex = "ffffff"

	const dispatch = createEventDispatcher<{ colour: string }>()
	const Sheet = "/gd/ui-graphics/sheets/CCControlColourPickerSpriteSheet-uhd.png"
	const Frames: Record<string, [number, number, number, number]> = {
		"colourPicker": [1, 1591, 52, 52],
		"colourPickerBackground": [698, 325, 440, 440],
		"colourPickerOverlay": [698, 766, 440, 440],
		"colourPickerShadow": [602, 1207, 440, 440],
		"huePickerBackground": [1, 990, 600, 600],
		"menuColourPanelBackground": [1, 325, 696, 664]
	}
	const Scale = 0.42
	const CanvasSize = 300
	const Center = CanvasSize / 2
	const RingInner = 94
	const RingOuter = 126
	const DiscRadius = 220 * Scale - 1
	const DiscSize = Math.ceil(440 * Scale)
	const HueSize = Math.ceil(600 * Scale)

	let Display: HTMLCanvasElement
	let SheetImage: HTMLImageElement | null = null
	let Ready = false
	let Hue = 0
	let HueX = 0
	let HueY = -110
	let DiscX = 0
	let DiscY = 0
	let Dragging: "hue" | "disc" | null = null
	let LastEmitted = ""

	const MakeCanvas = (Size: number) => {
		const Surface = document.createElement("canvas")
		Surface.width = Size
		Surface.height = Size
		return Surface
	}
	const DiscCanvas = MakeCanvas(DiscSize)
	const HueCanvas = MakeCanvas(HueSize)

	const DrawFrame = (Context: CanvasRenderingContext2D, Name: string, X: number, Y: number, Width: number, Height: number) => {
		const [FrameX, FrameY, FrameWidth, FrameHeight] = Frames[Name]
		Context.drawImage(SheetImage!, FrameX, FrameY, FrameWidth, FrameHeight, X, Y, Width, Height)
	}
	const HsvToRgb = (H: number, S: number, V: number) => {
		const Chroma = V * S
		const Part = Chroma * (1 - Math.abs(((H / 60) % 2) - 1))
		const Match = V - Chroma
		const [R, G, B] = H < 60 ? [Chroma, Part, 0] : H < 120 ? [Part, Chroma, 0] : H < 180 ? [0, Chroma, Part] : H < 240 ? [0, Part, Chroma] : H < 300 ? [Part, 0, Chroma] : [Chroma, 0, Part]
		return { r: Math.round((R + Match) * 255), g: Math.round((G + Match) * 255), b: Math.round((B + Match) * 255) }
	}
	const RgbToHsv = (R: number, G: number, B: number) => {
		const Max = Math.max(R, G, B) / 255
		const Min = Math.min(R, G, B) / 255
		const Delta = Max - Min
		let H = 0
		if (Delta > 0) {
			if (Max === R / 255) H = 60 * (((G - B) / 255 / Delta) % 6)
			else if (Max === G / 255) H = 60 * ((B - R) / 255 / Delta + 2)
			else H = 60 * ((R - G) / 255 / Delta + 4)
		}
		return { h: (H + 360) % 360, s: Max === 0 ? 0 : Delta / Max, v: Max }
	}
	const ToHex = (R: number, G: number, B: number) => [R, G, B].map((Part) => Part.toString(16).padStart(2, "0")).join("")
	const FromHex = (Value: string) => ({ r: parseInt(Value.slice(0, 2), 16) || 0, g: parseInt(Value.slice(2, 4), 16) || 0, b: parseInt(Value.slice(4, 6), 16) || 0 })

	const BuildHueCanvas = () => {
		const Context = HueCanvas.getContext("2d", { willReadFrequently: true })!
		Context.clearRect(0, 0, HueSize, HueSize)
		DrawFrame(Context, "huePickerBackground", 0, 0, HueSize, HueSize)
	}
	const BuildDiscCanvas = () => {
		const Context = DiscCanvas.getContext("2d", { willReadFrequently: true })!
		const Pure = HsvToRgb(Hue, 1, 1)
		Context.clearRect(0, 0, DiscSize, DiscSize)
		DrawFrame(Context, "colourPickerBackground", 0, 0, DiscSize, DiscSize)
		Context.fillStyle = `rgb(${Pure.r}, ${Pure.g}, ${Pure.b})`
		Context.beginPath()
		Context.arc(DiscSize / 2, DiscSize / 2, DiscSize / 2, 0, Math.PI * 2)
		Context.fill()
		DrawFrame(Context, "colourPickerShadow", 0, 0, DiscSize, DiscSize)
		DrawFrame(Context, "colourPickerOverlay", 0, 0, DiscSize, DiscSize)
	}
	const SamplePixel = (Surface: HTMLCanvasElement, X: number, Y: number) => {
		const Limit = Surface.width - 1
		const Pixel = Surface.getContext("2d", { willReadFrequently: true })!.getImageData(Math.max(0, Math.min(Limit, Math.round(X))), Math.max(0, Math.min(Limit, Math.round(Y))), 1, 1).data
		return { r: Pixel[0], g: Pixel[1], b: Pixel[2] }
	}
	const SampleHue = () => {
		const Colour = SamplePixel(HueCanvas, HueSize / 2 + HueX, HueSize / 2 + HueY)
		const Parsed = RgbToHsv(Colour.r, Colour.g, Colour.b)
		if (Parsed.s > 0.08) Hue = Parsed.h
	}
	const Emit = () => {
		const Colour = SamplePixel(DiscCanvas, DiscSize / 2 + DiscX, DiscSize / 2 + DiscY)
		LastEmitted = ToHex(Colour.r, Colour.g, Colour.b)
		dispatch("colour", LastEmitted)
	}

	const Draw = () => {
		if (!Ready || !Display) return
		const Context = Display.getContext("2d")!
		Context.clearRect(0, 0, CanvasSize, CanvasSize)
		const PanelWidth = 696 * Scale
		const PanelHeight = 664 * Scale
		Context.save()
		Context.translate(Center + (720 - 696 - 48) * Scale * 0.5, 0)
		Context.scale(-1, 1)
		DrawFrame(Context, "menuColourPanelBackground", -PanelWidth / 2, Center - PanelHeight / 2, PanelWidth, PanelHeight)
		Context.restore()
		DrawFrame(Context, "huePickerBackground", Center - HueSize / 2, Center - HueSize / 2, HueSize, HueSize)
		Context.drawImage(DiscCanvas, Center - DiscSize / 2, Center - DiscSize / 2)
		const HandleSize = 52 * Scale
		DrawFrame(Context, "colourPicker", Center + HueX - HandleSize / 2, Center + HueY - HandleSize / 2, HandleSize, HandleSize)
		DrawFrame(Context, "colourPicker", Center + DiscX - HandleSize / 2, Center + DiscY - HandleSize / 2, HandleSize, HandleSize)
	}

	const LoadFromHex = (Value: string) => {
		if (!Ready) return
		const Colour = FromHex(Value)
		const Parsed = RgbToHsv(Colour.r, Colour.g, Colour.b)
		// a grey or black has no hue of its own: keep the one already picked
		if (Parsed.s > 0 && Parsed.v > 0) Hue = Parsed.h
		// the ring picture has red on the left, then yellow and green going down and around
		const Angle = ((180 - Hue) * Math.PI) / 180
		HueX = Math.cos(Angle) * ((RingInner + RingOuter) / 2)
		HueY = Math.sin(Angle) * ((RingInner + RingOuter) / 2)
		BuildDiscCanvas()
		const Pixels = DiscCanvas.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, DiscSize, DiscSize).data
		let BestScore = Infinity
		for (let Row = 1; Row < DiscSize - 1; Row++) {
			for (let Column = 1; Column < DiscSize - 1; Column++) {
				const OffsetX = Column - DiscSize / 2
				const OffsetY = Row - DiscSize / 2
				if (Math.hypot(OffsetX, OffsetY) > DiscRadius) continue
				const Index = (Row * DiscSize + Column) * 4
				if (Pixels[Index + 3] < 12) continue
				const Score = (Pixels[Index] - Colour.r) ** 2 + (Pixels[Index + 1] - Colour.g) ** 2 + (Pixels[Index + 2] - Colour.b) ** 2
				if (Score < BestScore) {
					BestScore = Score
					DiscX = OffsetX
					DiscY = OffsetY
				}
			}
		}
		Draw()
	}

	const PointerOffset = (Event: PointerEvent) => {
		const Box = Display.getBoundingClientRect()
		return { x: ((Event.clientX - Box.left) / Box.width) * CanvasSize - Center, y: ((Event.clientY - Box.top) / Box.height) * CanvasSize - Center }
	}
	const Apply = (Event: PointerEvent) => {
		const Offset = PointerOffset(Event)
		const Distance = Math.hypot(Offset.x, Offset.y)
		if (Dragging === "hue") {
			const Angle = Math.atan2(Offset.y, Offset.x)
			const Radius = Math.max(RingInner, Math.min(RingOuter, Distance))
			HueX = Math.cos(Angle) * Radius
			HueY = Math.sin(Angle) * Radius
			SampleHue()
			BuildDiscCanvas()
		} else if (Dragging === "disc") {
			const Radius = Math.min(Distance, DiscRadius)
			const Angle = Math.atan2(Offset.y, Offset.x)
			DiscX = Math.cos(Angle) * Radius
			DiscY = Math.sin(Angle) * Radius
		}
		Emit()
		Draw()
	}
	const OnDown = (Event: PointerEvent) => {
		const Offset = PointerOffset(Event)
		const Distance = Math.hypot(Offset.x, Offset.y)
		Dragging = Distance >= RingInner && Distance <= RingOuter ? "hue" : Distance <= DiscRadius ? "disc" : null
		if (!Dragging) return
		Display.setPointerCapture(Event.pointerId)
		Apply(Event)
	}

	onMount(() => {
		const Loaded = new Image()
		Loaded.onload = () => {
			SheetImage = Loaded
			Ready = true
			BuildHueCanvas()
			LoadFromHex(hex)
		}
		Loaded.src = Sheet
	})
	// only a colour set from outside moves the handles. This must not re-run when LastEmitted changes:
	// while dragging, the old colour would be loaded back and pull the handles away from the pointer
	const Sync = (Value: string, Loaded: boolean) => {
		if (!Loaded || Value === LastEmitted) return
		LastEmitted = Value
		LoadFromHex(Value)
	}
	$: Sync(hex, Ready)
</script>

<canvas bind:this={Display} width={CanvasSize} height={CanvasSize} on:pointerdown={OnDown} on:pointermove={(e) => Dragging && Apply(e)} on:pointerup={() => (Dragging = null)} on:pointercancel={() => (Dragging = null)}></canvas>

<style>
	canvas {
		width: 300px;
		height: 300px;
		touch-action: none;
		display: block;
	}
</style>
