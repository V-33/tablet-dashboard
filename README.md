# Tablet dashboard

A desk dashboard for a Samsung Galaxy Tab A 10.1 (SM-T515): clock, weather, today, to-dos, attendance, calendar and notes, with a standby mode. Plain HTML, CSS and JavaScript with no build step.

## Put it on the tablet

### 1. Publish the page

GitHub Pages is free only for public repositories. The code holds no names, keys or timetable, so it is safe to make public.

1. In the repository: **Settings > General > Danger Zone > Change visibility > Public**.
2. **Settings > Pages > Deploy from a branch > main, / (root) > Save**.
3. After a minute it is at `https://<your GitHub name>.github.io/tablet-dashboard/`.

All Pages sites under one GitHub name share the same browser storage. Do not open pages you do not trust under your own name on the tablet.

### 2. Open it full screen

| | Chrome, free | Fully Kiosk Browser |
|---|---|---|
| Full screen | Menu > Add to Home screen > Install | Set the address as the start page |
| Notes and PDF import | Works | File upload needs the paid PLUS licence |
| Standby lowers the brightness | No | PLUS, with the JavaScript interface on |
| Standby turns the screen off | Android does it after its own timeout | PLUS: at once |

Try Chrome first. In Android, set **Settings > Display > Screen timeout** to 1 or 2 minutes. The dashboard keeps the screen on while you use it, and lets go in standby.

For Fully with PLUS: turn on the JavaScript interface and file uploads in its settings (menu names vary by version). Leave its keep-screen-on setting on, because the dashboard turns the screen off itself. The JavaScript interface gives a page control of the tablet, so keep only this address in the URL whitelist.

### 3. Fill it in, on the tablet

- **Classes**: add each course with attended and held so far, then the weekly class times.
- **Settings**: choose your town, the minimum attendance and when standby starts.

### 4. Import from VTOP (VIT Chennai)

You sign in to VTOP yourself, in Chrome. The dashboard never sees your password.

1. In the dashboard: **Classes > Import from VTOP > Copy bookmark**.
2. In Chrome, bookmark any page. Edit that bookmark: name it `Dashboard` and replace its address with what you copied.
3. Open VTOP and sign in. Tap the address bar, type `Dashboard` and pick the bookmark. Tap **Send to the dashboard**.
4. The dashboard opens with what it found. Check it and tap **Import**. If it does not open, tap **Copy** instead and paste in **Import from VTOP**.

If the bookmark does nothing, open the timetable, attendance or exam page in VTOP, copy all of it, and paste that. Do the same again whenever VTOP changes. Importing twice adds nothing twice, and keeps your topics, minimums and notes.

The bookmark asks VTOP for the timetable, attendance and exam pages of the newest semester with a timetable. It sends nothing to any other site. This is not an official VTOP feature, so check important exam times on VTOP itself.

### 5. Link Google Calendar and Tasks (optional)

Google can refuse a normal sign-in inside kiosk browsers. So a small script in your own Google account does the reading, and the tablet asks it with a key. Do this on a computer.

1. Open [script.google.com](https://script.google.com), choose **New project** and paste in `bridge/Code.gs`.
2. **Project Settings > Show "appsscript.json"**. Back in the editor, replace that file with `bridge/appsscript.json`.
3. Choose `makeKey` in the toolbar and press **Run**. Google warns that it has not verified the app, because the app is yours. Choose **Advanced**, continue, and allow it. The key appears in the log.
4. **Deploy > New deployment > Web app**. Execute as **Me**, access **Anyone**. Copy the address that ends in `/exec`.
5. On the tablet: **Settings > Link Google**, then type in the address and the key.

"Anyone" is needed because the tablet does not sign in. Someone would need both the address and the 64-character key to get an answer. The script can read your calendar and change your default task list, and nothing else. Run `makeKey` again to lock out the old key.

### 6. Look after the battery

Do not leave it on the charger all day. Set a smart plug to a few short charging periods, and keep the charge between about 20% and 80%. The dashboard asks you to unplug at 80% and plug in at 20%.

## Exam mode

Turn it on in **Exams**. Home then shows the next exam with its date and time, and on the day the time and venue in large type. Below it are the topics left to cover, the topics left to revise, and the notes linked to that course. Tap a topic when you have covered it, and again when you have revised it. Tap an exam at the bottom to look ahead. A reminder comes an hour before.

## Standby

- Starts after 5 idle minutes, or 1 minute at night. The **Standby** button starts it at once. Tap to wake.
- **Automatic**: a dim clock while charging. On battery, and from 23:00 to 6:30, the screen is allowed to turn off.
- It stops every animation, drops the rest of the page from memory and redraws once a minute.
- This tablet has an LCD, so a black picture alone saves little. Most of the saving comes from lower brightness or from the screen turning off.
- A reminder before a class wakes the dim clock. When the screen is off, Android may hold the reminder back until you wake it, so keep phone alerts for anything important.
- **Hide** shows only the time. It is for passers-by, and is not a lock.

## Where your data goes

| Data | Stored | Sent |
|---|---|---|
| Notes, PDFs, pictures, attendance, courses | On the tablet | Nowhere |
| Backup | A file you save, locked with your passphrase | Nowhere |
| Calendar and tasks | A copy on the tablet | Between your Google account and the tablet |
| Google key | On the tablet, never in backups | To your own script only |
| Town | On the tablet | Open-Meteo, rounded to about 11 km |

No analytics and no outside fonts or scripts. The page's security policy blocks every other address. Clearing the browser's data erases notes, so save a backup now and then.

## Changing the code

- `npm test` runs the tests.
- `npm run sw` after any change, so the tablet picks it up. It then arrives the second time the page is opened.
- `node tools/build-sample.mjs out.html` makes the sample version with made-up data (needs `esbuild`).

Fonts: Geist (OFL). PDF viewer: PDF.js (Apache 2.0). Weather: [Open-Meteo](https://open-meteo.com) (CC BY 4.0).
