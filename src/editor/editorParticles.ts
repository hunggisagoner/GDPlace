import * as PIXI from "pixi.js"
import { vec } from "../utils/vector"

export const ACTIVATION_COLOURS: Record<number, number> = { 35: 0xffff00, 36: 0xffff00, 140: 0xff55cc, 141: 0xff55cc, 1332: 0xff3030, 1333: 0xff3030, 67: 0x3fa9ff, 84: 0x3fa9ff, 1022: 0x40ff40, 1704: 0x40ff40, 1751: 0xff55cc, 1330: 0xb0b0b0 }
export const ORB_ORBIT_COLOURS: Record<number, number> = { 36: 0xfffb57, 84: 0x58ffff, 141: 0xff52f0, 444: 0xff00d2, 1022: 0x63ff5f, 1330: 0xffffff, 1333: 0xff6326, 1594: 0x6cff6b, 1704: 0x04ff04, 1751: 0xff00d2, 3644: 0xff8c1a }
export const PORTAL_PARTICLE_COLOURS: Record<number, number> = { 10: 0x29bfff, 11: 0xebf224, 12: 0x4dff00, 13: 0xff00ff, 45: 0xffa500, 46: 0xffff00, 47: 0xff0000, 99: 0x4dff00, 101: 0xff00ff, 111: 0xffa500, 286: 0xffa500, 287: 0xffff00, 660: 0xffff00, 745: 0xffffff, 747: 0xffff00, 749: 0xffa500, 1331: 0x9400d3, 1933: 0xffff00, 2926: 0x00ff00, 200: 0x4dff00, 201: 0x4dff00, 202: 0x4dff00, 203: 0x4dff00, 1334: 0x4dff00 }
const PAD_COLOURS: Record<number, number> = { 35: 0xffff00, 140: 0xff55cc, 1332: 0xff3030, 67: 0x3fa9ff }

export const EditorParticleSettings = { enabled: true }

const MAX_OBJECTS = 60
const RESCAN_FRAMES = 12

export class EditorParticles {
	private Canvas = new PIXI.Graphics()
	private Elapsed = 0
	private FramesUntilScan = 0
	private Sources: { Node: any; Kind: "orb" | "portal" | "pad"; Colour: number }[] = []

	constructor(private Editor: any, private View: HTMLCanvasElement) {
		this.Canvas.blendMode = PIXI.BLEND_MODES.ADD
		this.Canvas.parentGroup = Editor.layerGroup
		this.Canvas.zOrder = 350
		Editor.addChild(this.Canvas)
	}

	private Scan() {
		this.Sources = []
		const Size = vec(this.View.offsetWidth, this.View.offsetHeight)
		const CornerA = this.Editor.toWorld(vec(0, 0), Size)
		const CornerB = this.Editor.toWorld(vec(Size.x, Size.y), Size)
		const Left = Math.min(CornerA.x, CornerB.x) - 60
		const Right = Math.max(CornerA.x, CornerB.x) + 60
		const Bottom = Math.min(CornerA.y, CornerB.y) - 60
		const Top = Math.max(CornerA.y, CornerB.y) + 60
		for (const Chunk of this.Editor.world.children as any[]) {
			if (!Chunk.loaded) continue
			for (const Node of Chunk.children as any[]) {
				const Placed = Node.obj
				if (!Placed || !Node.visible) continue
				const IsOrb = ORB_ORBIT_COLOURS[Placed.id] !== undefined
				const IsPortal = PORTAL_PARTICLE_COLOURS[Placed.id] !== undefined
				const IsPad = PAD_COLOURS[Placed.id] !== undefined
				if (!IsOrb && !IsPortal && !IsPad) continue
				if (Placed.x < Left || Placed.x > Right || Placed.y < Bottom || Placed.y > Top) continue
				this.Sources.push({ Node, Kind: IsOrb ? "orb" : IsPortal ? "portal" : "pad", Colour: IsOrb ? ORB_ORBIT_COLOURS[Placed.id] : IsPortal ? PORTAL_PARTICLE_COLOURS[Placed.id] : PAD_COLOURS[Placed.id] })
				if (this.Sources.length >= MAX_OBJECTS) return
			}
		}
	}

	Update(Seconds: number) {
		this.Canvas.clear()
		if (!EditorParticleSettings.enabled || document.body.classList.contains("playtesting")) return
		this.Elapsed += Seconds
		if (this.FramesUntilScan-- <= 0) {
			this.Scan()
			this.FramesUntilScan = RESCAN_FRAMES
		}
		const Canvas = this.Canvas
		for (const Source of this.Sources) {
			const Node = Source.Node
			if (Node.destroyed) continue
			const Cosine = Math.cos(Node.rotation)
			const Sine = Math.sin(Node.rotation)
			const Centre = { X: Node.x, Y: Node.y }
			if (Source.Kind === "orb") {
				for (let Index = 0; Index < 5; Index++) {
					const OrbitSpeed = 0.7 + (Index % 3) * 0.35
					const Angle = this.Elapsed * 4 * OrbitSpeed + (Index * Math.PI * 2) / 5
					const Radius = 17 + ((Index * 5) % 17) / 2
					const Size = 1.75 + (Index % 3) * 0.5
					Canvas.beginFill(Source.Colour, 0.5 + (Index % 4) * 0.12)
					Canvas.drawRect(Centre.X + Math.cos(Angle) * Radius - Size, Centre.Y + Math.sin(Angle) * Radius * 0.85 - Size, Size * 2, Size * 2)
					Canvas.endFill()
				}
			} else if (Source.Kind === "portal") {
				for (let Index = 0; Index < 14; Index++) {
					const Phase = (this.Elapsed * 1.3 + Index / 14 + (Node.x % 7) / 7) % 1
					const Angle = ((85 + ((Index * 137.5) % 190)) * Math.PI) / 180
					const Distance = (10 + ((Index * 53) % 40)) * (1 - Phase) + 6
					const LocalX = Math.cos(Angle) * Distance
					const LocalY = Math.sin(Angle) * Distance
					const Size = 3.5 * (1 - Phase * 0.8)
					Canvas.beginFill(Source.Colour, 0.5 * (1 - Phase))
					Canvas.drawRect(Centre.X + LocalX * Cosine - LocalY * Sine - Size, Centre.Y + LocalX * Sine + LocalY * Cosine - Size, Size * 2, Size * 2)
					Canvas.endFill()
				}
			} else {
				for (let Index = 0; Index < 6; Index++) {
					const Phase = (this.Elapsed * 1.6 + Index / 6) % 1
					const LocalX = ((Index * 37) % 20) - 10
					const LocalY = 4 + Phase * 22
					const Size = 3.5 * (1 - Phase)
					Canvas.beginFill(Source.Colour, 0.7 * (1 - Phase))
					Canvas.drawRect(Centre.X + LocalX * Cosine - LocalY * Sine - Size, Centre.Y + LocalX * Sine + LocalY * Cosine - Size, Size * 2, Size * 2)
					Canvas.endFill()
				}
			}
		}
	}
}
