/**
 * Summit Surgical Center credentialing intake.
 * Role rules live in Config.gs (same text as config.js).
 * Script Properties: see SETUP.md. Do not put secrets in this file.
 */
/* exported doGet, doPost, setup, installTriggers, sendExpirationReminders, runQueuedChecks, refreshLeieMonthly, rescreenActiveMonthly, purgeOldDrafts */
/* global SUMMIT_CONFIG, requirementsFor, fluSeasonInfo_, fluDateOk_, PORTAL_URL, physicianSupervisionPrivileges_ */
"use strict";

var DEFAULT_MAX_FILE = 4 * 1024 * 1024;
var DEFAULT_MAX_PAYLOAD = 30000000;
var DEFAULT_MAX_TOTAL = 18 * 1024 * 1024;
var DRAFT_MAX_FILE = 20 * 1024 * 1024;
var DRAFT_MAX_TOTAL = 80 * 1024 * 1024;
var DRAFT_CHUNK_MAX = 5 * 1024 * 1024;
var DRAFT_HEADERS = ["Token", "Email", "Client Submission Id", "Created", "Last Saved", "Expires", "Payload File Id", "Status"];
var ZONE = "America/Los_Angeles";
var ADMIN_EMAIL = "admin@summitsurgicalnv.com";
var NPI_API = "https://npiregistry.cms.hhs.gov/api/?version=2.1&number=";
var LEIE_URL = "https://oig.hhs.gov/exclusions/downloadables/UPDATED.csv";
var SAM_URL = "https://api.sam.gov/entity-information/v4/exclusions";

var APPLICATION_HEADERS = [
  "Reference Number", "Application Type", "Submitted At", "Submitted At ISO", "Client Submission Id",
  "Role Id", "Role", "First Name", "Middle Name", "Last Name", "Other Names", "Credentials",
  "Email", "Phone", "Date of Birth", "Gender", "Mailing Address", "City", "State", "ZIP", "Practice",
  "NPI", "DEA", "Nevada Pharmacy Registration", "License and Credential Numbers",
  "Malpractice Carrier", "Malpractice Policy Number", "Malpractice Expiration", "Malpractice Limits",
  "Employment Gaps", "Changes Since Last Appointment", "Current Provider Name", "Current Provider Email",
  "Emergency Contact", "Schools", "Privileges Requested", "Other Procedures", "Immunizations",
  "Documents", "References", "Annual TB Testing Policy", "Health Questionnaire", "CAQH Number", "CAQH Re-attestation Date",
  "CAQH Signature", "CAQH Signed At", "Privacy Notice Accepted At", "ESIGN Consent Accepted At",
  "Signature Log", "Drive Folder URL", "Drive Folder Id", "Notification Email Sent", "Client IP", "Check Payload", "Status",
  "Privilege Review Status", "Medical Director Decision Date", "Governing Body Decision Date",
  "Privileges Approved", "Privileges Denied", "Delineation PDF", "Temporary Privileges Letter", "Appointment Letter", "Combined Credentialing File",
  "NPI Name Check", "Signed Documents", "Appointment Start", "Appointment End", "Reappraisal Due", "Staff Category", "Engagement", "Deferral Due", "Last exclusion screen", "Peer Invites Sent"
];

var VERIFICATION_HEADERS = [
  "Reference Number", "Applicant Name", "Role", "Check", "Applies", "Date Checked", "Checked By",
  "Result", "Details", "Source URL", "Notes", "Report Link"
];
var PSV_FOOTER = "Summit Surgical Center | Confidential - File in Credentialing Record";
var PSV_CHECKER = "Automated - Summit Credentialing Portal";

var EXPIRATION_HEADERS = [
  "Reference Number", "Applicant Name", "Email", "Item", "Expiration or Due Date", "Status", "Notes", "Last Reminder Sent"
];

var REFERENCE_HEADERS = [
  "Reference Number", "Applicant Name", "Applicant Email", "Reference",
  "Full Name", "Title or Credentials", "Specialty", "Organization",
  "Relationship to Applicant", "Years Known", "Phone", "Email",
  "Best Time to Contact", "Letter on File"
];

var NPDB_HEADERS = [
  "Reference Number", "Applicant Name", "Role", "Prepared At", "First Name", "Middle Name", "Last Name",
  "Other Names", "Gender", "Date of Birth", "NPI", "Specialty", "Address", "City", "State", "ZIP",
  "Licenses", "DEA", "Schools", "Email", "Phone", "Notes"
];

var MANUAL_CHECKS = [
  "State licensing board", "DEA", "Nevada Board of Pharmacy", "Board certification", "NPDB",
  "Malpractice and claims history", "References", "Medical staff committee approval", "Governing Body approval"
];

function doGet(e) {
  var params = e && e.parameter ? e.parameter : {};
  if (String(params.action || "") === "bylaws") {
    try { return json_(serveBylaws_()); }
    catch (err) {
      console.error(err && err.stack ? err.stack : err);
      return json_({ status: "error", message: "The bylaws file could not be opened." });
    }
  }
  if (String(params.action || "") === "npiCheck") return json_(handleNpiCheck_(params));
  if (String(params.action || "") === "roster-export" || String(params.action || "") === "rebuildFile" || String(params.action || "") === "startReview" || String(params.action || "") === "sendPeerInvites") {
    if (!adminOk_(params.adminToken)) return json_({ status: "error", message: "The administrator token was not accepted." });
  }
  if (String(params.action || "") === "roster-export") {
    try {
      var rosterCfg = readConfig_();
      if (rosterCfg.error) return json_(rosterCfg.error);
      var roster = exportRoster_(rosterCfg);
      if (String(params.format || "") === "csv") return csv_(roster.csv);
      return json_(roster);
    } catch (err) {
      console.error(err && err.stack ? err.stack : err);
      return json_({ status: "error", message: "The roster could not be exported." });
    }
  }
  var peerToken = String(params.peer || "").trim();
  if (peerToken) {
    try {
      var peerCfg = readConfig_();
      if (peerCfg.error) return json_(peerCfg.error);
      return json_(peerPayload_(peerCfg, peerToken));
    } catch (err) {
      console.error(err && err.stack ? err.stack : err);
      return json_({ status: "error", message: "This peer evaluation link could not be opened." });
    }
  }
  if (String(params.action || "") === "sendPeerInvites") {
    try {
      var inviteCfg = readConfig_();
      if (inviteCfg.error) return json_(inviteCfg.error);
      return json_(sendPeerInvites_(inviteCfg, String(params.reference || ""), true));
    } catch (err) {
      console.error(err && err.stack ? err.stack : err);
      return json_({ status: "error", message: "The peer invitations could not be sent." });
    }
  }
  if (String(params.action || "") === "rebuildFile") {
    try {
      var rebuildCfg = readConfig_();
      if (rebuildCfg.error) return json_(rebuildCfg.error);
      return json_(adminRebuildCombined_(rebuildCfg, params));
    } catch (err) {
      console.error(err && err.stack ? err.stack : err);
      return json_({ status: "error", message: "The combined file could not be rebuilt." });
    }
  }
  if (String(params.action || "") === "startReview") {
    try {
      var reviewCfg = readConfig_();
      if (reviewCfg.error) return json_(reviewCfg.error);
      return json_(startReview_(reviewCfg, params));
    } catch (err) {
      console.error(err && err.stack ? err.stack : err);
      return json_({ status: "error", message: "The review could not be started." });
    }
  }
  var reviewToken = String(params.review || "").trim();
  if (reviewToken) {
    try {
      var tokenCfg = readConfig_();
      if (tokenCfg.error) return json_(tokenCfg.error);
      if (params.file) return json_(reviewFile_(tokenCfg, reviewToken, String(params.file)));
      return json_(reviewPayload_(tokenCfg, reviewToken));
    } catch (err) {
      console.error(err && err.stack ? err.stack : err);
      return json_({ status: "error", message: "This review link could not be opened." });
    }
  }
  var clientFileId = String(params.clientFileId || "").trim();
  if (clientFileId) {
    try {
      var uploadCfg = readConfig_();
      if (uploadCfg.error) return json_(uploadCfg.error);
      var found = findConfirmedUpload_(uploadCfg, String(params.clientSubmissionId || ""), clientFileId);
      if (found) return json_(found);
      return json_({ status: "pending", message: "The upload was not confirmed yet." });
    } catch (err) {
      console.error(err && err.stack ? err.stack : err);
      return json_({ status: "error", message: "The upload could not be confirmed." });
    }
  }
  var resume = String(params.resume || "").trim();
  if (resume) {
    try {
      var draftCfg = readConfig_();
      if (draftCfg.error) return json_(draftCfg.error);
      return json_(loadDraft_(draftCfg, resume));
    } catch (err) {
      console.error(err && err.stack ? err.stack : err);
      return json_({ status: "error", message: "The saved application could not be opened." });
    }
  }
  var id = String(params.clientSubmissionId || "").trim();
  if (!id) return json_({ status: "ok", service: "Summit Surgical Center credentialing intake" });
  try {
    var cfg = readConfig_();
    if (cfg.error) return json_(cfg.error);
    var prior = findSubmission_(cfg, id);
    if (prior) return json_(prior);
    return json_({ status: "pending", message: "No saved application was found for this confirmation." });
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
    return json_({ status: "error", message: "The confirmation could not be read." });
  }
}

function doPost(e) {
  var reference = "";
  var lock = null;
  try {
    var contents = e && e.postData ? e.postData.contents : "";
    if (!contents) return json_({ status: "error", message: "The submission was empty." });
    var cfg = readConfig_();
    if (cfg.error) return json_(cfg.error);
    var preview = null;
    try { preview = JSON.parse(contents); } catch (parseErr) { console.error(parseErr); preview = null; }
    var action = preview && typeof preview.action === "string" ? preview.action : "";
    if (action === "peer-response") {
      return json_(savePeerResponse_(cfg, preview));
    }
    if (action === "review-sign") {
      lock = LockService.getScriptLock();
      try { lock.waitLock(25000); } catch (busy) {
        console.error(busy);
        return json_({ status: "error", message: "The credentialing server is busy. Wait a minute and try again." });
      }
      return json_(signReview_(cfg, preview));
    }
    if (action === "upload" || action === "upload-chunk" || action === "upload-finish" || action === "save-draft") {
      if (contents.length > 32000000) return json_({ status: "error", message: "This file is too large to send. Please use a file under 20 MB." });
      lock = LockService.getScriptLock();
      try { lock.waitLock(25000); } catch (busy) {
        console.error(busy);
        return json_({ status: "error", message: "The credentialing server is busy. Wait a minute and try again." });
      }
      return json_(draftAction_(action, preview, cfg));
    }
    if (contents.length > cfg.maxPayload) {
      return json_({ status: "error", message: "This submission is too large. Upload smaller files and try again." });
    }
    var parsed = validateSubmission_(contents, cfg);
    if (parsed.error) return json_(parsed.error);
    lock = LockService.getScriptLock();
    try { lock.waitLock(25000); } catch (err) {
      console.error(err);
      return json_({ status: "error", message: "The credentialing server is busy. Wait a minute and submit again." });
    }
    var prior = findSubmission_(cfg, parsed.value.clientSubmissionId);
    if (prior) return json_(prior);
    if (!rateOk_(parsed.value.personal.email)) {
      return json_({ status: "error", message: "Too many submissions were received for this email address in the past hour. Wait and try again, or email " + ADMIN_EMAIL + "." });
    }
    assertOwnerOnly_(DriveApp.getFolderById(cfg.folderId), "Drive folder");
    assertOwnerOnly_(DriveApp.getFileById(cfg.sheetId), "tracker spreadsheet");
    reference = makeReference_(parsed.value.applicationType);
    parsed.value.reference = reference;
    parsed.value.clientIp = "unavailable";
    var saved = persist_(parsed.value, cfg);
    return json_(saved);
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
    if (err && err.clientSafe) {
      var body = { status: "error", message: err.message };
      if (err.referenceNumber) body.referenceNumber = err.referenceNumber;
      return json_(body);
    }
    var fallback = { status: "error", message: "The application could not be saved. Email " + ADMIN_EMAIL + " before submitting again." };
    if (reference) fallback.referenceNumber = reference;
    return json_(fallback);
  } finally {
    if (lock) { try { lock.releaseLock(); } catch (releaseErr) { console.error(releaseErr); } }
  }
}

function setup() {
  var props = PropertiesService.getScriptProperties();
  var existingFolder = props.getProperty("DRIVE_PARENT_FOLDER_ID");
  var existingSheet = props.getProperty("TRACKER_SHEET_ID");
  if (existingFolder && existingSheet) {
    console.log("Already configured. Folder " + existingFolder + " Sheet " + existingSheet);
    return;
  }
  var folder = DriveApp.createFolder("Summit Credentialing - Online Applications");
  lockDown_(folder);
  var ss = SpreadsheetApp.create("Summit Credentialing Tracker");
  var file = DriveApp.getFileById(ss.getId());
  lockDown_(file);
  buildTracker_(ss);
  props.setProperty("DRIVE_PARENT_FOLDER_ID", folder.getId());
  props.setProperty("TRACKER_SHEET_ID", ss.getId());
  if (!props.getProperty("NOTIFY_EMAIL")) props.setProperty("NOTIFY_EMAIL", ADMIN_EMAIL);
  installTriggers();
  console.log("DRIVE_PARENT_FOLDER_ID=" + folder.getId());
  console.log("TRACKER_SHEET_ID=" + ss.getId());
  console.log("Folder URL " + folder.getUrl());
  console.log("Sheet URL " + ss.getUrl());
}

function readConfig_() {
  var cfg = {
    maxFile: DEFAULT_MAX_FILE, maxPayload: DEFAULT_MAX_PAYLOAD, maxTotal: DEFAULT_MAX_TOTAL,
    today: Utilities.formatDate(new Date(), ZONE, "yyyy-MM-dd"), now: Date.now(),
    error: null, folderId: "", sheetId: "", notify: "", samKey: ""
  };
  var props;
  try {
    props = PropertiesService.getScriptProperties();
  } catch (err) {
    console.error(err);
    cfg.error = { status: "error", message: "The credentialing server is not configured. Run setup() from the Apps Script editor." };
    return cfg;
  }
  cfg.maxFile = readLimit_(props.getProperty("MAX_FILE_BYTES"), DEFAULT_MAX_FILE, 1000, 8 * 1024 * 1024);
  cfg.maxPayload = readLimit_(props.getProperty("MAX_PAYLOAD_CHARS"), DEFAULT_MAX_PAYLOAD, 10000, 45000000);
  cfg.maxTotal = readLimit_(props.getProperty("MAX_TOTAL_BYTES"), DEFAULT_MAX_TOTAL, 10000, 40 * 1024 * 1024);
  if (cfg.maxFile === null || cfg.maxPayload === null || cfg.maxTotal === null) {
    cfg.error = { status: "error", message: "A file-size Script Property is outside the allowed range." };
    return cfg;
  }
  cfg.folderId = String(props.getProperty("DRIVE_PARENT_FOLDER_ID") || "").trim();
  cfg.sheetId = String(props.getProperty("TRACKER_SHEET_ID") || "").trim();
  cfg.notify = String(props.getProperty("NOTIFY_EMAIL") || "").trim();
  cfg.samKey = String(props.getProperty("SAM_API_KEY") || "").trim();
  cfg.bylawsUrl = String(props.getProperty("BYLAWS_URL") || "").trim();
  var missing = [];
  if (!cfg.folderId) missing.push("DRIVE_PARENT_FOLDER_ID");
  if (!cfg.sheetId) missing.push("TRACKER_SHEET_ID");
  if (!cfg.notify) missing.push("NOTIFY_EMAIL");
  if (missing.length) {
    cfg.error = { status: "error", message: "Run setup() in the Apps Script editor, then set " + missing.join(", ") + "." };
  } else if (!emailOk_(cfg.notify)) {
    cfg.error = { status: "error", message: "NOTIFY_EMAIL is not a single email address." };
  }
  return cfg;
}

function readLimit_(raw, fallback, min, max) {
  if (raw === null || raw === undefined || String(raw).trim() === "") return fallback;
  var n = Number(raw);
  if (!isFinite(n) || n < min || n > max) return null;
  return Math.floor(n);
}

