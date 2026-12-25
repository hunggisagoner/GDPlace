// "GroupID Offset": Next Free starts counting from here (kept on this device)
const KEY = "gdp_group_offset"

export const GetGroupOffset = () => {
	try {
		return Math.max(0, Math.min(999, parseInt(localStorage.getItem(KEY) ?? "0") || 0))
	} catch {
		return 0
	}
}
export const SetGroupOffset = (Offset: number) => {
	try {
		localStorage.setItem(KEY, String(Offset))
	} catch {}
}
