// The loaded objects of the level, sorted for a playtest, so that a run only ever looks at what it needs:
// a grid of the objects that never move, and short lists of the ones triggers can change.
const CELL = 200

export type Entry = { node: any; order: number; box: any; obj: any; shown: boolean; stamp?: number }

export class ObjectIndex {
	private signature = ""
	private cells = new Map<string, Entry[]>() // objects without a group
	private wide: Entry[] = [] // too big for the margin around the screen: always drawn
	private onScreen = new Set<Entry>()
	Grouped: Entry[] = []
	Channelled: Entry[] = []
	Static: Entry[] = []

	// true when the index had to be built again (chunks can finish loading in the middle of a run)
	Refresh(World: any) {
		let Chunks = 0, Count = 0
		for (const chunk of World.children as any[]) {
			if (!chunk.loaded) continue
			Chunks++
			Count += chunk.children.length
		}
		const Signature = `${Chunks},${Count}`
		if (Signature === this.signature) return false
		this.signature = Signature
		this.ShowAll()
		this.cells.clear()
		this.wide = []
		this.Grouped = []
		this.Channelled = []
		this.Static = []
		let Order = 0
		for (const chunk of World.children as any[]) {
			if (!chunk.loaded) continue
			for (const node of chunk.children as any[]) {
				const o = node.obj
				if (!o) continue
				const Item: Entry = { node, order: Order++, box: undefined, obj: o, shown: true }
				if (o.mainChannel > 0 || o.detailChannel > 0) this.Channelled.push(Item)
				if (o.group) {
					this.Grouped.push(Item)
					continue
				}
				this.Static.push(Item)
				if (Math.max(o.scale * (o.scaleX || 1), o.scale * (o.scaleY || 1)) > 3 || o.warp?.length) this.wide.push(Item)
				const Key = `${Math.floor(o.x / CELL)},${Math.floor(o.y / CELL)}`
				const Cell = this.cells.get(Key)
				if (Cell) Cell.push(Item)
				else this.cells.set(Key, [Item])
			}
		}
		// everything counts as drawn until the next Cull (a music scrub never culls, and keeps seeing all)
		this.onScreen = new Set(this.Static)
		return true
	}

	// the objects without a group whose cell touches this rectangle
	Around(Left: number, Right: number, Bottom: number, Top: number, Into: Entry[]) {
		for (let i = Math.floor(Left / CELL); i <= Math.floor(Right / CELL); i++)
			for (let j = Math.floor(Bottom / CELL); j <= Math.floor(Top / CELL); j++) {
				const Cell = this.cells.get(`${i},${j}`)
				if (Cell) for (const Item of Cell) Into.push(Item)
			}
		return Into
	}

	// only what the camera can see is drawn; everything else keeps working, it is just not rendered
	Cull(CenterX: number, CenterY: number, Radius: number) {
		const Visible = new Set<Entry>(this.Around(CenterX - Radius, CenterX + Radius, CenterY - Radius, CenterY + Radius, []))
		for (const Item of this.wide) Visible.add(Item)
		for (const Item of this.onScreen)
			if (!Visible.has(Item)) {
				Item.node.renderable = false
				Item.shown = false
			}
		for (const Item of Visible)
			if (!Item.shown) {
				Item.node.renderable = true
				Item.shown = true
			}
		this.onScreen = Visible
		// grouped objects move, so they are tested where they are now
		for (const Item of this.Grouped) {
			const node = Item.node
			node.renderable = Math.abs(node.x - CenterX) < Radius && Math.abs(node.y - CenterY) < Radius
		}
		return Visible
	}

	// back in the editor: everything is drawn again
	ShowAll() {
		for (const List of [this.Static, this.Grouped])
			for (const Item of List) {
				if (!Item.node.destroyed) Item.node.renderable = true
				Item.shown = true
			}
		this.onScreen.clear()
	}

	Reset() {
		this.ShowAll()
		this.signature = ""
		this.cells.clear()
		this.wide = []
		this.Grouped = []
		this.Channelled = []
		this.Static = []
	}
}
