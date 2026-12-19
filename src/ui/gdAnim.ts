const ElasticOut = (t: number) => (t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin(((t * 10 - 0.75) * (2 * Math.PI)) / 3) + 1)

export function gdPopIn(node: Element, { duration = 450, from = 0.1 } = {}) {
	return {
		duration,
		easing: ElasticOut,
		css: (t: number, u: number) => `opacity: ${Math.min(1, t * 6)}; transform: scale(${Math.max(0.01, from + (1 - from) * t)});`,
	}
}

export function gdPopOut(node: Element, { duration = 140, to = 0.6 } = {}) {
	return {
		duration,
		easing: (t: number) => t * t,
		css: (t: number) => `opacity: ${t}; transform: scale(${to + (1 - to) * t});`,
	}
}
