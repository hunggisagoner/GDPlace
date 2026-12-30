// The look of each gamemode (real Geometry Dash icons, tinted with the default colours)
import * as PIXI from "pixi.js"
import RIGS from "../playerRigs.json"

export function buildIcon(Target: PIXI.Container, mode: string) {
	const Result: { rig: { kind: "robot" | "spider"; holders: PIXI.Container[] } | null; flames: { sprite: PIXI.Sprite; growth: number }[] } = { rig: null, flames: [] }
		const part = (name: string, tint: number, x = 0, y = 0, k = 0.5, alpha = 1) => {
			const s = PIXI.Sprite.from(`/gd/player/${name}.png`)
			s.anchor.set(0.5)
			s.scale.set(k, -k) // the editor world is drawn upside down: this keeps the icon upright
			s.position.set(x, y)
			s.tint = tint
			s.alpha = alpha
			Target.addChild(s)
		}
		const G = 0x7dff00,
			C = 0x00ffff
		// robot / spider: all their parts (legs, head, torso) placed like in the game's idle pose
		const rig = (kind: "robot" | "spider") => {
			const holders: PIXI.Container[] = []
			Target.sortableChildren = true
			for (const p of (RIGS as any)[kind].parts) {
				const holder = new PIXI.Container()
				for (const [name, off, tint] of [[p.t, p.o, G], [p.t2, p.o2, C]] as any) {
					if (!name) continue
					const s = PIXI.Sprite.from(`/gd/player/parts/${name}`)
					s.anchor.set(0.5)
					s.scale.set(0.5, -0.5)
					s.position.set(off[0] / 2, off[1] / 2)
					s.tint = tint
					holder.addChild(s)
				}
				holders.push(holder)
				Target.addChild(holder)
			}
			Result.rig = { kind, holders }
		}
		if (mode === "cube") (part("cube_1", G), part("cube_2", C))
		else if (mode === "ship") (part("cube_1", G, 3.5, 2.7, 0.232), part("cube_2", C, 3.5, 2.7, 0.232), part("jet_1", G, 0, -1, 0.2), part("jet_2", C, 0, 0, 0.2)) // lined up like the game's jetpack
		else if (mode === "ball") (part("ball_1", G, 0, 0, 0.43), part("ball_2", C, 0, 0, 0.43)) // 71px art -> 30 units, like the hitbox
		else if (mode === "ufo") {
			// the bottom of the saucer rests on the bottom of the hitbox; the little cube sits BEHIND the saucer (a bit lower), the glass dome goes over everything
			part("cube_1", G, 0, 3, 0.26)
			part("cube_2", C, 0, 3, 0.26)
			part("ufo_1", G, 0, -7)
			part("ufo_2", C, 0, -7)
			part("ufo_3", 0xffffff, 0, 7.5, 0.5, 0.6)
		} else if (mode === "wave") (part("dart_1", G, 0, 0, 0.5), part("dart_2", C, 0, 0, 0.5))
		else if (mode === "swing") {
			// the reference engine's three fireBoost jets, under the icon: [x, y, turn]
			for (const [x, y, Turn] of [[-16.5, 0, -Math.PI / 2], [-14, 11.5, (-3 * Math.PI) / 4], [-14, -11.5, -Math.PI / 4]]) {
				const Flame = PIXI.Sprite.from("/gd/player/fireBoost_001.png")
				Flame.anchor.set(0.5, 0)
				Flame.position.set(x, y)
				Flame.rotation = Turn
				Flame.visible = false
				Target.addChild(Flame)
				Result.flames.push({ sprite: Flame, growth: 0 })
			}
			part("swing_1", G), part("swing_2", C), part("swing_3", 0xffffff, 0, 0, 0.5, 0.8)
		}
		else rig(mode === "robot" ? "robot" : "spider")
	return Result
}
