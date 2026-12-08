/**
 * Summit Surgical Center credentialing intake.
 *
 * Deploy as a web app: Execute as me, Who has access: Anyone.
 * All configuration is read from Script Properties (see SETUP.md):
 *   DRIVE_PARENT_FOLDER_ID   (required)
 *   TRACKER_SHEET_ID         (required)
 *   NOTIFY_EMAIL             (required)
 *   MAX_FILE_BYTES           (optional, default 4194304, max 8388608)
 *   MAX_PAYLOAD_CHARS        (optional, default 30000000, max 45000000)
 *   MAX_TOTAL_BYTES          (optional, default 18874368, max 41943040)
 *
 * The browser posts JSON as text/plain so Apps Script does not need a
 * CORS preflight. Do not put secrets or folder ids in this file.
 */
/* exported doGet, doPost */
"use strict";

var DEFAULT_MAX_FILE = 4 * 1024 * 1024;
var DEFAULT_MAX_PAYLOAD = 30000000;
var DEFAULT_MAX_TOTAL = 18 * 1024 * 1024;
var ZONE = "America/Los_Angeles";
var ADMIN_EMAIL = "admin@summitsurgicalnv.com";

var APPLICATION_HEADERS = [
  "Reference Number",
  "Submitted At",
  "Submitted At ISO",
  "Client Submission Id",
  "Role Id",
  "Role",
  "First Name",
  "Middle Name",
  "Last Name",
  "Credentials",
  "Email",
  "Phone",
  "Date of Birth",
  "Mailing Address",
  "City",
  "State",
  "ZIP",
  "Practice",
  "Specialty",
  "NPI",
  "License and Credential Numbers",
  "DEA",
  "Nevada Pharmacy Registration",
  "Malpractice Carrier",
  "Malpractice Policy Number",
  "Malpractice Expiration",
  "Malpractice Limits",
  "Employment Gaps",
  "Adverse History",
  "Adverse Detail",
  "Privileges Requested",
  "Immunizations",
  "Documents",
  "References",
  "CAQH Number",
  "CAQH Re-attestation Date",
  "CAQH Signature",
  "CAQH Signed At",
  "Privacy Notice Accepted At",
  "ESIGN Consent Accepted At",
  "Authorization Signatures",
  "Applicant Attestation",
  "Applicant Attestation Signed At",
  "Drive Folder URL",
  "Notification Email Sent",
  "Status"
];

var VERIFICATION_HEADERS = [
  "Reference Number",
  "Applicant Name",
  "Role",
  "Check",
  "Applies",
  "Date Checked",
  "Checked By",
  "Result",
  "Notes"
];

var EXPIRATION_HEADERS = [
  "Reference Number",
  "Applicant Name",
  "Item",
  "Expiration or Due Date",
  "Status",
  "Notes"
];

var VERIFICATION_CHECKS = [
  "State licensing board",
  "DEA",
  "Nevada Board of Pharmacy",
  "Board certification",
  "NPDB",
  "OIG/SAM exclusion",
  "Malpractice and claims history",
  "References",
  "Medical staff committee approval",
  "Governing body approval"
];

var AUTHORIZATIONS = [
  ["release", "Release of information"],
  ["accuracy", "Attestation of accuracy"],
  ["bylaws", "Bylaws and policies"],
  ["background", "Background and exclusion checks"],
  ["ongoing", "Ongoing reporting"],
  ["peer_review", "Peer review"],
  ["hipaa", "Privacy of patient information"]
];

var IMMUNIZATIONS = [
  { id: "hbv", label: "Hepatitis B", declinable: true, needsDate: false },
  { id: "mmr", label: "MMR (measles, mumps, rubella)", declinable: false, needsDate: false },
  { id: "varicella", label: "Varicella", declinable: false, needsDate: false },
  { id: "tdap", label: "Tdap (tetanus, diphtheria, pertussis)", declinable: false, needsDate: false },
  { id: "flu", label: "Influenza", declinable: true, needsDate: true },
  { id: "tb", label: "Tuberculosis test", declinable: false, needsDate: true }
];

var DOC = {
  nv_md: { label: "Nevada medical license", number: true, expires: true },
  nv_rn: { label: "Nevada RN license", number: true, expires: true },
  nv_aprn: { label: "Nevada APRN license with CRNA recognition", number: true, expires: true },
  nbcrna: { label: "NBCRNA certification", number: true, expires: true },
  board_cert: { label: "Board certification", number: true, expires: false },
  dea: { label: "DEA registration", number: true, expires: true, dea: true },
  nv_pharmacy: { label: "Nevada Board of Pharmacy registration", number: true, expires: true },
  npi_doc: { label: "NPI confirmation", number: false, expires: false },
  degree: { label: "Degree or diploma", number: false, expires: false },
  residency: { label: "Residency certificate", number: false, expires: false },
  fellowship: { label: "Fellowship certificate", number: false, expires: false },
  malpractice: { label: "Malpractice face sheet", number: false, expires: false },
  case_log: { label: "24-month case log", number: false, expires: false },
  bls: { label: "BLS certification", number: false, expires: true },
  acls: { label: "ACLS certification", number: false, expires: true },
  pals: { label: "PALS certification", number: false, expires: true },
  fluoro: { label: "Fluoroscopy or radiation-safety training", number: false, expires: false },
  radiation: { label: "Radiation authorization", number: false, expires: false },
  cme: { label: "CME record", number: false, expires: false },
  ce: { label: "Continuing education", number: false, expires: false },
  photo_id: { label: "Government photo ID", number: false, expires: false },
  badge_photo: { label: "Badge photo", number: false, expires: false, image: true },
  cst: { label: "CST certification", number: true, expires: true },
  arrt: { label: "ARRT certification", number: true, expires: true },
  nv_rad: { label: "Nevada radiologic technologist license", number: true, expires: true },
  cv: { label: "Curriculum vitae", number: false, expires: false },
  admin_cert: { label: "Nursing administration certification", number: false, expires: false },
  ma_cert: { label: "Medical assistant certification", number: false, expires: false }
};