function validateSubmission_(contents, cfg) {
  var data;
  try {
    data = JSON.parse(contents);
  } catch (err) {
    console.error(err);
    return { error: { status: "error", message: "The submission could not be read." } };
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { error: { status: "error", message: "The submission could not be read." } };
  }
  if (containsSsnKey_(data)) {
    return { error: { status: "error", message: "This application does not accept a Social Security number." } };
  }
  if (typeof data.honeypot !== "string" || data.honeypot !== "") {
    return { error: { status: "error", message: "The application could not be submitted." } };
  }
  cfg.clientSubmissionId = String(data.clientSubmissionId || "").trim();
  var type = applicationType_(data.applicationType);
  var role = SUMMIT_CONFIG.roles[data.role];
  var errors = [];
  if (!type) errors.push("Choose an application type.");
  if (!role) errors.push("Choose a role.");
  if (!type || !role) return { error: { status: "error", message: "The application could not be accepted.", errors: errors } };

  var requested = Array.isArray(data.privileges) ? data.privileges.map(String) : [];
  var actions = Array.isArray(data.privilegeActions) ? data.privilegeActions : [];
  var added = actions.filter(function (item) { return item && item.action === "add"; }).map(function (item) { return String(item.name); });
  var fluoro = false;
  if (type.id === "initial" || type.id === "reappointment") fluoro = intersects_(requested, role.fluoroPrivileges);
  if (type.id === "change") fluoro = intersects_(added, role.fluoroPrivileges);
  var supervision = SUMMIT_CONFIG.physicianSupervision || {};
  var chosen = type.id === "change" ? added : requested;
  var req = requirementsFor(data.role, type.id, {
    fluoro: fluoro && type.id !== "change",
    addedPrivileges: added,
    addedFluoro: fluoro && type.id === "change",
    sedation: type.id !== "change" && chosen.indexOf(supervision.sedation) !== -1,
    addedSedation: type.id === "change" && chosen.indexOf(supervision.sedation) !== -1,
    fluoroPermit: type.id !== "change" && chosen.indexOf(supervision.fluoro) !== -1,
    addedFluoroPermit: type.id === "change" && chosen.indexOf(supervision.fluoro) !== -1,
    specimenChanged: !!data.specimenChanged,
    uncertified: !!(data.personal && data.personal.cstCertified === "no")
  });
  if (!req || req.error) return { error: { status: "error", message: req && req.error ? req.error : "This application type does not apply to the selected role." } };

  var personal = cleanPersonal_(data.personal, role, req, type.id, cfg, errors);
  cleanTypeFields_(data, req, type.id, role, cfg, errors);
  var privileges = cleanPrivileges_(data, role, req, errors);
  var documents = cleanDocuments_(data.documents, req, role, cfg, errors, { count: 0, bytes: 0 });
  var immunizations = cleanImmunizations_(data.immunizations, req, personal, type.id, role, cfg, errors, documents.bag);
  var references = cleanReferences_(data.references, req, cfg, errors, documents.bag);
  var questions = cleanQuestions_(data.questions, req, personal, cfg, errors, documents.bag);
  var signatures = cleanSignatures_(data.signatures, req, personal, cfg, errors, documents.bag);
  var caqh = req.caqh ? cleanCaqh_(data.caqh, personal, cfg, errors, documents.bag) : null;
  if (data.privacyAcceptedAt && !cleanStamp_(data.privacyAcceptedAt, cfg)) errors.push("Accept the privacy notice again.");
  if (!data.privacyAcceptedAt) errors.push("Accept the privacy notice.");
  if ((type.id === "initial" || type.id === "reappointment") && !data.bylawsRead) errors.push("Confirm that you have read the Medical Staff Bylaws.");
  if (documents.bag.count > 80) errors.push("Too many files were attached.");
  if (documents.bag.bytes > cfg.maxTotal || (documents.bag.bytes + (documents.bag.stored || 0)) > DRAFT_MAX_TOTAL) errors.push("The files together are larger than the upload limit.");
  var npiCheck = checkNpiName_(personal.npi, personal.firstName, personal.lastName);
  if (npiCheck.error) errors.push(npiCheck.error);
  if (errors.length) return { error: { status: "error", message: errors[0], errors: errors.slice(0, 40) } };

  return { value: {
    applicationType: type.id, typeLabel: type.label, prefix: type.prefix,
    role: data.role, roleLabel: role.label, personal: personal, requirements: req,
    privileges: privileges.names, privilegeActions: privileges.actions, otherProcedures: clip_(data.otherProcedures, 2000),
    firstAssist: cleanFirstAssist_(data.firstAssist, role, type.id),
    resignation: cleanResignation_(data.resignation, type.id),
    changesSince: clip_(data.changesSince, 4000),
    reason: clip_(data.reason, 4000),
    providerOnFile: { name: clip_(data.currentProviderName, 120), email: clip_(data.currentProviderEmail, 120).toLowerCase() },
    specimenChanged: !!data.specimenChanged,
    documents: documents.list, immunizations: immunizations, references: references, questions: questions,
    signatures: signatures, caqh: caqh, bylawsRead: !!data.bylawsRead,
    privacyAcceptedAt: cleanStamp_(data.privacyAcceptedAt, cfg),
    clientSubmissionId: clip_(data.clientSubmissionId, 80),
    npiNameCheck: npiCheck.flag || "",
    fluoroViews: cleanList_(data.fluoroViews), fluoroProcs: cleanList_(data.fluoroProcs), fluoroExclusions: data.fluoroExclusions === true,
    staffCategory: staffCategoryFor_(data.role)
  } };
}

function cleanPersonal_(raw, role, req, type, cfg, errors) {
  var p = raw && typeof raw === "object" ? raw : {};
  var personal = {
    firstName: clip_(p.firstName, 80), middleName: clip_(p.middleName, 80), lastName: clip_(p.lastName, 80),
    otherNames: clip_(p.otherNames, 200), credentials: clip_(p.credentials, 40),
    email: clip_(p.email, 120).toLowerCase(), phone: clip_(p.phone, 30), dob: clip_(p.dob, 10),
    gender: clip_(p.gender, 40), address: clip_(p.address, 160), city: clip_(p.city, 80),
    state: clip_(p.state, 2).toUpperCase(), zip: clip_(p.zip, 10), practice: clip_(p.practice, 160),
    npi: String(p.npi || "").replace(/\D/g, ""), gaps: clip_(p.gaps, 2000),
    emergencyName: clip_(p.emergencyName, 80), emergencyRelationship: clip_(p.emergencyRelationship, 80),
    emergencyPhone: clip_(p.emergencyPhone, 30),
    engagement: clip_(p.engagement, 40), contractReference: clip_(p.contractReference, 80),
    crnaRestrictions: clip_(p.crnaRestrictions, 500), crnaProgramAccreditor: clip_(p.crnaProgramAccreditor, 160),
    crnaGraduationDate: clip_(p.crnaGraduationDate, 10),     stCeHours: clip_(p.stCeHours, 8),
    cstCertified: clip_(p.cstCertified, 8),
    otherLicenses: clip_(p.otherLicenses, 500), practiceExperience: clip_(p.practiceExperience, 2000),
    hospitalPrivileges: clip_(p.hospitalPrivileges, 1000),
    schools: [],
    malpracticeCarrier: clip_(p.malpracticeCarrier, 160), malpracticePolicy: clip_(p.malpracticePolicy, 40),
    malpracticeExp: clip_(p.malpracticeExp, 10),
    malpracticePerOccurrence: money_(p.malpracticePerOccurrence), malpracticeAggregate: money_(p.malpracticeAggregate)
  };
  requireText_(personal.firstName, "Enter your legal first name.", errors);
  requireText_(personal.lastName, "Enter your legal last name.", errors);
  requireText_(personal.credentials, "Enter your credentials.", errors);
  if (role.group === "Physician" && (SUMMIT_CONFIG.medicalStaffDegrees || []).indexOf(personal.credentials) === -1) {
    errors.push("Medical staff credentials must be MD or DO.");
  }
  if (!emailOk_(personal.email)) errors.push("Enter a valid email address.");
  if (digits_(personal.phone).length < 10) errors.push("Enter a phone number.");
  if (!isoDateOk_(personal.dob) || personal.dob > addMonthsIso_(cfg.today, -216) || personal.dob < addMonthsIso_(cfg.today, -1200)) {
    errors.push("Enter a date of birth for a person who is at least 18.");
  }
  if (type === "initial" || type === "reappointment") {
    requireText_(personal.address, "Enter a mailing address.", errors);
    requireText_(personal.city, "Enter a city.", errors);
    if (!stateOk_(personal.state)) errors.push("Choose a state.");
    if (!/^\d{5}(-\d{4})?$/.test(personal.zip)) errors.push("Enter a ZIP code.");
  }
  if (role.npiRequired && (type === "initial" || type === "reappointment" || type === "change")) {
    if (!npiOk_(personal.npi)) errors.push("Enter a valid 10-digit NPI.");
  } else if (personal.npi && !npiOk_(personal.npi)) errors.push("The NPI is not valid.");
  if (type === "initial") requireText_(personal.gaps, "Describe any gap longer than 6 months, or enter None.", errors);
  if (req.emergency) {
    requireText_(personal.emergencyName, "Enter an emergency contact name.", errors);
    requireText_(personal.emergencyRelationship, "Enter the emergency contact relationship.", errors);
    if (digits_(personal.emergencyPhone).length < 10) errors.push("Enter an emergency contact phone number.");
  }
  if (req.schools) {
    var incoming = Array.isArray(p.schools) ? p.schools : [];
    role.schools.forEach(function (school) {
      var found = null;
      incoming.forEach(function (item) { if (item && item.id === school.id) found = item; });
      var name = clip_(found && found.name, 160);
      var year = clip_(found && found.year, 4);
      if (!name || !/^\d{4}$/.test(year)) errors.push("Enter " + school.label + " and the year you finished.");
      personal.schools.push({ id: school.id, label: school.label, name: name, year: year });
    });
  }
  var needsMalpractice = false;
  req.documents.forEach(function (doc) { if (doc.id === "malpractice" && doc.mode === "required") needsMalpractice = true; });
  if (needsMalpractice && (type === "initial" || type === "reappointment")) {
    requireText_(personal.malpracticeCarrier, "Enter the malpractice carrier.", errors);
    requireText_(personal.malpracticePolicy, "Enter the malpractice policy number.", errors);
    if (!isoDateOk_(personal.malpracticeExp) || personal.malpracticeExp < cfg.today) errors.push("Enter a current malpractice expiration date.");
    if (!(personal.malpracticePerOccurrence >= 1000000)) errors.push("Malpractice limits must be at least $1,000,000 per occurrence.");
    if (!(personal.malpracticeAggregate >= 3000000)) errors.push("Malpractice limits must be at least $3,000,000 aggregate.");
  }
  return personal;
}

function cleanTypeFields_(data, req, type, role, cfg, errors) {
  if (req.providerOnFile) {
    requireText_(data.currentProviderName, "Enter the provider name currently on file at Summit.", errors);
    if (!emailOk_(data.currentProviderEmail)) errors.push("Enter the email currently on file at Summit.");
  }
  if (req.changesSince) requireText_(data.changesSince, "Describe changes since the last appointment, or enter None.", errors);
  if (req.reason === "required") requireText_(data.reason, "Enter the reason for this privilege change.", errors);
  if (type === "resignation") {
    var resignation = data.resignation || {};
    if (!isoDateOk_(resignation.effectiveDate) || resignation.effectiveDate < cfg.today) errors.push("Enter an effective date that is today or later.");
    if (resignation.scope !== "all" && resignation.scope !== "specific") errors.push("Choose whether the resignation covers all privileges or specific ones.");
    if (!role.privilegeForm && resignation.scope === "specific") errors.push("This role resigns from the whole role.");
    if (resignation.acknowledged !== true) errors.push("Acknowledge responsibility for records and follow-up already in progress.");
    if (resignation.underInvestigation !== "Yes" && resignation.underInvestigation !== "No") errors.push("Say whether you are under investigation by Summit, or whether one has been planned.");
  }
  if (role.privilegeForm === "first_assist" && (type === "initial" || type === "reappointment")) {
    var assist = data.firstAssist || {};
    if (["Initial", "Reappointment", "Modification"].indexOf(assist.appointmentType) === -1) errors.push("Choose initial, reappointment, or modification on the first-assist form.");
    requireText_(assist.supervisingPhysician, "Enter the supervising physician.", errors);
    if (!Array.isArray(assist.tasks) || !assist.tasks.length) errors.push("Request at least one first-assist task.");
    var namedSurgeon = Array.isArray(assist.surgeons) && assist.surgeons.some(function (row) { return clip_(row && row.name, 120) && clip_(row && row.procedures, 300); });
    if (!namedSurgeon) errors.push("List at least one supervising surgeon and the procedures.");
  }
  if (type === "initial" || type === "reappointment" || type === "change") {
    var engagement = clip_(data.personal && data.personal.engagement, 40);
    if (["employee", "independent contractor", "locum tenens", "teleradiology"].indexOf(engagement) === -1) errors.push("Choose how you work at Summit.");
    requireText_(clip_(data.personal && data.personal.contractReference, 80), "Enter the contract or agreement reference, or None.", errors);
  }
  if (role.id === "crna" && (type === "initial" || type === "reappointment" || type === "change")) {
    requireText_(clip_(data.personal && data.personal.crnaRestrictions, 500), "Enter the anesthesia types your certificate limits you to, or None.", errors);
    requireText_(clip_(data.personal && data.personal.crnaProgramAccreditor, 160), "Enter the nurse anesthesia program and its accrediting body.", errors);
    if (!isoDateOk_(data.personal && data.personal.crnaGraduationDate)) errors.push("Enter the nurse anesthesia program graduation date.");
  }
  if (role.group === "Physician" && type === "initial") {
    requireText_(clip_(data.personal && data.personal.otherLicenses, 500), "List every jurisdiction where you are or were licensed, or enter None.", errors);
    requireText_(clip_(data.personal && data.personal.practiceExperience, 2000), "Describe your practice experience.", errors);
    requireText_(clip_(data.personal && data.personal.hospitalPrivileges, 1000), "List the local hospitals where you currently have privileges, or enter None.", errors);
  }
  if (role.id === "surgical_tech" && (type === "initial" || type === "reappointment")) {
    if (!(Number(data.personal && data.personal.stCeHours) >= 15)) errors.push("Enter at least 15 continuing education hours for the year.");
    if ((data.personal && data.personal.cstCertified) === "no" && !(req.documents || []).some(function (doc) { return doc.id === "competency_eval"; })) {
      errors.push("Upload the competency evaluation and the search documentation.");
    }
  }
}

function cleanPrivileges_(data, role, req, errors) {
  var names = [];
  var actions = [];
  if (req.privilegeMode === "request") {
    var raw = Array.isArray(data.privileges) ? data.privileges : [];
    var seen = {};
    raw.forEach(function (item) {
      var text = String(item || "");
      if (role.privileges.indexOf(text) === -1 || seen[text]) errors.push("A requested privilege is not on this form.");
      else { seen[text] = true; names.push(text); }
    });
    if (!names.length && role.privilegeForm !== "first_assist") errors.push("Request at least one privilege.");
    if (namesContainOther_(names) && !clip_(data.otherProcedures, 2000)) errors.push("List the other procedures you are requesting.");
  } else if (req.privilegeMode === "add-remove") {
    var incoming = Array.isArray(data.privilegeActions) ? data.privilegeActions : [];
    var changed = 0;
    incoming.forEach(function (item) {
      if (!item || role.privileges.indexOf(String(item.name)) === -1) return;
      if (item.action !== "add" && item.action !== "remove" && item.action !== "none") return;
      actions.push({ name: String(item.name), action: item.action });
      if (item.action === "add" || item.action === "remove") changed++;
      if (item.action === "add") names.push(String(item.name));
    });
    if (!changed) errors.push("Mark at least one privilege to add or remove.");
  } else if (req.privilegeMode === "resign" && data.resignation && data.resignation.scope === "specific") {
    var picked = Array.isArray(data.resignation.privileges) ? data.resignation.privileges : [];
    picked.forEach(function (item) {
      if (role.privileges.indexOf(String(item)) !== -1) names.push(String(item));
    });
    if (!names.length) errors.push("Select the privileges being resigned, or choose all privileges.");
  }
  return { names: names, actions: actions };
}

function cleanDocuments_(raw, req, role, cfg, errors, bag) {
  var byId = {};
  if (Array.isArray(raw)) raw.forEach(function (doc) { if (doc && doc.id && !byId[doc.id]) byId[doc.id] = doc; });
  var list = [];
  var updating = 0;
  req.documents.forEach(function (needed) {
    var spec = SUMMIT_CONFIG.docs[needed.id];
    var incoming = byId[needed.id] || {};
    var held = incoming.held === "yes" || incoming.held === "no" ? incoming.held : "";
    var files = Array.isArray(incoming.files) ? incoming.files : [];
    if (needed.mode === "ifHeld") {
      if (held !== "yes" && held !== "no") { errors.push("Say whether you hold " + spec.label + "."); return; }
      if (held === "no") {
        var notHeldReason = clip_(incoming.notHeldReason, 300);
        if (needed.id === "nv_pharmacy" && !notHeldReason) errors.push("Enter the reason you do not hold a Nevada State Board of Pharmacy certificate.");
        list.push({ id: needed.id, label: spec.label, held: "no", number: "", expires: "", files: [], notHeldReason: notHeldReason });
        return;
      }
    }
    if (needed.mode === "optional" && !files.length) return;
    if (needed.mode === "update" && !incoming.selected && !files.length) return;
    if ((needed.mode === "required" || held === "yes" || needed.mode === "update") && !files.length) {
      errors.push("Upload " + spec.label + ".");
      return;
    }
    if (needed.mode === "update") updating++;
    var cleaned = cleanFiles_(files, spec, spec.label, cfg, errors, bag);
    var number = clip_(incoming.number, 40);
    var expires = clip_(incoming.expires, 10);
    if (spec.number && (needed.mode === "required" || held === "yes") && !number) errors.push("Enter the number for " + spec.label + ".");
    if (spec.dea && number && !deaOk_(number)) errors.push("The DEA number does not look valid.");
    if (spec.schedules && (needed.mode === "required" || held === "yes") && incoming.schedulesConfirmed !== true) {
      errors.push("Confirm that the DEA registration includes schedules 2, 2N, 3, 3N, 4, and 5.");
    }
    if ((spec.expires || needed.mode === "update") && cleaned.length && (!isoDateOk_(expires) || expires < cfg.today)) {
      errors.push("Enter a current expiration date for " + spec.label + ".");
    }
    list.push({ id: needed.id, label: spec.label, held: held, number: number, expires: expires, schedulesConfirmed: incoming.schedulesConfirmed === true, files: cleaned });
  });
  if (req.documents.some(function (doc) { return doc.mode === "update"; }) && updating === 0) errors.push("Choose at least one document to update.");
  return { list: list, bag: bag };
}

function cleanImmunizations_(raw, req, personal, applicationType, role, cfg, errors, bag) {
  if (!req.immunizations.length) return [];
  var byId = {};
  if (Array.isArray(raw)) raw.forEach(function (item) { if (item && item.id) byId[item.id] = item; });
  var earliest = addMonthsIso_(cfg.today, -12);
  return req.immunizations.map(function (id) {
    var imm = null;
    SUMMIT_CONFIG.immunizations.forEach(function (item) { if (item.id === id) imm = item; });
    var incoming = byId[id] || {};
    if (id === "tb") return cleanTb_(incoming, personal, applicationType, role, cfg, errors, bag);
    var choice = incoming.choice === "decline" ? "decline" : (incoming.choice === "upload" ? "upload" : "");
    if (!choice) errors.push("Complete " + imm.label + ".");
    if (choice === "decline" && !imm.declinable) errors.push(imm.label + " cannot be declined.");
    if (choice === "decline") {
      var fluDecline = id === "flu" ? cleanFluDecline_(incoming, errors) : null;
      var signature = cleanDrawn_(incoming.signature, personal, cfg, imm.label + " declination", errors, bag, false);
      return { id: id, label: imm.label, choice: "decline", date: "", signature: signature, files: [], fluDecline: fluDecline };
    }
    var files = cleanFiles_(incoming.files || [], {}, imm.label, cfg, errors, bag);
    if (choice === "upload" && !files.length) errors.push("Upload a record for " + imm.label + ".");
    var date = clip_(incoming.date, 10);
    if (id === "flu" && choice === "upload" && !fluDateOk_(date, cfg.today)) {
      errors.push(fluSeasonInfo_(cfg.today).inSeason ? "The influenza date must be in the current season, on or after October 1." : "Before October 1, the influenza date must be from the previous season (October 1 through March 31).");
    } else if (imm.needsDate && choice === "upload" && id !== "flu" && (!isoDateOk_(date) || date > cfg.today || date < earliest)) {
      errors.push(imm.label + " must be dated within the past 12 months.");
    }
    return { id: id, label: imm.label, choice: "upload", date: imm.needsDate ? date : "", signature: null, files: files, fluDecline: null };
  });
}

