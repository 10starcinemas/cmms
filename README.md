# 10Star Cinemas – Projector & Booth CMMS

**Portal:** https://10starcinemas.github.io/cmms/

A maintenance portal for projectors and media servers across all 10Star branches.
The web page is hosted on GitHub Pages. All data lives in a private Google Sheet
and is read and written through a Google Apps Script web app.

**This repository contains no business data.** Serial numbers, contacts and
maintenance records are stored only in the Google Sheet and are loaded after
the user signs in.

## How it works

```
Phone / PC  ->  index.html (GitHub Pages)  ->  Apps Script Web App  ->  Google Sheet
```

- Staff open the GitHub Pages link and log maintenance records.
- Records are saved to the Google Sheet and appear for all branches.
- The page refreshes from the sheet every 60 seconds (or press **Sync now**).
- If a branch loses internet, entries are kept on that device and sent automatically when it reconnects.

## Files

| File | Purpose |
|------|---------|
| `index.html` | The portal (upload this to GitHub). Renamed from `CMMS_GitHubPages.html`. |
| `sw.js` | Keeps a copy of the page on the device, so the portal opens without internet. It does not need changing with each version. |
| `manifest.webmanifest`, `icons/` | Name and icon for the phone's home screen. |
| `lib/` | jsPDF and jsPDF-AutoTable (MIT licence), used to make the KDM sheet PDF on the device, and jsQR (Apache 2.0 licence, text in `lib/jsqr-LICENSE.txt`), used to read hall QR tags. |
| `images/` | Cinema photos for the branch cards. |
| `Code_GitHubPages_API.gs` | Apps Script code that connects the page to the sheet. Paste into Apps Script, then deploy a new version. |
| `10Star_CMMS_Database.xlsx` | Starting data. Import into Google Sheets. Keep it off GitHub. |

## Setup

### 1. Create the Google Sheet
1. Open Google Sheets and choose **File > Import > Upload** the `.xlsx` file.
2. Choose **Create new spreadsheet**.
3. The tabs must be named `Branches`, `Screens`, `Logs` and `Movements`. Do not rename, reorder or delete columns in row 1.

**Upgrading from the earlier version (with a `Transfers` tab):** you do not need to re-import. Paste the new script and deploy a new version. The first time the portal loads, the script creates the `Movements` tab and copies the old `Transfers` rows into it (the old tab is left untouched and can be deleted later).

### 2. Add the Apps Script
1. In the sheet, open **Extensions > Apps Script**.
2. Delete the default code and paste in `Code_GitHubPages_API.gs`.
3. Type a password for the IT Administrator role in `ADMIN_PASSWORD` (at least 8 characters) and your email address in `ALERT_EMAIL`. Save.
4. Click **Deploy > New deployment > Web app**.
   - Execute as: **Me**
   - Who has access: **Anyone**
5. Authorize when asked, then copy the Web app URL (ends with `/exec`).

### 3. Publish the page on GitHub Pages
1. Create a new **Public** repository, for example `10star-cmms`.
2. Upload `index.html` (renamed from `CMMS_GitHubPages.html`) and commit.
3. Go to **Settings > Pages**. Set Source to **Deploy from a branch**, branch **main**, folder **/ (root)**, then Save.
4. After a minute or two the link appears: `https://<owner>.github.io/<repository>/`

### 4. Set up each device
1. Open the portal. The first time, it asks for the **system link**: paste the Apps Script URL. This is needed once per phone or PC.
2. Cinema Managers choose their cinema and tap **Open my cinema**. IT Administrators tap **IT sign-in** at the bottom and enter the password.

## Logins and roles

| | Cinema Manager | IT Administrator |
|---|---|---|
| Overview | Yes, including Mark Active and lamp hours | Yes |
| Registry | View only | View, add and edit |
| Log service | Yes, except Parts Swapping. Serial numbers are view only | Yes |
| History | Yes | Yes |
| KDM sheet | No | Yes |
| Movement | No | Yes |
| Tickets | Send and view | Send, view and change status |
| Cinemas shown | Only the one chosen at login | All |
| Password | Not needed | Needed |
| Stays signed in for | 30 days | 12 hours |

