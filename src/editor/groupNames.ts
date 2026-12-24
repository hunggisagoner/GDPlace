import { writable } from "svelte/store"

const GroupNamesStorageKey = "groupNames"

const LoadGroupNames = (): Record<number, string> => {
	try {
		const Parsed = JSON.parse(localStorage.getItem(GroupNamesStorageKey) || "{}")
		return Parsed && typeof Parsed === "object" ? Parsed : {}
	} catch (Failure) {
		return {}
	}
}

const SaveGroupNames = (Names: Record<number, string>) => {
	try {
		localStorage.setItem(GroupNamesStorageKey, JSON.stringify(Names))
	} catch (Failure) {}
}

export const GroupNames = writable<Record<number, string>>(LoadGroupNames())

export const SetGroupName = (GroupId: number, Name: string) =>
	GroupNames.update((Current) => {
		const Next = { ...Current, [GroupId]: Name }
		SaveGroupNames(Next)
		return Next
	})

export const RemoveGroupName = (GroupId: number) =>
	GroupNames.update((Current) => {
		const Next = { ...Current }
		delete Next[GroupId]
		SaveGroupNames(Next)
		return Next
	})
