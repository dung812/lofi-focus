# Manual tests (real devices)

Headless Chrome has no audio output, so these cannot be automated. Run the list on **PC (Chrome)**, **Samsung S24 Ultra
(Chrome)** and **HUAWEI MatePad 11.5 (Chrome)**. Open the production build (`pnpm build && pnpm preview`, then the
"Network" address from another device, or the deployed URL later). Note "pass / fail / what you heard" per item.

Tags: **[all]** every device, **[S24]**, **[Pad]** (MatePad), **[PC]**.

1. **[all] Device check.** Settings → Device check → copy the result and send it. We need the MatePad CSS viewport
   (to fix the 1100×733 stand-in) and to see Wake Lock / Media Session = supported.
2. **[all] Start.** Tap "Chạm để bắt đầu": music is audible within ~2 s; the mixer shows the pause button. Reload the page:
   there is no sound until you tap again, but your sliders and mood are back.
3. **[all] Music.** Switch Chill → Jazz → Sleepy: the old track fades out and the new one in, no hard cut and no pop.
   Next / Previous / Shuffle work; with shuffle on, Next never repeats the track that is playing. Let one track finish by
   itself: the next starts without a gap.
4. **[all] Sliders are clean.** Drag Master, Music and a few ambience sliders quickly from 0 to 100 and back: no
   crackling or "zipper" noise.
5. **[all] Seamless loops.** Set Wind 60 % and Waves 60 %, listen for ≥ 2 loops (~40 s each). Any click or hiccup at the
   loop point? Name the sound. (Measured: no silence at the seams; Wind has the biggest sample jump at the seam, so
   listen to it first.)
6. **[all] Rain scene.** City rain 0 → 12 %: the scene crossfades to rain (no black flash). Drag to 7 %: stays rain.
   Below 5 %: back to dry. Switch day/night while raining: stays rain. Forest rain does **not** change the scene (by design).
7. **[S24][Pad] Touch comfort.** In the bottom sheet / floating panel: dragging a slider never drags the sheet; a
   vertical swipe over the list scrolls it; no accidental taps on neighbouring rows. Check portrait and (Pad) landscape.
8. **[S24][Pad] Background.** Play music + two ambience sounds, press Home / switch app for 2 minutes, come back: sound
   kept playing the whole time (tell us if it stopped, and after how long); the video resumes on return.
9. **[S24][Pad] Lock screen.** Lock the phone: the notification / lock screen shows "Chill 2 · Lofi Focus"; play, pause,
   next, previous work (also from a Bluetooth headset if you have one). Pause from there: the app's button follows.
10. **[all] Wake Lock.** Settings → "Giữ màn hình sáng" on: the screen stays on past the device's normal timeout while the
    app is visible; off again → it sleeps normally. (The switch is greyed out with a hint if the browser lacks support.)
11. **[all] Memory and heat.** Turn on 6+ ambience sounds for 15 minutes. PC: Chrome Task Manager (Shift+Esc) memory
    for the tab should stay roughly ≤ 400 MB. Phone / tablet: no noticeable heat, no tab reload ("Aw, Snap").
12. **[all] Offline after use.** With network on, play a couple of tracks and switch on a few ambience sounds (that
    caches them). Airplane mode, reopen the app: what you already played still plays and seeks. Files you never played
    will **not** play unless you used the offline pack (Phase 4A, items 16-18 below); tell us what you observe.

Jazz additions (add to item 3): play each of the three new jazz tracks (open the track list → pick it). Is the volume about
the same as Jazz 1–3 (gain trims are measured, not heard)? Does _If I Can't Dance It's Not My Revolution_ (8 min) suit
focus music? Tell us which to keep or drop.

Subjective, tunable defaults (decide after listening): master 70, music 60, first-run mix = City rain 20 + Fireplace 15
(note: it also makes the very first scene a rainy one).

## Phase 3A — Focus, timer, Todo (on S24, MatePad and PC)

1. **Background accuracy.** Start a 25-minute focus (or set 2 minutes in Settings → Pomodoro), lock the screen / switch app and
   come back: the time must match a real clock (drift < 1 s), and the phase must have ended on time if you waited.
2. **End-of-phase cues with the screen locked.** Turn on "Thông báo hệ thống" (allow the browser prompt), start a 1-minute
   phase, lock the phone: do you get the notification, the chime and the vibration? If the chime is silent with the screen off,
   say so (AudioContext may be suspended; it plays when the page is visible).
3. **Notification tap** brings the app back to the front (does not open a second copy).
4. **Reopen mid-phase.** Start a phase, close the tab / the PWA for a minute, reopen: the time is right and the phase still runs.
   Close it for longer than the phase: "Phiên đã kết thúc X phút trước" and one session recorded.
5. **Flip clock.** Full screen on the MatePad (3:2) in both orientations, and on the S24 portrait: are the digits big, centred,
   not cropped? Does Esc / the close button leave full screen?
