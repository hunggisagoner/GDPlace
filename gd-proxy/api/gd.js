const AllowedPaths = new Set(["accounts/loginGJAccount.php", "getGJUserInfo20.php"])
const GdServer = "https://www.boomlings.com/database"

export default async function Handler(Request, Response) {
	if (Request.method !== "POST") return Response.status(405).send("Method not allowed")
	const ProxyToken = process.env.GD_PROXY_TOKEN
	if (!ProxyToken || Request.headers.authorization !== ProxyToken) return Response.status(401).send("Unauthorized")
	const TargetPath = String(Request.query.p || "")
	if (!AllowedPaths.has(TargetPath)) return Response.status(400).send("Path not allowed")
	const FormBody = typeof Request.body === "string" ? Request.body : new URLSearchParams(Request.body || {}).toString()
	try {
		const GdResponse = await fetch(`${GdServer}/${TargetPath}`, {
			method: "POST",
			headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "" },
			body: FormBody,
		})
		const GdText = await GdResponse.text()
		Response.status(GdResponse.status).setHeader("content-type", "text/plain").send(GdText)
	} catch (Failure) {
		Response.status(502).send("Proxy could not reach Geometry Dash")
	}
}
