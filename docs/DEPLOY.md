# Deploying Lofi Focus on Cloudflare (free)

**Tóm tắt cho Dung (tiếng Việt).** App gồm file tĩnh (thư mục `dist/`) và một hàm nhỏ `/api/sync` lưu dữ liệu đồng bộ trong
database D1. Cả hai chạy miễn phí trên Cloudflare Pages. Bạn cần: tài khoản Cloudflare (miễn phí), khoảng 30–45 phút, và đã quyết
định phần "Trước khi đưa lên mạng" bên dưới. Cách đơn giản nhất là **Cách A**: đăng nhập `wrangler` một lần rồi chạy vài lệnh
(không cần GitHub). Sau khi xong, chạy `pnpm smoke https://<địa-chỉ-của-bạn>`: toàn bộ dòng phải là PASS. Mình không bao giờ xin
mật khẩu hay token của bạn; việc đăng nhập tự bạn làm trong trình duyệt khi `wrangler login` mở ra.

---

## 0. Before you publish

**Decided (Dung, 2026-11-30): nothing from lofi.co goes into the public build, and the features stay.**
`pnpm build:public` leaves out the lofi.co scene and the 15 lofi.co recordings (packs `lofi-co-scenes` and `lofi-co-legacy`, both
`localOnly`), and fails if any trace is left. The 15 **ambient sounds the app has everywhere** (local and deployed) are now its own:
made by code (`src/core/ambienceSynth.ts`: filtered noise, resonators, random events; no recording and no file, rendered in the
browser the first time a sound is turned up, a fraction of a second). Their icons are Lucide icons. So the deployed app has the
new Chill Vibes (porch, the default) and Work scenes (your own artwork), the Creative Commons and your own tracks, the 16 ambient
sounds (wind chimes included: a CC BY recording by juskiddink, credited in the app) with rain changing the scene,
pomodoro, tasks, statistics, presets, sync and the offline pack: the same features as your local build.

**The city rain is a recording**, not code (Dung found the synthetic rain not as good): `public/assets/ambience/gentle-rain.mp3`, a
30 s loop cut from the video "Gentle Rain" (re-encoded, 192 kbps). **Its licence is not confirmed**: Dung chose to ship it in the
deployed build; the credits page names it as "provided by the owner, who is responsible for the licence" (pack `own-sounds`). If
the source turns out not to allow sharing, remove that one entry's override in `src/content/ambiences.ts` and the app falls back to the
synthetic rain, or replace the file with a CC0 recording. The other 14 sounds are synthetic (Dung listened: fine). If one is not
good enough, it can be replaced by a real recording under a licence that allows sharing (CC0 is simplest), one sound at a time;
the app plays a file when an ambience has a file `src` instead of `synth:<id>`. The lofi.co recordings stay in the repository for
your own use: put `VITE_LOFI_CO_SOUNDS=true` in a `.env.local` file (not committed) and `pnpm dev` plays them instead (the deployed
build never does). `pnpm dev:public` shows exactly what the public build has.

Things only you can check:

1. **Your own tracks ship.** Pack `personal` (`myTracks` in `src/content/tracks.ts`) is in the public build, for example
   "Butterfly Piano Cover" (a cover of a BTS song), "Hazelwood At Ease", "A Garden in a Dream", "Ready to Spring", the Nom Tunes
   tracks, "Chasing Dreams", "Peaceful Night", "Soothing Sky". The app cannot know whether you may share them. If you are not sure
   about one, delete its line (or make the pack local-only by moving it into `localPacks` in `src/content/packs.ts`) before
   deploying: tracks of a local-only pack are left out of the public build like the lofi.co files.
2. **Your GitHub repository.** `public/assets/` is committed, so the lofi.co files are in the repository and its history. Make the
   repository **private** (GitHub → Settings → Danger zone → Change visibility), or do not push it at all (Method A needs no GitHub).
3. **Where your data lives.** Browser storage belongs to one address. Data created on `localhost` (dev or preview) is **not** on the
   deployed address: export a backup (Settings → Data and backup) before, import it after. Later, sync keeps the devices equal.
4. **The address is public** (anyone who learns it can open the app; search engines are asked not to index it, see `X-Robots-Tag`
   in `public/_headers`, which is a request, not protection). If you want a login in front of it: Cloudflare Zero Trust → Access →
   Applications → a self-hosted application for your `*.pages.dev` address with an email policy. Caveat: when the Access session
   expires, background requests (sync, service-worker updates) are answered with a login page and the app shows "máy chủ trả lời
   không hiểu được" until you open the site and sign in again.

