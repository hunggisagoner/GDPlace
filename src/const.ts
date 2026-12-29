const toastSuccessTheme = {
    kind: "success",
    theme: {
        "--toastColor": "mintcream",
        "--toastBackground": "rgba(72, 187, 120, 0.9)",
        "--toastBarBackground": "#2F855A",
    },
}
const toastErrorTheme = {
    kind: "error",
    theme: {
        "--toastColor": "mintcream",
        "--toastBackground": "rgba(187, 72, 72, 0.9)",
        "--toastBarBackground": "#852F2F",
    },
}

const MAX_ZOOM = 8 * Math.log2(0.1) // farthest out: zoom 0.10
const MIN_ZOOM = 8 * Math.log2(10) // closest in: zoom 10

export { toastSuccessTheme, toastErrorTheme, MAX_ZOOM, MIN_ZOOM }
