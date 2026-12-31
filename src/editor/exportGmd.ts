// Export the whole level as a Geometry Dash .gdlvl file (level name "gdplace",
// description = the website's address).
// .gdlvl = the .gmd plist XML, gzip-compressed and base64url-encoded.
import { GD_Z_LAYERS, GDObject, GdColor } from "./object"
import { api } from "../backend/init"
import { levelSettings } from "../backend/state"
import { get } from "svelte/store"

export const b64url = (bytes: Uint8Array) => {
    let bin = ""
    const step = 0x8000
    for (let i = 0; i < bytes.length; i += step)
        bin += String.fromCharCode(...bytes.subarray(i, i + step))
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_")
}

export const gzip = async (text: string) => {
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"))
    return new Uint8Array(await new Response(stream).arrayBuffer())
}

export const rgb = (hex: string) => {
    const n = parseInt(hex, 16) || 0
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

// level header: BG + ground colours, then one custom colour channel per distinct colour used
export function buildHeader(channelStrings: string[]) {
    const base = [
        "1_40_2_125_3_255_11_255_12_255_13_255_4_-1_6_1000_7_1_15_1_18_0_8_1",
        "1_0_2_102_3_255_11_255_12_255_13_255_4_-1_6_1001_7_1_15_1_18_0_8_1",
        "1_0_2_102_3_255_11_255_12_255_13_255_4_-1_6_1009_7_1_15_1_18_0_8_1",
        "1_255_2_255_3_255_11_255_12_255_13_255_4_-1_6_1002_5_1_7_1_15_1_18_0_8_1",
    ]
    const all = [...base, ...channelStrings].join("|") + "|"
    return (
        `kS38,${all},kA13,0,kA15,0,kA16,0,kA14,,kA6,0,kA7,0,kA25,0,kA17,0,kA18,0,kS39,0,` +
        `kA2,0,kA3,0,kA8,0,kA4,0,kA9,0,kA10,0,kA22,0,kA23,0,kA24,0,kA27,1,kA28,0,kA29,0,` +
        `kA31,1,kA32,1,kA36,0,kA43,0,kA44,0,kA45,1,kA46,0,kA33,1,kA34,1,kA35,0,kA37,1,` +
        `kA38,1,kA39,1,kA40,1,kA41,1,kA42,1,kA48,1,kA11,0;`
    )
}


// Group ID names as Geometry Dash keeps them in the level: kA55 = "1:id~name^id~name", kA56 = "1:id^id"
// (1 = group ids). Characters that separate fields in a level string cannot be part of a name.
export function groupNameKeys(Names: Record<number, string>) {
    const Ids = Object.keys(Names).map(Number).filter((Id) => Names[Id]).sort((a, b) => a - b)
    if (!Ids.length) return ""
    const Pairs = Ids.map((Id) => `${Id}~${Names[Id].replace(/[,;:|~^]/g, "_")}`)
    return `,kA55,1:${Pairs.join("^")},kA56,1:${Ids.join("^")}`
}

// ---- trigger parameters -> real Geometry Dash object keys ----
// GDPlace packs a trigger's settings into startMode / startSpeed (the same tables as playtestRun.ts and
// triggerInfo.ts). The game does not know those fields, so every trigger is written with its real keys.
const PULSE_HEX = [0xffffff, 0xff0000, 0xff8000, 0xffff00, 0x00ff00, 0x00ffff, 0x0066ff, 0x8000ff, 0xff00ff, 0x000000]
const PULSE_TIMES = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8]
const SPAWN_DELAYS = [0, 0.25, 0.5, 1, 2, 3, 4, 6, 8, 10]
const COLOUR_FADES = [0, 0.5, 1, 2, 3, 5, 8, 10, 15, 20]
const MOVE_DISTANCES = [30, 60, 150, 300, 600]
const MOVE_TIMES = [0.25, 0.5, 1, 2, 4]
const ALPHA_FADES = [0, 0.5, 1, 2, 4]
const GD_GAMEMODE = [0, 1, 2, 3, 5, 6] // cube, ship, ball, ufo, robot, spider (GD's wave is 4)

const Num = (Value: number) => String(Math.round(Value * 10000) / 10000)

const TimedExtras = (o: GDObject, EaseIndex: number) => {
    let Extras = ""
    const Ease = Math.round(o.TriggerValue(EaseIndex, 0))
    if (Ease) Extras += `,30,${Ease}`
    if (o.TriggerValue(EaseIndex + 1, 0)) Extras += ",11,1"
    if (o.TriggerValue(EaseIndex + 2, 0)) Extras += ",62,1,87,1"
    return Extras
}