var ROLES = {
  md_pain: role_("Pain management physician (MD/DO)", "Physician", true, 3,
    ["nv_md", "dea", "nv_pharmacy", "board_cert", "degree", "residency", "npi_doc", "malpractice", "case_log", "bls", "acls", "fluoro", "cme", "photo_id", "badge_photo"],
    ["pals"], ["fellowship"],
    ["Epidural steroid injections (cervical, thoracic, lumbar)", "Spinal cord stimulator implant or trial", "Radiofrequency ablation", "Facet joint injections and medial branch blocks", "Sacroiliac joint injections", "Nerve block procedures", "Intrathecal drug delivery system", "Vertebroplasty or kyphoplasty", "Trigger point injections", "Joint injections (shoulder, hip, knee)", "Sympathetic blocks (celiac, stellate, lumbar)", "Fluoroscopy-guided procedures"]),
  md_neuro: role_("Neurosurgeon (MD/DO)", "Physician", true, 3,
    ["nv_md", "dea", "nv_pharmacy", "board_cert", "degree", "residency", "npi_doc", "malpractice", "case_log", "bls", "acls", "cme", "photo_id", "badge_photo"],
    ["pals"], ["fellowship"],
    ["Spinal cord stimulator implant or trial", "Intrathecal drug delivery", "Peripheral nerve stimulation", "Laminectomy or discectomy (outpatient)", "Carpal tunnel release", "Vertebroplasty or kyphoplasty", "Fluoroscopy-guided spine procedures", "Spinal fusion (outpatient)"]),
  md_rad: role_("Radiologist (MD/DO)", "Physician", true, 3,
    ["nv_md", "board_cert", "degree", "residency", "npi_doc", "malpractice", "case_log", "bls", "radiation", "cme", "photo_id", "badge_photo"],
    ["dea", "nv_pharmacy", "acls", "pals"], ["fellowship"],
    ["Fluoroscopy interpretation", "CT-guided procedures", "Diagnostic imaging interpretation", "Radiation safety oversight"]),
  anesthesiologist: role_("Anesthesiologist (MD/DO)", "Anesthesia", true, 3,
    ["nv_md", "dea", "nv_pharmacy", "board_cert", "degree", "residency", "npi_doc", "malpractice", "case_log", "bls", "acls", "cme", "photo_id", "badge_photo"],
    ["pals"], ["fellowship"],
    ["General anesthesia", "Monitored anesthesia care (MAC)", "Regional anesthesia and nerve blocks", "Airway management and intubation", "Epidural and spinal anesthesia", "IV sedation", "Pediatric anesthesia"]),
  crna: role_("CRNA", "Anesthesia", true, 3,
    ["nv_rn", "nv_aprn", "nbcrna", "npi_doc", "degree", "malpractice", "case_log", "bls", "acls", "photo_id", "badge_photo"],
    ["dea", "nv_pharmacy", "pals"], [],
    ["General anesthesia", "Monitored anesthesia care (MAC)", "Regional anesthesia and nerve blocks", "Airway management and intubation", "Epidural anesthesia", "Spinal anesthesia", "IV sedation"]),
  rn: role_("Registered nurse (RN)", "Nursing", false, 2,
    ["nv_rn", "degree", "bls", "acls", "ce", "photo_id", "badge_photo"],
    ["pals"], [],
    ["Pre-operative assessment and care", "Intra-operative circulating nurse", "Post-operative recovery and PACU care", "IV access and medication administration", "Sedation monitoring", "Patient education"]),
  don: role_("Director of nursing (DON)", "Nursing", false, 3,
    ["nv_rn", "degree", "bls", "acls", "ce", "cv", "photo_id", "badge_photo"],
    ["pals"], ["admin_cert"],
    ["Pre-operative assessment and care", "Intra-operative circulating nurse", "Post-operative recovery and PACU care", "IV access and medication administration", "Sedation monitoring", "Quality and infection-control oversight", "Staff education and competency oversight", "Nursing policy authority"]),
  surgical_tech: role_("Surgical technologist", "Allied health", false, 2,
    ["cst", "degree", "bls", "ce", "photo_id", "badge_photo"],
    [], [],
    ["Scrub role for orthopedic and spine procedures", "Scrub role for pain management procedures", "Sterile field maintenance", "Instrument decontamination and sterilization", "Equipment setup", "Specimen handling and labeling"]),
  rad_tech: role_("Radiologic technologist", "Allied health", false, 2,
    ["nv_rad", "arrt", "degree", "fluoro", "bls", "ce", "photo_id", "badge_photo"],
    [], [],
    ["Fluoroscopy operation (C-arm)", "CT operation", "Radiation safety compliance", "Imaging documentation and PACS", "Contrast administration under physician supervision"]),
  ma: role_("Medical assistant", "Allied health", false, 2,
    ["degree", "bls", "photo_id", "badge_photo"],
    [], ["ma_cert"],
    ["Patient check-in and vital signs", "Pre-procedure documentation support", "Specimen collection and labeling under supervision", "Medical record maintenance", "Non-sterile instrument preparation"])
};

function role_(label, group, lip, references, requiredDocs, ifHeldDocs, optionalDocs, privileges) {
  return {
    label: label,
    group: group,
    lip: lip,
    references: references,
    requiredDocs: requiredDocs,
    ifHeldDocs: ifHeldDocs,
    optionalDocs: optionalDocs,
    privileges: privileges
  };
}

function doGet() {
  return json_({
    status: "ok",
    service: "Summit Surgical Center credentialing intake"
  });
}

function doPost(e) {
  var reference = "";
  try {
    var contents = e && e.postData ? e.postData.contents : "";
    if (!contents) return json_({ status: "error", message: "The submission was empty." });
    var cfg = readConfig_();
    if (contents.length > cfg.maxPayload) {
      return json_({ status: "error", message: "This submission is too large. Upload smaller files and try again." });
    }
    if (cfg.error) return json_(cfg.error);
    var parsed = parseAndValidate_(contents, cfg);
    if (parsed.error) return json_(parsed.error);
    if (!rateOk_(parsed.value.personal.email)) {
      return json_({
        status: "error",
        message: "Too many submissions were received for this email address in the past hour. Wait and try again, or email the administrator at " + ADMIN_EMAIL + "."
      });
    }
    reference = makeReference_();
    parsed.value.reference = reference;
    var saved = persist_(parsed.value, cfg);
    return json_(saved);
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
    if (err && err.clientSafe) {
      var body = { status: "error", message: err.message };
      if (err.referenceNumber) body.referenceNumber = err.referenceNumber;
      return json_(body);
    }
    var fallback = {
      status: "error",
      message: "The application could not be saved. Please try again. If this continues, email the administrator at " + ADMIN_EMAIL + " before submitting again."
    };
    if (reference) fallback.referenceNumber = reference;
    return json_(fallback);
  }
}

