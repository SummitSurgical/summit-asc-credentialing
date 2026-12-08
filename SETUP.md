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

The spreadsheet tabs are Applications, Verification Log, Expirations, NPDB Query Prep, and Drafts. The Drafts tab is created the first time someone uses Save and finish later. Headers are frozen and bold. Status and Result columns have dropdowns. Expirations rows are red when the date has passed, orange within 30 days, yellow within 60, and light yellow within 90. A row whose Status is `Renewed` is not colored.

`setup` also installs the triggers. `refreshLeieMonthly` runs on day 2 at 5:00 Pacific, `rescreenActiveMonthly` runs on day 2 at 6:00 Pacific, `sendExpirationReminders` runs every Monday at 7:00 Pacific, and `purgeOldDrafts` runs every day at 3:00 Pacific. If the tracker already exists, run `installTriggers` once from the editor. It adds any missing trigger and does not create a second copy of one that is already there. `purgeOldDrafts` is new: run `installTriggers` once after this deploy so the daily cleanup is installed.

Set Script Property `DRY_RUN` to `true` before a test run. The reminder function then writes the messages to the execution log and does not send email or mark a reminder as sent. Remove it, or set it to anything other than `true`, before the Monday job should email people.

The provider message links to `PORTAL_URL` in `config.js` with `applicationType=document_update` and the reference number. No other personal information is placed in that address. The Expirations column `Last Reminder Sent` records the milestone and date. A document update clears it when that item is renewed.

## 2. Script Properties

Set these in Project Settings. `setup` writes the folder and spreadsheet ids and, if empty, sets the notification address to `admin@summitsurgicalnv.com`.

| Property | Required | Purpose |
| --- | --- | --- |
| `DRIVE_PARENT_FOLDER_ID` | Yes | Private parent folder. `setup` sets this. |
| `TRACKER_SHEET_ID` | Yes | Private tracker. `setup` sets this. |
| `NOTIFY_EMAIL` | Yes | One address for the submission notice. |
| `SAM_API_KEY` | No | SAM.gov exclusions API key. If it is missing, the SAM row says `Manual check needed` and the application still saves. |
| `BYLAWS_URL` | No | Included in the office email when set. The page uses the `BYLAWS_URL` constant in `index.html`. |
| `BYLAWS_FILE_ID` | No | Drive file id of the Medical Staff Bylaws PDF. Overrides `BYLAWS_FILE_ID` in `Config.gs`. The public `action=bylaws` link serves only this file. |
| `BYLAWS_LABEL` | No | Link text on the bylaws attestation. When empty, the portal shows `View Medical Staff Bylaws (DRAFT for testing)`. Set this after adoption to drop the draft wording. |
| `MAX_FILE_BYTES` | No | Default `4194304`. Allowed 1000 through 8388608. |
| `MAX_PAYLOAD_CHARS` | No | Default `30000000`. Allowed 10000 through 45000000. |
| `MAX_TOTAL_BYTES` | No | Default `18874368`. Allowed 10000 through 41943040. |
| `MEDICAL_DIRECTOR_EMAIL` | For privilege review | Address that receives the Medical Director link. Not stored in the repo. |
| `GOVERNING_BODY_CHAIR_EMAIL` | For privilege review | Address that receives the Governing Body Chair link. It may be the same address as the Medical Director. Each role still gets its own token, and the Chair link is sent only after the Medical Director signs. |
| `ADMINISTRATOR_EMAIL` | For temporary privileges | Address that receives the Administrator grant link after the Medical Director conference. If it is empty, the notice goes to `NOTIFY_EMAIL`. |
| `PEER_INVITES_ENABLED` | No | Set to `true` before peer-evaluation emails are sent. While it is unset or not `true`, neither submission nor Medical Director review emails a reference. |
| `MEDICAL_DIRECTOR_NAME` | No | Optional hint on the review page. If empty, the reviewer types a name when signing. |
| `GOVERNING_BODY_CHAIR_NAME` | No | Optional hint. If empty, the reviewer types a name when signing. |
| `ADMIN_TOKEN` | For starting review | Secret used on the admin URL. Not stored in the repo. |