const ActivationKeys = (o: GDObject, Touch: number, Spawn: number, Multi: number) => {
    let Keys = ""
    if (o.TriggerValue(Touch, 0)) Keys += ",11,1"
    if (o.TriggerValue(Spawn, 0)) Keys += ",62,1"
    if ((o.TriggerValue(Touch, 0) || o.TriggerValue(Spawn, 0)) && o.TriggerValue(Multi, 1)) Keys += ",87,1"
    return Keys
}

const EaseKey = (o: GDObject, Index: number, RateIndex: number) => (o.TriggerValue(Index, 0) ? `,30,${Math.round(o.TriggerValue(Index, 0))}` : "") + (o.TriggerValue(RateIndex, 0) ? `,85,${Num(o.TriggerValue(RateIndex, 0))}` : "")

function ColourTriggerKeys(o: GDObject): string {
    let Keys = ""
    const PlayerColour = Math.round(o.TriggerValue(3, 0))
    if (PlayerColour === 1) Keys += ",15,1"
    if (PlayerColour === 2) Keys += ",16,1"
    if (o.TriggerValue(4, 0)) Keys += ",11,1"
    if (o.TriggerValue(5, 0)) Keys += ",62,1"
    if (o.TriggerValue(6, 0)) Keys += ",87,1"
    if (o.TriggerValue(2, 0)) {
        const Bits = Math.round(o.TriggerValue(11, 0))
        const HsvText = [Num(o.TriggerValue(8, 0)), Num(o.TriggerValue(9, 1)), Num(o.TriggerValue(10, 1)), Bits & 4 ? 1 : 0, Bits & 8 ? 1 : 0].join("a")
        Keys += `,50,${Math.max(1, Math.round(o.TriggerValue(7, 1)))},49,${HsvText}`
        if (Bits & 2) Keys += ",60,1"
    }
    return Keys
}

