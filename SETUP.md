# Credentialing application setup

The public site is the static `index.html` file. Submissions go to a Google Apps Script web app, which stores uploads in a private Drive folder, adds a row to a private spreadsheet, and emails the credentialing office. Deploy the script as `admin@summitsurgicalnv.com` (or the Google account that should own the files).

Do not commit real applicant records, the spreadsheet ID, the Drive folder ID, or the notification address. The only value that belongs in the site is the web app URL, in the `APPS_SCRIPT_URL` constant at the top of the script in `index.html`.

## 1. Create the Drive folder

1. Sign in as the account that will own the credentialing files.
2. In Google Drive, create a folder named `Credentialing files` in **My Drive** (not a shared drive).
3. Open the folder's **Share** dialog. Leave general access at **Restricted**. Share it only with the people who credential practitioners. Do not choose **Anyone with the link**.
4. Copy the folder ID from the address bar. It is the segment after `/folders/` in `https://drive.google.com/drive/folders/FOLDER_ID`.

The web app refuses to store an application if this parent folder is shared as **Anyone** or **Anyone with the link**. New applicant folders are created underneath it and set to private. They inherit access you already granted on the parent; they do not become public.

## 2. Create the tracker spreadsheet

1. Create a Google Sheet named `Credentialing tracker` in the same Google account.
2. Do not publish it to the web, and do not turn on link sharing.
3. Rename the first tab to `Applications`. Add two more tabs named exactly `Verification Log` and `Expirations`.
4. Copy the spreadsheet ID from the address bar: `https://docs.google.com/spreadsheets/d/SPREADSHEET_ID/edit`.

Put these headers in row 1. The script also creates a missing tab and any missing header, then appends rows by header name, so the names have to match exactly.

### Applications

Reference Number, Submitted At, Submitted At ISO, Client Submission Id, Role Id, Role, First Name, Middle Name, Last Name, Credentials, Email, Phone, Date of Birth, Mailing Address, City, State, ZIP, Practice, Specialty, NPI, License and Credential Numbers, DEA, Nevada Pharmacy Registration, Malpractice Carrier, Malpractice Policy Number, Malpractice Expiration, Malpractice Limits, Employment Gaps, Adverse History, Adverse Detail, Privileges Requested, Immunizations, Documents, References, CAQH Number, CAQH Re-attestation Date, CAQH Signature, CAQH Signed At, Privacy Notice Accepted At, ESIGN Consent Accepted At, Authorization Signatures, Applicant Attestation, Applicant Attestation Signed At, Drive Folder URL, Notification Email Sent, Status

There is no Social Security column. The application does not collect one.

`Status` starts as `Received`. `Documents` contains the file names and Drive links. `Authorization Signatures` contains each title, the typed name, and the timestamp captured when the applicant signed. `Submitted At` is the server time in Pacific Time.

### Verification Log

The script adds one row per check for every application. Fill **Date Checked**, **Checked By**, and **Result** when the work is done. Leave **Applies** as the script wrote it.

Headers: Reference Number, Applicant Name, Role, Check, Applies, Date Checked, Checked By, Result, Notes

Checks, in order:

| Check | What to record |
| --- | --- |
| State licensing board | Nevada license (medical, RN, APRN, or radiologic technologist) verified with the issuing board |
| DEA | DEA registration, or confirmation that the applicant does not hold one |
| Nevada Board of Pharmacy | State controlled-substance registration, or confirmation that none is held |
| Board certification | ABMS board or NBCRNA for practitioners; CST or ARRT for those roles. Not used for RN, DON, or MA |
| NPDB | National Practitioner Data Bank query for physicians and CRNAs. Not used for staff |
| OIG/SAM exclusion | OIG List of Excluded Individuals/Entities and SAM exclusion |
| Malpractice and claims history | Face sheet, limits, and disclosed claims for physicians and CRNAs |
| References | The named contacts were reached. They are contacts, not uploaded letters |
| Medical staff committee approval | Committee action, date, and outcome |
| Governing body approval | Governing-body action, date, and outcome |

Use **Result** values such as `Verified`, `Discrepancy`, `Not applicable`, or leave it blank while it is still open. **Applies** is `Yes`, `No`, or a note to verify a statement that a DEA or pharmacy registration is not held.

### Expirations

Headers: Reference Number, Applicant Name, Item, Expiration or Due Date, Status, Notes

The script writes a row for each dated item the applicant supplied: license and certification expirations, malpractice expiration, BLS, ACLS, PALS when held, DEA and pharmacy expirations when held, tuberculosis due 12 months after the test date, and influenza due 12 months after the dose (or `Declined` when they signed a declination). Add reappointment dates here when the medical staff sets them. `Status` starts as `On file`.

## 3. Create the Apps Script project