function ynAnswers_(expected, incoming, errors) {
  var source = Array.isArray(incoming) ? incoming : [];
  var anyYes = false;
  var answers = expected.map(function (text) {
    var found = null;
    source.forEach(function (item) { if (item && item.text === text) found = item; });
    var answer = found && (found.answer === "Yes" || found.answer === "No") ? found.answer : "";
    if (!answer) errors.push("Answer yes or no: " + text);
    if (answer === "Yes") anyYes = true;
    return { text: text, answer: answer };
  });
  return { answers: answers, anyYes: anyYes };
}

function cleanTb_(incoming, personal, applicationType, role, cfg, errors, bag) {
  var form = SUMMIT_CONFIG.tbForm;
  var baseline = incoming.choice === "prior" ? "prior" : (incoming.choice === "education" ? "education" : "test");
  var files = cleanFiles_(incoming.files || [], {}, baseline === "prior" ? "Chest X-ray report" : "Tuberculosis test", cfg, errors, bag);
  var reviewFiles = cleanFiles_(incoming.reviewFiles || [], {}, "TB test or chest X-ray", cfg, errors, bag);
  var date = clip_(incoming.date, 10);
  var testType = incoming.testType === "tst" ? "tst" : (incoming.testType === "igra" ? "igra" : "");
  var result = incoming.result === "Positive" || incoming.result === "Negative" ? incoming.result : "";
  var induration = clip_(incoming.induration, 2);
  var questions = { answers: [], anyYes: false };
  var risks = { answers: [], anyYes: false };
  var signature = null;
  var formDate = clip_(incoming.formDate, 10);
  var positiveDate = clip_(incoming.positiveDate, 10);
  var cxrDate = clip_(incoming.cxrDate, 10);
  var treatment = incoming.treatment === "none" || incoming.treatment === "completed" || incoming.treatment === "other" ? incoming.treatment : "";
  if (applicationType === "initial" && baseline === "test") {
    if (!testType) errors.push("Choose IGRA (QuantiFERON/T-SPOT) or TST.");
    if (!files.length || !isoDateOk_(date) || date > cfg.today || date < addMonthsIso_(cfg.today, -12)) errors.push("Upload an IGRA or TST dated within the past 12 months.");
    if (!result) errors.push("Enter the TB test result.");
    if (testType === "tst" && !/^\d{1,2}$/.test(induration)) errors.push("Enter the TST induration in millimeters.");
    if (testType === "tst" && role && role.group !== "Physician" && incoming.twoStepComplete !== "yes" && incoming.twoStepComplete !== "no") errors.push("Say whether the two-step skin test is complete.");
  }
  if (applicationType === "initial" && baseline === "prior") {
    if (!isoDateOk_(positiveDate) || positiveDate > cfg.today) errors.push("Enter the date of the positive TB test.");
    if (!files.length || !isoDateOk_(cxrDate) || cxrDate > cfg.today || incoming.cxrClear !== true) errors.push("Upload a chest X-ray report, enter its date, and confirm it shows no active TB.");
    if (!treatment) errors.push("Choose the TB treatment history.");
    if (treatment === "other" && !clip_(incoming.treatmentText, 500)) errors.push("Describe the other TB treatment.");
    risks = ynAnswers_(form.risks, incoming.risks, errors);
  } else {
    positiveDate = "";
    cxrDate = "";
    treatment = "";
  }
  questions = ynAnswers_(form.questions, incoming.questions, errors);
  if (incoming.education !== true) errors.push("Confirm that you received annual TB education.");
  signature = cleanDrawn_(incoming.signature, personal, cfg, "TB screening questionnaire", errors, bag, false);
  if (!isoDateOk_(formDate) || formDate > cfg.today) errors.push("Sign and date the TB screening questionnaire.");
  var anyYes = questions.anyYes || risks.anyYes;
  if (anyYes && !reviewFiles.length) errors.push(form.yesNotice);
  return {
    id: "tb", label: "Tuberculosis", choice: baseline, testType: testType, date: date, result: result, induration: testType === "tst" ? induration : "",
    positiveDate: positiveDate, cxrDate: cxrDate, cxrClear: incoming.cxrClear === true, treatment: treatment, treatmentText: clip_(incoming.treatmentText, 500),
    files: files.concat(reviewFiles), questions: questions.answers, risks: risks.answers, education: incoming.education === true,
    reviewNeeded: anyYes, printName: clip_(incoming.printName, 120), formDate: formDate, signature: signature, fluDecline: null
  };
}

function cleanFluDecline_(incoming, errors) {
  var reasons = ["medical contraindication", "religious", "personal", "other"];
  var reason = clip_(incoming.reason, 40);
  var reasonText = clip_(incoming.reasonText, 2000);
  if (incoming.educated !== true || incoming.questionsAnswered !== true || incoming.maskAcknowledged !== true) {
    errors.push("Complete the influenza education acknowledgments before signing the declination.");
  }
  if (reasons.indexOf(reason) === -1 || !reasonText) errors.push("Choose a reason for the influenza declination and describe it.");
  return { reason: reason, reasonText: reasonText, questionsForSummit: clip_(incoming.questionsForSummit, 2000), educated: incoming.educated === true, questionsAnswered: incoming.questionsAnswered === true, maskAcknowledged: incoming.maskAcknowledged === true };
}

function cleanReferences_(raw, req, cfg, errors, bag) {
  if (!req.references) return [];
  if (!Array.isArray(raw) || raw.length !== req.references) {
    errors.push("Provide " + req.references + " reference contacts.");
    return [];
  }
  return raw.map(function (item, index) {
    var ref = item || {};
    var n = index + 1;
    var letters = cleanFiles_(ref.letter ? [ref.letter] : [], {}, "Reference letter " + n, cfg, errors, bag);
    if (letters.length > 1) errors.push("Reference " + n + " can include only one letter.");
    var out = {
      name: clip_(ref.name, 120), credentials: clip_(ref.credentials, 80), specialty: clip_(ref.specialty, 120),
      organization: clip_(ref.organization, 160), relationship: clip_(ref.relationship, 160),
      yearsKnown: clip_(ref.yearsKnown, 120), phone: clip_(ref.phone, 30),
      email: clip_(ref.email, 120).toLowerCase(), bestTime: clip_(ref.bestTime, 120),
      letter: letters[0] || null
    };
    requireText_(out.name, "Enter the full name for reference " + n + ".", errors);
    requireText_(out.credentials, "Enter the title or credentials for reference " + n + ".", errors);
    if (req.referenceSpecialty) requireText_(out.specialty, "Enter the specialty for reference " + n + ".", errors);
    requireText_(out.organization, "Enter the organization for reference " + n + ".", errors);
    requireText_(out.relationship, "Enter the relationship to the applicant for reference " + n + ".", errors);
    requireText_(out.yearsKnown, "Enter the years known, or the dates worked together, for reference " + n + ".", errors);
    if (digits_(out.phone).length < 10) errors.push("Enter a phone number for reference " + n + ".");
    if (!emailOk_(out.email)) errors.push("Enter an email for reference " + n + ".");
    return out;
  });
}

function cleanQuestions_(raw, req, personal, cfg, errors, bag) {
  if (!req.questionnaire) return [];
  var byId = {};
  if (Array.isArray(raw)) raw.forEach(function (item) { if (item && item.id) byId[item.id] = item; });
  return questionsFor_(req).map(function (question) {
    var incoming = byId[question.id] || {};
    var answer = incoming.answer === "Yes" || incoming.answer === "No" ? incoming.answer : "";
    if (!answer) errors.push("Answer: " + question.text);
    var explanation = clip_(incoming.explanation, 4000);
    if (answer === "Yes" && explanation.length < 30) errors.push("Explain: " + question.text);
    var files = answer === "Yes" ? cleanFiles_(incoming.files || [], {}, "Explanation for question " + question.id, cfg, errors, bag) : [];
    return { id: question.id, text: question.text, answer: answer, explanation: explanation, files: files };
  });
}

function cleanSignatures_(raw, req, personal, cfg, errors, bag) {
  var incoming = raw && typeof raw === "object" ? raw : {};
  var out = {};
  req.signatures.forEach(function (id) {
    if (id === "caqh") return;
    var label = signatureLabel_(id);
    var signature = cleanDrawn_(incoming[id], personal, cfg, label, errors, bag, id === "cme");
    if (id === "specimen" && signature) {
      signature.initials = cleanPng_((incoming[id] || {}).initials, "Initials specimen", errors, bag, cfg);
      signature.credentials = clip_((incoming[id] || {}).credentials, 40);
      signature.licenseNumber = clip_((incoming[id] || {}).licenseNumber, 40);
      if (!signature.credentials) errors.push("Enter the credentials on the signature specimen.");
      if (personal && !signature.licenseNumber && reqHasLicense_(req)) errors.push("Enter the Nevada license number on the signature specimen.");
    }
    if (id === "cme" && signature && !(Number((incoming[id] || {}).hours) > 0)) errors.push("Enter the CME or CEU hours for this cycle.");
    if (signature && id === "cme") signature.hours = String((incoming[id] || {}).hours || "");
    out[id] = signature;
  });
  return out;
}

function cleanCaqh_(raw, personal, cfg, errors, bag) {
  var c = raw && typeof raw === "object" ? raw : {};
  var number = String(c.number || "").replace(/\D/g, "");
  if (!/^\d{6,12}$/.test(number)) errors.push("Enter the CAQH provider ID.");
  var attestDate = clip_(c.attestDate, 10);
  if (!isoDateOk_(attestDate) || attestDate > cfg.today || attestDate < addDaysIso_(cfg.today, -120)) {
    errors.push("The CAQH re-attestation date must be within the past 120 days.");
  }
  var files = cleanFiles_(c.file ? [c.file] : [], {}, "CAQH summary", cfg, errors, bag);
  if (!files.length) errors.push("Upload the CAQH application summary.");
  var signature = cleanDrawn_(c, personal, cfg, "CAQH attestation", errors, bag, false);
  return { number: number, attestDate: attestDate, signedBy: signature ? signature.signedBy : "", signedAt: signature ? signature.signedAt : "", drawing: signature ? signature.drawing : null, file: files[0] || null };
}

function cleanDrawn_(raw, personal, cfg, label, errors, bag, allowHours) {
  if (!raw || typeof raw !== "object") { errors.push("Sign " + label + "."); return null; }
  var signedBy = clip_(raw.signedBy || raw.name, 120).replace(/\s+/g, " ").trim();
  var signedAt = cleanStamp_(raw.signedAt, cfg);
  if (!signedBy || !includesName_(signedBy, personal.firstName) || !includesName_(signedBy, personal.lastName)) {
    errors.push("Sign " + label + " with your first and last name.");
  }
  if (!signedAt) errors.push("The time for " + label + " is missing or not current. Sign it again.");
  var drawing = cleanPng_(raw.drawing, label, errors, bag, cfg);
  if (!drawing) errors.push("Draw your signature for " + label + ".");
  return { signedBy: signedBy, signedAt: signedAt || "", drawing: drawing, hours: allowHours ? clip_(raw.hours, 8) : "" };
}

function cleanPng_(raw, label, errors, bag, cfg) {
  if (!raw) return null;
  var data = typeof raw === "string" ? raw : (raw.data || "");
  var file = cleanOneFile_({ name: label.replace(/\s+/g, "-") + ".png", data: data }, { image: true }, label, cfg, errors);
  if (!file) return null;
  if (file.mime !== "image/png") { errors.push(label + " must be a drawn signature image."); return null; }
  if (bag) noteFile_(bag, file);
  return file;
}

function cleanFiles_(files, spec, label, cfg, errors, bag) {
  if (!Array.isArray(files) || !files.length) return [];
  if (files.length > 5) { errors.push(label + " has too many files."); return []; }
  var out = [];
  files.forEach(function (file) {
    var one = cleanOneFile_(file, spec, label, cfg, errors);
    if (!one) return;
    noteFile_(bag, one);
    out.push(one);
  });
  return out;
}

function noteFile_(bag, one) {
  bag.count++;
  var size = one.bytes ? one.bytes.length : (one.size || 0);
  if (one.fileId) bag.stored = (bag.stored || 0) + size;
  else bag.bytes += size;
}

function cleanOneFile_(file, spec, label, cfg, errors) {
  if (!file || typeof file !== "object" && typeof file !== "string") { errors.push(label + " could not be read."); return null; }
  var source = typeof file === "string" ? { name: "file.png", data: file } : file;
  if (source.fileId && !source.data) return cleanStoredFile_(source, spec, label, cfg, errors);
  var name = safeName_(source.name || "file");
  var data = String(source.data || "").replace(/\s/g, "");
  var marker = data.indexOf(",");
  if (data.slice(0, 5) === "data:" && marker !== -1) data = data.slice(marker + 1);
  if (!/^[A-Za-z0-9+/]+=*$/.test(data) || data.length < 8) { errors.push(label + " could not be read."); return null; }
  if (data.length > Math.ceil(cfg.maxFile * 4 / 3) + 8) { errors.push(label + " is larger than the file size limit."); return null; }
  var bytes;
  try { bytes = Utilities.base64Decode(data); } catch (err) { console.error(err); errors.push(label + " could not be read."); return null; }
  if (!bytes || bytes.length > cfg.maxFile || bytes.length < 8) { errors.push(label + " is empty or larger than the file size limit."); return null; }
  var sniffed = sniffMime_(bytes);
  var expected = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg" }[extOf_(name)];
  if (!sniffed || sniffed !== expected) { errors.push(label + " must be a PDF, JPEG, or PNG whose contents match the file name."); return null; }
  if (spec && spec.image && sniffed === "application/pdf") { errors.push(label + " must be a JPEG or PNG."); return null; }
  return { name: name, mime: sniffed, bytes: bytes };
}

function persist_(value, cfg) {
  var parent = DriveApp.getFolderById(cfg.folderId);
  assertOwnerOnly_(parent, "Drive folder");
  var folder = parent.createFolder(safeName_(value.reference + " - " + value.personal.lastName + ", " + value.personal.firstName + " - " + value.roleLabel));
  try {
    lockDown_(folder);
    try { folder.setShareableByEditors(false); } catch (err) { console.error(err); }
    saveAllFiles_(folder, value);
    saveSignedDocuments_(folder, value);
    value.folderId = folder.getId();
    value.delineationLink = savePrivilegePdf_(folder, value) || "";
    value.temporaryLetterLink = saveTemporaryLetter_(folder, value) || "";
    saveReviewSnapshot_(folder, value);
  } catch (err) {
    try { folder.setTrashed(true); } catch (trashErr) { console.error(trashErr); }
    throw err;
  }
  var received = new Date();
  var receivedIso = received.toISOString();
  var receivedDisplay = Utilities.formatDate(received, ZONE, "yyyy-MM-dd HH:mm:ss z");
  try {
    writeTracker_(cfg, value, receivedIso, receivedDisplay, folder.getUrl());
  } catch (err) {
    if (err && err.clientSafe) throw err;
    console.error(err && err.stack ? err.stack : err);
    var sheetErr = new Error("The folder was saved as " + value.reference + ", but the tracker could not be updated. Email " + ADMIN_EMAIL + " and do not submit again.");
    sheetErr.clientSafe = true;
    sheetErr.referenceNumber = value.reference;
    throw sheetErr;
  }
  var emailSent = false;
  var emailNote = "No";
  try {
    sendNotice_(cfg, value, folder.getUrl(), receivedDisplay);
    emailSent = true;
    emailNote = "Yes " + Utilities.formatDate(new Date(), ZONE, "yyyy-MM-dd HH:mm:ss z");
  } catch (err) {
    console.error(err);
    emailNote = "Failed: " + clip_(err && err.message ? err.message : String(err), 240);
  }
  try { setEmailNote_(cfg, value.reference, emailNote); } catch (err) { console.error(err); }
  try { enqueueChecks_(value.reference); } catch (err) { console.error(err); }
  try { markDraftSubmitted_(cfg, value.clientSubmissionId); } catch (err) { console.error(err); }
  try { scheduleCombinedFile_(value.reference); } catch (err) { console.error(err); }
  return { status: "received", referenceNumber: value.reference, receivedAt: receivedIso, emailSent: emailSent, applicationType: value.applicationType };
}

function saveAllFiles_(folder, value) {
  value.documents.forEach(function (doc) { doc.links = saveFiles_(folder, doc.id, doc.files); });
  value.immunizations.forEach(function (imm) {
    imm.links = saveFiles_(folder, imm.id, imm.files);
  });
  value.questions.forEach(function (question) { question.links = saveFiles_(folder, question.id, question.files); });
  value.references.forEach(function (ref, index) {
    if (ref.letter) ref.letterLink = saveFiles_(folder, "reference-" + (index + 1) + "-letter", [ref.letter])[0] || "";
  });
  if (value.caqh && value.caqh.file) value.caqh.link = saveFiles_(folder, "caqh", [value.caqh.file])[0] || "";
}