function readConfig_() {
  var cfg = {
    maxFile: DEFAULT_MAX_FILE,
    maxPayload: DEFAULT_MAX_PAYLOAD,
    maxTotal: DEFAULT_MAX_TOTAL,
    today: laToday_(),
    now: Date.now(),
    error: null,
    folderId: "",
    sheetId: "",
    notify: ""
  };
  var props;
  try {
    props = PropertiesService.getScriptProperties();
  } catch (err) {
    console.error(err);
    cfg.error = { status: "error", message: "The credentialing server is not configured." };
    return cfg;
  }
  var fileLimit = readLimit_(props.getProperty("MAX_FILE_BYTES"), DEFAULT_MAX_FILE, 1000, 8 * 1024 * 1024);
  var payloadLimit = readLimit_(props.getProperty("MAX_PAYLOAD_CHARS"), DEFAULT_MAX_PAYLOAD, 10000, 45000000);
  var totalLimit = readLimit_(props.getProperty("MAX_TOTAL_BYTES"), DEFAULT_MAX_TOTAL, 10000, 40 * 1024 * 1024);
  if (fileLimit === null || payloadLimit === null || totalLimit === null) {
    cfg.error = { status: "error", message: "A file-size Script Property is not a number in the allowed range." };
    return cfg;
  }
  cfg.maxFile = fileLimit;
  cfg.maxPayload = payloadLimit;
  cfg.maxTotal = totalLimit;
  cfg.folderId = String(props.getProperty("DRIVE_PARENT_FOLDER_ID") || "").trim();
  cfg.sheetId = String(props.getProperty("TRACKER_SHEET_ID") || "").trim();
  cfg.notify = String(props.getProperty("NOTIFY_EMAIL") || "").trim();
  var missing = [];
  if (!cfg.folderId) missing.push("DRIVE_PARENT_FOLDER_ID");
  if (!cfg.sheetId) missing.push("TRACKER_SHEET_ID");
  if (!cfg.notify) missing.push("NOTIFY_EMAIL");
  if (missing.length) {
    cfg.error = { status: "error", message: "The credentialing server is missing Script Properties: " + missing.join(", ") + "." };
    return cfg;
  }
  if (!emailOk_(cfg.notify)) {
    cfg.error = { status: "error", message: "NOTIFY_EMAIL is not a single email address." };
    return cfg;
  }
  return cfg;
}

function readLimit_(raw, fallback, min, max) {
  if (raw === null || raw === undefined || String(raw).trim() === "") return fallback;
  var n = Number(raw);
  if (!isFinite(n) || n < min || n > max) return null;
  return Math.floor(n);
}

/**
 * Accepts the raw POST body. Returns {value} or {error}.
 * `value` is safe to persist: known fields only, files already decoded and checked.
 */
function parseAndValidate_(contents, cfg) {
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
    return { error: { status: "error", message: "This application does not accept a Social Security number. Remove it and submit again." } };
  }
  if (typeof data.honeypot !== "string" || data.honeypot !== "") {
    return { error: { status: "error", message: "The application could not be submitted." } };
  }

  var errors = [];
  var role = ROLES[data.role];
  if (!role) errors.push("Choose a role.");
  var personal = cleanPersonal_(data.personal, role, cfg, errors);
  var privileges = cleanPrivileges_(data.privileges, data.role, role, errors);
  var privacyAcceptedAt = cleanStamp_(data.privacyAcceptedAt, cfg, "Privacy notice acceptance");
  if (!data.privacyAcceptedAt) errors.push("Accept the privacy notice.");
  else if (!privacyAcceptedAt) errors.push("The privacy notice acceptance time is missing or not current. Accept it again.");
  var esignAcceptedAt = cleanStamp_(data.esignAcceptedAt, cfg, "Electronic signature consent");
  if (!data.esignAcceptedAt) errors.push("Accept the electronic-signature consent.");
  else if (!esignAcceptedAt) errors.push("The electronic-signature consent time is missing or not current. Accept it again.");

  var fileBag = { count: 0, bytes: 0 };
  var documents = cleanDocuments_(data.documents, data.role, role, privileges, personal, cfg, errors, fileBag);
  var immunizations = cleanImmunizations_(data.immunizations, personal, cfg, errors, fileBag);
  var references = cleanReferences_(data.references, role, errors);
  var authorizations = cleanAuthorizations_(data.authorizations, personal, cfg, errors);
  var attestation = cleanSignature_(data.attestation, personal, cfg);
  if (!attestation) errors.push("Sign the applicant attestation with your first and last name.");
  var caqh = cleanCaqh_(data.caqh, role, personal, cfg, errors, fileBag);

  if (fileBag.count > 40) errors.push("Too many files were attached.");
  if (fileBag.bytes > cfg.maxTotal) errors.push("The files together are larger than the upload limit.");

  if (!personal || !role) {
    return { error: { status: "error", message: "The application could not be accepted.", errors: errors.slice(0, 30) } };
  }
  if (errors.length) {
    return { error: { status: "error", message: "The application could not be accepted.", errors: errors.slice(0, 30) } };
  }

  return {
    value: {
      role: data.role,
      roleLabel: role.label,
      lip: role.lip,
      personal: personal,
      privileges: privileges,
      privacyAcceptedAt: privacyAcceptedAt,
      esignAcceptedAt: esignAcceptedAt,
      documents: documents,
      immunizations: immunizations,
      references: references,
      authorizations: authorizations,
      attestation: attestation,
      caqh: caqh,
      clientSubmissionId: clip_(data.clientSubmissionId, 80)
    }
  };
}