The Apps Script checks the role on every request. Managers are never sent KDM emails, branch contacts or movements.

**Changing the IT password:** edit `ADMIN_PASSWORD` in the Apps Script, save, and deploy a new version. This signs out every IT Administrator.

Five wrong passwords lock new IT sign-ins for 15 minutes. Signing in needs the internet, but a signed-in device keeps working offline. To change cinema or role, tap the cinema or role name in the header, then **Change cinema** or **Sign out**. Managers can choose any cinema, because there is no password: the choice keeps the screen relevant and is not a lock.

## Daily use

| Tab | What it does |
|-----|--------------|
| Overview | Branch cards, lamp alerts (85%+ of rated life), open tickets, late or missing PM, missing serial numbers |
| Registry | Searchable list of every screen, with Log PM and **Edit details** buttons, plus **+ Add screen** (see below) |
| Log service | Form for service records. The checklist starts empty: tick only the work that was done. For a *Lamp Replacement*, enter the hours of the old lamp; the hall is then reset to 0 |
| Parts Swapping (category in the form, IT only) | Exchange a projector, media server or lamp hours between two halls. The registry updates for both halls automatically |
| History | All submitted records, with CSV download |
| KDM sheet | Download a branch KDM sheet as a PDF with the details studios ask for (TCN form). **Edit cinema details** changes the KDM email, contact, address and TCN, and the details that are the same in every hall (audio, HFR, 3D, screen type, D-BOX, masking, ratio, install date, owner). Missing details are listed before the download and left blank in the file |
| Movement | Record and list every projector / media server movement between halls, branches, storage and vendors (see below) |

## Hall QR tags

A QR tag opens the portal on one hall, with the choice to report a problem or log a service.

- **What the QR code holds:** the address of this page and the hall code, for example `https://10starcinemas.github.io/cmms/?hall=AAA-H01`. Nothing else. Never put the System link, a password, a serial number or a contact in it.
- **Print beside it:** cinema name, hall number, hall code (in case the QR code is damaged) and the IT phone number.
- **Where:** on the wall or pedestal in the projection booth, not on the projector. The code belongs to the hall, so it stays right after an exchange.
- **Signing in** works as always. A tag gives no access by itself.
- **iPhone with the home screen icon:** the camera app opens the tag in Safari, which has its own sign-in. Use **Scan QR tag** in the service form or the problem report instead. The browser may ask for the camera.
- When a tag opens the portal and a form of another hall is unfinished, the portal asks whether to continue it or start a new one. **Scan QR tag** inside the service form asks the same. In the problem report, a scan only changes the hall: what you typed stays.

## Editing the fleet

You do not need to open the Google Sheet to change the `Screens` tab.

- **Edit details** (on each row): change seats, ratio, audio, HFR, install date, status, notes, and the projector and media server make, model, serial, firmware, light source, rated hours and runtime hours. Only the fields you change are saved.
- **+ Add screen**: pick the branch and screen number (the next free number is suggested). The hall, projector and server IDs are created automatically, for example `BKT-H06`, `PRJ-BKT-H06`, `SRV-BKT-H06`.
- Branch, screen number and IDs can not be changed after a screen is created, because service history and movements are linked to them.
- Screens can not be deleted from the portal. To retire a hall, set its status to *Down / Awaiting Parts* and add a note, or delete the row in the sheet by hand if you are sure.
- To exchange units between halls use **Movement**, and for a lamp change or service use **Log service**, so the history is kept.

## Asset Movement

Use it to track where each projector and media server has been. Pick a movement type:

