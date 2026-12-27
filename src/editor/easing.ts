// the easing curves of the move, rotate, scale and camera triggers (also drawn in the easing window)
const EASE_RATE = 2
const ELASTIC_PERIOD = 0.3
const BounceTime = (Progress: number) => {
	if (Progress < 1 / 2.75) return 7.5625 * Progress * Progress
	if (Progress < 2 / 2.75) {
		const Shifted = Progress - 1.5 / 2.75
		return 7.5625 * Shifted * Shifted + 0.75
	}
	if (Progress < 2.5 / 2.75) {
		const Shifted = Progress - 2.25 / 2.75
		return 7.5625 * Shifted * Shifted + 0.9375
	}
	const Shifted = Progress - 2.625 / 2.75
	return 7.5625 * Shifted * Shifted + 0.984375
}
export const EaseProgress = (Kind: number, Progress: number, Rate = 0) => {
	// the easing rate: the power of the plain eases, the period of the elastic ones
	const Power = Rate > 0 ? Rate : EASE_RATE
	const Period = Rate > 0 && Rate !== EASE_RATE ? Rate : ELASTIC_PERIOD
	if (Progress <= 0) return 0
	if (Progress >= 1) return 1
	const X = Progress
	switch (Kind) {
		case 1: {
			const Doubled = X * 2
			return Doubled < 1 ? 0.5 * Math.pow(Doubled, Power) : 1 - 0.5 * Math.pow(2 - Doubled, Power)
		}
		case 2:
			return Math.pow(X, Power)
		case 3:
			return Math.pow(X, 1 / Power)
		case 4: {
			const Shifted = X - 1
			const Quarter = Period / 4
			return Shifted < 0 ? -0.5 * Math.pow(2, 10 * Shifted) * Math.sin(((Shifted - Quarter) * 2 * Math.PI) / Period) : Math.pow(2, -10 * Shifted) * Math.sin(((Shifted - Quarter) * 2 * Math.PI) / Period) * 0.5 + 1
		}
		case 5:
			return -Math.pow(2, 10 * (X - 1)) * Math.sin(((X - 1 - Period / 4) * 2 * Math.PI) / Period)
		case 6:
			return Math.pow(2, -10 * X) * Math.sin(((X - Period / 4) * 2 * Math.PI) / Period) + 1
		case 7:
			return X < 0.5 ? (1 - BounceTime(1 - X * 2)) * 0.5 : BounceTime(X * 2 - 1) * 0.5 + 0.5
		case 8:
			return 1 - BounceTime(1 - X)
		case 9:
			return BounceTime(X)
		case 10:
			return X < 0.5 ? 0.5 * Math.pow(2, 10 * (X * 2 - 1)) : 0.5 * (-Math.pow(2, -10 * (X * 2 - 1)) + 2)
		case 11:
			return Math.pow(2, 10 * (X - 1)) - 0.001
		case 12:
			return -Math.pow(2, -10 * X) + 1
		case 13:
			return -0.5 * (Math.cos(X * Math.PI) - 1)
		case 14:
			return 1 - Math.cos((X * Math.PI) / 2)
		case 15:
			return Math.sin((X * Math.PI) / 2)
		case 16: {
			const Overshoot = 1.70158 * 1.525
			const Doubled = X * 2
			if (Doubled < 1) return (Doubled * Doubled * ((Overshoot + 1) * Doubled - Overshoot)) / 2
			const Shifted = Doubled - 2
			return (Shifted * Shifted * ((Overshoot + 1) * Shifted + Overshoot)) / 2 + 1
		}
		case 17:
			return X * X * ((1.70158 + 1) * X - 1.70158)
		case 18: {
			const Shifted = X - 1
			return Shifted * Shifted * ((1.70158 + 1) * Shifted + 1.70158) + 1
		}
		default:
			return X
	}
}