1. Open [script.google.com](https://script.google.com) as the same account and create a project named `Summit credentialing intake`.
2. Replace the contents of `Code.gs` with `apps-script/Code.gs` from this repository.
3. Open **Project Settings** (gear) and check **Show "appsscript.json" manifest file in editor**. Replace that file's contents with `apps-script/appsscript.json`.
4. Confirm the manifest time zone is `America/Los_Angeles`, the runtime is `V8`, and the web app settings are execute as `USER_DEPLOYING` and access `ANYONE_ANONYMOUS`.

`ANYONE_ANONYMOUS` is the manifest value for the deployment choice **Anyone**. Applicants do not have Google accounts on this form, so **Anyone with a Google account** will reject them.

## 4. Set Script Properties

**Project Settings → Script properties → Add script property.** Names are case-sensitive. Do not put these values in the repository.

| Property | Required | Value |
| --- | --- | --- |
| `DRIVE_PARENT_FOLDER_ID` | Yes | The Drive folder ID from step 1 |
| `TRACKER_SHEET_ID` | Yes | The spreadsheet ID from step 2 |
| `NOTIFY_EMAIL` | Yes | One address that should receive a submission notice, such as `admin@summitsurgicalnv.com` |
| `MAX_FILE_BYTES` | No | Largest accepted file. Default `4194304` (4 MB). Allowed range 1000 through 8388608 |
| `MAX_PAYLOAD_CHARS` | No | Largest POST body. Default `30000000`. Allowed range 10000 through 45000000 |
| `MAX_TOTAL_BYTES` | No | Largest total of decoded files. Default `18874368` (18 MB). Allowed range 10000 through 41943040 |

The page uses the same 4 MB and 18 MB caps. If you raise the script limits, raise `MAX_FILE_BYTES` and `MAX_TOTAL_BYTES` in `index.html` as well, or the browser will stop the application first.

## 5. Deploy the web app

1. **Deploy → New deployment**.
2. Click the gear next to **Select type** and choose **Web app**.
3. Description: `Credentialing intake`.
4. **Execute as:** Me (`admin@summitsurgicalnv.com`).
5. **Who has access:** Anyone.
6. **Deploy**. Authorize Drive, Sheets, and sending email when Google asks. Those match the scopes in `appsscript.json`.
7. Copy the **Web app URL**. It ends in `/exec`.

After you change `Code.gs`, open **Deploy → Manage deployments**, edit the web app deployment, and set **Version** to **New version**. The `/exec` URL stays the same. A test deployment URL ending in `/dev` only works for the script owner.

Open the `/exec` URL in a browser. You should see `{"status":"ok","service":"Summit Surgical Center credentialing intake"}`. That check does not create a folder or a row.

## 6. Point the site at the web app

In `index.html`, replace the placeholder in this constant and no other place:

```javascript
const APPS_SCRIPT_URL = "https://script.google.com/macros/s/YOUR_APPS_SCRIPT_URL_HERE/exec";
```

Paste the `/exec` URL. Commit and push to the branch GitHub Pages serves. This repository is published from the root `index.html`; there is no build step.

The page posts JSON with `Content-Type: text/plain;charset=utf-8`. Apps Script web apps do not answer a CORS preflight, so `application/json` will fail in the browser. The response the page accepts is `{"status":"received","referenceNumber":"SSC-...","receivedAt":"...","emailSent":true}`. A health-check response is not treated as a successful application.

## 7. Try one fake application

Submit a test applicant with obviously fake contact details and tiny PDF files. Then confirm:

- The new Drive folder is named `SSC-YYYYMMDD-XXXXXXXX - Last, First - Role`, sits inside the parent folder, and is not shared publicly.
- `Applications` has one new row, `Verification Log` has the ten checks, and `Expirations` has the dated items.
- `NOTIFY_EMAIL` received a notice with the reference number and folder link, and without the date of birth.
- The confirmation page shows the same reference number.

Delete the test folder and sheet rows when you are finished. Do not leave sample medical files in the tracker.

## Abuse controls

- A hidden field named `ssc_hp` must be empty. Submissions that fill it are rejected and not stored.
- Files must be PDF, JPEG, or PNG, and the bytes must match the extension. The badge photo must be a JPEG or PNG.
- Each file and the whole POST must be under the limits above.
- The same applicant email is limited to 5 accepted submissions per hour.
- Values that start with `=`, `+`, `-`, or `@` are stored as text so a name cannot become a spreadsheet formula.
- Signature times are the browser time at the moment of signing. The server rejects a time more than 7 days old or more than 5 minutes in the future. The submission time is the server clock.

## If submission fails

- The confirmation never appears and the message says the URL is still the placeholder: step 6 is not done.
- The message says a Script Property is missing: step 4, then deploy a new version.
- The message says file storage is not private: the parent folder is shared publicly. Restrict it and submit again. Nothing was kept.
- The message includes a reference number but says the spreadsheet was not updated: the folder was saved and the notice may already have been emailed. Find the folder by that reference and do not submit a second time. Fix spreadsheet access, then add the row by hand or from the folder.
- `emailSent` is false on an otherwise successful confirmation: the row is in the sheet and the folder exists. Check the account's Gmail send quota and `NOTIFY_EMAIL`.