function simplePdf_(lines, footer) {
  var wrapped = [];
  (lines || []).forEach(function (line) {
    pdfWrap_(line, 92).forEach(function (part) { wrapped.push(part); });
  });
  if (!wrapped.length) wrapped.push("");
  var perPage = 44;
  var chunks = [];
  for (var start = 0; start < wrapped.length; start += perPage) chunks.push(wrapped.slice(start, start + perPage));
  var fontNum = 3 + chunks.length * 2;
  var contents = chunks.map(function (chunk) {
    var commands = ["BT", "/F1 10 Tf", "14 TL", "54 748 Td"];
    chunk.forEach(function (line, index) {
      if (index) commands.push("T*");
      commands.push("(" + pdfEscape_(line) + ") Tj");
    });
    commands.push("ET");
    commands.push("BT", "/F1 8 Tf", "54 36 Td", "(" + pdfEscape_(footer) + ") Tj", "ET");
    return commands.join("\n");
  });
  var objs = [];
  objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[2] = "<< /Type /Pages /Kids [" + chunks.map(function (_, i) { return (3 + i * 2) + " 0 R"; }).join(" ") + "] /Count " + chunks.length + " >>";
  chunks.forEach(function (_, i) {
    var pageNum = 3 + i * 2;
    objs[pageNum] = "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents " + (pageNum + 1) + " 0 R /Resources << /Font << /F1 " + fontNum + " 0 R >> >> >>";
    objs[pageNum + 1] = "<< /Length " + contents[i].length + " >>\nstream\n" + contents[i] + "\nendstream";
  });
  objs[fontNum] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  var out = "%PDF-1.4\n";
  var xref = [];
  for (var n = 1; n <= fontNum; n++) {
    xref[n] = out.length;
    out += n + " 0 obj\n" + objs[n] + "\nendobj\n";
  }
  var xrefPos = out.length;
  out += "xref\n0 " + (fontNum + 1) + "\n0000000000 65535 f \n";
  for (var i = 1; i <= fontNum; i++) {
    var pos = String(xref[i]);
    out += "0000000000".slice(pos.length) + pos + " 00000 n \n";
  }
  out += "trailer << /Size " + (fontNum + 1) + " /Root 1 0 R >>\nstartxref\n" + xrefPos + "\n%%EOF\n";
  return out;
}

function pdfEscape_(text) {
  return String(text || "").replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)").replace(/\u2013/g, "\\226").replace(/\u2014/g, "\\227");
}

function pdfWrap_(text, width) {
  var words = String(text || "").split(/\s+/);
  var lines = [];
  var line = "";
  words.forEach(function (word) {
    if (!word) return;
    var next = line ? line + " " + word : word;
    if (next.length > width && line) { lines.push(line); line = word; }
    else line = next;
  });
  if (line || !lines.length) lines.push(line);
  return lines;
}

function saveFiles_(folder, id, files) {
  var links = [];
  (files || []).forEach(function (file) {
    if (file.fileId) {
      var existing = DriveApp.getFileById(file.fileId);
      existing.setName(safeName_(id + " - " + file.name));
      existing.moveTo(folder);
      lockDown_(existing);
      links.push(existing.getUrl());
      return;
    }
    var created = folder.createFile(Utilities.newBlob(file.bytes, file.mime, safeName_(id + " - " + file.name)));
    lockDown_(created);
    links.push(created.getUrl());
  });
  return links;
}

function writeTracker_(cfg, value, receivedIso, receivedDisplay, folderUrl) {
  var ss = SpreadsheetApp.openById(cfg.sheetId);
  writeRows_(ensureSheet_(ss, "Applications", APPLICATION_HEADERS), APPLICATION_HEADERS, [applicationRow_(value, receivedIso, receivedDisplay, folderUrl)]);
  if (value.applicationType === "initial" || value.applicationType === "reappointment") {
    writeRows_(ensureSheet_(ss, "Verification Log", VERIFICATION_HEADERS), VERIFICATION_HEADERS, manualRows_(value));
  }
  var expirationSheet = ensureSheet_(ss, "Expirations", EXPIRATION_HEADERS);
  if (value.applicationType === "document_update") updateExpirations_(expirationSheet, value);
  else writeRows_(expirationSheet, EXPIRATION_HEADERS, expirationRows_(value));
  writeRows_(ensureSheet_(ss, "NPDB Query Prep", NPDB_HEADERS), NPDB_HEADERS, [npdbRow_(value, receivedDisplay)]);
  if (value.references.length) writeRows_(ensureSheet_(ss, "References", REFERENCE_HEADERS), REFERENCE_HEADERS, referenceRows_(value));
}

function findSubmission_(cfg, clientId) {
  var id = String(clientId || "").trim();
  if (!id || !cfg || !cfg.sheetId) return null;
  var sheet = SpreadsheetApp.openById(cfg.sheetId).getSheetByName("Applications");
  if (!sheet || sheet.getLastRow() < 2) return null;
  var width = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, width).getValues()[0];
  var idCol = headers.indexOf("Client Submission Id");
  var refCol = headers.indexOf("Reference Number");
  if (idCol < 0 || refCol < 0) return null;
  var typeCol = headers.indexOf("Application Type");
  var isoCol = headers.indexOf("Submitted At ISO");
  var emailCol = headers.indexOf("Notification Email Sent");
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, width).getValues();
  for (var i = values.length - 1; i >= 0; i--) {
    if (String(values[i][idCol]) !== id) continue;
    var emailNote = emailCol >= 0 ? String(values[i][emailCol] || "") : "";
    return {
      status: "received",
      referenceNumber: String(values[i][refCol]),
      receivedAt: isoCol >= 0 ? String(values[i][isoCol] || "") : "",
      emailSent: emailNote.indexOf("Yes") === 0,
      applicationType: typeCol >= 0 ? String(values[i][typeCol] || "") : ""
    };
  }
  return null;
}

function setEmailNote_(cfg, reference, note) {
  var sheet = SpreadsheetApp.openById(cfg.sheetId).getSheetByName("Applications");
  if (!sheet || sheet.getLastRow() < 2) return;
  var width = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, width).getValues()[0];
  var refCol = headers.indexOf("Reference Number");
  var emailCol = headers.indexOf("Notification Email Sent");
  if (refCol < 0 || emailCol < 0) return;
  var refs = sheet.getRange(2, refCol + 1, sheet.getLastRow() - 1, 1).getValues();
  for (var i = refs.length - 1; i >= 0; i--) {
    if (String(refs[i][0]) !== reference) continue;
    sheet.getRange(i + 2, emailCol + 1).setValue(note);
    return;
  }
}

function applicationRow_(value, receivedIso, receivedDisplay, folderUrl) {
  var p = value.personal;
  var row = {};
  row["Reference Number"] = value.reference;
  row["Application Type"] = value.typeLabel;
  row["Submitted At"] = receivedDisplay;
  row["Submitted At ISO"] = receivedIso;
  row["Client Submission Id"] = value.clientSubmissionId;
  row["Role Id"] = value.role;
  row["Role"] = value.roleLabel;
  row["First Name"] = p.firstName;
  row["Middle Name"] = p.middleName;
  row["Last Name"] = p.lastName;
  row["Other Names"] = p.otherNames;
  row.Credentials = p.credentials;
  row.Email = p.email;
  row.Phone = p.phone;
  row["Date of Birth"] = p.dob;
  row.Gender = p.gender;
  row["Mailing Address"] = p.address;
  row.City = p.city;
  row.State = p.state;
  row.ZIP = p.zip;
  row.Practice = p.practice;
  row.NPI = p.npi;
  row.DEA = heldSummary_(value.documents, "dea");
  row["Nevada Pharmacy Registration"] = heldSummary_(value.documents, "nv_pharmacy");
  row["License and Credential Numbers"] = credentialSummary_(value.documents);
  row["Malpractice Carrier"] = p.malpracticeCarrier;
  row["Malpractice Policy Number"] = p.malpracticePolicy;
  row["Malpractice Expiration"] = p.malpracticeExp;
  row["Malpractice Limits"] = p.malpracticePerOccurrence ? "$" + p.malpracticePerOccurrence + " / $" + p.malpracticeAggregate : "";
  row["Employment Gaps"] = p.gaps;
  row["Changes Since Last Appointment"] = value.changesSince;
  row["Current Provider Name"] = value.providerOnFile.name;
  row["Current Provider Email"] = value.providerOnFile.email;
  row["Emergency Contact"] = [p.emergencyName, p.emergencyRelationship, p.emergencyPhone].filter(Boolean).join(", ");
  row.Schools = p.schools.map(function (school) { return school.label + ": " + school.name + " (" + school.year + ")"; }).join("\n");
  row["Privileges Requested"] = privilegeText_(value);
  row["Other Procedures"] = value.otherProcedures;
  row.Immunizations = value.immunizations.map(function (imm) {
    var extra = imm.fluDecline ? " | " + imm.fluDecline.reason + " | " + imm.fluDecline.reasonText + (imm.fluDecline.questionsForSummit ? " | Questions: " + imm.fluDecline.questionsForSummit : "") : "";
    if (imm.id === "tb") extra += (imm.testType ? " | " + imm.testType : "") + (imm.result ? " | " + imm.result : "") + (imm.reviewNeeded ? " | Review needed" : "");
    return imm.label + " | " + imm.choice + (imm.date ? " | " + imm.date : "") + extra;
  }).join("\n");
  row.Documents = value.documents.map(function (doc) { return doc.label + (doc.expires ? " expires " + doc.expires : "") + (doc.held === "no" ? " | not held" : ""); }).join("\n");
  row.References = value.references.map(function (ref) {
    return [ref.name, ref.credentials, ref.specialty, ref.organization, ref.relationship, ref.yearsKnown, ref.phone, ref.email, ref.bestTime].filter(Boolean).join(" | ");
  }).join("\n");
  row["Annual TB Testing Policy"] = value.immunizations.some(function (imm) { return imm.id === "tb"; }) ? SUMMIT_CONFIG.tbForm.waiver : "";
  row["Health Questionnaire"] = value.questions.map(function (q) { return q.answer + " — " + q.text + (q.explanation ? " " + q.explanation : ""); }).join("\n");
  row["CAQH Number"] = value.caqh ? value.caqh.number : "";
  row["CAQH Re-attestation Date"] = value.caqh ? value.caqh.attestDate : "";
  row["CAQH Signature"] = value.caqh ? value.caqh.signedBy : "";
  row["CAQH Signed At"] = value.caqh ? value.caqh.signedAt : "";
  row["Privacy Notice Accepted At"] = value.privacyAcceptedAt;
  row["ESIGN Consent Accepted At"] = (value.signatures.esign && value.signatures.esign.signedAt) || (value.signatures.resignation && value.signatures.resignation.signedAt) || "";
  row["Signature Log"] = signatureLog_(value);
  row["Drive Folder URL"] = folderUrl;
  row["Drive Folder Id"] = value.folderId || "";
  row["Notification Email Sent"] = "No";
  row["Privilege Review Status"] = value.privilegeReviewStatus || "";
  row["Medical Director Decision Date"] = "";
  row["Governing Body Decision Date"] = "";
  row["Privileges Approved"] = "";
  row["Privileges Denied"] = "";
  row["Delineation PDF"] = value.delineationLink || "";
  row["Temporary Privileges Letter"] = value.temporaryLetterLink || (value.applicationType === "initial" ? "" : "Not applicable");
  row["Appointment Letter"] = (value.applicationType === "initial" || value.applicationType === "reappointment") ? "Not started" : "Not applicable";
  row["Combined Credentialing File"] = "";
  row["NPI Name Check"] = value.npiNameCheck || "";
  row["Signed Documents"] = value.signedDocumentLinks || "";
  row["Client IP"] = "unavailable";
  row["Check Payload"] = JSON.stringify(checkPayload_(value));
  row.Status = "Received";
  return row;
}

function manualRows_(value) {
  var name = value.personal.lastName + ", " + value.personal.firstName;
  var rows = MANUAL_CHECKS.map(function (check) {
    return {
      "Reference Number": value.reference, "Applicant Name": name, "Role": value.roleLabel, "Check": check,
      "Applies": appliesManual_(check, value), "Date Checked": "", "Checked By": "", "Result": "", "Details": check === "Malpractice and claims history" ? malpracticeLimitFlag_(value.personal.malpracticePerOccurrence, value.personal.malpracticeAggregate) : "", "Source URL": "", "Notes": "Pending"
    };
  });
  value.immunizations.forEach(function (imm) {
    if (imm.id !== "tb" || !imm.reviewNeeded) return;
    rows.push({
      "Reference Number": value.reference, "Applicant Name": name, "Role": value.roleLabel, "Check": "TB screening",
      "Applies": "Yes", "Date Checked": "", "Checked By": "", "Result": "Review needed",
      "Details": SUMMIT_CONFIG.tbForm.yesNotice, "Source URL": "", "Notes": "Review needed"
    });
  });
  if (value.applicationType === "initial") {
    rows.push({
      "Reference Number": value.reference, "Applicant Name": name, "Role": value.roleLabel, "Check": "Health clearance",
      "Applies": "Yes", "Date Checked": "", "Checked By": "", "Result": "Pending verification",
      "Details": "Physical examination or health care provider certification.", "Source URL": "", "Notes": "Pending verification"
    });
  }
  value.references.forEach(function (ref, index) {
    rows.push({
      "Reference Number": value.reference, "Applicant Name": name, "Role": value.roleLabel,
      "Check": "Reference " + (index + 1) + ": " + ref.name,
      "Applies": "Yes", "Date Checked": "", "Checked By": "", "Result": "Pending verification",
      "Details": [ref.credentials, ref.specialty, ref.organization, ref.phone, ref.email].filter(Boolean).join("; "),
      "Source URL": "", "Notes": "Pending verification"
    });
  });
  return rows;
}

function referenceRows_(value) {
  var name = value.personal.lastName + ", " + value.personal.firstName;
  return value.references.map(function (ref, index) {
    return {
      "Reference Number": value.reference, "Applicant Name": name, "Applicant Email": value.personal.email,
      "Reference": String(index + 1), "Full Name": ref.name, "Title or Credentials": ref.credentials,
      "Specialty": ref.specialty, "Organization": ref.organization, "Relationship to Applicant": ref.relationship,
      "Years Known": ref.yearsKnown, "Phone": ref.phone, "Email": ref.email,
      "Best Time to Contact": ref.bestTime, "Letter on File": ref.letter ? "Yes" : "No"
    };
  });
}

function expirationRows_(value) {
  var rows = [];
  var name = value.personal.lastName + ", " + value.personal.firstName;
  function add(item, date, notes) {
    if (!date) return;
    rows.push({ "Reference Number": value.reference, "Applicant Name": name, "Email": value.personal.email, "Item": item, "Expiration or Due Date": asDate_(date), "Status": "On file", "Notes": notes || "" });
  }
  value.documents.forEach(function (doc) { if (doc.held !== "no") add(doc.label, doc.expires, doc.number ? "Number " + doc.number : ""); });
  if (value.personal.malpracticeExp) add("Malpractice policy", value.personal.malpracticeExp, value.personal.malpracticeCarrier);
  value.immunizations.forEach(function (imm) {
    if (imm.id === "tb" && imm.choice === "test" && imm.date) add("Annual TB screening due", addMonthsIso_(imm.date, 12), "Initial TB test " + imm.date);
    if (imm.id === "tb" && imm.choice !== "test" && imm.formDate) add("Annual TB screening due", addMonthsIso_(imm.formDate, 12), imm.reviewNeeded ? "Review needed" : "Questionnaire " + imm.formDate);
    if (imm.id === "flu") {
      var season = fluSeasonInfo_(Utilities.formatDate(new Date(), ZONE, "yyyy-MM-dd"));
      if (imm.choice === "upload" && imm.date) add("Influenza due", season.vaccineDue, "Given " + imm.date);
      if (imm.choice === "decline") add("Influenza declination due", season.declinationDue, "Declination for the current season only");
    }
  });
  return rows;
}

function updateExpirations_(sheet, value) {
  var width = Math.max(sheet.getLastColumn(), EXPIRATION_HEADERS.length);
  var all = sheet.getLastRow() ? sheet.getRange(1, 1, sheet.getLastRow(), width).getValues() : [EXPIRATION_HEADERS];
  var header = all[0];
  var emailCol = header.indexOf("Email");
  var itemCol = header.indexOf("Item");
  var dateCol = header.indexOf("Expiration or Due Date");
  var statusCol = header.indexOf("Status");
  var notesCol = header.indexOf("Notes");
  value.documents.forEach(function (doc) {
    if (!doc.expires) return;
    var found = -1;
    for (var i = 1; i < all.length; i++) {
      if (String(all[i][emailCol]).toLowerCase() === value.personal.email && String(all[i][itemCol]) === doc.label) found = i;
    }
    if (found > 0) {
      if (dateCol >= 0) sheet.getRange(found + 1, dateCol + 1).setValue(asDate_(doc.expires));
      if (statusCol >= 0) sheet.getRange(found + 1, statusCol + 1).setValue("Renewed");
      if (notesCol >= 0) sheet.getRange(found + 1, notesCol + 1).setValue("Updated by " + value.reference);
      var reminderCol = header.indexOf("Last Reminder Sent");
      if (reminderCol >= 0) sheet.getRange(found + 1, reminderCol + 1).setValue("");
    } else {
      writeRows_(sheet, EXPIRATION_HEADERS, [{
        "Reference Number": value.reference, "Applicant Name": value.personal.lastName + ", " + value.personal.firstName,
        "Email": value.personal.email, "Item": doc.label, "Expiration or Due Date": asDate_(doc.expires), "Status": "Renewed", "Notes": "New from " + value.reference, "Last Reminder Sent": ""
      }]);
    }
  });
}

function npdbRow_(value, receivedDisplay) {
  var p = value.personal;
  var gender = { Female: "F", Male: "M" }[p.gender] || (p.gender ? "U" : "");
  return {
    "Reference Number": value.reference, "Applicant Name": p.lastName + ", " + p.firstName, "Role": value.roleLabel,
    "Prepared At": receivedDisplay, "First Name": p.firstName, "Middle Name": p.middleName, "Last Name": p.lastName,
    "Other Names": p.otherNames, "Gender": gender, "Date of Birth": p.dob, "NPI": p.npi, "Specialty": value.roleLabel,
    "Address": p.address, "City": p.city, "State": p.state, "ZIP": p.zip,
    "Licenses": credentialSummary_(value.documents), "DEA": heldSummary_(value.documents, "dea"),
    "Schools": p.schools.map(function (school) { return school.label + ": " + school.name + " " + school.year; }).join("; "),
    "Email": p.email, "Phone": p.phone,
    "Notes": "Copy into an NPDB one-time query. This application does not call NPDB."
  };
}

