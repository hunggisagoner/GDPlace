<script lang="ts">
    import TAB_IDS from "../Tabs.json"
    import { fly } from "svelte/transition"
    import GDPanel from "../ui/GDPanel.svelte"

    import { LazyHowl } from "../utils/audio"
    import { pinch } from "svelte-gestures"
    import { toast } from "../ui/notify"

    import { vec } from "../utils/vector"
    import {
        DRAGGING_THRESHOLD,
        EditorApp,
        storePosState,
        pixiApp,
        pixiCanvas,
        EditorMenu,
        pixiAppStore,
        selectedObject,
        musicPlaying,
        appReady,
        appError,
    } from "./app"

    import {
        GdColor,
        GDObject,
        getObjSettings,
        OBJECT_SETTINGS,
        SetChannelTable,
    } from "./object"
    import { EDIT_BUTTONS, PALETTE, EDIT_ITEMS } from "./edit"
    import OBJECT_NAMES from "../objectNames.json"
    import { view, OnLayer, OTHER_LAYER_ALPHA, resetObjectColors } from "./nodes"
    import { lazyLoad } from "../lazyLoad"
    import { floatAction } from "../ui/floatText"
    import { nameCss } from "../utils/nameStyle"
    import {
        addObjectsToLevel,
        updateObjectsInLevel,
        deleteTimerMaxCommon,
        getUsernameStyle,
        getUsernameBadge,
        placeTimerMaxCommon,
        streamLink,
        userCount,
    } from "../backend/database"
    import { canEdit, currentUserData } from "../backend/auth"
    import { staffOpen } from "../backend/state"
    import {
        MAX_ZOOM,
        MIN_ZOOM,
        toastErrorTheme,
        toastSuccessTheme,
    } from "../const"
    import { onMount } from "svelte"
    import GDSlider from "../ui/GDSlider.svelte"
    import { EditorParticleSettings } from "./editorParticles"
    import GDNumberField from "../ui/GDNumberField.svelte"
    import GDText from "../ui/GDText.svelte"
    import { settings, settings_writable, saveSettings } from "../settings/settings"
    import {
        getPlacedUsername,
        LEVEL_BOUNDS,
        SPAWN_POS,
        setLevelBounds,
        levelCells,
    } from "./nodes"
    import { ready as stateReady, levelSize, reloadHook, levelSettings, refreshState } from "../backend/state"
    import { api } from "../backend/init"
    import { clamp } from "../utils/math"
    import MapScrubber from "../ui/MapScrubber.svelte"
    import UserBadge from "../ui/UserBadge.svelte"
    import TriggerPopup from "../ui/TriggerPopup.svelte"
    import CommandTriggerPopup from "../ui/CommandTriggerPopup.svelte"
    import StopTriggerPopup from "../ui/StopTriggerPopup.svelte"
    import PulseTriggerPopup from "../ui/PulseTriggerPopup.svelte"
    import RotateTriggerPopup from "../ui/RotateTriggerPopup.svelte"
    import ScaleTriggerPopup from "../ui/ScaleTriggerPopup.svelte"
    import { TRIGGER_FORMS } from "./triggerForms"
    import MoveTriggerPopup from "../ui/MoveTriggerPopup.svelte"
    import SpawnTriggerPopup from "../ui/SpawnTriggerPopup.svelte"
    import ToggleTriggerPopup from "../ui/ToggleTriggerPopup.svelte"
    import ColourTriggerPopup from "../ui/ColourTriggerPopup.svelte"
    import AlphaTriggerPopup from "../ui/AlphaTriggerPopup.svelte"
    import { NewObjectTrigValues } from "./triggerNames"
    import CameraModePopup from "../ui/CameraModePopup.svelte"
    import ObjectFlagPopup from "../ui/ObjectFlagPopup.svelte"
    import GroupPopup from "../ui/GroupPopup.svelte"
    import { GetGroupOffset } from "./groupOffset"
    import { GlobalUsage, RefreshGroups } from "./groupNames"
    RefreshGroups()
    import { ZLayerName } from "./object"
    import ObjectOptionsPopup from "../ui/ObjectOptionsPopup.svelte"
    import BaseColorPopup from "../ui/BaseColorPopup.svelte"
    import EditObjectPopup from "../ui/EditObjectPopup.svelte"
    import StartPosPopup from "../ui/StartPosPopup.svelte"
    import GDButton from "../ui/GDButton.svelte"
    import LevelSettingsPopup from "../ui/LevelSettingsPopup.svelte"
    import TimelinePopup from "../ui/TimelinePopup.svelte"

    $: Object.keys(settings).forEach((key) => {
        settings[key] = $settings_writable[key]
    })

    let currentMenu = EditorMenu.Build
    let currentObjectTab = "blocks"
    let objectSearch = ""

    $: if (
        $settings_writable.hideDecoObjects.enabled &&
        pixiApp?.editorNode &&
        pixiApp.editorNode.selectedObjectId > 0
    ) {
        const obj = getObjSettings(pixiApp.editorNode.selectedObjectId)

        if (!(obj.solid || obj.nonDeco)) {
            pixiApp.editorNode.objectPreview &&
                pixiApp.editorNode.removePreview()
            pixiApp.editorNode.selectedObjectId = 1
            selId = 1
        }
    }

    let placeTimerMax, deleteTimerMax
    $: {
        // a personal timer of 0 is real (no cooldown); only "not set" falls back to the global default
        placeTimerMax =
            $currentUserData?.data?.placeTimer ?? $placeTimerMaxCommon
        deleteTimerMax =
            $currentUserData?.data?.deleteTimer || $deleteTimerMaxCommon
    }

    const switchMenu = (to: EditorMenu) => {
        currentMenu = to
        // editorNode only exists after assets finish loading (setup runs asynchronously)
        if (!pixiApp?.editorNode) return
        pixiApp.editorNode.world.interactiveChildren = currentMenu == EditorMenu.Build
        if (currentMenu == EditorMenu.Delete) {
            pixiApp.editorNode.removePreview()
            lastPreviewCell = null
            pixiApp.editorNode.setObjectsSelectable(true)
            pixiApp.editorNode.tooltip.show = false
        } else if (currentMenu == EditorMenu.Edit) {
            // Edit: a tap only selects objects, nothing is placed (a preview that is already there stays)
            pixiApp.editorNode.setObjectsSelectable(true)
            pixiApp.editorNode.tooltip.show = false
        } else {
            pixiApp.editorNode.setObjectsSelectable(false)
            pixiApp.editorNode.DiscardPendingUpdates()
            pixiApp.editorNode.deselectObject()
            pixiApp.editorNode.tooltip.show = true
        }
    }

    // ---- keep the user's progress across a page reload (admin "reload everyone") ----
    const PROGRESS_KEY = "gdplace_progress"
    const saveProgress = () => {
        try {
            const n = pixiApp?.editorNode
            if (pixiApp) storePosState(pixiApp) // camera position + zoom
            sessionStorage.setItem(
                PROGRESS_KEY,
                JSON.stringify({
                    selectedObjectId: n?.selectedObjectId ?? 1,
                    tab: currentObjectTab,
                    menu: currentMenu,
                    editTab: currentEditTab,
                    search: objectSearch,
                    preview: n?.objectPreview ? n.objectPreview.toDatabaseString() : null,
                })
            )
        } catch (e) {
            console.warn("could not save progress", e)
        }
    }
    const restoreProgress = () => {
        let saved: any = null
        try {
            saved = JSON.parse(sessionStorage.getItem(PROGRESS_KEY) || "null")
            sessionStorage.removeItem(PROGRESS_KEY)
        } catch {}
        const n = pixiApp?.editorNode
        if (!saved || !n) return false
        try {
            if (typeof saved.tab === "string" && categoryList.includes(saved.tab)) {
                currentObjectTab = saved.tab
                n.currentObjectTab = saved.tab
            }
            if (Number.isFinite(saved.selectedObjectId)) {
                n.selectedObjectId = saved.selectedObjectId
                selId = saved.selectedObjectId
            }
            objectSearch = String(saved.search ?? "")
            if (Number.isFinite(saved.editTab)) currentEditTab = saved.editTab
            switchMenu(
                [EditorMenu.Build, EditorMenu.Edit, EditorMenu.Delete].includes(saved.menu)
                    ? saved.menu
                    : EditorMenu.Build
            )
            if (saved.preview && saved.menu !== EditorMenu.Delete) {
                n.objectPreview = GDObject.fromDatabaseString(saved.preview)
                n.updateObjectPreview()
            }
        } catch (e) {
            console.warn("could not restore progress", e)
        }
        return true
    }
    reloadHook.fn = () => {
        saveProgress()
        toast.push("An admin updated the game, reloading...", toastSuccessTheme)
        setTimeout(() => window.location.reload(), 700)
    }

    // the build area size comes from the server (Admin panel): apply it before the editor is built
    let appliedLevel = false
    $: if (appliedLevel && $levelSize) {
        const cur = levelCells()
        if (cur.width !== $levelSize.width || cur.height !== $levelSize.height) {
            toast.push("Build area changed, reloading...", toastSuccessTheme)
            setTimeout(() => window.location.reload(), 800)
        }
    }

    onMount(() => {
        ;(async () => {
            await stateReady
            if ($levelSize) setLevelBounds($levelSize.width, $levelSize.height)
            appliedLevel = true
            start()
        })()
    })

    const start = () => {
        let data = new URLSearchParams(window.location.search)

        // get editor position from local storage
        let editorPosition: any = null
        try {
            editorPosition = JSON.parse(localStorage.getItem("editorPosition") || "null")
        } catch {
            localStorage.removeItem("editorPosition")
        }

        if (!editorPosition || typeof editorPosition !== "object") {
            editorPosition = { x: SPAWN_POS + 27 * 30, y: 4, zoom: -3 }
        }

        if (data.get("x")) {
            editorPosition.x = parseInt(data.get("x")!) * 30
        }
        if (data.get("y")) {
            editorPosition.y = parseInt(data.get("y")!) * 30
        }
        if (data.get("zoom")) {
            editorPosition.zoom = parseInt(data.get("zoom")!)
        }

        editorPosition.x = clamp(editorPosition.x, 0, LEVEL_BOUNDS.end.x)
        editorPosition.y = clamp(editorPosition.y, 0, LEVEL_BOUNDS.end.y)
        editorPosition.zoom = clamp(editorPosition.zoom, MAX_ZOOM, MIN_ZOOM)

        try {
            pixiAppStore.set(
                new EditorApp($pixiCanvas, editorPosition, () => {
                    applyMaxPending()
                    if (!restoreProgress()) switchMenu(EditorMenu.Build)
                })
            )
        } catch (e) {
            console.error("EditorApp init failed", e)
            appError.set(String((e as any)?.message ?? e))
        }

    }

    enum EditTab {
        Transform,
        Layers,
        Colors,
        Start,
    }

    let currentEditTab = EditTab.Transform
    let editPanelOpen = false
    // render the popup straight under <body> so it is above every other button of the page
    const portal = (node: HTMLElement) => {
        document.body.appendChild(node)
        return { destroy: () => node.remove() }
    }
    $: if (currentMenu !== undefined) { editPanelOpen = false; viewPanelOpen = false } // switching tab always closes the popup
    // the arguments only make these statements re-run whenever the selection or the preview changes
    const previewId = (_rev: number, _sel: number) => pixiApp?.editorNode?.objectPreview?.id
    $: startPosSelected = previewId(rev, selId) === 31
    $: textSelected = previewId(rev, selId) === 914
    $: triggerSelected = OBJECT_SETTINGS.find((x) => x.id === previewId(rev, selId))?.category === "triggers" || [29, 30, 900].includes(previewId(rev, selId))
    // editor layers (0-5): the layer new objects go on, and which layer is shown at full strength (-1 = all)
    const previewLayer = (_rev: number) => pixiApp?.editorNode?.objectPreview?.editorLayer
    let viewLayer = -1
    const EDITOR_LAYERS = [0, 1, 2, 3, 4, 5]
    const MAX_EDITOR_LAYER = 9999
    const refreshView = () => {
        const ed = pixiApp?.editorNode
        if (!ed) return
        for (const chunk of ed.world.children as any[]) {
            for (const node of (chunk.children ?? []) as any[]) {
                if (!node.obj) continue
                node.alpha = OnLayer(node.obj, view.layer) ? 1 : OTHER_LAYER_ALPHA
            }
        }
    }
    // page arrows of the reference editor toolbox: scroll the object tray by one visible page
    // hover name tooltip of the object list (dark box like the GD editor)
    let tip: { text: string; x: number; y: number } | null = null
    const objName = (id: number) => (OBJECT_NAMES as Record<string, string>)[String(id)] ?? "Object " + id
    let tipHideTimer: ReturnType<typeof setTimeout> | undefined
    const showTip = (e: Event, id: number) => {
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
        tip = { text: objName(id), x: r.left + r.width / 2, y: r.top }
    }
    const showTouchTip = (e: PointerEvent, id: number) => {
        if (e.pointerType === "mouse") return
        showTip(e, id)
        clearTimeout(tipHideTimer)
        tipHideTimer = setTimeout(() => (tip = null), 1800)
    }
    $: if (currentMenu !== undefined) tip = null
    let trayPages = 1
    let trayPage = 0
    const updateTrayPages = () => {
        const el = document.getElementById("objects_list")
        if (!el) return
        trayPages = Math.max(1, Math.ceil(el.scrollWidth / Math.max(1, el.clientWidth) - 0.05))
        trayPage = Math.min(trayPages - 1, Math.round(el.scrollLeft / Math.max(1, el.clientWidth * 0.9)))
    }
    const trayDots = (node: HTMLElement) => {
        const t = setInterval(updateTrayPages, 250)
        return { destroy: () => clearInterval(t) }
    }
    const trayWheel = (node: HTMLElement) => {
        const OnWheel = (e: WheelEvent) => {
            if (node.scrollWidth <= node.clientWidth) return
            const Delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
            node.scrollLeft += Delta
            e.preventDefault()
            e.stopPropagation()
        }
        node.addEventListener("wheel", OnWheel, { passive: false })
        return { destroy: () => node.removeEventListener("wheel", OnWheel) }
    }
    const pageTray = (dir: number) => {
        const el = document.getElementById("objects_list")
        if (el) el.scrollBy({ left: dir * el.clientWidth * 0.9, behavior: "smooth" })
    }
    const setViewLayer = (l: number) => {
        viewLayer = view.layer = l
        refreshView()
        const o = pixiApp?.editorNode?.objectPreview
        if (o && l >= 0) {
            o.editorLayer = l // new objects land on the layer you are looking at
            pixiApp.editorNode.updateObjectPreview()
        }
        bump()
    }
    const nextFreeGroup = () => {
        const Used = new Set<number>(Object.keys(GlobalUsage()).map(Number))
        const World = pixiApp?.editorNode?.world
        if (World) {
            for (const ChunkItem of World.children as any[]) {
                for (const Child of ChunkItem.children) {
                    for (const Id of Child?.obj?.Groups() ?? []) Used.add(Id)
                    if (Child?.obj?.startMode && [1049, 1268, 901].includes(Child.obj.id)) Used.add(Child.obj.startMode)
                }
            }
        }
        let Target = Math.max(1, GetGroupOffset())
        while (Target < 999 && Used.has(Target)) Target++
        return Target
    }
    const groupUsage = () => {
        const UsageCounts: Record<number, number> = {}
        const World = pixiApp?.editorNode?.world
        if (World) {
            for (const ChunkItem of World.children as any[]) {
                for (const Child of ChunkItem.children) {
                    for (const Id of Child?.obj?.Groups() ?? []) UsageCounts[Id] = (UsageCounts[Id] ?? 0) + 1
                    if (Child?.obj?.startMode && [1049, 1268, 901, 1007, 1006, 1346, 2067, 1347, 1616, 1814, 1595, 1912, 1914, 2062, 3006, 3007, 3008, 3009, 3011, 3012, 3013, 3014, 3024].includes(Child.obj.id)) UsageCounts[Child.obj.startMode] = (UsageCounts[Child.obj.startMode] ?? 0) + 1
                }
            }
        }
        // the whole level (from the server) plus what is only here so far
        for (const [Id, Count] of Object.entries(GlobalUsage())) UsageCounts[+Id] = Math.max(UsageCounts[+Id] ?? 0, Count)
        return UsageCounts
    }
    const FirstUnused = (Read: (o: GDObject) => number[]) => {
        const Used = new Set<number>()
        for (const ChunkItem of (pixiApp?.editorNode?.world?.children ?? []) as any[])
            for (const Child of ChunkItem.children) if (Child?.obj) for (const Value of Read(Child.obj)) Used.add(Value)
        let Target = 1
        while (Used.has(Target)) Target++
        return Target
    }
    const nextFreeLayer = () => FirstUnused((o) => [o.editorLayer, o.editorLayer2])
    const nextFreeEnterChannel = () => Math.min(999, FirstUnused((o) => [o.enterChannel]))
    const goToEmptyLayer = () => {
        const UsedLayers = new Set<number>()
        const World = pixiApp?.editorNode?.world
        if (World) {
            for (const ChunkItem of World.children as any[]) {
                for (const Child of ChunkItem.children) {
                    if (Child?.obj) UsedLayers.add(Child.obj.editorLayer || 0).add(Child.obj.editorLayer2 || 0)
                }
            }
        }
        let Target = 1
        while (Target < MAX_EDITOR_LAYER && UsedLayers.has(Target)) Target++
        setViewLayer(Target)
    }
    let timelineOpen = false // the Timeline popup (events of the level, left to right)
    let levelSettingsOpen = false // the Level settings popup (admins)
    let triggerOpen = false // the options popup of the trigger that is about to be placed
    $: if (triggerOpen || startPosOpen) editPanelOpen = false
    let startPosOpen = false // the Start Pos popup (gamemode + speed buttons)
    // ---- GD-style Transform tab ----
    let moveStep = 30
    let moveIndex = 1
    // (units per press) 9 presets: chevrons = big steps, outlined = medium, yellow = fine
    const MOVE_STEPS = [
        { units: 150, icon: "edit_upBtn3", scale: 0.75, label: "5" },
        { units: 30, icon: "edit_upBtn2", scale: 0.75, label: "1" },
        { units: 30, icon: "edit_upBtn", scale: 0.8, label: "10" },
        { units: 15, icon: "edit_upBtn5", scale: 0.8, label: "1/2" },
        { units: 7.5, icon: "edit_upBtn5", scale: 0.65, label: "1/4" },
        { units: 3.75, icon: "edit_upBtn5", scale: 0.5, label: "1/8" },
        { units: 60, icon: "edit_upBtn_yellow", scale: 0.8, label: "2", fine: true },
        { units: 15, icon: "edit_upBtn_yellow", scale: 0.65, label: "0.5", fine: true },
        { units: 3, icon: "edit_upBtn_yellow", scale: 0.5, label: "0.1", fine: true },
    ]
    const stepLabel = (u: number) => String(Math.round((u / 30) * 100) / 100)
    const applyEdit = (cb: ((o: GDObject) => void) | null, PropsOnly = false, Free = false) => {
        const n = pixiApp?.editorNode
        if (!n || !cb) return
        if (n.hasSelection()) {
            n.transformSelection(cb, PropsOnly, Free)
            bump()
            return
        }
        const o = n.objectPreview
        if (!o) {
            applyPendingEdit(cb)
            bump()
            return
        }
        cb(o)
        n.updateObjectPreview()
    }
    const moveBy = (dx: number, dy: number) => applyEdit((o) => { o.x = Math.round((o.x + dx * moveStep) * 100) / 100; o.y = Math.round((o.y + dy * moveStep) * 100) / 100 })
    type GeTool = { icon: string; title: string; cb: ((o: GDObject) => void) | null; free?: boolean; mark?: string; mode?: number }
    const GE_TOOLS: GeTool[] = [
        { icon: "edit_flipXBtn", title: "Flip horizontally", cb: (o) => o.transform(0, true, false, true) },
        { icon: "edit_flipYBtn", title: "Flip vertically", cb: (o) => o.transform(0, false, true, true) },
        { icon: "edit_cwBtn", title: "Rotate 90° clockwise", cb: (o) => o.transform(90, false, false, true) },
        { icon: "edit_ccwBtn", title: "Rotate 90° counter-clockwise", cb: (o) => o.transform(-90, false, false, true) },
        { icon: "edit_rotate45lBtn", title: "Rotate 45° counter-clockwise", free: true, cb: (o) => o.transform(-45, false, false, false) },
        { icon: "edit_rotate45rBtn", title: "Rotate 45° clockwise", free: true, cb: (o) => o.transform(45, false, false, false) },
        { icon: "edit_freeRotateBtn", title: "Free rotate (coming soon)", cb: null },
        { icon: "edit_rotateSnapBtn", title: "Rotate snap (coming soon)", cb: null },
        { icon: "edit_scaleBtn", title: "Scale", cb: null, mode: 1 },
        { icon: "edit_scaleXYBtn", title: "Scale X / Y", cb: null, mode: 2 },
        { icon: "edit_warpBtn", title: "Warp", cb: null, mode: 3 },
    ]

    enum ShapeMode {
        Off,
        Scale,
        ScaleXY,
        Warp,
    }
    type ScreenPoint = { X: number; Y: number }
    let ActiveShapeMode = ShapeMode.Off
    let ScaleLockPosition = false
    let WarpAnchor = false
    let WarpGrid = false
    let WarpRotate = true
    let WarpPivot = { X: 0, Y: 0 }
    let ShapeBox = { Left: 0, Top: 0, Width: 0, Height: 0 }
    let ShapeValues = { Scale: 1, ScaleX: 1, ScaleY: 1 }
    let WarpCornerPoints: ScreenPoint[] = []
    let ShapeFrame = 0
    const SCALE_MIN = 0.5
    const SCALE_MAX = 2
    const SHAPE_SCALE_MIN = 0.1
    const SHAPE_SCALE_MAX = 10
    const ClampBetween = (Input: number, Low: number, High: number) => Math.min(High, Math.max(Low, Input))
    const RoundHundredths = (Input: number) => Math.round(Input * 100) / 100
    const ToggleShapeMode = (Mode: ShapeMode) => {
        ActiveShapeMode = ActiveShapeMode === Mode ? ShapeMode.Off : Mode
    }
    const CanvasRatio = () => {
        const CanvasElement = pixiApp.app.view as HTMLCanvasElement
        const CanvasRect = CanvasElement.getBoundingClientRect()
        return { Rect: CanvasRect, Horizontal: CanvasRect.width / (CanvasElement.width || 1), Vertical: CanvasRect.height / (CanvasElement.height || 1) }
    }
    const WarpBaseHalfSize = (TargetNode: any) => {
        const MainSprite = TargetNode.mainSprite()
        const HalfWidth = (Math.abs(MainSprite.scale.x) * (MainSprite.texture.orig.width || 120)) / 2
        const HalfHeight = (Math.abs(MainSprite.scale.y) * (MainSprite.texture.orig.height || 120)) / 2
        return { HalfWidth, HalfHeight }
    }
    const ShapeTargets = () => {
        const EditorNode = pixiApp?.editorNode
        if (!EditorNode) return []
        const SelectedTargets = EditorNode.selectionTargets()
        if (SelectedTargets.length) return SelectedTargets
        if (EditorNode.objectPreview && EditorNode.objectPreviewNode) return [{ node: EditorNode.objectPreviewNode, chunk: "", key: "" }]
        return []
    }
    const HasShapeTarget = () => ShapeTargets().length > 0
    const MeasureShapeBox = () => {
        const Targets = ShapeTargets()
        if (!Targets.length) return
        let Left = Infinity
        let Top = Infinity
        let Right = -Infinity
        let Bottom = -Infinity
        for (const Target of Targets) {
            const Bounds = Target.node.getBounds()
            Left = Math.min(Left, Bounds.x)
            Top = Math.min(Top, Bounds.y)
            Right = Math.max(Right, Bounds.x + Bounds.width)
            Bottom = Math.max(Bottom, Bounds.y + Bounds.height)
        }
        const { Rect, Horizontal, Vertical } = CanvasRatio()
        ShapeBox = { Left: Rect.left + Left * Horizontal, Top: Rect.top + Top * Vertical, Width: (Right - Left) * Horizontal, Height: (Bottom - Top) * Vertical }
        const FirstNode = Targets[0].node
        const First = FirstNode.obj
        ShapeValues = { Scale: First.scale, ScaleX: First.scaleX, ScaleY: First.scaleY }
        if (ActiveShapeMode === ShapeMode.Warp) {
            const { HalfWidth, HalfHeight } = WarpBaseHalfSize(FirstNode)
            const Offsets = First.warp.length === 8 ? First.warp : [0, 0, 0, 0, 0, 0, 0, 0]
            const LocalCorners = [
                [-HalfWidth, -HalfHeight],
                [HalfWidth, -HalfHeight],
                [-HalfWidth, HalfHeight],
                [HalfWidth, HalfHeight],
            ]
            WarpCornerPoints = LocalCorners.map(([LocalX, LocalY], Index) => {
                const Global = FirstNode.worldTransform.apply({ x: LocalX + Offsets[Index * 2], y: LocalY + Offsets[Index * 2 + 1] })
                return { X: Rect.left + Global.x * Horizontal, Y: Rect.top + Global.y * Vertical }
            })
        }
    }
    let RotateGizmoOn = false
    let RotateKnobHeld = false
    let RotateGizmoCentre = { X: 0, Y: 0 }
    let RotateGizmoAngle = 0
    const RotateGizmoRadius = 110
    const RotateTarget = () => {
        const EditorNode = pixiApp?.editorNode
        if (EditorNode?.objectPreview && EditorNode.objectPreviewNode) return { Node: EditorNode.objectPreviewNode, Target: EditorNode.objectPreview, IsPreview: true }
        const Targets = EditorNode?.selectionTargets() ?? []
        if (Targets.length === 1) return { Node: Targets[0].node, Target: Targets[0].node.obj, IsPreview: false }
        return null
    }
    const MeasureRotateGizmo = () => {
        const Current = RotateTarget()
        if (!Current) return
        const { Rect, Horizontal, Vertical } = CanvasRatio()
        const Origin = Current.Node.worldTransform.apply({ x: 0, y: 0 })
        RotateGizmoCentre = { X: Rect.left + Origin.x * Horizontal, Y: Rect.top + Origin.y * Vertical }
        RotateGizmoAngle = Current.Target.rotation
    }
    const RunShapeFrame = () => {
        if (ActiveShapeMode !== ShapeMode.Off) MeasureShapeBox()
        if (RotateGizmoOn) MeasureRotateGizmo()
        ShapeFrame = requestAnimationFrame(RunShapeFrame)
    }
    onMount(() => {
        ShapeFrame = requestAnimationFrame(RunShapeFrame)
        return () => cancelAnimationFrame(ShapeFrame)
    })
    const SelectionCenter = () => {
        const Targets = ShapeTargets()
        let CenterX = 0
        let CenterY = 0
        for (const Target of Targets) {
            CenterX += Target.node.obj.x
            CenterY += Target.node.obj.y
        }
        return { CenterX: CenterX / Targets.length, CenterY: CenterY / Targets.length }
    }
    const ApplyShapeChange = (Kind: "scale" | "x" | "y" | "rotate", Amount: number, Absolute = false, AfterScale: ((SelectedObject: any) => void) | null = null) => {
        const EditorNode = pixiApp?.editorNode
        if (!EditorNode || !HasShapeTarget() || !Number.isFinite(Amount)) return
        const { CenterX, CenterY } = SelectionCenter()
        applyEdit((SelectedObject) => {
            const BeforeX = SelectedObject.scale * SelectedObject.scaleX
            const BeforeY = SelectedObject.scale * SelectedObject.scaleY
            if (Kind === "scale") SelectedObject.scale = RoundHundredths(ClampBetween(Absolute ? Amount : SelectedObject.scale * Amount, SCALE_MIN, SCALE_MAX))
            else if (Kind === "x") SelectedObject.scaleX = RoundHundredths(ClampBetween(Absolute ? Amount : SelectedObject.scaleX * Amount, SHAPE_SCALE_MIN, SHAPE_SCALE_MAX))
            else if (Kind === "y") SelectedObject.scaleY = RoundHundredths(ClampBetween(Absolute ? Amount : SelectedObject.scaleY * Amount, SHAPE_SCALE_MIN, SHAPE_SCALE_MAX))
            else SelectedObject.rotation = ((Math.round(SelectedObject.rotation + Amount) % 360) + 360) % 360
            if (AfterScale) {
                AfterScale(SelectedObject)
                return
            }
            if (Kind === "rotate") {
                if (ScaleLockPosition) return
                const Radians = (Amount * Math.PI) / 180
                const OffsetX = SelectedObject.x - CenterX
                const OffsetY = SelectedObject.y - CenterY
                SelectedObject.x = RoundHundredths(CenterX + OffsetX * Math.cos(Radians) + OffsetY * Math.sin(Radians))
                SelectedObject.y = RoundHundredths(CenterY - OffsetX * Math.sin(Radians) + OffsetY * Math.cos(Radians))
                return
            }
            if (ScaleLockPosition) return
            const RatioX = (SelectedObject.scale * SelectedObject.scaleX) / BeforeX
            const RatioY = (SelectedObject.scale * SelectedObject.scaleY) / BeforeY
            SelectedObject.x = RoundHundredths(CenterX + (SelectedObject.x - CenterX) * RatioX)
            SelectedObject.y = RoundHundredths(CenterY + (SelectedObject.y - CenterY) * RatioY)
        })
    }
    const ApplyShapeXY = (NewScaleX: number, NewScaleY: number, AfterScale: ((SelectedObject: any) => void) | null = null) => {
        const EditorNode = pixiApp?.editorNode
        if (!EditorNode || !HasShapeTarget() || !Number.isFinite(NewScaleX) || !Number.isFinite(NewScaleY)) return
        const { CenterX, CenterY } = SelectionCenter()
        applyEdit((SelectedObject) => {
            const BeforeX = SelectedObject.scale * SelectedObject.scaleX
            const BeforeY = SelectedObject.scale * SelectedObject.scaleY
            SelectedObject.scaleX = RoundHundredths(ClampBetween(NewScaleX, SHAPE_SCALE_MIN, SHAPE_SCALE_MAX))
            SelectedObject.scaleY = RoundHundredths(ClampBetween(NewScaleY, SHAPE_SCALE_MIN, SHAPE_SCALE_MAX))
            if (AfterScale) {
                AfterScale(SelectedObject)
                return
            }
            if (ScaleLockPosition) return
            SelectedObject.x = RoundHundredths(CenterX + (SelectedObject.x - CenterX) * ((SelectedObject.scale * SelectedObject.scaleX) / BeforeX))
            SelectedObject.y = RoundHundredths(CenterY + (SelectedObject.y - CenterY) * ((SelectedObject.scale * SelectedObject.scaleY) / BeforeY))
        })
    }
    const SliderToScale = (SliderPosition: number) => RoundHundredths(SCALE_MIN + SliderPosition * (SCALE_MAX - SCALE_MIN))
    const ScaleToSlider = (Scale: number) => (Scale - SCALE_MIN) / (SCALE_MAX - SCALE_MIN)
    const SliderSetShape = (Kind: "scale" | "x" | "y", SliderPosition: number) => {
        const Current = Kind === "scale" ? ShapeValues.Scale : Kind === "x" ? ShapeValues.ScaleX : ShapeValues.ScaleY
        if (Current > 0) ApplyShapeChange(Kind, SliderToScale(SliderPosition) / Current)
    }
    const ResetShapePart = (Kind: "scale" | "x" | "y") => {
        const Current = Kind === "scale" ? ShapeValues.Scale : Kind === "x" ? ShapeValues.ScaleX : ShapeValues.ScaleY
        if (Current > 0) ApplyShapeChange(Kind, 1 / Current)
    }
    type ShapeDrag = { PointerId: number; Kind: "rotate" | "corner" | "edge" | "pivot"; Corners: number[]; DirX: number; DirY: number; CenterX: number; CenterY: number; AxisXScreenX: number; AxisXScreenY: number; AxisYScreenX: number; AxisYScreenY: number; CornerAlongX: number; CornerAlongY: number; StartAngle: number; TotalTurn: number; StartRotation: number; StartOriginCanvasX: number; StartOriginCanvasY: number; AnchorLocalX: number; AnchorLocalY: number; StartPositionX: number; StartPositionY: number; StartNodeScaleX: number; StartNodeScaleY: number; StartNodeRotation: number; StartObjectScaleX: number; StartObjectScaleY: number; LastX: number; LastY: number; StartX: number; StartY: number; StartScale: number; StartScaleX: number; StartScaleY: number; StartDistance: number; Axis: "x" | "y" | null }
    let ActiveShapeDrag: ShapeDrag | null = null
    const BeginShapeDrag = (PointerEvent_: PointerEvent, Kind: ShapeDrag["Kind"], Corners: number[] = []) => {
        ;(PointerEvent_.currentTarget as HTMLElement).setPointerCapture(PointerEvent_.pointerId)
        const FirstTarget = ShapeTargets()[0]
        let ReferenceX = ShapeBox.Left + ShapeBox.Width / 2
        let ReferenceY = ShapeBox.Top + ShapeBox.Height / 2
        let AnchorLocalX = 0
        let AnchorLocalY = 0
        if (Kind !== "rotate" && FirstTarget && WarpCornerPoints.length === 4) {
            const OppositeCorners = Corners.map((Corner) => 3 - Corner)
            if (WarpAnchor) {
                ReferenceX = OppositeCorners.reduce((Sum, Corner) => Sum + WarpCornerPoints[Corner].X, 0) / OppositeCorners.length
                ReferenceY = OppositeCorners.reduce((Sum, Corner) => Sum + WarpCornerPoints[Corner].Y, 0) / OppositeCorners.length
            }
            const { HalfWidth, HalfHeight } = WarpBaseHalfSize(FirstTarget.node)
            const Offsets = FirstTarget.node.obj.warp.length === 8 ? FirstTarget.node.obj.warp : [0, 0, 0, 0, 0, 0, 0, 0]
            const LocalCorners = [
                [-HalfWidth, -HalfHeight],
                [HalfWidth, -HalfHeight],
                [-HalfWidth, HalfHeight],
                [HalfWidth, HalfHeight],
            ]
            AnchorLocalX = OppositeCorners.reduce((Sum, Corner) => Sum + LocalCorners[Corner][0] + Offsets[Corner * 2], 0) / OppositeCorners.length
            AnchorLocalY = OppositeCorners.reduce((Sum, Corner) => Sum + LocalCorners[Corner][1] + Offsets[Corner * 2 + 1], 0) / OppositeCorners.length
        }
        const FirstNode = FirstTarget?.node
        ActiveShapeDrag = {
            PointerId: PointerEvent_.pointerId,
            Kind,
            Corners,
            LastX: PointerEvent_.clientX,
            LastY: PointerEvent_.clientY,
            StartX: PointerEvent_.clientX,
            StartY: PointerEvent_.clientY,
            StartScale: ShapeValues.Scale,
            StartScaleX: ShapeValues.ScaleX,
            StartScaleY: ShapeValues.ScaleY,
            StartDistance: Math.max(8, Math.hypot(PointerEvent_.clientX - ReferenceX, PointerEvent_.clientY - ReferenceY)),
            Axis: null,
            DirX: 0,
            DirY: 0,
            CenterX: ReferenceX,
            CenterY: ReferenceY,
            AxisXScreenX: 1,
            AxisXScreenY: 0,
            AxisYScreenX: 0,
            AxisYScreenY: 1,
            CornerAlongX: 1,
            CornerAlongY: 1,
            StartAngle: 0,
            TotalTurn: 0,
            StartRotation: FirstNode?.obj.rotation ?? 0,
            StartOriginCanvasX: 0,
            StartOriginCanvasY: 0,
            AnchorLocalX,
            AnchorLocalY,
            StartPositionX: FirstNode?.obj.x ?? 0,
            StartPositionY: FirstNode?.obj.y ?? 0,
            StartNodeScaleX: FirstNode?.scale.x ?? 1,
            StartNodeScaleY: FirstNode?.scale.y ?? 1,
            StartNodeRotation: FirstNode?.rotation ?? 0,
            StartObjectScaleX: (FirstNode?.obj.scale ?? 1) * (FirstNode?.obj.scaleX ?? 1),
            StartObjectScaleY: (FirstNode?.obj.scale ?? 1) * (FirstNode?.obj.scaleY ?? 1),
        }
        if (Kind === "edge" && WarpCornerPoints.length === 4) {
            const EdgeX = (WarpCornerPoints[Corners[0]].X + WarpCornerPoints[Corners[1]].X) / 2 - ReferenceX
            const EdgeY = (WarpCornerPoints[Corners[0]].Y + WarpCornerPoints[Corners[1]].Y) / 2 - ReferenceY
            const EdgeLength = Math.max(1, Math.hypot(EdgeX, EdgeY))
            ActiveShapeDrag.DirX = EdgeX / EdgeLength
            ActiveShapeDrag.DirY = EdgeY / EdgeLength
            ActiveShapeDrag.Axis = (Corners[0] === 0 && Corners[1] === 1) || (Corners[0] === 2 && Corners[1] === 3) ? "y" : "x"
            ActiveShapeDrag.StartDistance = Math.max(8, (PointerEvent_.clientX - ReferenceX) * ActiveShapeDrag.DirX + (PointerEvent_.clientY - ReferenceY) * ActiveShapeDrag.DirY)
        }
        if (FirstNode) {
            const { Horizontal, Vertical } = CanvasRatio()
            const Origin = FirstNode.worldTransform.apply({ x: 0, y: 0 })
            const AxisXPoint = FirstNode.worldTransform.apply({ x: 1, y: 0 })
            const AxisYPoint = FirstNode.worldTransform.apply({ x: 0, y: 1 })
            const AxisXLengthX = (AxisXPoint.x - Origin.x) * Horizontal
            const AxisXLengthY = (AxisXPoint.y - Origin.y) * Vertical
            const AxisYLengthX = (AxisYPoint.x - Origin.x) * Horizontal
            const AxisYLengthY = (AxisYPoint.y - Origin.y) * Vertical
            const AxisXLength = Math.max(0.0001, Math.hypot(AxisXLengthX, AxisXLengthY))
            const AxisYLength = Math.max(0.0001, Math.hypot(AxisYLengthX, AxisYLengthY))
            ActiveShapeDrag.AxisXScreenX = AxisXLengthX / AxisXLength
            ActiveShapeDrag.AxisXScreenY = AxisXLengthY / AxisXLength
            ActiveShapeDrag.AxisYScreenX = AxisYLengthX / AxisYLength
            ActiveShapeDrag.AxisYScreenY = AxisYLengthY / AxisYLength
            ActiveShapeDrag.StartOriginCanvasX = Origin.x
            ActiveShapeDrag.StartOriginCanvasY = Origin.y
            if (Kind === "corner" && WarpCornerPoints.length === 4) {
                const CornerPoint = WarpCornerPoints[Corners[0]]
                const FromReferenceX = CornerPoint.X - ReferenceX
                const FromReferenceY = CornerPoint.Y - ReferenceY
                const AlongX = FromReferenceX * ActiveShapeDrag.AxisXScreenX + FromReferenceY * ActiveShapeDrag.AxisXScreenY
                const AlongY = FromReferenceX * ActiveShapeDrag.AxisYScreenX + FromReferenceY * ActiveShapeDrag.AxisYScreenY
                ActiveShapeDrag.CornerAlongX = Math.abs(AlongX) < 8 ? (AlongX < 0 ? -8 : 8) : AlongX
                ActiveShapeDrag.CornerAlongY = Math.abs(AlongY) < 8 ? (AlongY < 0 ? -8 : 8) : AlongY
            }
            if (Kind === "rotate") {
                const PivotX = ShapeBox.Left + ShapeBox.Width / 2 + WarpPivot.X
                const PivotY = ShapeBox.Top + ShapeBox.Height / 2 + WarpPivot.Y
                ActiveShapeDrag.CenterX = PivotX
                ActiveShapeDrag.CenterY = PivotY
                ActiveShapeDrag.StartAngle = Math.atan2(PointerEvent_.clientY - PivotY, PointerEvent_.clientX - PivotX)
            }
        }
        if (Kind === "edge" && WarpCornerPoints.length === 4) {
            const EdgeX = (WarpCornerPoints[Corners[0]].X + WarpCornerPoints[Corners[1]].X) / 2 - ReferenceX
            const EdgeY = (WarpCornerPoints[Corners[0]].Y + WarpCornerPoints[Corners[1]].Y) / 2 - ReferenceY
            const EdgeLength = Math.max(1, Math.hypot(EdgeX, EdgeY))
            ActiveShapeDrag.DirX = EdgeX / EdgeLength
            ActiveShapeDrag.DirY = EdgeY / EdgeLength
            ActiveShapeDrag.Axis = (Corners[0] === 0 && Corners[1] === 1) || (Corners[0] === 2 && Corners[1] === 3) ? "y" : "x"
            ActiveShapeDrag.StartDistance = Math.max(8, (PointerEvent_.clientX - ReferenceX) * ActiveShapeDrag.DirX + (PointerEvent_.clientY - ReferenceY) * ActiveShapeDrag.DirY)
        }
        PointerEvent_.stopPropagation()
        PointerEvent_.preventDefault()
    }
    const RotateEdges = (Points: ScreenPoint[]) => {
        const Edges = [[0, 1], [2, 3], [0, 2], [1, 3]]
        const MiddleOf = (Edge: number[]) => ({ X: (Points[Edge[0]].X + Points[Edge[1]].X) / 2, Y: (Points[Edge[0]].Y + Points[Edge[1]].Y) / 2 })
        const Topmost = Edges.reduce((Best, Edge) => (MiddleOf(Edge).Y < MiddleOf(Best).Y ? Edge : Best))
        const Rightmost = Edges.filter((Edge) => Edge !== Topmost).reduce((Best, Edge) => (MiddleOf(Edge).X > MiddleOf(Best).X ? Edge : Best))
        return [Topmost, Rightmost]
    }
    const RotateHandlePoint = (EdgeCorners: number[]) => {
        const First = WarpCornerPoints[EdgeCorners[0]]
        const Second = WarpCornerPoints[EdgeCorners[1]]
        const MiddleX = (First.X + Second.X) / 2
        const MiddleY = (First.Y + Second.Y) / 2
        const CentreX = ShapeBox.Left + ShapeBox.Width / 2
        const CentreY = ShapeBox.Top + ShapeBox.Height / 2
        const OutwardX = MiddleX - CentreX
        const OutwardY = MiddleY - CentreY
        const OutwardLength = Math.max(1, Math.hypot(OutwardX, OutwardY))
        return { X: MiddleX + (OutwardX / OutwardLength) * 34, Y: MiddleY + (OutwardY / OutwardLength) * 34, Angle: (Math.atan2(OutwardY, OutwardX) * 180) / Math.PI + 90 }
    }
    const SnapToGrid = (ScaleAmount: number) => {
        if (!WarpGrid) return ScaleAmount
        const Nearest = Math.round(ScaleAmount * 4) / 4
        return Math.abs(ScaleAmount - Nearest) < 0.06 ? Nearest : ScaleAmount
    }
    const BuildAnchorShift = (Drag: ShapeDrag) => {
        if (!WarpAnchor || ShapeTargets().length !== 1) return null
        return (SelectedObject: any) => {
            const RatioX = (SelectedObject.scale * SelectedObject.scaleX) / (Drag.StartObjectScaleX || 1)
            const RatioY = (SelectedObject.scale * SelectedObject.scaleY) / (Drag.StartObjectScaleY || 1)
            const LocalShiftX = Drag.StartNodeScaleX * (1 - RatioX) * Drag.AnchorLocalX
            const LocalShiftY = Drag.StartNodeScaleY * (1 - RatioY) * Drag.AnchorLocalY
            const Cosine = Math.cos(Drag.StartNodeRotation)
            const Sine = Math.sin(Drag.StartNodeRotation)
            SelectedObject.x = RoundHundredths(Drag.StartPositionX + LocalShiftX * Cosine - LocalShiftY * Sine)
            SelectedObject.y = RoundHundredths(Drag.StartPositionY + LocalShiftX * Sine + LocalShiftY * Cosine)
        }
    }
    const MoveShapeDrag = (PointerEvent_: PointerEvent) => {
        const Drag = ActiveShapeDrag
        if (!Drag || Drag.PointerId !== PointerEvent_.pointerId) return
        if (Drag.Kind === "pivot") {
            WarpPivot = { X: WarpPivot.X + PointerEvent_.clientX - Drag.LastX, Y: WarpPivot.Y + PointerEvent_.clientY - Drag.LastY }
        } else if (Drag.Kind === "rotate") {
            const NowAngle = Math.atan2(PointerEvent_.clientY - Drag.CenterY, PointerEvent_.clientX - Drag.CenterX)
            const LastAngle = Math.atan2(Drag.LastY - Drag.CenterY, Drag.LastX - Drag.CenterX)
            let Step = ((NowAngle - LastAngle) * 180) / Math.PI
            if (Step > 180) Step -= 360
            if (Step < -180) Step += 360
            Drag.TotalTurn += Step
            const Targets = ShapeTargets()
            const Turn = Drag.TotalTurn
            if (Targets.length === 1) {
                const { Horizontal, Vertical, Rect } = CanvasRatio()
                const PivotCanvasX = (Drag.CenterX - Rect.left) / Horizontal
                const PivotCanvasY = (Drag.CenterY - Rect.top) / Vertical
                const Radians = (Turn * Math.PI) / 180
                const OffsetX = Drag.StartOriginCanvasX - PivotCanvasX
                const OffsetY = Drag.StartOriginCanvasY - PivotCanvasY
                const TurnedX = PivotCanvasX + OffsetX * Math.cos(Radians) - OffsetY * Math.sin(Radians)
                const TurnedY = PivotCanvasY + OffsetX * Math.sin(Radians) + OffsetY * Math.cos(Radians)
                const Parent = Targets[0].node.parent
                const NewPosition = Parent.worldTransform.applyInverse({ x: TurnedX, y: TurnedY })
                ApplyShapeChange("rotate", 0, false, (SelectedObject: any) => {
                    SelectedObject.rotation = ((Math.round(Drag.StartRotation + Turn) % 360) + 360) % 360
                    if (!ScaleLockPosition) {
                        SelectedObject.x = RoundHundredths(NewPosition.x)
                        SelectedObject.y = RoundHundredths(NewPosition.y)
                    }
                })
            } else {
                ApplyShapeChange("rotate", Step)
            }
        } else if (Drag.Kind === "edge") {
            const Reach = (PointerEvent_.clientX - Drag.CenterX) * Drag.DirX + (PointerEvent_.clientY - Drag.CenterY) * Drag.DirY
            if (Reach > 4) {
                const Ratio = Reach / Drag.StartDistance
                if (Drag.Axis === "x") ApplyShapeChange("x", SnapToGrid(Drag.StartScaleX * Ratio), true, BuildAnchorShift(Drag))
                else ApplyShapeChange("y", SnapToGrid(Drag.StartScaleY * Ratio), true, BuildAnchorShift(Drag))
            }
        } else {
            const MovedX = PointerEvent_.clientX - Drag.StartX
            const MovedY = PointerEvent_.clientY - Drag.StartY
            const AlongX = MovedX * Drag.AxisXScreenX + MovedY * Drag.AxisXScreenY
            const AlongY = MovedX * Drag.AxisYScreenX + MovedY * Drag.AxisYScreenY
            const RatioX = Math.max(0.05, (Drag.CornerAlongX + AlongX) / Drag.CornerAlongX)
            const RatioY = Math.max(0.05, (Drag.CornerAlongY + AlongY) / Drag.CornerAlongY)
            ApplyShapeXY(SnapToGrid(Drag.StartScaleX * RatioX), SnapToGrid(Drag.StartScaleY * RatioY), BuildAnchorShift(Drag))
        }
        Drag.LastX = PointerEvent_.clientX
        Drag.LastY = PointerEvent_.clientY
        PointerEvent_.stopPropagation()
    }
    const EndShapeDrag = (PointerEvent_: PointerEvent) => {
        if (ActiveShapeDrag?.PointerId === PointerEvent_.pointerId) ActiveShapeDrag = null
    }
    $: if (rev >= 0 && !hasSelection && !pixiApp?.editorNode?.objectPreview && ActiveShapeMode !== ShapeMode.Off) ActiveShapeMode = ShapeMode.Off
    $: if (ActiveShapeMode !== ShapeMode.Warp) WarpPivot = { X: 0, Y: 0 }

    let transformPage = 0 // the Transform tab shows 12 buttons per page, like the Geometry Dash edit tab
    const PAGE_SIZE = 12
    const TRANSFORM_PAGES = Math.ceil(EDIT_ITEMS.length / PAGE_SIZE)

    enum ColorChannel {
        Main,
        Detail,
    }

    let currentChannel = ColorChannel.Main

    // the object tabs of web-dashers, with its tab art (icon and button in one picture) and its way of
    // sorting objects into them (lists: src/Tabs.json). The admin tab is our own: one of those buttons
    // with the moderator badge in place of its icon (tab_admin.png).
    const TABS: { key: string; name: string; art: number }[] = [
        { key: "blocks", name: "Blocks", art: 1 },
        { key: "slopes", name: "Slopes", art: 6 },
        { key: "spikes", name: "Hazards", art: 2 },
        { key: "gameplay", name: "Orbs, pads and portals", art: 3 },
        { key: "pixel", name: "Pixel art", art: 7 },
        { key: "particle", name: "Particles", art: 8 },
        { key: "deco", name: "Decorations", art: 4 },
        { key: "triggers", name: "Triggers", art: 5 },
        { key: "admin", name: "Admin objects", art: 0 },
    ]
    // like web-dashers, one object can be in two tabs (a slope is also in its blocks or decorations)
    const TAB_SETS: Record<string, Set<number>> = Object.fromEntries(Object.entries(TAB_IDS).map(([Key, Ids]) => [Key, new Set(Ids as number[])]))
    const inTab = (x: { id: number; category: string }, Tab: string) => (x.category === "admin" ? Tab === "admin" : !!TAB_SETS[Tab]?.has(x.id))
    const categoryList = TABS.map((t) => t.key)
    const TAB_BY_KEY = Object.fromEntries(TABS.map((t) => [t.key, t]))

    // inside a tab the objects follow the order of Tabs.json (the order of the Geometry Dash editor)
    const TAB_ORDER = new Map<number, number>(Object.values(TAB_IDS as Record<string, number[]>).flat().map((Id, Index) => [Id, Index]))
    const tabPosition = (Id: number) => TAB_ORDER.get(Id) ?? TAB_ORDER.size

    // admin-only objects (Start Pos, End trigger) are hidden from everybody else
    $: isAdminUser = !!$currentUserData?.data?.admin
    $: menuObjects = OBJECT_SETTINGS.filter((x) => !x.adminOnly || isAdminUser).sort((a, b) => tabPosition(a.id) - tabPosition(b.id) || a.id - b.id)
    // tabs with nothing to show (Triggers for non-admins) are hidden
    $: tabList = categoryList.filter((c) => menuObjects.some((x) => inTab(x, c)))

    let lastPlaced = 0
    let bonusTurns = 0 // place turns an admin gave: used while the cooldown runs
    let lastDeleted = 0

    let placeTimeLeft = 6969696969
    let deleteTimeLeft = 6969696969

    // temporary client-side way of disabling button just to avoid user being able to spam button
    // in event that cloud function returns slowly
    let placeButtonDisabled = false
    let deleteButtonDisabled = false
    let pendingObjectCount = 0
    let lastPreviewCell: { x: number; y: number } | null = null

    let placeTimerSound = new LazyHowl({
        src: ["/world/crystal01.ogg"],
    })
    let deleteTimerSound = new LazyHowl({
        src: ["/world/achievement_01.ogg"],
    })

    const updateTimeLeft = () => {
        const now = Date.now()
        // a bonus turn skips the wait
        placeTimeLeft = bonusTurns > 0 ? 0 : Math.max(placeTimerMax - (now - lastPlaced) / 1000, 0)
        deleteTimeLeft = Math.max(
            deleteTimerMax - (now - lastDeleted) / 1000,
            0
        )
    }

    setInterval(() => {
        updateTimeLeft()
        syncMulti()
    }, 200)

    const gradientFunc = (t) =>
        `conic-gradient(white ${t * 360}deg, black ${t * 360}deg 360deg)`

    currentUserData.subscribe((value) => {
        if (typeof value != "string" && value != null) {
            if (typeof value.data != "string" && value.data != null) {
                lastDeleted = value.data.lastDeleted
                lastPlaced = value.data.lastPlaced
                bonusTurns = value.data.bonusTurns || 0
                if (placeTimerMax * 1000 - (Date.now() - lastPlaced) > 0) {
                    let t = setTimeout(() => {
                        placeTimerSound.play()
                        clearTimeout(t)
                    }, Math.max(placeTimerMax * 1000 - (Date.now() - lastPlaced), 0))
                }

                if (deleteTimerMax * 1000 - (Date.now() - lastDeleted) > 0) {
                    let t2 = setTimeout(() => {
                        deleteTimerSound.play()
                        clearTimeout(t2)
                    }, Math.max(deleteTimerMax * 1000 - (Date.now() - lastDeleted), 0))
                }

                updateTimeLeft()
            }
        }
    })

    const mobileScreenQuery = window.matchMedia(
        "(max-height: 600px) or (orientation: portrait)"
    )

    let mobileScreen = mobileScreenQuery.matches

    // portrait = the compact two-row menu (object list on top, mode button + Place below)
    const portraitQuery = window.matchMedia("(orientation: portrait)")
    let portrait = portraitQuery.matches
    portraitQuery.addEventListener("change", () => {
        portrait = portraitQuery.matches
    })

    mobileScreenQuery.addEventListener("change", () => {
        mobileScreen = mobileScreenQuery.matches
    })

    // ---------- UI scale follows the screen WIDTH ----------
    // wide screens (>= 900px) scale the menu, tabs and move bar up; phones keep their own sizes.
    // --wscale is also read by MapScrubber.svelte
    let wscale = 1
    let vw = window.innerWidth
    const updateWScale = () => {
        const w = window.innerWidth
        vw = w
        wscale = w >= 900 ? clamp(w / 1440, 0.9, 1.5) : 1
        document.documentElement.style.setProperty("--wscale", String(wscale))
    }
    updateWScale()
    window.addEventListener("resize", updateWScale)

    // ---------- object list sizing ----------
    // the cell size and number of rows are computed from the real height of the list, so the cells are as big as
    // they can be (bigger on phones AND desktop) and always fit, whatever the screen size / orientation
    let trayH = 0
    let trayRows = 2
    let trayCell = 64
    const TRAY_GAP = 8
    // size of the category tabs (the bar above the list)
    // phones: 44px = the minimum comfortable touch target (they were 30px before: tiny and hard to tap)
    $: tabSize = mobileScreen ? clamp(Math.round(vw * 0.105), 40, 56) : Math.round(56 * wscale)
    $: if (portrait) {
        // phones: always 2 rows. The cell size follows the screen WIDTH (finger-sized, never tiny), and the
        // menu's height is computed from it in CSS, so the bar can never be cut or stretched.
        trayRows = 2
        trayCell = clamp(Math.round(vw * 0.118), 46, 68)
    } else {
        const inner = Math.max(trayH - 12, 0) // tray bottom padding (4) + list padding (4 + 4)
        const minCell = mobileScreen ? 40 : 70 * wscale
        const maxCell = mobileScreen ? 50 : 108 * wscale
        if (inner > 0) {
            trayRows = 2 // like the GD editor: always two rows, the list scrolls sideways
            trayCell = Math.max(
                40,
                Math.min(maxCell, Math.floor((inner - TRAY_GAP * (trayRows - 1)) / trayRows))
            )
        }
    }

    // A few GD sprites are tiny: thin lines (120x4 px) or a 6-12 px dot parked in the top-left corner of a
    // 120x120 transparent picture. Shrunk into a cell they were invisible ("empty" cells), so they are
    // stretched / zoomed here. Only affects the thumbnail, never the object placed in the level.
    const THUMB_FIX: Record<number, string> = {
        468: "width:80%;height:9px;object-fit:fill;",
        1004: "width:80%;height:10px;object-fit:fill;",
        1753: "width:80%;height:8px;object-fit:fill;",
        1754: "width:80%;height:8px;object-fit:fill;",
        1757: "width:40%;height:8px;object-fit:fill;",
        1005: "width:10px;height:80%;object-fit:fill;transform:scale(1.6) translate(0,-28.75%);",
        472: "transform:scale(8) translate(47.5%,47.5%);",
        473: "transform:scale(5) translate(46.25%,46.25%);",
        474: "transform:scale(3.5) translate(44.17%,47.08%);",
        1205: "transform:scale(4) translate(45%,45%);",
        1206: "transform:scale(4) translate(45%,45%);",
        1207: "transform:scale(2.5) translate(40%,45%);",
    }

    // ---------- selected object (reactive mirror of editorNode.selectedObjectId) ----------
    // 0 = no object chosen. Only swipe players can un-choose (tap the chosen cell again): with swipe ON and
    // no object chosen, dragging on the map draws a rectangle that multi-selects the placed objects.
    let selId = 1
    const setSelectedObject = (id: number) => {
        const n = pixiApp?.editorNode
        if (!n) return
        n.selectedObjectId = id
        selId = id
        if (id === 0) {
            n.removePreview()
            lastPreviewCell = null
        }
    }
    $: if (!swipeAllowed && selId === 0 && pixiApp?.editorNode) setSelectedObject(1)

    // how many objects can wait for Place: 100 normally, 300 for swipe players (sent as requests of 100)
    const PLACE_BATCH = 100
    const applyMaxPending = (_Swipe?: boolean, _Timer?: number) => {
        if (pixiApp?.editorNode) pixiApp.editorNode.maxPending = placeTimerMax > 0 ? 0 : swipeAllowed ? 299 : 99
    }
    $: applyMaxPending(swipeAllowed, placeTimerMax)

    // ---------- secret swipe tool ----------
    // Only for players whose personal place timer is 0 (Admin panel -> "Personal place timer" = 0).
    // Admins are NOT special: with no personal timer they have the default timer like everybody else.
    // Swipe ON, an object chosen: dragging over the map STAGES the object (instantly, locally) on every grid cell
    // the pointer passes over - nothing is sent until Place.
    // Swipe ON, no object chosen (or in the Delete menu): dragging draws a selection rectangle.
    $: swipeAllowed =
        $currentUserData?.data?.placeTimer === 0 && !$currentUserData?.data?.banned
    let swipeOn = false
    $: if (!swipeAllowed) swipeOn = false

    type SwipeStroke = {
        pointerId: number
        tpl: GDObject
        first: { x: number; y: number }
        last: { x: number; y: number }
        started: boolean
        visited: Set<string>
        capWarned: boolean
        count: number
    }
    type MarqueeStroke = {
        pointerId: number
        x0: number
        y0: number
        px0: number
        py0: number
        started: boolean
        BaseSelection: Map<string, any>
    }
    let swipeStroke: SwipeStroke | null = null
    let marqueeStroke: MarqueeStroke | null = null
    let marqueeBox: { x: number; y: number; w: number; h: number } | null = null
    let swipeJustDrew = false
    const swipePointers = new Set<number>()
    const SWIPE_MAX_PER_STROKE = 400
    const MULTI_MAX = 300

    // ---- multi-selection state (mirrors editorNode.multiSelected for the template) ----
    let multiCount = 0
    let hasSelection = false
    let pendingUpdateCount = 0
    let rev = 0 // bumped when colours change so the Colors tab redraws
    const syncMulti = () => {
        const n = pixiApp?.editorNode
        multiCount = n ? n.multiCount() : 0
        hasSelection = multiCount > 0 || !!n?.selectedObjectNode
        pendingUpdateCount = n ? n.pendingUpdates.size : 0
    }
    const bump = () => {
        rev++
        syncMulti()
    }

    const swipeActive = () =>
        swipeOn &&
        swipeAllowed &&
        $canEdit &&
        currentMenu == EditorMenu.Build &&
        selId > 0 &&
        !!pixiApp?.editorNode

    const marqueeActive = () =>
        swipeOn &&
        swipeAllowed &&
        $canEdit &&
        !!pixiApp?.editorNode &&
        (currentMenu == EditorMenu.Delete || currentMenu == EditorMenu.Edit || selId === 0)

    $: marqueeMode =
        swipeOn && swipeAllowed && (currentMenu == EditorMenu.Delete || currentMenu == EditorMenu.Edit || selId === 0)

    const swipeTemplate = (): GDObject | null => {
        const n = pixiApp?.editorNode
        if (!n || n.selectedObjectId <= 0) return null
        if (n.objectPreview && n.objectPreview.id == n.selectedObjectId) return n.objectPreview.clone()
        const Template = new GDObject(
            n.selectedObjectId, 0, 0, 0, false, 1.0, 50,
            new GdColor("ffffff", false, 1.0),
            new GdColor("ffffff", false, 1.0)
        )
        Template.trig = NewObjectTrigValues(n.selectedObjectId)
        return Template
    }

    const swipeCellAt = (e: PointerEvent) => {
        const w = pixiApp.editorNode.toWorld(vec(e.pageX, e.pageY), pixiApp.canvasSize())
        return { x: Math.floor(w.x / 30), y: Math.floor(w.y / 30) }
    }

    // all grid cells from a (excluded) to b (included)
    const swipeCellsBetween = (a: { x: number; y: number }, b: { x: number; y: number }) => {
        const out: { x: number; y: number }[] = []
        let x = a.x
        let y = a.y
        const dx = Math.abs(b.x - x)
        const dy = Math.abs(b.y - y)
        const sx = x < b.x ? 1 : -1
        const sy = y < b.y ? 1 : -1
        let err = dx - dy
        while ((x !== b.x || y !== b.y) && out.length < 200) {
            const e2 = 2 * err
            if (e2 > -dy) {
                err -= dy
                x += sx
            }
            if (e2 < dx) {
                err += dx
                y += sy
            }
            out.push({ x, y })
        }
        return out
    }

    const swipeObjectAt = (s: SwipeStroke, cell: { x: number; y: number }) => {
        const o = s.tpl.clone()
        const st = getObjSettings(o.id)
        const off = vec(st.offset_x ?? 0, st.offset_y ?? 0).rotated(-(o.rotation * Math.PI) / 180)
        o.x = cell.x * 30 + 15 + off.x
        o.y = cell.y * 30 + 15 + off.y
        return o
    }

    // stage the object on a cell: instant, local only (the yellow boxes are drawn once per pointer move)
    const swipeEnqueue = (s: SwipeStroke, cell: { x: number; y: number }) => {
        if (s.count >= SWIPE_MAX_PER_STROKE) return
        const key = `${cell.x},${cell.y}`
        if (s.visited.has(key)) return
        s.visited.add(key)
        const { width, height } = levelCells()
        if (cell.x < 0 || cell.y < 0 || cell.x >= width || cell.y >= height) return
        const n = pixiApp.editorNode
        if (n.pendingObjects.length >= n.maxPending) {
            if (!s.capWarned) {
                s.capWarned = true
                toast.push(
                    `Staging is full (${n.maxPending + 1}). Press Place to send them first.`,
                    toastErrorTheme
                )
            }
            return
        }
        n.stagePendingObject(swipeObjectAt(s, cell), false)
        s.count++
    }

    // returns true when swipe took over the pointer (so the map must not start a camera drag)
    // Free Move: hold the preview object and drag it off-grid (pixel positions), without panning the camera
    let freeDrag: { grab: ReturnType<typeof vec>; moved: boolean } | null = null
    const startFreeDrag = (e: PointerEvent): boolean => {
        const prev = pixiApp.editorNode.objectPreview
        if (!freeMoving || !prev || e.pointerType === undefined) return false
        const w = pixiApp.editorNode.toWorld(vec(e.pageX, e.pageY), pixiApp.canvasSize())
        if (Math.hypot(w.x - prev.x, w.y - prev.y) > 30) return false
        freeDrag = { grab: vec(prev.x - w.x, prev.y - w.y), moved: false }
        pixiApp.dragging = null
        return true
    }
    const moveFreeDrag = (e: PointerEvent) => {
        const prev = pixiApp.editorNode.objectPreview
        if (!freeDrag || !prev) return
        const w = pixiApp.editorNode.toWorld(vec(e.pageX, e.pageY), pixiApp.canvasSize())
        prev.x = Math.round(w.x + freeDrag.grab.x)
        prev.y = Math.round(w.y + freeDrag.grab.y)
        freeDrag.moved = true
        if (snapOn) pixiApp.editorNode.showSnapGhost(Math.floor(prev.x / 30) * 30 + 15, Math.floor(prev.y / 30) * 30 + 15)
        lastPreviewCell = { x: Math.floor(prev.x / 30), y: Math.floor(prev.y / 30) }
        pixiApp.editorNode.updateObjectPreview()
    }
    const endFreeDrag = (): boolean => {
        const d = freeDrag
        freeDrag = null
        const prev = pixiApp.editorNode.objectPreview
        pixiApp.editorNode.hideSnapGhost()
        if (d && d.moved && snapOn && prev) {
            prev.x = Math.floor(prev.x / 30) * 30 + 15
            prev.y = Math.floor(prev.y / 30) * 30 + 15
            lastPreviewCell = { x: Math.floor(prev.x / 30), y: Math.floor(prev.y / 30) }
            pixiApp.editorNode.updateObjectPreview()
        }
        return !!d && d.moved
    }

    const swipeDown = (e: PointerEvent): boolean => {
        const paint = swipeActive()
        const marq = !paint && marqueeActive()
        if (!paint && !marq) return false
        swipePointers.add(e.pointerId)
        if (swipePointers.size > 1) {
            swipeStroke = null // second finger = pinch zoom, not a stroke
            marqueeStroke = null
            marqueeBox = null
            return true
        }
        pixiApp.dragging = null
        try {
            ;if (e.currentTarget instanceof HTMLElement) e.currentTarget.setPointerCapture(e.pointerId)
        } catch {}
        if (marq) {
            marqueeStroke = {
                pointerId: e.pointerId,
                x0: e.clientX,
                y0: e.clientY,
                px0: e.pageX,
                py0: e.pageY,
                started: false,
                BaseSelection: new Map(pixiApp.editorNode.multiSelected),
            }
            return true
        }
        const tpl = swipeTemplate()
        if (!tpl) return true
        const cell = swipeCellAt(e)
        swipeStroke = {
            pointerId: e.pointerId,
            tpl,
            first: cell,
            last: cell,
            started: false,
            visited: new Set(),
            capWarned: false,
            count: 0,
        }
        return true
    }

    const swipeMove = (e: PointerEvent) => {
        const m = marqueeStroke
        if (m && e.pointerId === m.pointerId && swipePointers.size <= 1) {
            if (!m.started && Math.hypot(e.clientX - m.x0, e.clientY - m.y0) < 8) return
            const n = pixiApp.editorNode
            const a = n.toWorld(vec(m.px0, m.py0), pixiApp.canvasSize())
            const b = n.toWorld(vec(e.pageX, e.pageY), pixiApp.canvasSize())
            m.started = true
            marqueeBox = { x: Math.min(m.x0, e.clientX), y: Math.min(m.y0, e.clientY), w: Math.abs(e.clientX - m.x0), h: Math.abs(e.clientY - m.y0) }
            n.multiSelected.clear()
            for (const [BaseKey, BaseEntry] of m.BaseSelection) n.multiSelected.set(BaseKey, BaseEntry)
            n.selectRect(a, b, MULTI_MAX, true)
            syncMulti()
            return
        }
        const s = swipeStroke
        if (!s || e.pointerId !== s.pointerId || swipePointers.size > 1) return
        const cell = swipeCellAt(e)
        if (cell.x === s.last.x && cell.y === s.last.y) return
        const n = pixiApp.editorNode
        if (!s.started) {
            // a tap (no movement) still just moves the preview; the stroke only starts once the finger leaves its cell.
            // A preview already waiting joins the staged objects first, so nothing is placed twice.
            s.started = true
            if (n.objectPreview) {
                if (n.objectPreview.id === n.selectedObjectId && n.pendingObjects.length < n.maxPending)
                    n.stagePendingObject(n.objectPreview, false)
                n.removePreview()
                lastPreviewCell = null
            }
            swipeEnqueue(s, s.first)
        }
        for (const c of swipeCellsBetween(s.last, cell)) swipeEnqueue(s, c)
        s.last = cell
        n.redrawPendingBoxes()
        pendingObjectCount = n.pendingObjects.length
    }

    const swipeEnd = (e: PointerEvent, cancelled = false) => {
        swipePointers.delete(e.pointerId)
        const m = marqueeStroke
        if (m && e.pointerId === m.pointerId) {
            marqueeStroke = null
            marqueeBox = null
            const n = pixiApp?.editorNode
            if (n && !cancelled) {
                if (m.started) {
                    // the map objects also get a "pointerup" from this same gesture: ignore it
                    n.suppressSelectUntil = performance.now() + 400
                    swipeJustDrew = true
                    syncMulti()
                } else if (currentMenu != EditorMenu.Delete) {
                    // a plain tap on the empty map clears the selection
                    n.clearMulti()
                    syncMulti()
                    swipeJustDrew = true
                }
            }
            return
        }
        const s = swipeStroke
        if (s && e.pointerId === s.pointerId) {
            swipeJustDrew = s.started && !cancelled
            swipeStroke = null
        }
    }

    // drop everything that is selected: the multi-selection, the single selected object, and (swipe players)
    // the chosen object, so a tap/drag on the map does not place anything
    // top bar buttons of the GD editor: grid lines on/off, hide the editor UI
    const toggleGridLines = () => {
        $settings_writable.showGrid.enabled = !$settings_writable.showGrid.enabled
        settings.showGrid.enabled = $settings_writable.showGrid.enabled
        pixiApp?.editorNode?.toggleGrid()
        saveSettings()
    }
    // phones: full screen button (hides the browser bars). Not shown where the browser cannot do it (iPhone Safari).
    const fsEl = (): any => document.documentElement as any
    const canFullscreen = typeof document !== "undefined" && !!(document.fullscreenEnabled || (document as any).webkitFullscreenEnabled)
    let isFullscreen = false
    const syncFullscreen = () => (isFullscreen = !!(document.fullscreenElement || (document as any).webkitFullscreenElement))
    const toggleFullscreen = () => {
        const d = document as any
        if (isFullscreen) (d.exitFullscreen || d.webkitExitFullscreen)?.call(d)
        else (fsEl().requestFullscreen || fsEl().webkitRequestFullscreen)?.call(fsEl())
    }
    // swipe / rotate / free move / snap menu (bottom right, like the reference editor swipe button)
    let freeMove = false
    let snapOn = false
    $: freeMoving = freeMove
    const SetPreviewRotation = (Degrees: number) => {
        const Current = RotateTarget()
        if (!Current) return
        const NewRotation = ((Math.round(Degrees) % 360) + 360) % 360
        if (Current.IsPreview) {
            Current.Target.rotation = NewRotation
            pixiApp.editorNode.updateObjectPreview()
            rev++
            return
        }
        ApplyShapeChange("rotate", 0, false, (SelectedObject: any) => {
            SelectedObject.rotation = NewRotation
        })
    }
    const BeginKnobDrag = (PointerEvent_: PointerEvent) => {
        ;(PointerEvent_.currentTarget as HTMLElement).setPointerCapture(PointerEvent_.pointerId)
        RotateKnobHeld = true
        PointerEvent_.stopPropagation()
        PointerEvent_.preventDefault()
    }
    const MoveKnobDrag = (PointerEvent_: PointerEvent) => {
        if (!RotateKnobHeld) return
        let Degrees = (Math.atan2(PointerEvent_.clientY - RotateGizmoCentre.Y, PointerEvent_.clientX - RotateGizmoCentre.X) * 180) / Math.PI
        SetPreviewRotation(Degrees)
        PointerEvent_.stopPropagation()
    }
    const EndKnobDrag = () => {
        RotateKnobHeld = false
    }
    const PreviewCanTurnFreely = () => !!RotateTarget()
    const rotateTap = () => {
        RotateGizmoOn = !RotateGizmoOn
        rev++
    }
    $: uiHidden = !!$settings_writable.hideUi?.enabled
    $: if (typeof document !== "undefined") document.body.classList.toggle("ui_hidden", uiHidden)
	// Object Info: a click on a line copies its value only (the label in <b> is left out)
	const CopyInfo = (event: MouseEvent) => {
		const Line = (event.target as HTMLElement).closest<HTMLElement>("[data-copy], .info_line")
		if (!Line) return
		let Value = Line.dataset.copy
		if (Value === undefined) {
			const Clone = Line.cloneNode(true) as HTMLElement
			Clone.querySelectorAll("b").forEach((Label) => Label.remove())
			Value = (Clone.textContent ?? "").replace(/\s+/g, " ").trim()
		}
		navigator.clipboard?.writeText(Value).then(() => {
			Line.classList.add("copied")
			setTimeout(() => Line.classList.remove("copied"), 500)
		}).catch(() => toast.push("Could not copy", toastErrorTheme))
	}
    const deselectAll = () => {
        const n = pixiApp?.editorNode
        if (!n) return
        n.DiscardPendingUpdates()
        n.clearMulti()
        n.deselectObject()
        if (n.pendingObjects.length && !placeButtonDisabled) cancelPending()
        if (currentMenu !== EditorMenu.Delete) setSelectedObject(0)
        syncMulti()
    }

    // no popup notices here: the button lighting up is the feedback
    const toggleSwipe = () => {
        if (!swipeAllowed) return
        swipeOn = !swipeOn
    }

    // ---------- colours: edit the preview, or the whole multi-selection at once ----------
    const colorSource = (): GDObject | null => {
        const n = pixiApp?.editorNode
        if (!n) return null
        if (n.multiCount() > 0) return n.multiList()[0]?.node.obj ?? null
        if (n.selectedObjectNode && !n.objectPreview) return n.selectedObjectNode.obj
        return n.objectPreview ?? n.pendingObjects[n.pendingObjects.length - 1] ?? null
    }
    const applyPendingEdit = (cb: (o: GDObject) => void): boolean => {
        const n = pixiApp?.editorNode
        if (!n || !n.pendingObjects.length) return false
        n.pendingObjects.forEach((PendingObject, Index) => {
            cb(PendingObject)
            const PendingNode = n.pendingObjectNodes[Index]
            PendingNode.update(PendingObject)
            PendingNode.mainSprite().tint = 0x00ff00
            PendingNode.detailSprite().tint = 0x00ff00
        })
        n.redrawPendingBoxes()
        return true
    }
    const applyColorEdit = (fn: (o: GDObject) => void) => {
        const n = pixiApp?.editorNode
        if (!n) return
        if (n.hasSelection()) {
            if (swipeAllowed) n.recolorSelection(fn)
        } else if (n.objectPreview) {
            fn(n.objectPreview)
            n.updateObjectPreview()
        } else applyPendingEdit(fn)
        bump()
    }
    // ---- HSV colour picker (ported from the reference editor) ----
    const hexToHsv = (hex: string): [number, number, number] => {
        const r = parseInt(hex.slice(0, 2), 16) / 255
        const g = parseInt(hex.slice(2, 4), 16) / 255
        const b = parseInt(hex.slice(4, 6), 16) / 255
        const max = Math.max(r, g, b)
        const min = Math.min(r, g, b)
        const d = max - min
        let h = 0
        if (d) {
            if (max === r) h = ((g - b) / d) % 6
            else if (max === g) h = (b - r) / d + 2
            else h = (r - g) / d + 4
            h *= 60
            if (h < 0) h += 360
        }
        return [h, max ? d / max : 0, max]
    }
    const hsvToHex = (h: number, s: number, v: number): string => {
        const c = v * s
        const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
        const m = v - c
        const [r, g, b] =
            h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]
        return [r, g, b]
            .map((u) => Math.round((u + m) * 255).toString(16).padStart(2, "0"))
            .join("")
    }
    const channelOf = (o: GDObject | null | undefined, Which: ColorChannel) => (o ? (Which === ColorChannel.Main ? o.mainChannel : o.detailChannel) : 0)
    const setHex = (hex: string) => {
        if (!/^[0-9a-f]{6}$/i.test(hex)) return
        hex = hex.toLowerCase()
        // an object on a colour channel is painted by it: the bars change the channel
        const Channel = channelOf(colorSource(), currentChannel)
        if (Channel > 0 && Channel < 1000) {
            ShareChannelColour(Channel, hex)
            applyColorEdit(() => {})
            return
        }
        applyColorEdit((o) => {
            const c = channelColor(o, currentChannel)
            if (c.blending && hex == "000000") return // blending + black = invisible (the server refuses it)
            c.hex = hex
        })
    }
    const setHsv = (i: number, v: number) => {
        const src = colorSource()
        if (!src) return
        const hsv = hexToHsv(channelColor(src, currentChannel).hex)
        hsv[i] = v
        setHex(hsvToHex(hsv[0], hsv[1], hsv[2]))
    }

    // ---- the reference editor colour wheel state ----
    let wH = 0, wS = 0, wV = 1
    let wheelMode: "hue" | "sv" | null = null
    $: if (!wheelMode && colorObj) {
        const [h, sat, val] = hexToHsv(channelColor(colorObj, currentChannel).hex)
        if (val > 0 && sat > 0) wH = h
        wS = sat
        wV = val
    }
    const wheelPoint = (e: PointerEvent) => {
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
        return { dx: (e.clientX - r.left) / r.width - 0.5, dy: (e.clientY - r.top) / r.height - 0.5 }
    }
    const wheelApply = (e: PointerEvent) => {
        const { dx, dy } = wheelPoint(e)
        if (wheelMode === "hue") {
            wH = (((180 - (Math.atan2(dy, dx) * 180) / Math.PI) % 360) + 360) % 360
        } else {
            const k = 0.366 // disc radius as a fraction of the wheel
            let x = dx / k, y = dy / k
            const l = Math.hypot(x, y)
            if (l > 1) { x /= l; y /= l }
            wS = (x + 1) / 2
            wV = 1 - (y + 1) / 2
        }
        setHex(hsvToHex(wH, wS, wV))
    }
    const wheelDown = (e: PointerEvent) => {
        if (!colorTintable || !colorObj) return
        const { dx, dy } = wheelPoint(e)
        wheelMode = Math.hypot(dx, dy) > 0.4 ? "hue" : "sv"
        ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
        wheelApply(e)
    }
    const wheelMove = (e: PointerEvent) => { if (wheelMode) wheelApply(e) }
    const wheelUp = () => { wheelMode = null }

    const channelColor = (o: GDObject, ch: ColorChannel) =>
        ch === ColorChannel.Main ? o.mainColor : o.detailColor

    // everything the Colors tab shows is computed here (re-run when rev / selection / menu change)
    let colorObj: GDObject | null = null
    let colorTintable = false
    const ORB_OBJECT_IDS = [36, 84, 141, 1022, 1330, 1333, 1704, 1751, 3004, 3027, 1594, 2902]
    const PORTAL_OBJECT_IDS = [12, 13, 47, 111, 745, 1331, 660, 1933]
    let flagPopup: "" | "portal" | "orb" = ""
    let groupPopupOpen = false
    let objectOptionsOpen = false
    let editMenuOpen = false
    let baseColorOpen = false
    $: ToolActive = hasSelection || !!colorObj || pendingObjectCount > 0
    $: FullToolActive = ToolActive && (swipeAllowed || !hasSelection)
    $: ActiveObjectId = colorObj?.id ?? 0
    $: ActiveIsOrb = ORB_OBJECT_IDS.includes(ActiveObjectId)
    $: ActiveIsPortal = PORTAL_OBJECT_IDS.includes(ActiveObjectId)
    $: ActiveIsTrigger = OBJECT_SETTINGS.find((x) => x.id === ActiveObjectId)?.category === "triggers" || [29, 30, 31, 900].includes(ActiveObjectId)
    let TriggerTarget: GDObject | null = null
    $: {
        rev, selId, multiCount, pendingObjectCount, triggerOpen, startPosOpen
        TriggerTarget = pixiApp?.editorNode?.objectPreview ?? colorObj
    }
    const ChangeTrigger = (Detail: { mode: number; speed: number; trig: string }) =>
        applyEdit((o) => {
            o.startMode = Detail.mode
            o.startSpeed = Detail.speed
            o.trig = Detail.trig
        }, true)
    const EditObjectClick = () => {
        if (!ToolActive) return
        if (ActiveIsPortal) flagPopup = "portal"
        else if (!ActiveIsTrigger) editMenuOpen = true
        else {
            if (ActiveObjectId === 31) startPosOpen = true
            else triggerOpen = true
        }
    }
    $: ChannelColours = Object.fromEntries(
        ($levelSettings.channels || "").split(",").filter(Boolean).map((Entry) => {
            const [Channel, Hex] = Entry.split(":")
            return [+Channel, Hex]
        })
    ) as Record<number, string>
    $: {
        SetChannelTable(ChannelColours)
        RetintChannelObjects(ChannelColours)
    }
    const RetintChannelObjects = (_Table: Record<number, string>) => {
        const World = pixiApp?.editorNode?.world
        if (!World) return
        for (const ChunkItem of World.children as any[]) {
            for (const Child of ChunkItem.children) {
                if (Child?.obj && (Child.obj.mainChannel > 0 || Child.obj.detailChannel > 0)) resetObjectColors(Child)
            }
        }
    }
    const SaveChannelColour = async (Channel: number, Hex: string) => {
        const Next = { ...ChannelColours, [Channel]: Hex }
        const Text = Object.entries(Next).map(([Key, Value]) => `${Key}:${Value}`).join(",")
        try {
            await api("admin", { action: "set", key: "levelChannels", value: Text })
            await refreshState()
        } catch (err: any) {
            toast.push(`Failed! (${err?.message ?? "error"})`, toastErrorTheme)
        }
    }
    // channel colours are shared: show the new one at once, then let the server keep it
    let ChannelSave: Promise<any> = Promise.resolve()
    const ShareChannelColour = (Channel: number, Hex: string) => {
        levelSettings.update((Level) => ({ ...Level, channels: Object.entries({ ...ChannelColours, [Channel]: Hex }).map(([Key, Value]) => `${Key}:${Value}`).join(",") }))
        clearTimeout(ChannelTimers[Channel])
        ChannelTimers[Channel] = setTimeout(() => {
            ChannelSave = ChannelSave.then(() => api("channel", { channel: Channel, hex: Hex })).catch((err: any) => {
                toast.push(`Failed! (${err?.message ?? "error"})`, toastErrorTheme)
                return refreshState()
            })
        }, 500)
    }
    const ChannelTimers: Record<number, any> = {}
    // Split: a text object becomes one text object per letter, at the places the letters were
    const SplitText = () => {
        const n = pixiApp?.editorNode
        const Source = colorObj
        if (!n || !Source || Source.id !== 914 || Source.text.length < 2) return
        if (n.hasSelection()) return void toast.push("Split works on an object that is not placed yet", toastErrorTheme)
        const Letters = [...Source.text]
        if (n.pendingObjects.length + Letters.length > n.maxPending + 1) return void toast.push(`You can stage up to ${n.maxPending + 1} objects per placement`, toastErrorTheme)
        const Ruler = document.createElement("canvas").getContext("2d")!
        Ruler.font = "96px Pusab"
        const Kerning = Source.TriggerValue(0, 0) * 4
        const Widths = Letters.map((Letter) => Ruler.measureText(Letter).width + Kerning)
        let Left = -Widths.reduce((Sum, Width) => Sum + Width, 0) / 2
        const Angle = (-Source.rotation * Math.PI) / 180
        const Copies = Letters.map((Letter, Index) => {
            const Along = ((Left + Widths[Index] / 2) / 4) * Source.scale * Source.scaleX
            Left += Widths[Index]
            const Copy = Source.clone()
            Copy.text = Letter
            Copy.x = Math.round((Source.x + Math.cos(Angle) * Along) * 100) / 100
            Copy.y = Math.round((Source.y + Math.sin(Angle) * Along) * 100) / 100
            return Copy
        }).filter((Copy) => Copy.text.trim())
        const WasPreview = !!n.objectPreview
        if (WasPreview) n.removePreview()
        else while (n.pendingObjects.length && n.undoPending()) {}
        lastPreviewCell = null
        for (const Copy of Copies) n.stagePendingObject(Copy, false, true)
        n.redrawPendingBoxes()
        pendingObjectCount = n.pendingObjects.length
        editMenuOpen = false
        bump()
    }
    const nextFreeChannel = () => {
        const Used = new Set<number>()
        const World = pixiApp?.editorNode?.world
        if (World) for (const ChunkItem of World.children as any[]) for (const Child of ChunkItem.children) {
            if (Child?.obj?.mainChannel) Used.add(Child.obj.mainChannel)
            if (Child?.obj?.detailChannel) Used.add(Child.obj.detailChannel)
        }
        let Target = 1
        while (Target < 999 && Used.has(Target)) Target++
        return Target
    }
    const GoToObjectLayer = () => {
        if (colorObj) setViewLayer(colorObj.editorLayer || 0)
    }
    $: {
        rev, multiCount, currentMenu, currentEditTab, selId, $appReady, pendingObjectCount
        const n = pixiApp?.editorNode
        colorObj = colorSource()
        colorTintable = !n
            ? false
            : n.multiCount() > 0
              ? n.multiList().some((m) => getObjSettings(m.node.obj.id).tintable)
              : !!colorObj && !!getObjSettings(colorObj.id).tintable
        if (hasSelection && !swipeAllowed) colorTintable = false
    }

    // ---------- Place: staged objects + recolours, in requests of 100 ----------
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
    const withRetry = async (fn: () => Promise<any>, tries = 4): Promise<any> => {
        for (let i = 0; ; i++) {
            try {
                return await fn()
            } catch (e: any) {
                if (i < tries && /slow down/i.test(String(e?.message ?? e))) {
                    await sleep(2500)
                    continue
                }
                throw e
            }
        }
    }

    const ComputeFreeOnly = (_Rev: number = 0, _Updates: number = 0, _Objects: number = 0) => {
        const n = pixiApp?.editorNode
        if (!n || !n.pendingUpdates.size || n.pendingObjects.length || n.objectPreview) return false
        return [...n.pendingUpdates.values()].every((u) => u.free === true)
    }
    $: FreeOnlyPending = ComputeFreeOnly(rev, pendingUpdateCount, pendingObjectCount)

    const PressPlace = () => {
        RotateGizmoOn = false
        doPlace()
    }
    const doPlace = async () => {
        const n = pixiApp?.editorNode
        if (!n || (placeTimeLeft > 0 && !ComputeFreeOnly()) || placeButtonDisabled) return
        RotateGizmoOn = false

        let updates = n.takePendingUpdates()
        const OnCooldown = placeTimerMax > 0
        if (OnCooldown && (n.pendingObjects.length || n.objectPreview)) updates = []
        if (OnCooldown) updates = updates.slice(0, PLACE_BATCH)
        if (OnCooldown && updates.some((u) => !u.free)) {
            const Accepted = await toast.ask("This edit uses your place turn, so you will have to wait before you can place again. Continue?")
            if (!Accepted) return
        }
        if (!n.pendingObjects.length && !n.objectPreview && !updates.length) return
        if (n.pendingObjects.length + (n.objectPreview ? 1 : 0) > n.maxPending + 1) {
            toast.push(`You can place at most ${n.maxPending + 1} blocks at once.`, toastErrorTheme)
            return
        }

        // the preview joins the staged list: every request is built from the same list, in order
        if (n.objectPreview) {
            n.stagePendingObject(n.objectPreview, true, true)
            n.removePreview()
            lastPreviewCell = null
        }

        placeButtonDisabled = true
        try {
            const objs = n.pendingObjects.map((o) => o.clone())
            for (let i = 0; i < objs.length; i += PLACE_BATCH) {
                const slice = objs.slice(i, i + PLACE_BATCH)
                await withRetry(() => addObjectsToLevel(slice))
                // accepted: the real objects were added in the same tick, so nothing blinks
                n.shiftPendingObjects(slice.length)
                pendingObjectCount = n.pendingObjects.length
            }
            for (let i = 0; i < updates.length; i += PLACE_BATCH) {
                const slice = updates.slice(i, i + PLACE_BATCH)
                await withRetry(() =>
                    updateObjectsInLevel(
                        slice.map((u) => ({
                            objId: u.key,
                            chunkId: u.chunk,
                            text: u.obj.toDatabaseString(),
                            transform: u.transform === true && u.props !== true,
                            props: u.props === true,
                        }))
                    )
                )
                n.dropPendingUpdates(slice)
            }
            if (updates.length) {
                n.clearMulti()
                n.deselectObject()
            }
            // a text floats up from where the objects were placed ("Placed by <name>")
            if (objs.length) floatAction("Placed", objs)
            if (updates.length)
                floatAction(updates.some((u) => u.transform) ? "Edited" : "Recolored", updates.map((u) => u.obj), objs.length ? 30 : 0)
        } catch (err: any) {
            console.error(err)
            toast.push(`Failed to place blocks! (${err?.message ?? err})`, toastErrorTheme)
            // staged blocks stay visible so the player can retry
        } finally {
            placeButtonDisabled = false
            RotateGizmoOn = false
            pendingObjectCount = n.pendingObjects.length
            syncMulti()
        }
    }

    // throw away every staged (not yet placed) block
    const cancelPending = () => {
        const n = pixiApp?.editorNode
        if (!n || placeButtonDisabled) return
        n.clearPendingObjects()
        n.removePreview()
        lastPreviewCell = null
        pendingObjectCount = 0
        syncMulti()
    }

    // Duplicate (from the reference editor): stamps a copy of the object you are holding on its cell and moves
    // the preview one block to the right so you can keep stamping. Nothing is sent until Place.
    // ---- copy / paste of values (GD edit buttons) ----
    let clip: GDObject | null = null
    let ValuesCopied = false
    const copyValues = () => { const o = colorSource(); if (o) { clip = o.clone(); ValuesCopied = true } }
    let clipGroup: GDObject[] = []
    let ObjectCopied = false
    const copyObj = () => {
        const n = pixiApp?.editorNode
        const targets = n?.selectionTargets() ?? []
        if (targets.length) {
            clipGroup = targets.map((t) => t.node.obj.clone())
            clip = clipGroup[0].clone()
            ObjectCopied = true
            return
        }
        copyValues()
        clipGroup = clip ? [clip.clone()] : []
        ObjectCopied = clipGroup.length > 0
    }
    const pasteGroup = (AtOriginal = false) => {
        const n = pixiApp?.editorNode
        if (!n || !clipGroup.length || placeButtonDisabled) return
        if (n.pendingObjects.length + clipGroup.length > n.maxPending + 1) {
            toast.push(`You can stage up to ${n.maxPending + 1} objects per placement`, toastErrorTheme)
            return
        }
        const minX = Math.min(...clipGroup.map((o) => o.x))
        const minY = Math.min(...clipGroup.map((o) => o.y))
        const maxX = Math.max(...clipGroup.map((o) => o.x))
        const maxY = Math.max(...clipGroup.map((o) => o.y))
        const centre = n.toWorld(vec(window.innerWidth / 2, window.innerHeight / 2), pixiApp.canvasSize())
        const dx = AtOriginal ? 0 : Math.round((centre.x - (minX + maxX) / 2) / 30) * 30
        const dy = AtOriginal ? 0 : Math.round((centre.y - (minY + maxY) / 2) / 30) * 30
        n.removePreview()
        lastPreviewCell = null
        for (const source of clipGroup) {
            const copy = source.clone()
            copy.x += dx
            copy.y += dy
            n.stagePendingObject(copy, false, true)
        }
        n.redrawPendingBoxes()
        pendingObjectCount = n.pendingObjects.length
        bump()
    }
    const pasteObj = () => {
        if (clipGroup.length > 1) {
            pasteGroup()
            return
        }
        if (!clip) return
        setSelectedObject(clip.id)
        const o = pixiApp?.editorNode?.objectPreview
        if (o) { pasteState(); pasteColor() }
    }
    const pasteColor = () => {
        if (!clip) return
        const c = clip
        applyColorEdit((o) => {
            if (!getObjSettings(o.id).tintable) return
            o.mainColor = new GdColor(c.mainColor.hex, c.mainColor.blending, c.mainColor.opacity)
            o.detailColor = new GdColor(c.detailColor.hex, c.detailColor.blending, c.detailColor.opacity)
        })
    }
    const pasteState = () => {
        if (!clip) return
        const c = clip
        applyEdit((o) => { o.rotation = c.rotation; o.flip = c.flip; o.scale = c.scale })
    }

    // ---- colour / HSV panels (the RGB / HSV button toggles between them, like GD) ----
    let colorPanel: "off" | "col" | "hsv" = "off"
    // the button shows the mode a press switches to; an object that cannot be recoloured only offers HSV
    $: colorIcon = colorPanel === "col" ? "hsv" : "rgb"
    const colorBtnClick = () => {
        if (selId === 0 && multiCount === 0 && !colorObj) return
        colorPanel = colorIcon === "hsv" ? "hsv" : "col"
        resetHsv()
    }
    $: if (selId === 0 && multiCount === 0 && !colorObj) colorPanel = "off"
    let hsvBases = new WeakMap<GDObject, [string, string]>()
    let hH = 0, hS = 1, hV = 1
    const resetHsv = () => { hsvBases = new WeakMap(); hH = 0; hS = 1; hV = 1 }
    const applyHsv = () => {
        applyColorEdit((o) => {
            if (!hsvBases.has(o)) hsvBases.set(o, [o.mainColor.hex, o.detailColor.hex])
            const [m, d] = hsvBases.get(o)!
            const f = (hex: string) => {
                const [h, sat, val] = hexToHsv(hex)
                return hsvToHex((h + hH + 360) % 360, Math.min(1, sat * hS), Math.min(1, val * hV))
            }
            if (!(o.mainColor.blending && f(m) === "000000")) o.mainColor.hex = f(m)
            if (!(o.detailColor.blending && f(d) === "000000")) o.detailColor.hex = f(d)
        })
    }
    const hsvReset = () => {
        const old = hsvBases
        hH = 0; hS = 1; hV = 1
        applyColorEdit((o) => { const b = old.get(o); if (b) { o.mainColor.hex = b[0]; o.detailColor.hex = b[1] } })
        resetHsv()
    }
    // drag helper: calls cb(x, y) in 0..1 (y = 1 at the top) while the pointer is down on the node
    const track = (node: HTMLElement, cb: (x: number, y: number) => void) => {
        let on = false
        const f = (e: PointerEvent) => {
            const r = node.getBoundingClientRect()
            cb(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height)))
        }
        const down = (e: PointerEvent) => { on = true; node.setPointerCapture(e.pointerId); e.stopPropagation(); f(e) }
        const move = (e: PointerEvent) => { if (on) f(e) }
        const up = () => { on = false }
        node.addEventListener("pointerdown", down)
        node.addEventListener("pointermove", move)
        node.addEventListener("pointerup", up)
        node.addEventListener("pointercancel", up)
        return { update(n: (x: number, y: number) => void) { cb = n }, destroy() { node.removeEventListener("pointerdown", down); node.removeEventListener("pointermove", move); node.removeEventListener("pointerup", up); node.removeEventListener("pointercancel", up) } }
    }
    const setOpacityPct = (v: number) => applyColorEdit((o) => { channelColor(o, currentChannel).opacity = Math.round(v * 100) / 100 })
    $: curOpacity = colorObj ? channelColor(colorObj, currentChannel).opacity : 1
    $: curHex = colorObj ? ChannelColours[channelOf(colorObj, currentChannel)] ?? channelColor(colorObj, currentChannel).hex : "ffffff"

    const duplicateObject = () => {
        const n = pixiApp?.editorNode
        if (n?.hasSelection()) {
            copyObj()
            pasteGroup(true)
            return
        }
        const o = n?.objectPreview
        if (!n || !o || placeButtonDisabled) return
        if (n.pendingObjects.length >= n.maxPending) {
            toast.push(`You can stage up to ${n.maxPending + 1} objects per placement`, toastErrorTheme)
            return
        }
        n.stagePendingObject(o, true)
        o.x += 30
        n.updateObjectPreview()
        pendingObjectCount = n.pendingObjects.length
    }

    // Undo / Redo (from the GD Level Viewer editor): takes back / restores staged objects before Place
    const undoStaged = () => {
        const n = pixiApp?.editorNode
        if (!n) return
        if (n.undoPending()) pendingObjectCount = n.pendingObjects.length
        rev++
    }
    const redoStaged = () => {
        const n = pixiApp?.editorNode
        if (!n) return
        if (n.pendingObjects.length >= n.maxPending + 1) return
        if (n.redoPending()) pendingObjectCount = n.pendingObjects.length
        rev++
    }
    // arrow keys nudge the object you are holding: one block, or one pixel with Shift
    const nudgePreview = (dx: number, dy: number, fine: boolean) => {
        const n = pixiApp?.editorNode
        const o = n?.objectPreview
        if (!n || !o) return false
        const step = fine ? 1 : 30
        o.x += dx * step
        o.y += dy * step
        lastPreviewCell = { x: Math.floor(o.x / 30), y: Math.floor(o.y / 30) }
        n.updateObjectPreview()
        rev++
        return true
    }

    const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
    const nudgeKey = (e: KeyboardEvent): boolean => {
        const a = ARROWS[e.key]
        return !!a && nudgePreview(a[0], a[1], e.shiftKey)
    }

    // the trash button in the top corner is the only Delete action (like the real editor): it deletes the selection
    const trashTap = () => {
        const n = pixiApp?.editorNode
        if (!n || deleteTimeLeft > 0) return
        if (n.selectedObjectNode == null && n.multiCount() === 0) {
            if (currentMenu !== EditorMenu.Delete) switchMenu(EditorMenu.Delete)
            return
        }
        doDelete()
    }

    const doDelete = () => {
        const n = pixiApp?.editorNode
        if (!n || deleteTimeLeft != 0 || deleteButtonDisabled) return
        if (n.selectedObjectNode == null && n.multiCount() === 0) return
        deleteButtonDisabled = true
        const done = () => {
            deleteButtonDisabled = false
            syncMulti()
        }
        // objects vanish locally at once; one request tells the server
        n.deleteSelectedObject(done, done)
        syncMulti()
    }

    let menuIndex = 0
    function nextMenu(): EditorMenu {
        return [EditorMenu.Build, EditorMenu.Edit, EditorMenu.Delete][
            menuIndex++ % 3
        ]
    }

    // ---------- GD editor tool buttons (zoom, copy, deselect, view) ----------
    let viewPanelOpen = false
    const VIEW_TOGGLE_KEY = "editorViewToggles"
    type ViewToggleKey = "preview" | "hitbox" | "hideInvis" | "ldm" | "anims" | "particle" | "shader" | "ground" | "objInfo" | "grid" | "selectFilter" | "ignoreDamage" | "effectLines" | "durationLines" | "songLines" | "bpmLines" | "keyframeLines" | "traceIn" | "traceOut"
    const VIEW_TOGGLES: { key: ViewToggleKey; label: string; icon: string; works: boolean }[] = [
        { key: "preview", label: "Preview Mode", icon: "edit_previewModeBtn_001", works: true },
        { key: "hitbox", label: "Hitbox", icon: "edit_hitboxesBtn_001", works: true },
        { key: "ldm", label: "LDM", icon: "edit_LDMBtn_001", works: true },
        { key: "anims", label: "Anims", icon: "edit_animsBtn_001", works: false },
        { key: "particle", label: "Particle", icon: "edit_particlesBtn_001", works: true },
        { key: "shader", label: "Shader", icon: "edit_shadersBtn_001", works: false },
        { key: "ground", label: "Ground", icon: "edit_groundBtn_001", works: true },
        { key: "objInfo", label: "O.Info", icon: "edit_objInfoBtn_001", works: true },
        { key: "grid", label: "Grid", icon: "edit_gridBtn_001", works: true },
        { key: "selectFilter", label: "Select Filter", icon: "edit_selectFilterBtn_001", works: false },
        { key: "ignoreDamage", label: "Ignore Damage", icon: "edit_ignoreDamageBtn_001", works: true },
        { key: "effectLines", label: "Effect Lines", icon: "edit_effectLinesBtn_001", works: false },
        { key: "durationLines", label: "Dur Lines", icon: "edit_durationLinesBtn_001", works: false },
        { key: "songLines", label: "Song Lines", icon: "edit_songLinesBtn_001", works: false },
        { key: "bpmLines", label: "BPM Lines", icon: "edit_bpmLinesBtn_001", works: false },
        { key: "keyframeLines", label: "K.Frame Lines", icon: "edit_keyframeLinesBtn_001", works: false },
        { key: "traceIn", label: "Trace In", icon: "edit_traceInBtn_001", works: false },
        { key: "traceOut", label: "Trace Out", icon: "edit_traceOutBtn_001", works: false },
    ]
    const loadViewToggles = (): Record<string, boolean> => {
        const defaults: Record<string, boolean> = { ground: true, grid: true, objInfo: true, particle: true }
        try {
            return { ...defaults, ...JSON.parse(localStorage.getItem(VIEW_TOGGLE_KEY) ?? "{}") }
        } catch {
            return defaults
        }
    }
    let viewToggles: Record<string, boolean> = loadViewToggles()
    const VIEW_SETTING: Record<string, { Key: string; Inverted: boolean }> = {
        hitbox: { Key: "showHitboxes", Inverted: false },
        ldm: { Key: "hideDecoObjects", Inverted: false },
        ground: { Key: "hideGround", Inverted: true },
        objInfo: { Key: "showObjInfo", Inverted: false },
        grid: { Key: "showGrid", Inverted: false },
        ignoreDamage: { Key: "noclip", Inverted: false },
    }
    const ComputeViewState = (Key: string): boolean => {
        const Link = VIEW_SETTING[Key]
        if (!Link) return !!viewToggles[Key]
        return !!settings[Link.Key].enabled !== Link.Inverted
    }
    const ComputeViewStates = (_Settings: unknown, _Toggles: unknown) => Object.fromEntries(VIEW_TOGGLES.map((Toggle) => [Toggle.key, ComputeViewState(Toggle.key)]))
    $: ViewState = ComputeViewStates($settings_writable, viewToggles)
    $: EditorParticleSettings.enabled = !!viewToggles.particle
    const ShowComingSoon = () => {
        toast.push("Coming soon", {})
    }
    const toggleView = (key: ViewToggleKey) => {
        const Link = VIEW_SETTING[key]
        if (Link) {
            const Setting = settings[Link.Key]
            Setting.enabled = !Setting.enabled
            Setting.cb && Setting.cb()
            settings_writable.update((Current) => Current)
            saveSettings()
            return
        }
        viewToggles[key] = !viewToggles[key]
        viewToggles = viewToggles
        try {
            localStorage.setItem(VIEW_TOGGLE_KEY, JSON.stringify(viewToggles))
        } catch {}
    }
    $: if (pixiApp?.editorNode && $settings_writable) {
        const previewing = !!viewToggles.preview
        if (pixiApp.editorNode.gridGraph) pixiApp.editorNode.gridGraph.visible = !!settings.showGrid.enabled && !previewing
    }
    let viewMode = false // "View": hides the build menu so the whole level can be looked at
    $: if (typeof document !== "undefined") document.body.classList.toggle("viewing", viewMode)
    const toggleFreeMode = () => {
        settings.freeMode.enabled = !settings.freeMode.enabled
        settings_writable.update((s) => s)
        saveSettings()
    }

    const StepBuildTab = (Direction: number) => {
        const Node = pixiApp?.editorNode
        if (!Node || !tabList.length) return
        const Current = tabList.indexOf(currentObjectTab)
        const Next = tabList[(Current + Direction + tabList.length) % tabList.length]
        currentObjectTab = Next
        Node.currentObjectTab = Next
    }
    // "Zoom: 0.21" near the top while zooming, fading out shortly after the last change
    let zoomText = ""
    let zoomShown = false
    let zoomTimer: ReturnType<typeof setTimeout> | undefined
    const showZoom = () => {
        zoomText = `Zoom: ${pixiApp.editorNode.zoom().toFixed(2)}`
        zoomShown = true
        clearTimeout(zoomTimer)
        zoomTimer = setTimeout(() => (zoomShown = false), 900)
    }

    const zoomBy = (d: number) => {
        const n = pixiApp?.editorNode
        if (!n) return
        n.zoomLevel = Math.min(MIN_ZOOM, Math.max(MAX_ZOOM, n.zoomLevel + d))
        showZoom()
    }