function cleanPersonal_(raw, role, cfg, errors) {
  var p = raw && typeof raw === "object" ? raw : {};
  var personal = {
    firstName: clip_(p.firstName, 80),
    middleName: clip_(p.middleName, 80),
    lastName: clip_(p.lastName, 80),
    credentials: clip_(p.credentials, 40),
    email: clip_(p.email, 120).toLowerCase(),
    phone: clip_(p.phone, 30),
    dob: clip_(p.dob, 10),
    address: clip_(p.address, 160),
    city: clip_(p.city, 80),
    state: clip_(p.state, 2).toUpperCase(),
    zip: clip_(p.zip, 10),
    practice: clip_(p.practice, 160),
    specialty: clip_(p.specialty, 80),
    npi: String(p.npi || "").replace(/\D/g, ""),
    gaps: clip_(p.gaps, 2000),
    adverse: p.adverse === "Yes" || p.adverse === "No" ? p.adverse : "",
    adverseDetail: clip_(p.adverseDetail, 5000),
    malpracticeCarrier: clip_(p.malpracticeCarrier, 160),
    malpracticePolicy: clip_(p.malpracticePolicy, 40),
    malpracticeExp: clip_(p.malpracticeExp, 10),
    malpracticePerOccurrence: money_(p.malpracticePerOccurrence),
    malpracticeAggregate: money_(p.malpracticeAggregate)
  };
  requireText_(personal.firstName, "Enter your legal first name.", errors);
  requireText_(personal.lastName, "Enter your legal last name.", errors);
  requireText_(personal.credentials, "Enter your credentials.", errors);
  if (!emailOk_(personal.email)) errors.push("Enter a valid email address.");
  if (digits_(personal.phone).length < 10) errors.push("Enter a phone number with at least 10 digits.");
  if (!isoDateOk_(personal.dob) || personal.dob > addMonthsIso_(cfg.today, -216) || personal.dob < addMonthsIso_(cfg.today, -1200)) {
    errors.push("Enter a date of birth. It is used to match practitioner queries. You must be at least 18.");
  }
  requireText_(personal.address, "Enter a mailing address.", errors);
  requireText_(personal.city, "Enter a city.", errors);
  if (!stateOk_(personal.state)) errors.push("Choose a state.");
  if (!/^\d{5}(-\d{4})?$/.test(personal.zip)) errors.push("Enter a 5-digit ZIP code.");
  requireText_(personal.specialty, "Enter your specialty.", errors);
  if (!personal.gaps) errors.push("Describe employment gaps for the past five years, or enter None.");
  if (!personal.adverse) errors.push("Answer the question about restrictions, investigations, and claims.");
  if (personal.adverse === "Yes" && personal.adverseDetail.length < 10) {
    errors.push("Describe the restriction, investigation, or claim.");
  }
  if (role && role.lip) {
    if (!npiOk_(personal.npi)) errors.push("Enter a valid 10-digit NPI.");
    requireText_(personal.malpracticeCarrier, "Enter the malpractice carrier.", errors);
    requireText_(personal.malpracticePolicy, "Enter the malpractice policy number.", errors);
    if (!isoDateOk_(personal.malpracticeExp) || personal.malpracticeExp < cfg.today) {
      errors.push("Enter a malpractice expiration date that is still current.");
    }
    if (!(personal.malpracticePerOccurrence >= 1000000)) {
      errors.push("Malpractice limits must be at least $1,000,000 per occurrence.");
    }
    if (!(personal.malpracticeAggregate >= 3000000)) {
      errors.push("Malpractice limits must be at least $3,000,000 aggregate.");
    }
  } else if (personal.npi && !npiOk_(personal.npi)) {
    errors.push("The NPI is not valid. Leave it blank if you do not have one.");
  }
  return personal;
}

function cleanPrivileges_(raw, roleId, role, errors) {
  if (!role) return [];
  if (!Array.isArray(raw) || raw.length === 0) {
    errors.push("Select at least one privilege.");
    return [];
  }
  var allowed = {};
  role.privileges.forEach(function (item) { allowed[item] = true; });
  var seen = {};
  var out = [];
  raw.forEach(function (item) {
    var text = String(item || "");
    if (!allowed[text] || seen[text]) {
      errors.push("A requested privilege is not available for this role.");
      return;
    }
    seen[text] = true;
    out.push(text);
  });
  return out;
}

function cleanDocuments_(raw, roleId, role, privileges, personal, cfg, errors, bag) {
  if (!role) return [];
  if (!Array.isArray(raw)) {
    errors.push("Documents are missing.");
    return [];
  }
  var required = role.requiredDocs.slice();
  if (roleId === "md_neuro" && privilegesNeedFluoro_(privileges)) required.push("fluoro");
  var ifHeld = {};
  role.ifHeldDocs.forEach(function (id) { ifHeld[id] = true; });
  var requiredMap = {};
  required.forEach(function (id) { requiredMap[id] = true; });
  var byId = {};
  raw.forEach(function (doc) {
    if (doc && doc.id && !byId[doc.id]) byId[doc.id] = doc;
  });
  var ordered = required.concat(role.ifHeldDocs).concat(role.optionalDocs);
  var seen = {};
  var out = [];
  ordered.forEach(function (id) {
    if (seen[id]) return;
    seen[id] = true;
    var spec = DOC[id];
    var incoming = byId[id] || null;
    if (!incoming) {
      if (requiredMap[id] || ifHeld[id]) errors.push(spec.label + " is missing.");
      return;
    }
    var held = incoming.held === null || incoming.held === undefined ? "" : String(incoming.held);
    var files = Array.isArray(incoming.files) ? incoming.files : [];
    if (ifHeld[id]) {
      if (held !== "yes" && held !== "no") {
        errors.push("Say whether you hold " + spec.label + ".");
        return;
      }
      if (held === "no") {
        if (files.length) errors.push(spec.label + " is marked not held but includes a file.");
        out.push({ id: id, label: spec.label, held: "no", number: "", expires: "", files: [] });
        return;
      }
    } else if (held) {
      errors.push(spec.label + " includes an unexpected answer.");
    }
    var needed = !!requiredMap[id] || held === "yes";
    var cleanedFiles = [];
    if (needed && files.length === 0) errors.push("Upload " + spec.label + ".");
    if (!needed && files.length === 0) {
      out.push({ id: id, label: spec.label, held: "", number: "", expires: "", files: [] });
      return;
    }
    cleanedFiles = cleanFiles_(files, spec, spec.label, cfg, errors, bag);
    var number = clip_(incoming.number, 40);
    var expires = clip_(incoming.expires, 10);
    if (spec.number && !number) errors.push("Enter the number for " + spec.label + ".");
    if (spec.dea && number && !deaOk_(number)) errors.push("The DEA number does not look valid.");
    if (spec.expires && !isoDateOk_(expires)) errors.push("Enter the expiration date for " + spec.label + ".");
    if (spec.expires && isoDateOk_(expires) && expires < cfg.today) errors.push(spec.label + " is expired.");
    if (!spec.expires && expires && (!isoDateOk_(expires) || expires < cfg.today)) {
      errors.push(spec.label + " has an expiration date that is not current.");
    }
    out.push({
      id: id,
      label: spec.label,
      held: held,
      number: number,
      expires: spec.expires || expires ? expires : "",
      files: cleanedFiles
    });
  });
  Object.keys(byId).forEach(function (id) {
    if (!seen[id]) errors.push("An unexpected document was included.");
  });
  return out;
}

