import { GD_Z_LAYERS } from "./object"
// Admin level import: reads a Geometry Dash .gdlvl / .gmd file (or a bare level string) in the browser, turns every
// object into the GD Place object format and sends them to the server in batches ("importLevel" admin action).
// .gdlvl = gzip + base64url of the .gmd XML, .gmd = plist XML whose k4 holds the level string (usually base64url + gzip).

export type ObjectInfo = { tintable: boolean; solid: boolean }
export type Parsed = { texts: string[]; unknown: number; total: number }

const fromB64url = (s: string) => {
	const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/").replace(/[^A-Za-z0-9+/=]/g, ""))
	const out = new Uint8Array(bin.length)
	for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
	return out
}

const inflate = async (bytes: Uint8Array, format: "gzip" | "deflate") => {
	const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream(format))
	return new Response(stream).text()
}

const inflateAny = async (bytes: Uint8Array) => {
	try {
		return await inflate(bytes, "gzip")
	} catch {
		return inflate(bytes, "deflate") // very old levels are plain zlib
	}
}

// the raw level string ("header;obj;obj;...") from whatever the person picked
export async function levelStringFromFile(text: string): Promise<string> {
	let xml = text.trim()
	if (!xml.startsWith("<")) {
		// .gdlvl (or a bare compressed level string): decode, and see what comes out
		try {
			xml = (await inflateAny(fromB64url(xml))).trim()
		} catch {
			return xml
		}
	}
	if (!xml.startsWith("<")) return xml // it was a bare level string
	const m = xml.match(/<k>k4<\/k>\s*<s>([\s\S]*?)<\/s>/)
	if (!m) throw new Error("No level data (k4) in this file")
	const data = m[1].trim()
	if (data.includes(";")) return data // not compressed
	return (await inflateAny(fromB64url(data))).trim()
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
const num = (n: number) => String(Number(n.toFixed(2)))

type Channel = {
	hex: string
	blending: boolean
	opacity: number
	copy?: string // channel this one copies its colour from
	copyOpacity?: boolean
	hsv?: { h: number; s: number; v: number; addS: boolean; addV: boolean }
}

// GD's built-in channels that levels use without defining them (1005 / 1006 = the player colours)
const DEFAULT_CHANNELS: Record<string, string> = { "1005": "7dff00", "1006": "00ffff", "1007": "ffffff", "1004": "ffffff" }

function rgbToHsv(hex: string): [number, number, number] {
	const r = parseInt(hex.slice(0, 2), 16) / 255, g = parseInt(hex.slice(2, 4), 16) / 255, b = parseInt(hex.slice(4, 6), 16) / 255
	const max = Math.max(r, g, b), d = max - Math.min(r, g, b)
	let h = 0
	if (d > 1e-5) h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
	return [h * 60, max ? d / max : 0, max]
}
function hsvToHex(h: number, s: number, v: number): string {
	const f = (n: number) => {
		const k = (n + h / 60) % 6
		return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255).toString(16).padStart(2, "0")
	}
	return f(5) + f(3) + f(1)
}

function parseChannels(header: string): Map<string, Channel> {
	const map = new Map<string, Channel>()
	const parts = header.split(",")
	const at = parts.indexOf("kS38")
	if (at < 0 || !parts[at + 1]) return map
	for (const chunk of parts[at + 1].split("|")) {
		const f = chunk.split("_")
		const kv: Record<string, string> = {}
		for (let i = 0; i + 1 < f.length; i += 2) kv[f[i]] = f[i + 1]
		if (kv["6"] === undefined) continue
		const h = (n: string) => clamp(parseInt(kv[n] ?? "255") || 0, 0, 255).toString(16).padStart(2, "0")
		const ch: Channel = {
			hex: h("1") + h("2") + h("3"),
			blending: kv["5"] === "1",
			opacity: kv["7"] === undefined ? 1 : parseFloat(kv["7"]),
		}
		if (kv["9"] && kv["9"] !== "0" && kv["9"] !== "-1") {
			ch.copy = kv["9"]
			ch.copyOpacity = kv["17"] === "1"
			const v = (kv["10"] ?? "").split("a")
			if (v.length >= 5) ch.hsv = { h: parseFloat(v[0]), s: parseFloat(v[1]), v: parseFloat(v[2]), addS: v[3] === "1", addV: v[4] === "1" }
		}
		map.set(kv["6"], ch)
	}
	return map
}