| Type | Use it when | Registry |
|------|-------------|----------|
| Exchange between two halls | Two halls swap a projector or server (same or different branch) | Both halls updated |
| Install / replace unit in a hall | A new, spare or repaired unit goes into a hall; the old unit goes to storage, a vendor, repair or scrap | The hall takes the new unit's details |
| Move out / between places | A unit leaves a hall (for repair, loan, storage) or moves between storage rooms, vendors or branches | Log only. Optionally marks the hall *Down / Awaiting Parts* |

- Every record shows the from/to branch and is flagged **Inter-branch** when the two branches differ.
- Search by serial number (or click a serial in the list) to see the full history of one unit.
- Filter by branch, movement type or *Inter-branch only*, and download the list as CSV.
- If a returning unit has the same serial number as the one already in the hall, only the "install" record is added.
- Records are saved in the `Movements` tab. Old records have no date, and a branch is only filled in when the place name starts with a branch code.

## Things to know

- **Update delay:** a change from one branch can take up to 60 seconds to show on another. Press **Sync now** to refresh immediately.
- **Same item, same moment:** if two people edit the same projector at nearly the same time, the later edit wins. Only the boxes someone changed are saved, so an open form does not put other old values back. Log rows are always kept.
- **Records that arrive late.** A record typed without internet and sent later, also a Parts Swapping record, is added to the history. If hours for that hall were typed later on another device, the hall keeps those and the portal says so. The time comes from the `typedAt` column, which Script v14 adds to the end of `Logs` the first time IT signs in. From Script v15, a phone clock that is wrong by more than 2 minutes is corrected.
- **Hours are checked.** The portal asks before saving a reading that is lower than the last one, or that went up by more than about 16 hours a day since the last record.
- **Audio and HFR for the KDM sheet** and the other studio details are kept in extra columns, which the script adds to the end of the tabs the first time IT signs in. `Screens`: `audio`, `hfr`, `srvSw`, `prjSw` (software versions), `threeD`, `bright3D`, `screenType`, `dbox`, `masking`, `owner`. `Branches`: `tcn`, `address`, `country`, `kdmNotes`. Fill them in with **Edit details** and **Edit cinema details**, or type them in the sheet. In **Edit details**, one tick copies the KDM details to every hall of that cinema. Software versions move with the unit in an exchange and are cleared when a different unit is installed.
- **Changes are saved once.** If the connection drops and the portal sends a change again, the script recognises it and does not repeat it. It uses the `Processed` tab, which it creates by itself. Do not edit that tab.
- **Changes that can not be saved** are listed at the top of the page with the reason, and **Try again** and **Remove** buttons. They do not hold up other changes.
- **Hall status:** saving lamp hours never changes the status. In Log service the status box starts at the hall's current status and is saved only if you change it. After repairing a down hall, choose *Active*.
- **Parts Swapping** (maintenance form) moves the equipment details between the two halls in the `Screens` tab, adds a log row for each hall, and adds two rows to the `Movements` tab (projector and server swaps). Each hall keeps its own seats, branch and notes.
- **Runtime hours and lamp ratings** came from the original portal file, not from the May 2026 server details Excel.
- **Backups:** make a copy of the Google Sheet now and then. Use **File > Version history** to undo mistakes.

## Updating

- **Page changes:** upload a new `index.html` to the repository and commit. The site updates in 1–2 minutes.
- **Script changes:** edit the code in Apps Script, then **Deploy > Manage deployments > Edit > New version > Deploy**. The URL stays the same.
- **After pasting a new script:** put your own values back in `ADMIN_PASSWORD` and `ALERT_EMAIL`.

## Version numbers

The bottom of the portal shows both versions, for example `Portal v2.12.0 | Script v16`.

- **Portal** (`PORTAL_VERSION` in `index.html`) has three numbers. Raise the first for a big change (3.0.0), the second for a new feature (2.6.0) and the third for a small fix (2.5.1).
- **Script** (`SCRIPT_VERSION` in the `.gs` file) is the version number Google shows in **Deploy > Manage deployments**. Set it before deploying. Versions up to 10 do not report a number, so the portal shows `Script v10 or earlier`.
- Script v16 is the same code as v15. It was deployed again on 2027-01-01 when the sheet moved to a new owner account, which also gave a new system link.