6. **Immersive.** After 5 seconds without touching, the dock fades; one touch brings it back. Does it feel too eager?
7. **Todo on touch.** Add a task, tick it, open ⋯ → delete → "Hoàn tác". Scrolling a long list does not drag the sheet; rows are
   easy to hit; the bottom of the list can be scrolled into view at the half-height sheet.
8. **Daily reset.** Tick a daily task, change the device date to tomorrow (or wait past midnight): it is un-ticked again.
9. **Import-ready data.** After a few days of real use, tell us if anything about tasks / sessions looks wrong (stats arrive in 3B).

## Phase 3B — Statistics, history, backup

10. **Real numbers.** After a few days of real use: do Today / Streak / Total and the week chart match what you actually did?
    Is the % against the previous week sensible?
11. **Export → wipe → import on the phone / tablet.** Settings → Data and backup: export JSON on the PC, send it to the phone,
    import it there (preview first, then Apply). Same file twice: "Không có gì mới để nhập".
12. **Your real Cà Chua file.** Import the todo export from your Cà Chua app: send it to us if anything looks wrong (titles,
    tags, checklist, daily tasks).
13. **CSV in Excel / Sheets.** Open the CSV export: Vietnamese text is correct, one row per session.
14. **Repeat-one.** Turn on repeat in the mixer: the track loops without a gap; Next still moves on.
15. **End-of-phase alert.** In the timer tab try all four Chuông / Rung combinations with a 1-minute phase: you hear the chime
    and / or feel the vibration accordingly. With both off, the screen edges must glow and the time must pulse so you notice.
    Does the glow feel too strong or too weak? (The vibration button is greyed out on a PC: that is expected.)

## Phase 4A — Presets, share links, offline pack

16. **Presets.** In the mixer save two or three mixes (e.g. "Mưa chiều", "Cà phê sáng"), switch between them: volumes glide with
    no click or pop, the scene follows (rain on / off). Do you expect a preset to remember the track too? (Today it does not.)
17. **Share link on the phone.** On the PC copy a link of a mix, send it to the S24 / MatePad through your usual messenger and
    open it: after the start tap the mix plays, the toast says it was applied, and the address bar no longer has `#mix=…`.
    Does the messenger keep the whole link (it is ~100-300 characters)?
18. **Offline pack.** Settings → "Dùng ngoại tuyến" → download all on Wi-Fi (note the size shown and how long it takes). Switch
    on airplane mode, close the app completely, reopen it: every mood, every ambience sound and all scenes play, seeking in a
    track works. Then "Xóa media đã tải" and check the storage line in Device check goes down.
19. **Storage pressure.** On the S24 check Settings → Device check shows a sensible "used / allowed" storage; if the download fails
    part-way, does the app say how many files failed and does "Tải tiếp" finish the job?

## Phase 4B - Sync (needs the Cloudflare setup of Phase 5 first)

20. **Two devices.** On the PC: Settings, Sync devices, create a code, add a task. On the phone: enter the code (or open the copied
    link), join: the task appears. Add one on the phone, press "Sync now" on the PC: it appears there.
21. **Delete and edit.** Delete a task on one device, sync both: it is gone on both and does not come back. Edit the same task on
    both devices without syncing in between, sync both: the one edited last wins.
22. **Offline.** Airplane mode on the phone, tick a daily task and run a pomodoro, switch the network on: within a few seconds the PC
    shows them after its next sync. The status line says "Dang ngoai tuyen" (offline) while it is off.
23. **Language and pomodoro settings** travel too (change the language on one device).
24. **Secrecy.** The code is hidden until "Show code"; "Delete data on the server" empties the space (check on the other device
    that it reports that the code does not exist).

## Phase 4C - Polish

25. **First-run hints.** In a fresh browser profile (or Settings, "Xem lại gợi ý lần đầu") tap the start overlay: after a second three
    cards appear one after another, each next to the right dock button, never covering it or going off screen. On the S24 (dock at the
    bottom) and on the MatePad in both orientations. Are the texts clear? Do they come back after a reload (they must not)?
26. **Automatic day / night.** Settings, switch on "Tự đổi ngày / đêm theo giờ máy": the scene follows the clock; leave the app open
    across 18:00 (or 06:00) and check the scene crossfades by itself. Pressing the day / night button turns the mode off.
27. **Version and sources.** The bottom of Settings shows the version and build date; Settings, Music and licences lists the three
    asset packs.
28. **MatePad.** Send the Settings, Device check result: the scene crops (`focus` points) and panel proportions are adjusted from it.

## Scenes (Work and Chill Vibes)

29. **Work scene.** A fresh start shows the new "Work" scene (the programmer, the cat, the city window). Day, night and rain look right
    and loop without a visible jump; on the S24 (portrait) the crop keeps the monitor, mug and cat; on the MatePad in both orientations.
    Is anything cut off that should not be (the `focus` points are set from the notes that came with the pack)?