function sendNotice_(cfg, value, folderUrl, receivedDisplay) {
  var prep = npdbRow_(value, receivedDisplay);
  var lines = [
    "A credentialing application was submitted.",
    "Reference: " + value.reference,
    "Type: " + value.typeLabel,
    "Applicant: " + value.personal.lastName + ", " + value.personal.firstName + ", " + value.personal.credentials,
    "Role: " + value.roleLabel,
    "Email: " + value.personal.email,
    "Folder: " + folderUrl,
    "",
    "NPDB Query Prep (not submitted to NPDB):",
    "Name: " + prep["First Name"] + " " + prep["Middle Name"] + " " + prep["Last Name"],
    "Other names: " + prep["Other Names"],
    "Gender code: " + prep.Gender,
    "DOB: " + prep["Date of Birth"],
    "NPI: " + prep.NPI,
    "Specialty: " + prep.Specialty,
    "Address: " + [prep.Address, prep.City, prep.State, prep.ZIP].filter(Boolean).join(", "),
    "Licenses: " + prep.Licenses,
    "DEA: " + prep.DEA,
    "Schools: " + prep.Schools
  ];
  value.immunizations.forEach(function (imm) {
    if (imm.id !== "flu" || imm.choice !== "decline" || !imm.fluDecline) return;
    lines.push("", "Influenza declination: " + imm.fluDecline.reason + " — " + imm.fluDecline.reasonText);
    lines.push("Questions for Summit: " + (imm.fluDecline.questionsForSummit || "(none)"));
  });
  value.immunizations.forEach(function (imm) {
    if (imm.id === "tb" && imm.reviewNeeded) lines.push("", "Review needed: " + SUMMIT_CONFIG.tbForm.yesNotice);
    if (imm.id === "tb") lines.push("", SUMMIT_CONFIG.tbForm.waiver);
  });
  MailApp.sendEmail({ to: cfg.notify, subject: oneLine_(value.reference + " " + value.typeLabel + " — " + value.personal.lastName), body: lines.join("\n"), replyTo: value.personal.email });
}

function enqueueChecks_(reference) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var props = PropertiesService.getScriptProperties();
    var queue = [];
    try { queue = JSON.parse(props.getProperty("CHECK_QUEUE") || "[]"); } catch (err) { console.error(err); queue = []; }
    queue.push(reference);
    props.setProperty("CHECK_QUEUE", JSON.stringify(queue.slice(-100)));
    var exists = ScriptApp.getProjectTriggers().some(function (trigger) { return trigger.getHandlerFunction() === "runQueuedChecks"; });
    if (!exists) ScriptApp.newTrigger("runQueuedChecks").timeBased().after(60 * 1000).create();
  } finally { lock.releaseLock(); }
}

function runQueuedChecks() {
  var props = PropertiesService.getScriptProperties();
  var queue = [];
  try { queue = JSON.parse(props.getProperty("CHECK_QUEUE") || "[]"); } catch (err) { console.error(err); }
  props.deleteProperty("CHECK_QUEUE");
  queue.forEach(function (reference) {
    try { runChecksForReference_(reference); } catch (err) { console.error(err); }
  });
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    if (trigger.getHandlerFunction() === "runQueuedChecks") ScriptApp.deleteTrigger(trigger);
  });
}

function refreshLeieMonthly() { fetchLeie_(true); }
function rescreenActiveMonthly() {
  rescreenActiveMonthly.seen = {};
  var cfg = readConfig_();
  if (cfg.error) return;
  var ss = SpreadsheetApp.openById(cfg.sheetId);
  var sheet = ss.getSheetByName("Applications");
  if (!sheet || sheet.getLastRow() < 2) return;
  var values = sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getValues();
  var header = values[0];
  var statusCol = header.indexOf("Status");
  var refCol = header.indexOf("Reference Number");
  for (var i = 1; i < values.length; i++) {
    var status = String(values[i][statusCol] || "");
    if (!rescreenStatusOk_(status)) continue;
    var emailCol = header.indexOf("Email");
    var npiCol = header.indexOf("NPI");
    var seen = arguments[0] && arguments[0].seen;
    var key = rescreenKey_(emailCol >= 0 ? values[i][emailCol] : "", npiCol >= 0 ? values[i][npiCol] : "");
    if (rescreenActiveMonthly.seen[key]) continue;
    rescreenActiveMonthly.seen[key] = true;
    try { runChecksForReference_(String(values[i][refCol]), ["OIG LEIE", "SAM"]); } catch (err) { console.error(err); }
    try { setApplicationCells_(cfg, String(values[i][refCol]), { "Last exclusion screen": Utilities.formatDate(new Date(), ZONE, "yyyy-MM-dd") }); } catch (err) { console.error(err); }
  }
}

function runChecksForReference_(reference, only) {
  var cfg = readConfig_();
  if (cfg.error) return;
  var ss = SpreadsheetApp.openById(cfg.sheetId);
  var sheet = ss.getSheetByName("Applications");
  var values = sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getValues();
  var header = values[0];
  var refCol = header.indexOf("Reference Number");
  var payloadCol = header.indexOf("Check Payload");
  var nameCol = header.indexOf("Applicant Name");
  if (nameCol < 0) nameCol = header.indexOf("Last Name");
  var folderCol = header.indexOf("Drive Folder URL");
  var payload = null;
  var applicantName = "";
  var role = "";
  var folderUrl = "";
  for (var i = 1; i < values.length; i++) {
    if (String(values[i][refCol]) !== reference) continue;
    payload = JSON.parse(values[i][payloadCol] || "{}");
    applicantName = payload.lastName + ", " + payload.firstName;
    role = payload.roleLabel;
    if (folderCol >= 0) folderUrl = String(values[i][folderCol] || "");
  }
  if (!payload) return;
  var csv = (!only || only.indexOf("OIG LEIE") !== -1) ? fetchLeie_(false) : { text: "", fetchedAt: "" };
  var checkedAt = Utilities.formatDate(new Date(), ZONE, "yyyy-MM-dd HH:mm:ss z");
  var rows = [];
  function push(check, interpreted) {
    if (only && only.indexOf(check) === -1) return;
    rows.push({
      "Reference Number": reference, "Applicant Name": applicantName, "Role": role, "Check": check, "Applies": "Yes",
      "Date Checked": checkedAt, "Checked By": PSV_CHECKER,
      "Result": interpreted.result, "Details": stripSecrets_(interpreted.details, cfg.samKey),
      "Source URL": stripSecrets_(interpreted.sourceUrl, cfg.samKey), "Notes": "", "Report Link": ""
    });
  }
  if (!only || only.indexOf("NPI") !== -1) push("NPI registry", payload.npi ? fetchNpi_(payload) : { result: "Manual check needed", details: "No NPI on the application.", sourceUrl: NPI_API });
  if (!only || only.indexOf("OIG LEIE") !== -1) push("OIG exclusion list", csv.error ? csv : matchLeie_(payload, csv.text, csv.fetchedAt));
  if (!only || only.indexOf("SAM") !== -1) push("SAM.gov exclusions", fetchSam_(payload, cfg.samKey));
  if (!only) push("NPDB", { result: "Manual check needed", details: "This portal does not submit an NPDB query. For an initial appointment or reappointment, run the query outside this portal, save the response PDF in the applicant folder, and put that file link in Report Link before Medical Director review.", sourceUrl: "https://www.npdb.hrsa.gov/" });
  var reportLink = savePsvPdf_(reference, payload, rows, folderUrl, !!only);
  rows.forEach(function (row) {
    row["Report Link"] = reportLink;
    if (!reportLink) row.Notes = "Primary source verification PDF was not saved.";
  });
  if (rows.length) writeRows_(ensureSheet_(ss, "Verification Log", VERIFICATION_HEADERS), VERIFICATION_HEADERS, rows);
}

function fetchNpi_(payload) {
  var url = NPI_API + encodeURIComponent(payload.npi);
  var fetched = fetchNpiRecord_(payload.npi);
  if (fetched.outage) return { result: "Error", details: "NPI name check pending - registry unavailable", sourceUrl: url };
  return interpretNpi_(payload, fetched.record, url);
}

function interpretNpi_(payload, body, url) {
  url = url || (NPI_API + payload.npi);
  var judged = judgeNpiRecord_(body, payload.firstName, payload.lastName);
  if (judged.outage) return { result: "Error", details: "NPI name check pending - registry unavailable", sourceUrl: url };
  if (judged.error) return { result: "Discrepancy", details: judged.error, sourceUrl: url };
  var record = body.results[0];
  var basic = record.basic || {};
  var taxonomy = "";
  (record.taxonomies || []).forEach(function (item) { if (!taxonomy || item.primary) taxonomy = item.desc || taxonomy; });
  var nv = (record.addresses || []).some(function (address) { return String(address.state || "").toUpperCase() === "NV"; });
  var details = "NPI registry name matches the application. Credential: " + (basic.credential || "not listed") + ". Taxonomy: " + (taxonomy || "not listed") + ". Status: " + (basic.status || "unknown") + ". Nevada practice location: " + (nv ? "yes" : "no") + ".";
  if (String(basic.status || "") !== "A" || !nv) return { result: "Discrepancy", details: details, sourceUrl: url };
  return { result: "Verified", details: details, sourceUrl: url };
}

function fetchLeie_(force) {
  var props = PropertiesService.getScriptProperties();
  var folderId = props.getProperty("DRIVE_PARENT_FOLDER_ID");
  var fileId = props.getProperty("LEIE_FILE_ID");
  var fetchedAt = props.getProperty("LEIE_FETCHED_AT") || "";
  var stale = !fetchedAt || (Date.now() - Date.parse(fetchedAt)) > 30 * 24 * 60 * 60 * 1000;
  if (!force && fileId && !stale) {
    try { return { text: DriveApp.getFileById(fileId).getBlob().getDataAsString(), fetchedAt: fetchedAt }; } catch (err) { console.error(err); }
  }
  try {
    var response = UrlFetchApp.fetch(LEIE_URL, { muteHttpExceptions: true });
    if (response.getResponseCode() !== 200) return { error: true, result: "Error", details: "LEIE download returned " + response.getResponseCode(), sourceUrl: LEIE_URL, fetchedAt: fetchedAt };
    var text = response.getContentText();
    var folder = DriveApp.getFolderById(folderId);
    var file = folder.createFile(Utilities.newBlob(text, "text/csv", "LEIE-UPDATED.csv"));
    lockDown_(file);
    props.setProperty("LEIE_FILE_ID", file.getId());
    fetchedAt = new Date().toISOString();
    props.setProperty("LEIE_FETCHED_AT", fetchedAt);
    return { text: text, fetchedAt: fetchedAt };
  } catch (err) {
    console.error(err);
    return { error: true, result: "Error", details: "LEIE could not be downloaded.", sourceUrl: LEIE_URL, fetchedAt: fetchedAt };
  }
}

function matchLeie_(payload, csv, fetchedAt) {
  var rows = parseCsv_(csv || "");
  if (rows.length < 2) return { result: "Error", details: "The LEIE file was empty.", sourceUrl: LEIE_URL };
  var header = rows[0].map(function (cell) { return String(cell || "").toUpperCase(); });
  var lastCol = header.indexOf("LASTNAME");
  var firstCol = header.indexOf("FIRSTNAME");
  var npiCol = header.indexOf("NPI");
  if (lastCol < 0 || firstCol < 0) return { result: "Error", details: "The LEIE file did not contain name columns.", sourceUrl: LEIE_URL };
  var hits = 0;
  for (var i = 1; i < rows.length; i++) {
    if (norm_(rows[i][lastCol]) !== norm_(payload.lastName) || norm_(rows[i][firstCol]) !== norm_(payload.firstName)) continue;
    var rowNpi = npiCol >= 0 ? String(rows[i][npiCol] || "").replace(/\D/g, "") : "";
    if (payload.npi && rowNpi && rowNpi !== payload.npi) continue;
    hits++;
  }
  var when = fetchedAt || "unknown date";
  if (hits) return { result: "Possible match, review", details: "Matched fields: last name, first name" + (payload.npi ? ", NPI" : "") + ". LEIE file date " + when + ". " + hits + " row(s).", sourceUrl: LEIE_URL };
  return { result: "No match", details: "no match on last name, first name, NPI. LEIE file date " + when + ".", sourceUrl: LEIE_URL };
}

function fetchSam_(payload, apiKey) {
  var source = SAM_URL + "?classification=Individual&exclusionName=" + encodeURIComponent(payload.firstName + " " + payload.lastName);
  if (!apiKey) return { result: "Manual check needed", details: "Query terms: classification=Individual; exclusionName=" + payload.firstName + " " + payload.lastName + ". Records returned: not queried. The exclusions key is not configured.", sourceUrl: SAM_URL };
  try {
    var response = UrlFetchApp.fetch(source + "&api_key=" + encodeURIComponent(apiKey), { muteHttpExceptions: true });
    if (response.getResponseCode() !== 200) return { result: "Error", details: "SAM returned " + response.getResponseCode(), sourceUrl: source };
    return interpretSam_(JSON.parse(response.getContentText()), source, payload);
  } catch (err) {
    console.error(err);
    return { result: "Error", details: "SAM could not be reached.", sourceUrl: source };
  }
}

function interpretSam_(body, sourceUrl, payload) {
  var total = body && (body.totalRecords || (body.results && body.results.length) || 0);
  var who = payload ? (payload.firstName + " " + payload.lastName) : "";
  var details = "Query terms: classification=Individual; exclusionName=" + who + ". Records returned: " + total + ".";
  if (!total) return { result: "No match", details: details, sourceUrl: sourceUrl };
  return { result: "Possible match, review", details: details, sourceUrl: sourceUrl };
}

function stripSecrets_(text, apiKey) {
  var out = String(text || "").replace(/([?&])api_key=[^&\s]*/gi, "$1");
  if (apiKey && String(apiKey).length > 4) out = out.split(String(apiKey)).join("");
  return out;
}

function buildPsvLines_(reference, payload, rows, rescreen) {
  var lines = [rescreen ? "Primary Source Verification Rescreen" : "Primary Source Verification", ""];
  lines.push("Applicant: " + (payload.lastName || "") + ", " + (payload.firstName || ""));
  lines.push("Role: " + (payload.roleLabel || ""));
  lines.push("NPI: " + (payload.npi || ""));
  lines.push("Reference: " + reference);
  lines.push("");
  (rows || []).forEach(function (row) {
    lines.push(row.Check);
    lines.push("Date and time checked: " + row["Date Checked"]);
    lines.push("Checked by: " + PSV_CHECKER);
    lines.push("Result: " + (row.Check === "NPDB" ? "Manual query required, not automated" : row.Result));
    lines.push("Details: " + stripSecrets_(row.Details));
    lines.push("Source URL: " + stripSecrets_(row["Source URL"]));
    lines.push("");
  });
  return lines;
}

function savePsvPdf_(reference, payload, rows, folderUrl, rescreen) {
  try {
    var folder = applicantFolder_(folderUrl, reference);
    if (!folder) return "";
    var day = Utilities.formatDate(new Date(), ZONE, "yyyy-MM-dd");
    var title = reference + " - Primary Source Verification" + (rescreen ? " Rescreen" : "") + " - " + day + ".pdf";
    var blob = Utilities.newBlob(simplePdf_(buildPsvLines_(reference, payload, rows, rescreen), PSV_FOOTER), "application/pdf", safeName_(title));
    var created = folder.createFile(blob);
    lockDown_(created);
    try { scheduleCombinedFile_(reference); } catch (scheduleErr) { console.error(scheduleErr); }
    return created.getUrl();
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
    return "";
  }
}

function applicantFolder_(folderUrl, reference) {
  var match = String(folderUrl || "").match(/folders\/([a-zA-Z0-9_-]+)/);
  if (match) {
    try { return DriveApp.getFolderById(match[1]); } catch (err) { console.error(err); }
  }
  var parentId = PropertiesService.getScriptProperties().getProperty("DRIVE_PARENT_FOLDER_ID");
  if (!parentId || !reference) return null;
  var folders = DriveApp.getFolderById(parentId).getFolders();
  while (folders.hasNext()) {
    var folder = folders.next();
    if (folder.getName().indexOf(reference) === 0) return folder;
  }
  return null;
}

function buildTracker_(ss) {
  var first = ss.getSheets()[0];
  first.setName("Applications");
  writeHeaders_(first, APPLICATION_HEADERS);
  writeHeaders_(ss.insertSheet("Verification Log"), VERIFICATION_HEADERS);
  var expirations = ss.insertSheet("Expirations");
  writeHeaders_(expirations, EXPIRATION_HEADERS);
  writeHeaders_(ss.insertSheet("NPDB Query Prep"), NPDB_HEADERS);
  dropdown_(ss.getSheetByName("Applications"), "Status", ["Received", "In review", "Active", "Inactive", "Denied"]);
  dropdown_(ss.getSheetByName("Verification Log"), "Result", ["Verified", "Discrepancy", "Possible match, review", "No match", "Error", "Manual check needed", "Review needed", "Pending verification"]);
  writeHeaders_(ss.insertSheet("References"), REFERENCE_HEADERS);
  dropdown_(expirations, "Status", ["On file", "Renewed", "Expired", "Due"]);
  colorExpirations_(expirations);
}

function colorExpirations_(sheet) {
  var range = sheet.getRange("A2:G500");
  var date = "$E2";
  var status = "$F2";
  function rule(formula, color) {
    return SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(formula).setBackground(color).setRanges([range]).build();
  }
  sheet.setConditionalFormatRules([
    rule('=AND(' + status + '<>"Renewed",' + date + '<>"",' + date + '<TODAY())', "#f4c7c3"),
    rule('=AND(' + status + '<>"Renewed",' + date + '<>"",' + date + '>=TODAY(),' + date + '<=TODAY()+30)', "#fce5cd"),
    rule('=AND(' + status + '<>"Renewed",' + date + '<>"",' + date + '>TODAY()+30,' + date + '<=TODAY()+60)', "#fff2cc"),
    rule('=AND(' + status + '<>"Renewed",' + date + '<>"",' + date + '>TODAY()+60,' + date + '<=TODAY()+90)', "#fff8e1")
  ]);
}

function dropdown_(sheet, header, values) {
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var col = headers.indexOf(header);
  if (col < 0) return;
  var rule = SpreadsheetApp.newDataValidation().requireValueInList(values, true).setAllowInvalid(true).build();
  sheet.getRange(2, col + 1, 499, 1).setDataValidation(rule);
}

