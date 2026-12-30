// movement effects of playtest: the wave trail, the streak behind flying icons and the spider teleport,
// with the numbers of the reference engine (player.js). World units, y points up.
import * as PIXI from "pixi.js"

type Point = { x: number; y: number; age: number; cut: boolean }

// a ribbon that fades from the player backwards
export class Ribbon {
	private points: Point[] = []
	private gap = true
	private Graphics = new PIXI.Graphics()

	constructor(private life: number, private width: number, private alpha: number, private glow = 0, blend = PIXI.BLEND_MODES.ADD) {
		this.Graphics.blendMode = blend
	}

	attach(Parent: PIXI.Container) {
		Parent.addChildAt(this.Graphics, 0)
	}

	clear() {
		this.points = []
		this.gap = true
		this.Graphics.clear()
	}

	destroy() {
		this.Graphics.destroy()
	}

	// stop the line here: the next point does not join the ones before it (teleports)
	cut() {
		this.gap = true
	}

	update(dt: number, x: number, y: number, active: boolean, colour: number) {
		for (const P of this.points) P.age += dt / this.life
		this.points = this.points.filter((P) => P.age < 1)
		if (active) {
			const Last = this.points[this.points.length - 1]
			if (this.gap || !Last || Math.hypot(x - Last.x, y - Last.y) > 1) {
				this.points.push({ x, y, age: 0, cut: this.gap })
				this.gap = false
			}
		} else this.gap = true
		this.Graphics.clear()
		let Run: Point[] = []
		for (const P of this.points) {
			if (P.cut) {
				this.draw(Run, colour)
				Run = []
			}
			Run.push(P)
		}
		if (active && Run.length) Run = [...Run, { x, y, age: 0, cut: false }]
		this.draw(Run, colour)
	}

	private draw(Points: Point[], colour: number) {
		const Run = Points.filter((P, i) => !i || Math.hypot(P.x - Points[i - 1].x, P.y - Points[i - 1].y) > 0.01)
		if (Run.length < 2) return
		const Normals = Run.slice(1).map((P, i) => {
			const dx = P.x - Run[i].x, dy = P.y - Run[i].y, Length = Math.hypot(dx, dy)
			return { x: -dy / Length, y: dx / Length }
		})
		// one offset per point (mitred), so the corners of the wave stay sharp
		const Offsets = Run.map((_, i) => {
			const a = Normals[Math.max(0, i - 1)], b = Normals[Math.min(i, Normals.length - 1)]
			let x = a.x + b.x, y = a.y + b.y
			const Length = Math.hypot(x, y)
			if (Length < 0.01) (x = b.x), (y = b.y)
			else (x /= Length), (y /= Length)
			const Miter = 1 / Math.max(0.5, x * b.x + y * b.y)
			return { x: x * Miter, y: y * Miter }
		})
		for (const [Width, Alpha] of [[this.glow, this.alpha * 0.3], [this.width, this.alpha]]) {
			if (!Width) continue
			for (let i = 1; i < Run.length; i++) {
				const A = Run[i - 1], B = Run[i], a = Offsets[i - 1], b = Offsets[i], h = Width / 2
				const Fade = Alpha * Math.max(0, 1 - (A.age + B.age) / 2)
				if (Fade <= 0.01) continue
				this.Graphics.beginFill(colour, Fade)
				this.Graphics.drawPolygon([A.x + a.x * h, A.y + a.y * h, B.x + b.x * h, B.y + b.y * h, B.x - b.x * h, B.y - b.y * h, A.x - a.x * h, A.y - a.y * h])
				this.Graphics.endFill()
			}
		}
	}
}

type Burst = { node: PIXI.Container; t: number; duration: number; step: (k: number) => void }

// spider teleport: the dash line (8 game frames) and a flash where it left and where it lands
export class SpiderDash {
	private bursts: Burst[] = []