function triggerKeys(o: GDObject, spawnTargets: Set<number>): string {
    const mode = o.startMode || 0
    const sp = o.startSpeed || 0
    let k = ""
    switch (o.id) {
        case 31: // Start Pos: game mode and speed
            return `,kA2,${GD_GAMEMODE[mode] ?? 0},kA4,${sp}`
        case 29:
        case 30:
        case 900: {
            const [r, g, b] = rgb(o.mainColor.hex)
            k = `,7,${r},8,${g},9,${b},10,${Num(o.TriggerValue(0, COLOUR_FADES[sp] ?? 0))},35,${Num(o.mainColor.opacity)}${o.mainColor.blending ? ",17,1" : ""}${ColourTriggerKeys(o)}`
            break
        }
        case 12: case 13: case 47: case 111: case 660: case 745: case 1331: case 1933: // Camera Mode
            if (!o.trig) return ""
            return `${o.TriggerValue(0, 0) ? ",111,1" : ""}${o.TriggerValue(1, 0) ? `,112,1,113,${Num(o.TriggerValue(2, 10))},114,${Num(o.TriggerValue(3, 0.5))}` : ""}${o.TriggerValue(4, 0) ? ",370,1" : ""}`
        case 36: case 84: case 141: case 1022: case 1330: case 1333: case 1704: case 1751: case 3004: // orbs: multi activate
            return o.TriggerValue(0, 0) ? ",99,1" : ""
        case 3027: case 1594: case 2902: // teleport orb, toggle orb, blue teleport portal
            if (!o.trig) return ""
            return `${o.TriggerValue(0, 0) ? ",99,1" : ""}${o.TriggerValue(1, 0) ? `,51,${o.TriggerValue(1, 0)}` : ""}${o.id === 1594 && o.TriggerValue(2, 1) ? ",56,1" : ""}`
        case 899: {
            const [r, g, b] = rgb(o.mainColor.hex)
            const Channel = o.TriggerValue(1, mode ? 1001 : 1000)
            k = `,7,${r},8,${g},9,${b},10,${Num(o.TriggerValue(0, COLOUR_FADES[sp] ?? 0))},23,${Math.round(Channel)},35,${Num(Number.isFinite(o.mainColor.opacity) ? o.mainColor.opacity : 1)}${o.mainColor.blending ? ",17,1" : ""}${ColourTriggerKeys(o)}`
            break
        }
        case 901: {
            const p = sp
            const d = MOVE_DISTANCES[Math.floor(p / 4) % 5]
            const dir = p % 4
            const dx = o.TriggerValue(0, dir === 2 ? -d : dir === 3 ? d : 0)
            const dy = o.TriggerValue(1, dir === 0 ? d : dir === 1 ? -d : 0)
            k = `,28,${Num(dx)},29,${Num(dy)},10,${Num(o.TriggerValue(2, MOVE_TIMES[Math.floor(p / 20) % 5]))},51,${mode}`
            if (o.TriggerValue(3, 0)) k += ",11,1"
            if (o.TriggerValue(5, 0)) k += ",58,1"
            if (o.TriggerValue(6, 0)) k += ",59,1"
            if (o.TriggerValue(4, 0)) k += ",62,1,87,1"
            break
        }
        case 1049:
            k = `,51,${mode},56,${sp ? 1 : 0}`
            if (o.TriggerValue(0, 0) & 8) k += ",11,1"
            if (o.TriggerValue(0, 0) & 16) k += ",62,1,87,1"
            break
        case 1007:
            k = `,35,${Num(o.TriggerValue(0, (sp % 11) / 10))},10,${Num(o.TriggerValue(1, ALPHA_FADES[Math.floor(sp / 11) % 5]))},51,${mode}`
            if (o.TriggerValue(2, 0)) k += ",11,1"
            if (o.TriggerValue(3, 0)) k += ",62,1"
            if (o.TriggerValue(4, 0)) k += ",87,1"
            break
        case 1006: {
            const c = PULSE_HEX[sp % 10]
            const Part = o.TriggerValue(7, 0)
            k = `,7,${o.TriggerValue(3, (c >> 16) & 255)},8,${o.TriggerValue(4, (c >> 8) & 255)},9,${o.TriggerValue(5, c & 255)},45,${Num(o.TriggerValue(1, 0))},46,${Num(o.TriggerValue(2, 0))},47,${Num(o.TriggerValue(0, PULSE_TIMES[Math.floor(sp / 10) % 10]))},52,${o.TriggerValue(6, 0) ? 0 : 1},51,${mode}${Part === 1 ? ",65,1" : Part === 2 ? ",66,1" : ""}${ActivationKeys(o, 8, 9, 10)}`
            if (o.TriggerValue(11, 0)) {
                const Bits = Math.round(o.TriggerValue(15, 0))
                k += `,48,1,49,${[Num(o.TriggerValue(12, 0)), Num(o.TriggerValue(13, 1)), Num(o.TriggerValue(14, 1)), Bits & 4 ? 1 : 0, Bits & 8 ? 1 : 0].join("a")}`
                if (o.TriggerValue(16, 0)) k += `,50,${Math.round(o.TriggerValue(16, 0))}`
            }
            if (o.TriggerValue(18, 0)) k += ",86,1"
            break
        }
        case 1268:
            k = `,51,${mode},63,${Num(o.TriggerValue(0, SPAWN_DELAYS[sp % 10]))}`
            if (o.TriggerValue(2, 0) & 8) k += ",11,1"
            break
        case 1346:
            k = `,51,${mode},68,${Num(o.TriggerValue(0, 90))},69,${Math.round(o.TriggerValue(6, 0))},71,${Math.round(o.TriggerValue(7, 0))},10,${Num(o.TriggerValue(1, 1))}${o.TriggerValue(8, 0) ? ",70,1" : ""}${EaseKey(o, 2, 99)}${ActivationKeys(o, 3, 4, 5)}`
            {
                // aim / follow mode, player target, limits and easing rate: [slot, GD key]
                for (const [Slot, Key] of [[9, 100], [10, 394], [11, 397], [12, 401], [13, 402], [14, 138], [15, 200], [16, 516], [18, 517], [17, 518], [19, 519], [20, 85]]) {
                    if (o.TriggerValue(Slot, 0)) k += `,${Key},${Num(o.TriggerValue(Slot, 0))}`
                }
            }
            break
        case 2067:
            k = `,51,${mode},150,${Num(o.TriggerValue(0, 1.5))},151,${Num(o.TriggerValue(6, o.TriggerValue(0, 1.5)))},71,${Math.round(o.TriggerValue(7, 0))},10,${Num(o.TriggerValue(1, 1))}${EaseKey(o, 2, 8)}${ActivationKeys(o, 3, 4, 5)}`
            // only move, div by x / y, relative rotation, relative scale
            for (const [Slot, Key] of [[11, 133], [9, 153], [10, 154], [13, 452], [12, 577]]) if (o.TriggerValue(Slot, 0)) k += `,${Key},1`
            break
        case 1616:
            k = `,51,${mode},580,${Math.round(o.TriggerValue(0, 0))}${o.TriggerValue(4, 0) ? ",535,1" : ""}${ActivationKeys(o, 1, 2, 3)}`
            break
        case 1814:
            k = `,51,${mode},90,${Num(o.TriggerValue(1, 1))},91,${Num(o.TriggerValue(2, 0))},92,${Math.round(o.TriggerValue(3, 0))},105,${Num(o.TriggerValue(4, 0))},10,${Num(o.TriggerValue(0, 0))}${ActivationKeys(o, 5, 6, 7)}`
            break
        case 2015:
        case 2900:
            k = `,68,${Num(o.TriggerValue(0, 90))},10,${Num(o.TriggerValue(1, 1))}${EaseKey(o, 2, 6)}${ActivationKeys(o, 3, 4, 5)}`
            break
        case 1611:
            k = `,80,${Math.round(o.TriggerValue(0, 1))},77,${Math.round(o.TriggerValue(1, 1))},51,${Math.round(o.TriggerValue(2, 0))},56,${o.TriggerValue(3, 1) ? 1 : 0}${ActivationKeys(o, 4, 5, 6)}`
            break
        case 1811:
            k = `,80,${Math.round(o.TriggerValue(0, 1))},77,${Math.round(o.TriggerValue(1, 1))},88,${Math.round(o.TriggerValue(2, 0))},51,${Math.round(o.TriggerValue(3, 0))},56,${o.TriggerValue(4, 1) ? 1 : 0}${ActivationKeys(o, 5, 6, 7)}`
            break
        case 1817:
            k = `,80,${Math.round(o.TriggerValue(0, 1))},77,${Math.round(o.TriggerValue(1, 1))}${ActivationKeys(o, 2, 3, 4)}`
            break
        case 1912:
            k = `,51,${mode},10,${Num(o.TriggerValue(0, 0))}${ActivationKeys(o, 2, 3, 4)}`
            break
        case 1347:
            k = `,51,${mode},71,${Math.round(o.TriggerValue(0, 0))},10,${Num(o.TriggerValue(1, 0))},72,${Num(o.TriggerValue(2, 1))},73,${Num(o.TriggerValue(3, 1))}${ActivationKeys(o, 4, 5, 6)}`
            break
        case 2901:
        case 1916:
            k = `,28,${Num(o.TriggerValue(0, 0))},29,${Num(o.TriggerValue(1, 0))},10,${Num(o.TriggerValue(2, 0))}${EaseKey(o, 3, 7)}${ActivationKeys(o, 4, 5, 6)}`
            break
        case 1520:
            k = `,75,${Num(o.TriggerValue(0, 3))},84,${Num(o.TriggerValue(2, 0))},10,${Num(o.TriggerValue(1, 1))}${ActivationKeys(o, 3, 4, 5)}`
            break
        case 2066:
            k = `,148,${Num(o.TriggerValue(0, 1))}`
            break
        case 1913:
            k = `,371,${Num(o.TriggerValue(0, 1.5))},10,${Num(o.TriggerValue(1, 1))}${EaseKey(o, 2, 6)}${ActivationKeys(o, 3, 4, 5)}`
            break
        case 1935:
            k = `,120,${Num(o.TriggerValue(0, 0.5))}`
            break
        default:
            return ""
    }
    if (o.Groups().some((Id) => spawnTargets.has(Id)) && !k.includes(",62,")) k += ",62,1,87,1"
    return k
}