// follows "copy colour" links (with their HSV shift) until a channel that owns its colour
function resolveChannel(channels: Map<string, Channel>, id: string, depth = 0): Channel | undefined {
	const c = channels.get(id)
	if (!c) return DEFAULT_CHANNELS[id] ? { hex: DEFAULT_CHANNELS[id], blending: false, opacity: 1 } : undefined
	if (!c.copy || depth > 10) return c
	const base = resolveChannel(channels, c.copy, depth + 1)
	if (!base) return c
	let hex = base.hex
	if (c.hsv) {
		const [h, s, v] = rgbToHsv(base.hex)
		hex = hsvToHex(
			(((h + c.hsv.h) % 360) + 360) % 360,
			clamp(c.hsv.addS ? s + c.hsv.s : s * c.hsv.s, 0, 1),
			clamp(c.hsv.addV ? v + c.hsv.v : v * c.hsv.v, 0, 1)
		)
	}
	return { hex, blending: c.blending, opacity: c.copyOpacity ? base.opacity : c.opacity }
}

// base64url UTF-8 -> the URI-encoded form an object string holds; cut to what the server accepts (40 characters, 200 encoded)
const TextOf = (Raw: string | undefined) => {
	if (!Raw) return ""
	let Text = ""
	try {
		const Bytes = atob(Raw.replace(/-/g, "+").replace(/_/g, "/"))
		Text = new TextDecoder().decode(Uint8Array.from(Bytes, (Char) => Char.charCodeAt(0)))
	} catch {
		return ""
	}
	const Chars = [...Text.replace(/[\u0000-\u001f]/g, "")]
	while (Chars.join("").length > 40 || encodeURIComponent(Chars.join("")).length > 200) Chars.pop()
	return encodeURIComponent(Chars.join(""))
}

const TriggerNumber = (Raw: string | undefined, Fallback: number) => {
	const Parsed = parseFloat(Raw ?? "")
	return clamp(Number.isFinite(Parsed) ? Parsed : Fallback, -99999, 99999)
}

const FirstGroup = (Raw: string | undefined) => {
	const Parsed = parseInt((Raw ?? "").split(".")[0])
	return Number.isFinite(Parsed) ? clamp(Parsed, 0, 999) : 0
}

const ColourTriggerValues = (p: Record<string, string>, Fade: number, Channel: number) => {
	const CopyId = clamp(Math.round(TriggerNumber(p["50"], 0)), 0, 9999)
	const HsvParts = (p["49"] ?? "").split("a").map((Part) => parseFloat(Part))
	const HsvPart = (Index: number, Fallback: number) => (Number.isFinite(HsvParts[Index]) ? Math.round(HsvParts[Index] * 100) / 100 : Fallback)
	const Bits = (p["60"] === "1" ? 2 : 0) + (HsvPart(3, 0) === 1 ? 4 : 0) + (HsvPart(4, 0) === 1 ? 8 : 0)
	const PlayerColour = p["15"] === "1" ? 1 : p["16"] === "1" ? 2 : 0
	return [Fade, Channel, CopyId > 0 ? 1 : 0, PlayerColour, p["11"] === "1" ? 1 : 0, p["62"] === "1" ? 1 : 0, p["87"] === "1" ? 1 : 0, Math.max(1, CopyId), HsvPart(0, 0), HsvPart(1, 1), HsvPart(2, 1), Bits]
}

const TimedTail = (p: Record<string, string>) => [TriggerNumber(p["30"], 0), p["11"] === "1" ? 1 : 0, p["62"] === "1" ? 1 : 0, p["87"] === "1" ? 1 : 0]

// touch, spawn, multi
const ActivationOf = (p: Record<string, string>) => [p["11"] === "1" ? 1 : 0, p["62"] === "1" ? 1 : 0, p["87"] === "1" ? 1 : 0]

const PulsePalette = [0xffffff, 0xff0000, 0xff8000, 0xffff00, 0x00ff00, 0x00ffff, 0x0066ff, 0x8000ff, 0xff00ff, 0x000000]

const NearestPulseColour = (p: Record<string, string>) => {
	const Red = clamp(parseInt(p["7"] ?? "255") || 0, 0, 255)
	const Green = clamp(parseInt(p["8"] ?? "255") || 0, 0, 255)
	const Blue = clamp(parseInt(p["9"] ?? "255") || 0, 0, 255)
	let BestIndex = 0
	let BestDistance = Infinity
	PulsePalette.forEach((Colour, Index) => {
		const Distance = (((Colour >> 16) & 255) - Red) ** 2 + (((Colour >> 8) & 255) - Green) ** 2 + ((Colour & 255) - Blue) ** 2
		if (Distance < BestDistance) {
			BestDistance = Distance
			BestIndex = Index
		}
	})
	return BestIndex
}

