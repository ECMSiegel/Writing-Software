# Putting the browser version online

For the owner. Nothing here has been done yet: no Cloudflare or Google account exists, and no step below has been
tried. The steps come from Cloudflare's, Google's and GoDaddy's help pages as read on 27 December 2026. Their screens
change; a step marked **(not checked)** is one those pages did not spell out.

The addresses:

- `app.freewritingsoftware.com` -- where the app is.
- `freewritingsoftware.com` and `www.freewritingsoftware.com` -- send people on to the app.

One Cloudflare "Worker" serves the app's files and does the Google sign-in (`/auth/...`, in `web/server/worker.js`).
It has no database and never sees anybody's writing. `wrangler.jsonc` holds its settings and no secrets.

## Cloudflare

1. Make a free account at cloudflare.com.
2. In GoDaddy, look for DNSSEC on the domain and turn it off if it is on. A domain moved with DNSSEC on can stop
   working.
3. In Cloudflare: Domains > Onboard a domain > `freewritingsoftware.com` > the free plan. Cloudflare copies the DNS
   records it can find. Compare them with GoDaddy's list, above all any email records (MX and TXT).
4. Cloudflare shows two nameservers. In GoDaddy: Domain Portfolio > the domain > DNS > Nameservers > Change
   Nameservers > "I'll use my own nameservers" > enter the two > Save. Cloudflare sends an email when the domain is
   active, usually within an hour, at most a day or two.

   There is no smaller way. Leaving the nameservers at GoDaddy and only pointing `app` at Cloudflare (a "CNAME
   setup") needs Cloudflare's Business plan.
5. Once it is active, turn DNSSEC back on in Cloudflare.
6. SSL/TLS > Edge Certificates > turn on **Always Use HTTPS**.
7. Turn off two things that Cloudflare does to pages unasked. Both change the page on its way out, which can stop the
   offline copy from being made:
   - Security Settings > **Email Address Obfuscation** > Off.
   - Web Analytics > the site > Manage site > automatic setup > **Disable**. (The privacy page says there are no
     analytics.) The site may only be listed there once it is online, so look again after step 19.

   Leave Rocket Loader and other options that rewrite pages off as well.
8. Forward the bare address and `www` to the app:
   - DNS > Records > add two records: type `A`, name `@`, address `192.0.2.1`, **Proxied**; and the same with name
     `www`. (The address is a placeholder; the rule below answers before anything is sent to it.) If GoDaddy's old
     records for `@` or `www` were copied over, delete those first.
   - Rules > Overview > Create rule > Redirect Rule. Under "When incoming requests match" choose **Custom filter
     expression** (not "All incoming requests", which would catch `app` too): Hostname equals
     `freewritingsoftware.com`, Or, Hostname equals `www.freewritingsoftware.com`. Then: type **Dynamic**, expression
     `concat("https://app.freewritingsoftware.com", http.request.uri.path)`, status 301, preserve the query string.
     Deploy. **(not checked: the exact expression)**

## Google

Before the site is put online, because its **Sign into Google Drive** works only once this is done.

9. At console.cloud.google.com, signed in with the account that will own this, make a new project.
10. APIs & Services > Library > **Google Drive API** > Enable.
11. Google Auth platform > Branding > Get Started. App name `Writing Software`, a support email, audience
    **External**, a contact email for Google's notices. Agree to the user data policy > Create. **(not checked:
    Google usually offers only your own Google address or a Google group as the support email, not a forwarded one)**
12. Still under Branding, fill in:
    - Home page: `https://app.freewritingsoftware.com/`
    - Privacy policy: `https://app.freewritingsoftware.com/privacy.html` -- the same link the home page carries.
      **(not checked: Cloudflare sends this address on to `/privacy`; if Google objects, try that one in both places)**
    - Authorized domain: `freewritingsoftware.com`
13. Data Access > Add or Remove Scopes: `openid`, `.../auth/userinfo.email` and `.../auth/drive.file`. All three are
    of the harmless ("non-sensitive") kind, so Google asks for no security review. `drive.file` lets the app see only
    the files it made itself.