</script>

<div class="zoom_text" class:shown={zoomShown} aria-hidden="true"><GDText font="white" text={zoomText} size={24} /></div>

<svelte:window on:keydown={(e) => { if (e.key === "Escape" && editPanelOpen) editPanelOpen = false }} on:fullscreenchange={syncFullscreen} on:webkitfullscreenchange={syncFullscreen}
    on:pointerup={(e) => {
        swipePointers.delete(e.pointerId)
        if (pixiApp) pixiApp.dragging = null
    }}
    on:pointercancel={(e) => {
        swipePointers.delete(e.pointerId)
    }}
    on:pointermove={(e) => {
        if (!pixiApp) return
        pixiApp.mousePos = vec(e.pageX, e.pageY)
        if (
            pixiApp.dragging &&
            !pixiApp.draggingThresholdReached &&
            pixiApp.mousePos.distTo(pixiApp.dragging.prevMouse) >=
                DRAGGING_THRESHOLD
        ) {
            pixiApp.draggingThresholdReached = true
            pixiApp.dragging.prevMouse = vec(e.pageX, e.pageY)
        }
    }}
    on:keydown={(e) => {
        // never steal keys while the player is typing (login, Admin panel fields...) or using Ctrl/Cmd shortcuts
        const t = e.target instanceof HTMLElement ? e.target : null
        if (
            t &&
            (t.isContentEditable ||
                ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))
        )
            return
        if ((e.ctrlKey || e.metaKey) && $canEdit && pixiApp?.editorNode) {
            const k = e.key.toLowerCase()
            if (k === "z" && !e.shiftKey) { e.preventDefault(); undoStaged(); return }
            if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); redoStaged(); return }
            if (k === "d") { e.preventDefault(); duplicateObject(); return }
            if (k === "c") { e.preventDefault(); copyObj(); return }
            if (k === "v") { e.preventDefault(); pasteGroup(); return }
        }
        if (e.ctrlKey || e.metaKey) return
        if ($canEdit && pixiApp?.editorNode) {
            if (nudgeKey(e)) { e.preventDefault(); return }
            if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); trashTap(); return }
            if (e.key === "Escape") { if (!document.querySelector(".overlay > .stage")) deselectAll(); return }
            if (e.key === "F1" || e.key === "F2") {
                e.preventDefault()
                if (currentMenu == EditorMenu.Build) StepBuildTab(e.key === "F1" ? -1 : 1)
                return
            }
            if (e.key === "+" || e.key === "=") { e.preventDefault(); zoomBy(6); return }
            if (e.key === "-" || e.key === "_") { e.preventDefault(); zoomBy(-6); return }
            if (e.code == "Digit1") {
                e.preventDefault()
                switchMenu(EditorMenu.Build)
                return
            }
            if (e.code == "Digit2") {
                e.preventDefault()
                switchMenu(EditorMenu.Edit)
                return
            }
            if (e.code == "Digit3") {
                e.preventDefault()
                switchMenu(EditorMenu.Delete)
                return
            }
            if (e.code == "KeyC" && !e.shiftKey && !e.altKey && currentMenu == EditorMenu.Edit) {
                e.preventDefault()
                duplicateObject()
                return
            }
            for (let tab of EDIT_BUTTONS) {
                for (let button of tab.buttons) {
                    if (
                        e.key.toLowerCase() == button.shortcut?.key &&
                        e.shiftKey == button.shortcut?.shift &&
                        e.altKey == button.shortcut?.alt
                    ) {
                        let obj = pixiApp.editorNode.objectPreview
                        e.preventDefault()
                        if (
                            !(
                                obj == null ||
                                (["cw_5", "ccw_5"].includes(button["image"]) &&
                                    getObjSettings(
                                        pixiApp.editorNode.objectPreview?.id
                                    ).solid)
                            )
                        ) {
                            button.cb(obj)
                            pixiApp.editorNode.updateObjectPreview()
                        }
                        return
                    }
                }
            }
        }
    }}
