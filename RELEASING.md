# Releasing the app

The app ships as a direct download, not through any app store:

| System | File | Notes |
| --- | --- | --- |
| Mac | `<Name>-<version>.dmg` | Signed and notarized. One universal build for Apple-silicon and Intel Macs, macOS 12 and later |
| Windows | `<Name>-<version>-Setup.exe` | Installs for the current user, no admin needed. Windows 10 and 11, 64-bit (also runs on ARM PCs) |
| Linux | `<Name>-<version>-x86_64.AppImage` and `-arm64.AppImage` | One file, no install: make it executable and run it |

## Launch checklist for 1.0.0

**Done:**

- [x] Name and permanent app ID: Myelin, `com.myelincontext.myelin`, developer Halftone
- [x] Licence keys turned on: 7-day trial, $29. The signing key is in `~/.myelin/license-signing-key.pem`,
      and a key for your own copy is in `~/.myelin/my-licence-key.txt`
- [x] Electron 45 (the supported version) with its security switches set; test hooks off in release builds
- [x] Menus with About, Check for Updates, Help, Contact Support, Privacy Policy, Licence Agreement, Third-Party Notices
- [x] Licence agreement (`EULA.md`, also shown by the Windows installer), privacy policy (`PRIVACY.md`),
      credits (`THIRD_PARTY_NOTICES.md`), guide (`GUIDE.md`), release notes (`RELEASE_NOTES.md`)
- [x] Website in `website/`, built by `npm run site`, with the update file `latest.json` and download checksums
- [x] Builds for Mac, Windows and Linux

**Done since:** domain bought; support moved to Discord (Help menu, site, guide, licence, privacy);
Stripe checkout with automatic licence keys (`functions/api/licence.js` and the `/thanks/` page, tested
against a pretend Stripe); Cloudflare publishing (`npm run deploy`, `npm run upload`).

**Your turn, in this order** (each needs your accounts or money; full steps in "Going live" below):

1. **Cloudflare**: put the domain on Cloudflare, log in the command line, make the downloads bucket,
   publish the site.
2. **Stripe**: make the $29.99 product and Payment Link, then give the site its two secrets. Test it in
   test mode first.
3. **Back up the signing key** `~/.myelin/license-signing-key.pem` (password manager). It's also going
   into Cloudflare as a secret, but keep your own copy.