const TriggerFields = (id: number, p: Record<string, string>): { startMode: number; startSpeed?: number; trig: number[] } | null => {
	switch (id) {
		case 29:
		case 30:
		case 900:
			return { startMode: 0, trig: ColourTriggerValues(p, TriggerNumber(p["10"], 0), id === 29 ? 1000 : id === 30 ? 1001 : 1009) }
		case 12: case 13: case 47: case 111: case 660: case 745: case 1331: case 1933:
			return p["111"] === "1" || p["112"] === "1" || p["370"] === "1"
				? { startMode: 0, trig: [p["111"] === "1" ? 1 : 0, p["112"] === "1" ? 1 : 0, TriggerNumber(p["113"], 10), TriggerNumber(p["114"], 0.5), p["370"] === "1" ? 1 : 0] }
				: null
		case 36: case 84: case 141: case 1022: case 1330: case 1333: case 1704: case 1751: case 3004:
			return p["99"] === "1" ? { startMode: 0, trig: [1] } : null
		case 3027: case 1594: case 2902:
			return { startMode: 0, trig: [p["99"] === "1" ? 1 : 0, clamp(Math.round(TriggerNumber(p["51"], 0)), 0, 999), p["56"] === "1" ? 1 : 0] }
		case 899:
			return { startMode: 0, trig: ColourTriggerValues(p, TriggerNumber(p["10"], 0), clamp(Math.round(TriggerNumber(p["23"], 1000)), 0, 9999)) }
		case 901:
			return {
				startMode: FirstGroup(p["51"]),
				trig: [TriggerNumber(p["28"], 0), TriggerNumber(p["29"], 0), TriggerNumber(p["10"], 0), p["11"] === "1" ? 1 : 0, p["62"] === "1" ? 1 : 0, p["58"] === "1" ? 1 : 0, p["59"] === "1" ? 1 : 0],
			}
		case 1049:
			return { startMode: FirstGroup(p["51"]), startSpeed: p["56"] === "1" ? 1 : 0, trig: [(p["11"] === "1" ? 8 : 0) + (p["62"] === "1" ? 16 : 0)] }
		case 1007:
			return { startMode: FirstGroup(p["51"]), trig: [clamp(TriggerNumber(p["35"], 1), 0, 1), TriggerNumber(p["10"], 0), p["11"] === "1" ? 1 : 0, p["62"] === "1" ? 1 : 0, p["87"] === "1" ? 1 : 0] }
		case 1006: {
			const Fade = [TriggerNumber(p["47"], 0.5), TriggerNumber(p["45"], 0), TriggerNumber(p["46"], 0)]
			const Colour = [TriggerNumber(p["7"], 255), TriggerNumber(p["8"], 255), TriggerNumber(p["9"], 255)]
			const ToGroup = p["52"] === "1"
			const HsvParts = (p["49"] ?? "").split("a").map((Part) => parseFloat(Part))
			const HsvPart = (Index: number, Fallback: number) => (Number.isFinite(HsvParts[Index]) ? Math.round(HsvParts[Index] * 100) / 100 : Fallback)
			const Hsv = [p["48"] === "1" ? 1 : 0, HsvPart(0, 0), HsvPart(1, 1), HsvPart(2, 1), (HsvPart(3, 0) === 1 ? 4 : 0) + (HsvPart(4, 0) === 1 ? 8 : 0), clamp(TriggerNumber(p["50"], 0), 0, 9999), 0, p["86"] === "1" ? 1 : 0]
			// a channel pulse may aim at a special channel (BG = 1000 ...), which is above the highest group id
			const Target = ToGroup ? FirstGroup(p["51"]) : clamp(Math.round(TriggerNumber(p["51"], 0)), 0, 9999)
			return { startMode: Target, startSpeed: NearestPulseColour(p), trig: [...Fade, ...Colour, ToGroup ? 0 : 1, p["65"] === "1" ? 1 : p["66"] === "1" ? 2 : 0, ...ActivationOf(p), ...Hsv] }
		}
		case 1268:
			return { startMode: FirstGroup(p["51"]), trig: [TriggerNumber(p["63"], 0), 0, p["11"] === "1" ? 8 : 0] }
		case 1346:
			return { startMode: FirstGroup(p["51"]), trig: [TriggerNumber(p["68"], 0), TriggerNumber(p["10"], 0), TriggerNumber(p["30"], 0), ...ActivationOf(p), TriggerNumber(p["69"], 0), TriggerNumber(p["71"], 0), p["70"] === "1" ? 1 : 0, ...[100, 394, 397, 401, 402, 138, 200, 516, 518, 517, 519, 85].map((Key) => TriggerNumber(p[String(Key)], 0))] }
		case 2067:
			return { startMode: FirstGroup(p["51"]), trig: [TriggerNumber(p["150"], 1), TriggerNumber(p["10"], 0), TriggerNumber(p["30"], 0), ...ActivationOf(p), TriggerNumber(p["151"], 1), TriggerNumber(p["71"], 0), TriggerNumber(p["85"], 0), ...["153", "154", "133", "577", "452"].map((Key) => (p[Key] === "1" ? 1 : 0))] }
		case 1616:
			return { startMode: FirstGroup(p["51"]), trig: [TriggerNumber(p["580"], 0), ...ActivationOf(p), p["535"] === "1" ? 1 : 0] }
		case 1347:
			return { startMode: FirstGroup(p["51"]), trig: [TriggerNumber(p["71"], 0), TriggerNumber(p["10"], 0), TriggerNumber(p["72"], 1), TriggerNumber(p["73"], 1), ...ActivationOf(p)] }
		case 1814:
			return { startMode: FirstGroup(p["51"]), trig: [TriggerNumber(p["10"], 0), TriggerNumber(p["90"], 1), TriggerNumber(p["91"], 0), TriggerNumber(p["92"], 0), TriggerNumber(p["105"], 0), ...ActivationOf(p)] }
		case 1520:
			return { startMode: 0, trig: [TriggerNumber(p["75"], 3), TriggerNumber(p["10"], 1), TriggerNumber(p["84"], 0), ...ActivationOf(p)] }
		case 1913:
			return { startMode: 0, trig: [TriggerNumber(p["371"], 1), TriggerNumber(p["10"], 0), ...TimedTail(p), TriggerNumber(p["85"], 0)] }
		case 2901:
		case 1916:
			return { startMode: 0, trig: [TriggerNumber(p["28"], 0), TriggerNumber(p["29"], 0), TriggerNumber(p["10"], 0), ...TimedTail(p), TriggerNumber(p["85"], 0)] }
		case 2015:
		case 2900:
			return { startMode: 0, trig: [TriggerNumber(p["68"], 0), TriggerNumber(p["10"], 0), ...TimedTail(p), TriggerNumber(p["85"], 0)] }
		case 1611:
			return { startMode: 0, trig: [TriggerNumber(p["80"], 0), TriggerNumber(p["77"], 0), FirstGroup(p["51"]), p["56"] === "0" ? 0 : 1] }
		case 1811:
			return { startMode: 0, trig: [TriggerNumber(p["80"], 0), TriggerNumber(p["77"], 0), clamp(TriggerNumber(p["88"], 0), 0, 2), FirstGroup(p["51"]), p["56"] === "0" ? 0 : 1] }
		case 1817:
			return { startMode: 0, trig: [TriggerNumber(p["80"], 0), TriggerNumber(p["77"], 0)] }
		default:
			return null
	}
}