Temporary privileges default to 90 days (`tempPrivilegesDays` in `config.js`). Initial appointment and reappointment default to 24 months (`appointmentTermMonths` and `reappointmentTermMonths`). Reviewers can change the dates on the review page.

To start a review, set the tracker Status to `Ready for Medical Director review` if you want that label, then open:

`APPS_SCRIPT_URL?action=startReview&reference=REFERENCE&adminToken=ADMIN_TOKEN`

Replace `REFERENCE` with the application reference number. If either reviewer email is missing, no mail is sent and Privilege Review Status becomes `Reviewer not configured`.

To rebuild the surveyor PDF:

`APPS_SCRIPT_URL?action=rebuildFile&reference=REFERENCE&adminToken=ADMIN_TOKEN`

The combined file is also rebuilt automatically after submission, after primary source verification, and after each privilege sign-off. A one-shot `buildCombinedFile` trigger continues the job when the folder is large. It is not part of `installTriggers`.

An NPI that passes the check digit is compared with the NPPES registry when the application is submitted. A missing record, an organization NPI, or a different provider name is rejected without showing the other name. If the registry cannot be reached, the application is accepted and NPI Name Check is `NPI name check pending - registry unavailable`. The same comparison runs when the NPI field loses focus.

Each signed step is saved as `Last, First - Title (signed).pdf` in the applicant folder and linked in Signed Documents. The combined credentialing file includes those PDFs.

Resume emails are sent only when the draft has a first and last name and the address matches the email on the draft, the page has been open at least 5 seconds, and the honeypot is empty. Each address is limited to 8 emails an hour, and every address together is limited to 50 a day. Draft folders older than 30 days are removed by last-saved time. A submitted application is not removed.

The accreditor in `SUMMIT_CONFIG.policy` is `AAAHC (Medicare deemed status)`. NPDB evidence is required before Medical Director review for an initial appointment and a reappointment. An administrator runs that query outside this portal and puts the response PDF link on the NPDB verification row. The portal does not submit the query. CRNA and first-assist staff category stays Allied health until the administrator decides otherwise. The bylaws line stays "Medical Staff Bylaws available from the administrator," with no URL.

`TB_RISK_ASSESSMENT_DATE` and `TB_RISK_ASSESSMENT_SIGNER` may be set as Script Properties. The Medical Director review is refused until the verification rows and peer evaluations named in the compliance gate are complete. An administrator can override that gate with `override=yes` and `overrideReason`.

New tracker columns include Appointment Start, Appointment End, Reappraisal Due, Staff Category, and Engagement. New sheets used by the workflow are Privilege Roster and Credentialing decisions for governing body minutes.

Letter wording in `config.js` is marked `DRAFT WORDING FOR ADMIN REVIEW`. The generated letters use that body text and are not emailed to the applicant. The administrator receives a message with the file link when the delineation is final and when the appointment letter is fully signed.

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

The browser posts JSON as `text/plain` so Apps Script does not need a CORS preflight. Apps Script answers that post with a redirect. Following the redirect with another post returns HTTP 405, so the page reads the confirmation with a GET. Each submission has an id. Sending the same id again returns the saved reference and does not create a second record. A successful response has `status: "received"` and a reference number. The Applications column `Notification Email Sent` is `Yes` plus the time after the notice is sent, or `Failed:` plus the reason when sending fails. Reference numbers start with the application type: `INI`, `REAP`, `CHG`, `RES`, or `DOC`.

Files are uploaded one at a time, as soon as they are attached, into a private Drive folder named `Draft` plus that submission id. JPEG, PNG, and HEIC photos are reduced in the browser before upload. PDFs are sent as they are. Each request carries about 2 MB of the file, and a lost response is retried and then confirmed with a GET of that file's id, the same way a submission is confirmed. Each file can be up to 20 MB after that reduction. A larger file is rejected with a message on that file. The final submit sends the form and the Drive file ids, and the script moves those files into the applicant folder. Inline signature images stay small and still travel with the form. There is no new Script Property for this. `MAX_FILE_BYTES` still limits those inline images, not the draft uploads.

