// Playtest: a small platformer that runs right inside the editor (no iframe, no other engine). It reads the objects
// the editor has loaded, uses src/hitboxes.json for collisions, and moves a cube with the keyboard / touch buttons.
import { ObjectIndex, type Entry } from "./playtestIndex"
import { Ribbon, SpiderDash, HitboxTrail } from "./playtestFx"
import { TRIGGER_FORMS } from "./triggerForms"
import { EaseProgress } from "./easing"
import { ORB_ORBIT_COLOURS, PORTAL_PARTICLE_COLOURS, ACTIVATION_COLOURS } from "./editorParticles"
import * as PIXI from "pixi.js"
import HITBOXES from "../hitboxes.json"
import { pixiApp, DEFAULT_BG_COLOR } from "./app"
import { vec } from "../utils/vector"
import { settings, getMusicVolume } from "../settings/settings"
import { levelSettings } from "../backend/state"
import { get } from "svelte/store"
import RIGS from "../playerRigs.json"
import BOOM from "../explosion.json"
import { refreshChunk } from "../backend/database"

// GDWeb default player colours (primary / secondary)
const P1 = 0x7dff00
const P2 = 0x00ffff

// Physics ported from the reference engine (core/player.js + utils/config.js). Its velocities are "pixels per frame" in a world
// whose blocks are 60 px and whose vertical scale factor d is 0.9; ours has 30-unit blocks and runs in seconds, so
// V converts a reference engine velocity and ACC a reference engine acceleration (per frame squared) to units per second.
const V = 0.9 * 60 * 0.5 // 27
const ACC = 0.9 * 60 * 60 * 0.5 // 1620
const P = 1.916398 // the reference engine base gravity (the "p" constant)
const SPEED = 311.58 // units per second (GD normal speed)
const GRAVITY = P * ACC
const FALL_MAX = 30 * V // terminal velocity of the cube, ball, robot and spider
const HALF = 15 // the cube is 30 x 30
const PIXELATE_FRAGMENT = `
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform vec4 filterArea;
uniform float uSize;
void main(void) {
	vec2 Step = uSize / filterArea.xy;
	vec2 Coord = (floor(vTextureCoord / Step) + 0.5) * Step;
	gl_FragColor = texture2D(uSampler, Coord);
}`
const CHROMATIC_FRAGMENT = `
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform vec4 filterArea;
uniform float uAmount;
void main(void) {
	vec2 Offset = vec2(uAmount, 0.0) / filterArea.xy;
	vec4 Centre = texture2D(uSampler, vTextureCoord);
	float Red = texture2D(uSampler, vTextureCoord + Offset).r;
	float Blue = texture2D(uSampler, vTextureCoord - Offset).b;
	gl_FragColor = vec4(Red, Centre.g, Blue, Centre.a);
}`
const BULGE_FRAGMENT = `
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform vec4 filterArea;
uniform float uAmount;
void main(void) {
	vec2 Offset = vTextureCoord - 0.5;
	float Distance = length(Offset * vec2(filterArea.x / filterArea.y, 1.0));
	float Pull = 1.0 - uAmount * (1.0 - smoothstep(0.0, 0.6, Distance));
	gl_FragColor = texture2D(uSampler, 0.5 + Offset * Pull);
}`
const LENS_FRAGMENT = `
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform vec4 filterArea;
uniform float uRadius;
void main(void) {
	float Distance = length((vTextureCoord - 0.5) * vec2(filterArea.x / filterArea.y, 1.0));
	vec4 Colour = texture2D(uSampler, vTextureCoord);
	float Inside = 1.0 - smoothstep(uRadius, uRadius + 0.05, Distance);
	gl_FragColor = vec4(Colour.rgb * Inside, Colour.a);
}`
const GLITCH_FRAGMENT = `
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform float uAmount;
float Hash(float Seed) {
	return fract(sin(Seed * 91.345) * 47453.5453);
}
void main(void) {
	float Band = floor(vTextureCoord.y * 24.0);
	float Shift = (Hash(Band) - 0.5) * uAmount * 0.02 * step(0.6, Hash(Band + 7.0));
	gl_FragColor = texture2D(uSampler, vec2(vTextureCoord.x + Shift, vTextureCoord.y));
}`
const SHOCKWAVE_FRAGMENT = `
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform vec4 filterArea;
uniform float uProgress;
void main(void) {
	vec2 Offset = (vTextureCoord - 0.5) * vec2(filterArea.x / filterArea.y, 1.0);
	float Distance = length(Offset);
	float Ring = uProgress * 0.9;
	float Strength = exp(-pow((Distance - Ring) * 12.0, 2.0)) * (1.0 - uProgress) * 0.05;
	vec2 Direction = Distance > 0.0 ? Offset / Distance : vec2(0.0);
	gl_FragColor = texture2D(uSampler, vTextureCoord - Direction * Strength);
}`
const SHOCKLINE_FRAGMENT = `
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform float uProgress;
void main(void) {
	float Distance = abs(vTextureCoord.x - uProgress);
	float Strength = exp(-pow(Distance * 14.0, 2.0)) * (1.0 - uProgress) * 0.05;
	gl_FragColor = texture2D(uSampler, vec2(vTextureCoord.x - sign(vTextureCoord.x - uProgress) * Strength, vTextureCoord.y));
}`
const CHROMATIC_GLITCH_FRAGMENT = `
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform vec4 filterArea;
uniform float uAmount;
float Hash(float Seed) {
	return fract(sin(Seed * 91.345) * 47453.5453);
}
void main(void) {
	float Band = floor(vTextureCoord.y * 24.0);
	float Shift = (Hash(Band) - 0.5) * uAmount * 0.02 * step(0.6, Hash(Band + 7.0));
	vec2 Offset = vec2(uAmount, 0.0) / filterArea.xy;
	vec2 Base = vec2(vTextureCoord.x + Shift, vTextureCoord.y);
	vec4 Centre = texture2D(uSampler, Base);
	gl_FragColor = vec4(texture2D(uSampler, Base + Offset).r, Centre.g, texture2D(uSampler, Base - Offset).b, Centre.a);
}`
const SPLIT_FRAGMENT = `
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform float uSplit;
void main(void) {
	float Along = vTextureCoord.x < uSplit ? vTextureCoord.x / uSplit : (vTextureCoord.x - uSplit) / (1.0 - uSplit);
	gl_FragColor = texture2D(uSampler, vec2(Along, vTextureCoord.y));
}`
const VIEW_HEIGHT = 360 // world units visible from top to bottom
// gravity and jump start speed depend on the speed portal (_gdSpeedConsts in player.js); `speed` is in units per second
const speedConsts = (speed: number) => {
	if (speed < 280) return { grav: 1.880398, yStart: 21.240064 }
	if (speed < 350) return { grav: P, yStart: 22.360064 }
	if (speed < 430) return { grav: 1.914398, yStart: 22.840064 }
	return { grav: 1.922398, yStart: 22.460064 }
}
const PAD_IDS = new Set([35, 140, 1332]) // yellow, pink, red pads (blue pad 67 below)
const ORB_IDS = new Set([36, 141, 1333]) // yellow, pink, red orbs (blue 84, green 1022, black 1330 below)
const FLIP_PADS = new Set([67]) // blue pad: flips gravity and launches
const DASH_ORBS = new Set([1704, 1751]) // green / pink dash: a quick burst forward
const SPEEDS: Record<number, number> = { 200: 251.16, 201: 311.58, 202: 387.42, 203: 468, 1334: 576 } // speed portals
const SIZE_PORTALS: Record<number, boolean> = { 99: false, 101: true } // normal / mini
const MIRROR_PORTALS = new Set([45, 46]) // only change the look of the level in the real game: nothing to do here

const CEIL = Infinity // no invisible ceiling: you can fly as high as you like
// gamemode portals (wave 660 and swing 1933 are not playable here: the portal stays, but it does nothing)
const ApplyHsv = (Hex: number, Shift: { Hue: number; Saturation: number; Brightness: number; SaturationAdd: boolean; BrightnessAdd: boolean }) => {
	const Red = ((Hex >> 16) & 255) / 255
	const Green = ((Hex >> 8) & 255) / 255
	const Blue = (Hex & 255) / 255
	const Max = Math.max(Red, Green, Blue)
	const Min = Math.min(Red, Green, Blue)
	const Delta = Max - Min
	let Hue = 0
	if (Delta > 0) {
		if (Max === Red) Hue = ((Green - Blue) / Delta + 6) % 6
		else if (Max === Green) Hue = (Blue - Red) / Delta + 2
		else Hue = (Red - Green) / Delta + 4
		Hue *= 60
	}
	let Saturation = Max === 0 ? 0 : Delta / Max
	let Brightness = Max
	Hue = (((Hue + Shift.Hue) % 360) + 360) % 360
	Saturation = Math.min(1, Math.max(0, Shift.SaturationAdd ? Saturation + Shift.Saturation - 1 : Saturation * Shift.Saturation))
	Brightness = Math.min(1, Math.max(0, Shift.BrightnessAdd ? Brightness + Shift.Brightness - 1 : Brightness * Shift.Brightness))
	const Chroma = Brightness * Saturation
	const Sector = Hue / 60
	const Second = Chroma * (1 - Math.abs((Sector % 2) - 1))
	const Base = Brightness - Chroma
	const Parts = [[Chroma, Second, 0], [Second, Chroma, 0], [0, Chroma, Second], [0, Second, Chroma], [Second, 0, Chroma], [Chroma, 0, Second]][Math.floor(Sector) % 6]
	return (Math.round((Parts[0] + Base) * 255) << 16) | (Math.round((Parts[1] + Base) * 255) << 8) | Math.round((Parts[2] + Base) * 255)
}
const ColourChannelTarget = (Channel: number) => (Channel === 1000 ? 0 : Channel === 1001 || Channel === 1009 ? 1 : Channel > 0 && Channel < 1000 ? 10000 + Channel : -1)
const ColourTargetOf = (o: import("./object").GDObject) => ColourChannelTarget(o.TriggerValue(1, o.startMode ? 1001 : 1000))
/** where a pulse on a colour channel is kept: background and ground have their own slot, every other channel 10000 + id */
const PulseSlot = (Channel: number) => {
	const Slot = ColourChannelTarget(Channel)
	if (Slot >= 0) return Slot
	return [1002, 1003, 1004, 1005, 1006, 1013, 1014].includes(Channel) ? 10000 + Channel : -1
}
type ColourEntry = { x: number; y: number; hex: number; target: number; dur: number; CopyTarget: number; Hsv: { Hue: number; Saturation: number; Brightness: number; SaturationAdd: boolean; BrightnessAdd: boolean } | null; Touch: boolean; Spawn: boolean; Multi: boolean; group: number; Fired: boolean; Inside: boolean }
const PORTALS: Record<number, Mode> = { 12: "cube", 13: "ship", 47: "ball", 111: "ufo", 745: "robot", 1331: "spider", 660: "wave", 1933: "swing" }
const GRAVITY_PORTALS: Record<number, number> = { 10: 1, 11: -1 }
// group triggers: move (901), toggle (1049), alpha (1007), pulse (1006) and spawn (1268)
type GEvent = { owns?: number[]; own: number; x: number; kind: "move" | "toggle" | "alpha" | "pulse" | "spawn" | "rotate" | "scale" | "stop" | "random" | "shake" | "zoom" | "warp" | "hideplayer" | "showplayer" | "follow" | "followy" | "camoffset" | "gravity" | "viewrotate" | "pickup" | "instantcount" | "count" | "reverse" | "playercontrol" | "areaeffect" | "areastop" | "colourshader" | "camerastatic" | "entereffect" | "cameraedge" | "areaedit" | "touchtrigger"; control?: number; useControl?: boolean; hsv?: PulseState["hsv"]; copy?: number; fixed?: boolean; exclusive?: boolean; aim?: AimSetup; rate?: number; scaleFlags?: number; group: number; dx: number; dy: number; dur: number; on: boolean; a?: number; hex?: number; b?: number; c?: number; d?: number; e?: number; lockX?: boolean; lockY?: boolean; spawnOnly?: boolean; touchY?: number; ease?: number; TouchBoxX?: number; TouchBoxY?: number; Multi?: boolean; Once?: boolean; Fired?: boolean; Inside?: boolean }
const EnterEffectIds = new Set([22, 23, 24, 25, 26, 27, 28, 55, 56, 57, 58, 59])
/** touch / spawn / multi of the triggers with a GD style window. A spawned trigger saved without "multi" keeps firing every time */
const Activation = (o: any, Touch: number, Spawn: number, Multi: number) => {
	const Touched = o.TriggerValue(Touch, 0) > 0
	const Spawned = o.TriggerValue(Spawn, 0) > 0
	const Repeat = o.TriggerValue(Multi, 1) > 0
	return { spawnOnly: Spawned, TouchBoxX: Touched ? (o.x as number) : undefined, TouchBoxY: Touched ? (o.y as number) : undefined, Multi: Repeat, Once: Spawned && !Repeat }
}

type Tag = { owns?: number[]; control?: number; paused?: boolean }
type HsvShift = Parameters<typeof ApplyHsv>[1]
type PulseState = Tag & { hex: number; t: number; in: number; hold: number; out: number; part: number; hsv?: HsvShift; copy?: number; fixed?: boolean }
type AimSetup = { follow: boolean; dynamic: boolean; target: number; offset: number; player: boolean; center: number; bounds: number[]; spin?: number }
type AimState = Tag & AimSetup & { group: number; t: number; dur: number; ease: number; rate: number; from: number; reference: number; goal?: number }

/** how much of the pulse colour shows right now (0 to 1) */
const PulseStrength = (p: PulseState) => {
	if (p.t < p.in) return p.t / p.in
	if (p.t <= p.in + p.hold) return 1
	return p.out > 0 ? Math.max(0, 1 - (p.t - p.in - p.hold) / p.out) : 0
}

const GROUPLESS = new Set(["random", "shake", "zoom", "warp", "hideplayer", "showplayer", "camoffset", "viewrotate", "pickup", "instantcount", "count", "reverse", "playercontrol", "areaeffect", "areastop", "colourshader", "camerastatic", "entereffect", "cameraedge", "areaedit"])
const PULSE_COLOURS = [0xffffff, 0xff0000, 0xff8000, 0xffff00, 0x00ff00, 0x00ffff, 0x0066ff, 0x8000ff, 0xff00ff, 0x000000]
const PULSE_TIMES = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8] // seconds the pulse takes to fade back out
const SPAWN_DELAYS = [0, 0.25, 0.5, 1, 2, 3, 4, 6, 8, 10] // seconds before the spawned group's triggers run
const mixTint = (from: number, to: number, k: number) => {
	const c = (sh: number) => Math.round(((from >> sh) & 255) * (1 - k) + ((to >> sh) & 255) * k)
	return (c(16) << 16) | (c(8) << 8) | c(0)
}
export type Mode = "cube" | "ship" | "ball" | "ufo" | "robot" | "spider" | "wave" | "swing"

type Box = { cx: number; cy: number; w: number; h: number; rot: number; r: number; id: number; kind: string }

export type PlaytestState = "idle" | "running" | "paused"

export class Playtest {
	state: PlaytestState = "idle"
	// input (set by the page)
	left = false
	right = false
	jump = false