// the Group ID names a level carries in its header (kA55)
export function parseGroupNames(level: string): Record<number, string> {
	const parts = level.split(";", 1)[0].split(",")
	const at = parts.indexOf("kA55")
	const Names: Record<number, string> = {}
	if (at < 0 || !parts[at + 1]) return Names
	for (const Kind of parts[at + 1].split("|")) {
		if (!Kind.startsWith("1:")) continue // 1 = group ids, the other kinds are not used here
		for (const Pair of Kind.slice(2).split("^")) {
			const [Id, Name] = Pair.split("~")
			const Number_ = parseInt(Id)
			if (Number_ >= 1 && Number_ <= 999 && Name) Names[Number_] = Name
		}
	}
	return Names
}

export function parseLevelString(level: string, info: Map<number, ObjectInfo>): Parsed {
	const segments = level.split(";")
	const channels = parseChannels(segments[0] ?? "")
	const texts: string[] = []
	let unknown = 0
	let total = 0
	for (let s = 1; s < segments.length; s++) {
		const seg = segments[s]
		if (!seg) continue
		total++
		const f = seg.split(",")
		const p: Record<string, string> = {}
		for (let i = 0; i + 1 < f.length; i += 2) p[f[i]] = f[i + 1]
		const id = parseInt(p["1"])
		const meta = info.get(id)
		const x = parseFloat(p["2"])
		const y = parseFloat(p["3"])
		if (!meta || !Number.isFinite(x) || !Number.isFinite(y)) {
			unknown++
			continue
		}
		let rot = Math.round(parseFloat(p["6"] ?? "0") || 0)
		let flip = p["4"] === "1" ? 1 : 0
		if (p["5"] === "1") {
			flip ^= 1 // GD Place has one flip: flipY = flipX + 180 degrees
			rot += 180
		}
		rot = ((rot % 360) + 360) % 360
		if (meta.solid) rot = (Math.round(rot / 90) * 90) % 360
		const scale = clamp(parseFloat(p["32"] ?? "1") || 1, 0.5, 2)
		const z = clamp(parseInt(p["25"] ?? "0") || 0, -1, 121)
		const gl = parseInt(p["24"] ?? "0") || 0 // GD 2.2 z layer: -5 = B5, -3 = B4 .. 3 = B1, 5 = T1 .. 11 = T4
		const layer = Number(Object.entries(GD_Z_LAYERS).find(([, Gd]) => Gd === gl)?.[0] ?? 0)
		const color = (key: string): [string, number, number] => {
			if (!meta.tintable) return ["ffffff", 0, 1]
			const c = resolveChannel(channels, p[key] ?? "")
			if (!c) return ["ffffff", 0, 1]
			const opacity = clamp(Number.isFinite(c.opacity) ? c.opacity : 1, 0.2, 1)
			// additive blending with black adds nothing, so it is invisible in Geometry Dash. The server refuses blending + pure black,
			// so keep the blending and use the closest allowed colour (it must NOT become a normal black object)
			const hex = c.blending && c.hex === "000000" ? "010101" : c.hex
			return [hex, c.blending ? 1 : 0, opacity]
		}
		const IsColourTrigger = id === 29 || id === 30 || id === 899 || id === 900
		const TriggerColourPart = (key: string) => clamp(parseInt(p[key] ?? "255") || 0, 0, 255).toString(16).padStart(2, "0")
		const TriggerHex = TriggerColourPart("7") + TriggerColourPart("8") + TriggerColourPart("9")
		const TriggerBlending = p["17"] === "1"
		const main: [string, number, number] = IsColourTrigger
			? [TriggerBlending && TriggerHex === "000000" ? "010101" : TriggerHex, TriggerBlending ? 1 : 0, clamp(TriggerNumber(p["35"], 1), 0.2, 1)]
			: color("21")
		const detail = IsColourTrigger ? main : p["22"] !== undefined ? color("22") : main
		const Base: (string | number)[] = [id, num(x), num(y), rot, flip, num(scale), z, main[0], main[1], num(main[2]), detail[0], detail[1], num(detail[2])]
		const GroupId = FirstGroup(p["57"])
		const Trigger = TriggerFields(id, p)
		const MoreGroups = (p["57"] ?? "").split(".").map((Part) => parseInt(Part)).filter((Part) => Part > 0 && Part <= 999 && Part !== GroupId).slice(0, 9)
		const Layer2 = clamp(parseInt(p["61"] ?? "0") || 0, 0, 9999)
		const EnterChannel = clamp(parseInt(p["343"] ?? "0") || 0, 0, 999)
		const Material = clamp(parseInt(p["446"] ?? "0") || 0, 0, 9999)
		const Parents = (p["274"] ?? "").split(".").map((Part) => parseInt(Part)).filter((Part) => Part > 0 && (Part === GroupId || MoreGroups.includes(Part)))
		const ControlId = clamp(parseInt(p["534"] ?? "0") || 0, 0, 9999)
		// a text object: key 31 is the text (base64url), key 488 its kerning (kept where triggers keep their values)
		const Text = id === 914 ? TextOf(p["31"]) : ""
		const Kerning = id === 914 ? clamp(Math.round(TriggerNumber(p["488"], 0)), -10, 20) : 0
		const TrigText = Trigger ? Trigger.trig.map((Entry) => String(Number(Entry.toFixed(2)))).join(",") : Kerning ? String(Kerning) : ""
		const Extra = MoreGroups.length || Layer2 || EnterChannel || Material || Parents.length || ControlId ? `0,0,0,${MoreGroups.join(".")},${Layer2},${EnterChannel},${Material}${Parents.length || ControlId ? "," + Parents.join(".") : ""}${ControlId ? "," + ControlId : ""}` : ""
		const Fields = [Trigger?.startMode ?? 0, Trigger?.startSpeed ?? 0, GroupId, 0, Text, TrigText]
		if (Extra) Base.push(layer, ...Fields, Extra)
		else if (Trigger || Text || TrigText) Base.push(layer, ...Fields)
		else if (GroupId) Base.push(layer, 0, 0, GroupId)
		else if (layer) Base.push(layer)
		texts.push(Base.join(";"))
	}
	return { texts, unknown, total }
}
