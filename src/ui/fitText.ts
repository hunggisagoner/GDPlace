// shrinks a label that is wider than its button instead of letting it spill over the frame
export const FitText = (Node: HTMLElement, _Key?: unknown) => {
	const Fit = () => {
		const Room = Node.parentElement
		if (!Room) return
		Node.style.scale = "1"
		const Style = getComputedStyle(Room)
		const Free = Room.clientWidth - parseFloat(Style.paddingLeft) - parseFloat(Style.paddingRight)
		const Need = Node.scrollWidth
		if (Free > 0 && Need > Free) Node.style.scale = String(Free / Need)
	}
	const Later = () => requestAnimationFrame(Fit)
	Later()
	document.fonts?.ready.then(Later)
	return { update: Later }
}