	private get half() {
		// boomlings.dev red box (normal / mini): wave 10 / 6, spider 27.5 / 16.5, everything else 30 / 18
		if (this.mode === "wave") return this.mini ? 3 : 5
		if (this.mode === "spider") return this.mini ? 8.25 : 13.75
		return this.mini ? 9 : HALF
	}
	private x = 0
	private y = HALF
	private vx = 0
	private vy = 0
	private onGround = false
	private wasGround = false
	private startX = 0
	private gdAccel = false // a pad / orb launch is faster than the normal ship / ufo limit: do not clamp it until it slows down
	private robotAcc = 0
	private robotJump = false
	private startModeIdx = 0
	private startSpeedIdx = 0
	private startFlags = 0
	private floorY = 0
	private ceilY = CEIL
	private lastPortalKey = ""
	// free mode with "Edit Camera Settings": how the camera follows the player
	private cam: { easing: number; padding: number; snap: boolean } | null = null
	private camY = 0
	private checkpoint: Mode | null = null // game mode saved by the last checkpoint (2063)
	private grounds: { floor: PIXI.TilingSprite; ceil: PIXI.TilingSprite; floorLine: PIXI.Sprite; ceilLine: PIXI.Sprite } | null = null
	private jumpedNow = false // this frame started with a new press
	private jumpBlocked = false // inside a J block: holding the button does not jump again
	private exits: { x: number; y: number }[] = [] // teleport exits (749)
	private startY = 0 // 0 = on the ground
	private ends: number[] = []
	// colour triggers (899): the main colour is the target colour; startMode 0 = background, 1 = ground; startSpeed = fade time
	private triggers: ColourEntry[] = []
	private TouchColours: ColourEntry[] = []
	private TouchGroupEvents: GEvent[] = []
	private SpawnColours = new Map<number, ColourEntry[]>()
	private trigI = 0
	// group triggers: move (901) and toggle (1049) act on every object that has the target group id
	private gEvents: GEvent[] = []
	// pulse trigger (1006): the group is tinted with a colour that fades back out; spawn trigger (1268): fires the triggers that belong to its target group
	private gPulse = new Map<number, PulseState[]>()
	private gAims: AimState[] = []
	private gChannelPulses = new Map<number, PulseState[]>()
	private gSclY = new Map<number, number>()
	private gOnlyMove = new Set<number>() // scaled "only move": the objects spread out but keep their size
	private gTurnAxes = new Set<number>() // scaled with "relative rotation": the x / y axes turn with the group
	private TouchControls: GEvent[] = []
	private WasHeld = false
	private gPivot = new Map<number, number>() // group -> the group it turns / scales around
	private gLockRot = new Set<number>()
	private shakeEvery = 0
	private shakeClock = 0
	private shakeX = 0
	private shakeY = 0
	private gSpawns: { group: number; t: number; dur: number }[] = []
	private spawnPool = new Map<number, GEvent[]>()
	private gDirty = false
	private gEvI = 0
	private gOff = new Map<number, { x: number; y: number }>()
	private gHidden = new Set<number>()
	private gAlpha = new Map<number, number>()
	private gFades: { group: number; from: number; to: number; t: number; dur: number }[] = []
	private gTweens: { group: number; kind: "rot" | "scl" | "sclY"; from: number; to: number; t: number; dur: number; ease: number; rate?: number; owns?: number[]; control?: number; paused?: boolean }[] = []
	private gFollows: { group: number; src: number; t: number; dur: number; xm: number; ym: number; last: { x: number; y: number }; paused?: boolean }[] = []
	private gFollowY: { group: number; t: number; dur: number; speed: number; delay: number; max: number; lastY: number }[] = []
	private camOff = { x: 0, y: 0 }
	private camFrom = { x: 0, y: 0 }
	private camTo = { x: 0, y: 0 }
	private camT = 0
	private camEase = 0
	private camEaseRate = 0
	private camDur = 0
	private gRot = new Map<number, number>()
	private gScl = new Map<number, number>()
	private shakeAmp = 0
	private shakeLeft = 0
	private ShaderFilters: PIXI.Filter[] = []
	private ShaderTweens = new Map<number, { From: number; To: number; Time: number; Duration: number; Ease: number }>()
	private ShaderValues = new Map<number, number>()
	private GroupAnchors = new Map<number, { x: number; y: number }>()
	private GroupParents = new Map<number, { x: number; y: number; obj: unknown }>() // the P button: pivot of rotate and scale
	private StaticGroup = 0
	private CameraEdges = { Group: 0, Left: false, Right: false, Up: false, Down: false }
	private AreaEffects: { group: number; Type: number; dx: number; dy: number; Length: number; Deadzone: number }[] = []
	private AreaTouched = false
	private EnterEffect = 22
	private ControlsReversed = false
	private MoveLocked = false
	private JumpLocked = false
	private ItemCounters = new Map<number, number>()
	private CountWatchers: GEvent[] = []
	private ViewRotation = 0
	private ViewRotationFrom = 0
	private ViewRotationTo = 0
	private ViewRotationTime = 0
	private ViewRotationEase = 0
	private ViewRotationEaseRate = 0
	private ViewRotationDuration = 0
	private zoomFrom = 1
	private zoomTo = 1
	private zoomT = 0
	private zoomEase = 0
	private zoomEaseRate = 0
	private zoomDur = 0
	private timeScale = 1
	private playerHidden = false
	private deathGroups: number[] = []
	private pendingDeath = false
	private gMoves: { group: number; fx: number; fy: number; tx: number; ty: number; t: number; dur: number; lx: boolean; ly: boolean; px: number; py: number }[] = []
	private fades: { target: number; from: number; to: number; t: number; dur: number }[] = []
	private cols = [DEFAULT_BG_COLOR, 0x0066ff]
	private endX = Infinity // x of the nearest End trigger (object 3600) ahead of the start
	private dead = 0 // seconds left until respawn
	private spin = 0
	private used = new Set<number>() // pads/orbs touched this jump
	private jumpEdge = false
	private mode: Mode = "cube"
	private gdir = 1 // 1 = gravity pulls down, -1 = up
	private mini = false
	private hb: PIXI.Graphics | null = null
	private hbKey = ""
	// the two player hitboxes, both the size the simulation really uses: yellow stays upright (collisions, hazards), red turns with the icon
	private hbSpin: PIXI.Graphics | null = null
	private drawHitbox() {
		if (!this.hb || !this.cube) return
		// keep the yellow box upright while the icon spins (the red one follows the icon)
		const c = this.cube
		this.hb.rotation = -c.rotation * Math.sign(c.scale.x * c.scale.y || 1)
		const key = `${this.half}|${this.mini}|${this.mode}`
		if (key === this.hbKey) return
		this.hbKey = key
		const k = 1 / (this.mini ? 0.6 : 1) // the cube container is scaled for mini: undo it
		const h = this.half * k
		this.hb.clear()
		this.hb.lineStyle({ width: 1, color: 0xffff00, native: true }).beginFill(0xffff00, 0.1).drawRect(-h, -h, h * 2, h * 2).endFill()
		if (!this.hbSpin) {
			this.hbSpin = new PIXI.Graphics()
			this.hbSpin.zIndex = 1001 // the red box is drawn over the yellow one
			c.addChild(this.hbSpin)
		}
		this.hbSpin.clear()
		if (this.mode !== "wave") this.hbSpin.lineStyle({ width: 1, color: 0xff0000, native: true }).drawRect(-h, -h, h * 2, h * 2)
	}
	private ObjectHitboxes: PIXI.Graphics | null = null
	private DrawObjectHitboxes() {
		if (!this.fx) return
		if (!settings.showHitboxes?.enabled) {
			if (this.ObjectHitboxes) {
				this.ObjectHitboxes.destroy()
				this.ObjectHitboxes = null
			}
			return
		}
		if (!this.ObjectHitboxes) {
			this.ObjectHitboxes = new PIXI.Graphics()
			this.ObjectHitboxes.zIndex = 900
			this.fx.addChild(this.ObjectHitboxes)
		}
		const Canvas = this.ObjectHitboxes
		Canvas.clear()
		for (const Thing of this.near()) {
			const Colour = Thing.kind === "hazard" ? 0xff0000 : Thing.kind === "solid" ? 0x0000ff : 0x00ff00
			Canvas.lineStyle({ width: 1, color: Colour, native: true }).beginFill(Colour, 0.15)
			if (Thing.r) Canvas.drawCircle(Thing.cx, Thing.cy, Thing.r)
			else {
				const Cosine = Math.cos(Thing.rot), Sine = Math.sin(Thing.rot)
				const Corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([SignX, SignY]) => {
					const LocalX = (SignX * Thing.w) / 2, LocalY = (SignY * Thing.h) / 2
					return [Thing.cx + LocalX * Cosine - LocalY * Sine, Thing.cy + LocalX * Sine + LocalY * Cosine]
				})
				Canvas.drawPolygon(Corners)
			}
			Canvas.endFill()
		}
	}
	private ActivationColours = ACTIVATION_COLOURS
	private OrbitGraphics: PIXI.Graphics | null = null
	private OrbitAngle = 0
	private OrbOrbitColours = ORB_ORBIT_COLOURS
	private PortalParticleColours = PORTAL_PARTICLE_COLOURS
	private AmbientParticles(Seconds: number) {
		if (!this.fx) return
		if (!this.OrbitGraphics) {
			this.OrbitGraphics = new PIXI.Graphics()
			this.OrbitGraphics.zIndex = 800
			this.OrbitGraphics.blendMode = PIXI.BLEND_MODES.ADD
			this.fx.addChild(this.OrbitGraphics)
		}
		const Canvas = this.OrbitGraphics
		Canvas.clear()
		this.OrbitAngle = (this.OrbitAngle + Seconds * 4) % (Math.PI * 2)
		let DrawnOrbs = 0
		for (const Thing of this.near()) {
			const OrbColour = this.OrbOrbitColours[Thing.id]
			if (OrbColour !== undefined) {
				if (DrawnOrbs++ >= 4) continue
				for (let Index = 0; Index < 5; Index++) {
					const OrbitSpeed = 0.7 + (Index % 3) * 0.35
					const OrbitRadius = 17 + ((Index * 5) % 17) / 2
					const Angle = this.OrbitAngle * OrbitSpeed + (Index * Math.PI * 2) / 5
					const Size = 1.75 + (Index % 3) * 0.5
					Canvas.beginFill(OrbColour, 0.5 + (Index % 4) * 0.12)
					Canvas.drawRect(Thing.cx + Math.cos(Angle) * OrbitRadius - Size, Thing.cy + Math.sin(Angle) * OrbitRadius * 0.85 - Size, Size * 2, Size * 2)
					Canvas.endFill()
				}
				continue
			}
			const PortalColour = this.PortalParticleColours[Thing.id]
			if (PortalColour === undefined) continue
			const SpawnCount = Math.floor(Seconds * 50 + Math.random())
			for (let Index = 0; Index < SpawnCount; Index++) {
				const Angle = ((Math.random() * 190 + 85) * Math.PI) / 180
				const Distance = 10 + Math.random() * 40
				const LocalX = Math.cos(Angle) * Distance, LocalY = Math.sin(Angle) * Distance
				const Cosine = Math.cos(Thing.rot), Sine = Math.sin(Thing.rot)
				const OffsetX = LocalX * Cosine - LocalY * Sine, OffsetY = LocalX * Sine + LocalY * Cosine
				const Life = 0.2 + Math.random() * 0.8
				const Pull = Math.max(0, Math.hypot(OffsetX, OffsetY) - 10) / Life
				const Length = Math.hypot(OffsetX, OffsetY) || 1
				this.bit(Thing.cx + OffsetX - 5, Thing.cy + OffsetY, (-OffsetX / Length) * Pull, (-OffsetY / Length) * Pull, 3.5, Life, PortalColour, 0, 0, 0, 0.17)
			}
		}
	}
	private ActivationBurst(Source: Box) {
		if (!this.fx) return
		const Colour = this.ActivationColours[Source.id] ?? 0xffffff
		const IsPad = PAD_IDS.has(Source.id) || FLIP_PADS.has(Source.id)
		const Count = IsPad ? 12 : 18
		for (let Index = 0; Index < Count; Index++) {
			const Angle = IsPad ? Math.PI / 2 + (Math.random() - 0.5) * 1.6 : (Index / Count) * Math.PI * 2
			const Speed = IsPad ? 70 + Math.random() * 110 : 60 + Math.random() * 60
			const Direction = IsPad ? Math.sign(this.gdir) || 1 : 1
			this.bit(Source.cx, Source.cy + (IsPad ? 2 * Direction : 0), Math.cos(Angle) * Speed, Math.sin(Angle) * Speed * Direction, 4 + Math.random() * 5, 0.35 + Math.random() * 0.25, Colour, 0, 0, 0, 0.05)
		}
		if (IsPad) return
		const Ring = new PIXI.Sprite(Playtest.getDot())
		Ring.anchor.set(0.5)
		Ring.width = Ring.height = 10
		Ring.tint = Colour
		Ring.blendMode = PIXI.BLEND_MODES.ADD
		Ring.position.set(Source.cx, Source.cy)
		this.fx.addChild(Ring)
		this.bits.push({ s: Ring, vx: 0, vy: 0, life: 0.3, max: 0.3, spin: 0, grow: 0, g: 0, s0: Ring.scale.x, endScale: 5 })
	}
	private rig: { kind: "robot" | "spider"; holders: PIXI.Container[]; time: number; anim: string } | null = null
	private fx: PIXI.Container | null = null
	private waveTrail = new Ribbon(0.6, 7, 1, 14)
	private streak = new Ribbon(0.25, 7, 0.7)
	private spiderDash = new SpiderDash()
	private hitTrail = new HitboxTrail()
	private trace: PIXI.Container | null = null // the hitbox trail: stays in the editor until the next playtest
	private lineTrail = new Ribbon(3, 1.6, 0.95, 0, PIXI.BLEND_MODES.NORMAL) // the thin green line every gamemode leaves behind
	private flames: { sprite: PIXI.Sprite; growth: number }[] = [] // swing jets: back, top, bottom
	private flameTime = 0
	private bits: { s: PIXI.Sprite; vx: number; vy: number; life: number; max: number; spin: number; grow: number; g: number; s0: number; endScale: number }[] = []
	private booms: { s: PIXI.Sprite; t: number }[] = []
	private trailAcc = 0
	private audio: HTMLAudioElement | null = null
	private editorMusic = false
	private dash = 0 // seconds of dash left
	private speed = SPEED
	private facing = 1
	private cube: PIXI.Container | null = null
	private saved: { zoom: number; cam: PIXI.Point | { x: number; y: number } } | null = null
	private tick = (d: number) => this.step(Math.min(d / 60, 1 / 20))
	private onEnd: () => void

	constructor(onEnd: () => void) {
		this.onEnd = onEnd
	}

	private CollectLevel(ed: any, size: any) {
		this.index.Reset()
		this.startX = 0 // the start of the map, unless a Start Pos is used
		this.startY = 0
		// without a Start Pos the level's own default (Level settings popup) decides
		this.startModeIdx = get(levelSettings).startMode
		this.startSpeedIdx = get(levelSettings).startSpeed
		this.startFlags = 0
		this.floorY = 0
		this.ceilY = CEIL
		this.lastPortalKey = ""
		this.cam = null
		this.checkpoint = null
		this.endX = Infinity
		this.ends = []
		this.triggers = []
		this.TouchColours = []
		this.TouchGroupEvents = []
		this.SpawnColours = new Map()
		this.gEvents = []
		this.deathGroups = []
		this.pendingDeath = false
		this.exits = []
		this.GroupAnchors.clear()
		this.GroupParents.clear()
		this.StaticGroup = 0
		this.CameraEdges = { Group: 0, Left: false, Right: false, Up: false, Down: false }
		// Start Pos (31): with "Start at Start Pos" on, begin at the one nearest to the middle of the screen (anywhere in the level),
		// otherwise at the start of the map. End trigger (3600): reaching it finishes the run
		const mid = ed.toWorld(vec(size.x / 2, size.y / 2), size)
		const useStart = settings.startAtStartPos?.enabled !== false
		let bestStart: any = null
		for (const chunk of ed.world.children as any[]) {
			if (!chunk.loaded) continue
			for (const node of chunk.children as any[]) {
				const o = node.obj
				if (!o) continue
				const EventsBefore = this.gEvents.length
				for (const Id of o.Groups()) {
					if (o.IsParentOf(Id)) {
						this.GroupParents.set(Id, { x: o.x, y: o.y, obj: o })
						this.GroupAnchors.set(Id, { x: o.x, y: o.y })
					} else if (!this.GroupAnchors.has(Id)) this.GroupAnchors.set(Id, { x: o.x, y: o.y })
				}
				if (o.id === 31) {
					if (!bestStart || Math.hypot(o.x - mid.x, o.y - mid.y) < Math.hypot(bestStart.x - mid.x, bestStart.y - mid.y)) bestStart = o
				} else if (o.id === 3600) this.ends.push(o.x)
				else if (o.id === 749) this.exits.push({ x: o.x, y: o.y })
				else if (o.id === 1006) {
					const Legacy = PULSE_COLOURS[(o.startSpeed || 0) % 10]
					const Hex = (o.TriggerValue(3, (Legacy >> 16) & 255) << 16) | (o.TriggerValue(4, (Legacy >> 8) & 255) << 8) | o.TriggerValue(5, Legacy & 255)
					const Bits = o.TriggerValue(15, 0)
					const Hsv = o.TriggerValue(11, 0) ? { Hue: o.TriggerValue(12, 0), Saturation: o.TriggerValue(13, 1), Brightness: o.TriggerValue(14, 1), SaturationAdd: (Bits & 4) !== 0, BrightnessAdd: (Bits & 8) !== 0 } : undefined
					this.gEvents.push({ own: o.group || 0, x: o.x, kind: "pulse", group: o.startMode || 0, dx: 0, dy: 0, dur: o.TriggerValue(0, PULSE_TIMES[Math.floor((o.startSpeed || 0) / 10) % 10]), b: o.TriggerValue(1, 0), c: o.TriggerValue(2, 0), d: o.TriggerValue(6, 0), e: o.TriggerValue(7, 0), on: true, hex: Hex, hsv: Hsv, copy: o.TriggerValue(16, 0), fixed: o.TriggerValue(17, 0) > 0, exclusive: o.TriggerValue(18, 0) > 0 })
				}
				else if (o.id === 1268) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "spawn", group: o.startMode || 0, dx: 0, dy: 0, dur: o.TriggerValue(0, SPAWN_DELAYS[(o.startSpeed || 0) % 10]), on: true , spawnOnly: (o.TriggerValue(2, 0) & 16) !== 0 })
				else if (o.id === 1007) {
					const TouchEnabled = !!o.TriggerValue(2, 0)
					const SpawnEnabled = !!o.TriggerValue(3, 0)
					const MultiEnabled = !!o.TriggerValue(4, 0)
					this.gEvents.push({ own: o.group || 0, x: o.x, kind: "alpha", group: o.startMode || 0, dx: 0, dy: 0, dur: o.TriggerValue(1, [0, 0.5, 1, 2, 4][Math.floor((o.startSpeed || 0) / 11) % 5]), on: true, a: o.TriggerValue(0, ((o.startSpeed || 0) % 11) / 10), spawnOnly: SpawnEnabled, TouchBoxX: TouchEnabled ? o.x : undefined, TouchBoxY: TouchEnabled ? o.y : undefined, Multi: MultiEnabled, Once: SpawnEnabled && !MultiEnabled })
				}
				else if (o.id === 1346) {
					const Aim = o.TriggerValue(9, 0) || o.TriggerValue(10, 0) ? { follow: o.TriggerValue(10, 0) > 0, dynamic: o.TriggerValue(11, 0) > 0, target: o.TriggerValue(12, 0), offset: o.TriggerValue(13, 0), player: o.TriggerValue(14, 0) > 0 || o.TriggerValue(15, 0) > 0, center: o.TriggerValue(7, 0), bounds: [16, 17, 18, 19].map((Slot) => o.TriggerValue(Slot, 0)) } : undefined
					this.gEvents.push({ own: o.group || 0, x: o.x, kind: "rotate", group: o.startMode || 0, dx: o.TriggerValue(0, 90) + 360 * o.TriggerValue(6, 0), dy: 0, dur: o.TriggerValue(1, 0.5), ease: o.TriggerValue(2, 0), rate: o.TriggerValue(20, 0), b: o.TriggerValue(7, 0), c: o.TriggerValue(8, 0), on: true, aim: Aim })
				}
				else if (o.id === 2067) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "scale", group: o.startMode || 0, dx: o.TriggerValue(0, 1.5), dy: o.TriggerValue(6, o.TriggerValue(0, 1.5)), dur: o.TriggerValue(1, 1), ease: o.TriggerValue(2, 0), rate: o.TriggerValue(8, 0), b: o.TriggerValue(7, 0), scaleFlags: (o.TriggerValue(9, 0) ? 1 : 0) + (o.TriggerValue(10, 0) ? 2 : 0) + (o.TriggerValue(11, 0) ? 4 : 0) + (o.TriggerValue(13, 0) ? 8 : 0), on: true })
				else if (o.id === 1616) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "stop", group: o.startMode || 0, b: o.TriggerValue(0, 0), useControl: o.TriggerValue(4, 0) > 0, dx: 0, dy: 0, dur: 0, on: true })
				else if (o.id === 1912) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "random", group: o.startMode || 0, b: o.TriggerValue(0, 0), c: o.TriggerValue(1, 50), dx: 0, dy: 0, dur: 0, on: true })
				else if (o.id === 1347) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "follow", group: o.startMode || 0, b: o.TriggerValue(0, 0), dur: o.TriggerValue(1, 0), dx: o.TriggerValue(2, 1), dy: o.TriggerValue(3, 1), on: true })
				else if (o.id === 1814) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "followy", group: o.startMode || 0, dur: o.TriggerValue(0, 0), dx: o.TriggerValue(1, 1), c: o.TriggerValue(2, 0), d: o.TriggerValue(4, 0), dy: o.TriggerValue(3, 0), on: true })
				else if (o.id === 1916) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "camoffset", group: 0, dx: o.TriggerValue(0, 0), dy: o.TriggerValue(1, 0), dur: o.TriggerValue(2, 0), ease: o.TriggerValue(3, 0), rate: o.TriggerValue(7, 0), spawnOnly: o.TriggerValue(5, 0) > 0, on: true })
				else if (o.id === 1520) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "shake", group: 0, dx: o.TriggerValue(0, 3), dy: 0, dur: o.TriggerValue(1, 1), b: o.TriggerValue(2, 0), on: true })
				else if (o.id === 2066) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "gravity", group: 0, dx: o.TriggerValue(0, 1), dy: 0, dur: 0, on: true })
				else if (o.id === 2015 || o.id === 2900) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "viewrotate", group: 0, dx: o.TriggerValue(0, 90), dy: 0, dur: o.TriggerValue(1, 1), ease: o.TriggerValue(2, 0), rate: o.TriggerValue(6, 0), spawnOnly: o.TriggerValue(4, 0) > 0, on: true })
				else if (o.id === 1817) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "pickup", group: 0, b: o.TriggerValue(0, 1), dx: o.TriggerValue(1, 1), dy: 0, dur: 0, on: true })
				else if (o.id === 1811) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "instantcount", group: 0, b: o.TriggerValue(0, 1), dx: o.TriggerValue(1, 1), c: o.TriggerValue(2, 0), d: o.TriggerValue(3, 0), e: o.TriggerValue(4, 1), dy: 0, dur: 0, on: true })
				else if (o.id === 1611) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "count", group: 0, b: o.TriggerValue(0, 1), dx: o.TriggerValue(1, 1), c: 0, d: o.TriggerValue(2, 0), e: o.TriggerValue(3, 1), dy: 0, dur: 0, on: true })
				else if (o.id === 2901) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "camoffset", group: 0, dx: o.TriggerValue(0, 0), dy: o.TriggerValue(1, 0), dur: o.TriggerValue(2, 0), ease: o.TriggerValue(3, 0), rate: o.TriggerValue(7, 0), on: true })
				else if (o.id === 1595) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "touchtrigger", group: o.startMode || 0, b: o.TriggerValue(0, 0), c: o.TriggerValue(1, 0), dx: 0, dy: 0, dur: 0, on: true })
				else if (o.id === 1917) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "reverse", group: 0, dx: 0, dy: 0, dur: 0, on: true })
				else if (o.id === 1932) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "playercontrol", group: 0, dx: o.TriggerValue(0, 0), dy: o.TriggerValue(1, 0), dur: 0, on: true })
				else if (o.id >= 3006 && o.id <= 3010) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "areaeffect", group: o.startMode || 0, b: o.id, dx: o.TriggerValue(0, 0), dy: o.TriggerValue(1, 0), c: o.TriggerValue(o.id === 3006 ? 2 : 1, 0), d: o.TriggerValue(o.id === 3006 ? 3 : 2, 1), dur: 0, on: true })
				else if (EnterEffectIds.has(o.id)) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "entereffect", group: 0, b: o.id, dx: 0, dy: 0, dur: 0, on: true })
				else if (o.id === 2062) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "cameraedge", group: o.startMode || 0, dx: o.TriggerValue(0, 0), dy: o.TriggerValue(1, 0), b: o.TriggerValue(2, 0), c: o.TriggerValue(3, 0), d: o.TriggerValue(4, 0), dur: 0, on: true })
				else if (o.id >= 3011 && o.id <= 3014) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "areaedit", group: o.startMode || 0, b: o.id - 5, dx: o.TriggerValue(0, 0), dy: o.TriggerValue(1, 0), c: o.TriggerValue(o.id === 3011 ? 2 : 1, 0), d: o.TriggerValue(o.id === 3011 ? 3 : 2, 1), dur: 0, on: true })
				else if (o.id === 3024) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "areastop", group: o.startMode || 0, dx: 0, dy: 0, dur: 0, on: true })
				else if ((o.id >= 2919 && o.id <= 2922) || o.id === 2914 || o.id === 2915 || o.id === 2912 || o.id === 2910 || o.id === 2916 || o.id === 2913 || o.id === 2909 || o.id === 2905 || o.id === 2907 || o.id === 2911 || o.id === 2924) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "colourshader", group: 0, b: o.id, dx: o.TriggerValue(0, o.id === 2922 ? 90 : o.id === 2912 ? 8 : o.id === 2910 || o.id === 2909 || o.id === 2911 ? 4 : o.id === 2924 ? 0.5 : o.id === 2916 ? 0.5 : o.id === 2913 ? 0.6 : o.id === 2905 ? 1 : o.id === 2914 || o.id === 2915 ? 4 : 1), dy: 0, dur: o.TriggerValue(1, 1), ease: o.TriggerValue(2, 0), spawnOnly: o.TriggerValue(4, 0) > 0, on: true })
				else if (o.id === 1914) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "camerastatic", group: o.startMode || 0, dx: o.TriggerValue(0, 0), dy: 0, dur: 0, on: true })
				else if (o.id === 1913) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "zoom", group: 0, dx: o.TriggerValue(0, 1.5), dy: 0, dur: o.TriggerValue(1, 1), ease: o.TriggerValue(2, 0), rate: o.TriggerValue(6, 0), spawnOnly: o.TriggerValue(4, 0) > 0, on: true })
				else if (o.id === 1935) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "warp", group: 0, dx: o.TriggerValue(0, 0.5), dy: 0, dur: 0, on: true })
				else if (o.id === 1612) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "hideplayer", group: 0, dx: 0, dy: 0, dur: 0, on: true })
				else if (o.id === 1613) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "showplayer", group: 0, dx: 0, dy: 0, dur: 0, on: true })
				else if (o.id === 1812) this.deathGroups.push(o.startMode || 0)
				else if (o.id === 1049) this.gEvents.push({ own: o.group || 0, x: o.x, kind: "toggle", group: o.startMode || 0, dx: 0, dy: 0, dur: 0, on: !!o.startSpeed, spawnOnly: (o.TriggerValue(0, 0) & 16) !== 0 })
				else if (o.id === 901) {
					const p = o.startSpeed || 0
					const d = [30, 60, 150, 300, 600][Math.floor(p / 4) % 5]
					const dir = p % 4 // up, down, left, right (the editor world is y-up)
					this.gEvents.push({ own: o.group || 0, x: o.x, kind: "move", group: o.startMode || 0, dx: o.TriggerValue(0, dir === 2 ? -d : dir === 3 ? d : 0), dy: o.TriggerValue(1, dir === 0 ? d : dir === 1 ? -d : 0), dur: o.TriggerValue(2, [0.25, 0.5, 1, 2, 4][Math.floor(p / 20) % 5]), on: true, lockX: !!o.TriggerValue(5, 0), lockY: !!o.TriggerValue(6, 0), spawnOnly: !!o.TriggerValue(4, 0) })
				} else if (o.id === 29 || o.id === 30 || o.id === 900 || o.id === 899) this.AddColourEntry(o)

				const GenericTouchIndex = ({2919:3,2920:3,2921:3,2922:3,2914:3,2915:3,2912:3,2910:3,2916:3,2913:3,2909:3,2905:3,2907:3,2911:3,2924:3} as Record<number, number>)[o.id]
				const TouchBit = GenericTouchIndex !== undefined ? o.TriggerValue(GenericTouchIndex, 0) : o.id === 1268 ? o.TriggerValue(2, 0) & 8 : o.id === 1049 ? o.TriggerValue(0, 0) & 8 : o.id === 901 ? o.TriggerValue(3, 0) : 0
				const Slots = TRIGGER_FORMS[o.id]?.activation
				if (Slots) for (let Index = EventsBefore; Index < this.gEvents.length; Index++) Object.assign(this.gEvents[Index], Activation(o, ...Slots))
				for (let Index = EventsBefore; Index < this.gEvents.length; Index++) Object.assign(this.gEvents[Index], { owns: o.Groups(), control: o.controlId })
				if (TouchBit) for (let Index = EventsBefore; Index < this.gEvents.length; Index++) this.gEvents[Index].touchY = o.y
			}
		}
		if (useStart && bestStart) {
			this.startX = bestStart.x
			this.startY = bestStart.y
			this.startModeIdx = bestStart.startMode || 0
			this.startSpeedIdx = bestStart.startSpeed || 0
			this.startFlags = bestStart.TriggerValue(0, 0)
		}
		// the nearest End trigger ahead of the start
		this.triggers.sort((a, b) => a.x - b.x)
		// a trigger that belongs to a group some spawn trigger targets is spawn-triggered: it no longer fires by position
		const spawnTargets = new Set([...this.gEvents.filter((e) => e.kind === "spawn" || e.kind === "random").map((e) => e.group), ...this.gEvents.filter((e) => e.kind === "random").map((e) => e.b ?? 0), ...this.deathGroups])
		this.spawnPool = new Map()
		this.gEvents = this.gEvents.filter((e) => {
			const Targeted = (e.owns ?? []).filter((Id) => spawnTargets.has(Id))
			if (e.TouchBoxX !== undefined && !Targeted.length) {
				this.TouchGroupEvents.push(e)
				return false
			}
			if (e.own <= 0 || (!Targeted.length && !e.spawnOnly)) return !(e.spawnOnly && e.own <= 0)
			for (const Id of e.owns ?? [e.own]) {
				const list = this.spawnPool.get(Id) ?? []
				list.push(e)
				this.spawnPool.set(Id, list)
			}
			return false
		})
		this.gEvents.sort((a, b) => a.x - b.x)
		this.endX = Math.min(Infinity, ...this.ends.filter((x) => x > this.startX))
		if (this.endX <= this.startX) this.endX = Infinity
	}

	private ScrubActive = false

	StartScrub(FromX: number) {
		const ed = pixiApp?.editorNode
		if (!ed || this.state !== "idle" || this.ScrubActive) return
		this.CollectLevel(ed, vec(window.innerWidth, window.innerHeight))
		for (const Event of this.gEvents) Event.touchY = undefined
		for (const Pool of this.spawnPool.values()) for (const Event of Pool) Event.touchY = undefined
		this.startX = FromX
		this.x = FromX
		this.y = 0
		this.cols = [DEFAULT_BG_COLOR, 0x0066ff]
		this.fades = []
		for (const Entry of get(levelSettings).channels.split(",")) {
			const [Channel, Hex] = Entry.split(":")
			if (Channel && Hex) this.cols[10000 + +Channel] = parseInt(Hex, 16)
		}
		this.trigI = 0
		this.ResetColourFlags()
		while (this.trigI < this.triggers.length && this.triggers[this.trigI].x <= FromX) this.cols[this.triggers[this.trigI].target] = this.ColourHexOf(this.triggers[this.trigI++])
		this.channelsDirty = true
		this.applyCols()
		this.resetGroups()
		this.gEvI = 0
		while (this.gEvI < this.gEvents.length && this.gEvents[this.gEvI].x <= FromX) this.fireGroup(this.gEvents[this.gEvI++], true)
		this.applyGroups()
		this.ScrubActive = true
	}

	StepScrub(CurrentX: number, Seconds: number) {
		if (!this.ScrubActive) return
		this.x = CurrentX
		this.updateTriggers(Seconds)
		this.updateGroups(Seconds)
		this.drawLevel()
	}

	StopScrub() {
		if (!this.ScrubActive) return
		this.ScrubActive = false
		pixiApp.bgColorOverride = pixiApp.groundColorOverride = pixiApp.lineColorOverride = null
		this.restoreGroups()
		this.restoreChannelTints()
		this.applyHiddenObjects(true)
	}

	private loading = false

	// only loaded chunks take part in a run: fetch the ones at the start of the map first
	private async LoadStartChunks(ed: any) {
		const Waits: Promise<unknown>[] = []
		for (let i = 0; i < 3; i++) {
			for (let j = 0; j < 4; j++) {
				const Chunk = ed.world.getChildByName(`${i},${j}`)
				if (!Chunk) continue
				Chunk.lastTimeVisible = Date.now()
				if (Chunk.loaded) continue
				Chunk.load()
				Waits.push(Promise.resolve(refreshChunk(`${i},${j}`)))
			}
		}
		await Promise.all(Waits)
	}

	async start() {
		const ed = pixiApp?.editorNode
		if (!ed || this.state !== "idle" || this.loading) return
		this.loading = true
		await this.LoadStartChunks(ed)
		this.loading = false
		this.saved = { zoom: ed.zoomLevel, cam: { x: ed.cameraPos.x, y: ed.cameraPos.y } }
		const size = vec(window.innerWidth, window.innerHeight)
		this.CollectLevel(ed, size)
		const cube = new PIXI.Container()
		cube.sortableChildren = false
		cube.parentGroup = ed.layerGroup
		cube.zOrder = 400
		ed.addChild(cube)
		this.cube = cube
		const fx = new PIXI.Container()
		fx.parentGroup = ed.layerGroup
		fx.zOrder = 350
		ed.addChild(fx)
		this.fx = fx
		this.hitTrail.clear()
		if (!this.trace) {
			this.trace = new PIXI.Container()
			this.trace.parentGroup = ed.layerGroup
			this.trace.zOrder = 360
			ed.addChild(this.trace)
		}
		// the ribbons live as long as the playtest does
		this.waveTrail = new Ribbon(0.6, 7, 1, 14)
		this.streak = new Ribbon(0.25, 7, 0.7)
		this.lineTrail = new Ribbon(3, 1.6, 0.95, 0, PIXI.BLEND_MODES.NORMAL)
		this.lineTrail.attach(fx)
		this.waveTrail.attach(fx)
		this.streak.attach(fx)
		this.ObjectHitboxes = null
		this.OrbitGraphics = null
		const zoom = window.innerHeight / VIEW_HEIGHT
		ed.zoomLevel = 8 * Math.log2(zoom)
		document.body.classList.add("playtesting")
		ed.tooltip.visible = false
		// performance: nothing is clicked while playing, so skip hit-testing every sprite
		ed.world.interactiveChildren = false
		ed.selectableWorld.interactiveChildren = false
		this.respawn()
		this.state = "running"
		this.startMusic()
		pixiApp.app.ticker.add(this.tick)
	}

	pause(on: boolean) {
		if (this.state === "idle") return
		this.state = on ? "paused" : "running"
		if (on) {
			this.left = this.right = this.jump = false
			this.audio?.pause()
		} else this.audio?.play().catch(() => {})
	}

	stop() {
		if (this.state === "idle") return
		pixiApp.app.ticker.remove(this.tick)
		const ed0 = pixiApp.editorNode
		document.body.classList.remove("playtesting")
		this.state = "idle"
		pixiApp.bgColorOverride = pixiApp.groundColorOverride = pixiApp.lineColorOverride = null
		this.restoreGroups()
		this.restoreChannelTints()
		this.applyHiddenObjects(true)
		this.index.Reset()
		this.left = this.right = this.jump = false
		ed0.world.interactiveChildren = true
		ed0.selectableWorld.interactiveChildren = true
		if (this.grounds) for (const Sprite of Object.values(this.grounds)) Sprite.destroy()
		this.grounds = null
		this.cube?.destroy()
		this.cube = null
		this.waveTrail.clear()
		this.streak.clear()
		this.lineTrail.clear()
		this.spiderDash.clear()
		this.fx?.destroy({ children: true })
		this.fx = null
		this.ObjectHitboxes = null
		this.OrbitGraphics = null
		this.bits = []
		this.booms = []
		this.rig = null
		if (this.audio) {
			this.audio.pause()
			this.audio = null
		}
		if (this.editorMusic) pixiApp.playMusic()
		const ed = pixiApp.editorNode
		this.ViewRotation = 0
		this.ApplyViewRotation()
		this.ClearShaders()
		if (this.saved) {
			ed.zoomLevel = this.saved.zoom
			ed.cameraPos = vec(this.saved.cam.x, this.saved.cam.y)
		}
		this.saved = null
		this.onEnd()
	}

	pressJump() {
		if (!this.jump) this.jumpEdge = true
		this.jump = true
	}

	private respawn() {
		if (this.audio) this.audio.currentTime = 0
		this.x = this.startX
		this.y = this.startY > 0 ? this.startY : this.half
		this.vx = this.vy = 0
		this.onGround = true
		this.spin = 0
		this.waveTrail.clear()
		this.streak.clear()
		this.lineTrail.clear()
		this.spiderDash.clear()
		this.used.clear()
		this.gdir = (this.startFlags & 1) !== 0 ? -1 : 1
		this.robotJump = false
		this.gdAccel = false
		this.mini = (this.startFlags & 2) !== 0
		this.dash = 0
		this.facing = 1
		// colour triggers: back to the default colours; those before the start point fire on the first step, with their fade time
		this.cols = [DEFAULT_BG_COLOR, 0x0066ff]
		this.fades = []
		for (const Entry of get(levelSettings).channels.split(",")) {
			const [Channel, Hex] = Entry.split(":")
			if (Channel && Hex) this.cols[10000 + +Channel] = parseInt(Hex, 16)
		}
		this.trigI = 0
		this.ResetColourFlags()
		this.channelsDirty = true
		this.applyCols()
		this.resetGroups()
		this.gEvI = 0
		while (this.gEvI < this.gEvents.length && this.gEvents[this.gEvI].x <= this.startX) this.fireGroup(this.gEvents[this.gEvI++], true)
		this.applyZoom(1)
		this.applyGroups()
		if (this.pendingDeath) {
			this.pendingDeath = false
			for (const Group of this.deathGroups) this.fireSpawn(Group, true, 0)
		}
		this.speed = [SPEED, 251.16, 387.42, 468, 576][this.startSpeedIdx] ?? SPEED
		this.cam = null
		this.jumpBlocked = false
		// ship, ball, UFO and spider start between the ground and a ceiling, like after their portal
		this.enterMode(this.checkpoint ?? (['cube', 'ship', 'ball', 'ufo', 'robot', 'spider'] as Mode[])[this.startModeIdx] ?? 'cube', this.y, false)
		// climb out of anything solid the spawn point lies in
		this.poseStamp++
		for (let i = 0; i < 80 && this.solids(this.x, this.y).length; i++) this.y += 30
		this.focus(true)
	}

	// ---------- look of each gamemode (real Geometry Dash icons, tinted with the default colours) ----------
	private setMode(mode: Mode) {
		this.mode = mode
		this.rig = null
		this.flames = []
		if (!this.cube) return
		this.cube.sortableChildren = false
		for (const c of this.cube.removeChildren()) c.destroy()
		const part = (name: string, tint: number, x = 0, y = 0, k = 0.5, alpha = 1) => {
			const s = PIXI.Sprite.from(`/gd/player/${name}.png`)
			s.anchor.set(0.5)
			s.scale.set(k, -k) // the editor world is drawn upside down: this keeps the icon upright
			s.position.set(x, y)
			s.tint = tint
			s.alpha = alpha
			this.cube!.addChild(s)
		}
		const G = 0x7dff00,
			C = 0x00ffff
		// robot / spider: all their parts (legs, head, torso) placed like in the game's idle pose
		const rig = (kind: "robot" | "spider") => {
			const holders: PIXI.Container[] = []
			this.cube!.sortableChildren = true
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
				this.cube!.addChild(holder)
			}
			this.rig = { kind, holders, time: 0, anim: "" }
			this.poseRig(0)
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
				this.cube.addChild(Flame)
				this.flames.push({ sprite: Flame, growth: 0 })
			}
			part("swing_1", G), part("swing_2", C), part("swing_3", 0xffffff, 0, 0, 0.5, 0.8)
		}
		else rig(mode === "robot" ? "robot" : "spider")
		this.hbKey = ""
		this.hb = null
		this.hbSpin = null
		if (settings.showHitboxes?.enabled) {
			this.hb = new PIXI.Graphics()
			this.hb.zIndex = 1000
			this.cube.addChild(this.hb)
			this.drawHitbox()
		}
	}

	// ---------- level data ----------
	private index = new ObjectIndex()
	private poseStamp = 0 // goes up whenever grouped objects may have moved

	private indexed() {
		const ed = pixiApp.editorNode
		if (this.index.Refresh(ed.world)) this.channelsDirty = true
		return this.index
	}

	// the collision box of one object as it is built (grouped objects: recomputed where the triggers put them)
	private boxOf(o: any, Pose: ReturnType<Playtest["GroupPose"]> | null): Box | null {
		if (o.HasOption(4) || o.HasOption(7)) return null // NoTouch / Passable: the player goes through
		const h = (HITBOXES as any)[o.id] ?? (PORTALS[o.id] || GRAVITY_PORTALS[o.id] || SIZE_PORTALS[o.id] !== undefined || SPEEDS[o.id] || o.id === 747 || MIRROR_PORTALS.has(o.id) ? { k: "portal", w: 34, h: 86 } : null)
		if (!h) return null
		const s = o.scale || 1
		return {
			cx: o.x + (Pose?.x ?? 0), cy: o.y + (Pose?.y ?? 0), w: (h.w ?? 0) * s * (o.scaleX || 1) * o.WarpAxes().RatioX * (Pose?.scale ?? 1), h: (h.h ?? 0) * s * (o.scaleY || 1) * o.WarpAxes().RatioY * (Pose?.scaleY ?? 1), rot: -(((o.rotation || 0) + (Pose?.rot ?? 0)) * Math.PI) / 180,
			r: (h.r ?? 0) * s * (Pose?.scale ?? 1), id: o.id, kind: h.k, free: !!o.TriggerValue(0, 0), multi: !!o.TriggerValue(0, 0), obj: o,
		}
	}

	private near(): Box[] {
		const Index = this.indexed()
		const Found: { order: number; box: Box }[] = []
		const Close = (x: number, y: number) => Math.abs(x - this.x) <= 200 && Math.abs(y - this.y) <= 400
		for (const Item of Index.Around(this.x - 200, this.x + 200, this.y - 400, this.y + 400, [])) {
			const o = Item.node.obj
			if (!o || !Close(o.x, o.y)) continue
			if (Item.box === undefined || Item.obj !== o) {
				Item.obj = o
				Item.box = this.boxOf(o, null)
			}
			if (Item.box) Found.push({ order: Item.order, box: Item.box })
		}
		for (const Item of Index.Grouped) {
			const o = Item.node.obj
			if (!o) continue
			// the same within one simulation step (until a trigger fires), so work it out once
			if (Item.stamp !== this.poseStamp || Item.obj !== o) {
				const Pose = this.GroupPose(o)
				Item.stamp = this.poseStamp
				Item.obj = o
				Item.box = Pose.hidden ? null : this.boxOf(o, Pose) // toggled off: no collision
			}
			if (Item.box && Close(Item.box.cx, Item.box.cy)) Found.push({ order: Item.order, box: Item.box })
		}
		// the same order as the objects were in, so that overlapping things resolve as before
		return Found.sort((a, b) => a.order - b.order).map((Item) => Item.box)
	}

	// axis-aligned bounds of a (possibly rotated) rectangle
	private bounds(b: Box) {
		if (b.r) return { l: b.cx - b.r, rt: b.cx + b.r, bt: b.cy - b.r, tp: b.cy + b.r }
		const c = Math.abs(Math.cos(b.rot)), s = Math.abs(Math.sin(b.rot))
		const hw = (b.w * c + b.h * s) / 2, hh = (b.w * s + b.h * c) / 2
		return { l: b.cx - hw, rt: b.cx + hw, bt: b.cy - hh, tp: b.cy + hh }
	}

	private solids(x: number, y: number) {
		return this.near()
			.filter((b) => b.kind === "solid")
			.map((b) => this.bounds(b))
			.filter((a) => x + this.half > a.l + 0.01 && x - this.half < a.rt - 0.01 && y + this.half > a.bt + 0.01 && y - this.half < a.tp - 0.01)
	}

	// exact test of the player's small box against a hazard / special (rotated rectangle or circle)
	private touches(b: Box, half: number) {
		const dx = this.x - b.cx, dy = this.y - b.cy
		if (b.r) {
			const px = Math.max(-half, Math.min(half, -dx)), py = Math.max(-half, Math.min(half, -dy))
			return (dx + px) ** 2 + (dy + py) ** 2 < b.r * b.r
		}
		// player box in the rectangle's own frame, then a SAT check against the rectangle
		const c = Math.cos(-b.rot), s = Math.sin(-b.rot)
		const lx = dx * c - dy * s, ly = dx * s + dy * c
		const ex = half * (Math.abs(c) + Math.abs(s)), ey = half * (Math.abs(s) + Math.abs(c))
		if (Math.abs(lx) >= b.w / 2 + ex || Math.abs(ly) >= b.h / 2 + ey) return false
		// the player's own axes (diamond test for rotated hazards)
		const c2 = Math.cos(b.rot), s2 = Math.sin(b.rot)
		const hx = (b.w / 2) * Math.abs(c2) + (b.h / 2) * Math.abs(s2)
		const hy = (b.w / 2) * Math.abs(s2) + (b.h / 2) * Math.abs(c2)
		return Math.abs(dx) < hx + half && Math.abs(dy) < hy + half
	}

	// ---------- simulation ----------
	private zoomNow() {
		return this.zoomDur > 0 ? this.zoomFrom + (this.zoomTo - this.zoomFrom) * Math.min(1, this.zoomT / this.zoomDur) : this.zoomTo
	}

	private ClearShaders() {
		this.ShaderTweens.clear()
		this.ShaderValues.clear()
		this.ShaderFilters = []
		const Stage = pixiApp?.app?.stage
		if (Stage) Stage.filters = null
	}

	private UpdateShaders(dt: number) {
		if (!this.ShaderTweens.size) return
		for (const [Shader, Tween] of this.ShaderTweens) {
			Tween.Time += dt
			const Progress = Math.min(1, Tween.Time / Tween.Duration)
			this.ShaderValues.set(Shader, Tween.From + (Tween.To - Tween.From) * EaseProgress(Tween.Ease, Progress))
			if (Progress >= 1) this.ShaderTweens.delete(Shader)
		}
		this.ApplyShaders()
	}

	private ApplyShaders() {
		const Stage = pixiApp?.app?.stage
		if (!Stage || this.ScrubActive) return
		const Active = [2919, 2920, 2921, 2922, 2914, 2915, 2912, 2910, 2916, 2913, 2909, 2905, 2907, 2911, 2924].filter((Shader) => this.ShaderValues.get(Shader) && ((Shader !== 2905 && Shader !== 2907) || (this.ShaderValues.get(Shader) ?? 0) < 1))
		if (!Active.length) {
			Stage.filters = null
			this.ShaderFilters = []
			return
		}
		this.ShaderFilters = Active.map((Shader) => {
			const Amount = this.ShaderValues.get(Shader) ?? 0
			if (Shader === 2914 || Shader === 2915) return new PIXI.filters.BlurFilter(Math.max(0, Amount), 4)
			if (Shader === 2912) return new PIXI.Filter(undefined, PIXELATE_FRAGMENT, { uSize: Math.max(1, Amount) })
			if (Shader === 2910) return new PIXI.Filter(undefined, CHROMATIC_FRAGMENT, { uAmount: Amount })
			if (Shader === 2916) return new PIXI.Filter(undefined, BULGE_FRAGMENT, { uAmount: Math.min(0.9, Amount) })
			if (Shader === 2913) return new PIXI.Filter(undefined, LENS_FRAGMENT, { uRadius: Math.max(0.05, Amount) })
			if (Shader === 2909) return new PIXI.Filter(undefined, GLITCH_FRAGMENT, { uAmount: Amount })
			if (Shader === 2907) return new PIXI.Filter(undefined, SHOCKLINE_FRAGMENT, { uProgress: Amount })
			if (Shader === 2911) return new PIXI.Filter(undefined, CHROMATIC_GLITCH_FRAGMENT, { uAmount: Amount })
			if (Shader === 2924) return new PIXI.Filter(undefined, SPLIT_FRAGMENT, { uSplit: Math.min(0.95, Math.max(0.05, Amount)) })
			if (Shader === 2905) return new PIXI.Filter(undefined, SHOCKWAVE_FRAGMENT, { uProgress: Amount })
			const Filter = new PIXI.filters.ColorMatrixFilter()
			if (Shader === 2922) Filter.hue(Amount, false)
			else {
				Filter.alpha = Math.min(1, Math.max(0, Amount))
				if (Shader === 2919) Filter.greyscale(0.5, false)
				else if (Shader === 2920) Filter.sepia(false)
				else Filter.negative(false)
			}
			return Filter
		})
		Stage.filters = this.ShaderFilters
	}

	private CountMatches(e: GEvent) {
		const Current = this.ItemCounters.get(e.b ?? 1) ?? 0
		const Mode = e.c ?? 0
		return Mode === 1 ? Current > e.dx : Mode === 2 ? Current < e.dx : Current === e.dx
	}

	private ApplyCountResult(e: GEvent) {
		if (!this.CountMatches(e)) return false
		this.fireGroup({ own: e.own, x: e.x, kind: "toggle", group: e.d ?? 0, dx: 0, dy: 0, dur: 0, on: !!e.e }, true)
		if (e.e) this.fireSpawn(e.d ?? 0, true, 0)
		return true
	}

	private CheckCountWatchers() {
		this.CountWatchers = this.CountWatchers.filter((Watcher) => !this.ApplyCountResult(Watcher))
	}

	private ApplyViewRotation() {
		const Canvas = pixiApp?.app?.view as HTMLCanvasElement | undefined
		if (!Canvas) return
		if (this.ScrubActive) {
			Canvas.style.transform = ""
			return
		}
		const Radians = (this.ViewRotation * Math.PI) / 180
		const Aspect = Canvas.offsetWidth / Math.max(1, Canvas.offsetHeight)
		const Cover = Math.abs(Math.cos(Radians)) + Math.abs(Math.sin(Radians)) * Math.max(Aspect, 1 / Aspect)
		Canvas.style.transform = this.ViewRotation ? `rotate(${this.ViewRotation}deg) scale(${Cover})` : ""
	}

	private applyZoom(Factor: number) {
		pixiApp.editorNode.zoomLevel = 8 * Math.log2((window.innerHeight / VIEW_HEIGHT) * Factor)
	}

	// what the triggers changed, put on the sprites (once per frame: collisions do not read the sprites)
	private drawLevel() {
		if (this.channelsDirty) this.applyChannelTints()
		if (this.gOff.size || this.gHidden.size || this.gAlpha.size || this.gPulse.size || this.gAims.length || this.gRot.size || this.gScl.size || this.gFollows.length || this.gFollowY.length || this.AreaEffects.length || this.gDirty) this.applyGroups()
		this.ApplyEnter()
	}

	// only draw what the camera can see
	private cull() {
		const ed = pixiApp.editorNode
		const Zoom = ed.zoom()
		// half the screen diagonal (the view can be rotated) plus room for big objects and enter effects
		const Radius = Math.hypot(window.innerWidth, window.innerHeight) / 2 / Zoom + 200
		this.indexed().Cull(ed.cameraPos.x, ed.cameraPos.y, Radius)
	}

	private step(dt: number) {
		if (this.state !== "running" || !this.cube) return
		dt *= this.timeScale
		this.updateFx(dt)
		this.UpdateShaders(dt)
		this.AmbientParticles(dt)
		if (this.dead > 0) {
			this.dead -= dt
			if (this.dead <= 0) this.respawn()
			this.cull()
			return
		}
		const n = Math.ceil(dt / (1 / 240))
		for (let i = 0; i < n && this.dead <= 0; i++) this.sim(dt / n)
		if (this.dead <= 0 && this.x >= this.endX) return this.stop() // level complete
		this.jumpedNow = this.jumpEdge
		this.jumpEdge = false
		this.trail(dt)
		this.effects(dt)
		this.poseRig(dt)
		this.drawLevel()
		this.draw(dt)
		this.focus(false)
		this.cull()
	}

	private resetGroups() {
		this.gOff.clear()
		this.gHidden.clear()
		this.gAlpha.clear()
		this.gFades = []
		this.gMoves = []
		this.gTweens = []
		this.gFollows = []
		this.gFollowY = []
		this.camOff = { x: 0, y: 0 }
		this.camDur = 0
		this.gRot.clear()
		this.gScl.clear()
		this.shakeLeft = 0
		this.zoomFrom = this.zoomTo = 1
		this.zoomDur = 0
		this.ViewRotation = this.ViewRotationTo = 0
		this.ViewRotationDuration = 0
		this.ApplyViewRotation()
		this.ItemCounters.clear()
		this.ClearShaders()
		this.RestoreEnter()
		this.EnterEffect = 22
		this.AreaEffects = []
		this.AreaTouched = false
		this.ControlsReversed = this.MoveLocked = this.JumpLocked = false
		this.CountWatchers = []
		this.timeScale = 1
		this.playerHidden = false
		this.gPulse.clear()
		this.gChannelPulses.clear()
		this.gAims = []
		this.gSclY.clear()
		this.gOnlyMove.clear()
		this.gTurnAxes.clear()
		this.gPivot.clear()
		this.TouchControls = []
		this.WasHeld = false
		this.gLockRot.clear()
		this.gSpawns = []
		this.gDirty = false
	}

	/** run every trigger that belongs to the group a spawn trigger points at */
	private ColourHexOf(Entry: ColourEntry) {
		if (Entry.CopyTarget < 0) return Entry.hex
		const Source = this.cols[Entry.CopyTarget] ?? 0xffffff
		return Entry.Hsv ? ApplyHsv(Source, Entry.Hsv) : Source
	}

	private RunColour(Entry: ColourEntry) {
		const Hex = this.ColourHexOf(Entry)
		this.fades = this.fades.filter((f) => f.target !== Entry.target)
		if (Entry.target >= 10000) this.channelsDirty = true
		if (Entry.dur <= 0) this.cols[Entry.target] = Hex
		else this.fades.push({ owns: (Entry as any).groups ?? [], control: (Entry as any).control ?? 0, target: Entry.target, from: this.cols[Entry.target] ?? 0xffffff, to: Hex, t: 0, dur: Entry.dur })
	}

	private ResetColourFlags() {
		for (const Entry of this.TouchColours) {
			Entry.Fired = false
			Entry.Inside = false
		}
		for (const Pool of this.SpawnColours.values()) for (const Entry of Pool) Entry.Fired = false
		for (const Event of this.TouchGroupEvents) {
			Event.Fired = false
			Event.Inside = false
		}
		for (const Pool of this.spawnPool.values()) for (const Event of Pool) Event.Fired = false
	}

	private AddColourEntry(o: import("./object").GDObject) {
		const Target = o.id === 29 ? 0 : o.id === 899 ? ColourTargetOf(o) : o.id === 900 || o.id === 30 ? 1 : -1
		if (Target < 0) return
		const PlayerColour = o.TriggerValue(3, 0)
		const CopyChannel = o.TriggerValue(2, 0) ? ColourChannelTarget(o.TriggerValue(7, 1000)) : -1
		const Entry: ColourEntry = {
			x: o.x,
			y: o.y,
			hex: PlayerColour === 1 ? P1 : PlayerColour === 2 ? P2 : parseInt(o.mainColor?.hex ?? "ffffff", 16) || 0,
			target: Target,
			dur: o.TriggerValue(0, [0, 0.5, 1, 2, 3, 5, 8, 10, 15, 20][o.startSpeed || 0]),
			CopyTarget: CopyChannel,
			Hsv: { Hue: o.TriggerValue(8, 0), Saturation: o.TriggerValue(9, 1), Brightness: o.TriggerValue(10, 1), SaturationAdd: (o.TriggerValue(11, 0) & 4) !== 0, BrightnessAdd: (o.TriggerValue(11, 0) & 8) !== 0 },
			Touch: !!o.TriggerValue(4, 0),
			Spawn: !!o.TriggerValue(5, 0),
			Multi: !!o.TriggerValue(6, 0),
			group: o.group || 0,
			groups: o.Groups() as number[],
			control: o.controlId,
			Fired: false,
			Inside: false,
		}
		if (Entry.Spawn && Entry.group > 0) {
			for (const Id of Entry.groups) {
				const Pool = this.SpawnColours.get(Id) ?? []
				Pool.push(Entry)
				this.SpawnColours.set(Id, Pool)
			}
		} else if (Entry.Touch) this.TouchColours.push(Entry)
		else this.triggers.push(Entry)
	}

	private fireSpawn(group: number, instant: boolean, depth: number) {
		if (depth > 8) return // a spawn trigger that (indirectly) spawns itself must not loop forever
		for (const ev of this.spawnPool.get(group) ?? []) {
			if (ev.Once) {
				if (ev.Fired) continue
				ev.Fired = true
			}
			this.fireGroup(ev, instant, depth + 1)
		}
		for (const Entry of this.SpawnColours.get(group) ?? []) {
			if (Entry.Fired && !Entry.Multi) continue
			Entry.Fired = true
			this.RunColour(Entry)
		}
	}

	private fireGroup(e: GEvent, instant = false, depth = 0) {
		this.poseStamp++
		if (e.group <= 0 && !GROUPLESS.has(e.kind) && !(e.kind === "pulse" && e.d)) return
		// what a stop trigger recognises this action by
		const Source: Tag = { owns: e.owns ?? [], control: e.control ?? 0 }
		if (e.kind === "random") {
			this.fireSpawn(Math.random() * 100 < (e.c ?? 50) ? e.group : e.b ?? 0, instant, depth)
			return
		}
		if (e.kind === "shake") {
			if (!instant) {
				this.shakeAmp = e.dx
				this.shakeLeft = e.dur
				this.shakeEvery = e.b ?? 0
				this.shakeClock = 0
			}
			return
		}
		if (e.kind === "gravity") {
			this.gdir = e.dx < 0 ? -1 : 1
			return
		}
		if (e.kind === "zoom") {
			this.zoomFrom = this.zoomNow()
			this.zoomTo = Math.max(0.3, Math.min(4, e.dx || 1))
			this.zoomT = 0
			this.zoomDur = instant ? 0 : e.dur
			this.zoomEase = e.ease ?? 0
			this.zoomEaseRate = e.rate ?? 0
			if (!this.zoomDur) this.applyZoom(this.zoomTo)
			return
		}
		if (e.kind === "warp") {
			this.timeScale = Math.max(0.1, Math.min(4, e.dx || 1))
			return
		}
		if (e.kind === "hideplayer" || e.kind === "showplayer") {
			this.playerHidden = e.kind === "hideplayer"
			return
		}
		if (e.kind === "follow") {
			const Start = this.gOff.get(e.b ?? 0) ?? { x: 0, y: 0 }
			this.gFollows = this.gFollows.filter((f) => f.group !== e.group)
			if (!instant && (e.b ?? 0) > 0) this.gFollows.push({ ...Source, group: e.group, src: e.b ?? 0, t: 0, dur: e.dur, xm: e.dx, ym: e.dy, last: { x: Start.x, y: Start.y } })
			return
		}
		if (e.kind === "followy") {
			this.gFollowY = this.gFollowY.filter((f) => f.group !== e.group)
			const Raised = this.gOff.get(e.group) ?? { x: 0, y: 0 }
			if (!instant && e.dy) this.gOff.set(e.group, { x: Raised.x, y: Raised.y + e.dy })
			if (!instant) this.gFollowY.push({ ...Source, group: e.group, t: 0, dur: e.dur, speed: e.dx, delay: e.c ?? 0, max: e.d ?? 0, lastY: this.y })
			return
		}
		if (e.kind === "areaedit") {
			for (const Effect of this.AreaEffects) {
				if (Effect.group !== e.group || Effect.Type !== e.b) continue
				Effect.dx = e.dx
				Effect.dy = e.dy
				Effect.Length = e.c ?? 0
				Effect.Deadzone = e.d ?? 1
			}
			this.gDirty = true
			return
		}
		if (e.kind === "cameraedge") {
			if (e.d) this.CameraEdges = { Group: 0, Left: false, Right: false, Up: false, Down: false }
			else this.CameraEdges = { Group: e.group, Left: e.dx > 0, Right: e.dy > 0, Up: (e.b ?? 0) > 0, Down: (e.c ?? 0) > 0 }
			return
		}
		if (e.kind === "camerastatic") {
			this.StaticGroup = e.dx > 0 ? 0 : e.group
			return
		}
		if (e.kind === "colourshader") {
			const Shader = e.b ?? 2919
			this.ShaderTweens.set(Shader, { From: Shader === 2905 || Shader === 2907 ? 0 : this.ShaderValues.get(Shader) ?? 0, To: Shader === 2905 || Shader === 2907 ? 1 : e.dx, Time: 0, Duration: instant ? 0 : e.dur, Ease: e.ease ?? 0 })
			if (!instant && e.dur > 0) return
			this.ShaderValues.set(Shader, Shader === 2905 || Shader === 2907 ? 1 : e.dx)
			this.ShaderTweens.delete(Shader)
			this.ApplyShaders()
			return
		}
		if (e.kind === "areaeffect") {
			this.AreaEffects = this.AreaEffects.filter((Effect) => Effect.group !== e.group || Effect.Type !== e.b)
			this.AreaEffects.push({ group: e.group, Type: e.b ?? 3006, dx: e.dx, dy: e.dy, Length: e.c ?? 0, Deadzone: e.d ?? 1 })
			this.AreaTouched = true
			this.gDirty = true
			return
		}
		if (e.kind === "entereffect") {
			this.EnterEffect = e.b ?? 22
			return
		}
		if (e.kind === "areastop") {
			this.AreaEffects = this.AreaEffects.filter((Effect) => Effect.group !== e.group)
			this.gDirty = true
			return
		}
		if (e.kind === "reverse") {
			this.ControlsReversed = !this.ControlsReversed
			return
		}
		if (e.kind === "playercontrol") {
			this.JumpLocked = e.dx > 0
			this.MoveLocked = e.dy > 0
			return
		}
		if (e.kind === "pickup") {
			const Item = e.b ?? 1
			this.ItemCounters.set(Item, (this.ItemCounters.get(Item) ?? 0) + e.dx)
			this.CheckCountWatchers()
			return
		}
		if (e.kind === "instantcount") {
			this.ApplyCountResult(e)
			return
		}
		if (e.kind === "count") {
			if (!this.ApplyCountResult(e)) this.CountWatchers.push(e)
			return
		}
		if (e.kind === "viewrotate") {
			this.ViewRotationFrom = this.ViewRotation
			this.ViewRotationTo = e.dx
			this.ViewRotationTime = 0
			this.ViewRotationDuration = instant ? 0 : e.dur
			this.ViewRotationEase = e.ease ?? 0
			this.ViewRotationEaseRate = e.rate ?? 0
			if (!this.ViewRotationDuration) {
				this.ViewRotation = this.ViewRotationTo
				this.ApplyViewRotation()
			}
			return
		}
		if (e.kind === "camoffset") {
			this.camFrom = { x: this.camOff.x, y: this.camOff.y }
			this.camTo = { x: e.dx * 3, y: e.dy * 3 }
			this.camT = 0
			this.camDur = instant ? 0 : e.dur
			this.camEase = e.ease ?? 0
			this.camEaseRate = e.rate ?? 0
			if (!this.camDur) this.camOff = { x: this.camTo.x, y: this.camTo.y }
			return
		}
		if (e.kind === "touchtrigger") {
			if (!instant && !this.TouchControls.includes(e)) this.TouchControls.push(e)
			return
		}
		if (e.kind === "stop") {
			const Command = e.b ?? 0
			const Hit = (Action: Tag) => (e.useControl ? Action.control === e.group : !!Action.owns?.includes(e.group))
			const Lists = [this.gMoves, this.gTweens, this.gFollows, this.gFollowY, this.gAims, this.gSpawns, this.gFades, this.fades, ...this.gPulse.values(), ...this.gChannelPulses.values()] as Tag[][]
			for (const List of Lists) {
				for (let i = List.length - 1; i >= 0; i--) {
					if (!Hit(List[i])) continue
					if (Command === 0) List.splice(i, 1)
					else List[i].paused = Command === 1
				}
			}
			this.gDirty = true
			return
		}
		if (e.kind === "rotate" && e.aim) {
			if (e.aim.center > 0) this.gPivot.set(e.group, e.aim.center)
			else this.gPivot.delete(e.group)
			if (e.c) this.gLockRot.add(e.group)
			else this.gLockRot.delete(e.group)
			this.gTweens = this.gTweens.filter((m) => !(m.group === e.group && m.kind === "rot"))
			this.gAims = this.gAims.filter((a) => a.group !== e.group)
			const State: AimState = { ...Source, ...e.aim, group: e.group, t: 0, dur: instant && e.dur > 0 ? 0 : e.dur, ease: e.ease ?? 0, rate: e.rate ?? 0, from: this.gRot.get(e.group) ?? 0, reference: this.gRot.get(e.aim.target) ?? 0 }
			this.gAims.push(State)
			this.gDirty = true
			return
		}
		// move time -1: the group keeps turning, "degrees" every second, until a stop trigger ends it
		if (e.kind === "rotate" && e.dur < 0) {
			if ((e.b ?? 0) > 0) this.gPivot.set(e.group, e.b!)
			else this.gPivot.delete(e.group)
			if (e.c) this.gLockRot.add(e.group)
			else this.gLockRot.delete(e.group)
			this.gTweens = this.gTweens.filter((m) => !(m.group === e.group && m.kind === "rot"))
			this.gAims = this.gAims.filter((a) => a.group !== e.group)
			if (!instant) this.gAims.push({ ...Source, spin: e.dx, follow: false, dynamic: false, target: 0, offset: 0, player: false, center: 0, bounds: [], group: e.group, t: 0, dur: -1, ease: 0, rate: 0, from: this.gRot.get(e.group) ?? 0, reference: 0 })
			return
		}
		if (e.kind === "rotate" || e.kind === "scale") {
			if (e.kind === "rotate") this.gAims = this.gAims.filter((a) => a.group !== e.group)
			if ((e.b ?? 0) > 0) this.gPivot.set(e.group, e.b!)
			else this.gPivot.delete(e.group)
			const Parts: ["rot" | "scl" | "sclY", Map<number, number>, number, number][] =
				e.kind === "rotate"
					? [["rot", this.gRot, this.gRot.get(e.group) ?? 0, (this.gRot.get(e.group) ?? 0) + e.dx]]
					: (["scl", "sclY"] as const).map((Kind, Axis) => {
							// a scale trigger multiplies the size the group has now, or divides it ("div by value")
							const Store = Kind === "scl" ? this.gScl : this.gSclY
							const Now = Store.get(e.group) ?? 1
							const Value = Axis ? e.dy : e.dx
							return [Kind, Store, Now, (e.scaleFlags ?? 0) & (Axis ? 2 : 1) ? Now / (Value || 1) : Now * Value]
						})
			if (e.kind === "rotate") {
				if (e.c) this.gLockRot.add(e.group)
				else this.gLockRot.delete(e.group)
			}
			if (e.kind === "scale") {
				for (const [Bit, Store] of [[4, this.gOnlyMove], [8, this.gTurnAxes]] as const) {
					if ((e.scaleFlags ?? 0) & Bit) Store.add(e.group)
					else Store.delete(e.group)
				}
			}
			for (const [kind, store, from, to] of Parts) {
				this.gTweens = this.gTweens.filter((m) => !(m.group === e.group && m.kind === kind))
				if (instant || e.dur <= 0) store.set(e.group, to)
				else this.gTweens.push({ ...Source, group: e.group, kind, from, to, rate: e.rate ?? 0, t: 0, dur: e.dur, ease: e.ease ?? 0 })
			}
			this.gDirty = true
			return
		}
		if (e.kind === "spawn") {
			if (instant || e.dur <= 0) this.fireSpawn(e.group, instant, depth)
			else this.gSpawns.push({ ...Source, group: e.group, t: 0, dur: e.dur })
			return
		}
		if (e.kind === "pulse") {
			if (instant) return
			const Store = e.d ? this.gChannelPulses : this.gPulse
			// a channel pulse is kept by the slot of its colour (BG, ground or a numbered channel)
			const Key = e.d ? PulseSlot(e.group) : e.group
			if (Key < 0) return
			const State: PulseState = { ...Source, hex: e.hex ?? 0xffffff, t: 0, in: e.b ?? 0, hold: e.c ?? 0, out: Math.max(0.05, e.dur), part: e.e ?? 0, hsv: e.hsv, copy: e.copy ? PulseSlot(e.copy) : -1, fixed: e.fixed }
			Store.set(Key, e.exclusive ? [State] : [...(Store.get(Key) ?? []).slice(-7), State])
			return
		}
		if (e.kind === "alpha") {
			const from = this.gAlpha.get(e.group) ?? 1
			this.gFades = this.gFades.filter((f) => f.group !== e.group)
			if (instant || e.dur <= 0) this.gAlpha.set(e.group, e.a ?? 1)
			else this.gFades.push({ ...Source, group: e.group, from, to: e.a ?? 1, t: 0, dur: e.dur })
			return
		}
		if (e.kind === "toggle") {
			if (e.on) this.gHidden.delete(e.group)
			else this.gHidden.add(e.group)
			return
		}
		const cur = this.gOff.get(e.group) ?? { x: 0, y: 0 }
		if (instant || e.dur <= 0) this.gOff.set(e.group, { x: cur.x + e.dx, y: cur.y + e.dy })
		else this.gMoves.push({ ...Source, group: e.group, fx: cur.x, fy: cur.y, tx: cur.x + e.dx, ty: cur.y + e.dy, t: 0, dur: e.dur, lx: !!e.lockX, ly: !!e.lockY, px: this.x, py: this.y })
	}

	private updateGroups(dt: number) {
		while (this.gEvI < this.gEvents.length && this.gEvents[this.gEvI].x <= this.x) {
			const Event = this.gEvents[this.gEvI++]
			if (Event.touchY === undefined || Math.abs(this.y - Event.touchY) <= 45) this.fireGroup(Event)
		}
		for (let i = this.gFades.length - 1; i >= 0; i--) {
			const f = this.gFades[i]
			if ((f as Tag).paused) continue
			f.t += dt
			const k = Math.min(1, f.t / f.dur)
			this.gAlpha.set(f.group, f.from + (f.to - f.from) * k)
			if (k >= 1) this.gFades.splice(i, 1)
		}
		for (let i = this.gSpawns.length - 1; i >= 0; i--) {
			const sp = this.gSpawns[i]
			if ((sp as Tag).paused) continue
			sp.t += dt
			if (sp.t >= sp.dur) {
				this.gSpawns.splice(i, 1)
				this.fireSpawn(sp.group, false, 0)
			}
		}
		for (const Store of [this.gPulse, this.gChannelPulses]) {
			for (const [Key, List] of Store) {
				for (let i = List.length - 1; i >= 0; i--) {
					if (!List[i].paused) List[i].t += dt
					if (List[i].t >= List[i].in + List[i].hold + List[i].out) List.splice(i, 1)
				}
				if (!List.length) {
					if (Store === this.gPulse) this.gDirty = true // one more applyGroups to put the original colours back
					else this.channelsDirty = true
				}
			}
		}
		for (const [Key, List] of this.gPulse) if (!List.length) this.gPulse.delete(Key)
		this.runAims(dt)
		this.pulseChannels()
		for (let i = this.gTweens.length - 1; i >= 0; i--) {
			const tw = this.gTweens[i]
			if (tw.paused) continue
			tw.t += dt
			const k = Math.min(1, tw.t / tw.dur)
			;(tw.kind === "rot" ? this.gRot : tw.kind === "scl" ? this.gScl : this.gSclY).set(tw.group, tw.from + (tw.to - tw.from) * EaseProgress(tw.ease, k, tw.rate))
			if (k >= 1) this.gTweens.splice(i, 1)
		}
		for (let i = this.gFollows.length - 1; i >= 0; i--) {
			const f = this.gFollows[i]
			if (f.paused) {
				// what the followed group does while paused is not copied later
				const Held = this.gOff.get(f.src) ?? { x: 0, y: 0 }
				f.last = { x: Held.x, y: Held.y }
				continue
			}
			const Now = this.gOff.get(f.src) ?? { x: 0, y: 0 }
			const Cur = this.gOff.get(f.group) ?? { x: 0, y: 0 }
			this.gOff.set(f.group, { x: Cur.x + (Now.x - f.last.x) * f.xm, y: Cur.y + (Now.y - f.last.y) * f.ym })
			f.last = { x: Now.x, y: Now.y }
			f.t += dt
			if (f.dur > 0 && f.t >= f.dur) this.gFollows.splice(i, 1)
		}
		for (let i = this.gFollowY.length - 1; i >= 0; i--) {
			const f = this.gFollowY[i]
			if (f.paused) {
				f.lastY = this.y
				continue
			}
			f.t += dt
			if (f.t > f.delay) {
				const Factor = f.max > 0 ? f.max / (f.max + 1) : 1
				const Cur = this.gOff.get(f.group) ?? { x: 0, y: 0 }
				this.gOff.set(f.group, { x: Cur.x, y: Cur.y + (this.y - f.lastY) * f.speed * Factor })
			}
			f.lastY = this.y
			if (f.dur > 0 && f.t >= f.dur + f.delay) this.gFollowY.splice(i, 1)
		}
		if (this.camDur > 0) {
			this.camT += dt
			const k = Math.min(1, this.camT / this.camDur)
			const CamEased = EaseProgress(this.camEase, k, this.camEaseRate)
			this.camOff = { x: this.camFrom.x + (this.camTo.x - this.camFrom.x) * CamEased, y: this.camFrom.y + (this.camTo.y - this.camFrom.y) * CamEased }
			if (k >= 1) this.camDur = 0
		}
		if (this.ViewRotationDuration > 0) {
			this.ViewRotationTime += dt
			const Progress = Math.min(1, this.ViewRotationTime / this.ViewRotationDuration)
			this.ViewRotation = this.ViewRotationFrom + (this.ViewRotationTo - this.ViewRotationFrom) * EaseProgress(this.ViewRotationEase, Progress, this.ViewRotationEaseRate)
			this.ApplyViewRotation()
			if (Progress >= 1) this.ViewRotationDuration = 0
		}
		if (this.zoomDur > 0) {
			this.zoomT += dt
			const k = Math.min(1, this.zoomT / this.zoomDur)
			this.applyZoom(this.zoomFrom + (this.zoomTo - this.zoomFrom) * EaseProgress(this.zoomEase, k, this.zoomEaseRate))
			if (k >= 1) this.zoomDur = 0
		}
		if (this.shakeLeft > 0) {
			this.shakeLeft -= dt
			this.shakeClock -= dt
			if (this.shakeClock <= 0) {
				this.shakeClock = this.shakeEvery
				this.shakeX = (Math.random() - 0.5) * 2 * this.shakeAmp
				this.shakeY = (Math.random() - 0.5) * 2 * this.shakeAmp
			}
		}
		for (let i = this.gMoves.length - 1; i >= 0; i--) {
			const m = this.gMoves[i]
			if (m.paused) continue
			m.t += dt
			const k = Math.min(1, m.t / m.dur)
			this.gOff.set(m.group, { x: m.fx + (m.tx - m.fx) * k + (m.lx ? this.x - m.px : 0), y: m.fy + (m.ty - m.fy) * k + (m.ly ? this.y - m.py : 0) })
			if (k >= 1) {
				m.tx += m.lx ? this.x - m.px : 0
				m.ty += m.ly ? this.y - m.py : 0
				this.gOff.set(m.group, { x: m.tx, y: m.ty })
			}
			if (k >= 1) this.gMoves.splice(i, 1)
		}
	}

	private RestoreEnter() {
		const Editor = pixiApp?.editorNode
		if (!Editor) return
		for (const Chunk of Editor.world.children as any[]) {
			for (const Node of Chunk.children as any[]) {
				if (Node.__enx === undefined) continue
				Node.position.set(Node.__enx, Node.__eny)
				Node.scale.set(Node.__esx, Node.__esy)
				Node.alpha = Node.__ea
				Node.__enx = undefined
			}
		}
	}

	private ApplyEnter() {
		if (this.EnterEffect === 22) {
			this.RestoreEnter()
			return
		}
		const Editor = pixiApp?.editorNode
		if (!Editor) return
		const CameraCenterX = this.x + 90 + this.camOff.x
		const HalfViewWidth = (VIEW_HEIGHT * (window.innerWidth / window.innerHeight)) / 2 / this.zoomNow()
		const ZoneLength = 90
		const ShiftDistance = 60
		const Seen = this.indexed().Around(CameraCenterX - HalfViewWidth - 200, CameraCenterX + HalfViewWidth + 200, this.y - 800, this.y + 800, [])
		for (const { node: Node } of Seen) {
				const Source = Node.obj
				if (!Source || Source.group) continue
				if (Node.__enx === undefined) {
					Node.__enx = Node.position.x
					Node.__eny = Node.position.y
					Node.__esx = Node.scale.x
					Node.__esy = Node.scale.y
					Node.__ea = Node.alpha
				}
				const Progress = Math.min(1, Math.max(0, (HalfViewWidth - Math.abs(Node.__enx - CameraCenterX)) / ZoneLength))
				const Remaining = 1 - Progress
				const Direction = Node.__enx > CameraCenterX ? 1 : -1
				let ShiftX = 0
				let ShiftY = 0
				let ScaleFactor = 1
				if (this.EnterEffect === 24) ShiftY = Remaining * ShiftDistance
				else if (this.EnterEffect === 23) ShiftY = -Remaining * ShiftDistance
				else if (this.EnterEffect === 25) ShiftX = -Remaining * ShiftDistance
				else if (this.EnterEffect === 26) ShiftX = Remaining * ShiftDistance
				else if (this.EnterEffect === 27) ScaleFactor = Progress
				else if (this.EnterEffect === 28) ScaleFactor = 1 + Remaining
				else if (this.EnterEffect === 56) ShiftX = -Direction * Remaining * ShiftDistance
				else if (this.EnterEffect === 57) ShiftX = Direction * Remaining * ShiftDistance
				Node.position.set(Node.__enx + ShiftX, Node.__eny + ShiftY)
				Node.scale.set(Node.__esx * ScaleFactor, Node.__esy * ScaleFactor)
				Node.alpha = Node.__ea * Progress
		}
	}

	/** what the triggers did to all the groups of one object, added together */
	private GroupPose(o: any) {
		const Pose = { x: 0, y: 0, rot: 0, scale: 1, scaleY: 1, alpha: 1, hidden: false, turned: false, pulse: undefined as PulseState[] | undefined }
		for (const Id of o.Groups() as number[]) {
			const Offset = this.gOff.get(Id)
			Pose.x += Offset?.x ?? 0
			Pose.y += Offset?.y ?? 0
			const Turn = this.gRot.get(Id)
			const Size = this.gScl.get(Id)
			const SizeY = this.gSclY.get(Id) ?? Size
			if (Turn !== undefined || Size !== undefined) {
				Pose.turned = true
				if (!this.gLockRot.has(Id)) Pose.rot += Turn ?? 0
				if (!this.gOnlyMove.has(Id)) {
					Pose.scale *= Size ?? 1
					Pose.scaleY *= SizeY ?? 1
				}
				// with a group parent the whole group rotates and scales around it, not each object on its own
				const Pivot = this.gPivot.get(Id)
				const Parent: { x: number; y: number; obj?: any } | undefined = Pivot ? this.GroupAnchors.get(Pivot) : this.GroupParents.get(Id)
				if (Parent && Parent.obj !== o) {
					const Angle = ((Turn ?? 0) * Math.PI) / 180
					const Dx = o.x - Parent.x
					const Dy = o.y - Parent.y
					const [Sx, Sy] = [Size ?? 1, SizeY ?? 1]
					const Turned = this.gTurnAxes.has(Id)
					// scale along the turned axes (scale first, then rotate), or along the level's own x / y
					const [Ax, Ay] = Turned ? [Dx * Sx, Dy * Sy] : [Dx, Dy]
					Pose.x += (Ax * Math.cos(Angle) + Ay * Math.sin(Angle)) * (Turned ? 1 : Sx) - Dx
					Pose.y += (Ay * Math.cos(Angle) - Ax * Math.sin(Angle)) * (Turned ? 1 : Sy) - Dy
				}
			}
			Pose.alpha *= this.gAlpha.get(Id) ?? 1
			if (this.gHidden.has(Id)) Pose.hidden = true
			const Flashing = this.gPulse.get(Id)
			if (Flashing) Pose.pulse = [...(Pose.pulse ?? []), ...Flashing]
		}
		return Pose
	}

	/** put every loaded object that belongs to a group where the triggers moved it (and hide it when toggled off) */
	private applyGroups() {
		const ed = pixiApp?.editorNode
		if (!ed) return
		this.gDirty = false
		const CameraCenterX = this.x + 90 + this.camOff.x
		const HalfViewWidth = (VIEW_HEIGHT * (window.innerWidth / window.innerHeight)) / 2 / this.zoomNow()
		for (const { node } of this.indexed().Grouped) {
				const o = node.obj
				if (!o || !o.group) continue
				const Pose = this.GroupPose(o)
				const pulse = Pose.pulse
				if (pulse) {
					if (node.__pm === undefined) {
						node.__pm = node.mainSprite().tint
						node.__pd = node.detailSprite().tint
					}
					const Main = pulse.filter((p) => p.part !== 2)
					const Detail = pulse.filter((p) => p.part !== 1)
					node.mainSprite().tint = this.pulsed(node.__pm, node.__pm, Main)
					node.detailSprite().tint = this.pulsed(node.__pd, node.__pd, Detail)
				} else if (node.__pm !== undefined) {
					node.mainSprite().tint = node.__pm
					node.detailSprite().tint = node.__pd
					node.__pm = undefined
					node.__pd = undefined
				}
				const AreaDistance = Math.abs(o.x - CameraCenterX)
				let AreaMoveX = 0
				let AreaMoveY = 0
				let AreaRotate = 0
				let AreaScale = 1
				let AreaFade = 1
				for (const Effect of this.AreaEffects) {
					if (!o.HasGroup(Effect.group)) continue
					const AreaLength = Effect.Length > 0 ? Effect.Length : Math.max(1, HalfViewWidth)
					const AreaFullLength = AreaLength * Math.min(1, Math.max(0, Effect.Deadzone))
					const AreaStrength = AreaDistance <= AreaFullLength ? 1 : Math.max(0, 1 - (AreaDistance - AreaFullLength) / Math.max(1, AreaLength - AreaFullLength))
					if (Effect.Type === 3006) {
						AreaMoveX += Effect.dx * AreaStrength
						AreaMoveY += Effect.dy * AreaStrength
					} else if (Effect.Type === 3007) AreaRotate += Effect.dx * AreaStrength
					else if (Effect.Type === 3008) AreaScale *= 1 + (Effect.dx - 1) * AreaStrength
					else if (Effect.Type === 3009) AreaFade *= 1 - (1 - Math.min(1, Math.max(0, Effect.dx))) * AreaStrength
				}
				node.position.set(o.x + Pose.x + AreaMoveX, o.y + Pose.y + AreaMoveY)
				if (Pose.turned || this.AreaTouched) {
					if (node.__pr === undefined) {
						node.__pr = node.rotation
						node.__psx = node.scale.x
						node.__psy = node.scale.y
					}
					node.rotation = node.__pr - ((Pose.rot + AreaRotate) * Math.PI) / 180
					node.scale.set(node.__psx * Pose.scale * AreaScale, node.__psy * Pose.scaleY * AreaScale)
				}
				if (node.__pt === undefined) node.__pt = node.visible
				node.visible = node.__pt && !Pose.hidden
				if (node.__pa === undefined) node.__pa = node.alpha
				node.alpha = node.__pa * Pose.alpha * AreaFade
		}
	}

	/** after the playtest: every grouped object back to where it was built */
	private restoreGroups() {
		const ed = pixiApp?.editorNode
		this.resetGroups()
		if (!ed) return
		for (const chunk of ed.world.children as any[]) {
			for (const node of chunk.children as any[]) {
				const o = node.obj
				if (!o || !o.group) continue
				node.position.set(o.x, o.y)
				if (node.__pr !== undefined) {
					node.rotation = node.__pr
					node.scale.set(node.__psx, node.__psy)
					node.__pr = undefined
				}
				if (node.__pt !== undefined) node.visible = node.__pt
				node.__pt = undefined
				if (node.__pa !== undefined) node.alpha = node.__pa
				node.__pa = undefined
				if (node.__pm !== undefined) {
					node.mainSprite().tint = node.__pm
					node.detailSprite().tint = node.__pd
					node.__pm = undefined
					node.__pd = undefined
				}
			}
		}
	}

	private channelsDirty = false
	private hideClock = 0

	/** touch triggers that were passed: the jump button switches their group */
	private runTouchControls() {
		const Held = this.jump
		if (Held === this.WasHeld) return
		this.WasHeld = Held
		for (const e of this.TouchControls) {
			if (!Held && !e.c) continue
			const Mode = e.b ?? 0
			const Show = Mode === 0 ? this.gHidden.has(e.group) : Held ? Mode === 1 : Mode !== 1
			if (Show) {
				this.gHidden.delete(e.group)
				this.fireSpawn(e.group, false, 0)
			} else this.gHidden.add(e.group)
			this.gDirty = true
		}
	}

	private applyHiddenObjects(Restore: boolean) {
		const ed = pixiApp?.editorNode
		if (!ed) return
		for (const chunk of ed.world.children as any[]) {
			for (const node of chunk.children as any[]) {
				const o = node.obj
				if (!o || !o.HasOption) continue
				if (Restore) {
					if (node.__hid) {
						node.visible = true
						node.__hid = false
					}
				} else if (o.HasOption(10) && !node.__hid) {
					node.visible = false
					node.__hid = true
				}
			}
		}
	}

	private applyChannelTints() {
		this.channelsDirty = false
		if (!pixiApp?.editorNode) return
		for (const { node } of this.indexed().Channelled) {
			const o = node.obj
			if (!o) continue
			const MainColour = this.cols[10000 + o.mainChannel]
			const DetailColour = this.cols[10000 + o.detailChannel]
			if (MainColour === undefined && DetailColour === undefined) continue
			if (node.__cm === undefined) {
				node.__cm = node.mainSprite().tint
				node.__cd = node.detailSprite().tint
			}
			if (MainColour !== undefined) node.mainSprite().tint = MainColour
			if (DetailColour !== undefined) node.detailSprite().tint = DetailColour
		}
	}

	/** the colour of something after the running pulses; "own" is the colour it was built with */
	private pulsed(Base: number, Own: number, List: PulseState[]) {
		let Colour = Base
		for (const p of List) {
			const From = p.copy !== undefined && p.copy >= 0 ? this.cols[p.copy] ?? 0xffffff : p.fixed ? Own : Base
			Colour = this.mix(Colour, p.hsv ? ApplyHsv(From, p.hsv) : p.hex, PulseStrength(p))
		}
		return Colour
	}

	/** pulses aimed at a colour channel: background, ground, and the objects of a numbered channel */
	private pulseChannels() {
		if (!this.gChannelPulses.size) return
		const Background = this.gChannelPulses.get(0)
		const Ground = this.gChannelPulses.get(1)
		if (Background) pixiApp.bgColorOverride = this.pulsed(this.cols[0] ?? DEFAULT_BG_COLOR, this.cols[0] ?? DEFAULT_BG_COLOR, Background)
		if (Ground) pixiApp.groundColorOverride = this.pulsed(this.cols[1] ?? 0x0066ff, this.cols[1] ?? 0x0066ff, Ground)
		const Line = this.gChannelPulses.get(11002)
		if (Line) pixiApp.lineColorOverride = this.pulsed(this.cols[11002] ?? 0xffffff, 0xffffff, Line)
		const ed = pixiApp?.editorNode
		for (const chunk of (ed?.world.children ?? []) as any[]) {
			if (!chunk.loaded) continue
			for (const node of chunk.children as any[]) {
				const o = node.obj
				if (!o) continue
				// objects without a channel of their own are drawn with the Obj colour
				const Main = this.gChannelPulses.get(10000 + (o.mainChannel || 1004))
				const Detail = this.gChannelPulses.get(10000 + o.detailChannel)
				if (!Main && !Detail) continue
				if (node.__cm === undefined) {
					node.__cm = node.mainSprite().tint
					node.__cd = node.detailSprite().tint
				}
				if (Main) node.mainSprite().tint = this.pulsed(this.cols[10000 + o.mainChannel] ?? node.__cm, node.__cm, Main)
				if (Detail) node.detailSprite().tint = this.pulsed(this.cols[10000 + o.detailChannel] ?? node.__cd, node.__cd, Detail)
			}
		}
		for (const [Key, List] of this.gChannelPulses) if (!List.length) this.gChannelPulses.delete(Key)
	}

	/** rotate triggers in aim / follow mode */
	private runAims(dt: number) {
		const Where = (Id: number) => {
			const Anchor = this.GroupAnchors.get(Id)
			const Moved = this.gOff.get(Id)
			return Anchor ? { x: Anchor.x + (Moved?.x ?? 0), y: Anchor.y + (Moved?.y ?? 0) } : null
		}
		for (let i = this.gAims.length - 1; i >= 0; i--) {
			const a = this.gAims[i]
			if (a.paused) continue
			a.t += dt
			if (a.spin !== undefined) {
				this.gRot.set(a.group, a.from + a.spin * a.t)
				this.gDirty = true
				continue
			}
			// dynamic aim and follow mode keep tracking their target, a plain aim picks its angle once
			let Goal = a.dynamic || a.follow ? undefined : a.goal
			if (Goal === undefined) {
				if (a.follow) Goal = a.from + (this.gRot.get(a.target) ?? 0) - a.reference + a.offset
				else {
					const Target = a.player ? { x: this.x, y: this.y } : Where(a.target)
					const Center = Where(a.center > 0 ? a.center : a.group)
					if (Target && Center) {
						let { x, y } = Target
						const [MinX, MaxX, MinY, MaxY] = a.bounds.map((Id) => (Id > 0 ? Where(Id) : null))
						if (MinX) x = Math.max(MinX.x, x)
						if (MaxX) x = Math.min(MaxX.x, x)
						if (MinY) y = Math.max(MinY.y, y)
						if (MaxY) y = Math.min(MaxY.y, y)
						// degrees turn clockwise; take the shorter way round
						const Angle = (-Math.atan2(y - Center.y, x - Center.x) * 180) / Math.PI + a.offset
						const Now = this.gRot.get(a.group) ?? a.from
						const Near = Now + ((((Angle - Now) % 360) + 540) % 360) - 180
						Goal = a.dynamic ? Near : a.from + ((((Angle - a.from) % 360) + 540) % 360) - 180
					} else Goal = a.from
				}
				a.goal = Goal
			}
			const k = a.dur > 0 ? Math.min(1, a.t / a.dur) : 1
			this.gRot.set(a.group, a.from + (Goal - a.from) * EaseProgress(a.ease, k, a.rate))
			this.gDirty = true
			if (k >= 1 && a.dur >= 0) this.gAims.splice(i, 1)
		}
	}

	private restoreChannelTints() {
		const ed = pixiApp?.editorNode
		if (!ed) return
		for (const chunk of ed.world.children as any[]) {
			for (const node of chunk.children as any[]) {
				if (node.__cm === undefined) continue
				node.mainSprite().tint = node.__cm
				node.detailSprite().tint = node.__cd
				node.__cm = undefined
				node.__cd = undefined
			}
		}
	}

	private applyCols() {
		pixiApp.bgColorOverride = this.cols[0]
		pixiApp.groundColorOverride = this.cols[1]
		pixiApp.lineColorOverride = null
	}

	private mix(a: number, b: number, k: number) {
		const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k)
		return (ch(16) << 16) | (ch(8) << 8) | ch(0)
	}

	private updateTriggers(dt: number) {
		this.hideClock -= dt
		if (this.hideClock <= 0) {
			this.hideClock = 0.4
			this.applyHiddenObjects(false)
		}
		while (this.trigI < this.triggers.length && this.triggers[this.trigI].x <= this.x) this.RunColour(this.triggers[this.trigI++])
		for (const Event of this.TouchGroupEvents) {
			const Touching = Math.abs((Event.TouchBoxX ?? 0) - this.x) <= 30 && Math.abs((Event.TouchBoxY ?? 0) - this.y) <= 30
			if (Touching && !Event.Inside && (!Event.Fired || Event.Multi)) {
				Event.Fired = true
				this.fireGroup(Event)
			}
			Event.Inside = Touching
		}
		for (const Entry of this.TouchColours) {
			const Touching = Math.abs(Entry.x - this.x) <= 30 && Math.abs(Entry.y - this.y) <= 30
			if (Touching && !Entry.Inside && (!Entry.Fired || Entry.Multi)) {
				Entry.Fired = true
				this.RunColour(Entry)
			}
			Entry.Inside = Touching
		}
		for (let i = this.fades.length - 1; i >= 0; i--) {
			const f = this.fades[i]
			if ((f as Tag).paused) continue
			f.t += dt
			const k = Math.min(1, f.t / f.dur)
			this.cols[f.target] = this.mix(f.from, f.to, k)
			if (f.target >= 10000) this.channelsDirty = true
			if (k >= 1) this.fades.splice(i, 1)
		}
		this.applyCols()
	}

	private sim(dt: number) {
		this.updateTriggers(dt)
		this.updateGroups(dt)
		let dirIn = (this.right ? 1 : 0) - (this.left ? 1 : 0)
		if (this.ControlsReversed) dirIn = -dirIn
		if (this.MoveLocked) dirIn = 0
		if (this.JumpLocked) {
			this.jump = false
			this.jumpEdge = false
		}
		// every gamemode moves only with A / D
		if (dirIn) this.facing = dirIn
		this.vx = dirIn * this.speed
		if (this.dash > 0) {
			// dash orb: a burst forward with no gravity
			this.dash -= dt
			this.vx = this.facing * this.speed * 1.9
		}
		this.runTouchControls()
		this.poseStamp++
		const things = this.near()
		const s = this.gdir
		const mode = this.mode
		const edge = this.jumpEdge

		// ---- what a click / hold does and how gravity acts in each mode (ported from the reference engine player.js) ----
		const c = speedConsts(this.speed)
		const mf = this.mini ? 0.8 : 1 // mini jump factor
		let g = this.gdir
		if (this.dash > 0) {
			this.vy = 0
		} else if (mode === "cube") {
			if (this.jump && this.onGround && (edge || !this.jumpBlocked)) {
				this.vy = this.trunc(s * c.yStart * mf * V)
				this.onGround = false
				this.puff(5)
			}
			this.vy = this.trunc(this.vy - g * c.grav * ACC * dt)
			if (this.vy * g < -FALL_MAX) this.vy = -g * FALL_MAX
		} else if (mode === "ball") {
			if (edge && this.onGround) {
				// the jump speed points the old way "up", then gravity flips
				this.vy = this.trunc(s * c.yStart * mf * 0.6 * V)
				this.gdir = -s
				this.onGround = false
			}
			this.vy = this.trunc(this.vy - this.gdir * P * 0.6 * ACC * dt)
			if (this.vy * this.gdir < -FALL_MAX) this.vy = -this.gdir * FALL_MAX
		} else if (mode === "spider") {
			if (edge && this.onGround) this.spiderJump()
			this.vy = this.trunc(this.vy - this.gdir * P * 0.6 * ACC * dt)
			if (this.vy * this.gdir < -FALL_MAX) this.vy = -this.gdir * FALL_MAX
		} else if (mode === "ship") {
			const k = this.mini ? 1.176470588 : 1
			const falling = g > 0 ? this.vy < P * V : this.vy > -P * V
			let m1 = this.jump ? -1 : 0.8 // holding thrusts, releasing drags down
			if (!this.jump && !falling && !this.gdAccel) m1 = 1.2
			const m2 = this.jump && falling ? 0.5 : 0.4
			this.vy -= P * ACC * dt * g * m1 * m2 * k
			if (!this.gdAccel) {
				const lo = g > 0 ? -12.8 * V * k : -16 * V * k
				const hi = g > 0 ? 16 * V * k : 12.8 * V * k
				this.vy = Math.max(lo, Math.min(hi, this.vy))
			} else if (this.vy * g < 16 * V * k && this.vy * g > -12.8 * V * k) this.gdAccel = false
		} else if (mode === "ufo") {
			const f = this.mini ? 0.85 : 1
			const up = this.vy * s
			if (this.gdAccel && ((up >= 0 && up < (16 / f) * V) || (up <= 0 && up > (-12.8 / f) * V))) this.gdAccel = false
			if (edge) {
				const jv = (this.mini ? 13.6 : 14) * V
				if (this.vy * s < jv) this.vy = this.trunc(jv * s)
				this.onGround = false
			}
			const mult = this.vy * s >= 2 * c.grav * V ? 1.2 : 0.8
			this.vy = this.trunc(this.vy - s * mult * P * 0.5 * ACC * dt / f)
			if (!this.gdAccel) {
				const upNow = Math.max((-12.8 / f) * V, Math.min((16 / f) * V, this.vy * s))
				this.vy = this.trunc(upNow * s)
			}
		} else if (mode === "wave") {
			// ported from the reference engine _updateWaveJump: hold = 45 degrees up, release = 45 degrees down (mini wave is steeper)
			this.vy = (this.jump ? 1 : -1) * g * this.speed * (this.mini ? 2 : 1)
			if ((this.onGround && this.vy * g <= 0) || (this.y + this.half >= this.ceilY - 0.5 && this.vy * g > 0 && g > 0)) this.vy = 0
		} else if (mode === "swing") {
			// tap flips gravity; the pull is a bit stronger than the ship's (the reference engine _updateSwingJump)
			if (edge) {
				this.gdir = -this.gdir
				g = this.gdir
				this.vy *= 0.8 // the flip takes some of the speed away (the reference engine flipGravity)
				this.onGround = false
				this.jumpEdge = false // one press is one flip, not one per physics step of this frame
			}
			this.vy -= P * (this.mini ? 0.555 : 0.37) * ACC * dt * g // about 1150 units/s², measured from the game
			if (!this.gdAccel) this.vy = Math.max(-16 * V, Math.min(16 * V, this.vy))
		} else if (mode === "robot") {
			const grav = 0.9 * c.grav * ACC
			if (edge && this.onGround) {
				this.vy = this.trunc(s * c.yStart * 0.5 * mf * V)
				this.robotAcc = 0
				this.robotJump = true
				this.onGround = false
			} else if (this.robotJump) {
				// holding the button keeps the jump speed for a moment (gravity is cancelled)
				if (this.jump && this.robotAcc < 1.5) this.robotAcc += dt * 60 * 0.1
				else this.vy = this.trunc(this.vy - s * grav * dt)
				if (this.vy * s < 2 * c.grav * V) this.robotJump = false
			} else {
				this.vy = this.trunc(this.vy - s * grav * dt)
				if (this.vy * s < -FALL_MAX) this.vy = -s * FALL_MAX
			}
		}

		g = this.gdir // a ball jump, pad or orb may have flipped gravity just now

		// ---- vertical move and landing (works for both gravity directions) ----
		const prevY = this.y
		this.y += this.vy * dt
		this.onGround = false
		const ceilOn = mode !== "cube" || g < 0
		if (this.y - this.half <= this.floorY) {
			this.y = this.floorY + this.half
			if (this.vy < 0) this.vy = 0
			if (g > 0) this.onGround = true
		}
		if (ceilOn && this.y + this.half >= this.ceilY) {
			this.y = this.ceilY - this.half
			if (this.vy > 0) this.vy = 0
			if (g < 0) this.onGround = true
		}
		for (const a of this.solids(this.x, this.y)) {
			if (this.vy <= 0 && prevY - this.half >= a.tp - 4) {
				this.y = a.tp + this.half
				this.vy = 0
				if (g > 0) this.onGround = true
			} else if (this.vy >= 0 && prevY + this.half <= a.bt + 4) {
				this.y = a.bt - this.half
				this.vy = 0
				if (g < 0) this.onGround = true
			}
		}

		// ---- horizontal: blocks stop the cube ----
		this.x = Math.max(this.half, this.x + this.vx * dt)
		for (const a of this.solids(this.x, this.y)) {
			if (this.vx > 0) this.x = a.l - this.half
			else if (this.vx < 0) this.x = a.rt + this.half
		}

		// ---- hazards, portals, pads and rings ----
		this.jumpBlocked = false
		for (const b of things) {
			if (b.kind === "hazard" && !settings.noclip?.enabled && this.touches(b, this.half)) return this.die()
			const key = Math.round(b.cx * 7 + b.cy * 13)
			if (b.kind === "portal") {
				if (!this.touches(b, this.half)) continue
				if (b.id === 747) {
					// teleport portal: jump (vertically) to the nearest exit portal ahead of it
					let exit: { x: number; y: number } | null = null
					for (const e of this.exits) if (e.x > b.cx && (!exit || e.x < exit.x)) exit = e
					if (exit) {
						this.waveTrail.cut()
						this.streak.cut()
		this.lineTrail.cut()
						this.y = exit.y
						this.onGround = false
					}
				} else if (PORTALS[b.id] && (PORTALS[b.id] !== this.mode || this.lastPortalKey !== b.cx + "," + b.cy)) { this.lastPortalKey = b.cx + "," + b.cy; this.enterMode(PORTALS[b.id], b.cy, !!(b as any).free); this.setCamera((b as any).obj) }
				else if (GRAVITY_PORTALS[b.id] !== undefined) this.gdir = GRAVITY_PORTALS[b.id]
				else if (b.id === 2926) {
					// green gravity portal: flips once per entry
					if (this.lastPortalKey !== "g" + key) {
						this.lastPortalKey = "g" + key
						this.gdir = -this.gdir
					}
				} else if (b.id === 2902) this.teleport((b as any).obj, 2064)
				else if (b.id === 2063) {
					if (this.startX !== b.cx || this.startY !== b.cy) this.ActivationBurst(b)
					this.startX = b.cx
					this.startY = b.cy
					this.startFlags = (this.gdir < 0 ? 1 : 0) | (this.mini ? 2 : 0)
					this.startSpeedIdx = Math.max(0, [SPEED, 251.16, 387.42, 468, 576].indexOf(this.speed))
					this.checkpoint = this.mode
				}
				else if (SIZE_PORTALS[b.id] !== undefined) this.mini = SIZE_PORTALS[b.id]
				else if (SPEEDS[b.id]) this.speed = SPEEDS[b.id]
				// mirror portals (45 / 46), wave (660) and swing: nothing to do in this platformer
			} else if (b.kind === "special") {
				const hit = this.touches(b, this.half)
				if (!hit) {
					this.used.delete(key)
					continue
				}
				if (b.id === 1813) this.jumpBlocked = true // J block
				else if (b.id === 1829) this.dash = 0 // S block: ends a dash
				if (this.used.has(key) || this.mode === "wave") continue // the wave ignores pads and rings
				const ship = this.mode === "ship"
				const ufo = this.mode === "ufo"
				const ball = this.mode === "ball"
				const spider = this.mode === "spider"
				const robot = this.mode === "robot"
				const mf = this.mini ? 0.8 : 1
				const yS = speedConsts(this.speed).yStart
				if (b.id === 3005) {
					// spider pad
					this.used.add(key)
					this.ActivationBurst(b)
					this.spiderJump()
				} else if (edge && (b.id === 3004 || b.id === 3027 || b.id === 1594)) {
					const Orb: GDObject = (b as any).obj
					if (!(b as any).multi) this.used.add(key)
					this.ActivationBurst(b)
					if (b.id === 3004) this.spiderJump()
					else if (b.id === 3027) this.teleport(Orb, 0)
					else if (Orb.TriggerValue(1, 0)) this.fireGroup({ own: 0, x: this.x, kind: "toggle", group: Orb.TriggerValue(1, 0), dx: 0, dy: 0, dur: 0, on: !!Orb.TriggerValue(2, 1) })
				} else if (PAD_IDS.has(b.id) || FLIP_PADS.has(b.id)) {
					this.used.add(key)
					this.ActivationBurst(b)
					let bump = 1
					if (b.id === 140) bump = ship ? 0.35 : ufo ? 0.4 : ball || spider ? 0.7 : 0.65
					else if (b.id === 1332) bump = ship ? (this.mini ? 0.95 : 0.63) : ufo ? (this.mini ? 0.98 : 0.6) : 1.25
					else if (b.id === 67) bump = 0.8
					const vel = 16 * 2 * bump * mf * (ball || spider ? 0.6 : 1) * V
					this.vy = this.trunc(this.gdir * vel) // pushed the old way "up"; a blue pad then flips gravity
					this.gdAccel = b.id === 1332
					if (b.id === 67) this.gdir = -this.gdir
					this.robotJump = false
					this.onGround = false
				} else if (edge && (ORB_IDS.has(b.id) || b.id === 84 || b.id === 1022 || b.id === 1330)) {
					if (!(b as any).multi) this.used.add(key)
					this.ActivationBurst(b)
					let base = robot ? 0.9 : 1
					if (b.id === 141) base = ship ? 0.37 : ufo ? 0.42 : ball ? 0.77 : 0.72
					else if (b.id === 1333) {
						base = ship ? (this.mini ? 1.4 : 1) : ufo ? (this.mini ? 1.36 : 1.02) : ball ? 1.34 : robot ? 1.28 : spider ? 1.34 : 1.38
						this.gdAccel = true
					} else if (b.id === 84) base = 0.8
					else if (b.id === 1022) base = ship ? 0.7 : 1
					let vel = yS * base * mf
					if (ball || spider) vel *= 0.7
					if (b.id === 1330) {
						// black orb: slams you toward the ground
						vel = ship ? -28 : ufo ? -22.4 : spider ? -33 : -30
						this.gdAccel = true
					}
					if (b.id === 1022) this.gdir = -this.gdir // green: flip first, then launch
					this.vy = this.trunc(this.gdir * vel * V)
					if (b.id === 84) this.gdir = -this.gdir // blue: launch, then flip
					this.robotJump = false
					this.onGround = false
				} else if (edge && DASH_ORBS.has(b.id)) {
					if (!(b as any).multi) this.used.add(key)
					this.ActivationBurst(b)
					this.dash = 0.28
				}
			}
		}
	}

	// the reference engine _gdTrunc: velocities are rounded to 3 decimals of a half step, like the real game does
	private trunc(v: number) {
		const h = v / V / 2
		const i = Math.trunc(h)
		return 2 * (i + Math.trunc((h - i) * 1000) / 1000) * V
	}

	private setCamera(Portal: GDObject) {
		const On = !!Portal.TriggerValue(0, 0) && !!Portal.TriggerValue(1, 0)
		this.cam = On ? { easing: Math.max(1, Portal.TriggerValue(2, 10)), padding: Portal.TriggerValue(3, 0.5), snap: !Portal.TriggerValue(4, 0) } : null
		if (On) this.camY = pixiApp.editorNode.cameraPos.y
	}

	// teleport orb / blue teleport portal: go to the object of the target group (or else to the nearest exit ahead)
	private teleport(Source: GDObject, ExitId: number) {
		this.waveTrail.cut()
		this.streak.cut()
		this.lineTrail.cut()
		const Group = Source.TriggerValue(1, 0)
		const Target = Group ? this.GroupAnchors.get(Group) : undefined
		if (Target) {
			const Offset = this.gOff.get(Group)
			this.x = Target.x + (Offset?.x ?? 0)
			this.y = Target.y + (Offset?.y ?? 0)
		} else if (ExitId) {
			let Best: { x: number; y: number } | null = null
			for (const Exit of this.exits) if (Exit.x > Source.x && (!Best || Exit.x < Best.x)) Best = Exit
			if (!Best) return
			this.y = Best.y
		} else return
		this.onGround = false
	}

	// the ground and ceiling a gamemode portal creates, drawn with the game's ground sprites
	private drawGrounds() {
		const ed: any = pixiApp.editorNode
		const Base: PIXI.TilingSprite = ed.groundTiling
		if (!this.grounds) {
			const Tile = (Top: boolean) => {
				const Sprite = new PIXI.TilingSprite(Base.texture, 100, Base.height)
				Sprite.tileScale.set(Base.tileScale.x, Top ? Math.abs(Base.tileScale.y) : Base.tileScale.y)
				Sprite.anchor.y = Top ? 0 : 1
				return Sprite
			}
			const Line = (Top: boolean) => {
				const Sprite = PIXI.Sprite.from("/gd/world/ground_line.png")
				Sprite.anchor.set(0.5, 1)
				Sprite.scale.y = Top ? -1 : 1
				return Sprite
			}
			this.grounds = { floor: Tile(false), ceil: Tile(true), floorLine: Line(false), ceilLine: Line(true) }
			for (const Sprite of Object.values(this.grounds) as any[]) {
				Sprite.parentGroup = ed.layerGroup
				Sprite.zOrder = 150
				ed.addChild(Sprite)
			}
		}
		const { floor, ceil, floorLine, ceilLine } = this.grounds
		for (const [Sprite, Line, Y, Show] of [[floor, floorLine, this.floorY, this.floorY > 0], [ceil, ceilLine, this.ceilY, this.ceilY < CEIL]] as const) {
			Sprite.visible = Line.visible = Show
			if (!Show) continue
			Sprite.width = Base.width
			Sprite.position.set(Base.x, Y)
			Sprite.tilePosition.x = Base.tilePosition.x
			Sprite.tint = Base.tint
			Line.position.set(ed.cameraPos.x, Y)
		}
	}

	private enterMode(m: Mode, portalY = 0, free = true) {
		this.setMode(m)
		if (free || m === "cube" || m === "robot") {
			this.floorY = 0
			this.ceilY = CEIL
		} else {
			this.floorY = Math.max(0, Math.round(portalY / 30) * 30 - 165)
			this.ceilY = this.floorY + 300
		}
		this.robotJump = false
		this.gdAccel = false
		if (m === "ship") this.vy *= 0.4
	}

	// spider: jumps straight to the surface on the other side and flips gravity
	private spiderJump() {
		const dir = this.gdir // up when gravity pulls down
		let y = this.y
		for (let d = 4; d <= 400; d += 4) {
			const ny = this.y + dir * d
			if (ny - this.half < this.floorY || ny + this.half > this.ceilY || this.solids(this.x, ny).length) break
			y = ny
		}
		if (this.fx && y !== this.y) {
			this.waveTrail.cut()
			this.streak.cut()
		this.lineTrail.cut()
			this.spiderDash.start(this.fx, this.x, this.y, y, this.facing, this.mix(0xffffff, P1, 0.42))
		}
		this.y = y
		this.gdir = -this.gdir
		this.vy = 0
		this.onGround = true
	}

	private die() {
		if (this.trace && settings.hitboxTrail?.enabled) this.hitTrail.die(this.trace, this.x, this.y, this.half)
		this.explode()
		this.pendingDeath = true
		this.dead = 0.6
		if (this.cube) this.cube.visible = false
	}

	// ---------- robot / spider animation (frames come from the reference engine AnimDesc files) ----------
	private poseRig(dt: number) {
		const r = this.rig
		if (!r) return
		const air = !this.onGround
		let anim = "idle"
		if (air) anim = this.vy * this.gdir > 0 ? "jump" : "fall"
		else if (Math.abs(this.vx) > 1) anim = "run"
		if (anim !== r.anim) {
			r.anim = anim
			r.time = 0
		}
		const frames = (RIGS as any)[r.kind].anims[anim] as number[][][]
		if (!frames?.length) return
		// the legs run faster at higher speeds; in between two frames the parts glide
		r.time += dt * (anim === "run" ? this.speed / SPEED : 1)
		const fps = anim === "run" ? 36 : 24
		const At = r.time * fps
		const i = Math.floor(At) % frames.length
		const Next = frames[(i + 1) % frames.length]
		const Part = At % 1
		frames[i].forEach((f, k) => {
			const h = r.holders[k]
			if (!h || !f) return
			const n = Next?.[k] ?? f
			const Mix = (Slot: number) => f[Slot] + (n[Slot] - f[Slot]) * Part
			const Turn = ((((n[4] - f[4]) % 360) + 540) % 360) - 180
			h.position.set(Mix(0), Mix(1))
			h.scale.set(f[2] * (f[5] ? -1 : 1), f[3])
			h.rotation = (-(f[4] + Turn * Part) * Math.PI) / 180
			h.zIndex = f[6]
		})
	}

	// ---------- particles (the reference engine style: hard-edged square sprites, additive blend, shrink + fade; GDWeb player colours) ----------
	private static dot: PIXI.Texture | null = null
	private static getDot() {
		if (Playtest.dot) return Playtest.dot
		const c = document.createElement("canvas")
		c.width = c.height = 64
		const g = c.getContext("2d")!
		// Geometry Dash particles are hard-edged SQUARES (not soft round dots)
		g.fillStyle = "#fff"
		g.fillRect(0, 0, 64, 64)
		return (Playtest.dot = PIXI.Texture.from(c))
	}

	private bit(x: number, y: number, vx: number, vy: number, size: number, life: number, tint: number, spin = 0, grow = 0, gravity = 0, endScale = 0) {
		if (!this.fx) return
		const s = new PIXI.Sprite(Playtest.getDot())
		s.anchor.set(0.5)
		s.width = s.height = size
		s.tint = tint
		s.blendMode = PIXI.BLEND_MODES.ADD
		s.position.set(x, y)
		this.fx.addChild(s)
		this.bits.push({ s, vx, vy, life, max: life, spin, grow, g: gravity, s0: s.scale.x, endScale })
	}

	private updateFx(dt: number) {
		for (let i = this.bits.length - 1; i >= 0; i--) {
			const b = this.bits[i]
			b.life -= dt
			if (b.life <= 0) {
				b.s.destroy()
				this.bits.splice(i, 1)
				continue
			}
			const t = 1 - b.life / b.max // 0 -> 1
			b.vy += b.g * dt
			b.s.x += b.vx * dt
			b.s.y += b.vy * dt
			b.s.rotation += b.spin * dt
			b.s.alpha = 1 - t
			b.s.scale.set(b.s0 * (1 + (b.endScale - 1) * t))
		}
		for (let i = this.booms.length - 1; i >= 0; i--) {
			const e = this.booms[i]
			e.t += dt
			const n = Math.floor(e.t * 30)
			if (n >= BOOM.length) {
				e.s.destroy()
				this.booms.splice(i, 1)
				continue
			}
			e.s.texture = PIXI.Texture.from(`/gd/fx/${(BOOM as any)[n].f}`)
		}
	}

	// Particle numbers are the reference engine's own (player.js _initParticles), halved because a block there is 60 units and
	// ours is 30: 16px "square" sprite at scale 0.5 -> 4 units, speeds 110-190 -> 55-95, gravity 600 -> 300, a spawn every 1/30 s.
	private static readonly PARTICLE_SCALE = 0.5
	private effects(dt: number) {
		this.spiderDash.update(dt)
		const Alive = this.dead <= 0 && !this.playerHidden
		const m = this.mode
		this.waveTrail.update(dt, this.x, this.y, Alive && m === "wave", P1)
		// ship, UFO and swing always leave a streak, ball and robot only in the air, and anything that dashes
		this.lineTrail.update(dt, this.x, this.y, Alive, P1)
		if (Alive && this.trace && settings.hitboxTrail?.enabled) this.hitTrail.add(this.trace, this.x, this.y, this.half)
		const Streaks = this.dash > 0 || m === "ship" || m === "ufo" || ((m === "ball" || m === "robot") && !this.onGround)
		const Back = m === "ship" || m === "ufo" ? 10 * this.facing : 0
		this.streak.update(dt, this.x - Back, this.y, Alive && m !== "wave" && Streaks, P2)
		if (!Alive) return
		const k = this.mini ? 0.6 : 1
		// UFO jump: a small burst under the saucer
		if (m === "ufo" && this.jumpedNow) for (let i = 0; i < 8; i++) this.bit(this.x + (Math.random() - 0.5) * 24 * k, this.y - 12 * this.gdir * k, (Math.random() - 0.5) * 60, -this.gdir * (40 + Math.random() * 60), 4, 0.25 + Math.random() * 0.2, P2)
		// robot boost: flames under its feet while the jump is held
		if (m === "robot" && this.robotJump && this.jump) this.bit(this.x + (Math.random() - 0.5) * 14 * k, this.y - this.gdir * (this.half - 4), (Math.random() - 0.5) * 30 - this.facing * 30, -this.gdir * (60 + Math.random() * 60), 6, 0.2 + Math.random() * 0.15, Math.random() < 0.5 ? 0xff8000 : 0xff3000)
	}

	private trail(dt: number) {
		if (this.dead > 0) return
		if (this.onGround && !this.wasGround) this.puff(4) // landing
		this.wasGround = this.onGround
		this.trailAcc += dt
		const K = Playtest.PARTICLE_SCALE
		while (this.trailAcc > 1 / 30) {
			this.trailAcc -= 1 / 30
			const k = this.mini ? 0.6 : 1
			const back = -this.facing
			const life = 0.15 + Math.random() * 0.3
			if (this.mode === "ship" || this.mode === "ufo") {
				// flying exhaust: 22-38 speed, orange -> red, same 8px square
				const a = ((225 + Math.random() * 90) * Math.PI) / 180
				const v = (22 + Math.random() * 16) * K
				this.bit(this.x + back * 12 * k, this.y - 5 * this.gdir * k, Math.cos(a) * v, -Math.sin(a) * v * this.gdir, 8 * K, life, Math.random() < 0.5 ? 0xff8000 : 0xff3000, 0, 0, -300 * this.gdir, 0)
			} else if (this.onGround && this.mode !== "ball") {
				// feet dust: up and a little sideways, falling back under gravity
				const a = ((225 + Math.random() * 90) * Math.PI) / 180
				const v = (110 + Math.random() * 80) * K
				this.bit(this.x + back * 10 * k, this.y - this.gdir * (this.half - 2), Math.cos(a) * v, -Math.sin(a) * v * this.gdir, 8 * K, life, P1, 0, 0, -600 * K * this.gdir, 0)
			}
		}
	}

	/** landing burst: 250-350 speed, 210-330 degrees, 10px squares, gravity 1000 (scaled like the rest) */
	private puff(n: number) {
		const K = Playtest.PARTICLE_SCALE
		for (let i = 0; i < n * 3; i++) {
			const a = ((210 + Math.random() * 120) * Math.PI) / 180
			const v = (250 + Math.random() * 100) * K
			this.bit(this.x, this.y - this.gdir * (this.half - 2), Math.cos(a) * v, -Math.sin(a) * v * this.gdir, 10 * K, 0.05 + Math.random() * 0.55, P1, 0, 0, -1000 * K * this.gdir, 0)
		}
	}

	private explode() {
		if (!this.fx) return
		const s = new PIXI.Sprite(PIXI.Texture.from(`/gd/fx/${(BOOM as any)[0].f}`))
		s.anchor.set(0.5)
		s.scale.set(0.3, -0.3)
		s.tint = P1
		s.blendMode = PIXI.BLEND_MODES.ADD
		s.position.set(this.x, this.y)
		this.fx.addChild(s)
		this.booms.push({ s, t: 0 })
		// radial burst of round particles, like the GD death explosion: fast, slowed by drag, shrinking away
		for (let i = 0; i < 26; i++) {
			const a = (i / 26) * Math.PI * 2 + Math.random() * 0.4
			const v = 80 + Math.random() * 170
			this.bit(this.x, this.y, Math.cos(a) * v, Math.sin(a) * v, 7 + Math.random() * 7, 0.5 + Math.random() * 0.4, i % 3 ? P1 : P2, 0, 0, 0, 0.05)
		}
		for (let i = 0; i < 10; i++) {
			const a = Math.random() * Math.PI * 2
			const v = 30 + Math.random() * 60
			this.bit(this.x, this.y, Math.cos(a) * v, Math.sin(a) * v, 14 + Math.random() * 10, 0.35, 0xffffff, 0, 0, 0, 0.2)
		}
	}

	private startMusic() {
		this.editorMusic = !!pixiApp.playingMusic
		if (this.editorMusic) pixiApp.stopMusic()
		try {
			const a = new Audio("/gd/music/StereoMadness.mp3")
			a.loop = true
			a.volume = Math.max(0, Math.min(1, Number(getMusicVolume()) || 0.5))
			this.audio = a
			a.play().catch(() => {})
		} catch {}
	}

	private draw(dt: number) {
		if (!this.cube) return
		this.cube.visible = !this.playerHidden
		this.cube.position.set(this.x, this.y)
		const m = this.mode
		const k = this.mini ? 0.6 : 1
		this.cube.scale.x = k * this.facing // face the way we are moving (also when going backwards)
		this.cube.scale.y = (m === "ball" || m === "swing" ? 1 : this.gdir) * k // mirror vertically when gravity is flipped
		this.drawHitbox()
		this.DrawObjectHitboxes()
		if (m === "ship") this.cube.rotation = Math.atan2(this.vy, 300) * 0.8 * this.facing
		else if (m === "wave") this.cube.rotation = Math.atan2(this.vy, this.speed) * this.facing
		else if (m === "cube") {
			if (this.onGround) this.spin = Math.round(this.spin / (Math.PI / 2)) * (Math.PI / 2)
			else this.spin -= dt * 7 * this.gdir * this.facing
			this.cube.rotation = this.spin
		} else if (m === "ball") {
			this.spin -= (this.vx / 15) * dt
			this.cube.rotation = this.spin
		} else if (m === "swing") {
			// nose along the flight path (the reference engine updateSwingRotation)
			const Aim = this.onGround ? 0 : Math.atan2(this.vy, SPEED) * this.facing
			this.cube.rotation += (Aim - this.cube.rotation) * Math.min(1, dt * 9)
			this.drawFlames(dt)
		} else if (m === "ufo") {
			// lean with the climb
			const Lean = Math.max(-0.25, Math.min(0.25, (this.vy / 1600) * this.facing))
			this.cube.rotation += (Lean - this.cube.rotation) * Math.min(1, dt * 12)
		} else this.cube.rotation = 0
	}

	// back jet always burns; the one below in normal gravity, the one above when flipped
	private drawFlames(dt: number) {
		this.flameTime += dt
		this.flames.forEach((Flame, i) => {
			const On = i === 0 || (i === 1 ? this.gdir > 0 : this.gdir < 0)
			Flame.growth = On ? Math.min(1, Flame.growth + dt / 0.2) : Math.max(0, Flame.growth - dt / 0.5)
			const Size = Flame.growth * Flame.growth * (3 - 2 * Flame.growth)
			const Flicker = 0.975 + 0.195 * Math.sin(this.flameTime * (65 / 1.5) + i)
			Flame.sprite.visible = Size > 0.01
			// negative y: the world is drawn upside down
			Flame.sprite.scale.set(0.41 * Size, -0.5 * Flicker * Size)
		})
	}

	private focus(snap: boolean) {
		const ed = pixiApp.editorNode
		const half = VIEW_HEIGHT / 2
		const StaticAnchor = this.StaticGroup ? this.GroupAnchors.get(this.StaticGroup) : undefined
		const StaticOffset = StaticAnchor ? this.gOff.get(this.StaticGroup) : undefined
		let ty = StaticAnchor ? StaticAnchor.y + (StaticOffset?.y ?? 0) + this.camOff.y : Math.max(half - 60, this.y - 10) + this.camOff.y
		let tx = StaticAnchor ? StaticAnchor.x + (StaticOffset?.x ?? 0) + this.camOff.x : this.x + 90 + this.camOff.x
		if (!StaticAnchor) {
			if (this.floorY > 0 || this.ceilY < CEIL) ty = (this.floorY + this.ceilY) / 2 + this.camOff.y // between the borders
			else if (this.cam) {
				const Reach = (half / this.zoomNow()) * (1 - this.cam.padding)
				if (snap) this.camY = ty
				this.camY = Math.max(half - 60, Math.min(this.y + Reach, Math.max(this.y - Reach, this.camY)))
				ty = (this.cam.snap ? Math.round(this.camY / 30) * 30 : this.camY) + this.camOff.y
			}
		}
		const EdgeAnchor = this.CameraEdges.Group ? this.GroupAnchors.get(this.CameraEdges.Group) : undefined
		if (EdgeAnchor) {
			const EdgeOffset = this.gOff.get(this.CameraEdges.Group)
			const EdgeX = EdgeAnchor.x + (EdgeOffset?.x ?? 0)
			const EdgeY = EdgeAnchor.y + (EdgeOffset?.y ?? 0)
			const EdgeHalfWidth = (half * (window.innerWidth / window.innerHeight)) / this.zoomNow()
			const EdgeHalfHeight = half / this.zoomNow()
			if (this.CameraEdges.Left) tx = Math.max(tx, EdgeX + EdgeHalfWidth)
			if (this.CameraEdges.Right) tx = Math.min(tx, EdgeX - EdgeHalfWidth)
			if (this.CameraEdges.Down) ty = Math.max(ty, EdgeY + EdgeHalfHeight)
			if (this.CameraEdges.Up) ty = Math.min(ty, EdgeY - EdgeHalfHeight)
		}
		const k = snap ? 1 : 0.12
		const Shaking = this.shakeLeft > 0 ? 1 : 0
		const kY = snap ? 1 : this.cam ? 1 / this.cam.easing : k
		ed.cameraPos = vec(ed.cameraPos.x + (tx - ed.cameraPos.x) * k + this.shakeX * Shaking, ed.cameraPos.y + (ty - ed.cameraPos.y) * kY + this.shakeY * Shaking)
		this.drawGrounds()
		if (snap) this.draw(0)
	}
}

let MusicScrub: Playtest | null = null
const GetMusicScrub = () => (MusicScrub ??= new Playtest(() => {}))
export const StartMusicScrub = (FromX: number) => GetMusicScrub().StartScrub(FromX)
export const StepMusicScrub = (CurrentX: number, Seconds: number) => MusicScrub?.StepScrub(CurrentX, Seconds)
export const StopMusicScrub = () => MusicScrub?.StopScrub()
