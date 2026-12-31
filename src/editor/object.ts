import { vec } from "../utils/vector"
import objectList from "../objects.json"
import { PRELOAD_IMAGES } from "./app"

export class GdColor {
    constructor(
        public hex: string,
        public blending: boolean,
        public opacity: number
    ) {}
    toDatabaseString() {
        return `${this.hex};${this.blending ? 1 : 0};${this.opacity}`
    }
    static fromDatabaseString(str: string) {
        let [hex, blending, opacity] = str.split(";")

        return new GdColor(hex, blending == "1", parseFloat(opacity))
    }
    clone() {
        return new GdColor(this.hex, this.blending, this.opacity)
    }
}

const safeDecode = (t: string) => {
    try {
        return decodeURIComponent(t)
    } catch {
        return ""
    }
}

export class GDObject {
    constructor(
        public id: number,
        public x: number,
        public y: number,
        public rotation: number,
        public flip: boolean,
        public scale: number,
        public zOrder: number,
        public mainColor: GdColor,
        public detailColor: GdColor,
        public zLayer: number = 0, // GD z layer: -3 = B4 .. 0 = default (B1) .. 3 = T3
        public startMode: number = 0, // Start Pos only: 0 cube, 1 ship, 2 ball, 3 ufo, 4 robot, 5 spider
        public startSpeed: number = 0, // Start Pos only: 0 = 1x (default), 1 = 0.5x, 2 = 2x, 3 = 3x, 4 = 4x
        public group: number = 0, // group id 0-999 (0 = none); triggers (move 901, toggle 1049) use startMode as their target group
        public editorLayer: number = 0, // editor layer 0-5: the editor can show one layer at a time (it does nothing in the playtest)
        public text: string = "", // text object (914) only: up to 40 characters
        public trig: string = "", // trigger values typed freely in the trigger popup: comma separated numbers (see TriggerValue)
        public mainChannel: number = 0, // colour channel of the base colour (0 = the object's default)
        public detailChannel: number = 0, // colour channel of the detail colour (0 = the object's default)
        public optionFlags: number = 0, // Object Options checkboxes as a bit mask (see OBJECT_OPTION_NAMES)
        public scaleX: number = 1,
        public scaleY: number = 1,
        public warp: number[] = [],
        public moreGroups: number[] = [], // groups 2-10 (`group` is the first one and is 0 only when there are none)
        public editorLayer2: number = 0, // second editor layer (0 = none)
        public enterChannel: number = 0, // Config 2
        public material: number = 0, // Config 2
        public parentGroups: number[] = [], // groups this object is the parent of (the P button)
        public controlId: number = 0 // Config 2: lets a stop trigger pick single triggers
    ) {}

    // the older "Group Parent" checkbox in Object Options still means: parent of all its groups
    IsParentOf(Id: number) {
        return this.parentGroups.length ? this.parentGroups.includes(Id) : this.HasOption(GROUP_PARENT_BIT) && this.HasGroup(Id)
    }

    Groups(): number[] {
        return this.group ? [this.group, ...this.moreGroups] : []
    }

    HasGroup(Id: number) {
        return Id > 0 && (this.group === Id || this.moreGroups.includes(Id))
    }

    SetGroups(Ids: number[]) {
        const Clean = [...new Set(Ids.filter((Id) => Id > 0 && Id <= 999))].slice(0, MAX_GROUPS)
        this.group = Clean[0] ?? 0
        this.moreGroups = Clean.slice(1)
        this.parentGroups = this.parentGroups.filter((Id) => Clean.includes(Id))
    }

    HasExtraFields() {
        return this.moreGroups.length > 0 || this.editorLayer2 > 0 || this.enterChannel > 0 || this.material > 0 || this.parentGroups.length > 0 || this.controlId > 0
    }

    ExtendedString() {
        const Base = `${this.mainChannel},${this.detailChannel},${this.optionFlags}`
        return this.HasExtraFields() ? `${Base},${this.moreGroups.join(".")},${this.editorLayer2},${this.enterChannel},${this.material}${this.parentGroups.length || this.controlId ? "," + this.parentGroups.join(".") : ""}${this.controlId ? "," + this.controlId : ""}` : Base
    }

    HasShape() {
        return this.scaleX !== 1 || this.scaleY !== 1 || this.warp.length === 8
    }

    ShapeString() {
        return `${this.scaleX},${this.scaleY}${this.warp.length === 8 ? "," + this.warp.join(",") : ""}`
    }

    WarpAxes(HalfWidth = 15, HalfHeight = 15) {
        const Offsets = this.warp.length === 8 ? this.warp : [0, 0, 0, 0, 0, 0, 0, 0]
        const XAxisX = 2 * HalfWidth + (Offsets[2] - Offsets[0] + Offsets[6] - Offsets[4]) / 2
        const XAxisY = (Offsets[3] - Offsets[1] + Offsets[7] - Offsets[5]) / 2
        const YAxisX = (Offsets[4] - Offsets[0] + Offsets[6] - Offsets[2]) / 2
        const YAxisY = 2 * HalfHeight + (Offsets[5] - Offsets[1] + Offsets[7] - Offsets[3]) / 2
        return {
            RatioX: Math.hypot(XAxisX, XAxisY) / (2 * HalfWidth),
            RatioY: Math.hypot(YAxisX, YAxisY) / (2 * HalfHeight),
            XAxisAngle: (Math.atan2(XAxisY, XAxisX) * 180) / Math.PI,
            YAxisAngle: (Math.atan2(-YAxisX, YAxisY) * 180) / Math.PI,
        }
    }

