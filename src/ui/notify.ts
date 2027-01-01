import { writable } from "svelte/store"

// GD-style notifications: shown one at a time in the middle of the screen
// (gold title, chat-font text, OK button). See NotificationHost.svelte.
export type Notice = {
    id: number
    kind: "success" | "error" | "info"
    title: string
    msg: string
    lines?: HelpLine[] // a Help box: each line is made of coloured parts
    answer?: (Accepted: boolean) => void
    single?: boolean // only an OK button
}

export type HelpLine = { text: string; color?: string }[]

const TITLES = { success: "Success", error: "Error", info: "Notice" }

export const notices = writable<Notice[]>([])
let nextId = 1

export const toast = {
    push(msg: any, opts: any = {}) {
        const kind: Notice["kind"] = opts.kind ?? "info"
        const text = typeof msg === "string" ? msg : String(msg?.message ?? msg)
        const id = nextId++
        notices.update((list) =>
            // don't stack identical notifications
            list.some((n) => n.kind === kind && n.msg === text)
                ? list
                : [...list, { id, kind, title: opts.title ?? TITLES[kind], msg: text }]
        )
        return id
    },
    help(lines: HelpLine[], title = "Help") {
        const id = nextId++
        const msg = lines.map((Line) => Line.map((Part) => Part.text).join("")).join("\n")
        notices.update((list) => (list.some((n) => n.lines && n.msg === msg) ? list : [...list, { id, kind: "info", title, msg, lines }]))
        return id
    },
    ask(msg: string): Promise<boolean> {
        const id = nextId++
        return new Promise((resolve) => {
            notices.update((list) => [...list, { id, kind: "info", title: "Confirm", msg, answer: resolve }])
        })
    },
    // a notice that resolves once the player has closed it
    tell(title: string, msg: string): Promise<boolean> {
        const id = nextId++
        return new Promise((resolve) => {
            notices.update((list) => [...list, { id, kind: "info", title, msg, answer: resolve, single: true }])
        })
    },
    // pop(id) closes one notification, pop() closes all of them
    pop(id?: number) {
        notices.update((list) =>
            id === undefined ? [] : list.filter((n) => n.id !== id)
        )
    },
}
