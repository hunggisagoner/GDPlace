// Other players in the playtest: a WebSocket to the live room of the worker (see LiveRoom in worker/index.js),
// their icons in the level and their names (chat font, badge, name colour) on top of the screen.
import * as PIXI from "pixi.js"
import { buildIcon, poseRig, stepFlames, type Rig } from "./playerIcon"
import { trailParticles, landingParticles, jumpParticles, P1, P2, type Body, type Spawn } from "./playerFx"
import { Ribbon, SpiderDash } from "./playtestFx"
import { pixiApp } from "./app"
import { nameCss, parseNameStyle } from "../utils/nameStyle"

export type LiveState = [x: number, y: number, rot: number, mode: string, flags: number]
type Info = { id: number; name: string; badge: number; color: string | null; s?: LiveState | null }
type Fx = {
	wave: Ribbon; streak: Ribbon; line: Ribbon; dash: SpiderDash
	rig: Rig | null; flames: { sprite: PIXI.Sprite; growth: number }[]
	time: number; acc: number; gdir: number; dead: boolean; onGround: boolean; vx: number; vy: number
}
type Other = Info & { icon: PIXI.Container | null; tag: HTMLDivElement; mode: string; x: number; y: number; at: number; fx: Fx | null }
// what the playtest lends to draw the others: the effect layer, its particles and its death explosion
export type Tools = { fx: PIXI.Container; spawn: Spawn; explode: (x: number, y: number) => void }

const BADGES = ["", "mod", "elder", "leaderboard", "rate"]
const SEND_EVERY = 66 // ms
const STALE = 4000 // no news for this long: not shown

export class Multiplayer {
	private socket: WebSocket | null = null
	private others = new Map<number, Other>()
	private layer: HTMLDivElement | null = null
	private retryAt = 0
	private sentAt = 0
	private sent = ""

