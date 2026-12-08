# Credentialing application setup

The site is static: `index.html` and `config.js`. Submissions go to the Apps Script in `apps-script/`. Deploy it as `admin@summitsurgicalnv.com`. Do not commit applicant data, folder ids, the spreadsheet id, or `SAM_API_KEY`.

`config.js` and `apps-script/Config.gs` are the same file. If you change a privilege or a document rule, change both and keep them identical.

## 1. Run setup() once

1. Open [script.google.com](https://script.google.com) as the owning account and create a project named `Summit credentialing intake`.
2. Add `Code.gs` from `apps-script/Code.gs` and `Config.gs` from `apps-script/Config.gs`.
3. Turn on the manifest in Project Settings and replace it with `apps-script/appsscript.json`.
4. In the editor, select `setup` and run it. Authorize Drive, Sheets, sending mail, external requests, and Apps Script triggers. A later `clasp push` of `Code.gs` and `Config.gs` does not add an OAuth scope.
5. The execution log prints `DRIVE_PARENT_FOLDER_ID` and `TRACKER_SHEET_ID`. `setup` creates a private folder named `Summit Credentialing - Online Applications` and a private spreadsheet named `Summit Credentialing Tracker`.
6. Running `setup` again does not create a second folder. It logs the ids already stored.

The spreadsheet tabs are Applications, Verification Log, Expirations, and NPDB Query Prep. Headers are frozen and bold. Status and Result columns have dropdowns. Expirations rows are red when the date has passed, orange within 30 days, yellow within 60, and light yellow within 90. A row whose Status is `Renewed` is not colored.

`setup` also installs monthly triggers: `refreshLeieMonthly` on day 2 at 5:00 Pacific, and `rescreenActiveMonthly` on day 2 at 6:00 Pacific.

## 2. Script Properties

Set these in Project Settings. `setup` writes the folder and spreadsheet ids and, if empty, sets the notification address to `admin@summitsurgicalnv.com`.

| Property | Required | Purpose |
| --- | --- | --- |
| `DRIVE_PARENT_FOLDER_ID` | Yes | Private parent folder. `setup` sets this. |
| `TRACKER_SHEET_ID` | Yes | Private tracker. `setup` sets this. |
| `NOTIFY_EMAIL` | Yes | One address for the submission notice. |
| `SAM_API_KEY` | No | SAM.gov exclusions API key. If it is missing, the SAM row says `Manual check needed` and the application still saves. |
| `BYLAWS_URL` | No | Included in the office email when set. The page uses the `BYLAWS_URL` constant in `index.html`. |
| `MAX_FILE_BYTES` | No | Default `4194304`. Allowed 1000 through 8388608. |
| `MAX_PAYLOAD_CHARS` | No | Default `30000000`. Allowed 10000 through 45000000. |
| `MAX_TOTAL_BYTES` | No | Default `18874368`. Allowed 10000 through 41943040. |

The parent folder and the spreadsheet must be private to the owner. `doPost` refuses to save if either is shared as Anyone, Anyone with the link, the domain, or with any other person.

## 3. Deploy the web app

1. Deploy → New deployment → Web app.
2. Execute as: Me.
3. Who has access: Anyone. In the manifest this is `ANYONE_ANONYMOUS`.
4. Copy the `/exec` URL.

After later edits, Deploy → Manage deployments → New version. The `/exec` URL stays the same.

Open that URL. You should see `{"status":"ok","service":"Summit Surgical Center credentialing intake"}`.

## 4. Connect the page

`APPS_SCRIPT_URL` is set in `config.js` (and the identical `apps-script/Config.gs`). `BYLAWS_URL` stays in `index.html` until the bylaws address is ready:

```javascript
const BYLAWS_URL = "YOUR_BYLAWS_URL_HERE";
```

Use an `https` URL for the bylaws. Until you do, the link asks the administrator for a copy. Publish `index.html` and `config.js` together. There is no build step.

The browser posts JSON as `text/plain` so Apps Script does not need a CORS preflight. A successful response has `status: "received"` and a reference number. Reference numbers start with the application type: `INI`, `REAP`, `CHG`, `RES`, or `DOC`.

## 5. What happens after submit

The applicant gets the reference number as soon as the folder and tracker row are saved. A one-minute trigger then runs:

- NPI against the NPPES registry, version 2.1. The log records taxonomy, status, and whether a Nevada practice location is listed.
- OIG LEIE from `UPDATED.csv`. The file is cached in the parent folder and refreshed monthly. A name match is `Possible match, review`. No match records the file date. NPI is used when both sides have one.
- SAM exclusions when `SAM_API_KEY` is set. The key is not written to the sheet.
- NPDB is not called. The NPDB Query Prep tab and the notification email list the fields captured for a one-time query.

The applicant IP address is stored as `unavailable`. Apps Script web apps do not provide the caller IP, and this site does not ask a third party for it.

Verification Log results use `Verified`, `Discrepancy`, `Possible match, review`, `No match`, `Error`, and `Manual check needed`.

## 6. Application types

| Type | What the applicant completes |
| --- | --- |
| Initial appointment | Full packet for the role, including education, specimen signature, and every attestation. |
| Reappointment / revalidation | Name and email on file, changes since the last appointment, privilege form, current license, DEA, pharmacy, board certification, malpractice, BLS/ACLS, TB and flu, 24-month case log, and CME record. Education uploads and the specimen are skipped unless the specimen changed. |
| Change of privileges | Identity, add or remove on the privilege form, a reason, case log and training certificates when adding, fluoroscopy training when adding a fluoroscopy privilege, plus privilege, attestation, and release signatures. |
| Voluntary resignation | Identity, effective date, all privileges or selected ones, an optional reason, the records and follow-up acknowledgment, and a signature. No uploads. |
| Document update | Identity and the renewed files with new expiration dates. Matching Expirations rows for that email and item are updated. |

A change of privileges cannot be submitted for a role that has no privilege form.

Influenza season is October 1 through March 31, and that season's dose is due by October 31. During the season, the dose date must be on or after October 1 of the season's start year. Before October 1, a date from the previous season is accepted and the Expirations row is due October 31 of the current year. A declination follows a short education statement, three acknowledgments, a reason, and a signature. It lasts for the current season only. The Expirations row is due October 31 of the following year. Anything typed in Questions for Summit is included in the notification email.

Initial appointment requires an IGRA (QuantiFERON/T-SPOT) or TST dated within 12 months, with the test type, date, result, millimeters for a TST, and an upload. A documented prior positive test instead requires the positive-test date, a chest X-ray report and date showing no active TB, treatment history, the annual screening questionnaire, and the three risk questions. Reappointment does not require a repeat test. The applicant completes the Annual TB Screening Questionnaire, checks “I received annual TB education,” and signs and dates it. Any Yes shows “A Yes answer requires a TB test or chest X-ray and clinical evaluation before clearance,” requires that result upload, and sets the Verification Log row `TB screening` to `Review needed`. The Expirations item `Annual TB screening due` is the initial test date plus 12 months, then the questionnaire date plus 12 months. Stephanie should check this against Summit's TB policy and Nevada requirements. The saved PDF still uses the footer `Summit Surgical Center | Confidential — File in Personnel/Credentialing Record | NAC 441A.375 / CDC MMWR 2019`.

## 7. Wording to compare with the paper packet

The health questionnaire, provider attestation, Medicare acknowledgment, and authorization use the subjects from the packet in plain language. Compare that wording with the paper forms before the site is used for a live appointment. Privilege names are the current Summit lists and should be compared the same way.