function weekOfMonday_(todayIso) {
  var parts = String(todayIso || "").split("-");
  if (parts.length !== 3) return todayIso;
  var date = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
  var day = date.getUTCDay();
  var delta = day === 0 ? -6 : 1 - day;
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

function daysUntil_(dueIso, todayIso) {
  if (!isoDateOk_(dueIso) || !isoDateOk_(todayIso)) return null;
  var due = Date.parse(dueIso + "T00:00:00Z");
  var today = Date.parse(todayIso + "T00:00:00Z");
  return Math.round((due - today) / 86400000);
}

function reminderMilestone_(days) {
  if (days === null || days === undefined || days > 90) return "";
  if (days <= 0) return "expired";
  if (days <= 30) return "30";
  if (days <= 60) return "60";
  return "90";
}

function digestGroup_(days) {
  if (days === null || days === undefined || days > 90) return "";
  if (days <= 0) return "Expired";
  if (days <= 30) return "30 days or less";
  if (days <= 60) return "31 to 60 days";
  return "61 to 90 days";
}

function reminderAlreadySent_(last, milestone) {
  var text = String(last || "").trim();
  return text === milestone || text.indexOf(milestone + " ") === 0;
}

function portalUpdateUrl_(reference) {
  var base = String(PORTAL_URL || "").replace(/\/$/, "");
  var url = base + "/?applicationType=document_update";
  var ref = String(reference || "");
  if (/^[A-Za-z]{2,4}-\d{8}-[A-Za-z0-9]+$/.test(ref)) url += "&reference=" + encodeURIComponent(ref);
  return url;
}

function providerReminderBody_(item, due, expired, url) {
  return [
    "Hello,",
    "",
    "Your " + item + " " + (expired ? "expired on" : "expires on") + " " + due + ".",
    "",
    "Please upload your renewed document through the Summit Surgical Center credentialing portal.",
    url,
    "",
    "If you have a question, email admin@summitsurgicalnv.com.",
    "",
    "Summit Surgical Center Credentialing"
  ].join("\n");
}

function isoFromCell_(value) {
  if (Object.prototype.toString.call(value) === "[object Date]" && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, ZONE, "yyyy-MM-dd");
  }
  var text = String(value || "").slice(0, 10);
  return isoDateOk_(text) ? text : "";
}

function sendExpirationReminders() {
  var lock = LockService.getScriptLock();
  try { lock.waitLock(20000); } catch (err) { console.error(err); return; }
  try { sendExpirationRemindersLocked_(); } finally { try { lock.releaseLock(); } catch (releaseErr) { console.error(releaseErr); } }
}

function sendExpirationRemindersLocked_() {
  var cfg = readConfig_();
  if (cfg.error) { console.error(cfg.error.message); return; }
  var dry = String(PropertiesService.getScriptProperties().getProperty("DRY_RUN") || "").trim() === "true";
  var ss = SpreadsheetApp.openById(cfg.sheetId);
  var applications = ss.getSheetByName("Applications");
  var expirations = ensureSheet_(ss, "Expirations", EXPIRATION_HEADERS);
  var people = applicationIndex_(applications);
  var today = cfg.today;
  var tracker = "https://docs.google.com/spreadsheets/d/" + cfg.sheetId;
  var groups = { "Expired": [], "30 days or less": [], "31 to 60 days": [], "61 to 90 days": [] };
  var reminders = [];
  var width = Math.max(expirations.getLastColumn(), EXPIRATION_HEADERS.length);
  var values = expirations.getLastRow() ? expirations.getRange(1, 1, expirations.getLastRow(), width).getValues() : [EXPIRATION_HEADERS];
  var header = values[0];
  var col = {};
  header.forEach(function (name, index) { if (name) col[String(name)] = index; });
  for (var i = 1; i < values.length; i++) {
    var status = String(values[i][col.Status] || "");
    if (status === "Renewed" || status === "Inactive") continue;
    var reference = String(values[i][col["Reference Number"]] || "");
    var email = String(values[i][col.Email] || "").trim();
    var referenced = people.byReference[reference] || {};
    var latest = email ? (people.byEmail[email.toLowerCase()] || {}) : {};
    if (referenced.resigned || latest.resigned || referenced.inactive || latest.inactive) continue;
    var due = isoFromCell_(values[i][col["Expiration or Due Date"]]);
    var days = daysUntil_(due, today);
    var group = digestGroup_(days);
    if (!group) continue;
    var item = String(values[i][col.Item] || "");
    var name = String(values[i][col["Applicant Name"]] || referenced.name || latest.name || "");
    var role = referenced.role || latest.role || "Role not on file";
    var daysText = days < 0 ? (Math.abs(days) + " days past the due date") : (days + " days left");
    groups[group].push(name + ", " + role + ", " + item + ", " + due + ", " + daysText + ", " + tracker);
    var milestone = reminderMilestone_(days);
    var last = col["Last Reminder Sent"] >= 0 ? values[i][col["Last Reminder Sent"]] : "";
    if (milestone && emailOk_(email) && !reminderAlreadySent_(last, milestone)) {
      reminders.push({ row: i + 1, email: email, item: item, due: due, expired: days <= 0, milestone: milestone, reference: reference });
    }
  }
  var week = weekOfMonday_(today);
  var subject = "Summit credentialing expirations - week of " + week;
  var lines = ["Summit credentialing expirations for the week of " + week + ".", ""];
  var any = false;
  ["Expired", "30 days or less", "31 to 60 days", "61 to 90 days"].forEach(function (title) {
    lines.push(title);
    if (!groups[title].length) lines.push("None");
    else { any = true; groups[title].forEach(function (line) { lines.push(line); }); }
    lines.push("");
  });
  if (!any) lines = ["No items expiring in the next 90 days", "", "Tracker: " + tracker];
  else lines.push("Tracker: " + tracker);
  var adminBody = lines.join("\n");
  if (dry) console.log("DRY_RUN admin " + subject + "\n" + adminBody);
  else MailApp.sendEmail({ to: cfg.notify, subject: subject, body: adminBody, name: "Summit Surgical Center Credentialing", replyTo: cfg.notify });
  reminders.forEach(function (item) {
    var body = providerReminderBody_(item.item, item.due, item.expired, portalUpdateUrl_(item.reference));
    var providerSubject = "Summit Surgical Center credentialing document reminder";
    if (dry) {
      console.log("DRY_RUN provider " + item.email + " " + item.milestone + "\n" + body);
      return;
    }
    MailApp.sendEmail({ to: item.email, subject: providerSubject, body: body, name: "Summit Surgical Center Credentialing", replyTo: cfg.notify });
    if (col["Last Reminder Sent"] >= 0) expirations.getRange(item.row, col["Last Reminder Sent"] + 1).setValue(item.milestone + " " + today);
  });
}

function applicationIndex_(sheet) {
  var byReference = {};
  var byEmail = {};
  if (!sheet || sheet.getLastRow() < 2) return { byReference: byReference, byEmail: byEmail };
  var values = sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getValues();
  var header = values[0];
  var refCol = header.indexOf("Reference Number");
  var emailCol = header.indexOf("Email");
  var roleCol = header.indexOf("Role");
  var typeCol = header.indexOf("Application Type");
  var statusCol = header.indexOf("Status");
  var nameCol = header.indexOf("Applicant Name");
  for (var i = 1; i < values.length; i++) {
    var type = String(typeCol >= 0 ? values[i][typeCol] : "");
    var status = String(statusCol >= 0 ? values[i][statusCol] : "");
    var record = {
      role: roleCol >= 0 ? String(values[i][roleCol] || "") : "",
      name: nameCol >= 0 ? String(values[i][nameCol] || "") : "",
      resigned: /resignation/i.test(type),
      inactive: status === "Inactive"
    };
    if (refCol >= 0) byReference[String(values[i][refCol] || "")] = record;
    var emailKey = emailCol >= 0 ? String(values[i][emailCol] || "").trim().toLowerCase() : "";
    if (emailKey) byEmail[emailKey] = record;
  }
  return { byReference: byReference, byEmail: byEmail };
}

function installTriggers() {
  var have = {};
  ScriptApp.getProjectTriggers().forEach(function (trigger) { have[trigger.getHandlerFunction()] = true; });
  if (!have.refreshLeieMonthly) ScriptApp.newTrigger("refreshLeieMonthly").timeBased().onMonthDay(2).atHour(5).create();
  if (!have.rescreenActiveMonthly) ScriptApp.newTrigger("rescreenActiveMonthly").timeBased().onMonthDay(2).atHour(6).create();
  if (!have.sendExpirationReminders) ScriptApp.newTrigger("sendExpirationReminders").timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(7).create();
  if (!have.purgeOldDrafts) ScriptApp.newTrigger("purgeOldDrafts").timeBased().everyDays(1).atHour(3).create();
}

function writeHeaders_(sheet, headers) {
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight("bold");
  sheet.setFrozenRows(1);
  sheet.setFrozenColumns(1);
}

function ensureSheet_(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  if (sheet.getLastRow() === 0) { writeHeaders_(sheet, headers); return sheet; }
  var width = Math.max(sheet.getLastColumn(), 1);
  var existing = sheet.getRange(1, 1, 1, width).getValues()[0];
  var have = {};
  existing.forEach(function (header) { if (header) have[String(header)] = true; });
  headers.forEach(function (header) {
    if (have[header]) return;
    existing.push(header);
    sheet.getRange(1, existing.length).setValue(header).setFontWeight("bold");
    have[header] = true;
  });
  return sheet;
}

function writeRows_(sheet, headers, objects) {
  if (!objects.length) return;
  var width = Math.max(sheet.getLastColumn(), headers.length);
  var existing = sheet.getRange(1, 1, 1, width).getValues()[0];
  var col = {};
  existing.forEach(function (header, index) { if (header) col[String(header)] = index; });
  var values = objects.map(function (obj) {
    var row = [];
    for (var i = 0; i < existing.length; i++) row.push("");
    Object.keys(obj).forEach(function (key) { if (col[key] !== undefined) row[col[key]] = safeCell_(obj[key]); });
    return row;
  });
  sheet.getRange(sheet.getLastRow() + 1, 1, values.length, existing.length).setValues(values).setWrap(true);
}

function checkPayload_(value) {
  var dea = "";
  value.documents.forEach(function (doc) { if (doc.id === "dea" && doc.held !== "no") dea = doc.number; });
  return {
    firstName: value.personal.firstName, lastName: value.personal.lastName, npi: value.personal.npi,
    email: value.personal.email, roleLabel: value.roleLabel, dea: dea
  };
}

function signatureLog_(value) {
  var lines = [];
  Object.keys(value.signatures).forEach(function (id) {
    var signature = value.signatures[id];
    if (!signature) return;
    lines.push(signatureLabel_(id) + " | " + signature.signedBy + " | " + signature.signedAt + " | IP unavailable");
  });
  if (value.caqh && value.caqh.signedAt) lines.push("CAQH | " + value.caqh.signedBy + " | " + value.caqh.signedAt + " | IP unavailable");
  value.immunizations.forEach(function (imm) {
    if (imm.signature && imm.signature.signedAt) lines.push(imm.label + " acknowledgment | " + imm.signature.signedBy + " | " + imm.signature.signedAt + " | IP unavailable");
  });
  return lines.join("\n");
}

function privilegeText_(value) {
  var role = SUMMIT_CONFIG.roles[value.role];
  if (value.privilegeActions && value.privilegeActions.length) {
    return value.privilegeActions.filter(function (item) { return item.action !== "none"; }).map(function (item) { return item.action + ": " + item.name; }).join("\n");
  }
  if (role && role.privileges && role.privileges.length) {
    return role.privileges.map(function (name) {
      return (value.privileges.indexOf(name) !== -1 ? "Requested" : "Not requested") + ": " + name;
    }).join("\n");
  }
  return (value.privileges || []).join("\n");
}

function savePrivilegePdf_(folder, value) {
  var role = SUMMIT_CONFIG.roles[value.role];
  if (!role || !role.privileges || !role.privileges.length || (value.applicationType !== "initial" && value.applicationType !== "reappointment" && value.applicationType !== "change")) return "";
  try {
    var created = folder.createFile(htmlToPdfBlob_(privilegeFormHtml_(privilegeFormModel_(value, {})), personFileName_(value, "Delineation of Privileges")));
    lockDown_(created);
    return created.getUrl();
  } catch (err) { console.error(err); return ""; }
}

function credentialSummary_(documents) {
  return documents.filter(function (doc) { return doc.number; }).map(function (doc) { return doc.label + ": " + doc.number; }).join("\n");
}
function heldSummary_(documents, id) {
  var doc = null;
  documents.forEach(function (item) { if (item.id === id) doc = item; });
  if (!doc) return "";
  if (doc.held === "no") return "States not held";
  return [doc.number, doc.expires ? "expires " + doc.expires : ""].filter(Boolean).join(", ");
}
function appliesManual_(check, value) {
  var role = SUMMIT_CONFIG.roles[value.role];
  if (check === "DEA") return role.requiredDocs.indexOf("dea") !== -1 ? "Yes" : (role.ifHeldDocs.indexOf("dea") !== -1 ? "If held" : "No");
  if (check === "Nevada Board of Pharmacy") return role.requiredDocs.indexOf("nv_pharmacy") !== -1 ? "Yes" : (role.ifHeldDocs.indexOf("nv_pharmacy") !== -1 ? "If held" : "No");
  if (check === "NPDB" || check === "Malpractice and claims history") return role.malpractice || role.npiRequired ? "Yes" : "No";
  if (check === "Board certification") return role.requiredDocs.indexOf("board_cert") !== -1 || role.requiredDocs.indexOf("nbcrna") !== -1 ? "Yes" : "No";
  return "Yes";
}
function signatureLabel_(id) {
  var labels = { esign: "Electronic signature consent", bylaws: "Bylaws agreement", release: "Authorization and release", medicare: "Medicare acknowledgment", provider: "Provider attestation", questionnaire: "Health questionnaire", peer_review: "Peer review", hipaa: "HIPAA", background: "Background and exclusion checks", attachments: "Attachments certification", health_status: "Health status", privilege: "Privilege certification", job: "Job description acknowledgment", cme: "CME / CEU attestation", specimen: "Signature specimen", fluoro: "Fluoroscopy addendum", caqh: "CAQH", resignation: "Resignation", document_update: "Document update certification", nac_read: "Nevada ASC regulations", crna_supervision: "CRNA supervision", crna_guidelines: "CRNA practice guidelines" };
  return labels[id] || id;
}
function applicationType_(id) {
  var found = null;
  SUMMIT_CONFIG.applicationTypes.forEach(function (item) { if (item.id === id) found = item; });
  return found;
}
function reqHasLicense_(req) {
  var ids = { nv_md: 1, nv_rn: 1, nv_aprn: 1, nv_pa_aprn: 1, nv_rad: 1 };
  return req.documents.some(function (doc) { return ids[doc.id]; });
}
function namesContainOther_(names) { return names.some(function (name) { return /other procedures/i.test(name); }); }
function intersects_(left, right) { return (left || []).some(function (item) { return (right || []).indexOf(item) !== -1; }); }
function cleanFirstAssist_(raw, role, type) {
  if (!role || role.privilegeForm !== "first_assist" || (type !== "initial" && type !== "reappointment")) return null;
  var assist = raw || {};
  return { appointmentType: clip_(assist.appointmentType, 20), supervisingPhysician: clip_(assist.supervisingPhysician, 120), tasks: assist.tasks || [], surgeons: assist.surgeons || [] };
}
function cleanResignation_(raw, type) {
  if (type !== "resignation") return null;
  var resignation = raw || {};
  return { effectiveDate: clip_(resignation.effectiveDate, 10), scope: resignation.scope || "", reason: clip_(resignation.reason, 2000), acknowledged: resignation.acknowledged === true, underInvestigation: resignation.underInvestigation || "" };
}
function assertOwnerOnly_(file, label) {
  var access = file.getSharingAccess();
  if (access !== DriveApp.Access.PRIVATE) fail_("The " + label + " is shared beyond its owner. The application was not saved.");
  var owner = "";
  try { owner = file.getOwner() ? file.getOwner().getEmail() : ""; } catch (err) { console.error(err); }
  var extras = [];
  try { extras = extras.concat(file.getEditors() || []); } catch (err) { console.error(err); }
  try { extras = extras.concat(file.getViewers() || []); } catch (err) { console.error(err); }
  var other = extras.some(function (person) {
    var email = "";
    try { email = person.getEmail(); } catch (err) { console.error(err); }
    return email && email !== owner;
  });
  if (other) fail_("The " + label + " is shared with someone other than the owner. The application was not saved.");
}
function lockDown_(file) {
  try { file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE); }
  catch (err) { console.error(err); file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.VIEW); }
  if (file.getSharingAccess() !== DriveApp.Access.PRIVATE) fail_("A new credentialing file could not be kept private.");
}
function rateOk_(email) {
  try {
    var cache = CacheService.getScriptCache();
    var key = "rl_" + sha_(email).slice(0, 32);
    var count = Number(cache.get(key) || "0");
    if (count >= 5) return false;
    cache.put(key, String(count + 1), 3600);
    return true;
  } catch (err) { console.error(err); return true; }
}
function sha_(text) {
  try {
    var input = String(text == null ? "" : text);
    var algorithm = Utilities.Digest && Utilities.Digest.SHA_256;
    if (!algorithm && Utilities.DigestAlgorithm) algorithm = Utilities.DigestAlgorithm.SHA_256;
    var digest = Utilities.Charset && Utilities.Charset.UTF_8
      ? Utilities.computeDigest(algorithm, input, Utilities.Charset.UTF_8)
      : Utilities.computeDigest(algorithm, input);
    var out = "";
    for (var i = 0; i < digest.length; i++) {
      var n = unsignedByte_(digest[i]);
      if (!isFinite(n) || n < 0 || n > 255) return "";
      var hex = n.toString(16);
      out += hex.length < 2 ? "0" + hex : hex;
    }
    return out;
  } catch (err) {
    console.error(err);
    return "";
  }
}
function unsignedByte_(byte) {
  var n = typeof byte === "number" ? byte : parseInt(byte, 10);
  if (!isFinite(n)) n = Number(byte);
  if (!isFinite(n)) return NaN;
  if (n < 0) n += 256;
  return n;
}
function makeReference_(type) {
  var prefix = "SSC";
  SUMMIT_CONFIG.applicationTypes.forEach(function (item) { if (item.id === type) prefix = item.prefix; });
  return prefix + "-" + Utilities.formatDate(new Date(), ZONE, "yyyyMMdd") + "-" + Utilities.getUuid().replace(/-/g, "").slice(0, 8).toUpperCase();
}
function bylawsFileId_() {
  var override = "";
  try { override = String(PropertiesService.getScriptProperties().getProperty("BYLAWS_FILE_ID") || "").trim(); } catch (err) { console.error(err); }
  var id = override || String(typeof BYLAWS_FILE_ID === "string" ? BYLAWS_FILE_ID : "").trim();
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(id)) return "";
  return id;
}
function bylawsLabel_() {
  var override = "";
  try { override = String(PropertiesService.getScriptProperties().getProperty("BYLAWS_LABEL") || "").trim(); } catch (err) { console.error(err); }
  return override || String(typeof BYLAWS_LABEL === "string" ? BYLAWS_LABEL : "") || "View Medical Staff Bylaws (DRAFT for testing)";
}
function serveBylaws_() {
  var id = bylawsFileId_();
  var label = bylawsLabel_();
  if (!id) return { status: "error", message: "The bylaws file is not configured.", label: label };
  try {
    var file = DriveApp.getFileById(id);
    if (file.getSize() > 12 * 1024 * 1024) return { status: "error", message: "The bylaws file is too large to open from the portal.", label: label, fileId: id };
    return {
      status: "file",
      label: label,
      name: file.getName(),
      mime: file.getMimeType() || "application/pdf",
      fileId: id,
      data: Utilities.base64Encode(file.getBlob().getBytes())
    };
  } catch (err) {
    console.error(err);
    return { status: "error", message: "The bylaws file could not be opened.", label: label };
  }
}
function json_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.TEXT); }
function csv_(text) { return ContentService.createTextOutput(String(text == null ? "" : text)).setMimeType(ContentService.MimeType.CSV); }

