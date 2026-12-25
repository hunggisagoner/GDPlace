// Group ID names and use counts: kept on the server, the same for every player
import { writable } from "svelte/store"
import { api } from "../backend/init"
import { toast } from "../ui/notify"

export const GroupNames = writable<Record<number, string>>({})

let Usage: Record<number, number> = {}
export const GlobalUsage = () => Usage

let LoadedAt = 0
export const RefreshGroups = async (Force = false) => {
	if (!Force && Date.now() - LoadedAt < 10000) return
	LoadedAt = Date.now()
	try {
		const Data = await api<{ names: Record<number, string>; usage: Record<number, number> }>("groups")
		Usage = Data.usage
		GroupNames.set(Data.names)
	} catch {
		LoadedAt = 0
	}
}

const Send = async (GroupId: number, Name: string) => {
	try {
		await api("group-name", { id: GroupId, name: Name })
	} catch (Failure) {
		toast.push(Failure instanceof Error ? Failure.message : "Could not save the name")
		return false
	}
	GroupNames.update((Current) => {
		const Next = { ...Current }
		if (Name) Next[GroupId] = Name
		else delete Next[GroupId]
		return Next
	})
	return true
}

export const SetGroupName = (GroupId: number, Name: string) => Send(GroupId, Name)
export const RemoveGroupName = (GroupId: number) => Send(GroupId, "")