/>

<!-- <canvas id="screenshot_canvas" /> -->
<div class="editor">
    <canvas
        class="pixi_canvas"
        bind:this={$pixiCanvas}
        on:pointerdown={(e) => {
            if (swipeDown(e)) return
            if (startFreeDrag(e)) return
            pixiApp.draggingThresholdReached = false
            pixiApp.dragging = {
                prevCamera: pixiApp.editorNode.cameraPos.clone(),
                prevMouse: vec(e.pageX, e.pageY),
            }
        }}
        on:wheel={(e) => {
                e.preventDefault()
            // if (e.ctrlKey) {
            let wm = pixiApp.editorNode.toWorld(
                pixiApp.mousePos,
                pixiApp.canvasSize()
            )
            let prevZoom = pixiApp.editorNode.zoom()
            pixiApp.editorNode.zoomLevel += e.deltaY > 0 ? -1 : 1
            pixiApp.editorNode.zoomLevel = Math.min(
                MIN_ZOOM,
                Math.max(MAX_ZOOM, pixiApp.editorNode.zoomLevel)
            )
            let zoomRatio = pixiApp.editorNode.zoom() / prevZoom
            pixiApp.editorNode.cameraPos = wm.plus(
                pixiApp.editorNode.cameraPos.minus(wm).div(zoomRatio)
            )
            // } else if (e.shiftKey) {
            //     pixiApp.editorNode.cameraPos.x += e.deltaY
            //     pixiApp.editorNode.cameraPos.y -= e.deltaX
            // } else {
            //     pixiApp.editorNode.cameraPos.y -= e.deltaY
            //     pixiApp.editorNode.cameraPos.x += e.deltaX
            // }
            // set editor position to local storage
            showZoom()
            storePosState(pixiApp)
        }}
        use:pinch
        on:pinch={({ detail }) => {
                pixiApp.dragging = null
            let prevZoom = pixiApp.editorNode.zoom()

            if (pixiApp.pinching == null) {
                pixiApp.pinching = {
                    prevZoom: pixiApp.editorNode.zoom(),
                }
            }

            pixiApp.editorNode.zoomLevel =
                Math.log2(pixiApp.pinching.prevZoom * detail.scale) * 8

            let wm = pixiApp.editorNode.toWorld(
                vec(detail.center.x, detail.center.y),
                pixiApp.canvasSize()
            )

            pixiApp.editorNode.zoomLevel = Math.min(
                MIN_ZOOM,
                Math.max(MAX_ZOOM, pixiApp.editorNode.zoomLevel)
            )
            let zoomRatio = pixiApp.editorNode.zoom() / prevZoom
            pixiApp.editorNode.cameraPos = wm.plus(
                pixiApp.editorNode.cameraPos.minus(wm).div(zoomRatio)
            )
            showZoom()
            // set editor position to local storage
            storePosState(pixiApp)
        }}
        on:pinchup={() => {
                pixiApp.pinching = null
        }}
        on:pointermove={(e) => {
            swipeMove(e)
            moveFreeDrag(e)
        }}
        on:pointercancel={(e) => swipeEnd(e, true)}
        on:pointerup={(e) => {
            swipeEnd(e)
            if (endFreeDrag()) return
            pixiApp.pinching = null
            pixiApp.mousePos = vec(e.pageX, e.pageY)
            if (swipeJustDrew) {
                // a swipe just placed objects: don't also drop the preview where the finger was lifted
                swipeJustDrew = false
                return
            }
            if (currentMenu == EditorMenu.Delete || currentMenu == EditorMenu.Edit) {
                return
            }
            if (pixiApp.editorNode.tooltip.visible) {
                if (pixiApp.editorNode.tooltip) {
                    pixiApp.editorNode.tooltip.visible = false
                    pixiApp.editorNode.tooltip.currentObject.isHovering = false
                    pixiApp.editorNode.tooltip.unHighlight()
                }
                return
            }

            if (pixiApp.editorNode.tooltip.currentObject)
                pixiApp.editorNode.tooltip.currentObject.isHovering = false
            // no object chosen (swipe players): taps place nothing
            if (selId === 0) return
            if ($canEdit) {
                if (
                    pixiApp.dragging == null ||
                    !pixiApp.draggingThresholdReached
                ) {
                    const settings = getObjSettings(
                        pixiApp.editorNode.selectedObjectId
                    )

                    const worldPos = pixiApp.editorNode.toWorld(pixiApp.mousePos, pixiApp.canvasSize())
                    // free move / snap off: the object follows the pointer to the pixel instead of the 30 unit grid
                    let snapped = freeMoving
                        ? vec(Math.round(worldPos.x), Math.round(worldPos.y))
                        : worldPos.snapped(30).plus(vec(15, 15))

                    const editorNode = pixiApp.editorNode
                    const currentPreview = editorNode.objectPreview
                    const targetCellX = Math.floor(snapped.x / 30)
                    const targetCellY = Math.floor(snapped.y / 30)
                    let previousCell = lastPreviewCell
                    if (currentPreview && !previousCell) {
                        // Recover the snapped cell for a preview restored from session storage.
                        // Object metadata can include large visual offsets, so subtract them.
                        const previousSettings = getObjSettings(currentPreview.id)
                        const offset = vec(
                            previousSettings.offset_x ?? 0,
                            previousSettings.offset_y ?? 0
                        ).rotated(-(currentPreview.rotation * Math.PI) / 180)
                        previousCell = {
                            x: Math.floor((currentPreview.x - offset.x) / 30),
                            y: Math.floor((currentPreview.y - offset.y) / 30),
                        }
                    }
                    const movingToAnotherCell =
                        currentPreview != null &&
                        currentPreview.id === editorNode.selectedObjectId &&
                        previousCell != null &&
                        (previousCell.x !== targetCellX || previousCell.y !== targetCellY)

                    // Clicking another cell stages the previous preview locally, then moves
                    // the active preview to the new cell. The server is untouched until Place.
                    if (movingToAnotherCell && editorNode.maxPending > 0) {
                        if (editorNode.pendingObjects.length >= editorNode.maxPending) {
                            toast.push(
                                `You can place at most ${editorNode.maxPending + 1} blocks at once. Press Place to submit them first.`,
                                toastErrorTheme
                            )
                            return
                        }
                        editorNode.stagePendingObject(currentPreview)
                        pendingObjectCount = editorNode.pendingObjects.length
                    }

                    if (
                        editorNode.objectPreview == null ||
                        editorNode.selectedObjectId != editorNode.objectPreview?.id
                    ) {
                        pixiApp.editorNode.objectPreview = new GDObject(
                            pixiApp.editorNode.selectedObjectId,
                            snapped.x + settings.offset_x,
                            snapped.y + settings.offset_y,
                            0,
                            false,
                            1.0,
                            50,
                            new GdColor("ffffff", false, 1.0),
                            new GdColor("ffffff", false, 1.0),
                            0,
                            0,
                            0,
                            0,
                            Math.max(0, viewLayer)
                        )
                        pixiApp.editorNode.objectPreview.trig = NewObjectTrigValues(pixiApp.editorNode.selectedObjectId)
                        rev++ // a new preview object: refresh the Edit tab (enabled buttons, Start Pos popup button)
                    } else {
                        const obj = pixiApp.editorNode.objectPreview

                        pixiApp.editorNode.objectPreview.x = snapped.x
                        pixiApp.editorNode.objectPreview.y = snapped.y

                        let offVec = vec(
                            settings.offset_x,
                            settings.offset_y
                        ).rotated(-(obj.rotation * Math.PI) / 180)
                        obj.x += offVec.x
                        obj.y += offVec.y
                        // offVec = offVec.rotated(-(obj.rotation * Math.PI) / 180)
                        // obj.x += offVec.x
                        // obj.y += offVec.y
                    }
                    lastPreviewCell = { x: targetCellX, y: targetCellY }
                    pixiApp.editorNode.updateObjectPreview()
                }
            }
        }}
    />

    {#if marqueeBox}
        <div
            class="marquee"
            style="left:{marqueeBox.x}px; top:{marqueeBox.y}px; width:{marqueeBox.w}px; height:{marqueeBox.h}px"
        />
    {/if}

    {#if $appReady}
        <MapScrubber />
        {#if $streamLink}
            <!-- stream link set by an admin (Admin panel > Stream link) -->
            <div class="livestream_link">
                Watch the stream:
                <a href={$streamLink} target="_blank" rel="noopener noreferrer"
                    >{$streamLink.replace(/^https?:\/\//, "").replace(/\/$/, "")}</a
                >
            </div>
        {/if}
        <button
            class="corner_btn left music_btn invis_button wiggle_button"
            style="--row: 0"
            id="music_button"
            aria-label={$musicPlaying ? "Stop music" : "Play music"}
            on:click={() => {
                if (!pixiApp?.editorNode) return
                if (!pixiApp.playingMusic) {
                    pixiApp.playMusic()
                } else {
                    pixiApp.stopMusic()
                }
            }}
        >
            <img
                draggable="false"
                alt=""
                src={$musicPlaying
                    ? "/ui/corner/music_stop.png"
                    : "/ui/corner/music_play.png"}
            />
        </button>
    {/if}

	{#if settings.showObjInfo.enabled && $selectedObject != null}
		<!-- svelte-ignore a11y-click-events-have-key-events -->
		<div class="obj_info" on:click={CopyInfo}>
			<GDPanel variant="brown" fit={false} width="100%">
				{#key rev}
					<div class="info_head">
						<img draggable="false" alt="" class="info_icon" src={`/objects/main/${$selectedObject.obj.id}.png`} />
						<div class="info_title">
							<div data-copy={OBJECT_NAMES[String($selectedObject.obj.id)] ?? "Object"}><GDText font="gold" text={OBJECT_NAMES[String($selectedObject.obj.id)] ?? "Object"} size={20} /></div>
							<span data-copy={$selectedObject.obj.id}>Object ID: {$selectedObject.obj.id}</span>
						</div>
					</div>
					<div class="info_line" data-copy={`${Math.round($selectedObject.obj.x * 100) / 100}, ${Math.round($selectedObject.obj.y * 100) / 100}`}><b>Position:</b> X {Math.round($selectedObject.obj.x * 100) / 100} · Y {Math.round($selectedObject.obj.y * 100) / 100}</div>
					<div class="info_line" data-copy={Math.round($selectedObject.obj.rotation * 100) / 100}><b>Rotation:</b> {Math.round($selectedObject.obj.rotation * 100) / 100}°</div>
					<div class="info_line" data-copy={Math.round($selectedObject.obj.scale * 100) / 100}>
						<b>Scale:</b>
						{Math.round($selectedObject.obj.scale * 100) / 100}
						{#if $selectedObject.obj.scaleX !== 1 || $selectedObject.obj.scaleY !== 1}(X {$selectedObject.obj.scaleX} · Y {$selectedObject.obj.scaleY}){/if}
					</div>
            {#if getObjSettings($selectedObject.obj.id).tintable}
                {#each [[$selectedObject.obj.mainColor, "Main color"], [$selectedObject.obj.detailColor, "Detail color"]] as [color, name]}
                    <div class="info_line" data-copy={"#" + String(color["hex"]).replace("#", "")}>
                        <b> {name}: </b>
                        <div class="color_info">
                            <div
                                class="color_circle"
                                style="background-color: #{color['hex']}"
                            />
                            {#if color["blending"]}
                                <span class="blending_info"> B </span>
                            {/if}
                            {#if color["opacity"] != 1.0}
                                <span class="opacity_info">
                                    {color["opacity"] * 100}%
                                </span>
                            {/if}
                        </div>
                    </div>
                {/each}
            {/if}

            {#if $selectedObject.obj.group}
                <div class="info_line">
                    <b> Group: </b>
                    {$selectedObject.obj.Groups().join(", ")}
                </div>
            {/if}
            {#if $selectedObject.obj.id === 1049}
                <div class="info_line">
                    <b> Toggle trigger: </b> group {$selectedObject.obj.startMode} {$selectedObject.obj.startSpeed ? "on" : "off"}
                </div>
            {/if}
            {#if $selectedObject.obj.id === 1007}
                <div class="info_line">
                    <b> Alpha trigger: </b> group {$selectedObject.obj.startMode} to {(($selectedObject.obj.startSpeed % 11) / 10).toFixed(1)}
                    in {[0, 0.5, 1, 2, 4][Math.floor($selectedObject.obj.startSpeed / 11) % 5]}s
                </div>
            {/if}
            {#if $selectedObject.obj.editorLayer}
                <div class="info_line">
                    <b> Editor layer: </b>
                    {$selectedObject.obj.editorLayer}{$selectedObject.obj.editorLayer2 ? `, ${$selectedObject.obj.editorLayer2}` : ""}
                </div>
            {/if}
            {#if $selectedObject.obj.text}
                <div class="info_line">
                    <b> Text: </b>
                    {$selectedObject.obj.text}
                </div>
            {/if}
            {#if $selectedObject.obj.id === 1006}
                <div class="info_line">
                    <b> Pulse trigger: </b> group {$selectedObject.obj.startMode}
                    {["white", "red", "orange", "yellow", "green", "cyan", "blue", "purple", "magenta", "black"][$selectedObject.obj.startSpeed % 10]}
                    fading out in {[0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8][Math.floor($selectedObject.obj.startSpeed / 10) % 10]}s
                </div>
            {/if}
            {#if $selectedObject.obj.id === 1268}
                <div class="info_line">
                    <b> Spawn trigger: </b> group {$selectedObject.obj.startMode} after
                    {[0, 0.25, 0.5, 1, 2, 3, 4, 6, 8, 10][$selectedObject.obj.startSpeed % 10]}s
                </div>
            {/if}
            {#if $selectedObject.obj.id === 901}
                <div class="info_line">
                    <b> Move trigger: </b> group {$selectedObject.obj.startMode}
                    {["up", "down", "left", "right"][$selectedObject.obj.startSpeed % 4]}
                    {[30, 60, 150, 300, 600][Math.floor($selectedObject.obj.startSpeed / 4) % 5]} in {[0.25, 0.5, 1, 2, 4][Math.floor($selectedObject.obj.startSpeed / 20) % 5]}s
                </div>
            {/if}
            {#if $selectedObject.obj.id === 899}
                <div class="info_line">
                    <b> Colour trigger: </b>
                    {["Background", "Ground"][$selectedObject.obj.startMode || 0]}
                    · <b> Fade: </b>
                    {["0", "0.5", "1", "2", "3", "5", "8", "10", "15", "20"][$selectedObject.obj.startSpeed || 0]}s
                </div>
            {/if}
            {#if $selectedObject.obj.id === 31}
                <div class="info_line">
                    <b> Start mode: </b>
                    {["Cube", "Ship", "Ball", "UFO", "Robot", "Spider"][$selectedObject.obj.startMode || 0]}
                    · <b> Speed: </b>
                    {["1x", "0.5x", "2x", "3x", "4x"][$selectedObject.obj.startSpeed || 0]}
                </div>
            {/if}
            <div class="info_line">
                <b> Z layer: </b>
                {ZLayerName($selectedObject.obj.zLayer)}
                {$selectedObject.obj.zOrder}
            </div>
            {#await api(`placed?key=${encodeURIComponent($selectedObject.dbname)}`) then info}
                {#if info.username}
                    <div class="info_line"><b> Placed: </b> {new Date(info.at).toLocaleString()}</div>
                    <div class="info_line"><b> Their blocks: </b> {info.blocks}{info.joined ? `, joined ${new Date(info.joined).toLocaleDateString()}` : ""}</div>
                    {#if $currentUserData?.data?.admin || $currentUserData?.data?.moderator}
                        <div class="info_line"><button type="button" class="profile_link" on:click={() => staffOpen.set(info.username)}>Open profile</button></div>
                    {/if}
                {/if}
            {/await}
            {#await getPlacedUsername($selectedObject.dbname) then username}
                {#await getUsernameStyle(username) then nameStyle}
                    <div class="info_line">
                        <b> Placed by: </b>
                        <!-- svelte-ignore a11y-click-events-have-key-events -->
                        <div
                            on:pointerdown={() => {
                                navigator.clipboard
                                    .writeText(username)
                                    .then(() => {
                                        toast.pop()
                                        toast.push("Copied", toastSuccessTheme)
                                    })
                                    .catch((e) => {
                                        toast.push(e, toastErrorTheme)
                                    })
                            }}
                            class="username_display"
                            style={nameCss(nameStyle)}
                        >
                            <span class="name_badge">{#await getUsernameBadge(username) then badge}<UserBadge {badge} />{/await}{username}</span>
                        </div>
                    </div>
                {/await}
            {/await}
				{/key}
			</GDPanel>
		</div>
	{/if}

    {#if $appReady && canFullscreen && !settings.hideMenu.enabled}
        <button class:wiggle_button={true} class="fs_btn invis_button" class:guest={!$canEdit} aria-label={isFullscreen ? "Exit full screen" : "Full screen"} on:click={toggleFullscreen}><img draggable="false" src={"/editor/btn/toggleFullscreen" + (isFullscreen ? "Off" : "On") + "_001.png"} alt="" /></button>
    {/if}

    {#if $appReady && $canEdit && !settings.hideMenu.enabled}
        <!-- small zoom buttons in the left column, right under the playtest button (row 3 / 4 like the playtest button) -->
        <button class="gd_trash invis_button wiggle_button" class:dim={(selId === 0 && !hasSelection) || deleteTimeLeft > 0} aria-label="Delete" title="Delete the selected objects" on:click={trashTap}>
            <img draggable="false" src="/frames/GJ_GameSheet03/GJ_trashBtn_001.png" alt="" />
        </button>
        <div class="zoom_col" style="--row: {isAdminUser ? 4 : 3}">
            <button class="zoom_btn invis_button wiggle_button" aria-label="Zoom in" on:click={() => zoomBy(6)}>
                <img draggable="false" src="/editor/btn/GJ_zoomInBtn_001.png" alt="" />
            </button>
            <button class="zoom_btn invis_button wiggle_button" aria-label="Zoom out" on:click={() => zoomBy(-6)}>
                <img draggable="false" src="/editor/btn/GJ_zoomOutBtn_001.png" alt="" />
            </button>
            <button class="zoom_btn invis_button wiggle_button" aria-label="View" style:display={viewMode ? "" : "none"} title="Show the build menu again" on:click={() => (viewMode = !viewMode)}>
                <img draggable="false" src={"/editor/btn/viewBtn" + (viewMode ? "On" : "Off") + ".png"} alt="" />
            </button>
            <button class="zoom_btn invis_button wiggle_button" class:dim={pendingObjectCount === 0} aria-label="Undo" title="Undo (Ctrl+Z): take back the last staged object" on:click={undoStaged}>
                <img draggable="false" src="/editor/btn/GJ_undoBtn_001.png" alt="" />
            </button>
            <button class="zoom_btn invis_button wiggle_button" aria-label="Redo" title="Redo (Ctrl+Y)" on:click={redoStaged}>
                <img draggable="false" src="/editor/btn/GJ_redoBtn_001.png" alt="" />
            </button>
        </div>

        {#if tip}
            <div class="obj_tip" style="left:{tip.x}px;top:{tip.y}px">{tip.text}</div>
        {/if}
        <div class="tool_col">
            <div class="tool_grid">
                <button class="tool_btn invis_button wiggle_button" class:dim={!ToolActive} aria-label="Copy" title="Copy the selected object" on:click={copyObj}>
                    <img draggable="false" src="/editor/btn/GJ_copyBtn2_001.png" alt="" />
                </button>
                <button class="tool_btn invis_button wiggle_button" class:dim={!ObjectCopied} aria-label="Paste" title="Paste the copied object" on:click={pasteObj}>
                    <img draggable="false" src="/editor/btn/GJ_pasteBtn2_001.png" alt="" />
                </button>
                <button class="tool_btn invis_button wiggle_button" class:dim={!ToolActive} aria-label="Copy + Paste" title="Copy and paste the selected object (C)" on:click={duplicateObject}>
                    <img draggable="false" src="/editor/btn/GJ_duplicateObjectBtn2_001.png" alt="" />
                </button>
                <button class="tool_btn invis_button wiggle_button" class:dim={!ActiveIsOrb || !ToolActive} aria-label="Edit special" title="Edit special: orbs and teleport portals" on:click={() => { if (ActiveIsOrb && ToolActive) flagPopup = "orb" }}>
                    <img draggable="false" src="/editor/btn/GJ_editObjBtn4_001.png" alt="" />
                </button>
                <button class="tool_btn invis_button wiggle_button" class:dim={!ToolActive} aria-label="Edit group" title="Edit group: layer, group id, z layer" on:click={() => { if (ToolActive) groupPopupOpen = true }}>
                    <img draggable="false" src="/editor/btn/GJ_groupIDBtn2_001.png" alt="" />
                </button>
                <button class="tool_btn invis_button wiggle_button" class:dim={!ToolActive} aria-label="Edit object" title="Edit object: colour, text, trigger or portal options" on:click={EditObjectClick}>
                    <img draggable="false" src="/editor/btn/GJ_editObjBtn3_001.png" alt="" />
                </button>
                <button class="tool_btn invis_button wiggle_button" class:dim={!ToolActive} aria-label="Copy values" title="Copy the colours and the state of the selected object" on:click={copyValues}>
                    <img draggable="false" src="/editor/btn/GJ_copyStateBtn_001.png" alt="" />
                </button>
                <button class="tool_btn invis_button wiggle_button" class:dim={!ValuesCopied || !ToolActive} aria-label="Paste state" title="Paste the copied rotation, flip and scale" on:click={pasteState}>
                    <img draggable="false" src="/editor/btn/GJ_pasteStateBtn_001.png" alt="" />
                </button>
                <button class="tool_btn invis_button wiggle_button" class:dim={!ValuesCopied || !FullToolActive} aria-label="Paste color" title="Paste the copied colours" on:click={pasteColor}>
                    <img draggable="false" src="/editor/btn/GJ_pasteColorBtn_001.png" alt="" />
                </button>
                <button class="tool_btn invis_button wiggle_button" class:dim={!FullToolActive} aria-label={colorIcon === "hsv" ? "HSV" : "Colors"} title={colorIcon === "hsv" ? "HSV: shift hue, saturation and brightness" : "Colours of the object"} on:click={colorBtnClick}>
                    <img draggable="false" src={colorIcon === "hsv" ? "/editor/btn/GJ_hsvBtn_001.png" : "/editor/btn/GJ_editHSVBtn2_001.png"} alt="" />
                </button>
                <button class="tool_btn invis_button wiggle_button" class:dim={!ToolActive} aria-label="Go to layer" title="Go to the editor layer of the object" on:click={GoToObjectLayer}>
                    <img draggable="false" src="/editor/btn/GJ_goToLayerBtn_001.png" alt="" />
                </button>
                <button class="tool_btn invis_button wiggle_button" class:dim={!ToolActive} aria-label="Deselect" title="Deselect" on:click={deselectAll}>
                    <img draggable="false" src="/editor/btn/GJ_deSelBtn2_001.png" alt="" />
                </button>
            </div>
            <div class="layer_selector" title="Editor layer">
                {#if viewLayer < 0}
                    <button class="layer_arrow invis_button wiggle_button" aria-label="Go to an empty layer" title="Go to a layer nobody has used yet" on:click={goToEmptyLayer}><img draggable="false" src="/editor/btn/GJ_plusBtn_001.png" alt="" /></button>
                {:else}
                    <button class="layer_arrow invis_button wiggle_button faint" aria-label="Layer All" on:click={() => setViewLayer(-1)}><img draggable="false" src="/frames/GJ_GameSheet03/GJ_arrow_02_001.png" alt="" /></button>
                {/if}
                <button class="layer_arrow invis_button wiggle_button" aria-label="Previous layer" on:click={() => setViewLayer(Math.max(-1, viewLayer - 1))}><img draggable="false" src="/frames/GJ_GameSheet03/GJ_arrow_03_001.png" alt="" /></button>
                <span class="layer_label">{viewLayer < 0 ? "All" : viewLayer}</span>
                <button class="layer_arrow invis_button wiggle_button flip" aria-label="Next layer" on:click={() => setViewLayer(Math.min(MAX_EDITOR_LAYER, viewLayer + 1))}><img draggable="false" src="/frames/GJ_GameSheet03/GJ_arrow_03_001.png" alt="" /></button>
            </div>
        </div>
    {/if}

    {#if $canEdit && colorPanel !== "off" && (selId !== 0 || multiCount > 0 || colorObj)}
        <button class:wiggle_button={true} class="cp_close invis_button" aria-label="Close" on:click={() => (colorPanel = "off")}><img draggable="false" src="/ui/Close.png" alt="" /></button>
        {#if colorPanel === "col"}
            <div class="cp_label">{currentChannel === ColorChannel.Main ? "OBJ" : "DET"}</div>
            <div class="cp_panel cp_col" class:cp_off={!colorTintable}>
                {#if colorTintable}
                    <div class="cp_bar cp_hue" use:track={(_x, y) => { wH = y * 360; setHex(hsvToHex(wH, wS, wV)) }}><img class="cp_knob" draggable="false" src="/editor/btn/colourPicker.png" alt="" style="top: {(1 - (wH || 360) / 360) * 100}%" /></div>
                    <div class="cp_bar" style="background: linear-gradient(to bottom, hsl({wH} 100% 50%), #fff)" use:track={(_x, y) => { wS = y; setHex(hsvToHex(wH, wS, wV)) }}><img class="cp_knob" draggable="false" src="/editor/btn/colourPicker.png" alt="" style="top: {(1 - wS) * 100}%" /></div>
                    <div class="cp_bar" style="background: linear-gradient(to bottom, #fff, #000)" use:track={(_x, y) => { wV = y; setHex(hsvToHex(wH, wS, wV)) }}><img class="cp_knob" draggable="false" src="/editor/btn/colourPicker.png" alt="" style="top: {(1 - wV) * 100}%" /></div>
                    <div class="cp_bar" style="background: linear-gradient(to bottom, #{curHex}, #{curHex}00)" use:track={(_x, y) => setOpacityPct(y)}><img class="cp_knob" draggable="false" src="/editor/btn/colourPicker.png" alt="" style="top: {(1 - curOpacity) * 100}%" /></div>
                    <button class:wiggle_button={true} class="cp_swatch invis_button" aria-label="Switch Main / Detail" style="background: #{curHex}" on:click={() => (currentChannel = currentChannel === ColorChannel.Main ? ColorChannel.Detail : ColorChannel.Main)}></button>
                {/if}
            </div>
        {:else}
            <div class="cp_panel cp_hsv">
                <div class="cp_hrow">Hue: <GDNumberField Value={hH} Decimals={0} on:commit={(Event_) => { hH = Math.max(-180, Math.min(180, Math.round(Event_.detail))); applyHsv() }} /></div>
                <div class="cp_slider"><GDSlider fill={false} value={(hH + 180) / 360} on:input={(e) => { hH = Math.round(e.detail * 360 - 180); applyHsv() }} /></div>
                <div class="cp_hrow">Saturation: <GDNumberField Value={hS} Prefix="x" on:commit={(Event_) => { hS = Math.max(0, Math.min(2, Event_.detail)); applyHsv() }} /></div>
                <div class="cp_slider"><GDSlider fill={false} value={hS / 2} on:input={(e) => { hS = Math.round(e.detail * 200) / 100; applyHsv() }} /></div>
                <div class="cp_hrow">Brightness: <GDNumberField Value={hV} Prefix="x" on:commit={(Event_) => { hV = Math.max(0, Math.min(2, Event_.detail)); applyHsv() }} /></div>
                <div class="cp_slider"><GDSlider fill={false} value={hV / 2} on:input={(e) => { hV = Math.round(e.detail * 200) / 100; applyHsv() }} /></div>
                <button class:wiggle_button={true} class="cp_reset invis_button" aria-label="Reset HSV" on:click={hsvReset}><img draggable="false" src="/frames/GJ_GameSheet03/GJ_trashBtn_001.png" alt="" /></button>
            </div>
        {/if}
    {/if}

    {#if $canEdit && editPanelOpen}
        <!-- object settings (colours, layers, triggers): opened from Edit object / Edit group, not part of the Edit tab -->
        <div class="edit_modal_back" use:portal on:click|self={() => (editPanelOpen = false)} role="presentation">
            <GDPanel variant="blue" fit={true} width="min(94vw, 760px)">
            <div class="edit_modal">
                <div class="edit_modal_tabs">
                    {#each EDIT_BUTTONS as editTab, i}
                        {#if i !== EditTab.Transform && i !== EditTab.Colors}
                            <button class:wiggle_button={true} class="em_tab invis_button" class:active={currentEditTab === i} on:click={() => (currentEditTab = i)}>{editTab.tabName}</button>
                        {/if}
                    {/each}
                    <button class:wiggle_button={true} class="em_tab invis_button em_close" aria-label="Close" on:click={() => (editPanelOpen = false)}>✕</button>
                </div>
                <div class="edit_modal_body">
                    <div class="objects_grid">
                            {#if currentEditTab === EditTab.Layers}
                                <div class="zlayers_container">
                                    <div
                                        class="obj_buttons_container grid_padding"
                                        style="grid-area: buttons"
                                    >
                                        {#each EDIT_BUTTONS[currentEditTab].buttons as editButton, i (currentEditTab * 100 + i)}
                                            <button
                                                class="edit_button invis_button wiggle_button"
                                                title={editButton.image.replaceAll("_", " ")}
                                                aria-label={editButton.image.replaceAll("_", " ")}
                                                disabled={pixiApp.editorNode
                                                    .objectPreview == null}
                                                on:click={() => {
                                                    if (
                                                        pixiApp.editorNode
                                                            .objectPreview !=
                                                        null
                                                    ) {
                                                        editButton.cb(
                                                            pixiApp.editorNode
                                                                .objectPreview
                                                        )

                                                        pixiApp.editorNode.updateObjectPreview()
                                                    }
                                                }}
                                            >
                                                <img
                                                    draggable="false"
                                                    style="transform: scale({editButton.scale})"
                                                    class="button_icon"
                                                    alt=""
                                                    use:lazyLoad={`/editor/edit/${editButton["image"]}.png`}
                                                />
                                            </button>
                                        {/each}
                                    </div>

                                    {#if pixiApp.editorNode.objectPreview}
                                        <t class="edit_info_text">
                                            Z = {pixiApp.editorNode
                                                .objectPreview?.zOrder}
                                        </t>
                                    {/if}

                                    {#if pixiApp.editorNode.objectPreview?.mainColor.blending || pixiApp.editorNode.objectPreview?.detailColor.blending}
                                        <t class="edit_info_text2">
                                            (Since one of your colors has
                                            blending, layering might not work as
                                            expected. This is to replicate GD
                                            behavior.)
                                        </t>
                                    {/if}
                                </div>
                                <div class="editor_layer_row">
                                    <t class="edit_info_text">Editor layer</t>
                                    {#each EDITOR_LAYERS as l}
                                        <button
                                            class="elayer_btn invis_button wiggle_button"
                                            class:active={(previewLayer(rev) ?? 0) === l}
                                            disabled={!pixiApp.editorNode.objectPreview}
                                            title="Put the object on editor layer {l}"
                                            on:click={() => {
                                                const o = pixiApp.editorNode.objectPreview
                                                if (!o) return
                                                o.editorLayer = l
                                                pixiApp.editorNode.updateObjectPreview()
                                                bump()
                                            }}>{l}</button
                                        >
                                    {/each}
                                    <t class="edit_info_text">View</t>
                                    <button class="elayer_btn invis_button wiggle_button" class:active={viewLayer < 0} title="Show every layer" on:click={() => setViewLayer(-1)}>All</button>
                                    {#each EDITOR_LAYERS as l}
                                        <button class="elayer_btn invis_button wiggle_button" class:active={viewLayer === l} title="Only layer {l} at full strength" on:click={() => setViewLayer(l)}>{l}</button>
                                    {/each}
                                </div>
                            {/if}

                            {#if currentEditTab === EditTab.Start}
                                <!-- Start Pos options (admin only objects): M = next gamemode, Shift+M = next speed -->
                                <div class="obj_buttons_container grid_padding">
                                    {#each EDIT_BUTTONS[currentEditTab].buttons as editButton, i (currentEditTab * 100 + i)}
                                        <button
                                            class="edit_button invis_button wiggle_button"
                                            title={editButton.title}
                                            aria-label={editButton.title}
                                            disabled={!pixiApp.editorNode.objectPreview || !editButton.enabled(pixiApp.editorNode.objectPreview)}
                                            on:click={() => {
                                                const o = pixiApp.editorNode.objectPreview
                                                if (o) {
                                                    editButton.cb(o)
                                                    pixiApp.editorNode.updateObjectPreview()
                                                }
                                            }}
                                        >
                                            <img draggable="false" class="button_icon" alt="" use:lazyLoad={`/editor/edit/${editButton["image"]}.png`} />
                                        </button>
                                    {/each}
                                </div>
                                {#if textSelected}
                                    <div class="start_pos_open">
                                        <input
                                            class="text_object_input"
                                            type="text"
                                            maxlength="40"
                                            placeholder="Type the text here"
                                            value={pixiApp.editorNode.objectPreview?.text ?? ""}
                                            on:input={(e) => {
                                                const o = pixiApp.editorNode.objectPreview
                                                if (!o) return
                                                o.text = e.currentTarget.value.replace(/[\u0000-\u001f]/g, "").slice(0, 40)
                                                pixiApp.editorNode.updateObjectPreview()
                                            }}
                                        />
                                    </div>
                                {/if}
                                <div class="start_pos_open">
                                    <GDButton color="purple" label="Timeline" textSize={22} on:click={() => (timelineOpen = true)} />
                                </div>
                                {#if isAdminUser}
                                    <div class="start_pos_open">
                                        <GDButton color="purple" label="Level settings" textSize={22} on:click={() => (levelSettingsOpen = true)} />
                                    </div>
                                {/if}
                                {#if triggerSelected}
                                    <div class="start_pos_open">
                                        <GDButton color="purple" label="Trigger" textSize={22} on:click={() => (triggerOpen = true)} />
                                    </div>
                                {/if}
                                {#if startPosSelected}
                                    <div class="start_pos_open">
                                        <GDButton color="purple" label="Start Pos" textSize={22} on:click={() => (startPosOpen = true)} />
                                    </div>
                                {/if}
                            {/if}

                            {#if currentEditTab === EditTab.Colors}
                                <div class="colors_tab_container">
                                    <div class="colors_tab_channels_container">
                                        {#each ["Main", "Detail"] as channel, i}
                                            <div
                                                class="colors_tab_labels_container"
                                                id={currentChannel === i
                                                    ? "selected_channel_button"
                                                    : ""}
                                            >
                                                <button
                                                    class="invis_button wiggle_button colors_tab_labels"
                                                    on:click={() => {
                                                        currentChannel = i
                                                        bump()
                                                    }}
                                                >
                                                    {channel}
                                                </button>

                                                <button
                                                    class="blending_toggle wiggle_button"
                                                    style={colorObj &&
                                                    channelColor(colorObj, i).blending
                                                        ? "filter: brightness(1.15) drop-shadow(0 0 3px #09d6e5);"
                                                        : ""}
                                                    disabled={!colorTintable ||
                                                        colorObj == null ||
                                                        channelColor(colorObj, i).hex ==
                                                            "000000"}
                                                    on:click={() => {
                                                        if (colorObj == null) return
                                                        const next = !channelColor(colorObj, i).blending
                                                        applyColorEdit((o) => {
                                                            const c = channelColor(o, i)
                                                            // blending + black = invisible (the server refuses it)
                                                            if (next && c.hex == "000000") return
                                                            c.blending = next
                                                        })
                                                    }}
                                                >
                                                    {#if mobileScreen}
                                                        B
                                                    {:else}
                                                        Blending
                                                    {/if}
                                                </button>
                                            </div>
                                        {/each}
                                    </div>

                                    <div class="colors_buttons_container">
                                        {#if multiCount > 0}
                                            <div class="multi_info">
                                                {multiCount} selected: colours change on all of them, Place sends it
                                            </div>
                                        {/if}
                                        <!-- opacity slider -->
                                        <div class="opacity_slider_container">
                                            <input
                                                type="range"
                                                min="0.2"
                                                max="1"
                                                step="0.1"
                                                value={colorObj
                                                    ? channelColor(colorObj, currentChannel).opacity
                                                    : 1}
                                                class="opacity_slider"
                                                disabled={!colorTintable || colorObj == null}
                                                on:input={(e) => {
                                                    const v = parseFloat(e.currentTarget.value)
                                                    applyColorEdit((o) => {
                                                        channelColor(o, currentChannel).opacity = v
                                                    })
                                                }}
                                            />
                                        </div>
                                        <!-- the reference editor colour wheel: hue ring + saturation / brightness disc, then the hex box -->
                                        <div class="hsv_picker">
                                            <div
                                                class="gd_wheel"
                                                class:disabled={!colorTintable || colorObj == null}
                                                on:pointerdown={wheelDown}
                                                on:pointermove={wheelMove}
                                                on:pointerup={wheelUp}
                                                on:pointercancel={wheelUp}
                                                role="presentation"
                                            >
                                                <img class="wheel_ring" draggable="false" src="/editor/btn/huePickerBackground.png" alt="" />
                                                <div class="wheel_disc" style="--hue: {wH}"></div>
                                                <img class="wheel_bezel" draggable="false" src="/editor/btn/colourPickerOverlay.png" alt="" />
                                                <img class="wheel_handle" draggable="false" src="/editor/btn/colourPicker.png" alt="" style="left: {50 + 45 * Math.cos(((180 - wH) * Math.PI) / 180)}%; top: {50 - 45 * Math.sin(((180 - wH) * Math.PI) / 180)}%" />
                                                <img class="wheel_handle" draggable="false" src="/editor/btn/colourPicker.png" alt="" style="left: {50 + (wS * 2 - 1) * 36.6}%; top: {50 + (1 - wV * 2) * 36.6}%" />
                                            </div>
                                            <input
                                                class="hex_input"
                                                type="text"
                                                maxlength="6"
                                                spellcheck="false"
                                                aria-label="Hex colour"
                                                value={colorObj ? channelColor(colorObj, currentChannel).hex : "ffffff"}
                                                disabled={!colorTintable || colorObj == null}
                                                on:change={(e) => setHex(e.currentTarget.value.replace("#", ""))}
                                            />
                                        </div>
                                        <div class="colors_palette_container">
                                            {#each PALETTE as color}
                                                <button
                                                    class="edit_color_button invis_button wiggle_button"
                                                    style={colorObj &&
                                                    channelColor(colorObj, currentChannel).hex == color
                                                        ? "outline: 2px solid #09d6e5;background-image:var(--color-button-enable);"
                                                        : ""}
                                                    disabled={!colorTintable ||
                                                        colorObj == null ||
                                                        (channelColor(colorObj, currentChannel).blending &&
                                                            color == "000000")}
                                                    on:click={() => {
                                                        applyColorEdit((o) => {
                                                            const c = channelColor(o, currentChannel)
                                                            if (c.blending && color == "000000") return
                                                            c.hex = color
                                                        })
                                                    }}
                                                >
                                                    <div
                                                        class="color_icon"
                                                        style="background-color: {'#' +
                                                            color};"
                                                    />
                                                </button>
                                            {/each}
                                        </div>
                                    </div>
                                </div>
                            {/if}
                    </div>
                </div>
            </div>
            </GDPanel>
        </div>
    {/if}

    {#if $canEdit && !settings.hideMenu.enabled}
        <div class="menu" style="--rows: {trayRows}">
            <div
                class="side_panel menu_panel"
                class:gd_grid={true}
            >
                    <button
                        class="gd_tab wiggle_button"
                        class:active={currentMenu == EditorMenu.Build && !viewPanelOpen}
                        on:click={() => {
                            viewPanelOpen = false
                            switchMenu(EditorMenu.Build)
                        }}
                    >
                        <img draggable="false" src={"/editor/btn/buildBtn" + (currentMenu == EditorMenu.Build && !viewPanelOpen ? "On" : "Off") + ".png"} alt="Build" class="gd_tab_icon" />
                        {#if placeTimeLeft != 0}
                            <div
                                class="radial_timer"
                                style:background={gradientFunc(1 - placeTimeLeft / placeTimerMax)}
                            />
                        {/if}
                    </button>
                    <button
                        class="gd_tab wiggle_button"
                        class:active={currentMenu == EditorMenu.Edit && !viewPanelOpen}
                        on:click={() => {
                            viewPanelOpen = false
                            switchMenu(EditorMenu.Edit)
                        }}
                    >
                        <img draggable="false" src={"/editor/btn/editBtn" + (currentMenu == EditorMenu.Edit && !viewPanelOpen ? "On" : "Off") + ".png"} alt="Edit" class="gd_tab_icon" />
                    </button>
                    <button
                        class="gd_tab wiggle_button"
                        class:active={currentMenu == EditorMenu.Delete && !viewPanelOpen}
                        on:click={() => {
                            viewPanelOpen = false
                            switchMenu(EditorMenu.Delete)
                        }}
                    >
                        <img draggable="false" src={"/editor/btn/deleteBtn" + (currentMenu == EditorMenu.Delete && !viewPanelOpen ? "On" : "Off") + ".png"} alt="Delete" class="gd_tab_icon" />
                        {#if deleteTimeLeft != 0}
                            <div
                                class="radial_timer"
                                style:background={gradientFunc(1 - deleteTimeLeft / deleteTimerMax)}
                            />
                        {/if}
                    </button>
                    <button
                        class="gd_tab wiggle_button"
                        class:active={viewPanelOpen}
                        title="View: choose what the editor shows"
                        on:click={() => (viewPanelOpen = !viewPanelOpen)}
                    >
                        <img draggable="false" src={"/editor/btn/viewBtn" + (viewPanelOpen ? "On" : "Off") + ".png"} alt="View" class="gd_tab_icon" />
                    </button>
            </div>

            <div class="buttons_panel menu_panel" class:view_open={viewPanelOpen}>
                {#if currentMenu == EditorMenu.Build}
                    <div
                        class="tabs"
                        style="--tab-n: {tabList.length}"
                    >
                        {#each tabList as objectTab}
                            <button class:wiggle_button={true}
                                class="obj_tab_button tab_button invis_button {currentObjectTab == objectTab ? 'active' : ''}"
                                aria-label={TAB_BY_KEY[objectTab]?.name ?? objectTab}
                                title={TAB_BY_KEY[objectTab]?.name ?? objectTab}
                                aria-pressed={currentObjectTab == objectTab}
                                on:click={() => {
                                    currentObjectTab = objectTab
                                    if (pixiApp?.editorNode)
                                        pixiApp.editorNode.currentObjectTab = objectTab
                                    objectSearch = ""
                                }}
                            >
                                <img draggable="false" alt="" class="obj_tab_art" class:selected={currentObjectTab === objectTab} src={`/ui-graphics/sprites/tab${TAB_BY_KEY[objectTab]?.art || "_admin"}.png`} />
                            </button>
                        {/each}
                    </div>
                    <div class="objects_grid_container build_objects_grid">
                        <button class="page_arrow left invis_button wiggle_button" aria-label="Previous page" on:click={() => pageTray(-1)}><img draggable="false" src="/frames/GJ_GameSheet03/GJ_arrow_02_001.png" alt="" /></button>
                        <button class="page_arrow right invis_button wiggle_button" aria-label="Next page" on:click={() => pageTray(1)}><img draggable="false" src="/frames/GJ_GameSheet03/GJ_arrow_02_001.png" alt="" /></button>
                        <div
                            class="tray"
                            bind:clientHeight={trayH}
                            style="--rows: {trayRows}"
                        >
                        <div class="objects_grid" id="objects_list" use:trayWheel>
                            <div class="obj_buttons_container grid_padding">
                                {#each menuObjects.filter((objectData) =>
                                    inTab(objectData, currentObjectTab) &&
                                    (!objectSearch.trim() ||
                                        String(objectData.id).includes(objectSearch.trim()) ||
                                        String(objectData.comment ?? "").toLowerCase().includes(objectSearch.trim().toLowerCase()))
                                ) as objectData (objectData.id)}
                                    <button
                                        class="obj_button invis_button wiggle_button"
                                        data-category={objectData.category}
                                        data-id={objectData.id}
                                        on:mouseenter={(e) => showTip(e, objectData.id)}
                                        on:pointerup={(e) => showTouchTip(e, objectData.id)}
                                        on:mouseleave={() => (tip = null)}
                                        on:blur={() => (tip = null)}
                                        aria-label={`Select object ${objectData.id}`}
                                        id={selId == objectData.id
                                            ? "selected_obj_button"
                                            : ""}
                                        on:click={() => {
                                            setSelectedObject(
                                                swipeAllowed && selId == objectData.id
                                                    ? 0
                                                    : objectData.id
                                            )
                                        }}
                                        disabled={$settings_writable
                                            .hideDecoObjects.enabled &&
                                            !(
                                                objectData.nonDeco ||
                                                objectData.solid
                                            )}
                                    >
                                        <img
                                            draggable="false"
                                            alt=""
                                            class="button_icon"
                                            style={THUMB_FIX[objectData.id] ?? ""}
                                            use:lazyLoad={`/objects/main/${objectData.id}${objectData.id === 1049 ? "_tray" : ""}.png`}
                                        />
                                        {#if objectData.comment}
                                            <p class="object_comment">
                                                {objectData.comment}
                                            </p>
                                        {/if}
                                        <p
                                            class="debug_objectID object_comment"
                                        >
                                            {objectData.id}
                                        </p>
                                    </button>
                                {/each}
                                {#if !menuObjects.some((objectData) =>
                                    inTab(objectData, currentObjectTab) &&
                                    (!objectSearch.trim() ||
                                        String(objectData.id).includes(objectSearch.trim()) ||
                                        String(objectData.comment ?? "").toLowerCase().includes(objectSearch.trim().toLowerCase()))
                                )}
                                    <p class="object_search_empty">No objects found</p>
                                {/if}
                            </div>
                        </div>
                        </div>
                    </div>
                {:else if currentMenu == EditorMenu.Edit}
                    <div class="objects_grid_container edit_pass">
                        <div class="objects_grid edit_pass">
                            {#if currentEditTab === EditTab.Transform}
                                <!-- layout of the real Geometry Dash edit tab: move arrows + step presets, then flip / rotate / scale -->
                                <div class="gd_edit" class:no_obj={!ToolActive}>
                                    <div class="ge_move">
                                        <button class:wiggle_button={true} class="ge_arrow up" aria-label="Move up" title="Move up" on:click={() => moveBy(0, 1)}></button>
                                        <button class:wiggle_button={true} class="ge_arrow left" aria-label="Move left" title="Move left" on:click={() => moveBy(-1, 0)}></button>
                                        <div class="ge_step" class:pink={moveIndex === 2} title="Move step, in blocks">{MOVE_STEPS[moveIndex].label ?? stepLabel(moveStep)}</div>
                                        <button class:wiggle_button={true} class="ge_arrow right" aria-label="Move right" title="Move right" on:click={() => moveBy(1, 0)}></button>
                                        <button class:wiggle_button={true} class="ge_arrow down" aria-label="Move down" title="Move down" on:click={() => moveBy(0, -1)}></button>
                                    </div>
                                    <img class="ge_sep" draggable="false" src="/editor/btn/edit_vLine_001.png" alt="" />
                                    <div class="ge_steps">
                                        {#each MOVE_STEPS as st, StepIndex}
                                            <button class="ge_tile gray invis_button wiggle_button" class:sel={moveIndex === StepIndex} title={"Move step: " + (st.label ?? stepLabel(st.units)) + " block" + (st.units === 30 ? "" : "s")} aria-label={"Move step " + (st.label ?? stepLabel(st.units))} on:click={() => { moveStep = st.units; moveIndex = StepIndex }}>
                                                <img draggable="false" src={"/editor/edit/" + st.icon + (StepIndex === 2 ? "_pink" : "") + ".png"} alt="" style="width: {70 * st.scale}%; height: {70 * st.scale}%" />
                                            </button>
                                        {/each}
                                    </div>
                                    <img class="ge_sep" draggable="false" src="/editor/btn/edit_vLine_001.png" alt="" />
                                    <div class="ge_tools">
                                        {#each GE_TOOLS as t}
                                            <button class="ge_tile invis_button wiggle_button" class:dark={!t.cb && !t.mode} class:sel={!!t.mode && ActiveShapeMode === t.mode} disabled={(!!(t.cb || t.mode) && !ToolActive) || (!!t.mode && !hasSelection)} title={t.title} aria-label={t.title} on:click={() => (!t.cb && !t.mode ? ShowComingSoon() : t.mode ? ToggleShapeMode(t.mode) : applyEdit(t.cb))}>
                                                <img draggable="false" src={"/editor/edit/" + t.icon + ".png"} alt="" />
                                                {#if t.mark}<span class="ge_mark">{t.mark}</span>{/if}
                                            </button>
                                        {/each}
                                    </div>
                                </div>
                            {/if}
                        </div>
                    </div>
                {:else}
                    <div class="delete_menu">
                        <div class="delete_menu_text">
                            {#if multiCount > 0}
                                {multiCount} selected. Press Delete!
                            {:else if marqueeMode}
                                Drag on the map to select many objects!
                            {:else}
                                Select the object you want to delete!
                            {/if}
                        </div>
                    </div>
                {/if}
            </div>

            {#if viewPanelOpen}
                <div class="gd_view">
                    {#each VIEW_TOGGLES as toggle}
                        <button
                            class="ge_tile gray invis_button wiggle_button view_tile"
                            class:sel={toggle.works && ViewState[toggle.key]}
                            class:not_wired={!toggle.works}
                            aria-pressed={toggle.works && !!ViewState[toggle.key]}
                            title={toggle.label + (toggle.works ? "" : " (coming soon)")}
                            on:click={() => (toggle.works ? toggleView(toggle.key) : ShowComingSoon())}
                        >
                            <img draggable="false" src={"/editor/btn/" + toggle.icon + ".png"} alt={toggle.label} />
                        </button>
                    {/each}
                </div>
            {/if}

            <div class="gd_modes">
                <button class="gd_mode invis_button wiggle_button" class:on={swipeOn} class:off_state={!swipeAllowed} title={swipeAllowed ? "Swipe: drag to select many objects" : "Swipe is not available for your account"} aria-pressed={swipeOn} on:click={toggleSwipe}><img class="gd_pic" src="/editor/btn/edit_swipeBtn_001.png" alt="Swipe" /></button>
                <button class="gd_mode invis_button wiggle_button" class:on={RotateGizmoOn} title="Rotate: show the ring to turn the object (solid blocks turn in steps of 90 degrees)" on:click={rotateTap}><img class="gd_pic gd_back" src="/editor/edit/edit_ccwBtn.png" alt="" /><span class="gd_label gd_front">rotate</span></button>
                <button class="gd_mode invis_button wiggle_button" class:on={freeMove} title="Free move: place objects anywhere, not only on the grid" aria-pressed={freeMove} on:click={() => (freeMove = !freeMove)}><img class="gd_pic" src="/editor/btn/edit_freeMoveBtn_001.png" alt="Free move" /></button>
                <button class="gd_mode invis_button wiggle_button" class:on={snapOn} title="Snap to grid" aria-pressed={snapOn} on:click={() => (snapOn = !snapOn)}><img class="gd_pic" src="/editor/btn/edit_snapBtn_001.png" alt="Snap" /></button>
            </div>

            {#if currentMenu != EditorMenu.Delete}
                <button
                    class="place_button invis_button wiggle_button"
                    disabled={placeButtonDisabled || (placeTimeLeft > 0 && !FreeOnlyPending)}
                    on:click={PressPlace}
                >
                    <div
                        style="opacity: {placeTimeLeft == 0
                            ? 1
                            : 0.5}; transform: scale({placeTimeLeft == 0
                            ? 1.0
                            : 0.7});transition: ease-in-out 0.4s;"
                    >
                        Place{pendingObjectCount + pendingUpdateCount > 0
                            ? ` (${pendingObjectCount + pendingUpdateCount + (pixiApp?.editorNode?.objectPreview ? 1 : 0)})`
                            : ""}
                    </div>

                    {#if bonusTurns > 0}
                        <div class="bonus_turns">+{bonusTurns}</div>
                    {/if}

                    <div
                        class="timer"
                        style="font-size:{placeTimeLeft == 0
                            ? 0
                            : 'var(--timer-font)'} !important;transition: ease-in-out 0.4s; text-align: center"
                    >
                        {new Date(placeTimeLeft * 1000)
                            .toISOString()
                            .substring(14, 19)}
                    </div>
                </button>
            {/if}
        </div>
    {:else if !settings.hideMenu.enabled}
        <div class="login_requirement_message">
            {#if $currentUserData?.data?.banned}
                You are banned and can't build right now.
            {:else}
                You must be signed in to help build the level!
                <div style="transform:scale(0.8);opacity:0.5;margin-top:10px;">
                    (click the icon in the top right corner)
                </div>
            {/if}
        </div>
    {/if}
    {#if timelineOpen}
        <TimelinePopup on:close={() => (timelineOpen = false)} />
    {/if}
    {#if levelSettingsOpen && isAdminUser}
        <LevelSettingsPopup on:close={() => (levelSettingsOpen = false)} />
    {/if}
    {#if triggerOpen && TriggerTarget}
        {#if TriggerTarget.id === 901}
            <MoveTriggerPopup
                mode={TriggerTarget.startMode}
                speed={TriggerTarget.startSpeed}
                trig={TriggerTarget.trig}
                on:change={(e) => ChangeTrigger(e.detail)}
                on:close={() => (triggerOpen = false)}
            />
        {:else if TriggerTarget.id === 1268 || TriggerTarget.id === 1049}
            <svelte:component
                this={TriggerTarget.id === 1268 ? SpawnTriggerPopup : ToggleTriggerPopup}
                mode={TriggerTarget.startMode}
                speed={TriggerTarget.startSpeed}
                trig={TriggerTarget.trig}
                freeGroup={nextFreeGroup}
                on:change={(e) => ChangeTrigger(e.detail)}
                on:close={() => (triggerOpen = false)}
            />
        {:else if TriggerTarget.id === 1007}
            <AlphaTriggerPopup
                mode={TriggerTarget.startMode}
                speed={TriggerTarget.startSpeed}
                trig={TriggerTarget.trig}
                freeGroup={nextFreeGroup}
                {groupUsage}
                on:change={(e) => ChangeTrigger(e.detail)}
                on:close={() => (triggerOpen = false)}
            />
        {:else if [899, 29, 30, 900].includes(TriggerTarget.id)}
            <ColourTriggerPopup
                id={TriggerTarget.id}
                mode={TriggerTarget.startMode}
                speed={TriggerTarget.startSpeed}
                trig={TriggerTarget.trig}
                hex={TriggerTarget.mainColor.hex}
                opacity={Number.isFinite(TriggerTarget.mainColor.opacity) ? TriggerTarget.mainColor.opacity : 1}
                blending={TriggerTarget.mainColor.blending}
                on:colour={(e) => applyEdit((o) => { o.mainColor.hex = e.detail }, true)}
                on:style={(e) => applyEdit((o) => { o.mainColor.opacity = e.detail.opacity; o.mainColor.blending = e.detail.blending }, true)}
                on:change={(e) => ChangeTrigger(e.detail)}
                on:close={() => (triggerOpen = false)}
            />
        {:else if [1616, 1006, 1346, 2067].includes(TriggerTarget.id)}
            {#key TriggerTarget.id}
                <svelte:component
                    this={TriggerTarget.id === 1616 ? StopTriggerPopup : TriggerTarget.id === 1006 ? PulseTriggerPopup : TriggerTarget.id === 2067 ? ScaleTriggerPopup : RotateTriggerPopup}
                    mode={TriggerTarget.startMode}
                    speed={TriggerTarget.startSpeed}
                    trig={TriggerTarget.trig}
                    freeGroup={nextFreeGroup}
                    freeChannel={nextFreeChannel}
                    {groupUsage}
                    on:change={(e) => ChangeTrigger(e.detail)}
                    on:close={() => (triggerOpen = false)}
                />
            {/key}
        {:else if TRIGGER_FORMS[TriggerTarget.id]}
            {#key TriggerTarget.id}
                <CommandTriggerPopup
                    id={TriggerTarget.id}
                    mode={TriggerTarget.startMode}
                    speed={TriggerTarget.startSpeed}
                    trig={TriggerTarget.trig}
                    freeGroup={nextFreeGroup}
                    {groupUsage}
                    on:change={(e) => ChangeTrigger(e.detail)}
                    on:close={() => (triggerOpen = false)}
                />
            {/key}
        {:else}
            <TriggerPopup
                id={TriggerTarget.id}
                mode={TriggerTarget.startMode}
                speed={TriggerTarget.startSpeed}
                trig={TriggerTarget.trig}
                on:change={(e) => ChangeTrigger(e.detail)}
                on:close={() => (triggerOpen = false)}
            />
        {/if}
    {/if}
    {#if flagPopup === "portal" && colorObj}
        <CameraModePopup trig={colorObj.trig} on:change={(e) => applyEdit((o) => (o.trig = e.detail), true)} on:close={() => (flagPopup = "")} />
    {/if}
    {#if flagPopup === "orb" && colorObj}
        <ObjectFlagPopup id={colorObj.id} trig={colorObj.trig} freeGroup={nextFreeGroup} on:change={(e) => applyEdit((o) => (o.trig = e.detail), true)} on:close={() => (flagPopup = "")} />
    {/if}
    {#if objectOptionsOpen && colorObj}
        <ObjectOptionsPopup
            flags={colorObj.optionFlags}
            on:change={(e) => applyEdit((o) => (o.optionFlags = e.detail), true)}
            on:colour={() => { objectOptionsOpen = false; editMenuOpen = true }}
            on:close={() => (objectOptionsOpen = false)}
        />
    {/if}
    {#if editMenuOpen && colorObj}
        <EditObjectPopup
            object={colorObj}
            tintable={colorTintable}
            freeChannel={nextFreeChannel}
            channelColours={ChannelColours}
            on:edit={(Event_) => applyEdit(Event_.detail, true, true)}
            on:channel={(Event_) => ShareChannelColour(Event_.detail.channel, Event_.detail.hex)}
            on:split={SplitText}
            on:picker={(Event_) => {
                // the colour square opens the same colour bars as the colour button of the tool grid
                editMenuOpen = false
                currentChannel = Event_.detail ? ColorChannel.Detail : ColorChannel.Main
                colorPanel = "col"
                resetHsv()
            }}
            on:close={() => (editMenuOpen = false)}
        />
    {/if}
    {#if baseColorOpen && colorObj}
        <BaseColorPopup
            mainChannel={colorObj.mainChannel}
            detailChannel={colorObj.detailChannel}
            freeChannel={nextFreeChannel}
            channelColours={ChannelColours}
            canEditChannels={isAdminUser}
            on:colour={(e) => SaveChannelColour(e.detail.channel, e.detail.hex)}
            on:change={(e) => applyEdit((o) => { o.mainChannel = e.detail.mainChannel; o.detailChannel = e.detail.detailChannel }, true)}
            on:close={() => (baseColorOpen = false)}
        />
    {/if}
    {#if groupPopupOpen && colorObj}
        <GroupPopup
            object={colorObj}
            single={multiCount <= 1 && pendingObjectCount <= 1}
            freeGroup={nextFreeGroup}
            freeLayer={nextFreeLayer}
            freeChannel={nextFreeEnterChannel}
            {groupUsage}
            on:options={() => { groupPopupOpen = false; objectOptionsOpen = true }}
            on:edit={(e) => applyEdit(e.detail, true, true)}
            on:close={() => (groupPopupOpen = false)}
        />
    {/if}
    {#if startPosOpen && TriggerTarget?.id === 31}
        <StartPosPopup
            mode={TriggerTarget.startMode}
            speed={TriggerTarget.startSpeed}
            trig={TriggerTarget.trig}
            on:change={(e) => ChangeTrigger(e.detail)}
            on:close={() => (startPosOpen = false)}
        />
    {/if}
</div>

{#if (ActiveShapeMode === ShapeMode.Scale || ActiveShapeMode === ShapeMode.ScaleXY) && (hasSelection || HasShapeTarget())}
    <div class="shape_panel" style="left: {ShapeBox.Left + ShapeBox.Width / 2}px; top: {Math.max(ActiveShapeMode === ShapeMode.Scale ? 70 : 110, ShapeBox.Top - 10)}px">
        <button class="shape_lock invis_button wiggle_button" aria-label="Lock position" title={ScaleLockPosition ? "Position locked" : "Position unlocked"} on:click={() => (ScaleLockPosition = !ScaleLockPosition)}><img draggable="false" src={ScaleLockPosition ? "/editor/edit/warpLockOnBtn.png" : "/editor/edit/warpLockOffBtn.png"} alt="" /></button>
        {#if ActiveShapeMode === ShapeMode.Scale}
            <div class="shape_row">
                <GDText font="gold" text="Scale:" size={26} />
                <GDNumberField Value={ShapeValues.Scale} on:commit={(Event_) => ApplyShapeChange("scale", Event_.detail, true)} />
                <button class="shape_reset invis_button wiggle_button" aria-label="Reset" title="Reset" on:click={() => ResetShapePart("scale")}><img draggable="false" src="/editor/edit/replayBtn.png" alt="" /></button>
            </div>
            <div class="shape_slider"><GDSlider variant="move" height={20} value={ScaleToSlider(ShapeValues.Scale)} on:input={(Event_) => SliderSetShape("scale", Event_.detail)} /></div>
        {:else}
            <div class="shape_row">
                <GDText font="gold" text="ScaleY:" size={26} />
                <GDNumberField Value={ShapeValues.ScaleY} on:commit={(Event_) => ApplyShapeChange("y", Event_.detail, true)} />
                <button class="shape_reset invis_button wiggle_button" aria-label="Reset" title="Reset" on:click={() => ResetShapePart("y")}><img draggable="false" src="/editor/edit/replayBtn.png" alt="" /></button>
            </div>
            <div class="shape_slider"><GDSlider variant="move" height={20} value={ScaleToSlider(ShapeValues.ScaleY)} on:input={(Event_) => SliderSetShape("y", Event_.detail)} /></div>
            <div class="shape_row">
                <GDText font="gold" text="ScaleX:" size={26} />
                <GDNumberField Value={ShapeValues.ScaleX} on:commit={(Event_) => ApplyShapeChange("x", Event_.detail, true)} />
                <button class="shape_reset invis_button wiggle_button" aria-label="Reset" title="Reset" on:click={() => ResetShapePart("x")}><img draggable="false" src="/editor/edit/replayBtn.png" alt="" /></button>
            </div>
            <div class="shape_slider"><GDSlider variant="move" height={20} value={ScaleToSlider(ShapeValues.ScaleX)} on:input={(Event_) => SliderSetShape("x", Event_.detail)} /></div>
        {/if}
    </div>
{/if}

{#if ActiveShapeMode === ShapeMode.Warp && (hasSelection || HasShapeTarget()) && WarpCornerPoints.length === 4}
    <div class="shape_overlay">
        <div class="warp_row" style="left: {ShapeBox.Left + ShapeBox.Width / 2}px; top: {Math.max(40, ShapeBox.Top - 56)}px">
            <button class="invis_button wiggle_button" aria-label="Lock position" title={ScaleLockPosition ? "Position locked" : "Position unlocked"} on:click={() => (ScaleLockPosition = !ScaleLockPosition)}><img draggable="false" src={ScaleLockPosition ? "/editor/edit/warpLockOnBtn.png" : "/editor/edit/warpLockOffBtn.png"} alt="" /></button>
            <button class="invis_button wiggle_button" aria-label="Anchor opposite side" title={WarpAnchor ? "Opposite side stays in place" : "Scale around the centre"} on:click={() => (WarpAnchor = !WarpAnchor)}><img draggable="false" src={WarpAnchor ? "/editor/edit/warpAnchorOnBtn.png" : "/editor/edit/warpAnchorOffBtn.png"} alt="" /></button>
            <button class="invis_button wiggle_button" aria-label="Snap to steps" title="Snap" on:click={() => (WarpGrid = !WarpGrid)}><img draggable="false" src={WarpGrid ? "/editor/edit/warpGridOnBtn.png" : "/editor/edit/warpGridOffBtn.png"} alt="" /></button>
            <button class="invis_button wiggle_button" aria-label="Rotate handle" title="Rotate handle" on:click={() => (WarpRotate = !WarpRotate)}><img draggable="false" src={WarpRotate ? "/editor/edit/warpRotateOnBtn.png" : "/editor/edit/warpRotateOffBtn.png"} alt="" /></button>
        </div>
                <img class="shape_handle" draggable="false" src="/editor/edit/warpBtn_02.png" alt="" style="left: {WarpCornerPoints[0].X}px; top: {WarpCornerPoints[0].Y}px" on:pointerdown={(Event_) => BeginShapeDrag(Event_, "corner", [0])} on:pointermove={MoveShapeDrag} on:pointerup={EndShapeDrag} on:pointercancel={EndShapeDrag} />
        <img class="shape_handle" draggable="false" src="/editor/edit/warpBtn_02.png" alt="" style="left: {WarpCornerPoints[1].X}px; top: {WarpCornerPoints[1].Y}px" on:pointerdown={(Event_) => BeginShapeDrag(Event_, "corner", [1])} on:pointermove={MoveShapeDrag} on:pointerup={EndShapeDrag} on:pointercancel={EndShapeDrag} />
        <img class="shape_handle" draggable="false" src="/editor/edit/warpBtn_02.png" alt="" style="left: {WarpCornerPoints[2].X}px; top: {WarpCornerPoints[2].Y}px" on:pointerdown={(Event_) => BeginShapeDrag(Event_, "corner", [2])} on:pointermove={MoveShapeDrag} on:pointerup={EndShapeDrag} on:pointercancel={EndShapeDrag} />
        <img class="shape_handle" draggable="false" src="/editor/edit/warpBtn_02.png" alt="" style="left: {WarpCornerPoints[3].X}px; top: {WarpCornerPoints[3].Y}px" on:pointerdown={(Event_) => BeginShapeDrag(Event_, "corner", [3])} on:pointermove={MoveShapeDrag} on:pointerup={EndShapeDrag} on:pointercancel={EndShapeDrag} />
        <img class="shape_handle" draggable="false" src="/editor/edit/warpBtn_02.png" alt="" style="left: {(WarpCornerPoints[0].X + WarpCornerPoints[1].X) / 2}px; top: {(WarpCornerPoints[0].Y + WarpCornerPoints[1].Y) / 2}px" on:pointerdown={(Event_) => BeginShapeDrag(Event_, "edge", [0, 1])} on:pointermove={MoveShapeDrag} on:pointerup={EndShapeDrag} on:pointercancel={EndShapeDrag} />
        <img class="shape_handle" draggable="false" src="/editor/edit/warpBtn_02.png" alt="" style="left: {(WarpCornerPoints[2].X + WarpCornerPoints[3].X) / 2}px; top: {(WarpCornerPoints[2].Y + WarpCornerPoints[3].Y) / 2}px" on:pointerdown={(Event_) => BeginShapeDrag(Event_, "edge", [2, 3])} on:pointermove={MoveShapeDrag} on:pointerup={EndShapeDrag} on:pointercancel={EndShapeDrag} />
        <img class="shape_handle" draggable="false" src="/editor/edit/warpBtn_02.png" alt="" style="left: {(WarpCornerPoints[0].X + WarpCornerPoints[2].X) / 2}px; top: {(WarpCornerPoints[0].Y + WarpCornerPoints[2].Y) / 2}px" on:pointerdown={(Event_) => BeginShapeDrag(Event_, "edge", [0, 2])} on:pointermove={MoveShapeDrag} on:pointerup={EndShapeDrag} on:pointercancel={EndShapeDrag} />
        <img class="shape_handle" draggable="false" src="/editor/edit/warpBtn_02.png" alt="" style="left: {(WarpCornerPoints[1].X + WarpCornerPoints[3].X) / 2}px; top: {(WarpCornerPoints[1].Y + WarpCornerPoints[3].Y) / 2}px" on:pointerdown={(Event_) => BeginShapeDrag(Event_, "edge", [1, 3])} on:pointermove={MoveShapeDrag} on:pointerup={EndShapeDrag} on:pointercancel={EndShapeDrag} />
        <img class="shape_handle" draggable="false" src="/editor/edit/warpBtn_01.png" alt="" style="left: {ShapeBox.Left + ShapeBox.Width / 2 + WarpPivot.X}px; top: {ShapeBox.Top + ShapeBox.Height / 2 + WarpPivot.Y}px" on:pointerdown={(Event_) => BeginShapeDrag(Event_, "pivot")} on:pointermove={MoveShapeDrag} on:pointerup={EndShapeDrag} on:pointercancel={EndShapeDrag} />
        {#if WarpRotate}
            {#each RotateEdges(WarpCornerPoints) as EdgeCorners}
                <img
                    class="shape_handle"
                    draggable="false"
                    src="/editor/edit/warpBtn_03.png"
                    alt=""
                    style="left: {RotateHandlePoint(EdgeCorners).X}px; top: {RotateHandlePoint(EdgeCorners).Y}px; transform: translate(-50%, -50%) rotate({RotateHandlePoint(EdgeCorners).Angle}deg)"
                    on:pointerdown={(Event_) => BeginShapeDrag(Event_, "rotate")}
                    on:pointermove={MoveShapeDrag}
                    on:pointerup={EndShapeDrag}
                    on:pointercancel={EndShapeDrag}
                />
            {/each}
        {/if}
    </div>
{/if}

{#if RotateGizmoOn && PreviewCanTurnFreely()}
    <div class="shape_overlay">
        <div class="rotate_ring" style="left: {RotateGizmoCentre.X}px; top: {RotateGizmoCentre.Y}px; width: {RotateGizmoRadius * 2}px; height: {RotateGizmoRadius * 2}px"></div>
        <img
            class="shape_handle rotate_knob"
            draggable="false"
            src={RotateKnobHeld ? "/editor/edit/rotationControlBtn02.png" : "/editor/edit/rotationControlBtn01.png"}
            alt=""
            style="left: {RotateGizmoCentre.X + Math.cos((RotateGizmoAngle * Math.PI) / 180) * RotateGizmoRadius}px; top: {RotateGizmoCentre.Y + Math.sin((RotateGizmoAngle * Math.PI) / 180) * RotateGizmoRadius}px"
            on:pointerdown={BeginKnobDrag}
            on:pointermove={MoveKnobDrag}
            on:pointerup={EndKnobDrag}
            on:pointercancel={EndKnobDrag}
        />
        <div class="rotate_readout" style="left: {RotateGizmoCentre.X + Math.cos((RotateGizmoAngle * Math.PI) / 180) * RotateGizmoRadius + 120}px; top: {RotateGizmoCentre.Y + Math.sin((RotateGizmoAngle * Math.PI) / 180) * RotateGizmoRadius}px">
            <GDNumberField Value={RotateGizmoAngle} on:commit={(Event_) => SetPreviewRotation(Event_.detail)} />
            <button class="shape_reset invis_button wiggle_button" aria-label="Reset" title="Reset" on:click={() => SetPreviewRotation(0)}><img draggable="false" src="/editor/edit/replayBtn.png" alt="" /></button>
        </div>
    </div>
{/if}

<style>
    :root {
        --menu-height: calc(360px * var(--wscale, 1));
        --tray-rows: 2;
        --font-small: 24px;
        --font-medium: 32px;
        --font-large: 48px;
        --side-panel-icon-size: calc(56px * var(--wscale, 1));
        --icon-padding: 15px;
        --grid-button-size: 92px;
        --grid-gap: 16px;

        --tab-width: 170px;

        --timer-scale: 1;

        --timer-font: 70px;

        --color-button-enable: linear-gradient(
            rgb(183, 247, 130),
            rgb(64, 117, 48)
        );
    }

    /* tall desktop screens: three rows of objects */
    @media screen and (min-height: 960px) and (min-width: 900px) {
        :root {
            --menu-height: calc(420px * var(--wscale, 1));
            --tray-rows: 3;
        }
    }

    @media screen and (max-height: 800px) {
        :root {
            --menu-height: 250px;
            --font-small: 20px;
            --font-medium: 30px;
            --font-large: 40px;
            --side-panel-icon-size: 38px;
            --timer-scale: 0.678571429;
            --grid-button-size: 64px;
            --grid-gap: 12px;
            --timer-font: 40px;
        }
    }

    @media screen and (max-height: 375px) {
        :root {
            --menu-height: 170px;
            --font-small: 18px;
            --font-medium: 24px;
            --font-large: 32px;
            --side-panel-icon-size: 38px;
            --icon-padding: 5px;
            --timer-scale: 0.5;
            --grid-button-size: 50px;
            --grid-gap: 10px;
            --timer-font: 24px;
        }
    }

    @media screen and (orientation: landscape) and (max-height: 600px) {
        .menu {
            grid-template-columns: auto 1fr 20vw !important;
            height: min(var(--menu-height), 40vh) !important;
        }

    .place_button,
        .delete_button {
            width: min(20vw, 220px) !important;
            min-width: 116px !important;
            max-width: 20vw !important;
            font-size: 22px !important;
            -webkit-text-stroke: 1px black;
        }

        .timer {
            font-size: 24px !important;
        }

        .side_panel {
            min-width: 80px !important;
            min-height: 80px !important;
        }


        .login_requirement_message {
            max-height: 25vh;
            font-size: calc(var(--font-medium) - 6px) !important;
        }

        .loading {
            width: 100%;
            height: 100px !important;
            margin: 10px;
            overflow-x: hidden;
        }
    }

    .timer {
        justify-self: center;
        opacity: 1;
        /* font-size: var(--font-large); */

        text-shadow: 0 0 4px black;
    }

    @media screen and (max-width: 600px) {
        :root {
            --grid-button-size: 48px;
            --font-medium: 18px;
        }
    }

    @media screen and (max-width: 1000px), screen and (max-height: 600px) {
        .colors_tab_container {
            grid-template-areas:
                "channels channels"
                "buttons buttons" !important;

            grid-template-columns: 1fr 1fr !important;
            grid-template-rows: 30px auto !important;
            overflow: hidden !important;
            gap: 2px !important;
        }

        .colors_tab_channels_container {
            flex-direction: row !important;
        }

        .colors_tab_labels_container {
            grid-template-columns: 70% 30% !important;
            grid-template-rows: 100% 0px !important;
            flex-direction: row !important;
            height: 100% !important;
        }

        .colors_tab_labels {
            border-radius: 6px 0px 0px 6px !important;
        }
        .blending_toggle {
            border-radius: 0px 6px 6px 0px !important;
            font-size: var(--font-small);
        }
    }

    * {
        -webkit-user-drag: none;
        -webkit-tap-highlight-color: rgba(255, 255, 255, 0);
    }

    ::-webkit-scrollbar {
        width: 15px;
        height: 15px;
    }
    ::-webkit-scrollbar-thumb {
        border-radius: 8px;
        background-color: #c3c3c3;
        border: 2px solid #eee;
    }

    ::-webkit-scrollbar-track {
        -webkit-box-shadow: inset 0 0 6px rgba(0, 0, 0, 0.2);
        box-shadow: inset 0 0 6px rgba(0, 0, 0, 0.2);
    }

    .editor {
        width: 100%;
        height: inherit;
        display: flex;
        flex-direction: column;
        justify-content: flex-end;
        align-items: center;
        position: fixed;
    }
    .editor > .pixi_canvas {
        touch-action: none; /* the map handles its own drag / pinch / swipe gestures */
        position: fixed;
        inset: 0;
        width: 100%;
        height: 100%;
        display: inline-block;
        z-index: 0;
    }

    .menu {
        width: 100%;
        height: min(var(--menu-height), 36vh);
        display: grid;
        grid-auto-columns: 1fr;
        grid-template-columns: auto 1fr auto;
        grid-template-rows: minmax(0, 1fr) 0px;
        grid-template-areas:
            "menu buttons placev"
            "menu placeh placeh";
        column-gap: var(--grid-gap);
        z-index: 20;
        isolation: isolate;
        padding: var(--grid-gap);
        padding-bottom: calc(var(--grid-gap) + env(safe-area-inset-bottom, 0px));

        /* pinned to the bottom edge: its place never depends on the flex layout / browser bars */
        position: fixed;
        left: 0;
        bottom: 0;
        /* the reference editor toolbox: one full-width black bar at 75% */
        background-color: rgba(0, 0, 0, 0.75);
        animation-name: menu_in;
        animation-duration: 0.24s;
        animation-timing-function: cubic-bezier(0.2, 0.8, 0.2, 1);
    }

    @keyframes menu_in {
        0% {
            opacity: 0;
            transform: translateY(100%);
        }
        100% {
            opacity: 1;
            transform: translateY(0%);
        }
    }

    .login_requirement_message {
        width: calc(100% - 32px);
        height: 300px;
        z-index: 10;
        display: flex;
        margin: 16px;
        background-color: #000c;
        border-radius: 16px;
        padding: var(--font-large); /* ?? */
        justify-content: center;
        flex-direction: column;
        gap: 10px;
        align-items: center;
        font-family: Pusab, Helvetica, sans-serif;
        color: white;
        font-size: calc(var(--font-large) - 6px);
        backdrop-filter: blur(24px);
        -webkit-backdrop-filter: blur(24px);
        text-align: center;
    }

    .count_down_message {
        width: calc(100% - 32px);
        height: fit-content;
        min-height: 100px;
        max-height: 25vh;
        z-index: 10;
        display: flex;
        margin: 20px;

        background-color: #000c;
        border-radius: 16px;

        justify-content: center;

        align-items: center;

        backdrop-filter: blur(24px);
        -webkit-backdrop-filter: blur(24px);
        margin-top: 5px;
        overflow: hidden;
    }

    @keyframes slide {
        0% {
            transform: translateX(-100%);
        }

        100% {
            transform: translateX(0%);
        }
    }

    .count_down_content {
        width: fit-content;
        display: grid;
        grid-template-columns: 30% 80%;
        margin: 20px;
        flex-direction: row;
        animation-name: slide;

        animation-duration: 5s;
        animation-timing-function: cubic-bezier(0, 0.3, 0.3, 1);
    }

    .count_down_text {
        display: flex;
        flex-direction: column;
        justify-content: center;
        gap: 15px;
        align-items: center;
        max-height: inherit;
    }

    .loading {
        width: 100%;
        height: 90%;
        margin: 10px;
        overflow: hidden;
        display: flex;
        justify-content: center;
        align-items: center;
    }
    .loading_icon {
        height: 100%;
        width: auto;
        object-fit: contain;
        -webkit-mask-image: linear-gradient(
            90deg,
            #00000000 15%,
            #fff 50%,
            #00000000 80%
        );
        mask-image: linear-gradient(
            90deg,
            #00000000 15%,
            #fff 50%,
            #00000000 80%
        );
    }

    .user_counter {
        display: flex;
        flex-direction: row;
        justify-content: center;
        align-items: center;
        gap: 15px;

        margin: 10px;
        font-family: Cabin, sans-serif;
        color: white;
        font-size: calc(var(--font-large) - 10px);
        text-align: center;
        min-width: 50vw;
    }

    .livestream_link {
        position: fixed;
        z-index: 12;
        left: 50%;
        transform: translateX(-50%);
        top: calc(
            env(safe-area-inset-top, 0px) + var(--corner-gap) + var(--corner-size) + 6px
        );
        max-width: min(560px, calc(100vw - 24px));
        box-sizing: border-box;
        padding: 5px 16px;
        background-color: #000c;
        border-radius: 16px;
        backdrop-filter: blur(24px);
        -webkit-backdrop-filter: blur(24px);
        font-family: Cabin, sans-serif;
        font-size: var(--font-small);
        color: white;
        text-align: center;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .livestream_link > a {
        color: rgb(98, 192, 255);
        text-decoration: none;
    }
    .livestream_link > a:hover {
        text-decoration: underline;
    }

    .menu_panel {
        /* like the reference editor toolbox: black at 75%, no blur */
        background-color: transparent;
        border-radius: 0;
        box-shadow: none;
        /* GD's edit_vLine separator between the Build / Edit / Delete tabs and the objects */
        position: relative;
    }
    .menu_panel::after {
        content: "";
        position: absolute;
        right: calc(var(--grid-gap) / -2 - 4px);
        top: 8%;
        height: 84%;
        width: 6px;
        background: url(/frames/GJ_GameSheet03/edit_vLine_001.png) center / 100% 100% no-repeat;
        pointer-events: none;
    }

    .side_panel {
        min-width: min(120px, 10vh);
        padding-inline: 6px;
        box-sizing: border-box;
        gap: 6px;
        height: 100%;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        align-items: center;
        padding-top: var(--icon-padding);
        padding-bottom: var(--icon-padding);
        grid-area: menu;
        align-self: start;
    }
    .side_panel_button_icon {
        width: var(--side-panel-icon-size);
    }
    .side_panel.menu_panel > button {
        position: relative;
    }

    .dots {
        display: flex;
        flex-direction: row;
        margin-top: 5px;
    }

    .dot {
        height: 6px;
        width: 6px;
        background-color: rgb(255, 255, 255, 0.5);
        border-radius: 50%;
        display: inline-block;
        margin: 3px;
        transition: 0.3s;
    }
    #dot_on {
        background-color: rgb(255, 255, 255);
        transform: scale(1.2);
        transition: 0.1s;
    }
    .radial_timer {
        position: absolute;
        width: calc(var(--timer-scale) * 24px);
        height: calc(var(--timer-scale) * 24px);
        bottom: 0;
        right: 0;
        border-radius: 50%;
        /* backdrop-filter: blur(12px); */
        border: calc(var(--timer-scale) * 3.5px) solid white;
        background: conic-gradient(white 30deg, #000a 30deg 360deg);
    }

    .buttons_panel {
        width: 100%;
        min-width: 400px;
        height: 100%;
        display: grid;
        grid-template-rows: auto 1fr;
        grid-template-areas: "tabs" "container";
        gap: 0px 0px;
        grid-area: buttons;
        position: relative;
    }

    /* the tab strip floats right above the panel. It is as wide as its tabs and centred on the panel; when the
       tabs do not fit it is as wide as the panel and scrolls sideways. */
    .tabs {
        position: absolute;
        grid-area: auto; /* measured from the panel itself, not from a grid row */
        top: 0;
        left: 0;
        right: 0;
        margin-inline: auto;
        width: fit-content;
        max-width: calc(100% - 16px);
        transform: translateY(-100%);
        display: flex;
        justify-content: flex-start;
        align-items: flex-end;
        gap: 4px;
        overflow-x: auto;
        overflow-y: hidden;
        scrollbar-width: none;
        -webkit-overflow-scrolling: touch;
        touch-action: pan-x;
    }
    .tab_button {
        height: 32px;
        max-width: 250px;
        flex: 1 0 auto;
        background-color: #000c;
        border-radius: 16px 16px 0 0;
        margin: 0 8px 0 0;
        font-family: Pusab, Helvetica, sans-serif;
        -webkit-text-stroke: 1.5px black;
        color: white;
        font-size: var(--font-small);
        /* no transition: the tabs must never animate / bounce when switching */
        transition: none;
        backdrop-filter: blur(30px);
        -webkit-backdrop-filter: blur(30px);
    }
    /* Edit tabs (Transform / Layers / Colors): same size selected or not, only the brightness changes */
    .tabs .edit_tab_button {
        height: 36px;
        margin-top: 0;
        opacity: 0.55;
        transform: none !important;
    }
    .tabs .edit_tab_button.active {
        opacity: 1;
        background-color: #000f;
    }

    .obj_tab_button {
        background-color: transparent;
        background-image: url("/ui/GJ_button_04-category-clean.png");
        background-repeat: no-repeat;
        background-position: center;
        background-size: 100% 100%;
        border-radius: 0;
        backdrop-filter: none;
        -webkit-backdrop-filter: none;
        opacity: 0.78;
        filter: saturate(0.82);
        min-width: 42px;
        padding: 0 4px;
        position: relative;
        z-index: 2;
    }
    /* selected category: the tab AND its icon darken together, like the selected object cell */
    .obj_tab_button.active {
        opacity: 1;
        filter: brightness(0.5);
        z-index: 3;
    }
    .tab_button .obj_tab_icon {
        width: auto;
        height: auto;
        max-width: 5vw;
        max-height: 80%;
        object-fit: contain;
        vertical-align: middle;
        margin: 3px;
    }
    .tabs .obj_tab_button .obj_tab_icon {
        max-width: 100%;
        max-height: 100%;
        width: auto;
        height: auto;
        margin: 0;
        display: block;
        pointer-events: none;
    }
    /* category tabs: finger-sized (--tab-size, set from the screen width), keeping the art's own 2:1 shape. */
    .tabs::-webkit-scrollbar {
        display: none;
    }
    /* the tab art is 256x128: keep that 2:1 shape instead of stretching it into a square */
    .tabs .obj_tab_button {
        flex: 0 0 calc(var(--tab-size, 44px) * 1.6);
        width: calc(var(--tab-size, 44px) * 1.6);
        height: calc(var(--tab-size, 44px) * 0.8);
        min-width: calc(var(--tab-size, 44px) * 1.6);
        min-height: calc(var(--tab-size, 44px) * 0.8);
        max-width: calc(var(--tab-size, 44px) * 1.6);
        aspect-ratio: 2 / 1;
        background-size: 100% 100%;
        /* no size change / transition between selected and unselected: nothing moves or bounces */
        transition: none;
        transform: none !important;
        margin: 0;
        padding: 0;
        box-sizing: border-box;
        display: flex;
        align-items: center;
        justify-content: center;
        align-self: flex-end;
    }
    .tabs .obj_tab_button .obj_tab_icon {
        width: auto;
        height: 62%;
        max-width: 60%;
        max-height: none;
        margin: 0;
        transform: translateY(calc(22% - 1px));
        display: block;
        object-fit: contain;
        pointer-events: none;
    }
    .tabs .obj_tab_button .obj_tab_art {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        opacity: 0.8;
        pointer-events: none;
    }
    .tabs .obj_tab_button .obj_tab_art.selected {
        opacity: 1;
        filter: brightness(0.55);
    }
    .tabs .obj_tab_button:has(.obj_tab_art) {
        position: relative;
        background-image: none;
    }
    /* the edit tabs (Transform / Layers / Colors) keep their own layout */
    .tabs .edit_tab_button {
        align-self: flex-end;
        flex: 0 0 auto;
        min-width: 96px;
        padding: 0 14px;
    }

    .portrait_button_container {
        display: flex;
        align-items: center;
        justify-content: center;

        width: 100%;
        height: 100%;
        overflow: hidden;
        cursor: pointer;
    }

    .portrait_button {
        position: absolute;
        height: auto;
        width: auto;
        transition: all 0.2s;
    }

    .edit_info_text {
        font-family: Pusab, Helvetica, sans-serif;
        -webkit-text-stroke: 1.5px black;
        color: white;
        font-size: var(--font-medium);
        display: flex;
        justify-content: center;
        grid-area: text;
        align-items: center;
    }
    .edit_info_text2 {
        font-size: var(--font-small);
        opacity: 0.5;
        color: white;
        font-family: Cabin, sans-serif;
        grid-area: text2;
        display: flex;
        justify-content: center;
        align-items: center;
        font-style: italic;
        padding: var(--grid-gap);
        text-align: center;
    }
    .objects_grid_container {
        overflow-x: hidden;
        overflow-y: auto;
        -webkit-overflow-scrolling: touch;
        position: relative;
        grid-area: container;
        height: 100%;
        min-height: 0;
        isolation: isolate;
    }
    .build_objects_grid {
        display: flex;
        flex-direction: column;
        gap: 5px;
        overflow: hidden;
    }
    .object_search {
        flex: 0 0 30px;
        align-self: center;
        width: min(380px, calc(100% - 20px));
        height: 30px;
        min-height: 30px;
        box-sizing: border-box;
        border: 2px solid #111;
        border-radius: 8px;
        padding: 3px 10px;
        color: #fff;
        background: rgba(7, 22, 38, 0.96);
        box-shadow: inset 0 1px 0 #ffffff50, 0 2px 4px #0008;
        font: 14px ChatFont, sans-serif;
        outline: 1px solid #bfc4d0;
        user-select: text;
        -webkit-user-select: text;
        position: relative;
        z-index: 3;
    }
    .object_search::placeholder { color: #d2d6df; opacity: 0.75; }
    .build_objects_grid .objects_grid {
        flex: 1;
        height: auto;
        min-height: 0;
        overflow-y: auto;
        overflow-x: hidden;
        align-content: flex-start;
        scrollbar-gutter: stable;
    }
    .object_search_empty {
        width: 100%;
        padding: 18px 8px;
        color: #e7e9f1;
        text-align: center;
        font: 15px ChatFont, sans-serif;
        opacity: 0.78;
        text-shadow: 0 1px 2px #000;
    }
    .objects_grid {
        width: 100%;
        display: flex;
        height: 100%;
        flex-wrap: wrap;
        justify-content: center;
    }
    .obj_buttons_container {
        display: flex;
        position: relative;
        height: fit-content;
        width: 100%;
        justify-content: center;
        flex-wrap: wrap;
        align-content: flex-start;
        isolation: isolate;
    }
    .grid_padding {
        padding: var(--grid-gap);
        gap: 10px;
    }

    .delete_menu_text {
        flex: 1 1 auto;
        text-align: center;
    }
    .delete_menu {
        width: 100%;
        height: 100%;
        padding: 10px;
        gap: 12px;
        display: flex;
        justify-content: center;
        align-items: center;
        font-family: Pusab, Helvetica, sans-serif;
        color: white;
        font-size: calc(var(--font-medium));
        grid-area: container;
        text-align: center;
        -webkit-text-stroke: 1px black;
    }

    .place_button {
        width: clamp(150px, 22vw, 270px);
        height: 100%;
        background-color: #7ade2d;
        border-radius: 18px;
        box-shadow: 0 0 0 4px white inset, 0 0 0 8px black inset,
            4px 4px 0 8px #c6f249 inset, -4px -4px 0 8px #49851b inset;
        font-family: Pusab, Helvetica, sans-serif;
        color: white;
        font-size: clamp(22px, 2.7vw, var(--font-large));
        -webkit-text-stroke: 2px black;
        paint-order: stroke fill;
        line-height: 1;
        justify-self: end;
        grid-area: placev;

        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;
    }
    .delete_button {
        width: clamp(150px, 22vw, 270px);
        height: 100%;
        background-color: #de2d30;
        border-radius: 18px;
        box-shadow: 0 0 0 4px white inset, 0 0 0 8px black inset,
            4px 4px 0 8px #f24980 inset, -4px -4px 0 8px #851b1d inset;
        font-family: Pusab, Helvetica, sans-serif;
        color: white;
        font-size: clamp(22px, 2.7vw, var(--font-large));
        -webkit-text-stroke: 2px black;
        justify-self: end;

        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;
    }
    .obj_button {
        box-sizing: border-box;
        width: calc(var(--grid-button-size) * 0.94);
        height: calc(var(--grid-button-size) * 0.94);
        min-width: calc(var(--grid-button-size) * 0.94);
        min-height: calc(var(--grid-button-size) * 0.94);
        border-radius: 0;
        background: url("/ui/GJ_button_04-clean.png") center / 100% 100% no-repeat;
        box-shadow: none;
        display: flex;
        justify-content: center;
        align-items: center;
        position: relative;
        z-index: 1;
        transform-origin: center;
    }

    .obj_button:disabled {
        opacity: 0.3;
    }

    /* selected object: the square AND the icon darken together */
    #selected_obj_button {
        filter: brightness(0.5);
        outline: none;
        z-index: 2;
    }

    .debug_objectID {
        display: none;
    }

	.obj_info {
		position: absolute;
		top: calc(env(safe-area-inset-top, 0px) + var(--corner-gap) * 2 + var(--corner-size) + 8px);
		left: calc(env(safe-area-inset-left, 0px) + var(--corner-gap) * 2 + var(--corner-size));
		width: min(280px, calc(100vw - var(--corner-size) - var(--corner-gap) * 3));
		font-family: Cabin, sans-serif;
		font-size: calc(var(--font-small) * 0.7);
		text-shadow: 1px 1px 0 #000;
	}
	.obj_info :global(.gdpanel) {
		max-height: 40vh;
	}
	.info_head {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-bottom: 6px;
	}
	.info_title {
		min-width: 0;
		text-shadow: none; /* a shadow shows through the gradient letters and turns them black */
	}
	.info_title span {
		text-shadow: 1px 1px 0 #000;
	}
	.obj_info [data-copy],
	.obj_info :global(.info_line) {
		cursor: pointer;
	}
	.obj_info :global(.copied) {
		filter: brightness(1.6) drop-shadow(0 0 4px #b7ff3c);
	}

    .username_display {
        font-family: Cabin, sans-serif;
        font-size: calc(var(--font-small) * 0.7);
        transform-origin: right;
        transform: scale(1.5);
        text-align: center;
    }

	.info_line {
		display: flex;
		justify-content: space-between;
		align-items: center;
		flex-wrap: wrap;
		gap: 2px 8px;
		width: 100%;
		margin: 0 0 6px 0;
	}

    .info_icon {
        width: auto;
        height: auto;
        max-height: 20px;
        max-width: 40px;
        float: right;
        object-fit: contain;
        vertical-align: middle;
    }

    .color_info {
        width: fit-content;
        height: 20px;
        display: flex;
        flex-direction: row;
        align-items: center;
        gap: 4px;
        row-gap: 50px;
        margin: 0 0 4px 0;
    }

    .color_circle {
        width: 20px;
        height: 20px;
        border-radius: 50%;
        float: right;
        outline: 2px solid white;
    }

    .blending_info {
        width: 20px;
        height: 20px;
        font-family: Pusab, Helvetica, sans-serif;
        color: white;
        font-size: 24px;
        float: right;
        transform: translateY(-3px);
    }

    .opacity_info {
        width: 40px;
        height: 20px;
        font-family: Cabin, Helvetica, sans-serif;
        color: rgba(255, 255, 255, 0.8);
        font-size: 18px;
        float: right;
    }

    .object_comment {
        font-size: 10px;
        position: absolute;
        top: 5px;
        left: 5px;
        text-align: left;
        color: white;
        font-weight: bold;
        text-shadow: 1px 1px 2px black;
    }

    .edit_button,
    .edit_color_button,
    .blending_toggle,
    .colors_tab_labels {
        /* one plain stretched image (like the X button): no slices, so no grid lines */
        border-style: solid;
        border-width: 6px;
        border-color: transparent;
        border-image: none;
        background: url("/ui/GreenButton.png") center / 100% 100% no-repeat border-box;
        box-shadow: none;
        color: white;
        text-shadow: 0 1px 2px #000, 1px 1px 1px #000;
        position: relative;
        z-index: 1;
    }
    .edit_button {
        width: calc(var(--grid-button-size) * 0.92);
        height: calc(var(--grid-button-size) * 0.92);
        min-width: calc(var(--grid-button-size) * 0.92);
        min-height: calc(var(--grid-button-size) * 0.92);
        display: flex;
        justify-content: center;
        align-items: center;
    }

    .edit_button:disabled,
    .edit_color_button:disabled,
    .blending_toggle:disabled {
        opacity: 0.42;
        filter: grayscale(0.6);
    }
    .blending_toggle {
        border-width: 6px;
        border-image-width: 6px;
        min-width: 34px;
    }
    .colors_tab_labels {
        border-width: 5px;
        border-image-width: 5px;
        padding: 0 4px;
    }

    .edit_color_button {
        width: calc(var(--grid-button-size) * 0.82);
        height: calc(var(--grid-button-size) * 0.82);
        display: flex;
        justify-content: center;
        align-items: center;
    }

    .edit_color_button:disabled {
        opacity: 0.3;
    }

    .colors_tab_container {
        display: grid;
        gap: 10px;
        grid-template-rows: minmax(auto, min-content) minmax(auto, min-content);

        grid-template-areas:
            "channels buttons"
            "channels buttons";
        width: 100%;
        height: 100%;
    }

    .colors_tab_channels_container {
        grid-area: channels;
        width: 100%;
        height: 100%;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 5px;
        padding: 5px;
    }

    .colors_tab_labels {
        font-family: Pusab;
        color: white;
        -webkit-text-stroke: 1.5px black;
        paint-order: stroke fill;
        font-size: calc(var(--font-small) * 0.85);
        line-height: 1;
        white-space: nowrap;
        overflow: hidden;
        min-width: 0;

        display: flex;
        flex-direction: row;
        justify-content: center;
        align-items: center;
        text-align: center;
        border-radius: 6px 6px 0px 0px;
        background-image: url("/ui/EmptyButtonGreen.png");
        background-size: 100% 100%;
    }

    .colors_tab_labels_container {
        display: grid;
        grid-template-rows: 60% 40%;
        flex-direction: column;
        height: 100%;
        width: 100%;
        opacity: 0.3;
        padding: 0;
        gap: 2px;
    }

    .blending_toggle {
        border-radius: 0px 0px 6px 6px;
        display: flex;
        justify-content: center;
        align-items: center;

        font-family: Pusab, Helvetica, sans-serif;
        color: white;
        font-size: calc(var(--font-small) * 0.7);
        -webkit-text-stroke: 1.5px black;
        paint-order: stroke fill;
        line-height: 1;
        text-align: center;
        white-space: nowrap;
        padding: 0 !important;

        width: 100%;
        text-overflow: clip;
        overflow: hidden;
    }

    .colors_buttons_container {
        height: 100%;
        width: 100%;
        grid-area: buttons;
        display: flex;
        flex-direction: column;
        overflow-y: auto;
        padding-bottom: 14px;
    }

    .colors_palette_container {
        grid-area: palette;
        width: 100%;
        height: 100%;
        display: flex;
        flex-wrap: wrap;
        gap: 10px;
        justify-content: center;
    }

    .editor_layer_row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: center;
        gap: 4px 6px;
        margin-top: 6px;
    }
    .elayer_btn {
        min-width: 30px;
        height: 28px;
        padding: 0 8px;
        border-radius: 6px;
        border: 2px solid #000;
        background: #2a3550;
        color: #fff;
        font-family: Pusab, Helvetica, sans-serif;
        font-size: 14px;
        cursor: pointer;
    }
    .elayer_btn.active {
        background: #7dff00;
        color: #000;
    }
    .elayer_btn:disabled {
        opacity: 0.4;
    }
    .text_object_input {
        width: min(360px, 90%);
        padding: 4px 8px;
        border-radius: 6px;
        border: 2px solid #000;
        font-family: Pusab, Helvetica, sans-serif;
        font-size: 16px;
        line-height: 2;
    }
    .start_pos_open {
        display: flex;
        justify-content: center;
        margin-top: 6px;
    }
    .zlayers_container {
        display: grid;
        gap: 0px 0px;
        grid-template-areas:
            "buttons"
            "text"
            "text2";
        width: 100%;
        height: auto;
        grid-template-rows: min-content min-content min-content;
    }

    #selected_channel_button {
        opacity: 1;
    }

    .blending_toggle:disabled {
        opacity: 0.3;
    }

    .opacity_slider_container {
        width: 100%;
        height: 100%;

        padding: 10px 20px 10px 20px;

        display: flex;
        justify-content: center;
        align-items: center;
        gap: 8px;
        flex-direction: column;
    }

    .opacity_slider:disabled {
        opacity: 0.3;
    }

    .opacity_slider {
        background: none;
        appearance: none;
        width: 100%;
    }

    input[type="range"]::-moz-range-track {
        -moz-appearance: none;
        width: 100%;
        height: 100%;
        background: linear-gradient(to right, #00000000 0%, #ffffffff 100%);
        background-color: none;
        border-radius: 6px;
    }
    input[type="range"]::-webkit-slider-runnable-track {
        width: 100%;
        height: 100%;
        background: linear-gradient(to right, #00000000 0%, #ffffffff 100%);
        background-color: none;
        border-radius: 6px;
        -webkit-appearance: none;
    }

    .hsv_picker { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 6px 0; }
    .hsv_row { display: flex; align-items: center; gap: 4px; color: #fff; font-size: 12px; }
    .hsv_row input { width: 80px; }
    .hex_input { width: 70px; font-family: monospace; text-transform: lowercase; }
    .duplicate_label {
        font-family: "Pusab", sans-serif;
        color: #fff;
        font-size: 14px;
        -webkit-text-stroke: 2px #000;
        paint-order: stroke fill;
    }
    .cancel_pending {
        position: absolute;
        right: 12px;
        bottom: calc(100% + 56px);
        height: 40px;
        padding: 0 20px;
        z-index: 5;
        font: 16px/1 Pusab, ChatFont, sans-serif;
        color: #fff;
        -webkit-text-stroke: 1px #000;
        paint-order: stroke fill;
    }
    .cancel_pending:disabled {
        opacity: 0.5;
    }

    /* rectangle drawn while selecting many objects with swipe */
    .marquee {
        position: fixed;
        z-index: 8;
        pointer-events: none;
        box-sizing: border-box;
        border: 1px solid #39ff4a;
        background: none;
    }
    .multi_info {
        padding: 4px 10px 0;
        text-align: center;
        font: 13px Cabin, sans-serif;
        color: #39ff88;
        text-shadow: 0 1px 2px #000;
    }

    .tab_button::before {
        box-shadow: 0 0 0 300px rgba(#95a, 0.75);
    }

    .edit_button > .button_icon {
        object-fit: fill;
        max-width: 60%;
        max-height: 60%;
        width: auto;
        height: auto;
    }

    .obj_button > .button_icon {
        position: absolute;
        inset: 0;
        margin: auto;
        display: block;
        width: 60%;
        height: 60%;
        max-width: none;
        max-height: none;
        object-fit: contain;
        transform: none;
        pointer-events: none;
    }

    .invis_button {
        cursor: pointer;
    }


    .color_icon {
        width: 85%;
        height: 85%;
        border-radius: 10%;
        border: 2px solid white;
    }

    /* ---------- object tray: 2 rows, pages side by side, swipe to scroll ---------- */
    .build_objects_grid .tray {
        flex: 1;
        min-height: 0;
        display: flex;
        align-items: center;
        gap: 4px;
        padding: 0 4px 4px;
    }
    .build_objects_grid .tray .objects_grid {
        flex: 1;
        min-width: 0;
        height: 100%;
        display: block;
        overflow-x: auto;
        overflow-y: hidden;
        scrollbar-width: none;
        scrollbar-gutter: auto;
        scroll-snap-type: x proximity;
        -webkit-overflow-scrolling: touch;
    }
    .build_objects_grid .tray .objects_grid::-webkit-scrollbar {
        display: none;
    }
    .build_objects_grid .tray .obj_buttons_container {
        display: grid;
        /* --cell / --rows are computed in the script from the real height of the list */
        grid-template-rows: repeat(var(--rows, 2), var(--cell, 64px));
        grid-auto-flow: column;
        grid-auto-columns: var(--cell, 64px);
        justify-content: center;
        justify-items: center; /* cells keep their own square size, never stretched by the grid */
        align-items: center;
        align-content: center;
        gap: 8px;
        width: max-content;
        min-width: 100%;
        height: 100%;
        padding: 4px 8px;
        box-sizing: border-box;
    }
    .build_objects_grid .tray .obj_buttons_container > .obj_button {
        flex: none;
        width: var(--cell, 64px);
        height: var(--cell, 64px);
        min-width: var(--cell, 64px);
        min-height: var(--cell, 64px);
        aspect-ratio: 1 / 1;
    }
    .build_objects_grid .tray .obj_button {
        scroll-snap-align: start;
    }
    .build_objects_grid .tray .object_search_empty {
        grid-column: 1 / -1;
        grid-row: 1 / -1;
        align-self: center;
    }

    /* ---- secret swipe button (Transform tab): same GD green button as the other edit buttons ---- */
    .swipe_button {
        color: white;
    }
    .swipe_button > svg {
        width: 80%;
        height: 80%;
        display: block;
        filter: drop-shadow(0 1px 1px #000);
        pointer-events: none;
    }
    /* The button art lives on ::before so only the art can be darkened (pressed in, like the selected object
       cell), while the icon and the ON badge stay crisp. No glow. */
    .swipe_button {
        background: none;
    }
    .swipe_button::before {
        content: "";
        position: absolute;
        inset: -6px; /* the shared button rule draws its art under the 6px transparent border */
        background: url("/ui/GreenButton.png") center / 100% 100% no-repeat;
        z-index: -1;
    }
    .swipe_button.on::before {
        filter: brightness(0.5) saturate(0.9);
    }
    .swipe_button.on > svg {
        transform: translateY(1px);
    }
    .swipe_button.on::after {
        content: "ON";
        position: absolute;
        top: -10px;
        right: -10px;
        min-width: 24px;
        height: 16px;
        padding: 0 4px;
        display: grid;
        place-items: center;
        border: 2px solid #000;
        border-radius: 9px;
        background: #5bd62f;
        color: #fff;
        font: 10px/1 Pusab, ChatFont, sans-serif;
        -webkit-text-stroke: 0.8px #000;
        paint-order: stroke fill;
        pointer-events: none;
    }

    /* ---- Main / Detail / B buttons of the Colors tab ----
       Built from the 3 pieces cut out of GreenButton.png (green_l / green_m / green_r, the same ones GDButton
       uses): the two ends keep their rounded shape and only the middle stretches, so nothing is squashed. */
    .colors_tab_labels,
    .blending_toggle {
        border: 0 !important;
        border-radius: 0 !important;
        background: url("/ui/btn/green_m.png") center / 100% 100% no-repeat !important;
        box-shadow: none !important;
    }
    .colors_tab_labels {
        padding: 0 0.8em !important;
    }
    .colors_tab_labels::before,
    .colors_tab_labels::after,
    .blending_toggle::before,
    .blending_toggle::after {
        content: "";
        position: absolute;
        top: 0;
        height: 100%;
        aspect-ratio: 28 / 80; /* the end pieces are 28x80 */
        background-repeat: no-repeat;
        background-size: 100% 100%;
        pointer-events: none;
        z-index: -1; /* behind the text, above the stretched middle */
    }
    .colors_tab_labels::before,
    .blending_toggle::before {
        left: 0;
        background-image: url("/ui/btn/green_l.png");
    }
    .colors_tab_labels::after,
    .blending_toggle::after {
        right: 0;
        background-image: url("/ui/btn/green_r.png");
    }

    /* ---- Place (GreenButton) and Cancel (RedButton): 3 pieces. The two ends keep their rounded shape (28x80 art),
       only the middle stretches, and it starts where the ends stop, so no square corners show through. ---- */
    .place_button,
    .delete_button,
    .cancel_pending {
        border: 0;
        border-radius: 0;
        box-shadow: none;
        background-color: transparent;
        isolation: isolate;
    }
    /* Cancel: fixed 40px tall, so the caps are exactly 14px wide */
    .cancel_pending {
        background-image: url("/ui/btn/red_l.png"), url("/ui/btn/red_r.png"), url("/ui/btn/red_m.png");
        background-repeat: no-repeat;
        background-position: left center, right center, center;
        background-size: auto 100%, auto 100%, calc(100% - 26px) 100%;
    }
    /* Place: its height depends on the layout, so the caps are measured from the button itself (100cqh) */
    .place_button,
    .delete_button {
        position: relative;
        container-type: size;
        background-image: url("/ui/btn/green_l.png"), url("/ui/btn/green_r.png");
        background-repeat: no-repeat;
        background-position: left center, right center;
        background-size: auto 100%, auto 100%;
    }
    .delete_button {
        background-image: url("/ui/btn/red_l.png"), url("/ui/btn/red_r.png");
    }
    .place_button::before,
    .delete_button::before {
        content: "";
        position: absolute;
        top: 0;
        bottom: 0;
        left: calc(100cqh * 0.35 - 1px);
        right: calc(100cqh * 0.35 - 1px);
        background: url("/ui/btn/green_m.png") center / 100% 100% no-repeat;
        pointer-events: none;
        z-index: -1;
    }
    .delete_button::before {
        background-image: url("/ui/btn/red_m.png");
    }

    /* =====================================================================================
       PHONES / PORTRAIT: the whole bottom bar is a 2 x 2 grid and both rows span the full width:

            [          object list (2 rows, scrolls sideways)          ]
            [ mode ][                     PLACE                         ]

       Because nothing is left in an empty third column any more, the list is exactly centred. Its height
       comes from the cell size (--cell, from the screen width), so the cells are never cut or stretched.
       ===================================================================================== */
    @media screen and (orientation: portrait) {
        :root {
            --font-medium: 22px;
            --font-large: 32px;
            --side-panel-icon-size: 100%;
        }
        .menu {
            --pad: clamp(8px, 2.2vw, 14px);
            --action-h: clamp(52px, 8vw, 64px);
            height: auto;
            min-height: 0;
            grid-template-columns: var(--action-h) minmax(0, 1fr);
            grid-template-rows: calc(var(--cell, 48px) * 2 + 24px) var(--action-h);
            grid-template-areas:
                "buttons buttons"
                "menu place";
            gap: var(--pad);
            padding: var(--pad) var(--pad) calc(var(--pad) + env(safe-area-inset-bottom, 0px));
        }
        .buttons_panel {
            min-width: 0;
            width: 100%;
        }
        .side_panel {
            position: relative;
            width: var(--action-h);
            min-width: 0;
            min-height: 0;
            height: 100%;
            padding: 0;
            margin: 0;
            align-self: stretch;
            justify-content: center;
        }
        .place_button,
        .delete_button {
            grid-area: place;
            justify-self: stretch;
            align-self: stretch;
            width: 100%;
            min-width: 0;
            height: 100%;
        }
        /* mode button: the three icons fade into each other in the same square, the dots sit under them */
        .portrait_button_container {
            position: relative;
        }
        .portrait_button {
            inset: 0;
            margin: auto;
            width: 100%;
            height: 100%;
            display: grid;
            place-items: center;
            padding-bottom: 8px;
        }
        .side_panel_button_icon {
            width: 54%;
            height: 54%;
            object-fit: contain;
        }
        .dots {
            position: absolute;
            left: 0;
            right: 0;
            bottom: 4px;
            margin: 0;
            justify-content: center;
            pointer-events: none;
        }
        .dot {
            width: 5px;
            height: 5px;
            margin: 0 2px;
        }
        .tab_button {
            font-size: calc(var(--font-small) * 0.8);
        }
        .login_requirement_message {
            font-size: calc(var(--font-large) - 6px);
        }
    }

    /* ---------- Build / Edit / Delete: the real Geometry Dash editor button images (from the reference editor sheet) ---------- */
    .side_panel.gd_grid {
        display: grid;
        grid-template-columns: repeat(2, 1fr);
        align-content: center;
        justify-items: center;
        gap: 4px;
        min-width: 160px;
    }
    .gd_tab {
        position: relative;
        display: block;
        width: 100%;
        max-width: 84px;
        padding: 0;
        border: 0;
        background: none;
        cursor: pointer;
        line-height: 0;
    }
    .gd_tab_icon {
        display: block;
        width: 100%;
        height: auto;
        pointer-events: none;
        filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.45));
    }

    /* GD editor tool column (zoom in / out, copy, deselect, view) under the top-right corner buttons */
    .tool_col {
        position: fixed;
        z-index: 8;
        right: calc(env(safe-area-inset-right, 0px) + var(--corner-gap));
        /* below the profile / settings buttons AND the player name that sits under them */
        top: calc(env(safe-area-inset-top, 0px) + var(--corner-gap) * 2 + var(--corner-size) + 34px);
        display: grid;
        grid-template-columns: repeat(2, auto);
        gap: 6px;
    }
    /* like the reference editor: the editor layer selector floats at the bottom right, just above the toolbox */
    .layer_selector {
        position: fixed;
        right: calc(env(safe-area-inset-right, 0px) + 10px);
        bottom: calc(min(var(--menu-height), 36vh) + 2px);
        display: flex;
        align-items: center;
        gap: 4px;
    }
    .tool_btn.col2 { grid-column: 2; }
    .layer_arrow { width: 22px; padding: 0; line-height: 0; cursor: pointer; }
    .layer_arrow img { width: 100%; display: block; pointer-events: none; }
    .layer_arrow.flip img { transform: scaleX(-1); }
    .layer_arrow.faint { opacity: 0.5; width: 16px; }
    .layer_label {
        min-width: 66px;
        padding: 6px 0 4px;
        border-radius: 10px;
        background: rgba(0, 20, 70, 0.7);
        text-align: center;
        font-family: Pusab, sans-serif;
        color: #fff;
        font-size: 18px;
        text-shadow: 0 2px 0 #0007;
    }
    .build_objects_grid { position: relative; }
    .page_dots {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 1px;
        display: flex;
        justify-content: center;
        gap: 6px;
        pointer-events: none;
    }
    .page_dot { width: 6px; height: 6px; border-radius: 50%; background: rgba(255, 255, 255, 0.35); }
    .page_dot.on { background: #fff; }
    .page_arrow {
        position: absolute;
        top: 50%;
        z-index: 3;
        width: 26px;
        padding: 0;
        line-height: 0;
        cursor: pointer;
        translate: 0 -50%;
        opacity: 0.85;
        filter: drop-shadow(0 2px 2px #0008);
    }
    .page_arrow.left { left: -4px; }
    .page_arrow.right { right: -4px; }
    .page_arrow img { width: 100%; display: block; pointer-events: none; }
    .page_arrow.right img { transform: scaleX(-1); }
    .zoom_btn.tool_on { filter: drop-shadow(0 0 6px #7dff00) brightness(1.15); }
    .tool_btn.tool_on { filter: drop-shadow(0 0 6px #7dff00) brightness(1.15); }
    .tool_btn {
        width: calc(var(--corner-size) * 0.9);
        padding: 0;
        line-height: 0;
        cursor: pointer;
    }
    .tool_btn img {
        width: 100%;
        height: auto;
        display: block;
        pointer-events: none;
        filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.45));
    }
    .gd_btn { position: relative; width: 52px; height: 52px; padding: 0; cursor: pointer; }
    .gd_btn:disabled { opacity: 0.45; cursor: default; }
    .gd_bg { width: 100%; height: 100%; display: block; pointer-events: none; }
    .gd_icon { position: absolute; left: 50%; top: 50%; pointer-events: none; max-width: 70%; max-height: 70%; }
    .page_nav { flex: 0 0 100%; grid-column: 1 / -1; display: flex; align-items: center; justify-content: center; gap: 8px; padding: 2px 0; }
    .page_arrow { width: 26px; padding: 0; line-height: 0; cursor: pointer; }
    .page_arrow img { width: 100%; height: auto; display: block; pointer-events: none; }
    .page_arrow.flip img { transform: scaleX(-1); }
    .page_dot { width: 7px; height: 7px; border-radius: 50%; background: #0006; }
    .page_dot.on { background: #fff; }
    /* zoom in / out: small, left column, under the playtest button with a gap between each */
    .zoom_col {
        position: fixed;
        z-index: 8;
        left: calc(env(safe-area-inset-left, 0px) + var(--corner-gap) + var(--corner-size) * 0.15);
        top: calc(env(safe-area-inset-top, 0px) + var(--corner-gap) + var(--row, 3) * (var(--corner-size) + var(--corner-gap)));
        display: flex;
        flex-direction: column;
        gap: calc(var(--corner-gap) + 4px);
    }
    .zoom_text {
        position: fixed;
        left: 50%;
        top: 19%;
        transform: translateX(-50%);
        z-index: 5;
        white-space: nowrap;
        pointer-events: none;
        opacity: 0;
        transition: opacity 0.6s ease;
    }
    .zoom_text.shown {
        opacity: 1;
        transition-duration: 0.1s;
    }
    .zoom_btn {
        width: calc(var(--corner-size) * 0.85);
        padding: 0;
        line-height: 0;
        cursor: pointer;
    }
    .zoom_btn img {
        width: 100%;
        height: auto;
        display: block;
        pointer-events: none;
        filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.45));
    }

    /* new buttons: pop in when they appear, grow a little on hover, shrink when pressed */
    @keyframes gd_pop {
        0% { transform: scale(0.4); opacity: 0; }
        65% { transform: scale(1.15); opacity: 1; }
        100% { transform: scale(1); }
    }
    @keyframes ui_from_top { from { transform: translateY(calc(-150 * var(--u))) scale(1.25); opacity: 0; } }
    @keyframes ui_from_left { from { transform: translateX(calc(-150 * var(--u))) scale(1.25); opacity: 0; } }
    @keyframes ui_from_right { from { transform: translateX(calc(150 * var(--u))) scale(1.25); opacity: 0; } }
    @keyframes ui_from_bottom { from { transform: translateY(calc(150 * var(--u))); opacity: 0; } }
    .zoom_col .zoom_btn:nth-child(n+4) { animation: ui_from_top 1s cubic-bezier(0.19, 1, 0.22, 1) backwards; }
    .zoom_col .zoom_btn:nth-child(5) { animation-delay: 0.04s; }
    .zoom_col .zoom_btn:nth-child(6) { animation-delay: 0.08s; }
    .zoom_col .zoom_btn:nth-child(-n+3) { animation: ui_from_left 1s cubic-bezier(0.19, 1, 0.22, 1) 0.1s backwards; }
    .tool_col .tool_btn { animation: ui_from_right 1s cubic-bezier(0.19, 1, 0.22, 1) backwards; }
    .tool_col .tool_btn:nth-child(3n+2) { animation-delay: 0.04s; }
    .tool_col .tool_btn:nth-child(3n) { animation-delay: 0.08s; }
    .menu { animation: ui_from_bottom 1s cubic-bezier(0.19, 1, 0.22, 1) backwards; }
    @media (hover: hover) {
        .zoom_btn:enabled:hover, .tool_btn:enabled:hover { filter: brightness(1.12); }
    }
    @media (prefers-reduced-motion: reduce) {
        .zoom_btn, .tool_btn, .gd_tab, .menu { animation: none !important; }
    }

    /* ---- object list like the GD editor: two rows, scrolls sideways, thin scrollbar ---- */
    .build_objects_grid .tray .objects_grid {
        overflow-x: auto !important;
        overflow-y: hidden !important;
        scrollbar-width: thin;
        scrollbar-color: #9a9a9a #0006;
        scrollbar-gutter: auto;
        justify-content: flex-start;
    }
    .build_objects_grid .tray .objects_grid::-webkit-scrollbar { height: 8px; }
    .build_objects_grid .tray .objects_grid::-webkit-scrollbar-track { background: #0006; border-radius: 4px; }
    .build_objects_grid .tray .objects_grid::-webkit-scrollbar-thumb { background: #9a9a9a; border-radius: 4px; }
    .build_objects_grid .tray .obj_buttons_container {
        display: grid !important;
        grid-auto-flow: column;
        grid-template-rows: repeat(var(--rows, 2), var(--cell, 64px));
        grid-auto-columns: var(--cell, 64px);
        gap: 8px;
        width: max-content !important;
        min-width: 100%;
        justify-content: start;
    }
    .obj_tip {
        position: fixed;
        z-index: 60;
        transform: translate(-50%, calc(-100% - 8px));
        padding: 4px 10px;
        border-radius: 5px;
        background: rgba(0, 0, 0, 0.82);
        border: 1px solid #fff4;
        color: #fff;
        font: 14px ChatFont, Helvetica, sans-serif;
        white-space: nowrap;
        pointer-events: none;
    }

    .top_tools {
        position: fixed;
        z-index: 8;
        top: calc(env(safe-area-inset-top, 0px) + var(--corner-gap));
        right: calc(env(safe-area-inset-right, 0px) + var(--corner-gap) * 2 + var(--corner-size) * 2 + 14px);
        display: flex;
        gap: 8px;
    }
    .top_tool {
        width: calc(var(--corner-size) * 0.7);
        height: calc(var(--corner-size) * 0.7);
        border-radius: 50%;
        background: radial-gradient(circle at 50% 30%, #9dff3a, #3fae10);
        border: 3px solid #000;
        box-shadow: 0 0 0 2px #fff4 inset;
        font-family: Pusab, Helvetica, sans-serif;
        font-size: calc(var(--corner-size) * 0.22);
        color: #fff;
        -webkit-text-stroke: 1px #000;
        paint-order: stroke fill;
        padding: 0;
        cursor: pointer;
    }
    .top_tool.off { filter: grayscale(0.9) brightness(0.8); }
    :global(body.ui_hidden) .menu,
    :global(body.ui_hidden) .tool_col,
    :global(body.ui_hidden) .zoom_col,
    :global(body.ui_hidden) .layer_selector {
        display: none !important;
    }

    /* ======== the reference editor layout =========
       Same stage as the reference editor (height 640 units, anchored to the screen edges), same sprites, same
       coordinates (level-editor.js _createEditorGui). 1 unit = var(--u). Only text is drawn by us. */
    .menu {
        --u: calc(min(100dvh / 640, 100vw / 1240) * var(--gui-scale, 1));
        --cell: calc(76 * var(--u)) !important;
        --rows: 2 !important;
        position: fixed;
        left: 0;
        right: 0;
        bottom: 0;
        width: auto;
        height: calc(200 * var(--u)) !important;
        display: block !important;
        padding: 0 !important;
        background: rgba(0, 0, 0, 0.75);
    }
    :global(body.playtesting) .menu, :global(body.playtesting) .tray_wrap { display: none !important; }
    /* separators (edit_vLine_001 from the sheet) */
    .menu::before,
    .menu::after {
        content: "";
        position: absolute;
        top: calc(21 * var(--u));
        width: calc(3 * var(--u));
        height: calc(158 * var(--u));
        background: url(/frames/GJ_GameSheet03/edit_vLine_001.png) center / 100% 100% no-repeat;
        pointer-events: none;
    }
    .menu::before { left: calc(200 * var(--u)); }
    .menu::after { right: calc(200 * var(--u)); left: auto; }
    .menu .menu_panel::after { display: none !important; }
    .menu .side_panel,
    .menu .portrait_button_container,
    .menu .buttons_panel,
    .menu .objects_grid_container.build_objects_grid {
        display: contents !important;
    }
    /* Build / Edit / Delete: 85x81 sprites at scale 1.15, gaps 92 x 101 around (W/2 - 475, bar centre) */
    .menu .gd_tab {
        position: absolute !important;
        width: calc(89.7 * var(--u)) !important;
        max-width: none !important;
        height: calc(89.7 * var(--u)) !important;
        padding: 0 !important;
        margin: 0 !important;
    }
    .menu .gd_tab img,
    .menu .gd_tab .gd_tab_icon { width: 100% !important; height: 100% !important; object-fit: contain; }
    .menu .side_panel > .gd_tab:nth-of-type(1) { left: calc(8 * var(--u)); top: calc(8 * var(--u)); }
    .menu .side_panel > .gd_tab:nth-of-type(2) { left: calc(102.3 * var(--u)); top: calc(8 * var(--u)); }
    .menu .side_panel > .gd_tab:nth-of-type(4) { left: calc(102.3 * var(--u)); top: calc(102.3 * var(--u)); }
    .menu .side_panel > .gd_tab:nth-of-type(3) { left: calc(8 * var(--u)); top: calc(102.3 * var(--u)); }
    /* page arrows at W/2 +- 330, scale 0.7 of 65x80 */
    .menu .page_arrow {
        position: absolute;
        top: calc(108 * var(--u) - 28 * var(--u));
        width: calc(45.5 * var(--u));
        height: calc(56 * var(--u));
        transform: none;
        opacity: 1;
        filter: none;
    }
    .menu .page_arrow.left { left: calc(207 * var(--u)); }
    .menu .page_arrow.right { right: calc(207 * var(--u)); left: auto; }
    .menu .page_arrow img { width: 100%; height: 100%; }
    /* object list: 6 columns at a 90 x 80 pitch around W/2, two rows, scrolls sideways */
    .menu .tray {
        position: absolute;
        left: calc(262 * var(--u));
        width: calc(100% - 524 * var(--u));
        top: calc(22 * var(--u));
        height: calc(172 * var(--u));
        padding: 0 !important;
    }
    .menu .tray .objects_grid { padding: 0 !important; height: 100% !important; }
    .menu .build_objects_grid .tray .obj_buttons_container {
        gap: calc(4 * var(--u)) calc(14 * var(--u)) !important;
        padding: 0 !important;
        grid-auto-columns: calc(76 * var(--u)) !important;
        grid-template-rows: repeat(2, calc(76 * var(--u))) !important;
    }
    .menu .page_dots {
        position: absolute;
        left: 50%;
        bottom: calc(2 * var(--u));
        transform: translateX(-50%);
        width: auto;
    }
    /* category strip sits right above the bar (the reference editor: 218 units from the bottom) */
    .menu .side_panel { min-width: 0 !important; min-height: 0 !important; }
    /* mobile Build / Edit / Delete switcher: one button in the first Build/Edit slot, sized in units like the rest */
    .menu .portrait_button_container {
        display: block !important;
        position: absolute !important;
        left: calc(50% - 565.4 * var(--u));
        top: calc(5.3 * var(--u));
        width: calc(89.7 * var(--u));
        height: calc(89.7 * var(--u));
    }
    .menu .portrait_button_container .portrait_button {
        position: absolute !important;
        inset: 0;
        width: 100% !important;
        height: 100% !important;
        padding: 0 !important;
        display: flex;
        align-items: center;
        justify-content: center;
    }
    .menu .dots { position: absolute; left: calc(50% - 565.4 * var(--u)); top: calc(98 * var(--u)); width: calc(89.7 * var(--u)); justify-content: center; margin: 0; }
    .menu .portrait_button_container .side_panel_button_icon { width: 70% !important; height: auto; }
    .menu .tabs {
        position: absolute !important;
        left: 50% !important;
        right: auto !important;
        top: auto !important;
        bottom: 100% !important;
        transform: translateX(-50%) !important;
        margin: 0 !important;
        max-width: calc(100% - 420 * var(--u)) !important;
        gap: 0 !important;
        /* every category fits in one row, like GD: shrink the tabs instead of scrolling */
        --tab-size: calc(min(58 * var(--u), (100vw - 420 * var(--u)) / (1.6 * var(--tab-n, 9))));
    }
    /* wide screens: the layer selector (bottom right) reaches down to the tab row, so the row stops before it */
    @media (min-aspect-ratio: 184 / 100) {
        .menu .tabs {
            max-width: calc(100% - 540 * var(--u)) !important;
            --tab-size: calc(min(58 * var(--u), (100vw - 540 * var(--u)) / (1.6 * var(--tab-n, 9))));
        }
    }
    /* Place / Delete use the same sprites (Place: green, Delete: red), text only is ours */
    .menu .place_button,
    .menu .delete_button {
        position: fixed !important;
        right: calc(8 * var(--u)) !important;
        left: auto !important;
        top: calc(327 * var(--u)) !important;
        width: calc(170 * var(--u)) !important;
        min-width: 0 !important;
        max-width: none !important;
        height: calc(50 * var(--u)) !important;
        filter: drop-shadow(0 calc(2 * var(--u)) calc(3 * var(--u)) rgba(0, 0, 0, 0.5));
        --cap: calc(50 * var(--u) * 28 / 80);
        background: url(/ui/btn/green_l.png) left center / auto 100% no-repeat, url(/ui/btn/green_r.png) right center / auto 100% no-repeat, url(/ui/btn/green_m.png) center / calc(100% - var(--cap) * 2 + 2px) 100% no-repeat !important;
        border: 0 !important;
        border-radius: 0 !important;
        box-shadow: none !important;
        display: flex !important;
        align-items: center;
        justify-content: center;
        padding: 0 !important;
        line-height: 1;
        font-size: calc(27 * var(--u)) !important;
        -webkit-text-stroke: calc(2.5 * var(--u)) #000;
        paint-order: stroke fill;
        text-shadow: 0 calc(2 * var(--u)) 0 rgba(0, 0, 0, 0.35);
    }
    .menu .place_button {
        flex-direction: column;
        gap: 0;
        overflow: hidden;
        --timer-font: calc(21 * var(--u));
    }
    .menu .place_button > div {
        line-height: 0.95;
        white-space: nowrap;
    }
    .menu .place_button:not(:disabled):active { filter: brightness(0.85); }
    .menu .place_button:disabled { filter: grayscale(0.35) brightness(0.9); }
    .menu .delete_button { background: url(/ui/btn/red_l.png) left center / auto 100% no-repeat, url(/ui/btn/red_r.png) right center / auto 100% no-repeat, url(/ui/btn/red_m.png) center / calc(100% - var(--cap) * 2 + 2px) 100% no-repeat !important; }
    /* staged-objects Cancel sits left of Place */
    .cancel_pending {
        position: fixed !important;
        right: calc(142 * var(--u)) !important;
        left: auto !important;
        top: calc(318 * var(--u)) !important;
        bottom: auto !important;
        width: calc(126 * var(--u)) !important;
        height: calc(52 * var(--u)) !important;
        font-size: calc(18 * var(--u)) !important;
        white-space: nowrap;
        z-index: 16;
    }
    .menu .place_button::before { display: none !important; }
    .gd_label {
        font-family: Pusab, Helvetica, sans-serif;
        color: #fff;
        font-size: calc(16 * var(--u));
        line-height: 1.05;
        -webkit-text-stroke: calc(2 * var(--u)) #000;
        paint-order: stroke fill;
        text-align: center;
        pointer-events: none;
    }
    .gd_square {
        background: url(/ui-graphics/sprites/GJ_button_01.png) center / 100% 100% no-repeat !important;
        border: 0 !important;
        border-radius: 0 !important;
        box-shadow: none !important;
        display: flex;
        align-items: center;
        justify-content: center;
        -webkit-text-stroke: calc(2 * var(--u)) #000;
        paint-order: stroke fill;
    }
    .gd_square.off { background-image: url(/ui-graphics/sprites/GJ_button_04.png) !important; filter: none; }
    .zoom_btn.gd_square.tool_on { background-image: url(/ui-graphics/sprites/GJ_button_02.png) !important; filter: none; }

    /* side buttons: container at (W - 48, 120): copy, edit object, edit group, deselect, layer selector */
    .tool_col { display: contents; }
    .tool_col .tool_btn {
        position: fixed;
        width: calc(70 * var(--u));
        height: calc(70 * var(--u));
        padding: 0;
        grid-column: auto;
    }
    .tool_col .tool_btn img { width: 100%; height: 100%; object-fit: contain; }
    .tool_col .tool_btn:nth-of-type(1) { right: calc(8 * var(--u)); top: calc(85 * var(--u)); }
    .tool_col .tool_btn:nth-of-type(2) { right: calc(83 * var(--u)); top: calc(160 * var(--u)); }
    .tool_col .tool_btn:nth-of-type(3) { right: calc(8 * var(--u)); top: calc(160 * var(--u)); }
    .tool_col .tool_btn:nth-of-type(4) { right: calc(8 * var(--u)); top: calc(235 * var(--u)); }
    .tool_grid { position: fixed; right: calc(8 * var(--u)); top: calc(94 * var(--u)); display: grid; grid-template-columns: repeat(3, calc(54 * var(--u))); gap: calc(4 * var(--u)); }
    .tool_col .tool_grid .tool_btn:nth-of-type(n) { position: relative; right: auto; top: auto; width: 100%; height: calc(54 * var(--u)); }
    .layer_selector {
        right: calc(123 * var(--u) - 110 * var(--u)) !important;
        bottom: auto !important;
        top: calc(275 * var(--u) + 120 * var(--u) - 20 * var(--u));
        width: calc(250 * var(--u));
        justify-content: space-between;
        gap: 0 !important;
    }
    .layer_arrow { width: calc(40 * var(--u)) !important; }
    .layer_arrow.faint { width: calc(34 * var(--u)) !important; }
    .layer_label { font-size: calc(30 * var(--u)) !important; min-width: calc(84 * var(--u)) !important; height: calc(52 * var(--u)); box-sizing: border-box; display: flex; align-items: center; justify-content: center; background: rgba(0, 0, 0, 0.55) !important; border-radius: calc(14 * var(--u)) !important; padding: 0 calc(10 * var(--u)) !important; }

    /* left: zoom at (48, H/2 + 100 / + 175) = 0.9 scale; extra buttons in a second column */
    .zoom_col { display: contents; }
    .zoom_col .zoom_btn {
        position: fixed;
        width: calc(68.4 * var(--u)) !important;
        height: calc(71 * var(--u)) !important;
        padding: 0;
    }
    .zoom_col .zoom_btn img { width: 100%; height: 100%; object-fit: contain; }
    .zoom_col .zoom_btn:nth-child(1) { left: calc(16 * var(--u)); top: calc(258 * var(--u)); width: calc(60 * var(--u)) !important; height: calc(60 * var(--u)) !important; }
    .zoom_col .zoom_btn:nth-child(2) { left: calc(16 * var(--u)); top: calc(328 * var(--u)); width: calc(60 * var(--u)) !important; height: calc(60 * var(--u)) !important; }
    .zoom_col .zoom_btn:nth-child(3) { left: calc(88 * var(--u)); top: calc(254 * var(--u)); width: calc(76 * var(--u)) !important; height: calc(76 * var(--u)) !important; }
    .zoom_col .zoom_btn:nth-child(4) { left: calc(8 * var(--u)); top: calc(8 * var(--u)); width: calc(76 * var(--u)) !important; height: calc(76 * var(--u)) !important; }
    .zoom_col .zoom_btn:nth-child(5) { left: calc(88 * var(--u)); top: calc(8 * var(--u)); width: calc(76 * var(--u)) !important; height: calc(76 * var(--u)) !important; }
    .zoom_col .zoom_btn:nth-child(6) { left: calc(88 * var(--u)); top: calc(334 * var(--u)); width: calc(76 * var(--u)) !important; height: calc(76 * var(--u)) !important; }
    /* top bar: trash at (50, 40) */
    .gd_trash {
        position: fixed;
        z-index: 8;
        left: calc(168 * var(--u));
        top: calc(8 * var(--u));
        width: calc(76 * var(--u));
        height: calc(76 * var(--u));
        padding: 0;
    }
    .gd_trash img { width: 100%; height: 100%; object-fit: contain; }
    .top_tools {
        top: calc(8 * var(--u)) !important;
        right: calc(176 * var(--u)) !important;
        gap: calc(8 * var(--u)) !important;
    }
    .top_tool { width: calc(66 * var(--u)) !important; height: calc(66 * var(--u)) !important; font-size: calc(16 * var(--u)) !important; }
    .fs_btn {
        display: none;
        position: fixed;
        z-index: 8;
        left: calc(86 * var(--u));
        top: calc(274 * var(--u));
        width: calc(52 * var(--u));
        height: calc(52 * var(--u));
        padding: 0;
        background: none;
        border: 0;
        opacity: 0.9;
        animation: ui_from_left 1s cubic-bezier(0.19, 1, 0.22, 1) 0.1s backwards;
        transition: left 0.9s cubic-bezier(0.19, 1, 0.22, 1), top 0.9s cubic-bezier(0.19, 1, 0.22, 1), scale 0.4s var(--bounce-out), filter 0.14s ease-out;
    }
    .fs_btn:enabled:hover { transition: left 0.9s cubic-bezier(0.19, 1, 0.22, 1), top 0.9s cubic-bezier(0.19, 1, 0.22, 1), scale 0.2s var(--bounce-out), filter 0.14s ease-out; }
    .fs_btn:enabled:active { transition: left 0.9s cubic-bezier(0.19, 1, 0.22, 1), top 0.9s cubic-bezier(0.19, 1, 0.22, 1), scale 0.3s var(--bounce-out), filter 0.14s ease-out; }
    .fs_btn.guest { left: calc(16 * var(--u)); top: calc(274 * var(--u)); }
    .fs_btn img { width: 100%; height: 100%; object-fit: contain; }
    @media (pointer: coarse) {
        .fs_btn { display: flex; }
    }
    .tool_btn.dim, .gd_trash.dim { opacity: 0.5; }
    .tool_btn.dim, .gd_trash.dim, .gd_mode.off_state, .gd_edit.no_obj .ge_arrow, .gd_edit.no_obj .ge_tools .ge_tile, .wiggle_button:disabled { pointer-events: none !important; transform: none !important; }
    .gd_modes {
        position: absolute;
        right: calc(8 * var(--u));
        top: calc(8 * var(--u));
        display: grid;
        grid-template-columns: repeat(2, calc(89.7 * var(--u)));
        grid-auto-rows: calc(89.7 * var(--u));
        gap: calc(4.6 * var(--u));
    }
    .gd_mode {
        position: relative;
        width: 100%;
        height: 100%;
        padding: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        background: url(/ui-graphics/sprites/GJ_button_01.png) center / 100% 100% no-repeat;
    }
    .gd_mode.on { background-image: url(/ui-graphics/sprites/GJ_button_02.png); }
    .gd_mode.off_state { opacity: 0.5; }
    .gd_mode img.gd_pic { width: 74%; height: auto; max-height: 62%; object-fit: contain; pointer-events: none; }
    .gd_mode img.gd_back { position: absolute; width: 60%; max-height: 60%; filter: brightness(0); opacity: 0.35; }
    .gd_mode .gd_front { position: relative; }
    .gd_mode .gd_label { font-size: calc(16 * var(--u)); max-width: 92%; overflow: hidden; white-space: nowrap; }

    /* ---- GD-style Transform tab (positions in stage units, like the rest of the bar) ---- */
    .edit_pass { pointer-events: none; }
    .gd_edit { position: absolute; inset: 0; }
    .gd_edit.no_obj .ge_arrow, .gd_edit.no_obj .ge_tools .ge_tile { opacity: 0.55; }
    .ge_move { position: absolute; left: calc(50% - 345 * var(--u)); top: calc(14 * var(--u)); width: calc(200 * var(--u)); height: calc(188 * var(--u)); }
    .buttons_panel.view_open > :not(.gd_view) { display: none !important; }
    .gd_view { position: absolute; left: calc(262 * var(--u)); right: calc(262 * var(--u)); top: calc(12 * var(--u)); bottom: calc(12 * var(--u)); display: grid; grid-template-columns: repeat(9, calc(76 * var(--u))); grid-auto-rows: calc(76 * var(--u)); gap: calc(8 * var(--u)); align-content: center; justify-content: center; pointer-events: auto; z-index: 9; }
    .gd_view .view_tile img { width: 78%; height: 78%; object-fit: contain; }
    .gd_view .ge_tile.gray.view_tile.sel { background-image: url(/ui-graphics/sprites/GJ_button_03.png); }
    .gd_view .view_tile:not(.sel) img { filter: grayscale(1) brightness(0.8); }
    .gd_view .view_tile.not_wired { filter: brightness(0.6) saturate(0.8); }
    .ge_arrow {
        position: absolute; width: calc(66 * var(--u)); height: calc(66 * var(--u)); padding: 0; border: 0; cursor: pointer;
        background: url(/editor/edit/GJ_arrow_01_001.png) center / auto 82% no-repeat; rotate: var(--rot, 0deg);
    }
        .ge_arrow.up { --rot: 90deg; left: calc(67 * var(--u)); top: 0; }
    .ge_arrow.down { --rot: -90deg; left: calc(67 * var(--u)); bottom: 0; }
    .ge_arrow.left { --rot: 0deg; left: 0; top: calc(61 * var(--u)); }
    .ge_arrow.right { --rot: 180deg; right: 0; top: calc(61 * var(--u)); }
    .ge_step { position: absolute; left: calc(75 * var(--u)); top: calc(74 * var(--u)); background: none; width: calc(50 * var(--u)); height: calc(40 * var(--u)); display: flex; align-items: center; justify-content: center; font-family: Pusab, Cabin, sans-serif; font-size: calc(34 * var(--u)); color: #fff; text-shadow: 0 0 calc(3 * var(--u)) #000, calc(2 * var(--u)) calc(2 * var(--u)) 0 #000; }
    .ge_sep { height: calc(170 * var(--u)); width: auto; opacity: 0.3; pointer-events: none !important; }
    .ge_step.pink { color: #ff7bff; }
    .ge_step.fine { color: #ffc24d; }
    .ge_steps { position: absolute; left: calc(50% - 120 * var(--u)); top: calc(14 * var(--u)); display: grid; grid-template-columns: repeat(3, calc(56 * var(--u))); grid-auto-rows: calc(56 * var(--u)); gap: calc(8 * var(--u)); }
    .ge_tools { position: absolute; left: calc(50% + 70 * var(--u)); top: calc(14 * var(--u)); display: grid; grid-template-columns: repeat(4, calc(56 * var(--u))); grid-auto-rows: calc(56 * var(--u)); gap: calc(8 * var(--u)); }
    .ge_tile { position: relative; width: 100%; height: 100%; padding: 0; background: url(/ui-graphics/sprites/GJ_button_01.png) center / 100% 100% no-repeat; }
    .ge_tile.gray { background-image: url(/ui-graphics/sprites/GJ_button_04.png); }
    .ge_tile.gray.sel { background-image: url(/ui-graphics/sprites/GJ_button_02.png); }
    .ge_tile.dark, .ge_tile:disabled { filter: brightness(0.6) saturate(0.8); cursor: default; }
    .ge_tile img { position: absolute; left: 50%; top: 50%; width: 70%; height: 70%; object-fit: contain; transform: translate(-50%, -50%); pointer-events: none; }
    .ge_tile.gray img { transform: translate(-50%, -50%) rotate(0deg); }
    .ge_tile.sel { filter: brightness(1.25); }
    .shape_panel { position: fixed; z-index: 40; transform: translate(-50%, -100%) scale(0.55); transform-origin: 50% 100%; width: min(330px, 56vw); display: flex; flex-direction: column; align-items: center; gap: 0; pointer-events: auto; }
    .shape_lock img { height: 30px; display: block; }
    .shape_row { display: flex; align-items: center; justify-content: center; gap: 10px; }
    .shape_value { position: relative; isolation: isolate; font-family: chatFont, Pusab, sans-serif; font-size: 20px; color: #fff; min-width: 70px; text-align: center; padding: 4px 8px; }
    .shape_value::before { content: ""; position: absolute; inset: 0; z-index: -1; background: rgba(0, 0, 0, 0.4); border-radius: 10px; }
    .shape_reset img { height: 28px; display: block; }
    .shape_slider { width: 100%; }
    .shape_slider :global(.slider) { margin: 14px 0; }
    .rotate_ring { position: absolute; transform: translate(-50%, -50%); border: 1px solid rgba(255, 255, 255, 0.85); border-radius: 50%; pointer-events: none; }
    .shape_handle.rotate_knob { height: 40px; }
    .rotate_readout { position: absolute; transform: translate(-50%, -50%); display: flex; align-items: center; gap: 8px; pointer-events: auto; }
    .shape_overlay { position: fixed; inset: 0; z-index: 40; pointer-events: none; }
    .shape_handle { position: absolute; height: 26px; transform: translate(-50%, -50%); pointer-events: auto; touch-action: none; user-select: none; }
    .shape_handle.static { pointer-events: none; }
        .warp_row { position: absolute; transform: translate(-50%, -50%); display: flex; flex-direction: row; gap: 14px; pointer-events: auto; }
    .warp_row img { height: 38px; display: block; }
    .ge_tile.sel { filter: brightness(1.25); }
    .ge_mark { position: absolute; right: calc(5 * var(--u)); top: calc(2 * var(--u)); font-family: Pusab, Cabin, sans-serif; font-size: calc(20 * var(--u)); color: #fff; text-shadow: 0 0 calc(2 * var(--u)) #000; }
    .gd_edit { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; gap: calc(34 * var(--u)); pointer-events: none; padding-left: calc(206 * var(--u)); padding-right: calc(206 * var(--u)); box-sizing: border-box; }
    .gd_edit > * { pointer-events: auto; position: relative !important; left: auto !important; top: auto !important; flex: none; }
    .ge_steps, .ge_tools { gap: calc(8 * var(--u)); grid-auto-rows: calc(56 * var(--u)) !important; }
    .edit_modal_back { position: fixed; inset: 0; z-index: 200; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; }
    .edit_modal { width: min(94vw, calc(760 * var(--u))); max-height: 96dvh; display: flex; flex-direction: column; overflow: hidden; }
    .edit_modal_tabs { display: flex; gap: 6px; padding: 8px 10px 0; }
    .em_tab { padding: 6px 14px; font-family: Pusab, Cabin, sans-serif; color: #fff9; font-size: calc(18 * var(--u)); border-radius: 8px 8px 0 0; background: #0004; }
    .em_tab.active { color: #fff; background: #0009; }
    .em_close { margin-left: auto; }
    .edit_modal_body { position: relative; overflow: auto; min-height: calc(260 * var(--u)); max-height: calc(100dvh - 90px); padding: 10px; }
    .gd_wheel { position: relative; width: calc(250 * var(--u)); height: calc(250 * var(--u)); touch-action: none; flex: none; }
    .gd_wheel.disabled { opacity: 0.45; pointer-events: none; }
    .gd_wheel img { position: absolute; user-select: none; pointer-events: none; }
    .wheel_ring, .wheel_bezel { inset: 0; width: 100%; height: 100%; }
    .wheel_bezel { inset: 13.3%; width: 73.4%; height: 73.4%; }
    .wheel_disc { position: absolute; inset: 13.3%; border-radius: 50%; background: linear-gradient(to bottom, transparent, #000), linear-gradient(to right, #fff, hsl(var(--hue), 100%, 50%)); }
    .wheel_handle { width: 9%; height: 9%; transform: translate(-50%, -50%); }
    .hsv_picker { display: flex; align-items: center; gap: calc(10 * var(--u)); }
    .cp_close { position: fixed; z-index: 12; left: calc(196 * var(--u)); top: calc(140 * var(--u)); width: calc(44 * var(--u)); height: calc(44 * var(--u)); padding: 0; }
    .cp_close img { width: 100%; height: 100%; }
    .cp_label { position: fixed; z-index: 12; left: calc(290 * var(--u)); top: calc(108 * var(--u)); font-family: Pusab, Helvetica, sans-serif; color: #ffb62d; font-size: calc(26 * var(--u)); -webkit-text-stroke: calc(2 * var(--u)) #000; paint-order: stroke fill; }
    .cp_panel { position: fixed; z-index: 11; left: calc(210 * var(--u)); top: calc(150 * var(--u)); width: calc(260 * var(--u)); height: calc(260 * var(--u)); box-sizing: border-box; padding: calc(16 * var(--u)); background: rgba(8, 26, 78, 0.82); border-radius: calc(14 * var(--u)); }
    .cp_col { display: flex; gap: calc(34 * var(--u)); padding: calc(24 * var(--u)) calc(30 * var(--u)) calc(16 * var(--u)); align-items: stretch; }
    .cp_col.cp_off { opacity: 0.5; }
    .cp_bar { position: relative; flex: 1; border-radius: 0; touch-action: none; }
    .cp_hue { background: linear-gradient(to bottom, #f06, #f0f 8%, #00f 33%, #0ff 50%, #0f0 67%, #ff0 83%, #f00); }
    .cp_knob { position: absolute; left: 50%; width: calc(26 * var(--u)); transform: translate(-50%, -50%); pointer-events: none; }
    .cp_swatch { position: absolute; right: calc(-44 * var(--u)); bottom: calc(16 * var(--u)); width: calc(44 * var(--u)); height: calc(84 * var(--u)); border: 0; border-radius: 0; padding: 0; }
    .cp_hsv { height: auto; width: calc(330 * var(--u)); }
    .cp_hrow { font-family: Pusab, Helvetica, sans-serif; color: #fff; font-size: calc(20 * var(--u)); text-align: center; margin-top: calc(10 * var(--u)); -webkit-text-stroke: calc(1.5 * var(--u)) #000; paint-order: stroke fill; }
    .cp_slider { margin: 0 calc(8 * var(--u)); --slider-h: calc(20 * var(--u)); }
    .cp_reset { position: absolute; right: calc(10 * var(--u)); top: calc(10 * var(--u)); width: calc(40 * var(--u)); height: calc(40 * var(--u)); padding: 0; }
    .cp_reset img { width: 100%; height: 100%; object-fit: contain; }
	/* the word moves left to leave room for the pill */
	:global(.place_button:has(.bonus_turns) > div:not(.bonus_turns)) {
		position: relative;
		left: -16px;
	}
	/* place turns an admin gave: a pill at the right end of the Place button */
	:global(.place_button .bonus_turns) {
		position: absolute;
		right: 5px;
		top: 50%;
		transform: translateY(-50%);
		padding: 0 6px;
		border-radius: 9px;
		background: rgba(0, 0, 0, 0.7);
		color: #ffd84d;
		font-size: 14px;
		line-height: 1.5;
		-webkit-text-stroke: 0;
		pointer-events: none;
		z-index: 1;
	}
	.profile_link { border: 0; border-radius: 8px; padding: 3px 10px; background: #49851b; color: #fff; font: inherit; cursor: pointer; pointer-events: auto; }
</style>
