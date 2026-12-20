const ElasticOut = (t: number) => (t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin(((t - 0.15) * (2 * Math.PI)) / 0.6) + 1)

export function gdPopIn(node: Element, { duration = 660, from = 0 } = {}) {
	return {
		duration,
		easing: ElasticOut,
		css: (t: number) => `opacity: ${Math.min(1, t * 8)}; transform: scale(${Math.max(0.001, from + (1 - from) * t)});`,
	}
}

export function gdPopOut(node: Element, { duration = 140, to = 0.6 } = {}) {
	return {
		duration,
		easing: (t: number) => t * t,
		css: (t: number) => `opacity: ${t}; transform: scale(${to + (1 - to) * t});`,
	}
}
