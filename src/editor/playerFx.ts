// The particles of a playing icon, used for our own player and for the others in multiplayer.
// Numbers are the reference engine's own (player.js _initParticles), halved because a block there is 60 units and
// ours is 30: 16px "square" sprite at scale 0.5 -> 4 units, speeds 110-190 -> 55-95, gravity 600 -> 300, a spawn every 1/30 s.
export const P1 = 0x7dff00
export const P2 = 0x00ffff
const K = 0.5

export type Body = { x: number; y: number; mode: string; gdir: number; facing: number; mini: boolean; half: number; onGround: boolean; boost: boolean }
export type Spawn = (x: number, y: number, vx: number, vy: number, size: number, life: number, tint: number, spin?: number, grow?: number, gravity?: number, endScale?: number) => void

// flying exhaust and feet dust; returns the time not used yet
export function trailParticles(spawn: Spawn, p: Body, time: number) {
	while (time > 1 / 30) {
		time -= 1 / 30
		const k = p.mini ? 0.6 : 1
		const back = -p.facing
		const life = 0.15 + Math.random() * 0.3
		const a = ((225 + Math.random() * 90) * Math.PI) / 180
		if (p.mode === "ship" || p.mode === "ufo") {
			// 22-38 speed, orange -> red, same 8px square
			const v = (22 + Math.random() * 16) * K
			spawn(p.x + back * 12 * k, p.y - 5 * p.gdir * k, Math.cos(a) * v, -Math.sin(a) * v * p.gdir, 8 * K, life, Math.random() < 0.5 ? 0xff8000 : 0xff3000, 0, 0, -300 * p.gdir, 0)
		} else if (p.onGround && p.mode !== "ball") {
			// up and a little sideways, falling back under gravity
			const v = (110 + Math.random() * 80) * K
			spawn(p.x + back * 10 * k, p.y - p.gdir * (p.half - 2), Math.cos(a) * v, -Math.sin(a) * v * p.gdir, 8 * K, life, P1, 0, 0, -600 * K * p.gdir, 0)
		}
	}
	return time
}

/** landing burst: 250-350 speed, 210-330 degrees, 10px squares, gravity 1000 (scaled like the rest) */
export function landingParticles(spawn: Spawn, p: Body, n: number) {
	for (let i = 0; i < n * 3; i++) {
		const a = ((210 + Math.random() * 120) * Math.PI) / 180
		const v = (250 + Math.random() * 100) * K
		spawn(p.x, p.y - p.gdir * (p.half - 2), Math.cos(a) * v, -Math.sin(a) * v * p.gdir, 10 * K, 0.05 + Math.random() * 0.55, P1, 0, 0, -1000 * K * p.gdir, 0)
	}
}

export function jumpParticles(spawn: Spawn, p: Body, jumped: boolean) {
	const k = p.mini ? 0.6 : 1
	// UFO jump: a small burst under the saucer
	if (p.mode === "ufo" && jumped) for (let i = 0; i < 8; i++) spawn(p.x + (Math.random() - 0.5) * 24 * k, p.y - 12 * p.gdir * k, (Math.random() - 0.5) * 60, -p.gdir * (40 + Math.random() * 60), 4, 0.25 + Math.random() * 0.2, P2)
	// robot boost: flames under its feet while the jump is held
	if (p.mode === "robot" && p.boost) spawn(p.x + (Math.random() - 0.5) * 14 * k, p.y - p.gdir * (p.half - 4), (Math.random() - 0.5) * 30 - p.facing * 30, -p.gdir * (60 + Math.random() * 60), 6, 0.2 + Math.random() * 0.15, Math.random() < 0.5 ? 0xff8000 : 0xff3000)
}