function draftAction_(action, data, cfg) {
  if (!data || typeof data !== "object") return { status: "error", message: "The request could not be read." };
  if (typeof data.honeypot !== "string" || data.honeypot !== "") return { status: "error", message: "The request could not be accepted." };
  if (action === "upload") return handleUpload_(data, cfg);
  if (action === "upload-chunk") return handleChunk_(data, cfg);
  if (action === "upload-finish") return handleFinish_(data, cfg);
  if (action === "save-draft") return saveDraft_(data, cfg);
  return { status: "error", message: "The request could not be read." };
}

function handleUpload_(data, cfg) {
  var clientId = safeClientId_(data.clientSubmissionId);
  if (!clientId) return { status: "error", message: "This file could not be uploaded." };
  var clientFileId = safeClientId_(data.clientFileId);
  var prior = confirmedUpload_(cfg, clientId, clientFileId, false);
  if (prior && prior.status === "stored") return prior;
  var decoded = decodeUpload_(data.data, DRAFT_MAX_FILE);
  if (decoded === "too-big") return { status: "error", message: "This file is too large to send. Please use a file under 20 MB." };
  if (!decoded || decoded.length < 8 || decoded.length > DRAFT_MAX_FILE) return { status: "error", message: "This file could not be read." };
  var name = safeName_(data.name || "file");
  var sniffed = sniffMime_(decoded);
  var expected = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg" }[extOf_(name)];
  if (!sniffed || sniffed !== expected) return { status: "error", message: "The file must be a PDF, JPEG, or PNG whose contents match the file name." };
  var folder = draftFolder_(cfg, clientId, true);
  var created = folder.createFile(Utilities.newBlob(decoded, sniffed, name));
  lockDown_(created);
  stampUpload_(created, clientFileId);
  var stored = { status: "stored", fileId: created.getId(), name: name, size: decoded.length, mime: sniffed };
  rememberUpload_(clientFileId, stored);
  return stored;
}

function handleChunk_(data, cfg) {
  var clientId = safeClientId_(data.clientSubmissionId);
  var uploadId = safeClientId_(data.uploadId);
  var index = Number(data.index);
  var total = Number(data.total);
  if (!clientId || !uploadId || index !== Math.floor(index) || total !== Math.floor(total) || index < 0 || total < 2 || total > 24 || index >= total) {
    return { status: "error", message: "This file could not be uploaded." };
  }
  var clientFileId = safeClientId_(data.clientFileId);
  var priorChunk = confirmedUpload_(cfg, clientId, clientFileId, true);
  if (priorChunk && priorChunk.status === "chunk") return { status: "chunk", index: index };
  var decoded = decodeUpload_(data.data, DRAFT_CHUNK_MAX);
  if (decoded === "too-big" || !decoded || !decoded.length || decoded.length > DRAFT_CHUNK_MAX) {
    return { status: "error", message: "This file could not be uploaded. Try attaching it again." };
  }
  var folder = draftFolder_(cfg, clientId, true);
  var name = "chunk-" + uploadId + "-" + pad3_(index);
  removeNamed_(folder, name);
  var created = folder.createFile(Utilities.newBlob(decoded, "application/octet-stream", name));
  lockDown_(created);
  stampUpload_(created, clientFileId);
  rememberUpload_(clientFileId, { status: "chunk", index: index });
  return { status: "chunk", index: index };
}

function handleFinish_(data, cfg) {
  var clientId = safeClientId_(data.clientSubmissionId);
  var uploadId = safeClientId_(data.uploadId);
  var total = Number(data.total);
  if (!clientId || !uploadId || total !== Math.floor(total) || total < 2 || total > 24) {
    return { status: "error", message: "This file could not be uploaded." };
  }
  var clientFileId = safeClientId_(data.clientFileId);
  var priorDone = confirmedUpload_(cfg, clientId, clientFileId, false);
  if (priorDone && priorDone.status === "stored") return priorDone;
  var folder = draftFolder_(cfg, clientId, false);
  if (!folder) return { status: "error", message: "This file could not be uploaded. Try attaching it again." };
  var parts = [];
  var totalLen = 0;
  var i;
  for (i = 0; i < total; i++) {
    var chunk = findNamed_(folder, "chunk-" + uploadId + "-" + pad3_(i));
    if (!chunk) return { status: "error", message: "This file could not be uploaded. Try attaching it again." };
    var bytes = chunk.getBlob().getBytes();
    parts.push(bytes);
    totalLen += bytes.length;
  }
  for (i = 0; i < total; i++) removeNamed_(folder, "chunk-" + uploadId + "-" + pad3_(i));
  if (totalLen > DRAFT_MAX_FILE) return { status: "error", message: "This file is too large to send. Please use a file under 20 MB." };
  if (totalLen < 8) return { status: "error", message: "This file could not be read." };
  var merged = concatBytes_(parts);
  var name = safeName_(data.name || "file");
  var sniffed = sniffMime_(merged);
  var expected = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg" }[extOf_(name)];
  if (!sniffed || sniffed !== expected) return { status: "error", message: "The file must be a PDF, JPEG, or PNG whose contents match the file name." };
  var created = folder.createFile(Utilities.newBlob(merged, sniffed, name));
  lockDown_(created);
  stampUpload_(created, clientFileId);
  var stored = { status: "stored", fileId: created.getId(), name: name, size: totalLen, mime: sniffed };
  rememberUpload_(clientFileId, stored);
  return stored;
}

function cleanStoredFile_(source, spec, label, cfg, errors) {
  var id = String(source.fileId || "");
  if (!/^[A-Za-z0-9_-]{10,80}$/.test(id)) { errors.push(label + " could not be read."); return null; }
  var folder = draftFolder_(cfg, cfg.clientSubmissionId, false);
  if (!folder) { errors.push(label + " is not in your saved uploads."); return null; }
  var file;
  try { file = DriveApp.getFileById(id); } catch (err) { console.error(err); errors.push(label + " could not be read."); return null; }
  if (!fileInFolder_(file, folder)) { errors.push(label + " is not in your saved uploads."); return null; }
  var size = file.getSize();
  if (size > DRAFT_MAX_FILE) { errors.push(label + " is larger than 20 MB."); return null; }
  if (size < 8) { errors.push(label + " could not be read."); return null; }
  var mime = file.getMimeType();
  if (mime !== "application/pdf" && mime !== "image/jpeg" && mime !== "image/png") { errors.push(label + " must be a PDF, JPEG, or PNG."); return null; }
  if (spec && spec.image && mime === "application/pdf") { errors.push(label + " must be a JPEG or PNG."); return null; }
  return { name: safeName_(source.name || file.getName()), mime: mime, bytes: null, fileId: id, size: size };
}

function saveDraft_(data, cfg) {
  if (typeof data.honeypot !== "string" || data.honeypot !== "") return { status: "error", message: "The request could not be accepted." };
  if (!pageWaitOk_(data.openedAt)) return { status: "error", message: "Wait a few seconds on the page, then save again." };
  var clientId = safeClientId_(data.clientSubmissionId);
  var email = clip_(data.email, 120).toLowerCase();
  if (!clientId) return { status: "error", message: "The draft could not be saved." };
  if (!emailOk_(email)) return { status: "error", message: "Enter your email address before saving to finish later." };
  var state = data.state && typeof data.state === "object" && !Array.isArray(data.state) ? data.state : null;
  if (!state) return { status: "error", message: "The draft could not be saved." };
  state.clientId = clientId;
  stripFileBytes_(state);
  var text = JSON.stringify(state);
  if (text.length > 1500000) return { status: "error", message: "The draft is too large to save. Remove a signature drawing and try again." };
  var folder = draftFolder_(cfg, clientId, true);
  var payload = findNamed_(folder, "draft.json");
  if (payload) payload.setContent(text);
  else {
    payload = folder.createFile(Utilities.newBlob(text, "application/json", "draft.json"));
    lockDown_(payload);
  }
  var ss = SpreadsheetApp.openById(cfg.sheetId);
  var sheet = ensureSheet_(ss, "Drafts", DRAFT_HEADERS);
  var prior = findDraftByClient_(sheet, clientId);
  var now = new Date();
  var created = Utilities.formatDate(now, ZONE, "yyyy-MM-dd");
  var expiresOn = new Date(now.getTime());
  expiresOn.setDate(expiresOn.getDate() + 30);
  var expires = Utilities.formatDate(expiresOn, ZONE, "yyyy-MM-dd");
  var token = prior && prior.status !== "Submitted" && prior.token && /^[A-Za-z0-9]{32,128}$/.test(prior.token) ? prior.token : newToken_();
  var savedAt = Utilities.formatDate(now, ZONE, "yyyy-MM-dd HH:mm:ss");
  var record = { Token: token, Email: email, "Client Submission Id": clientId, Created: prior && prior.status !== "Submitted" ? (prior.created || created) : created, "Last Saved": savedAt, Expires: expires, "Payload File Id": payload.getId(), Status: "Open" };
  if (prior && prior.status !== "Submitted") setDraftCells_(sheet, prior.row, record);
  else writeRows_(sheet, DRAFT_HEADERS, [record]);
  var when = Utilities.formatDate(expiresOn, ZONE, "MMMM d, yyyy");
  if (!draftMayEmail_(email, state)) return { status: "saved", emailed: false, expires: when, message: "Enter your name and the same email address on the application before a resume link can be sent." };
  if (!draftRateOk_(email)) return { status: "saved", emailed: false, expires: when, message: "The resume email limit was reached. Your draft is saved in this browser." };
  try { sendResume_(cfg, email, token, expiresOn); }
  catch (err) {
    console.error(err);
    return { status: "error", message: "The draft was saved, but the email could not be sent. Try Save and finish later again." };
  }
  return { status: "saved", emailed: true, expires: when };
}

function loadDraft_(cfg, token) {
  if (!/^[A-Za-z0-9]{32,128}$/.test(token)) return { status: "error", message: "This link is not valid." };
  var ss = SpreadsheetApp.openById(cfg.sheetId);
  var sheet = ss.getSheetByName("Drafts");
  var row = sheet ? findDraftByToken_(sheet, token) : null;
  if (!row) return { status: "error", message: "This link is not valid." };
  if (row.status === "Submitted") return { status: "error", message: "This application was already submitted." };
  if (!row.expires || row.expires < cfg.today) return { status: "error", message: "This link has expired." };
  var file;
  try { file = DriveApp.getFileById(row.payloadId); } catch (err) { console.error(err); return { status: "error", message: "This link is not valid." }; }
  var state;
  try { state = JSON.parse(file.getBlob().getDataAsString()); } catch (err) { console.error(err); return { status: "error", message: "The saved application could not be opened." }; }
  if (!state || typeof state !== "object") return { status: "error", message: "The saved application could not be opened." };
  stripFileBytes_(state);
  return { status: "draft", expires: row.expires, state: state };
}

function sendResume_(cfg, email, token, expiresOn) {
  var dry = false;
  try { dry = String(PropertiesService.getScriptProperties().getProperty("DRY_RUN") || "").trim() === "true"; } catch (err) { console.error(err); }
  var link = resumeUrl_(token);
  var when = Utilities.formatDate(expiresOn, ZONE, "MMMM d, yyyy");
  var body = [
    "Summit Surgical Center",
    "",
    "You can finish your credentialing application with this private link:",
    "",
    link,
    "",
    "This link expires on " + when + ". It contains only a private code.",
    "",
    "Summit Surgical Center"
  ].join("\n");
  if (dry) {
    console.log("DRY_RUN resume email skipped");
    return;
  }
  MailApp.sendEmail({
    to: email,
    subject: "Finish your Summit Surgical Center credentialing application",
    body: body,
    name: "Summit Surgical Center Credentialing",
    replyTo: cfg.notify || ADMIN_EMAIL
  });
}

function resumeUrl_(token) {
  var base = String(PORTAL_URL || "").replace(/\/+$/, "");
  return base + "/?resume=" + token;
}

function newToken_() {
  return Utilities.getUuid().replace(/-/g, "") + Utilities.getUuid().replace(/-/g, "");
}

function markDraftSubmitted_(cfg, clientId) {
  var safe = safeClientId_(clientId);
  if (!safe || !cfg.sheetId) return;
  var sheet = SpreadsheetApp.openById(cfg.sheetId).getSheetByName("Drafts");
  if (!sheet || sheet.getLastRow() < 2) return;
  var col = sheetHeaderMap_(sheet);
  if (col["Client Submission Id"] === undefined || col.Status === undefined) return;
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues();
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][col["Client Submission Id"]]) !== safe) continue;
    if (String(values[i][col.Status]) === "Submitted") continue;
    sheet.getRange(i + 2, col.Status + 1).setValue("Submitted");
  }
}

function purgeOldDrafts() {
  var lock = LockService.getScriptLock();
  try { lock.waitLock(25000); } catch (err) { console.error(err); return; }
  try { purgeOldDrafts_(); }
  finally { try { lock.releaseLock(); } catch (err) { console.error(err); } }
}

function purgeOldDrafts_() {
  var cfg = readConfig_();
  if (cfg.error || !cfg.folderId) { console.error(cfg.error ? cfg.error.message : "Missing folder"); return; }
  var submitted = submittedClientIds_(cfg);
  var saved = {};
  var sheet = cfg.sheetId ? SpreadsheetApp.openById(cfg.sheetId).getSheetByName("Drafts") : null;
  if (sheet && sheet.getLastRow() >= 2) {
    var col = sheetHeaderMap_(sheet);
    var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues();
    for (var i = 0; i < values.length; i++) {
      var clientId = col["Client Submission Id"] === undefined ? "" : String(values[i][col["Client Submission Id"]] || "");
      var status = col.Status === undefined ? "" : String(values[i][col.Status] || "");
      if (status === "Submitted") submitted[clientId] = true;
      var last = col["Last Saved"] === undefined ? "" : cellDate_(values[i][col["Last Saved"]]);
      if (clientId) saved[clientId] = last || saved[clientId] || "";
      if (status === "Submitted" || status === "Expired") continue;
      var expires = col.Expires === undefined ? "" : cellDate_(values[i][col.Expires]);
      if (expires && expires < cfg.today && col.Status !== undefined) sheet.getRange(i + 2, col.Status + 1).setValue("Expired");
    }
  }
  var parent = DriveApp.getFolderById(cfg.folderId);
  var folders = parent.getFolders();
  while (folders.hasNext()) {
    var folder = folders.next();
    if (folder.getName().indexOf("Draft ") !== 0) continue;
    var id = folder.getName().slice(6);
    if (submitted[id]) continue;
    var updated = "";
    try { updated = Utilities.formatDate(folder.getLastUpdated(), ZONE, "yyyy-MM-dd"); } catch (err) { console.error(err); }
    var lastSaved = saved[id] || updated;
    if (!draftShouldPurge_(lastSaved, false)) continue;
    try { folder.setTrashed(true); } catch (err) { console.error(err); }
  }
}

function rememberUpload_(clientFileId, result) {
  if (!clientFileId || !result) return;
  try { CacheService.getScriptCache().put("up_" + clientFileId, JSON.stringify(result), 21600); }
  catch (err) { console.error(err); }
}

function recallUpload_(clientFileId) {
  if (!clientFileId) return null;
  try {
    var raw = CacheService.getScriptCache().get("up_" + clientFileId);
    if (!raw) return null;
    var parsed = JSON.parse(raw);
    if (parsed && (parsed.status === "stored" || parsed.status === "chunk")) return parsed;
  } catch (err) { console.error(err); }
  return null;
}

function stampUpload_(file, clientFileId) {
  if (!clientFileId) return;
  try { file.setDescription(clientFileId); } catch (err) { console.error(err); }
}

function describedUpload_(cfg, clientId, clientFileId) {
  var folder = draftFolder_(cfg, clientId, false);
  if (!folder || !clientFileId) return null;
  var files = folder.getFiles();
  while (files.hasNext()) {
    var file = files.next();
    var desc = "";
    try { desc = file.getDescription() || ""; } catch (err) { console.error(err); }
    if (desc !== clientFileId) continue;
    if (file.getName().indexOf("chunk-") === 0) return { status: "chunk" };
    var stored = { status: "stored", fileId: file.getId(), name: file.getName(), mime: file.getMimeType(), size: file.getSize() };
    rememberUpload_(clientFileId, stored);
    return stored;
  }
  return null;
}

function confirmedUpload_(cfg, clientId, clientFileId, chunk) {
  var cached = recallUpload_(clientFileId);
  if (cached && cached.status === (chunk ? "chunk" : "stored")) return cached;
  var found = describedUpload_(cfg, clientId, clientFileId);
  if (!found) return null;
  if (chunk && found.status === "chunk") return found;
  if (!chunk && found.status === "stored") return found;
  return null;
}

function findConfirmedUpload_(cfg, clientId, clientFileId) {
  if (!safeClientId_(clientFileId)) return null;
  var cached = recallUpload_(clientFileId);
  if (cached) return cached;
  return describedUpload_(cfg, clientId, clientFileId);
}