function cleanImmunizations_(raw, personal, cfg, errors, bag) {
  if (!Array.isArray(raw)) {
    errors.push("Immunization records are missing.");
    return [];
  }
  var byId = {};
  raw.forEach(function (item) {
    if (item && item.id && !byId[item.id]) byId[item.id] = item;
  });
  var earliest = addMonthsIso_(cfg.today, -12);
  return IMMUNIZATIONS.map(function (imm) {
    var incoming = byId[imm.id];
    if (!incoming) {
      errors.push(imm.label + " is missing.");
      return { id: imm.id, label: imm.label, choice: "", date: "", signature: null, files: [] };
    }
    var choice = incoming.choice === "decline" ? "decline" : (incoming.choice === "upload" ? "upload" : "");
    if (!choice) errors.push("Choose a record or a declination for " + imm.label + ".");
    if (choice === "decline" && !imm.declinable) {
      errors.push(imm.label + " cannot be declined.");
      choice = "upload";
    }
    if (choice === "decline") {
      var signature = cleanSignature_(incoming.signature, personal, cfg);
      if (!signature) errors.push("Sign the " + imm.label + " declination with your first and last name.");
      return { id: imm.id, label: imm.label, choice: "decline", date: "", signature: signature, files: [] };
    }
    var files = cleanFiles_(incoming.files || [], { image: false }, imm.label, cfg, errors, bag);
    if (!files.length) errors.push("Upload a record for " + imm.label + ". Marking it uploaded is not enough.");
    var date = clip_(incoming.date, 10);
    if (imm.needsDate) {
      if (!isoDateOk_(date) || date > cfg.today || date < earliest) {
        errors.push(imm.label + " must be dated within the past 12 months.");
      }
    }
    return { id: imm.id, label: imm.label, choice: "upload", date: imm.needsDate ? date : "", signature: null, files: files };
  });
}

function cleanReferences_(raw, role, errors) {
  if (!role) return [];
  if (!Array.isArray(raw) || raw.length !== role.references) {
    errors.push("Provide " + (role ? role.references : "") + " professional references as contact information, not letters.");
    return [];
  }
  return raw.map(function (item, index) {
    var ref = item && typeof item === "object" ? item : {};
    var out = {
      name: clip_(ref.name, 80),
      credentials: clip_(ref.credentials, 80),
      organization: clip_(ref.organization, 160),
      phone: clip_(ref.phone, 30),
      email: clip_(ref.email, 120).toLowerCase(),
      relationship: clip_(ref.relationship, 160),
      yearsKnown: clip_(ref.yearsKnown, 4)
    };
    var n = index + 1;
    requireText_(out.name, "Enter the name for reference " + n + ".", errors);
    requireText_(out.credentials, "Enter the credentials for reference " + n + ".", errors);
    requireText_(out.organization, "Enter the organization for reference " + n + ".", errors);
    if (digits_(out.phone).length < 10) errors.push("Enter a phone number for reference " + n + ".");
    if (!emailOk_(out.email)) errors.push("Enter an email address for reference " + n + ".");
    requireText_(out.relationship, "Enter how you know reference " + n + ".", errors);
    if (!/^\d{1,2}$/.test(out.yearsKnown) || Number(out.yearsKnown) < 1 || Number(out.yearsKnown) > 60) {
      errors.push("Enter how many years you have known reference " + n + ".");
    }
    return out;
  });
}

function cleanAuthorizations_(raw, personal, cfg, errors) {
  var byId = {};
  if (Array.isArray(raw)) {
    raw.forEach(function (item) {
      if (item && item.id && !byId[item.id]) byId[item.id] = item;
    });
  }
  return AUTHORIZATIONS.map(function (pair) {
    var incoming = byId[pair[0]];
    var signature = cleanSignature_(incoming, personal, cfg);
    if (!signature) errors.push("Sign " + pair[1] + " with your first and last name.");
    return {
      id: pair[0],
      title: pair[1],
      signedBy: signature ? signature.signedBy : "",
      signedAt: signature ? signature.signedAt : ""
    };
  });
}

function cleanCaqh_(raw, role, personal, cfg, errors, bag) {
  if (!role || !role.lip) {
    if (raw && typeof raw === "object" && (raw.number || raw.file || raw.signedBy)) {
      errors.push("CAQH is not used for this role.");
    }
    return null;
  }
  var c = raw && typeof raw === "object" ? raw : {};
  var number = String(c.number || "").replace(/\D/g, "");
  if (!/^\d{6,12}$/.test(number)) errors.push("Enter the CAQH provider ID.");
  var attestDate = clip_(c.attestDate, 10);
  if (!isoDateOk_(attestDate) || attestDate > cfg.today || attestDate < addDaysIso_(cfg.today, -30)) {
    errors.push("The CAQH re-attestation date must be within the past 30 days.");
  }
  var files = cleanFiles_(c.file ? [c.file] : [], { image: false }, "CAQH summary", cfg, errors, bag);
  if (!files.length) errors.push("Upload the CAQH application summary.");
  var signature = cleanSignature_(c, personal, cfg);
  if (!signature) errors.push("Sign the CAQH attestation with your first and last name.");
  return {
    number: number,
    attestDate: attestDate,
    signedBy: signature ? signature.signedBy : "",
    signedAt: signature ? signature.signedAt : "",
    file: files[0] || null
  };
}

function cleanSignature_(raw, personal, cfg) {
  if (!raw || typeof raw !== "object") return null;
  var signedBy = clip_(raw.signedBy || raw.name, 120).replace(/\s+/g, " ").trim();
  var signedAt = cleanStamp_(raw.signedAt, cfg);
  if (!signedBy || !signedAt || !personal) return null;
  if (!includesName_(signedBy, personal.firstName) || !includesName_(signedBy, personal.lastName)) return null;
  return { signedBy: signedBy, signedAt: signedAt };
}

function cleanStamp_(value, cfg) {
  var text = String(value || "");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(text)) return "";
  var time = Date.parse(text);
  if (isNaN(time)) return "";
  if (time > cfg.now + 5 * 60 * 1000) return "";
  if (time < cfg.now - 7 * 24 * 60 * 60 * 1000) return "";
  return new Date(time).toISOString();
}