### Version history

| Portal | Date | Changes |
|--------|------|---------|
| 2.13.0 | 2027-01-02 | Small motion that answers a tap: the gold mark slides to the chosen section and its icon moves once, ticks and messages draw in, and the status turns while syncing. Grey shapes show while the first data loads. Status buttons with counts in Registry and Tickets, dialogs rise from the bottom on phones, messages never cover the buttons of a dialog, and the Movement form comes first and follows steps. All motion is off when the device asks for less motion. No script change |
| 2.12.0 | 2027-01-01 | Clearer layout: Needs action comes first on Overview and each number opens its list, the service form follows the order of the work, the KDM sheet section says first whether a cinema is ready to send and keeps the chosen cinema after Sync now, Tickets is on the phone bar, phone cards start with the hall, and section names are shorter. Labels and contrast fixed. No script change |
| 2.11.2 | 2027-01-01 | Messages in the portal say 10Star CMMS, system or data file, and no longer name the Google Sheet. No script change |
| 2.11.1 | 2026-12-31 | **Scan QR tag** stands beside the hall list in both forms, so the boxes in the row stay level; the projector list starts with the hall code. No script change |
| 2.11.0 | 2026-12-29 | The status at the top shows when the data was last read from the Google Sheet, also without internet. No script change |
| 2.10.0 | 2026-12-29 | Hall QR tags: scan a tag to report a problem or log a service for that hall; **Scan QR tag** buttons in both forms. No script change |
| 2.9.4 | 2026-12-28 | Script v15: an open form no longer puts an old serial number back; a problem report that is changed and sent again updates its ticket; a late Parts Swapping record no longer replaces newer lamp hours; a page left open for days uses today's date; a wrong phone clock no longer makes new hours ignored; swaps with a future date, unknown status or wrong hours are refused |
| 2.9.3 | 2026-12-28 | Script v14: a service record that arrives late no longer replaces newer lamp hours; records for unknown halls, wrong hours or statuses are refused; two records never get the same ID; serial numbers keep their zeros in a swap |
| 2.9.2 | 2026-12-28 | Script v13: new columns that were added twice are read correctly and the empty double is removed at the next IT sign-in |
| 2.9.1 | 2026-12-28 | Saved changes no longer jump back to old values when a refresh was already running; a message when the sheet did not keep a change |
| 2.9.0 | 2026-12-28 | **Edit cinema details** also fills in the hall details for the KDM sheet, for all halls at once |
| 2.8.0 | 2026-12-28 | KDM sheet has all the details of the studio TCN form; cinema details can be edited; "Pending" install dates count as missing; a note of what was done on solved tickets; needs Script v12 for the new fields |
| 2.7.0 | 2026-12-28 | KDM sheet is a PDF instead of a CSV; a ratio that is still "Pending" is listed as missing |
| 2.6.0 | 2026-12-28 | Opens without internet, home screen icon; an unfinished problem report is kept; warning when the hall already has an open ticket |
| 2.5.1 | 2026-12-28 | Aspect ratio and Audio in Edit details are now dropdowns that always show every choice; audio and HFR are shown in the registry; shorter labels and level boxes on the service form |
| 2.5.0 | 2026-12-28 | Checks on hours, dates and checklist; open tickets and late or missing PM on the cards; real audio and HFR in the KDM sheet; version numbers |
| 2.4.0 | 2026-12-27 | Each change is saved once; refused changes are listed; photos for BSI, PLB and 1ACC |
| 2.3.0 | 2026-12-27 | Cinema photos on the branch cards |
| 2.2.0 | 2026-12-27 | Light and dark mode, section icons |
| 2.1.0 | 2026-12-27 | Cinema chosen at login; serials and Parts Swapping for IT only |
| 2.0.0 | 2026-12-26 | Login for Cinema Manager and IT Administrator |
| 1.x | 2026-12-24 to 26 | First portal, phone layout, lamp reminder, PM due dates, problem tickets |