function draftFolder_(cfg, clientId, create) {
  var safe = safeClientId_(clientId);
  if (!safe || !cfg || !cfg.folderId) return null;
  var parent = DriveApp.getFolderById(cfg.folderId);
  var name = "Draft " + safe;
  var found = parent.getFoldersByName(name);
  if (found.hasNext()) return found.next();
  if (!create) return null;
  var folder = parent.createFolder(name);
  lockDown_(folder);
  return folder;
}

function safeClientId_(value) {
  var id = String(value || "").trim();
  if (!/^[A-Za-z0-9-]{8,80}$/.test(id)) return "";
  return id;
}

function decodeUpload_(data, maxBytes) {
  var text = String(data || "").replace(/\s/g, "");
  var marker = text.indexOf(",");
  if (text.slice(0, 5) === "data:" && marker !== -1) text = text.slice(marker + 1);
  if (!/^[A-Za-z0-9+/]+=*$/.test(text) || text.length < 8) return null;
  if (text.length > Math.ceil(maxBytes * 4 / 3) + 8) return "too-big";
  try { return Utilities.base64Decode(text); } catch (err) { console.error(err); return null; }
}

function concatBytes_(parts) {
  var len = 0;
  var i;
  for (i = 0; i < parts.length; i++) len += parts[i].length;
  var out = new Array(len);
  var p = 0;
  for (i = 0; i < parts.length; i++) {
    var part = parts[i];
    for (var j = 0; j < part.length; j++) out[p++] = part[j];
  }
  return out;
}

function pad3_(n) {
  var s = String(n);
  while (s.length < 3) s = "0" + s;
  return s;
}

function findNamed_(folder, name) {
  var it = folder.getFilesByName(name);
  return it.hasNext() ? it.next() : null;
}

function removeNamed_(folder, name) {
  var it = folder.getFilesByName(name);
  while (it.hasNext()) it.next().setTrashed(true);
}

function fileInFolder_(file, folder) {
  var parents = file.getParents();
  var id = folder.getId();
  while (parents.hasNext()) if (parents.next().getId() === id) return true;
  return false;
}

function stripFileBytes_(state) {
  if (!state || typeof state !== "object") return;
  delete state.honeypot;
  delete state.result;
  if (!state.files || typeof state.files !== "object") return;
  Object.keys(state.files).forEach(function (id) {
    var list = state.files[id];
    if (!Array.isArray(list)) { delete state.files[id]; return; }
    state.files[id] = list.filter(function (item) { return item && item.fileId; }).map(function (item) {
      return { name: clip_(item.name, 180), mime: clip_(item.mime, 80), size: Number(item.size) || 0, fileId: clip_(item.fileId, 80), status: "stored" };
    });
  });
}

function sheetHeaderMap_(sheet) {
  var width = Math.max(sheet.getLastColumn(), 1);
  var headers = sheet.getRange(1, 1, 1, width).getValues()[0];
  var col = {};
  headers.forEach(function (header, index) { if (header) col[String(header)] = index; });
  return col;
}

function findDraftByClient_(sheet, clientId) {
  if (!sheet || sheet.getLastRow() < 2) return null;
  var col = sheetHeaderMap_(sheet);
  if (col["Client Submission Id"] === undefined) return null;
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues();
  var found = null;
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][col["Client Submission Id"]]) !== clientId) continue;
    found = draftRecord_(values[i], col, i + 2);
  }
  return found;
}

function findDraftByToken_(sheet, token) {
  if (!sheet || sheet.getLastRow() < 2) return null;
  var col = sheetHeaderMap_(sheet);
  if (col.Token === undefined) return null;
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues();
  for (var i = values.length - 1; i >= 0; i--) {
    if (String(values[i][col.Token]) === token) return draftRecord_(values[i], col, i + 2);
  }
  return null;
}

function draftRecord_(row, col, rowNumber) {
  return {
    row: rowNumber,
    token: col.Token === undefined ? "" : String(row[col.Token] || ""),
    status: col.Status === undefined ? "" : String(row[col.Status] || ""),
    expires: col.Expires === undefined ? "" : cellDate_(row[col.Expires]),
    created: col.Created === undefined ? "" : cellDate_(row[col.Created]),
    payloadId: col["Payload File Id"] === undefined ? "" : String(row[col["Payload File Id"]] || "")
  };
}

function cellDate_(value) {
  if (Object.prototype.toString.call(value) === "[object Date]" && !isNaN(value.getTime())) return Utilities.formatDate(value, ZONE, "yyyy-MM-dd");
  var text = String(value || "");
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : text;
}

function pageWaitOk_(openedAt) {
  var started = Number(openedAt);
  if (!isFinite(started) || started <= 0) return false;
  var now = Date.now();
  if (started > now + 60 * 1000) return false;
  return now - started >= 5000;
}
function draftMayEmail_(email, state) {
  var personal = state && state.personal ? state.personal : {};
  var named = clip_(personal.firstName, 80) && clip_(personal.lastName, 80);
  var own = clip_(personal.email, 120).toLowerCase();
  return !!(named && own && own === String(email || "").toLowerCase());
}
function draftShouldPurge_(lastSavedDay, submitted) {
  if (submitted) return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(lastSavedDay || ""))) return false;
  var cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 30);
  return String(lastSavedDay) < Utilities.formatDate(cutoff, ZONE, "yyyy-MM-dd");
}
function draftDailyCount_(write) {
  var props = PropertiesService.getScriptProperties();
  var day = Utilities.formatDate(new Date(), ZONE, "yyyy-MM-dd");
  var raw = String(props.getProperty("DRAFT_EMAILS_DAY") || "");
  var count = raw.indexOf(day + ":") === 0 ? (Number(raw.slice(day.length + 1)) || 0) : 0;
  if (write) props.setProperty("DRAFT_EMAILS_DAY", day + ":" + (count + 1));
  return count;
}
function draftRateOk_(email) {
  var dayCount = 0;
  try { dayCount = draftDailyCount_(false); } catch (err) { console.error(err); return false; }
  if (dayCount >= 50) return false;
  try {
    var cache = CacheService.getScriptCache();
    var key = "draft_" + sha_(email).slice(0, 32);
    var count = Number(cache.get(key) || "0");
    if (count >= 8) return false;
    cache.put(key, String(count + 1), 3600);
  } catch (err) { console.error(err); return false; }
  try { draftDailyCount_(true); } catch (err) { console.error(err); return false; }
  return true;
}
function submittedClientIds_(cfg) {
  var ids = {};
  if (!cfg.sheetId) return ids;
  try {
    var sheet = SpreadsheetApp.openById(cfg.sheetId).getSheetByName("Applications");
    if (!sheet || sheet.getLastRow() < 2) return ids;
    var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    var col = headers.indexOf("Client Submission Id");
    if (col < 0) return ids;
    sheet.getRange(2, col + 1, sheet.getLastRow() - 1, 1).getValues().forEach(function (row) {
      var id = String(row[0] || "");
      if (id) ids[id] = true;
    });
  } catch (err) { console.error(err); }
  return ids;
}

function setDraftCells_(sheet, row, record) {
  var col = sheetHeaderMap_(sheet);
  Object.keys(record).forEach(function (key) {
    if (col[key] === undefined) return;
    sheet.getRange(row, col[key] + 1).setValue(record[key]);
  });
}
function fail_(message) { var err = new Error(message); err.clientSafe = true; throw err; }
function safeCell_(value) {
  if (value === null || value === undefined) return "";
  if (Object.prototype.toString.call(value) === "[object Date]") return value;
  var text = String(value);
  if (text.length > 45000) text = text.slice(0, 45000) + " [truncated]";
  if (/^[=+\-@\t\r]/.test(text)) return "'" + text;
  return text;
}
function asDate_(iso) {
  if (!isoDateOk_(iso)) return "";
  var parts = iso.split("-");
  return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
}
function safeName_(name) {
  var text = String(name || "").replace(/[/\\?%*:|"<>#\r\n]/g, " ").replace(/\s+/g, " ").trim();
  return (text || "file").slice(0, 120);
}
function oneLine_(value) { return String(value || "").replace(/[\r\n]+/g, " ").slice(0, 180); }
function clip_(value, max) { return String(value === null || value === undefined ? "" : value).replace(/[\r\n]+/g, " ").trim().slice(0, max); }
function requireText_(value, message, errors) { if (!value) errors.push(message); }
function digits_(value) { return String(value || "").replace(/\D/g, ""); }
function money_(value) { var text = String(value === null || value === undefined ? "" : value).replace(/[$,\s]/g, ""); return /^\d+(\.\d{1,2})?$/.test(text) ? Number(text) : NaN; }
function emailOk_(value) { return /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(String(value || "")); }
function stateOk_(value) { return /^(AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)$/.test(value); }
function isoDateOk_(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return false;
  var parts = value.split("-");
  return new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))).toISOString().slice(0, 10) === value;
}
function addMonthsIso_(iso, months) {
  var parts = String(iso || "").split("-");
  if (parts.length !== 3) return "";
  var date = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
  var day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  date.setUTCDate(Math.min(day, new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()));
  return date.toISOString().slice(0, 10);
}
function addDaysIso_(iso, days) {
  var parts = String(iso || "").split("-");
  if (parts.length !== 3) return "";
  var date = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
function cleanStamp_(value, cfg) {
  var text = String(value || "");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(text)) return "";
  var time = Date.parse(text);
  if (isNaN(time) || time > cfg.now + 5 * 60 * 1000 || time < cfg.now - 7 * 24 * 60 * 60 * 1000) return "";
  return new Date(time).toISOString();
}
function includesName_(signed, part) { var needle = String(part || "").trim().toLowerCase(); return !!needle && String(signed || "").toLowerCase().indexOf(needle) !== -1; }
function norm_(value) { return String(value || "").toLowerCase().replace(/[^a-z]/g, ""); }
function npiOk_(npi) {
  if (!/^\d{10}$/.test(npi)) return false;
  var digits = ("80840" + npi).split("");
  var sum = 0; var alt = false;
  for (var i = digits.length - 1; i >= 0; i--) { var n = Number(digits[i]); if (alt) { n *= 2; if (n > 9) n -= 9; } sum += n; alt = !alt; }
  return sum % 10 === 0;
}
function cleanList_(value) {
  if (!Array.isArray(value)) return [];
  return value.map(function (item) { return clip_(item, 160); }).filter(Boolean).slice(0, 20);
}
var NPI_SUFFIXES_ = { jr: 1, sr: 1, ii: 1, iii: 1, iv: 1, v: 1, md: 1, do: 1, phd: 1, rn: 1, crna: 1, np: 1, pa: 1, pac: 1, aprn: 1, msn: 1, dnp: 1 };
var NPI_NOT_FOUND_ = "This NPI was not found in the national NPI registry.";
var NPI_ORG_ = "This NPI is registered to an organization, not an individual provider.";
var NPI_MISMATCH_ = "This NPI is registered to a different provider name.";
var NPI_PENDING_ = "NPI name check pending - registry unavailable";
function npiWords_(value) {
  return String(value || "").toLowerCase().replace(/[^a-z\s-]/g, " ").split(/[\s-]+/).filter(function (word) {
    return word && !NPI_SUFFIXES_[word];
  });
}
function lastNameOk_(applicantLast, registryLast) {
  var applicant = npiWords_(applicantLast);
  var registry = npiWords_(registryLast);
  if (!applicant.length || !registry.length) return false;
  function containsAll(outer, inner) { return inner.every(function (word) { return outer.indexOf(word) !== -1; }); }
  return containsAll(registry, applicant) || containsAll(applicant, registry);
}
var NPI_NICKNAMES_ = { mike: ["michael"], michael: ["mike"], bob: ["robert"], robert: ["bob", "rob"], rob: ["robert"], bill: ["william"], william: ["bill", "will"], will: ["william"], jim: ["james"], james: ["jim"], joe: ["joseph"], joseph: ["joe"], dave: ["david"], david: ["dave"], tom: ["thomas"], thomas: ["tom"], chris: ["christopher"], christopher: ["chris"], steve: ["steven", "stephen"], steven: ["steve"], stephen: ["steve"], kate: ["katherine", "catherine"], katherine: ["kate", "kathy"], kathy: ["katherine"], liz: ["elizabeth"], elizabeth: ["liz", "beth"], beth: ["elizabeth"], jenny: ["jennifer"], jennifer: ["jenny", "jen"], jen: ["jennifer"], alex: ["alexander", "alexandra"], alexander: ["alex"], alexandra: ["alex"], pat: ["patrick", "patricia"], patrick: ["pat"], patricia: ["pat"], dan: ["daniel"], daniel: ["dan"], matt: ["matthew"], matthew: ["matt"], nick: ["nicholas"], nicholas: ["nick"], tony: ["anthony"], anthony: ["tony"], andy: ["andrew"], andrew: ["andy"], ben: ["benjamin"], benjamin: ["ben"], sam: ["samuel", "samantha"], samuel: ["sam"], sue: ["susan"], susan: ["sue"], meg: ["margaret"], margaret: ["meg", "peggy"], peggy: ["margaret"], dick: ["richard"], richard: ["dick", "rick"], rick: ["richard"], ted: ["theodore", "edward"], theodore: ["ted"], edward: ["ted", "ed"], ed: ["edward"], chuck: ["charles"], charles: ["chuck"], jack: ["john"], john: ["jack"] };
function firstNameOk_(applicantFirst, registryFirst) {
  var applicant = npiWords_(applicantFirst)[0] || "";
  var registry = npiWords_(registryFirst)[0] || "";
  if (!applicant || !registry) return false;
  if (applicant === registry || registry.indexOf(applicant) === 0 || applicant.indexOf(registry) === 0) return true;
  var nick = NPI_NICKNAMES_[applicant] || [];
  return nick.indexOf(registry) !== -1;
}
function npiNameMatches_(first, last, record) {
  var basic = record && record.basic ? record.basic : {};
  var pairs = [{ first: basic.first_name || "", last: basic.last_name || "" }];
  (record && record.other_names || []).forEach(function (item) {
    if (item) pairs.push({ first: item.first_name || "", last: item.last_name || "" });
  });
  return pairs.some(function (pair) { return lastNameOk_(last, pair.last) && firstNameOk_(first, pair.first); });
}
function judgeNpiRecord_(body, first, last) {
  if (!body || !body.result_count || !body.results || !body.results.length) return { error: NPI_NOT_FOUND_ };
  var record = body.results[0];
  if (String(record.enumeration_type || "") === "NPI-2") return { error: NPI_ORG_ };
  if (!npiNameMatches_(first, last, record)) return { error: NPI_MISMATCH_ };
  return { ok: true };
}
function fetchNpiRecord_(npi) {
  var key = "npi_" + npi;
  if (typeof CacheService !== "undefined") {
    try {
      var cached = CacheService.getScriptCache().get(key);
      if (cached) return { record: JSON.parse(cached) };
    } catch (err) { console.error("NPI cache could not be read"); }
  }
  if (typeof UrlFetchApp === "undefined") return { outage: true };
  try {
    var response = UrlFetchApp.fetch(NPI_API + encodeURIComponent(npi), { muteHttpExceptions: true });
    if (response.getResponseCode() !== 200) return { outage: true };
    var body = JSON.parse(response.getContentText());
    if (typeof CacheService !== "undefined") {
      try { CacheService.getScriptCache().put(key, JSON.stringify(body), 21600); } catch (err) { console.error("NPI cache could not be written"); }
    }
    return { record: body };
  } catch (err) {
    console.error("NPPES could not be reached");
    return { outage: true };
  }
}
function checkNpiName_(npi, first, last) {
  if (!npi || !npiOk_(npi)) return { flag: "" };
  var fetched = fetchNpiRecord_(npi);
  if (fetched.outage) return { flag: NPI_PENDING_ };
  var judged = judgeNpiRecord_(fetched.record, first, last);
  if (judged.error) return { error: judged.error, flag: "" };
  return { flag: "NPI name check verified" };
}
function npiCheckRateOk_() {
  try {
    var cache = CacheService.getScriptCache();
    var key = "npi_rl_" + Utilities.formatDate(new Date(), ZONE, "yyyyMMddHH");
    var count = Number(cache.get(key) || "0");
    if (count >= 60) return false;
    cache.put(key, String(count + 1), 3600);
    return true;
  } catch (err) { console.error(err); return true; }
}
function handleNpiCheck_(params) {
  params = params || {};
  if (!npiCheckRateOk_()) return { status: "limited", message: "The NPI check will run again when you submit." };
  var npi = String(params.npi || "").replace(/\D/g, "");
  if (!npiOk_(npi)) return { status: "warning", message: "Enter a valid 10-digit NPI." };
  var judged = checkNpiName_(npi, params.first, params.last);
  if (judged.error) return { status: "warning", message: judged.error };
  if (judged.flag === NPI_PENDING_) return { status: "pending", message: NPI_PENDING_ };
  return { status: "ok", message: "This NPI matches the name on the application." };
}
function deaOk_(value) {
  var match = /^[A-Z]{2}(\d)(\d)(\d)(\d)(\d)(\d)(\d)$/.exec(String(value || "").toUpperCase().replace(/[\s-]/g, ""));
  if (!match) return false;
  var total = Number(match[1]) + Number(match[3]) + Number(match[5]) + 2 * (Number(match[2]) + Number(match[4]) + Number(match[6]));
  return String(total).slice(-1) === match[7];
}
function extOf_(name) { var match = /\.([A-Za-z0-9]+)$/.exec(String(name || "")); return match ? match[1].toLowerCase() : ""; }
function sniffMime_(bytes) {
  function at(index) { return bytes[index] & 255; }
  var n = bytes.length;
  if (n >= 4 && at(0) === 0x25 && at(1) === 0x50 && at(2) === 0x44 && at(3) === 0x46) return "application/pdf";
  if (n >= 3 && at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return "image/jpeg";
  if (n >= 8 && at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47 && at(4) === 0x0d && at(5) === 0x0a && at(6) === 0x1a && at(7) === 0x0a) return "image/png";
  return "";
}
function containsSsnKey_(value) {
  if (!value || typeof value !== "object") return false;
  var keys = Object.keys(value);
  for (var i = 0; i < keys.length; i++) {
    if (/ssn|socialsecurity|social_security/i.test(keys[i])) return true;
    if (containsSsnKey_(value[keys[i]])) return true;
  }
  return false;
}
function parseCsv_(text) {
  var rows = []; var row = []; var cell = ""; var quoted = false;
  for (var i = 0; i < text.length; i++) {
    var ch = text.charAt(i);
    if (quoted) {
      if (ch === '"') { if (text.charAt(i + 1) === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (ch !== "\r") cell += ch;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