function cleanFiles_(files, spec, label, cfg, errors, bag) {
  if (!Array.isArray(files)) {
    errors.push(label + " could not be read.");
    return [];
  }
  if (files.length > 5) {
    errors.push(label + " has too many files.");
    return [];
  }
  var out = [];
  files.forEach(function (file) {
    var one = cleanOneFile_(file, spec, label, cfg, errors);
    if (!one) return;
    bag.count += 1;
    bag.bytes += one.bytes.length;
    out.push(one);
  });
  return out;
}

function cleanOneFile_(file, spec, label, cfg, errors) {
  if (!file || typeof file !== "object") {
    errors.push(label + " could not be read.");
    return null;
  }
  var name = safeName_(file.name || "file");
  var data = String(file.data || "").replace(/\s/g, "");
  var marker = data.indexOf(",");
  if (data.slice(0, 5) === "data:" && marker !== -1) data = data.slice(marker + 1);
  if (!/^[A-Za-z0-9+/]+=*$/.test(data) || data.length < 8) {
    errors.push(label + " could not be read.");
    return null;
  }
  if (data.length > Math.ceil(cfg.maxFile * 4 / 3) + 8) {
    errors.push(label + " is larger than the file size limit.");
    return null;
  }
  var bytes;
  try {
    bytes = Utilities.base64Decode(data);
  } catch (err) {
    console.error(err);
    errors.push(label + " could not be read.");
    return null;
  }
  if (!bytes || bytes.length > cfg.maxFile || bytes.length < 8) {
    errors.push(label + " is empty or larger than the file size limit.");
    return null;
  }
  var sniffed = sniffMime_(bytes);
  var ext = extOf_(name);
  var expected = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg" }[ext];
  if (!sniffed || sniffed !== expected) {
    errors.push(label + " must be a PDF, JPEG, or PNG, and the file contents must match the name.");
    return null;
  }
  if (spec && spec.image && sniffed === "application/pdf") {
    errors.push("The badge photo must be a JPEG or PNG.");
    return null;
  }
  return { name: name, mime: sniffed, bytes: bytes };
}

function persist_(value, cfg) {
  var parent = DriveApp.getFolderById(cfg.folderId);
  if (isPublic_(parent)) {
    fail_("The credentialing file storage is not private. The application was not saved. Please contact the administrator at " + ADMIN_EMAIL + ".");
  }
  var folderName = safeName_(value.reference + " - " + value.personal.lastName + ", " + value.personal.firstName + " - " + value.roleLabel);
  var folder = parent.createFolder(folderName);
  try {
    lockDown_(folder);
    try { folder.setShareableByEditors(false); } catch (err) { console.error(err); }
    try { folder.setDescription("Credentialing file " + value.reference + ". Do not share publicly."); } catch (err) { console.error(err); }
    value.documents.forEach(function (doc) {
      doc.links = saveFiles_(folder, doc.id, doc.files);
    });
    value.immunizations.forEach(function (imm) {
      imm.links = saveFiles_(folder, imm.id, imm.files);
    });
    if (value.caqh && value.caqh.file) {
      value.caqh.link = saveFiles_(folder, "caqh", [value.caqh.file])[0] || "";
    }
  } catch (err) {
    try { folder.setTrashed(true); } catch (trashErr) { console.error(trashErr); }
    throw err;
  }

  var received = new Date();
  var receivedIso = received.toISOString();
  var receivedDisplay = Utilities.formatDate(received, ZONE, "yyyy-MM-dd HH:mm:ss z");
  var emailSent = false;
  try {
    sendNotice_(cfg, value, folder.getUrl(), receivedDisplay);
    emailSent = true;
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
  }
  try {
    writeTracker_(cfg.sheetId, value, receivedIso, receivedDisplay, folder.getUrl(), emailSent);
  } catch (err) {
    if (err && err.clientSafe) throw err;
    console.error("Sheet update failed for " + value.reference + " folder " + folder.getUrl());
    console.error(err && err.stack ? err.stack : err);
    var sheetErr = new Error("The application folder was saved as " + value.reference + ", but the tracker spreadsheet could not be updated. Email the administrator at " + ADMIN_EMAIL + " and do not submit again.");
    sheetErr.clientSafe = true;
    sheetErr.referenceNumber = value.reference;
    throw sheetErr;
  }
  return {
    status: "received",
    referenceNumber: value.reference,
    receivedAt: receivedIso,
    emailSent: emailSent
  };
}

function saveFiles_(folder, id, files) {
  var links = [];
  (files || []).forEach(function (file) {
    var blob = Utilities.newBlob(file.bytes, file.mime, safeName_(id + " - " + file.name));
    var created = folder.createFile(blob);
    lockDown_(created);
    links.push(created.getUrl());
  });
  return links;
}

function writeTracker_(sheetId, value, receivedIso, receivedDisplay, folderUrl, emailSent) {
  var ss = SpreadsheetApp.openById(sheetId);
  var applicant = value.personal.lastName + ", " + value.personal.firstName + (value.personal.credentials ? ", " + value.personal.credentials : "");
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
  } catch (err) {
    console.error(err);
    fail_("The credentialing server is busy. Please wait a minute and submit again.");
  }
  try {
    writeRows_(ensureSheet_(ss, "Applications", APPLICATION_HEADERS), APPLICATION_HEADERS, [
      applicationRow_(value, receivedIso, receivedDisplay, folderUrl, emailSent)
    ]);
    writeRows_(ensureSheet_(ss, "Verification Log", VERIFICATION_HEADERS), VERIFICATION_HEADERS,
      verificationRows_(value, applicant));
    writeRows_(ensureSheet_(ss, "Expirations", EXPIRATION_HEADERS), EXPIRATION_HEADERS,
      expirationRows_(value, applicant));
  } finally {
    lock.releaseLock();
  }
}

