export function ToBody(Node: HTMLElement) {
	document.body.appendChild(Node)
	return {
		destroy() {
			Node.remove()
		}
	}
}