## AI staff and tests

Six AI staff help to test, fix, release and explain this portal. They work in Claude Code, in this repository. Type `/office` and then the job in your own words, for example `/office check the new version` or `/office lamp hours are wrong after a swap`.

| Staff | Job | File |
|-------|-----|------|
| Nisa, coordinator | Takes the job, gives it to the others, reports back | `.claude/skills/office/SKILL.md` |
| Hafiz, bug tester | Runs the tests and tries to break the portal. Changes no portal files | `.claude/agents/hafiz-tester.md` |
| Syarifah, fixer | Makes the smallest fix, with a test for it | `.claude/agents/syarifah-fixer.md` |
| Ravi, QC reviewer | Checks the fix again, separately. Changes nothing | `.claude/agents/ravi-qc.md` |
| Safiah, release officer | Version numbers, version history and deploy steps | `.claude/agents/safiah-release.md` |
| Kevin, training and communication | Slides that explain the portal to Cinema Managers, IT and management. Changes no portal files | `.claude/agents/kevin-training.md` |

During a job, Nisa also updates the status of each staff member in the owner's private 3D office page.

They work on a branch and never on `main`. You approve every release, and only you can deploy the Apps Script.

The tests use a pretend Google Sheet with made-up halls (`tests/mock.js`), never the real one:

```
cd tests && npm install
npm test
```

## Troubleshooting

| Message | What to do |
|---------|-----------|
| `No data loaded yet` | Click **Sync now**. |
| `The Apps Script has not been updated for this login yet` | Paste the new script and deploy a **new version**. |
| `Too many wrong passwords` | Wait 15 minutes, then try again. |
| `Set ADMIN_PASSWORD in the Apps Script first` | `ADMIN_PASSWORD` is empty or too short. Set it and deploy a new version. |
| `Missing sheet tab` | A tab was renamed or deleted. Restore the names `Branches`, `Screens`, `Logs` (the `Movements` tab is created automatically if it is missing). |
| `Sheet is empty - import the xlsx first` | The `Screens` tab has no rows. Re-import the data. |
| `Synced 28 Dec, 2:45 PM` in amber | The data on screen is more than 24 hours old. Tap **Sync now**. |
| `Offline. Data from 2:45 PM` | No internet. The page shows the data that was read from the Google Sheet at that time. |
| `Offline. N changes waiting to sync` | No internet. Entries are saved on the device and send when it reconnects. |
| Page works but changes do not reach the sheet | After editing the script, deploy a **new version** of the web app. |

## Security notes

- Without the system link, the page shows no data. **Anyone who has the system link can enter as Cinema Manager without a password**, so send it only to staff and never post it publicly.
- Anyone who can open the Google Sheet or the Apps Script can see everything, including the IT password. Share them only with IT.
- Do not upload the `.xlsx` or any exported data to this repository.

## Monthly lamp hours reminder

During the first 7 days of every month, Overview shows a reminder with the number of screens that still need this month's lamp hours.

1. Click **Update lamp hours**.
2. Type your name, then enter the current runtime hours from each projector. Leave a box empty to skip that screen.
3. Click **Save lamp hours**.

Each screen gets one history record (category "Lamp Hours Update") and its runtime hours are updated in the sheet. A screen counts as done once it has any maintenance record dated this month, so a service log or lamp change also clears it. The boxes start empty, and a hall left empty stays on the reminder. The reminder is worked out from the shared sheet, so it is the same for every branch and disappears when all screens are done. No Apps Script change is needed.

## Preventive maintenance due dates

The registry has a **Last PM / next due** column. The last PM is the most recent "Preventive (Routine PM)" record for that projector, and the next one is due 90 days later. A screen past its due date shows an "Overdue" badge, appears in the Priority Watchlist, and can be listed with the **PM overdue** status filter. A screen with no PM record is shown as "No PM recorded yet" in the registry and the watchlist, and can be listed with the filter of the same name. When more than 6 halls have only this to do, the watchlist shows them as one line. Dates in the future are not accepted. The 90 days is `PM_INTERVAL_DAYS` near the top of the script in `index.html`. No sheet change is needed, because the dates come from the maintenance records.