function applicationRow_(value, receivedIso, receivedDisplay, folderUrl, emailSent) {
  var p = value.personal;
  var limits = p.malpracticePerOccurrence ? "$" + p.malpracticePerOccurrence + " / $" + p.malpracticeAggregate : "";
  var row = {};
  row["Reference Number"] = value.reference;
  row["Submitted At"] = receivedDisplay;
  row["Submitted At ISO"] = receivedIso;
  row["Client Submission Id"] = value.clientSubmissionId;
  row["Role Id"] = value.role;
  row["Role"] = value.roleLabel;
  row["First Name"] = p.firstName;
  row["Middle Name"] = p.middleName;
  row["Last Name"] = p.lastName;
  row["Credentials"] = p.credentials;
  row["Email"] = p.email;
  row["Phone"] = p.phone;
  row["Date of Birth"] = p.dob;
  row["Mailing Address"] = p.address;
  row["City"] = p.city;
  row["State"] = p.state;
  row["ZIP"] = p.zip;
  row["Practice"] = p.practice;
  row["Specialty"] = p.specialty;
  row["NPI"] = p.npi;
  row["License and Credential Numbers"] = credentialSummary_(value.documents);
  row["DEA"] = heldSummary_(value.documents, "dea");
  row["Nevada Pharmacy Registration"] = heldSummary_(value.documents, "nv_pharmacy");
  row["Malpractice Carrier"] = p.malpracticeCarrier;
  row["Malpractice Policy Number"] = p.malpracticePolicy;
  row["Malpractice Expiration"] = p.malpracticeExp;
  row["Malpractice Limits"] = limits;
  row["Employment Gaps"] = p.gaps;
  row["Adverse History"] = p.adverse;
  row["Adverse Detail"] = p.adverse === "Yes" ? p.adverseDetail : "";
  row["Privileges Requested"] = value.privileges.join("\n");
  row["Immunizations"] = immunizationSummary_(value.immunizations);
  row["Documents"] = documentSummary_(value.documents);
  row["References"] = referenceSummary_(value.references);
  row["CAQH Number"] = value.caqh ? value.caqh.number : "";
  row["CAQH Re-attestation Date"] = value.caqh ? value.caqh.attestDate : "";
  row["CAQH Signature"] = value.caqh ? value.caqh.signedBy : "";
  row["CAQH Signed At"] = value.caqh ? value.caqh.signedAt : "";
  row["Privacy Notice Accepted At"] = value.privacyAcceptedAt;
  row["ESIGN Consent Accepted At"] = value.esignAcceptedAt;
  row["Authorization Signatures"] = value.authorizations.map(function (item) {
    return item.title + " | " + item.signedBy + " | " + item.signedAt;
  }).join("\n");
  row["Applicant Attestation"] = value.attestation.signedBy;
  row["Applicant Attestation Signed At"] = value.attestation.signedAt;
  row["Drive Folder URL"] = folderUrl;
  row["Notification Email Sent"] = emailSent ? "Yes" : "No";
  row["Status"] = "Received";
  return row;
}

function verificationRows_(value, applicant) {
  return VERIFICATION_CHECKS.map(function (check) {
    return {
      "Reference Number": value.reference,
      "Applicant Name": applicant,
      "Role": value.roleLabel,
      "Check": check,
      "Applies": appliesFor_(check, value),
      "Date Checked": "",
      "Checked By": "",
      "Result": "",
      "Notes": "Pending"
    };
  });
}

function appliesFor_(check, value) {
  if (check === "DEA") return heldApplies_(value, "dea");
  if (check === "Nevada Board of Pharmacy") return heldApplies_(value, "nv_pharmacy");
  if (check === "Board certification") {
    if (value.lip) return "Yes";
    if (value.role === "rad_tech" || value.role === "surgical_tech") return "Yes — certification body";
    return "No";
  }
  if (check === "NPDB" || check === "Malpractice and claims history") return value.lip ? "Yes" : "No";
  return "Yes";
}

function heldApplies_(value, id) {
  var role = ROLES[value.role];
  var required = role.requiredDocs.indexOf(id) !== -1;
  var optionalHeld = role.ifHeldDocs.indexOf(id) !== -1;
  if (required) return "Yes";
  if (!optionalHeld) return "No";
  var doc = findDoc_(value.documents, id);
  if (doc && doc.held === "yes") return "Yes";
  return "Verify the applicant's statement that none is held";
}

function expirationRows_(value, applicant) {
  var rows = [];
  function add(item, date, notes) {
    if (!date) return;
    rows.push({
      "Reference Number": value.reference,
      "Applicant Name": applicant,
      "Item": item,
      "Expiration or Due Date": date,
      "Status": "On file",
      "Notes": notes || ""
    });
  }
  value.documents.forEach(function (doc) {
    if (doc.held === "no" || !doc.expires) return;
    add(doc.label, doc.expires, doc.number ? "Number " + doc.number : "");
  });
  if (value.personal.malpracticeExp) add("Malpractice policy", value.personal.malpracticeExp, value.personal.malpracticeCarrier);
  value.immunizations.forEach(function (imm) {
    if (imm.id === "tb" && imm.date) add("Tuberculosis test due", addMonthsIso_(imm.date, 12), "Test date " + imm.date);
    if (imm.id === "flu" && imm.choice === "upload" && imm.date) add("Influenza due", addMonthsIso_(imm.date, 12), "Given " + imm.date);
    if (imm.id === "flu" && imm.choice === "decline" && imm.signature) {
      rows.push({
        "Reference Number": value.reference,
        "Applicant Name": applicant,
        "Item": "Influenza",
        "Expiration or Due Date": "",
        "Status": "Declined",
        "Notes": "Signed " + imm.signature.signedBy + " at " + imm.signature.signedAt
      });
    }
  });
  return rows;
}

function sendNotice_(cfg, value, folderUrl, receivedDisplay) {
  var p = value.personal;
  var subject = oneLine_("Credentialing application " + value.reference + " — " + p.lastName + ", " + p.firstName);
  var body = [
    "A credentialing application was submitted.",
    "",
    "Reference: " + value.reference,
    "Submitted: " + receivedDisplay,
    "Applicant: " + p.lastName + ", " + p.firstName + ", " + p.credentials,
    "Role: " + value.roleLabel,
    "Email: " + p.email,
    "Phone: " + p.phone,
    "Privileges requested: " + value.privileges.length,
    "Folder: " + folderUrl,
    "",
    "The Applications tab has document links, signature names, and signature times.",
    "The Verification Log has a row for each primary-source check. Enter the date and who checked it.",
    "The Expirations tab lists dates from the application.",
    "",
    "Date of birth and the rest of the file are in the private tracker, not in this email."
  ].join("\n");
  var options = { to: cfg.notify, subject: subject, body: body };
  if (emailOk_(p.email)) options.replyTo = p.email;
  MailApp.sendEmail(options);
}

function ensureSheet_(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight("bold");
    sheet.setFrozenRows(1);
    return sheet;
  }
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
  var start = sheet.getLastRow() + 1;
  var values = objects.map(function (obj) {
    var row = [];
    for (var i = 0; i < existing.length; i++) row.push("");
    Object.keys(obj).forEach(function (key) {
      if (col[key] === undefined) return;
      row[col[key]] = safeCell_(obj[key]);
    });
    return row;
  });
  sheet.getRange(start, 1, values.length, existing.length).setValues(values).setWrap(true);
}