const OPTION_KEYS: Record<number, number> = { 0: 64, 1: 103, 3: 67, 4: 121, 6: 116, 7: 134, 8: 96, 10: 135 }

const ShapeKeys = (o: GDObject) => {
    const HasWarp = o.warp.length === 8
    const ScaleX = o.scale * o.scaleX
    const ScaleY = o.scale * o.scaleY
    let p = ""
    if (!HasWarp && o.scaleX === o.scaleY) {
        if (o.scale && o.scale !== 1) p += `,32,${Num(o.scale)}`
        if (o.rotation) p += `,6,${o.rotation}`
        return p
    }
    if (!HasWarp) {
        p += `,128,${Num(ScaleX)},129,${Num(ScaleY)}`
        if (o.rotation) p += `,6,${o.rotation}`
        return p
    }
    const Axes = o.WarpAxes()
    p += `,128,${Num(ScaleX * Axes.RatioX)},129,${Num(ScaleY * Axes.RatioY)}`
    p += `,131,${Num(o.rotation - Axes.YAxisAngle)},132,${Num(o.rotation - Axes.XAxisAngle)}`
    return p
}

export async function exportLevel(format: "gdlvl" | "gmd") {
    const levelName = get(levelSettings).name
    // admin-only: the server checks the admin session
    const { objects } = (await api("admin", { action: "exportLevel" })) as { objects: string[] }
    const { names } = await api<{ names: Record<number, string> }>("groups")

    const channels = new Map<string, number>()
    const channelStrings: string[] = []
    const channelOf = (c: GdColor) => {
        const key = `${c.hex}|${c.blending ? 1 : 0}|${c.opacity}`
        let id = channels.get(key)
        if (id === undefined) {
            id = Math.min(channels.size + 1, 999)
            channels.set(key, id)
            const [r, g, b] = rgb(c.hex)
            channelStrings.push(
                `1_${r}_2_${g}_3_${b}_11_255_12_255_13_255_4_-1` +
                    `${c.blending ? "_5_1" : ""}_6_${id}_7_${Number.isFinite(c.opacity) ? c.opacity : 1}_15_1_18_0_8_1`
            )
        }
        return id
    }

    const parsed: GDObject[] = []
    for (const s of objects) {
        try {
            parsed.push(GDObject.fromDatabaseString(s))
        } catch {
            continue
        }
    }
    const spawnTargets = new Set<number>(parsed.filter((o) => o.id === 1268 && o.startMode).map((o) => o.startMode))

    const parts: string[] = []
    for (const o of parsed) {
        if (!Number.isFinite(o.id) || !Number.isFinite(o.x) || !Number.isFinite(o.y)) continue
        let p = `1,${o.id},2,${o.x},3,${o.y}`
        if (o.flip) p += ",4,1"
        p += ShapeKeys(o)
        if (o.zLayer) p += `,24,${GD_Z_LAYERS[o.zLayer] ?? 0}`
        if (o.zOrder) p += `,25,${o.zOrder}`
        if (o.group) p += `,57,${o.Groups().join(".")}`
        const ParentOf = o.Groups().filter((Id) => o.IsParentOf(Id))
        if (ParentOf.length) p += `,274,${ParentOf.join(".")}`
        if (o.editorLayer2) p += `,61,${o.editorLayer2}`
        if (o.enterChannel) p += `,343,${o.enterChannel}`
        if (o.material) p += `,446,${o.material}`
        if (o.controlId) p += `,534,${o.controlId}`
        if (o.editorLayer) p += `,20,${o.editorLayer}`
        for (const [Bit, Key] of Object.entries(OPTION_KEYS)) if (o.HasOption(Number(Bit))) p += `,${Key},1`
        if (o.text) p += `,31,${b64url(new TextEncoder().encode(o.text))}${o.TriggerValue(0, 0) ? `,488,${o.TriggerValue(0, 0)}` : ""}`
        p += triggerKeys(o, spawnTargets)
        p += `,21,${channelOf(o.mainColor)},22,${channelOf(o.detailColor)}`
        parts.push(p)
    }

    const levelData = buildHeader(channelStrings).slice(0, -1) + groupNameKeys(names) + ";" + parts.join(";") + (parts.length ? ";" : "")
    const levelString = b64url(await gzip(levelData))
    const desc = b64url(new TextEncoder().encode(window.location.host))

    const gmd =
        `<?xml version="1.0"?><plist version="1.0" gjver="2.0"><dict>` +
        `<k>kCEK</k><i>4</i><k>k2</k><s>${levelName}</s><k>k3</k><s>${desc}</s>` +
        `<k>k4</k><s>${levelString}</s><k>k5</k><s>gdplace</s><k>k13</k><t /><k>k21</k><i>2</i>` +
        `<k>k16</k><i>1</i><k>k80</k><i>0</i><k>k50</k><i>45</i></dict></plist>`

    // .gdlvl: gzip + base64url of the whole .gmd XML; .gmd: the plain plist XML
    const file = format === "gmd" ? gmd : b64url(await gzip(gmd))

    const url = URL.createObjectURL(new Blob([file], { type: format === "gmd" ? "application/xml" : "application/octet-stream" }))
    const a = document.createElement("a")
    a.href = url
    a.download = `${levelName}.${format}`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10000)
    return parts.length
}

export const exportGdlvl = () => exportLevel("gdlvl")
export const exportGmd = () => exportLevel("gmd")