	start(Parent: PIXI.Container, x: number, from: number, to: number, facing: number, tint: number) {
		const Frames = Array.from({ length: 8 }, (_, i) => PIXI.Texture.from(`/gd/fx/spiderDash_00${i + 1}.png`))
		const Line = new PIXI.Sprite(Frames[0])
		Line.anchor.set(0.5)
		Line.position.set(x, (from + to) / 2)
		Line.rotation = Math.atan2(from - to, 0) // the thick end of the art is where the spider lands
		Line.tint = tint
		const Length = Math.max(48, Math.abs(to - from) * 1.1)
		this.add(Parent, Line, 0.5, (k) => {
			Line.texture = Frames[Math.min(7, Math.floor(k * 8))]
			Line.width = Length
			Line.height = 17
			Line.alpha = 1 - k
		})
		const Flash = (y: number, radius: number, alpha: number, scale: number, end: number, drift: number, duration: number) => {
			const Circle = new PIXI.Graphics()
			Circle.beginFill(tint).drawCircle(0, 0, radius).endFill()
			Circle.blendMode = PIXI.BLEND_MODES.ADD
			this.add(Parent, Circle, duration, (k) => {
				const e = 1 - (1 - k) ** 3
				Circle.scale.set(scale + (end - scale) * e)
				Circle.alpha = alpha * (1 - e)
				Circle.position.set(x + drift * e, y)
			})
		}
		Flash(from, 15, 0.45, 0.85, 0.03, 0, 0.3)
		Flash(to, 22, 1, 1.25, 0.05, -14 * facing, 0.4)
	}

	private add(Parent: PIXI.Container, node: PIXI.Container, duration: number, step: (k: number) => void) {
		step(0)
		Parent.addChild(node)
		this.bursts.push({ node, t: 0, duration, step })
	}

	update(dt: number) {
		this.bursts = this.bursts.filter((B) => {
			B.t += dt
			if (B.t >= B.duration) {
				B.node.destroy()
				return false
			}
			B.step(B.t / B.duration)
			return true
		})
	}

	clear() {
		for (const B of this.bursts) B.node.destroy()
		this.bursts = []
	}
}

// "Hitbox trail" setting: the player's box along the way it went, and a cross where it died.
// The last attempt stays on screen until the next one ends, so the crash can be looked at.
export class HitboxTrail {
	private attempts: { node: PIXI.Container; boxes: PIXI.Graphics; path: PIXI.Graphics; last: { x: number; y: number } | null; tip: { x: number; y: number } | null; count: number }[] = []

	private current(Parent: PIXI.Container) {
		const Open = this.attempts[this.attempts.length - 1]
		if (Open && !Open.node.name) return Open
		const node = new PIXI.Container()
		const boxes = new PIXI.Graphics()
		const path = new PIXI.Graphics()
		node.addChild(boxes, path)
		Parent.addChild(node)
		this.attempts.push({ node, boxes, path, last: null, tip: null, count: 0 })
		while (this.attempts.length > 2) this.attempts.shift()!.node.destroy({ children: true })
		return this.attempts[this.attempts.length - 1]
	}

	// the green path, drawn piece by piece so that it stays after the playtest
	private line(A: HitboxTrail["attempts"][number], x: number, y: number) {
		if (A.tip && Math.hypot(x - A.tip.x, y - A.tip.y) < 3) return
		if (A.tip) A.path.lineStyle({ width: 1.6, color: 0x7dff00 }).moveTo(A.tip.x, A.tip.y).lineTo(x, y)
		A.tip = { x, y }
	}

	add(Parent: PIXI.Container, x: number, y: number, half: number) {
		const A = this.current(Parent)
		this.line(A, x, y)
		if (A.last && Math.hypot(x - A.last.x, y - A.last.y) < 3) return
		A.last = { x, y }
		if (++A.count > 2400) {
			// a very long run: start the drawing again instead of growing forever
			A.boxes.clear()
			A.path.clear()
			A.count = 0
		}
		A.boxes.lineStyle({ width: 1, color: 0xff0000, alpha: 0.6, native: true }).drawRect(x - half, y - half, half * 2, half * 2)
	}

	// the attempt ended here: a big red cross filling the hitbox
	die(Parent: PIXI.Container, x: number, y: number, half: number) {
		const A = this.current(Parent)
		this.line(A, x, y)
		const Cross = PIXI.Sprite.from("/gd/fx/d_cross_01_001.png")
		Cross.anchor.set(0.5)
		Cross.scale.set((half * 2) / 88, -(half * 2) / 88) // the picture is 88 px wide
		Cross.position.set(x, y)
		Cross.tint = 0xff3c00
		A.node.addChild(Cross)
		A.node.name = "done"
	}

	clear() {
		for (const A of this.attempts) A.node.destroy({ children: true })
		this.attempts = []
	}
}