30. **Scene picker.** Dock, "Cảnh": four scenes locally (Hiên nhà quê, Gác xép, Thư phòng, Chill Vibes (cổ điển)), Hiên nhà quê selected; in English the first three read Country Porch, Cozy Loft, Garden Study. Choose
    Chill Vibes (cổ điển): the picture crossfades, the music and the sliders do not move, and the choice is still there after a reload.
    Choose Chill Vibes again.
31. **Public build.** `pnpm build:public && pnpm preview`: "Cảnh" shows three scenes (Hiên nhà quê, Gác xép, Thư phòng), `dist/assets/scenes`
    has only `chill-porch`, `lofi-desk` and `desk-work`, and Settings, Music and licences does not list the local-only scene pack.
    31b. **New Chill Vibes (porch) and wind chimes.** A fresh start shows the porch scene, rain at night, with City rain 20 % and Wind chimes
    15 %. Day, night, rain day, rain night loop without a visible jump; on the S24 (portrait) the crop keeps the corgi; on the MatePad
    the 1080p files play smoothly. Wind chimes (mixer, Ấm cúng): pleasant, not too sharp, no click every 30 s.
    31c. **Desk Work.** Choose Desk Work: four variants loop without a jump; after the AI upscale, on a 4K monitor the leaves and the
    books are sharp with no shimmer; on the S24 (portrait) the crop keeps the lamp, laptop and cup.

## Phase 5 - after the deployment (follow `docs/DEPLOY.md`)

32. **Smoke.** `pnpm smoke https://<your address>` ends with `ALL GOOD`. Send the output if anything is FAIL.
33. **Install on the three devices.** PC (Chrome: install icon in the address bar), S24 and MatePad (menu, Install app). The installed
    app opens full screen with the right icon and name; reopening it works with no network after the offline pack is downloaded
    (items 16-19, now on the real address).
34. **Sync across two real devices** (items 20-24) on the deployed address, once on Wi-Fi and once on mobile data.
35. **No local-only content.** On the deployed address the Scenes panel has no "Chill Vibes (cổ điển)", and Settings, Music and
    licences lists the packs without the local-only scene pack.
36. **Update.** Change something small, deploy again (DEPLOY.md section 5): the installed app shows "Có phiên bản mới" and updates
    when pressed, without losing tasks, presets or the sync code. Also with music and sounds playing: after "Tải lại" the page
    reloads within a couple of seconds (needs a second deploy after the fix of 2026-12-02 to be in effect).

## Ambient sounds (recordings, 2026-12-02)

37. **Listen to the 16 sounds** (`pnpm dev`, mixer, each slider to about 30 %, one at a time, with headphones and on the S24
    speaker): 15 recordings of pack `ambience-sounds`, the wind chimes the CC recording. No click where a loop restarts, two or three
    sounds together stay pleasant.
38. **Nothing else changed**: turning a sound up starts it within a moment (the first time it downloads the file), city rain
    still turns the scene rainy, "Tắt hết âm nền" and presets work, a mix saved before the change still has the same sounds on,
    the sounds are still there after a reload and offline once downloaded (Settings → "Dùng ngoại tuyến" lists 16 sound files).

## Importing a scene (the classic Chill Vibes on the deployed site)

39. **Import on the PC.** Open the deployed address, Scenes, "Chọn tệp cảnh…", select the 12 files of `public/assets/scenes/chill-vibes/`
    (Ctrl+A in the folder), name it "Chill Vibes (nhập)", "Nhập cảnh": it appears with "Nhập từ máy này" and is chosen at once. Day / night
    and rain change as usual; reload the page and it is still there and still chosen.
40. **Import on the S24 and the MatePad.** Copy the 12 files to the phone (USB, Drive, Zalo), open the app, Scenes, choose all 12 files in the
    picker. Does the picker let you select several files? Does the 1080p or 720p video play well (720p is used on the phone)?
41. **Delete.** The bin on the card asks first; after deleting, the default scene returns and the scene does not come back after a reload.

## Scene video that froze after a while (fixed 2026-12-02)

42. **Long session on the PC.** Open the deployed address, leave it running for a work session as usual (other windows on top, the
    screen turning off, the computer sleeping). Whenever you come back the scene must be moving (at most a short fade back to the
    same picture). Then Settings, Device check, "Video cảnh tự chạy lại": "Chưa lần nào" or "N lần, gần nhất lúc hh:mm (reason)". Send
    that line: "lỗi giải mã" confirms the cause found (Chrome's GPU process restarted under the video).
43. **If it still freezes** (it should not): before reloading, open `chrome://media-internals` in a new tab, Players, the
    `.mp4` with the highest number, and send the red lines of its log, plus the Device check line.
44. **Help dialog.** Scenes, "Cách chuẩn bị tệp cảnh": a dialog opens in the middle of the screen (also on the S24 and the MatePad, portrait and
    landscape) and its text scrolls when the window is short. Is the explanation clear enough to prepare a scene without help? Import a scene made
    of just `day.webp` + `day.mp4` to check the minimum works.