14. Clients > Create Client > **Web application**. No JavaScript origins. Authorised redirect URI, exactly:

    `https://app.freewritingsoftware.com/auth/callback`

    Click Create and keep the **client ID** and **client secret** at once, in a password manager: the secret is shown
    only this once.
15. Prove the domain is yours: at search.google.com/search-console, with the same Google account, add a **Domain**
    property `freewritingsoftware.com`. Copy the TXT value it shows into a Cloudflare DNS record (type TXT, name `@`),
    then press Verify. Leave the record in place for good.
16. Google Auth platform > Audience > **Publish app**, so that the status is "In production". While it says
    "Testing", only listed test users can sign in and every sign-in ends after seven days.

Google deletes a client that nobody has used for six months (it emails 30 days before).

## First deploy

Do this on the Mac, in the project folder. Node 22 first on the path
(`export PATH="/opt/homebrew/opt/node@22/bin:$PATH"`). `wrangler` is Cloudflare's tool; `npx` fetches it when asked
and it is not part of the project. It must be version 4.20 or newer.

17. Build, check, log in:

    ```sh
    npm ci
    npm run build:web
    node web/build/verify.mjs        # must say "0 problems"
    npx wrangler@4 login             # opens the browser
    ```
18. The three secrets of the sign-in. Each command asks for the value; paste it and press Return. Nothing goes into a
    file. The first one asks whether to make a new Worker named `writing-software`: yes. **(not checked)**

    ```sh
    npx wrangler@4 secret put GOOGLE_CLIENT_ID
    npx wrangler@4 secret put GOOGLE_CLIENT_SECRET
    openssl rand -base64 32          # prints a new key; paste it into the next command
    npx wrangler@4 secret put SESSION_KEY
    ```

    `SESSION_KEY` locks the sign-in cookie in each writer's browser. Changing it signs everybody out (no writing is
    lost); change it if it ever leaks.
19. Put it online:

    ```sh
    npx wrangler@4 deploy
    ```

    The deploy makes the DNS record and the certificate for `app`. It refuses if `app` already has a CNAME record:
    delete that record first.

Updating later is the same build, check and `npx wrangler@4 deploy`.

## Google, once the site is online

20. Branding > **Verify Branding**. It needs the home page and privacy page to be online. The automatic check takes
    minutes; if a person must look, 2 to 3 working days. When it says "Ready to publish", press **Publish branding**
    within 7 days. Until then the sign-in screen does not show the app's name and logo.

## The contact address

21. In Cloudflare: Compute > Email Service > Email Routing > Onboard Domain > choose the domain. Add your own inbox
    under Destination Addresses and click the link Cloudflare emails to it. Then Routing Rules > Create routing rule:
    the name before the `@` (for example `hello`), action "Send to an email", your inbox. Send it a test from another
    account. If the domain already receives email elsewhere (GoDaddy email, say), this step refuses; decide first
    which of the two is to get the mail.

## Check after going live

22. `https://freewritingsoftware.com` and `www` land on the app. The app opens again with the network off.
23. In Safari and in Chrome, press **Sign into Google Drive** on the Projects page: the window closes by itself and
    Settings > General says who is signed in. Press **Sign out** there.
    Signing out is for this browser only; the writer's other computers stay signed in. The permission itself is taken
    back at <https://myaccount.google.com/connections>.

## Choosing a folder: try it first

Settings > Storage can offer **Choose folder...**, which opens Google's own chooser (the Google Picker) in a small
window. It shows only when the login service has `GOOGLE_API_KEY`; without it there is no link and no page, and the
projects are saved in "Writing Software". Google's pages do not say that a folder picked this way may be written into
with our `drive.file` permission, so **the key is not set on the live site until the owner and the coordinator have
seen it work with a real Google account**. If Google refuses, the key stays unset and the chooser's code is taken out
before launch.