	open() {
		if (this.socket || Date.now() < this.retryAt) return
		const Socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/live`)
		this.socket = Socket
		this.sent = ""
		Socket.onmessage = (Event) => {
			if (this.socket === Socket) this.receive(JSON.parse(Event.data))
		}
		Socket.onclose = () => {
			if (this.socket !== Socket) return
			this.socket = null
			this.retryAt = Date.now() + 10000 // the server is not reachable: try again later
			this.clear()
		}
	}

	close() {
		const Socket = this.socket
		this.socket = null
		Socket?.close()
		this.clear()
		this.layer?.remove()
		this.layer = null
		this.retryAt = 0
	}

	// about 15 times a second while something changes, once a second otherwise
	send(State: LiveState | null) {
		const Now = Date.now()
		if (this.socket?.readyState !== WebSocket.OPEN || Now - this.sentAt < SEND_EVERY) return
		const Text = JSON.stringify({ s: State && [Math.round(State[0]), Math.round(State[1]), Math.round(State[2] * 100) / 100, State[3], State[4]] })
		if (Text === this.sent && Now - this.sentAt < 1000) return
		this.sent = Text
		this.sentAt = Now
		this.socket.send(Text)
	}

	private receive(Message: any) {
		if (Message.t === "hi") for (const Player of Message.players as Info[]) this.add(Player)
		else if (Message.t === "join") this.add(Message.p)
		else if (Message.t === "leave") this.remove(Message.id)
		else if (Message.t === "s") {
			const Other = this.others.get(Message.id)
			if (Other) {
				Other.s = Message.s
				Other.at = Date.now()
			}
		}
	}

	private add(Player: Info) {
		this.remove(Player.id)
		if (!this.layer) {
			this.layer = document.createElement("div")
			this.layer.style.cssText = "position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:4"
			document.body.appendChild(this.layer)
		}
		const tag = document.createElement("div")
		tag.style.cssText = "position:absolute;display:none;align-items:center;gap:4px;transform:translate(-50%,-100%);white-space:nowrap;font:16px chatFont,sans-serif;filter:drop-shadow(1px 1px 1px #000)"
		if (BADGES[Player.badge]) {
			const Badge = document.createElement("img")
			Badge.src = `/ui/badge/${BADGES[Player.badge]}.png`
			Badge.style.height = "1.2em"
			tag.appendChild(Badge)
		}
		const Name = document.createElement("span")
		Name.style.cssText = nameCss(parseNameStyle(Player.color))
		Name.textContent = Player.name
		tag.appendChild(Name)
		this.layer.appendChild(tag)
		this.others.set(Player.id, { ...Player, tag, icon: null, fx: null, mode: "", x: NaN, y: NaN, at: Date.now() })
	}

	private remove(Id: number) {
		const Other = this.others.get(Id)
		if (!Other) return
		if (Other.icon && !Other.icon.destroyed) Other.icon.destroy({ children: true })
		Other.tag.remove()
		if (Other.fx) {
			for (const Trail of [Other.fx.wave, Other.fx.streak, Other.fx.line]) Trail.destroy()
			Other.fx.dash.clear()
		}
		this.others.delete(Id)
	}

	private clear() {
		for (const Id of [...this.others.keys()]) this.remove(Id)
	}

	draw(ed: any, Seconds: number, Running: boolean, Tools: Tools) {
		const Canvas = pixiApp.app.view
		const Box = Canvas.getBoundingClientRect()
		const Scale = Box.width / pixiApp.app.screen.width
		const Point = new PIXI.Point()
		for (const Other of this.others.values()) {
			const State = Other.s
			if (!State || Date.now() - Other.at > STALE) {
				Other.tag.style.display = "none"
				if (Other.icon) Other.icon.visible = false
				for (const Trail of Other.fx ? [Other.fx.wave, Other.fx.streak, Other.fx.line] : []) Trail.clear()
				Other.x = NaN
				continue
			}
			const [x, y, rot, mode, flags] = State
			const gdir = flags & 1 ? -1 : 1
			const facing = flags & 4 ? -1 : 1
			const onGround = !!(flags & 8)
			const dead = !!(flags & 64)
			if (!Other.icon) {
				Other.icon = new PIXI.Container()
				Other.icon.parentGroup = ed.layerGroup
				Other.icon.zOrder = 390
				Other.icon.alpha = 0.75
				ed.addChild(Other.icon)
			}
			if (!Other.fx) {
				Other.fx = { wave: new Ribbon(0.6, 7, 1, 14), streak: new Ribbon(0.25, 7, 0.7), line: new Ribbon(3, 1.6, 0.95, 0, PIXI.BLEND_MODES.NORMAL), dash: new SpiderDash(), rig: null, flames: [], time: 0, acc: 0, gdir, dead, onGround, vx: 0, vy: 0 }
				Other.fx.line.attach(Tools.fx)
				Other.fx.wave.attach(Tools.fx)
				Other.fx.streak.attach(Tools.fx)
			}
			const Fx = Other.fx
			const Trails = [Fx.wave, Fx.streak, Fx.line]
			if (Other.mode !== mode) {
				for (const Child of Other.icon.removeChildren()) Child.destroy({ children: true })
				Other.icon.sortableChildren = false
				const Icon = buildIcon(Other.icon, mode)
				Fx.rig = Icon.rig && { ...Icon.rig, time: 0, anim: "" }
				Fx.flames = Icon.flames
				Other.mode = mode
			}
			// glide between updates, jump when far (teleport, respawn)
			const Far = !(Math.hypot(x - Other.x, y - Other.y) < 200)
			const Flipped = gdir !== Fx.gdir
			if (mode === "spider" && Flipped && !Far && !dead && Running) {
				// the spider teleports: no gliding, the dash line instead
				Fx.dash.start(Tools.fx, x, Other.y, y, facing, 0xbcff80)
				for (const Trail of Trails) Trail.cut()
				Other.y = y
			}
			if (Far) {
				for (const Trail of Trails) Trail.cut()
				;(Other.x = x), (Other.y = y)
			}
			const Blend = Math.min(1, Seconds * 18)
			const Before = { x: Other.x, y: Other.y }
			Other.x += (x - Other.x) * Blend
			Other.y += (y - Other.y) * Blend
			const Falling = Fx.vy * gdir <= 0
			if (Seconds > 0) (Fx.vx = (Other.x - Before.x) / Seconds), (Fx.vy = (Other.y - Before.y) / Seconds)
			const Size = flags & 2 ? 0.6 : 1
			Other.icon.visible = !dead
			Other.icon.position.set(Other.x, Other.y)
			Other.icon.scale.set(Size * facing, Size * (mode === "ball" || mode === "swing" ? 1 : gdir))
			Other.icon.rotation = rot
			if (Running) {
				const Body: Body = { x: Other.x, y: Other.y, mode, gdir, facing, mini: !!(flags & 2), half: 15 * Size, onGround, boost: !!(flags & 16) }
				if (dead && !Fx.dead) Tools.explode(x, y)
				Fx.wave.update(Seconds, Other.x, Other.y, !dead && mode === "wave", P1)
				Fx.line.update(Seconds, Other.x, Other.y, !dead, P1)
				const Streaks = !!(flags & 32) || mode === "ship" || mode === "ufo" || ((mode === "ball" || mode === "robot") && !onGround)
				const Back = mode === "ship" || mode === "ufo" ? 10 * facing : 0
				Fx.streak.update(Seconds, Other.x - Back, Other.y, !dead && mode !== "wave" && Streaks, P2)
				if (!dead) {
					if (onGround && !Fx.onGround) landingParticles(Tools.spawn, Body, 4)
					// dust only while moving
					Fx.acc = !onGround || Math.abs(Fx.vx) > 20 || mode === "ship" || mode === "ufo" ? trailParticles(Tools.spawn, Body, Fx.acc + Seconds) : 0
					// a UFO jump shows as a sudden turn to going "up"
					jumpParticles(Tools.spawn, Body, !onGround && Falling && Fx.vy * gdir > 0)
					stepFlames(Fx.flames, gdir, Seconds, (Fx.time += Seconds))
					if (Fx.rig) poseRig(Fx.rig, !onGround ? (Fx.vy * gdir > 0 ? "jump" : "fall") : Math.abs(Fx.vx) > 20 ? "run" : "idle", Seconds)
				}
				Fx.dash.update(Seconds)
				Fx.gdir = gdir
				Fx.dead = dead
				Fx.onGround = onGround
			}
			Point.set(Other.x, Other.y)
			const Screen = ed.toGlobal(Point)
			Other.tag.style.display = dead ? "none" : "flex"
			Other.tag.style.left = `${Box.left + Screen.x * Scale}px`
			Other.tag.style.top = `${Box.top + Screen.y * Scale - 24 * Size * ed.zoom() * Scale}px`
		}
	}
}
