# Tablet dashboard

A desk dashboard for a Samsung Galaxy Tab A 10.1 (SM-T515): clock, weather, today, to-dos, attendance, calendar and notes, with a standby mode. Plain HTML, CSS and JavaScript with no build step.

## Put it on the tablet

The dashboard is an Android app (Android 11 or newer). The same files also work as a web page, see [In a browser](#in-a-browser).

### 1. Install the app over the cable

1. Connect the tablet to the computer with a USB data cable. On the tablet, open the USB notification and choose **Transferring files**.
2. On the computer, open the tablet and copy `dashboard.apk` into its **Download** folder.
3. On the tablet: **My Files > Downloads > dashboard.apk**. Allow My Files to install apps when Android asks, then tap **Install**. You can take that permission away again afterwards.

Install later versions the same way, over the old one. Do not uninstall first, because that erases your data.

### 2. Updates

Every 6 hours, and only while it is open, the app reads `update.json` from the `main` branch here. If there is a newer build it downloads the changed files, checks each one against its SHA-256, and uses them in standby or the next time it opens. If the new build does not start, the old one comes back. Only a change to the Android part in `android/` needs a new app file.

This needs the repository to stay public. Anyone who can push to `main` can change what the app runs, so keep two-factor sign-in on for GitHub. You can turn updates off in **Settings > App**.

### 3. Fill it in, on the tablet

- **Classes**: add each course with attended and held so far, then the weekly class times.
- **Settings**: choose your town, the minimum attendance and when standby starts.

### 4. Import from VTOP (VIT Chennai)

**Classes > Import from VTOP > Open VTOP**. Sign in on VTOP's own page and the import starts by itself. Check what it found and tap **Import**.

After that the button says **Sync with VTOP**. While VTOP keeps you signed in, which is about an hour, attendance refreshes every 15 minutes without a tap. When that ends, tap Sync and sign in again. VTOP asks for a captcha at each sign-in, and this app does not get around it.

If VTOP shows attendance class by class, the Classes page lists the classes where it disagrees with your own mark. Classes it does not show yet keep your mark for up to 30 days.

You type the password and captcha into VTOP itself. The app does not read or keep them. Import asks VTOP for the timetable, attendance and exam pages of the newest semester with a timetable, and importing twice adds nothing twice. If it fails, copy the page in VTOP and paste it in **Import from VTOP**. This is not an official VTOP feature, so check important exam times on VTOP itself.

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

## Academic calendar

Import from VTOP also reads the academic calendar for General Semester. Holidays and non-instructional days show no classes and ask for no attendance. A working Saturday with, say, Friday day order shows Friday's timetable. To change a day yourself, tap its date in **Calendar**. That choice stays when you import again. Import again when the university changes its calendar.

## Your own events and reminders

**Calendar > Add**, or a tap on an empty spot, adds an event. Tap it to change or delete it. The bell beside a to-do sets a reminder for it. Events and reminders stay on the tablet and are in your backups. They do not go to Google.

At the time, the dashboard wakes from standby and shows the reminder. When the screen is off or another app is open, Android shows a notification with sound, also after a restart. That needs app version 1.2. In a browser, reminders appear only while the page is open.

## Notes by subject

Choose a subject above the list in **Notes** to see only its notes. New notes, pictures and imports then go into that subject, and you can change it beside the title. Exam mode shows the notes of the exam's subject. **Take picture** opens the camera. The picture goes straight into Notes and is not put in the gallery.

## Exam mode

Turn it on in **Exams**. Home then shows the next exam with its date and time, and on the day the time and venue in large type. Below it are the topics left to cover, the topics left to revise, and the notes linked to that course. Tap a topic when you have covered it, and again when you have revised it. Tap an exam at the bottom to look ahead. A reminder comes an hour before.

## Standby

- Starts after 5 idle minutes, or 1 minute at night. The **Standby** button starts it at once. Tap to wake.
- **Automatic**: a dim clock while charging. On battery, and from 23:00 to 6:30, the screen is allowed to turn off.
- It stops every animation, drops the rest of the page from memory and redraws once a minute.
- This tablet has an LCD, so a black picture alone saves little. Most of the saving comes from lower brightness or from the screen turning off.
- A reminder before a class wakes the dim clock. When the screen is off, Android may hold the reminder back until you wake it, so keep phone alerts for anything important.
- **Standby**, when you tap it, always shows the clock for 10 minutes, even at night or on battery. After that it follows the setting.
- **Screen off** goes black at once, and Android then turns the screen off after its own timeout. Reminders do not light it up. Tap to wake.

## Where your data goes

| Data | Stored | Sent |
|---|---|---|
| Notes, PDFs, pictures, attendance, courses | On the tablet | Nowhere |
| Backup | A file you save, locked with your passphrase | Nowhere |
| Calendar and tasks | A copy on the tablet | Between your Google account and the tablet |
| Google key | On the tablet, never in backups | To your own script only |
| Town | On the tablet | Open-Meteo, rounded to about 11 km |
| Updates | Code only | The app asks GitHub for files, and sends nothing of yours |

No analytics and no outside fonts or scripts. The page's security policy blocks every other address. Android's own cloud backup is turned off for the app. Uninstalling the app, or clearing its data in Android's settings, erases everything, so save a backup now and then and copy it off the tablet.

## In a browser

Serve the folder from any HTTPS address, such as GitHub Pages (**Settings > Pages > Deploy from a branch > main, / (root)**). Browsers cannot change the brightness, and clearing the browser's site data erases the dashboard's data. There, VTOP import uses a bookmark that **Import from VTOP** gives you.

## Changing the code

- `npm test` runs the tests.
- `npm run sw` after any change. It renews the offline copy and `update.json`, which is how the app notices.
- `npm run cable` shows this folder on a tablet connected by USB, and reloads it each time you save a file. It needs Node and Android's platform-tools (`adb`), USB debugging on the tablet, and **Settings > App > Cable testing** in the dashboard.
- `npm run apk` builds the app file. `tools/build-apk.sh` says what it needs. The signing key is not in this repository.
- `node tools/build-sample.mjs out.html` makes the sample version with made-up data (needs `esbuild`).

Fonts: Geist (OFL). PDF viewer: PDF.js (Apache 2.0). Weather: [Open-Meteo](https://open-meteo.com) (CC BY 4.0).

## Moving notes between phone, laptop and tablet

The dashboard is in Android's share menu, so notes move with Quick Share and nothing goes through a cloud drive.

- **To the tablet:** share a PDF, picture or text to the tablet with Quick Share. On the tablet open it with **Dashboard**. It becomes a note.
- **From the tablet:** open a note, tap **Share**, pick Quick Share and the phone or laptop.
- A Windows laptop needs [Quick Share for Windows](https://www.android.com/intl/en_in/quick-share/with-windows-pc/) and the same Wi-Fi. If the Wi-Fi blocks devices from seeing each other, use the phone's hotspot.

Other apps on the tablet can share to it in the same way.

### Subject folders

**Settings > Data on this tablet > Notes folder > Choose**. Make an empty folder, for example `Documents/Dashboard notes`, and allow it. Every note is then copied there, in a folder named after its subject. Over the USB cable, choose **File transfer** on the tablet and the laptop shows the same folders.

- A PDF, picture or `.txt` file you put into a subject folder becomes a note under that subject. Moving, renaming or editing a file does the same to the note.
- Deleting a note deletes its copy. Deleting a file does not delete the note: the file is written again.
- If a note changes in both places, both are kept.
- This is off until you choose a folder, because other apps with access to files can see it. Files take their space twice.