24. APIs & Services > Library > **Google Picker API** > Enable.
25. APIs & Services > Credentials > Create credentials > **API key**. Restrict it: API restrictions > Google Picker
    API only; Application restrictions > Websites: `https://app.freewritingsoftware.com/*`,
    `https://docs.google.com/*` (the chooser is drawn from there) and, for the trial, `http://127.0.0.1:1430/*`.
    **(not checked)** The key is public by nature; these limits are what protect it.
26. In the client of step 14, add a second redirect URI for the trial: `http://127.0.0.1:1430/auth/callback`.
27. Try it on this Mac, with no deploy. Each `read` waits for one value: paste it and press Return.

    ```sh
    npm run build:web
    read -r GOOGLE_CLIENT_ID; read -rs GOOGLE_CLIENT_SECRET; read -r GOOGLE_API_KEY
    export GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET GOOGLE_API_KEY SESSION_KEY=$(openssl rand -base64 32)
    GOOGLE_AUTH_URL=https://accounts.google.com/o/oauth2/v2/auth node web/build/serve.mjs
    ```

    Open `http://127.0.0.1:1430` (that address, not `localhost`), sign in, write a project, and under Settings >
    Storage choose a folder. Right means: the chooser lists your folders and lets you pick one; the row shows its name;
    at drive.google.com the project file is in that folder, and writing again changes that same file. Try Safari too.
    If the window stays empty, its console says what was blocked **(not checked: the page's security rule,
    `FOLDER_CSP` in `web/server/worker.js`, may need another of Google's addresses)**. Press Control-C to stop.
28. If it all works: remove the two `127.0.0.1` entries again. The key alone switches the chooser on, and Google's script
    then runs in a window of the site, so the site must say so first: put the waiting sentences for the privacy page,
    the user guide and `docs/limitations.md` in place (they are in
    `docs/agent-work/2026-12-27-web-launch/notes/PLACES.md`), build and deploy. Then
    `npx wrangler@4 secret put GOOGLE_API_KEY`.

## Turning it off again

- **Only Google sign-in:** `npx wrangler@4 secret delete GOOGLE_CLIENT_SECRET`. The app and everything
  stored in browsers carry on. Putting the secret back turns it on again. The link stays meanwhile and a press says
  that signing in did not work, so this is for an emergency: for longer, take the link out and deploy.
- **The whole site:** Workers & Pages > `writing-software` > Settings > Domains & Routes > remove the custom domain,
  or delete the Worker. **(not checked: the exact buttons)** Think first: writers' projects are stored in their
  browsers under this address. People who have visited keep an offline copy of the app and can still open it and save
  their work, so do not remove that copy. The build that removes it (`SW_KILL=1 npm run build:web`, then deploy) is
  for a broken offline copy, with the site still up.
- **Google's side:** Google Auth platform > Clients > delete the client.

## What the settings rest on

Read in Cloudflare's documentation (developers.cloudflare.com), 27 December 2026:

- Static assets, binding and configuration: `directory`, `binding`, and `run_worker_first`, which takes route
  patterns (Wrangler 4.20 or newer). Only `/auth/*` runs the Worker first; requests for files are free and unlimited.
  A request for an address that is no file also reaches the Worker, which passes it back to the files.
- `_headers`: it applies to the files, **not** to answers the Worker makes, so the Worker sets its own.
- `not_found_handling` is left unset (`none`): a file that is not there must be "not found", never the app's page.
- `html_handling` is left at its default, which sends `/index.html` to `/` and `/privacy.html` to `/privacy`. The
  offline copy allows for that (`web/sw/sw.template.js`), and the test server does the same.
- Custom domains: `routes` with `custom_domain: true`; the domain must be a zone in the account.
- `workers_dev` and `preview_urls` are off, so there is one address only. `observability` is off (it is on by default
  for a new Worker), because the logs would keep the callback's address with Google's one-time code in it.
- Free plan: 100,000 Worker requests a day, 10 ms of processor time each. Past that, sign-in stops until the next day
  (UTC); the app itself carries on.
