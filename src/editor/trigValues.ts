// reading and writing a trigger's list of numbers from its setup window
export const ReadTrig = (Trig: string, Defaults: number[]) => {
	const Stored = Trig ? Trig.split(",").map((Part) => parseFloat(Part)) : []
	return Defaults.map((Default, Index) => (Number.isFinite(Stored[Index]) ? Stored[Index] : Default))
}
export const WriteTrig = (Values: number[], Changes: Record<number, number>) => Values.map((Value, Index) => Math.round((Changes[Index] ?? Value) * 100) / 100).join(",")