## 1. What is deployed

| Part               | What it is                                                          | Where it comes from                            |
| ------------------ | ------------------------------------------------------------------- | ---------------------------------------------- |
| The app            | `dist/` from `pnpm build:public` (the **public** build)             | `vite build --mode public`                     |
| `/api/sync`        | a Pages Function (`functions/api/sync.ts` → `worker/handler.ts`)    | compiled by Wrangler / Pages from `functions/` |
| The database       | Cloudflare D1 `lofi-focus-sync` (tables `codes`, `records`, `rate`) | `worker/schema.sql`                            |
| Headers            | `dist/_headers` (security headers, CSP, cache rules)                | `public/_headers`                              |
| Settings of it all | project name, build output, D1 binding `DB`                         | `wrangler.toml`                                |

Always deploy the **public** build (`pnpm build:public`), never `pnpm build`: only the public build leaves local-only packs (the
lofi.co scene and sounds) out of `dist/`, and it fails if any trace is left. Static files are about 72 MB (largest file 10.4 MB, under the Pages
limit of 25 MiB per file and 20 000 files). Media stays in the project, no R2 (decided 2026-11-29).

## 2. Prerequisites

- Node 22 and pnpm (you have them), the project installed (`pnpm install`).
- A Cloudflare account: https://dash.cloudflare.com/sign-up (free plan, no card needed for what follows).
- Wrangler is run with `npx`, nothing is added to the project: the first `npx wrangler@4 …` downloads it.

## 3. Method A (recommended): deploy from your computer with Wrangler

Run these in the project folder, in a terminal, one at a time. Check what each should print before going on.

**3.1 Make sure the code is good.**

```bash
pnpm verify
```

Must end with the build output and no error (`public build: 28 local-only files kept out of dist/` appears).

**3.2 Log in (you do this part, in the browser that opens).**

```bash
npx wrangler@4 login
npx wrangler@4 whoami
```

`login` opens a Cloudflare page: sign in and press **Allow**. `whoami` must list your account and its **Account ID**.

**3.3 Create the database.**

```bash
npx wrangler@4 d1 create lofi-focus-sync
```

It prints a `database_id` (a UUID). **If it asks "Would you like Wrangler to add it to your config?", answer No**: `wrangler.toml`
already has the binding. Open `wrangler.toml` and replace `REPLACE-WITH-YOUR-D1-DATABASE-ID` with that UUID. The id is not a secret;
commit the change.

**3.4 Create the tables on the real database** (the file is safe to run again).

```bash
npx wrangler@4 d1 execute lofi-focus-sync --remote --file=worker/schema.sql
npx wrangler@4 d1 execute lofi-focus-sync --remote --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
```

The second command must list `codes`, `records` and `rate`. Without `--remote` Wrangler only touches a local copy.

**3.5 Create the Pages project and deploy.**

```bash
npx wrangler@4 pages project create lofi-focus --production-branch main
pnpm build:public
npx wrangler@4 pages deploy dist --project-name lofi-focus --branch main
```

`--branch main` makes it the production deployment (without it Cloudflare treats it as a preview). The last command prints the
address of this deployment (`https://<hash>.lofi-focus.pages.dev`) and the project address `https://lofi-focus.pages.dev`. Wrangler
reads `wrangler.toml`: it uploads `dist/`, builds `functions/` and attaches the D1 database as `DB`. The first upload takes a few
minutes (about 72 MB).

> If the project name `lofi-focus` is taken, pick another (`pages project create <name>` and use it in `--project-name`); the
> address becomes `https://<name>.pages.dev`.

**3.6 Check it** (needs Node 22.18 or newer, which you have):

```bash
pnpm smoke https://lofi-focus.pages.dev
```

Every line must be PASS. WARN means "worth knowing, not broken" (for example if the server ignores `Range` requests for videos).
What the checks are, and what a FAIL means:

| FAIL on…                                | Most likely cause and fix                                                                                              |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| the page, the first-paint picture       | wrong address, or `dist/` not uploaded: repeat 3.5                                                                     |
| headers of … match `public/_headers`    | `dist/_headers` missing (was it a `pnpm build:public`?) or Pages was not redeployed after editing the file             |
| a media file answers a Range request    | FAIL: status other than 200/206. WARN (200): fine, see above                                                           |
| no local-only (lofi.co) file served     | you deployed `pnpm build` instead of `pnpm build:public`: build the public one and deploy again                        |
| `/api/sync` is a function, not the page | the Function was not deployed (the `functions/` folder must be at the project root) or the project is not the one used |
| sync: unknown code … `no such table`    | step 3.4 was not run with `--remote`, or the `database_id` in `wrangler.toml` is not the real one                      |
| sync: create … status 500               | the D1 binding is not named `DB` (it is in `wrangler.toml`), or the project was deployed before the id was pasted      |

