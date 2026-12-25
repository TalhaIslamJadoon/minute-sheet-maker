# Minute Sheet Maker — PIPS Abbottabad

A Windows desktop software for making **Minute Sheets** (payment approval sheets) for a college office — in the exact format used by PIPS, Abbottabad.

![Version](https://img.shields.io/badge/version-1.3.1-blue) ![Platform](https://img.shields.io/badge/platform-Windows-lightgrey) ![Built with](https://img.shields.io/badge/built%20with-Electron-47848F)

## Features

- **Auto Mode first** — type just ONE line, e.g. `Loan Mr. Talha Islam Director Finance 50000`, `Bijli ka bill 50 hazar`, `Advance salary Mehmood Sheikh Nov 26, 50000`, and the system builds the whole sheet itself: complete subject, amount (digits or words like *hazar/lakh*), professional English points with correct grammar, detail points and amount in words. Roman Urdu input is fine; the sheet output is always pure English.
- **Manual Mode** — fill the form yourself: subject, amount, purpose, applicant/designation for loan/advance, points. Subject and points still compose automatically with full details.
- **Loan / advance sheets done properly** — e.g. subject `Personal Loan of Rs. 50,000/- Against Salary — Mr. Talha Islam, Director Finance`, grant sentence, salary-deduction line (Rs. 5,000/month × 10 months by default), amount in words, granted-to, designation, duration and total recovery. Reserved words such as *Against/Personal/Salary* can never become a person's name — if no real name is given, the app asks for it instead of inventing one.
- **Annual increment / salary revision / promotion sheets (v1.3.1)** — non-payment types with type-specific points: present salary, increment in figures + words, new salary and effective date. With no amount in the application (e.g. 4 years' service, last increment 2.5 years ago), the sheet requests a reasonable increment for approval and invents no amount anywhere.
- **40+ categories** recognised automatically: Advance Salary, Loan, Monthly Salary, Utilities Bills (Electricity / Gas / Water / Telephone / PTCL / Internet / Flash Fiber), Milk Shop, Building Rent, Speaker Rent, Petty Cash, Guest Expenses, Stationery (College / Exam), Lab Material, Exam Fee — AUST, Renewal Fee, Registration Fee, Inspection/Affiliation, External Examiner Duty, Income Tax Return, Advertisement / Ads Bill, Gifts & Donations, Newspapers Bill, Routine Expenses, Fuel Charges, Maintenance, Fares, Travelling Expenses, Transport, Kitchen Expenses, LPG Cylinder, Printing & Photocopy, Courier / Daewoo Cargo, Furniture, Computer/IT Equipment, Office Equipment, Cleaning, Security, Events, Library Books, Bank Charges, Fee Refund and more.
- **Details Table sheets** — several items on one sheet with an auto total, like the real office sheets (e.g. Daily Milk + LPG Cylinder + Speaker Rent + Stationery).
- **Quotation sheets** — vendor quotations table; the lowest quotation is selected automatically for approval (never the sum of vendors).
- **Anything not in the list** still becomes a proper sheet from your own words — and staff can teach the system a **new category** in one step (just the name; the system writes the sentence itself).
- **Auto Minute Sheet Number** (increments on its own and is remembered) and **auto date**.
- **No duplicates** — a sheet number can never be saved twice; the same subject + amount + date warns instead of duplicating.
- **PDF + Word copies automatically** — every saved sheet is also written into the same "Minute Sheets" folder as `Minute Sheet <No>-<Year>.pdf` and `Minute Sheet <No>-<Year>.doc`.
- **Local database on your own computer** — at first setup you select the disk/folder; data is stored in a **"Minute Sheets"** folder there. Nothing is uploaded anywhere.
- **Editable signatories** — Accountant, Chief Accountant (optional third block) and Managing Director names/titles can be changed any time and are remembered.
- **Print / PDF** — clean A4 sheet, exactly in the office format with the left-side line, kept on a **single page** as much as possible.
- **Auto-update (v1.3.0+)** — the installed app checks GitHub Releases on startup. When a newer version is published, it prompts inside the app, downloads with progress, then installs silently and restarts itself. A manual **"Update check karo"** button is also available. Your "Minute Sheets" database folder and settings are never touched by updates. Sheet-making itself works fully offline; internet is only needed for update checks/downloads.

## Install (Windows)

1. Download `Minute-Sheet-Maker-Setup-1.3.1.exe` from the latest GitHub Release.
2. Close any old Minute Sheet Maker window, then run the Setup and choose the install location/disk you prefer (default: your user Programs folder, no admin rights needed).
3. Open **Minute Sheet Maker** from the Desktop shortcut or Start Menu.
4. On first use, select your **Database Location** (the disk/folder where the "Minute Sheets" data folder should live). If you already used an older version, select the same folder as before — all saved sheets stay.

> Windows may show *"Windows protected your PC"* for this unsigned software — click **More info → Run anyway**.

After v1.3.0 is installed once, future versions arrive through the in-app auto-update prompt — no need to download a zip/setup again.

## Build from source

```bash
npm install
npm test           # core 41/41 + category matrix 46/46 + updater tests
npm start          # run in development
npm run dist       # package the Windows app (electron-builder)
```

The release installer is produced with electron-builder (app packaging) plus the included `installer.nsi` (NSIS) script, which is silent-update friendly (`--updated /S --force-run`). Release assets for auto-update (`Minute-Sheet-Maker-Setup-<version>.exe` + `latest.yml`) are generated with `node scripts/make-release-assets.js <installer.exe> <output-dir>` and uploaded to the GitHub Release for that version.

## Project structure

```
main.js          Electron main process (window, database IPC, auto-update)
preload.js       Safe bridge between the app page and Electron
updater.js       Auto-update controller (electron-updater + GitHub Releases)
app/index.html   The complete Minute Sheet Maker app (UI + Auto Mode engine + database)
installer.nsi    NSIS installer script (shortcuts, uninstaller, silent update)
package.json     App metadata, publish config and build configuration
tests/           Regression tests (sheet engine, category matrix, updater)
scripts/         Release-asset helper (latest.yml generator)
```

## About

Made for the accounts office of **PIPS — Abbottabad**, where every college expense needs an approved minute sheet. The format follows the office's real minute sheets; all wording is generated by the system in professional office English.

Developed by Future AI Technologies.