    HasOption(Bit: number) {
        return (this.optionFlags & (1 << Bit)) !== 0
    }

    HasExtendedFields() {
        return this.mainChannel > 0 || this.detailChannel > 0 || this.optionFlags > 0 || this.HasExtraFields()
    }

    TriggerValue(Index: number, Fallback: number) {
        const Parsed = parseFloat(this.trig.split(",")[Index])
        return Number.isFinite(Parsed) ? Parsed : Fallback
    }

    WithTriggerValues(Values: number[]) {
        this.trig = Values.map((Entry) => String(Math.round(Entry * 100) / 100)).join(",")
    }

    toDatabaseString() {
        if (this.HasShape()) {
            return `${this.id};${this.x};${this.y};${Math.round(this.rotation)};${this.flip ? 1 : 0};${this.scale};${this.zOrder};${this.mainColor.toDatabaseString()};${this.detailColor.toDatabaseString()};${this.zLayer};${this.startMode};${this.startSpeed};${this.group};${this.editorLayer};${encodeURIComponent(this.text)};${this.trig};${this.ExtendedString()};${this.ShapeString()}`
        }
        if (this.HasExtendedFields()) {
            return `${this.id};${this.x};${this.y};${Math.round(this.rotation)};${this.flip ? 1 : 0};${this.scale};${this.zOrder};${this.mainColor.toDatabaseString()};${this.detailColor.toDatabaseString()};${this.zLayer};${this.startMode};${this.startSpeed};${this.group};${this.editorLayer};${encodeURIComponent(this.text)};${this.trig};${this.ExtendedString()}`
        }
        return `${this.id};${this.x};${this.y};${Math.round(this.rotation)};${
            this.flip ? 1 : 0
        };${this.scale};${
            this.zOrder
        };${this.mainColor.toDatabaseString()};${this.detailColor.toDatabaseString()}${
            this.trig
                ? `;${this.zLayer};${this.startMode};${this.startSpeed};${this.group};${this.editorLayer};${encodeURIComponent(this.text)};${this.trig}`
                : this.text
                ? `;${this.zLayer};${this.startMode};${this.startSpeed};${this.group};${this.editorLayer};${encodeURIComponent(this.text)}`
                : this.editorLayer
                ? `;${this.zLayer};${this.startMode};${this.startSpeed};${this.group};${this.editorLayer}`
                : this.group
                ? `;${this.zLayer};${this.startMode};${this.startSpeed};${this.group}`
                : this.startMode || this.startSpeed
                ? `;${this.zLayer};${this.startMode};${this.startSpeed}`
                : this.zLayer
                ? `;${this.zLayer}`
                : ""
        }`
    }

    clone() {
        return new GDObject(
            this.id,
            this.x,
            this.y,
            this.rotation,
            this.flip,
            this.scale,
            this.zOrder,
            this.mainColor.clone(),
            this.detailColor.clone(),
            this.zLayer,
            this.startMode,
            this.startSpeed,
            this.group,
            this.editorLayer,
            this.text,
            this.trig,
            this.mainChannel,
            this.detailChannel,
            this.optionFlags,
            this.scaleX,
            this.scaleY,
            [...this.warp],
            [...this.moreGroups],
            this.editorLayer2,
            this.enterChannel,
            this.material,
            [...this.parentGroups],
            this.controlId
        )
    }

