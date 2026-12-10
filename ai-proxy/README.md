# GIRA AI proxy

A small Cloudflare Worker that lets GIRA users get **AI fix suggestions without a DeepSeek key of their own**. It holds the team's DeepSeek key as a secret and limits free use.

## How it works

```
VS Code (GIRA) ──> local GIRA backend ──> GIRA AI proxy (this Worker) ──> DeepSeek
                       │                     holds the team key
                       └── a user with their own key goes straight to DeepSeek
```

- **The extension chooses the route:**
  - If the user saved a key with `GIRA: Set DeepSeek API Key`, GIRA calls DeepSeek directly, as before.
  - Without a key, GIRA calls this proxy at the address in the setting `gira.ai.proxyUrl`.
- **What the proxy receives:** only the user message, which holds the function's GIRA measurements and its numbered source.
  - The proxy adds the fixed system prompt itself.
  - It forces the model to `deepseek-flash` and the answer to 700 tokens, so it cannot be used as a general chatbot.
  - A backend test checks that the prompt here matches `backend/ai_suggestions.py`.
- **Daily limits** (UTC day; only successful answers count):

  | Variable | Default | Limit |
  |---|---|---|
  | `PER_INSTALL_DAILY` | 20 | per GIRA install (random id stored by VS Code) |
  | `PER_IP_DAILY` | 100 | per IP address |
  | `GLOBAL_DAILY` | 1000 | for the whole service, which caps the team's cost |

  A user who hits a limit sees how to continue with their own key.
- **Privacy:** the Worker does not log or store request bodies or source code. The KV namespace holds only counters, which expire after 2 days.

## Deploy (once, about 10 minutes)

You need a free Cloudflare account and Node.js. Run these commands in this folder (`ai-proxy/`):

1. Sign in to Cloudflare:

   ```powershell
   npx wrangler login
   ```

2. Create the counter store. Copy the printed `id` into `wrangler.toml`, replacing `REPLACE_WITH_KV_NAMESPACE_ID`:

   ```powershell
   npx wrangler kv namespace create QUOTA
   ```

3. Save the team's DeepSeek key as a secret (paste it when asked). **Never put it in a file or commit it.**

   ```powershell
   npx wrangler secret put DEEPSEEK_API_KEY
   ```

4. Deploy:

   ```powershell
   npx wrangler deploy
   ```

   Wrangler prints the address, for example `https://gira-ai-proxy.<your-subdomain>.workers.dev`.

5. Check that it answers:

   ```powershell
   curl https://gira-ai-proxy.<your-subdomain>.workers.dev/health
   ```

   Expected: `{"ok":true,"policy":"ai-fix-suggestions-v1","per_install_daily":20}`

6. Put that address as the default of `gira.ai.proxyUrl` in `extension/package.json`, then rebuild the VSIX. Users get the free service without setting anything.

**Recommended: a separate DeepSeek key for the proxy.** Set a spending limit or keep a small balance on it, so a leak or heavy use costs little.

## Change the limits

Edit `[vars]` in `wrangler.toml` and run `npx wrangler deploy` again.

## Stop the service

Run:

```powershell
npx wrangler delete
```

You can also remove the DeepSeek key on the DeepSeek website. Users with their own key are not affected.

## Test

```powershell
npm test
```

The tests use Node 18 or newer, with no dependencies and no network.
