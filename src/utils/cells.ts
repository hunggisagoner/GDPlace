// painted grid cells <-> rectangles [x1, y1, x2, y2] (x2, y2 not included)
export type Rect = [number, number, number, number]

// rows of neighbouring cells first, then equal rows on top of each other are joined
export function toRects(cells: Iterable<string>): Rect[] {
	const rows = new Map<number, number[]>()
	for (const c of cells) {
		const [x, y] = c.split(",").map(Number)
		if (!rows.has(y)) rows.set(y, [])
		rows.get(y)!.push(x)
	}
	const out: Rect[] = []
	let open = new Map<string, Rect>()
	let lastY = NaN
	for (const y of [...rows.keys()].sort((a, b) => a - b)) {
		const xs = rows.get(y)!.sort((a, b) => a - b)
		const next = new Map<string, Rect>()
		for (let i = 0; i < xs.length; ) {
			let j = i
			while (xs[j + 1] === xs[j] + 1) j++
			const key = `${xs[i]},${xs[j] + 1}`
			const above = y === lastY + 1 ? open.get(key) : undefined
			const rect: Rect = above ?? [xs[i], y, xs[j] + 1, y + 1]
			if (above) above[3] = y + 1
			else out.push(rect)
			next.set(key, rect)
			i = j + 1
		}
		open = next
		lastY = y
	}
	return out
}