function credentialSummary_(documents) {
  return documents.filter(function (doc) { return doc.number; }).map(function (doc) {
    return doc.label + ": " + doc.number + (doc.expires ? " (expires " + doc.expires + ")" : "");
  }).join("\n");
}

function heldSummary_(documents, id) {
  var doc = findDoc_(documents, id);
  if (!doc) return "";
  if (doc.held === "no") return "States not held";
  return [doc.number, doc.expires ? "expires " + doc.expires : ""].filter(Boolean).join(", ");
}

function documentSummary_(documents) {
  return documents.map(function (doc) {
    if (doc.held === "no") return doc.label + " | states not held";
    var links = (doc.links || []).join(", ");
    return [doc.label, doc.number, doc.expires ? "expires " + doc.expires : "", links || (doc.files.length ? "on file" : "not submitted")].filter(Boolean).join(" | ");
  }).join("\n");
}

function immunizationSummary_(immunizations) {
  return immunizations.map(function (imm) {
    if (imm.choice === "decline" && imm.signature) {
      return imm.label + " | declination | " + imm.signature.signedBy + " | " + imm.signature.signedAt;
    }
    var due = imm.id === "tb" && imm.date ? "due " + addMonthsIso_(imm.date, 12) : "";
    return [imm.label, imm.date ? "date " + imm.date : "record", due, (imm.links || []).join(", ")].filter(Boolean).join(" | ");
  }).join("\n");
}

function referenceSummary_(references) {
  return references.map(function (ref, index) {
    return (index + 1) + ". " + [ref.name, ref.credentials, ref.organization, ref.phone, ref.email, ref.relationship, ref.yearsKnown + " years"].join(", ");
  }).join("\n");
}

function findDoc_(documents, id) {
  for (var i = 0; i < documents.length; i++) if (documents[i].id === id) return documents[i];
  return null;
}

function privilegesNeedFluoro_(privileges) {
  return (privileges || []).some(function (item) {
    return /fluoro|vertebroplasty|kyphoplasty/i.test(item);
  });
}

function lockDown_(file) {
  try {
    file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  } catch (err) {
    console.error(err);
    file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.VIEW);
  }
  if (isPublic_(file)) {
    fail_("The credentialing file storage is not private. The application was not kept. Please contact the administrator at " + ADMIN_EMAIL + ".");
  }
}

function isPublic_(file) {
  var access = file.getSharingAccess();
  return access === DriveApp.Access.ANYONE || access === DriveApp.Access.ANYONE_WITH_LINK;
}

function rateOk_(email) {
  try {
    var cache = CacheService.getScriptCache();
    var key = "rl_" + sha_(email.toLowerCase()).slice(0, 32);
    var count = Number(cache.get(key) || "0");
    if (count >= 5) return false;
    cache.put(key, String(count + 1), 3600);
    return true;
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
    return true;
  }
}

function sha_(text) {
  var bytes = Utilities.computeDigest(Utilities.Digest.SHA_256, text);
  return bytes.map(function (b) {
    var n = (b + 256) % 256;
    return (n < 16 ? "0" : "") + n.toString(16);
  }).join("");
}

function makeReference_() {
  var day = Utilities.formatDate(new Date(), ZONE, "yyyyMMdd");
  var token = Utilities.getUuid().replace(/-/g, "").slice(0, 8).toUpperCase();
  return "SSC-" + day + "-" + token;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.TEXT);
}

function fail_(message) {
  var err = new Error(message);
  err.clientSafe = true;
  throw err;
}

function safeCell_(value) {
  if (value === null || value === undefined) return "";
  var text = String(value);
  if (text.length > 45000) text = text.slice(0, 45000) + " [truncated]";
  if (/^[=+\-@\t\r]/.test(text)) return "'" + text;
  return text;
}

function safeName_(name) {
  var text = String(name || "").replace(/[/\\?%*:|"<>#\r\n]/g, " ").replace(/\s+/g, " ").trim();
  if (!text || text === "." || text === "..") text = "file";
  return text.slice(0, 120);
}

function oneLine_(value) {
  return String(value || "").replace(/[\r\n]+/g, " ").slice(0, 180);
}

function clip_(value, max) {
  return String(value === null || value === undefined ? "" : value).replace(/[\r\n]+/g, " ").trim().slice(0, max);
}

function requireText_(value, message, errors) {
  if (!value) errors.push(message);
}

function digits_(value) {
  return String(value || "").replace(/\D/g, "");
}

function money_(value) {
  var text = String(value === null || value === undefined ? "" : value).replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return NaN;
  return Number(text);
}

function emailOk_(value) {
  return /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(String(value || ""));
}

function stateOk_(value) {
  return /^(AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)$/.test(value);
}

function isoDateOk_(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return false;
  var parts = value.split("-");
  var date = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
  return date.toISOString().slice(0, 10) === value;
}

function addMonthsIso_(iso, months) {
  var parts = String(iso || "").split("-");
  if (parts.length !== 3) return "";
  var date = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
  var day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  var last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, last));
  return date.toISOString().slice(0, 10);
}

function addDaysIso_(iso, days) {
  var parts = String(iso || "").split("-");
  if (parts.length !== 3) return "";
  var date = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function laToday_() {
  return Utilities.formatDate(new Date(), ZONE, "yyyy-MM-dd");
}

function includesName_(signed, part) {
  var hay = String(signed || "").toLowerCase();
  var needle = String(part || "").trim().toLowerCase();
  return !!needle && hay.indexOf(needle) !== -1;
}

function npiOk_(npi) {
  if (!/^\d{10}$/.test(npi)) return false;
  var digits = ("80840" + npi).split("");
  var sum = 0;
  var alt = false;
  for (var i = digits.length - 1; i >= 0; i--) {
    var n = Number(digits[i]);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

function deaOk_(value) {
  var text = String(value || "").toUpperCase().replace(/[\s-]/g, "");
  var match = /^[A-Z]{2}(\d)(\d)(\d)(\d)(\d)(\d)(\d)$/.exec(text);
  if (!match) return false;
  var odds = Number(match[1]) + Number(match[3]) + Number(match[5]);
  var evens = (Number(match[2]) + Number(match[4]) + Number(match[6])) * 2;
  return String(odds + evens).slice(-1) === match[7];
}

function extOf_(name) {
  var match = /\.([A-Za-z0-9]+)$/.exec(String(name || ""));
  return match ? match[1].toLowerCase() : "";
}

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