## Opening without internet

After the portal has been opened once with internet, it also opens without it on that device and shows the last saved data. Service records and lamp hours are kept and sent when the connection returns. Signing in and sending a problem report still need internet. Managers stay signed in for 30 days and IT for 12 hours, so open the portal with internet before a login runs out.

To add the icon, tap the cinema or role name in the header, then **Add to home screen**. On an iPhone the new icon asks for the System link once, because it keeps its own data. With internet, the newest version of the page is always loaded; on a very slow connection the saved page opens after 4 seconds.

## On a phone

The registry and the watchlist show one card per screen, with the hall name, status and buttons. The browser remembers the last branch chosen in the registry, so that branch's projectors are listed first in the maintenance form. It also remembers the name typed in Performed By and Updated by.

On a phone the sections are in a bar at the bottom of the screen: Overview, Registry, Log service, Tickets and History. For an IT Administrator the last button is **More**, which opens History, KDM sheet and Movement. The red number on Overview is how many screens are down. The red number on Tickets is how many problem tickets are not solved.

## Problem tickets

Staff tap **Report a problem** in the header, fill in the form and tap **Send report**. The ticket is saved in the `Tickets` tab (created on the first report) and emailed to the manager. "Show stopped" also marks the screen as down.

The report needs an internet connection and is never sent by itself later. If it does not go through, the form says so and keeps what was typed. An unfinished report is kept on that device for 24 hours, even if the form or page is closed, and is removed after sending or signing out.

If the connection was lost and the report did reach the sheet, sending it again does not make a second ticket. When something was changed first, the same ticket is updated and emailed again, with "changed" in the subject. If IT has already started on that ticket, or another hall was chosen, a new ticket is made.

When the chosen hall already has a ticket that is not solved, the form shows it and asks before sending another one. If the ticket is saved but the email fails, staff are told to phone, and the ticket shows "Email not sent".

In **Tickets**, a ticket can be moved between Open, In progress and Solved. **Mark solved** asks what was done and by whom; the manager reads this note under the problem, and IT can change it later with **Edit note**. If the hall is still marked as down, a tick marks it Active again. Tickets solved in the last 7 days stay on the default list. The note is kept in the `solution` and `solvedBy` columns, which Script v12 adds. Only an IT Administrator can change a ticket.

### Turning on the emails

1. In Apps Script, type your address in `ALERT_EMAIL`. Save.
2. Choose `testTicketEmail` in the function list, click **Run**, and approve the permission to send email.
3. Check that the test email arrived. Look in Junk too, and mark it as not junk.
4. **Deploy > Manage deployments > Edit > New version > Deploy**. The URL stays the same.

Never put your real password or email address in the copy on GitHub, because the repository is public. Google limits how many emails a script can send each day.

## Light and dark mode

The portal is light from 6 am to 6 pm and dark at night, by the clock of each phone or PC. To choose yourself (for example in a dark booth), tap the cinema or role name in the header and pick **Auto**, **Light** or **Dark**. Each device remembers its own choice. The hours are in `applyTheme` near the top of `index.html`.

A light passes along the gold line while the portal signs in or syncs, and stops when it is done.

## Cinema photos

The branch cards on Overview use the photos in the `images` folder, named by branch code (for example `images/BKT.webp`, 1200 x 800 pixels). To add one, put the file in `images` and add its code to `BRANCH_PHOTOS` in `index.html`. After replacing a photo, raise `PHOTO_VERSION`. A branch without a photo keeps the plain card.

The photos are public, so do not use pictures that show faces, number plates or anything private. All photos share one crop (3:2) and one color look. People, vehicles and loose items were removed from the current photos by AI editing, and the dark right edge of `1ACC.webp` was extended to fit the crop, so small areas are not a true record of the buildings.