4. **Apple Developer Program** and the signed Mac build (steps 2–4 under "Once, before the first
   release"). Until then, other Macs refuse to open the download, so don't announce before this.
5. **Fill in the governing law** in `EULA.md` (`[your country or state]`), and ideally have a lawyer read it.
6. **Logos**: the Claude mark is drawn to match Anthropic's; check their brand guidelines. The Codex
   and Grok icons are placeholders.
7. **Try Windows and Linux** once on real computers.
8. **Optional**: Windows signing certificate; the GitHub link (`github` in `brand.json`), keeping in mind
   that with the source public, anyone can build a copy without the licence check.

## Going live: Cloudflare, Stripe and Discord

### 1. Cloudflare (website, licence keys, downloads)

1. Make a free account at dash.cloudflare.com. If you bought myelincontext.com somewhere else, choose
   **Add a domain**, enter it, pick the Free plan, and change the domain's nameservers at the place you
   bought it to the two Cloudflare shows you (it can take up to a day). If you bought it from Cloudflare,
   it's already there.
2. In this folder, log the command line in (it opens your browser; you sign in there):

   ```bash
   npx wrangler login
   ```

3. **Downloads.** In the dashboard, open **R2** and turn it on (it asks for a card, but the first 10 GB
   are free and downloads cost nothing). Then make the bucket and upload the files:

   ```bash
   npx wrangler r2 bucket create myelin-downloads
   npm run upload
   ```

   In the dashboard: **R2 → myelin-downloads → Settings → Custom Domains → Connect Domain**, and enter
   `downloads.myelincontext.com`. That's the `downloadBase` the website links to.
4. **Website.** Make the project once, then publish:

   ```bash
   npx wrangler pages project create myelin --production-branch main
   npm run deploy
   ```

   In the dashboard: **Workers & Pages → myelin → Custom domains**, add `myelincontext.com` and
   `www.myelincontext.com`.
5. **Email, free:** **Email → Email Routing** forwards an address like support@myelincontext.com to
   your own inbox. Stripe wants a support email or phone on your account even though support is on Discord.

### 2. Stripe (payments)

Do all of this in **test mode** first (the toggle at the top right), then repeat it in live mode.

1. **Product:** Product catalog → Add product → name *Myelin*, one-off price **$29.99**. Put its id
   (`prod_…`) in `brand.json` under `stripeProducts`. The key page gives keys only for products listed
   there. `prod_Vo42GBwm1vbeWK` is already listed.
2. **Payment Link:** Payment Links → New → choose Myelin. Under **After payment**, choose *Don't show
   confirmation page* and redirect customers to:

   ```
   https://myelincontext.com/thanks/?session_id={CHECKOUT_SESSION_ID}
   ```

   Save it. Note its URL (`https://buy.stripe.com/...`) and its id (`plink_...`, shown in the link's details).
3. **A key the website can use**, limited to reading orders: Developers → API keys → **Create restricted
   key**, name it *Myelin website*, set **Checkout Sessions** to *Read* and leave everything else at
   *None*. Copy it (`rk_test_...` or `rk_live_...`).
4. **Give the website its secrets.** Each command asks you to paste the value (it's stored encrypted
   at Cloudflare, never in a file):

   ```bash
   npx wrangler pages secret put STRIPE_KEY --project-name myelin
   npx wrangler pages secret put STRIPE_PAYMENT_LINK --project-name myelin
   npx wrangler pages secret put LICENCE_SIGNING_KEY --project-name myelin < ~/.myelin/license-signing-key.pem
   ```

5. Put the Payment Link URL in `storeUrl` in `brand.json`, then `npm run deploy`. The Buy page and the
   app's *Buy a licence* button now lead to Stripe.
6. **Test it:** open the Buy page, pay with card `4242 4242 4242 4242` (any future date, any CVC). You
   should land on the thank-you page with a key, and the app should accept it under Your AI → Licence.
7. **Go live:** switch Stripe to live mode, repeat steps 1–4 with live values, add the live product's
   id to `stripeProducts` (live mode gives it a new one), update `storeUrl`,
   `npm run deploy`, and buy it once yourself (then refund it) to be sure.
8. **Tax.** With Stripe you are the seller, so sales tax and VAT are yours to handle. Turn on **Stripe
   Tax** (Settings → Tax) to have it work out and collect the right tax on each sale, and ask an
   accountant which places you need to register in.

Refunds are done in Stripe (Payments → the payment → Refund). Keys are checked offline, so a refunded
key keeps working; the licence agreement says refunded buyers must stop using it.

### 3. Discord (support)

The app's **Help → Get Help on Discord**, the website and the guide all link to your invite. Make sure it
never expires (Invite People → Edit invite link → Expire after: **Never**). Channels that help:
*announcements* (new versions), *help*, *feedback*, and *show-your-brain* for screenshots. Lost keys:
a buyer can reopen their thank-you link, or you can find the order in Stripe and run
`npm run license -- issue "Their name"`.

## Setup details

### Once, before the first release

**1. Pick the name.** It lives in one file, `brand.json`. To change it everywhere (window, menus, the
Claude connection, the data folder, the build):

```bash
npm run rename -- "New Name"
```

That also sets the bundle id to `com.newname.app`. If you own a domain, change `appId` in `brand.json`
and `package.json` to match it (for example `com.yourdomain.newname`). Settle both before the first
release: macOS ties people's permissions and settings to the bundle id, so changing it later starts
everyone over.

**2. Join the Apple Developer Program** at developer.apple.com ($99 a year). The name you enrol under is
what macOS shows as the developer.

**3. Make a Developer ID certificate.** In Xcode: Settings → Accounts → Manage Certificates → + →
*Developer ID Application*. Without Xcode: on developer.apple.com go to Certificates → +, choose
*Developer ID Application*, and upload a request made in Keychain Access (Certificate Assistant →
Request a Certificate from a Certificate Authority). Then check that this Mac has it:

```bash
security find-identity -v -p codesigning
```

It should list `Developer ID Application: <your name> (<TEAM ID>)`.

**4. Store your notarization login in the keychain.** Make an app-specific password at account.apple.com
(Sign-In and Security → App-Specific Passwords), then run this and paste the password when it asks.
It stays in your keychain, never in a file:

```bash
xcrun notarytool store-credentials "notary" --apple-id "<your Apple ID email>" --team-id "<TEAM ID>"
```

**5. Turn on licence keys (when you're ready to charge).** Run this once. It makes a signing key pair:
the private half is saved in `~/.myelin/license-signing-key.pem` (back it up, never share it) and the
public half goes into `brand.json`:

```bash
npm run license -- keygen
```

From then on every build is a free trial (`trialDays` in `brand.json`, 14 by default). After the trial,
the brain keeps working, but Claude and Codex can't read notes through the app until a key is entered
in the Your AI panel. Put your checkout page in `buyUrl` in `brand.json` so the panel links to it.
For each sale, make the buyer's key and send it to them:

```bash
npm run license -- issue "Buyer's name"
```

Keys are checked on the buyer's computer, with no server, so any shop works (Lemon Squeezy, Gumroad,
Paddle, Stripe). To send keys automatically, have the shop's "order paid" webhook run the same code
(`issue()` in `src/license.js`) on a small server. A determined person can get around an offline check;
that's the usual trade-off for indie apps, and it never locks out a paying customer.

**6. Turn on update checks.** Put a small file on your website, for example
`https://yourdomain.com/latest.json`:

```json
{ "version": "1.2.0", "url": "https://yourdomain.com/#download", "notes": "Faster search.",
  "files": { "mac": { "url": "https://…/App-1.2.0.dmg", "sha256": "…", "size": 123 }, "win": …, "linux-x64": …, "linux-arm64": … } }
```

`npm run site` writes it for you from the files in `dist/`. Set `updateUrl` in `brand.json` to its
address. Once a day the app reads it, and when there is a newer version a white update button appears
in the toolbar. Clicking it shows the version and notes; **Update and restart** downloads the file for
that computer, checks its SHA-256, swaps the app and opens it again (see `src/updater.js`). Where the
app can't replace itself (run from the disk image, a folder it can't write to), it opens `url` instead.
Build all four downloads before each `npm run site`: a platform missing from `dist/` can't update in
the app.

## Each release

1. Raise `version` in `package.json` (for example 1.0.0 → 1.0.1).
2. Build, sign and notarize (a few minutes; Apple checks the app):

   ```bash
   APPLE_KEYCHAIN_PROFILE=notary npm run dist
   ```

3. Notarize the disk image too, so the first open passes the check even offline:

   ```bash
   xcrun notarytool submit "dist/<Name>-<version>.dmg" --keychain-profile notary --wait
   xcrun stapler staple "dist/<Name>-<version>.dmg"
   ```

4. Check it the way a buyer's Mac will:

   ```bash
   spctl -a -vvv -t exec "dist/mac-universal/<Name>.app"
   ```

   It should say `accepted` and `source=Notarized Developer ID`.

5. Build Windows and Linux too (they build on this Mac):

   ```bash
   npm run dist:win
   npm run dist:linux
   ```

6. Update `releaseNotes` in `brand.json`, then rebuild the website. It writes `latest.json` (so existing
   users get the update button, with each download's checksum) and `SHA256SUMS.txt` from the files in `dist/`:

   ```bash
   npm run site
   ```

7. Upload the downloads, then publish the website (which tells existing users about the update):

   ```bash
   npm run upload
   npm run deploy
   ```

### Windows signing

Windows shows a "Windows protected your PC" (SmartScreen) warning for unsigned installers. Buyers can
click *More info → Run anyway*, but a code-signing certificate removes the warning. The cheapest route
is Azure Trusted Signing (about $10 a month); classic certificates from Sectigo or DigiCert cost
$200–400 a year. electron-builder signs automatically once it is set up (see its docs, "Windows code
signing").

## Other commands

| Command | What it does |
| --- | --- |
| `npm start` | Run from the project, for development |
| `npm run pack` | Build the `.app` only, unsigned, into `dist/` (quick check) |
| `npm run dist:unsigned` | Build the `.dmg` without signing. It runs on this Mac, but other Macs will refuse to open it |
| `npm run dist:win` / `dist:linux` | Build the Windows installer / Linux AppImages |
| `npm run license -- check KEY` | Check that a licence key is valid |
| `npm run site` | Build the website into `website/` |
| `npm run deploy` | Build the website and publish it to Cloudflare Pages |
| `npm run upload` | Upload this version's downloads to Cloudflare R2 |
| `npm run benchmark -- <folder>` | Measure the token savings on a notes folder (see BENCHMARK.md) |

## Good to know

- **Applications folder.** Claude and Codex start the connection from the app's own location, so the
  app offers to move itself into Applications the first time it is opened from anywhere else. If
  someone moves it after connecting, the app updates the Claude Desktop and Codex entries on its
  next launch (keeping a backup of each config).
- **Linux.** An AppImage runs from a temporary folder that changes each time, so the app copies its
  connector to its data folder (`~/.config/<Name>/connector`) and points Claude and Codex at the AppImage
  file itself. If someone moves the AppImage, the app updates the entries on its next launch.
- **Untested systems.** The Windows and Linux builds were made and their special code paths checked
  on a Mac, but neither has been run on a real Windows or Linux computer yet. Try each once before
  selling them.
- **Size.** The universal `.dmg` is about 200 MB. Separate Apple-silicon and Intel downloads would
  be about half that each (change `arch` in `package.json` to `["arm64", "x64"]`).