    static fromDatabaseString(s: string) {
        let [
            id,
            x,
            y,
            rotation,
            flip,
            scale,
            zOrder,
            mainColor,
            mainBlending,
            mainOpacity,
            detailColor,
            detailBlending,
            detailOpacity,
            zLayer,
            startMode,
            startSpeed,
            group,
            editorLayer,
            text,
            trig,
            extended,
            shape,
        ] = s.split(";")
        const ShapeParts = (shape || "").split(",").map((Part) => parseFloat(Part))
        const [ScaleXPart, ScaleYPart] = ShapeParts
        const [mainChannel, detailChannel, optionFlags] = (extended || "").split(",").map((Part) => parseInt(Part) || 0)
        //console.log(color)
        return new GDObject(
            // 🤣
            parseInt(id),
            parseFloat(x),
            parseFloat(y),
            parseInt(rotation),
            flip == "1",
            parseFloat(scale),
            parseInt(zOrder),
            new GdColor(
                mainColor,
                mainBlending == "1",
                parseFloat(mainOpacity)
            ),
            new GdColor(
                detailColor,
                detailBlending == "1",
                parseFloat(detailOpacity)
            ),
            zLayer === undefined ? 0 : parseInt(zLayer) || 0,
            parseInt(startMode) || 0,
            parseInt(startSpeed) || 0,
            parseInt(group) || 0,
            parseInt(editorLayer) || 0,
            text ? safeDecode(text) : "",
            trig || "",
            mainChannel || 0,
            detailChannel || 0,
            optionFlags || 0,
            Number.isFinite(ScaleXPart) ? ScaleXPart : 1,
            Number.isFinite(ScaleYPart) ? ScaleYPart : 1,
            ShapeParts.length === 10 && ShapeParts.every((Part) => Number.isFinite(Part)) ? ShapeParts.slice(2) : [],
            (extended || "").split(",")[3]?.split(".").map((Part) => parseInt(Part)).filter((Part) => Part > 0) ?? [],
            parseInt((extended || "").split(",")[4]) || 0,
            parseInt((extended || "").split(",")[5]) || 0,
            parseInt((extended || "").split(",")[6]) || 0,
            (extended || "").split(",")[7]?.split(".").map((Part) => parseInt(Part)).filter((Part) => Part > 0) ?? [],
            parseInt((extended || "").split(",")[8]) || 0
        )
    }

    settings() {
        return getObjSettings(this.id)
    }

    transform(
        angle: number,
        flipHoriz: boolean,
        flipVert: boolean,
        offset: boolean
    ) {
        const settings = this.settings()
        if (
            offset &&
            !(settings.flipWithoutOffset && (flipVert || flipHoriz))
        ) {
            let offVec = vec(settings.offset_x, settings.offset_y).rotated(
                -(this.rotation * Math.PI) / 180
            )
            this.x -= offVec.x
            this.y -= offVec.y
            offVec = offVec.rotated(-(angle * Math.PI) / 180)
            offVec.x *= flipHoriz ? -1 : 1
            offVec.y *= flipVert ? -1 : 1
            this.x += offVec.x
            this.y += offVec.y
        }
        this.rotation += angle
        if (flipHoriz) {
            this.flip = !this.flip
            this.rotation *= -1
        }
        if (flipVert) {
            this.flip = !this.flip
            this.rotation = 180 - this.rotation
        }
    }
}

export const OBJECT_SETTINGS: any = objectList // probably did this wrong but this breaks without .defualt

let idMapping = {}
for (let i in OBJECT_SETTINGS) {
    idMapping[OBJECT_SETTINGS[i].id] = i
}

export const getObjSettings = (id: number) =>
    (id && OBJECT_SETTINGS[idMapping[id]]) || {}

export const MAX_GROUPS = 10
export const GROUP_PARENT_BIT = 9 // the "Group Parent" option (the P button in Edit Group)

// Z layer buttons in drawing order. 0 is "Default"; B1 is stored as 5 (drawn in the same band as Default)
export const Z_LAYERS = [
    { label: "B5", value: -4 },
    { label: "B4", value: -3 },
    { label: "B3", value: -2 },
    { label: "B2", value: -1 },
    { label: "B1", value: 5 },
    { label: "T1", value: 1 },
    { label: "T2", value: 2 },
    { label: "T3", value: 3 },
    { label: "T4", value: 4 },
]
export const ZBand = (ZLayer: number) => (ZLayer === 5 ? 0 : ZLayer || 0)
export const ZLayerName = (ZLayer: number) => Z_LAYERS.find((Layer) => Layer.value === ZLayer)?.label ?? "Default"
export const StepZLayer = (ZLayer: number, Step: number) => {
    const At = Z_LAYERS.findIndex((Layer) => Layer.value === (ZLayer || 5))
    return Z_LAYERS[Math.max(0, Math.min(Z_LAYERS.length - 1, At + Step))].value
}
// Geometry Dash's own numbers for key 24
export const GD_Z_LAYERS: Record<number, number> = { [-4]: -5, [-3]: -3, [-2]: -1, [-1]: 1, 5: 3, 1: 5, 2: 7, 3: 9, 4: 11 }

// optionFlags bits after the Object Options checkboxes: how a single colour object is coloured (edit menu gear)
export const COLOUR_AS_BASE_BIT = 20
export const COLOUR_AS_DETAIL_BIT = 21

export const OBJECT_OPTION_NAMES = [
    "Dont Fade",
    "High Detail",
    "IceBlock",
    "Dont Enter",
    "NoTouch",
    "GripSlope",
    "No Effects",
    "Passable",
    "NoGlow",
    "Group Parent",
    "Hide",
    "NoParticle",
    "Area Parent",
    "NonStickX",
    "NonStickY",
    "Dont BoostY",
    "ExtraSticky",
    "ScaleStick",
    "Dont BoostX",
    "Extended Collision",
    "No Audio Scale",
]

let ChannelTable: Record<number, string> = {}
export const SetChannelTable = (Table: Record<number, string>) => {
    ChannelTable = Table
}
export const EffectiveHex = (Channel: number, OwnHex: string) => (Channel > 0 && ChannelTable[Channel]) || OwnHex