**3.7 Use it.** Open the address on the PC, the S24 and the MatePad; install it (Chrome menu → **Install app** / **Add to Home
screen**). On the first device: Settings → Sync devices → create a code. On the others: enter the code. Then run the device checks in
`docs/MANUAL_TESTS.md` (items 16–31, in particular the sync ones, 20–24).

## 4. Method B: automatic deploys from GitHub (optional, later)

Only if you want "push = deploy". Needs the private GitHub repository (section 0.2).

1. Cloudflare dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git** → pick the repository.
2. Framework preset: **None**. Build command: `pnpm build:public`. Build output directory: `dist`. Environment variable:
   `NODE_VERSION` = `22` (pnpm is chosen from the lockfile).
3. The D1 binding comes from `wrangler.toml` (step 3.3 must be done first, with the real id committed).
4. Save and deploy. Every push to `main` deploys to production; other branches get preview addresses (those also contain the sync
   Function but a **separate** D1 only if you give previews their own binding: by default they share the production one).

## 5. Updating the app later

```bash
pnpm verify
pnpm build:public
npx wrangler@4 pages deploy dist --project-name lofi-focus --branch main
pnpm smoke https://lofi-focus.pages.dev
```

- Installed copies show **"Có phiên bản mới của app"**; they update when you press it (the app never reloads by itself during a
  focus session).
- **Replacing a media file under the same name does not reach devices that already cached it** (the service worker keeps what was
  played or downloaded; `_headers` allows a week in the browser cache). Give a changed file a new name, or on the device use
  Settings → Use offline → delete downloaded media.
- Database changes only ever add tables or columns. Run `worker/schema.sql` again with `--remote` (it is idempotent) before
  deploying a version that needs a new table.

## 6. Running it

| I want to…                        | Do this                                                                                                                                                          |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| see errors from the sync function | `npx wrangler@4 pages deployment tail --project-name lofi-focus`, or dashboard → the project → **Functions** → **Logs**                                          |
| go back to an earlier version     | dashboard → the project → **Deployments** → pick one → **Rollback to this deployment**                                                                           |
| look at the data on the server    | `npx wrangler@4 d1 execute lofi-focus-sync --remote --command "SELECT COUNT(*) FROM records"` (records are JSON, the code itself is never stored, only its hash) |
| delete the data of one share code | in the app: Settings → Sync devices → Delete data on the server                                                                                                  |
| use my own domain                 | dashboard → the project → **Custom domains** → **Set up a custom domain** (DNS must be on Cloudflare)                                                            |
| remove everything                 | `npx wrangler@4 pages project delete lofi-focus` and `npx wrangler@4 d1 delete lofi-focus-sync`                                                                  |

## 7. Cost and limits (free plan; check the Cloudflare pricing pages, numbers change)

| Thing                         | Free allowance (at the time of writing)              | What this app does                                                                                         |
| ----------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Static files and bandwidth    | unlimited requests and bandwidth                     | about 72 MB once per device (the service worker caches it)                                                 |
| Files per site / per file     | 20 000 files / 25 MiB each                           | about 70 files, largest 10.4 MB                                                                            |
| Pages Functions (`/api/sync`) | 100 000 requests per day (shared with Workers free)  | one request per sync: at start, a few seconds after changes, when back online: a few hundred a day at most |
| D1 reads / writes             | 5 million rows read and 100 000 rows written per day | a sync reads up to 400 rows and writes only changed records                                                |
| D1 storage                    | 5 GB                                                 | a few MB (the app limits a code to 50 000 records)                                                         |

If a limit is hit the app keeps working locally; sync shows an error and tries again later. The function also limits itself to 120
requests per minute per code and 600 per minute per address.

## 8. What protects what

- A **share code** is the only credential for the synced data: 150 random bits, hidden until "Show code", never stored on the server
  (only its SHA-256). Whoever has it can read, change and erase that data; there is no way to recover a lost code.
- The function accepts only requests from its own address (browser requests from other sites get 403) and rejects bad or oversized
  input; the app page carries a strict Content-Security-Policy (`public/_headers`, tested in `tests/e2e/csp.spec.ts`).
- Nothing in the app asks for an account or personal data, and nothing is sent anywhere except the sync function of the same site.