What the applicant types is also stored in the browser. Reloading the page restores it and shows “Restored your saved progress,” with Start over to clear it. Files are not stored in the browser. Save and finish later writes the fields and uploaded file ids to the Drafts tab and to `draft.json` in the draft folder, then emails a link `PORTAL_URL/?resume=` plus a long random token. The token expires after 30 days. The address has no name, email, or other personal information. The message is sent with MailApp from the account that deployed the script, and it names Summit Surgical Center and the expiry date. Set `DRY_RUN` to `true` and that email is skipped and only a log line is written. `purgeOldDrafts` trashes draft folders that are still there after 30 days and marks expired Drafts rows.

## 5. What happens after submit

The applicant gets the reference number as soon as the folder and tracker row are saved. A one-minute trigger then runs the checks and saves `<Reference> - Primary Source Verification - YYYY-MM-DD.pdf` in that applicant's folder. The monthly rescreen saves `<Reference> - Primary Source Verification Rescreen - YYYY-MM-DD.pdf` for each active applicant. The Verification Log `Report Link` column points at that file. The PDF does not include the SAM exclusions key.

A one-minute trigger then runs:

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
| Reappointment / revalidation | Name and email on file, changes since the last appointment, privilege form, current license, DEA, pharmacy, board certification, malpractice, BLS/ACLS, tuberculosis and influenza, case log for the past 12 months (24 months for neurosurgery) for physicians and CRNAs, and CME record. Education uploads and the specimen are skipped unless the specimen changed. Radiology does not include a case log. |
| Change of privileges | Identity, add or remove on the privilege form, a reason, case log and training certificates when adding, an optional fluoroscopy permit when adding fluoroscopy, an optional moderate sedation training upload when adding moderate sedation, plus privilege, attestation, and release signatures. |
| Voluntary resignation | Identity, effective date, all privileges or selected ones, an optional reason, the records and follow-up acknowledgment, and a signature. No uploads. |
| Document update | Identity and the renewed files with new expiration dates. Matching Expirations rows for that email and item are updated. |

A change of privileges cannot be submitted for a role that has no privilege form.

Influenza season is October 1 through March 31, and that season's dose is due by October 31. During the season, the dose date must be on or after October 1 of the season's start year. Before October 1, a date from the previous season is accepted and the Expirations row is due October 31 of the current year. A declination follows a short education statement, three acknowledgments, a reason, and a signature. It lasts for the current season only. The Expirations row is due October 31 of the following year. Anything typed in Questions for Summit is included in the notification email.

Initial appointment requires an IGRA (QuantiFERON/T-SPOT) or TST dated within 12 months, with the test type, date, result, millimeters for a TST, and an upload. A documented prior positive test instead requires the positive-test date, a chest X-ray report and date showing no active TB, treatment history, the annual screening questionnaire, and the three risk questions. Reappointment does not require a repeat test. The applicant completes the Annual TB Screening Questionnaire, checks “I received annual TB education,” and signs and dates it. Any Yes shows “A Yes answer requires a TB test or chest X-ray and clinical evaluation before clearance,” requires that result upload, and sets the Verification Log row `TB screening` to `Review needed`. The Expirations item `Annual TB screening due` is the initial test date plus 12 months, then the questionnaire date plus 12 months. A chest X-ray for a prior positive test may be of any date. The page notes that it must be provided within 6 months of starting work. After that report, further tests and chest X-rays are not required, and the person completes the annual symptom screening. Initial appointment also requires a health clearance for every role. The tracker Applications column `Annual TB Testing Policy` and the office email record: `Annual TB testing is waived based on the medical director's documented low-risk TB assessment, which must be renewed and kept on file each year.` The annual questionnaire includes the six education topics, the instruction to notify a supervisor before signing if any answer is yes, and the acknowledgment sentence from Summit's Annual TB Education and Acknowledgment form. Stephanie should check this against Summit's TB policy and Nevada requirements. Peer or professional references are stored on the References tab, with one Verification Log row per reference set to `Pending verification`. Reference letters are optional. The saved PDF still uses the footer `Summit Surgical Center | Confidential — File in Personnel/Credentialing Record | NAC 441A.375 / CDC MMWR 2019`.

## 7. Wording to compare with the paper packet

The health questionnaire, provider attestation, Medicare acknowledgment, and authorization use the subjects from the packet in plain language. Compare that wording with the paper forms before the site is used for a live appointment. Privilege names are the current Summit lists and should be compared the same way.
