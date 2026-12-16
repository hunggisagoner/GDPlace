# GD proxy (Vercel)

RobTop's server often blocks Cloudflare Workers. This small function runs on Vercel instead and forwards only the login calls the site needs.

## Deploy

1. Push this repository to GitHub (the `gd-proxy` folder is already in it).
2. On vercel.com choose **Add New, Project**, import the repository and set **Root Directory** to `gd-proxy`. Leave the framework as **Other** and deploy.
3. In the Vercel project open **Settings, Environment Variables** and add `GD_PROXY_TOKEN` with a long random value (for example the output of `openssl rand -hex 32`). Redeploy so it applies.
4. Note the project address, for example `https://gd-proxy-yourname.vercel.app`.

## Connect the site

1. In `wrangler.jsonc` set `"GD_SERVER": "https://gd-proxy-yourname.vercel.app/api/gd"`. You can keep the real server as a fallback: `"https://gd-proxy-yourname.vercel.app/api/gd,https://www.boomlings.com/database"`.
2. Store the same token in Cloudflare: `npx wrangler secret put GD_PROXY_TOKEN`.
3. Deploy the worker: `npx wrangler deploy`.

## Check it

- A browser visit to `/api/gd` answers `Method not allowed`, which means the function is live.
- `npx wrangler tail` shows which server answered what when a login fails. Passwords are never logged.
- Only `accounts/loginGJAccount.php` and `getGJUserInfo20.php` are forwarded, and only with the token, so the proxy is not an open relay.
