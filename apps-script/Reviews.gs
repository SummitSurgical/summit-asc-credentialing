/**
 * Privilege delineation, reviewer links, and appointment letters.
 * Reviewer addresses live in Script Properties, not in this file.
 */
/* global SUMMIT_CONFIG, physicianSupervisionPrivileges_, DriveApp, MailApp, SpreadsheetApp, PropertiesService, Utilities, ScriptApp, LockService, ADMIN_EMAIL, ZONE, PSV_FOOTER, safeName_, lockDown_, sha_, newToken_, isoDateOk_, addDaysIso_, addMonthsIso_, clip_, scheduleCombinedFile_, setApplicationCells_ */

var REVIEW_HEADERS = ["Token Hash", "Reference Number", "Stage", "Expires", "Status", "Created", "Signed At", "Signer Name", "Decisions"];
var AUDIT_HEADERS = ["Reference Number", "Stage", "Action", "Timestamp", "User Agent"];
var SUMMIT_MARK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 19 11.5" width="64" height="38"><g fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M0 9.5 L5.5 1 L11.5 9.5" stroke="#d9b8a8"/><path d="M4.5 9.5 L10.5 0 L17 9.5" stroke="#c4a090"/></g></svg>';

function personFileName_(value, title) {
  var personal = value && value.personal ? value.personal : {};
  return safeName_((personal.lastName || "Applicant") + ", " + (personal.firstName || "") + " - " + title + ".pdf");
}

function privilegeSections_(role) {
  var privileges = role && role.privileges ? role.privileges : [];
  if (role && role.privilegeForm === "first_assist" && SUMMIT_CONFIG.firstAssistGroups) {
    return SUMMIT_CONFIG.firstAssistGroups.map(function (group) {
      return { title: group.title, items: group.tasks.slice() };
    }).filter(function (section) { return section.items.length; });
  }
  var supervision = {};
  physicianSupervisionPrivileges_().forEach(function (name) { supervision[name] = true; });
  var mac = (SUMMIT_CONFIG.physicianSupervision || {}).mac;
  var clinical = [];
  var sedation = [];
  privileges.forEach(function (name) {
    if (supervision[name] || name === mac) sedation.push(name);
    else clinical.push(name);
  });
  var sections = [];
  if (clinical.length) sections.push({ title: "Clinical privileges", items: clinical });
  if (sedation.length) sections.push({ title: (SUMMIT_CONFIG.physicianSupervision || {}).section || "Sedation, Anesthesia Supervision and Fluoroscopy", items: sedation });
  return sections;
}

function requestedState_(value, name) {
  var action = "";
  (value.privilegeActions || []).forEach(function (item) { if (item && item.name === name) action = item.action; });
  if (action === "add") return { yes: true, note: "" };
  if (action === "remove") return { yes: false, note: "Applicant asked to remove this privilege." };
  if (action === "none") return { yes: false, note: "" };
  return { yes: (value.privileges || []).indexOf(name) !== -1, note: "" };
}

function privilegeLines_(value) {
  var role = SUMMIT_CONFIG.roles[value.role] || { privileges: value.privileges || [] };
  var lines = [];
  privilegeSections_(role).forEach(function (section) {
    section.items.forEach(function (name) {
      var state = requestedState_(value, name);
      lines.push({ section: section.title, name: name, requested: state.yes ? "Yes" : "No", mustDecide: !!(state.yes || state.note), note: state.note });
    });
  });
  return lines;
}

function decisionLabel_(item, stage) {
  if (!item || !item.decision) return "";
  if (item.decision === "deny") return "Denied";
  if (item.decision === "conditions") return "Approved with conditions" + (item.conditions ? ": " + item.conditions : "");
  if (item.decision === "approve") return stage === "gb" ? "Approved" : "Approved";
  return "";
}

function privilegeFormModel_(value, options) {
  options = options || {};
  var lines = privilegeLines_(value);
  var md = options.mdDecisions || {};
  var gb = options.gbDecisions || {};
  var sections = [];
  lines.forEach(function (line) {
    var section = null;
    sections.forEach(function (item) { if (item.title === line.section) section = item; });
    if (!section) { section = { title: line.section, rows: [] }; sections.push(section); }
    var mdItem = md[line.name] || {};
    var gbItem = gb[line.name] || {};
    var comment = [mdItem.comment ? "Medical Director: " + mdItem.comment : "", gbItem.comment ? "Governing Body: " + gbItem.comment : ""].filter(Boolean).join(" ");
    section.rows.push({
      name: line.name,
      note: line.note,
      requested: line.requested,
      md: decisionLabel_(mdItem, "md"),
      gb: decisionLabel_(gbItem, "gb"),
      comment: comment
    });
  });
  return {
    applicant: ((value.personal || {}).lastName || "") + ", " + ((value.personal || {}).firstName || ""),
    credentials: (value.personal || {}).credentials || "",
    specialty: value.roleLabel || "",
    applicationType: value.typeLabel || value.applicationType || "",
    role: value.role || "",
    reference: value.reference || "",
    date: options.date || "",
    generated: options.generated || "",
    sections: sections,
    attestation: SUMMIT_CONFIG.privilegeAttestation,
    applicantSignature: options.applicantSignature || (value.signatures && value.signatures.privilege) || null,
    mdSignature: options.mdSignature || null,
    gbSignature: options.gbSignature || null
  };
}

function htmlEscape_(value) {
  return String(value == null ? "" : value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function signatureSrc_(signature) {
  if (!signature) return "";
  if (typeof signature === "string") return signature.indexOf("data:image/") === 0 ? signature : "";
  if (signature.bytes) {
    try { return "data:" + (signature.mime || "image/png") + ";base64," + Utilities.base64Encode(signature.bytes); }
    catch (err) { console.error(err); return ""; }
  }
  if (signature.drawing) return signatureSrc_(signature.drawing);
  return "";
}
function signatureImg_(signature) {
  var drawing = signatureSrc_(signature);
  if (drawing.indexOf("data:image/") !== 0) return "<div class=\"line\"></div>";
  return "<img class=\"sign\" alt=\"Signature\" src=\"" + drawing.replace(/"/g, "") + "\">";
}

function privilegeFormHtml_(model) {
  var rows = "";
  model.sections.forEach(function (section) {
    rows += "<tr class=\"section\"><td colspan=\"5\">" + htmlEscape_(section.title) + "</td></tr>";
    section.rows.forEach(function (row) {
      rows += "<tr><td>" + htmlEscape_(row.name) + (row.note ? "<div class=\"note\">" + htmlEscape_(row.note) + "</div>" : "") + "</td>";
      rows += "<td class=\"center\">" + htmlEscape_(row.requested) + "</td>";
      rows += "<td>" + (row.md ? htmlEscape_(row.md) : "&nbsp;") + "</td>";
      rows += "<td>" + (row.gb ? htmlEscape_(row.gb) : "&nbsp;") + "</td>";
      rows += "<td>" + (row.comment ? htmlEscape_(row.comment) : "&nbsp;") + "</td></tr>";
    });
  });
  return "<!DOCTYPE html><html><head><meta charset=\"utf-8\"><title>Delineation of Clinical Privileges</title><style>" +
    "@page{size:letter landscape;margin:0.45in 0.45in 0.55in}" +
    "*{box-sizing:border-box}body{margin:0;font:10px/1.35 Georgia,Times New Roman,serif;color:#242424}" +
    "table.form{width:100%;border-collapse:collapse;table-layout:fixed}" +
    "thead{display:table-header-group}tr,td,th{break-inside:avoid;page-break-inside:avoid}" +
    "th,td{border:1px solid #c8bfb6;padding:4px 6px;vertical-align:top;overflow-wrap:anywhere}" +
    "th{background:#f4ebe6;font-size:9px;text-align:left}td.center,th.center{text-align:center}" +
    "col.priv{width:34%}col.req{width:10%}col.md{width:22%}col.gb{width:16%}col.com{width:18%}" +
    ".banner td{border:none;background:#fff;padding:0 0 8px}.brand{display:flex;align-items:center;gap:10px}" +
    ".word{font:700 13px Georgia,serif;letter-spacing:.08em}.title{font:700 16px Georgia,serif;margin:0}" +
    ".meta{margin:2px 0 0;color:#5c5c5c}.section td{background:#f4ebe6;font-weight:700}" +
    ".note{color:#5c5c5c;font-size:9px;margin-top:2px}.sig{margin-top:12px}.sigbox{display:inline-block;width:32%;vertical-align:top;border:1px solid #c8bfb6;min-height:92px;padding:8px;margin:0 1% 0 0}" +
    ".line{border-bottom:1px solid #242424;height:36px;margin:8px 0}.sign{height:42px;max-width:180px}.foot{margin-top:8px;color:#5c5c5c;font-size:8px}" +
    "</style></head><body><table class=\"form\"><colgroup><col class=\"priv\"><col class=\"req\"><col class=\"md\"><col class=\"gb\"><col class=\"com\"></colgroup><thead><tr class=\"banner\"><td colspan=\"5\"><div class=\"brand\">" +
    SUMMIT_MARK + "<div><p class=\"word\">SUMMIT SURGICAL CENTER</p><h1 class=\"title\">Delineation of Clinical Privileges</h1><p class=\"meta\">" +
    htmlEscape_(model.applicant) + (model.credentials ? ", " + htmlEscape_(model.credentials) : "") + " · " + htmlEscape_(model.specialty) + " · " + htmlEscape_(model.applicationType) + " · " + htmlEscape_(model.date) + "</p></div></div></td></tr>" +
    "<tr><th>Privilege</th><th class=\"center\">Requested</th><th>Medical Director: Approved / Denied / Approved with conditions</th><th>Governing Body: Approved / Denied</th><th>Comments</th></tr></thead><tbody>" +
    rows + "</tbody></table><section class=\"sig\"><p><strong>Applicant attestation.</strong> " + htmlEscape_(model.attestation) + "</p><p>Typed name: " + htmlEscape_(model.applicantSignature && model.applicantSignature.signedBy) + " · " + htmlEscape_(model.applicantSignature && model.applicantSignature.signedAt) + "</p>" +
    signatureImg_(model.applicantSignature) + "</section><section class=\"sig\"><div class=\"sigbox\"><strong>Medical Director</strong><p>Name: " + htmlEscape_(model.mdSignature && model.mdSignature.signedBy) + "</p>" + signatureImg_(model.mdSignature) + "<p>Date: " + htmlEscape_(model.mdSignature && model.mdSignature.signedAt) + "</p></div>" +
    "<div class=\"sigbox\"><strong>" + htmlEscape_(SUMMIT_CONFIG.letterTemplates.governingBodyLabel) + "</strong><p>Name: " + htmlEscape_(model.gbSignature && model.gbSignature.signedBy) + "</p>" + signatureImg_(model.gbSignature) + "<p>Date: " + htmlEscape_(model.gbSignature && model.gbSignature.signedAt) + "</p></div></section>" +
    "<p class=\"foot\">" + htmlEscape_(SUMMIT_CONFIG.limitNotice) + (model.role === "crna" ? " " + htmlEscape_(SUMMIT_CONFIG.crnaSupervisionLine) : "") + " Summit Surgical Center | " + htmlEscape_((SUMMIT_CONFIG.policy && SUMMIT_CONFIG.policy.accreditorName) || "") + " | " + htmlEscape_(model.reference) + " | " + htmlEscape_(model.applicationType) + " | " + htmlEscape_(model.generated) + " | Confidential credentialing file</p></body></html>";
}

function termMonths_(applicationType) {
  if (applicationType === "reappointment") {
    if (SUMMIT_CONFIG.reappointmentTermMonths === null || SUMMIT_CONFIG.reappointmentTermMonths === undefined || SUMMIT_CONFIG.reappointmentTermMonths === "") return SUMMIT_CONFIG.appointmentTermMonths;
    return SUMMIT_CONFIG.reappointmentTermMonths;
  }
  return SUMMIT_CONFIG.appointmentTermMonths;
}

function reviewDates_(applicationType, today, posted) {
  posted = posted || {};
  var days = SUMMIT_CONFIG.tempPrivilegesDays;
  var months = termMonths_(applicationType);
  var effective = posted.effective || today;
  var tempEnd = posted.tempEnd || (days || days === 0 ? addDaysIso_(effective, Number(days)) : "");
  var start = posted.appointmentStart || today;
  var appointmentEnd = posted.appointmentEnd || (months || months === 0 ? addMonthsIso_(start, Number(months)) : "");
  return { effective: effective, tempEnd: tempEnd, appointmentStart: start, appointmentEnd: appointmentEnd };
}

function letterHtml_(model) {
  var template = SUMMIT_CONFIG.letterTemplates[model.kind] || { title: model.kind, paragraphs: [] };
  var staffCategory = model.staffCategory || staffCategoryFor_(model.role);
  var authority = model.authority || "action by written delegation dated ___";
  var body = (template.paragraphs || []).map(function (paragraph) {
    return "<p>" + htmlEscape_(String(paragraph).replace(/\{staffCategory\}/g, staffCategory).replace(/\{authority\}/g, authority)) + "</p>";
  }).join("") + (medicalStaffRole_(model.role) && model.kind !== "temporary" ? "<p>" + htmlEscape_(SUMMIT_CONFIG.medicalStaffMembership) + "</p>" : "") + "<p>" + htmlEscape_(SUMMIT_CONFIG.limitNotice) + "</p>" + (model.role === "crna" ? "<p>" + htmlEscape_(SUMMIT_CONFIG.crnaSupervisionLine) + "</p>" : "");
  var rows = (model.lines || []).map(function (line) {
    return "<tr><td>" + htmlEscape_(line.name) + "</td><td>" + htmlEscape_(line.status) + "</td><td>" + htmlEscape_(line.conditions || "") + "</td></tr>";
  }).join("");
  return "<!DOCTYPE html><html><head><meta charset=\"utf-8\"><style>@page{size:letter;margin:0.7in}body{font:12px/1.45 Georgia,serif;color:#242424}h1{font-size:18px;margin:8px 0}.meta{color:#5c5c5c}table{width:100%;border-collapse:collapse;margin:12px 0}td,th{border:1px solid #c8bfb6;padding:6px;vertical-align:top;overflow-wrap:anywhere}th{background:#f4ebe6}.sigbox{display:inline-block;width:46%;border:1px solid #c8bfb6;min-height:90px;padding:8px;margin-right:2%}.sign{height:42px}</style></head><body>" +
    "<div>" + SUMMIT_MARK + "</div><p class=\"word\" style=\"letter-spacing:.08em;font-weight:700\">SUMMIT SURGICAL CENTER</p><h1>" + htmlEscape_(template.title) + "</h1><p class=\"meta\">" + htmlEscape_(model.applicant) + (model.credentials ? ", " + htmlEscape_(model.credentials) : "") + "<br>" + htmlEscape_(model.specialty) + "<br>" + htmlEscape_(model.date) + "</p>" +
    body + "<p><strong>Staff category.</strong> " + htmlEscape_(model.specialty) + "</p><p><strong>Dates.</strong> " + htmlEscape_(model.dateLine) + "</p><table><thead><tr><th>Privilege</th><th>Status</th><th>Conditions</th></tr></thead><tbody>" + rows + "</tbody></table>" +
    (model.kind === "temporary" ? "<div class=\"sigbox\"><strong>" + htmlEscape_(SUMMIT_CONFIG.letterTemplates.administratorLabel) + "</strong><p>" + htmlEscape_(model.administratorSignature && model.administratorSignature.signedBy) + "</p>" + signatureImg_(model.administratorSignature) + "<p>" + htmlEscape_(model.administratorSignature && model.administratorSignature.signedAt) + "</p></div>" : "") +
    "<div class=\"sigbox\"><strong>" + htmlEscape_(SUMMIT_CONFIG.letterTemplates.medicalDirectorLabel) + "</strong><p>" + htmlEscape_(model.mdSignature && model.mdSignature.signedBy) + "</p>" + signatureImg_(model.mdSignature) + "<p>" + htmlEscape_(model.mdSignature && model.mdSignature.signedAt) + "</p></div>" +
    "<div class=\"sigbox\"><strong>" + htmlEscape_(SUMMIT_CONFIG.letterTemplates.governingBodyLabel) + "</strong><p>" + htmlEscape_(model.gbSignature && model.gbSignature.signedBy) + "</p>" + signatureImg_(model.gbSignature) + "<p>" + htmlEscape_(model.gbSignature && model.gbSignature.signedAt) + "</p></div>" +
    "<p class=\"meta\">Summit Surgical Center | " + htmlEscape_((SUMMIT_CONFIG.policy && SUMMIT_CONFIG.policy.accreditorName) || "") + " | " + htmlEscape_(model.reference) + " | " + htmlEscape_(model.applicationType) + " | " + htmlEscape_(model.generated) + "</p></body></html>";
}

function htmlToPdfBlob_(html, filename) {
  var pdf = Utilities.newBlob(html, "text/html", "form.html").getAs("application/pdf");
  pdf.setName(filename);
  return pdf;
}

function saveTemporaryLetter_(folder, value) {
  if (!value || value.applicationType !== "initial") return "";
  var dates = reviewDates_("initial", Utilities.formatDate(new Date(), ZONE, "yyyy-MM-dd"), {});
  var lines = privilegeLines_(value).filter(function (line) { return line.requested === "Yes" || line.note; }).map(function (line) {
    return { name: line.name, status: "Requested", conditions: "" };
  });
  var model = letterModel_(value, "temporary", dates, lines, null, null);
  try {
    var created = folder.createFile(htmlToPdfBlob_(letterHtml_(model), personFileName_(value, "Temporary Privileges (draft)")));
    lockDown_(created);
    return created.getUrl();
  } catch (err) { console.error(err); return ""; }
}

function letterModel_(value, kind, dates, lines, mdSignature, gbSignature) {
  var dateLine = kind === "temporary" ? "Effective " + dates.effective + " through " + dates.tempEnd : "Start " + dates.appointmentStart + " through " + dates.appointmentEnd;
  return {
    kind: kind, applicant: (value.personal.lastName || "") + ", " + (value.personal.firstName || ""),
    credentials: value.personal.credentials || "", specialty: value.roleLabel || "",
    date: dates.appointmentStart || dates.effective || "", dateLine: dateLine, lines: lines,
    reference: value.reference, applicationType: value.typeLabel || value.applicationType, generated: dates.generated || "",
    role: value.role, staffCategory: staffCategoryFor_(value.role), authority: dates.authority || "",
    mdSignature: mdSignature, gbSignature: gbSignature, administratorSignature: dates.administratorSignature || null
  };
}

function saveReviewSnapshot_(folder, value) {
  try {
    var snapshot = {
      reference: value.reference, applicationType: value.applicationType, typeLabel: value.typeLabel,
      role: value.role, roleLabel: value.roleLabel,
      personal: { firstName: value.personal.firstName, lastName: value.personal.lastName, credentials: value.personal.credentials, email: value.personal.email },
      privileges: value.privileges || [], privilegeActions: value.privilegeActions || [],
      otherProcedures: value.otherProcedures || "", fluoroscopy: { views: value.fluoroViews || [], procedures: value.fluoroProcs || [] },
      firstAssist: value.firstAssist || null, engagement: value.personal.engagement || "", crnaRestrictions: value.personal.crnaRestrictions || "",
      staffCategory: staffCategoryFor_(value.role), privilegedPracticeSummary: value.privilegedPracticeSummary || "",
      applicantSignature: value.signatures && value.signatures.privilege ? value.signatures.privilege : null
    };
    var created = folder.createFile(Utilities.newBlob(JSON.stringify(snapshot), "application/json", "review-snapshot.json"));
    lockDown_(created);
  } catch (err) { console.error(err); }
}

function reviewerProps_() {
  var props = PropertiesService.getScriptProperties();
  return {
    mdEmail: String(props.getProperty("MEDICAL_DIRECTOR_EMAIL") || "").trim(),
    gbEmail: String(props.getProperty("GOVERNING_BODY_CHAIR_EMAIL") || "").trim(),
    mdName: String(props.getProperty("MEDICAL_DIRECTOR_NAME") || "").trim(),
    gbName: String(props.getProperty("GOVERNING_BODY_CHAIR_NAME") || "").trim(),
    administratorEmail: String(props.getProperty("ADMINISTRATOR_EMAIL") || "").trim()
  };
}

function reviewersConfigured_(props) {
  return !!(props && props.mdEmail && props.gbEmail);
}

function reviewMailSubject_(roleLabel, reference) {
  return "Summit Surgical Center - " + roleLabel + " review - " + reference;
}

function noticesAfter_(stage, applicationType) {
  var letter = applicationType === "initial" || applicationType === "reappointment";
  if (stage === "md") return applicationType === "initial" ? [{ to: "administrator", stage: "administrator" }] : [{ to: "governing", stage: "gb" }];
  if (stage === "administrator") return [{ to: "governing", stage: "gb" }];
  if (stage === "gb") {
    var notes = [{ to: "admin", stage: "delineation" }];
    if (letter) notes.push({ to: "medical", stage: "md_letter" });
    return notes;
  }
  if (stage === "md_letter") return [{ to: "admin", stage: "letter" }];
  return [];
}

function signerNameOk_(name) {
  var parts = String(name || "").trim().split(/\s+/);
  return parts.length >= 2 && parts[0] && parts[parts.length - 1];
}

function validateReviewSubmission_(stage, lines, body) {
  var errors = [];
  var decisions = body && body.decisions ? body.decisions : {};
  if (stage === "md" || stage === "gb") {
    lines.forEach(function (line) {
      if (!line.mustDecide) return;
      var item = decisions[line.name] || {};
      if (stage === "gb") {
        if (item.decision !== "approve" && item.decision !== "deny") errors.push("Choose Approve or Deny for each requested privilege.");
      } else if (item.decision !== "approve" && item.decision !== "deny" && item.decision !== "conditions") {
        errors.push("Choose a decision for each requested privilege.");
      } else if (item.decision === "conditions" && !clip_(item.conditions, 500)) {
        errors.push("Enter the conditions for each conditional approval.");
      }
      if (stage === "gb" && body && body.mdDecisions) {
        var prior = (body.mdDecisions[line.name] || {}).decision || "";
        if (prior && item.decision && prior !== item.decision && !clip_(item.rationale, 500)) errors.push("Explain why the Governing Body decision differs for " + line.name + ".");
      }
    });
  }
  if (stage === "md" || stage === "gb") {
    if (!body || body.conflictCheck !== true) errors.push("Confirm that you have no financial or personal relationship with this applicant that would affect your review.");
    if (reviewerBlocked_(body && body.reviewerEmail, body && body.applicantEmail)) errors.push("A reviewer cannot use the applicant's email address.");
  }
  if (stage === "md") {
    if (!body || (body.mdRecommendation !== "Accept" && body.mdRecommendation !== "Defer" && body.mdRecommendation !== "Reject")) errors.push("Choose Accept, Defer, or Reject.");
    if (body && (body.mdRecommendation === "Defer" || body.mdRecommendation === "Reject") && !clip_(body.mdRationale, 20)) errors.push("Enter the reason for a deferral or rejection.");
    if (body && body.needsFluoroReview && body.fluoroscopyReview !== true) errors.push("Confirm the fluoroscopy or radiology qualification review.");
  }
  if (stage === "gb") {
    if (!body || (body.gbAction !== "accept" && body.gbAction !== "refer")) errors.push("Accept the Medical Director recommendation or refer it back.");
    if (body && body.gbAction === "refer" && !clip_(body.gbReferReason, 20)) errors.push("Enter the reason for referring the recommendation back.");
    if (body && (body.governingBodyAuthority !== "delegation" && body.governingBodyAuthority !== "meeting")) errors.push("Choose the governing body authority for this decision.");
    if (body && !isoDateOk_(body.authorityDate)) errors.push("Enter the delegation or meeting date.");
  }
  if (stage === "administrator" && (!body || body.conferenceWithMedicalDirector !== true)) errors.push("Confirm that you conferred with the Medical Director before this grant.");
  if (body && body.needsTempDates && (!isoDateOk_(body.effective) || !isoDateOk_(body.tempEnd) || body.tempEnd < body.effective)) {
    errors.push("Enter a temporary privileges effective date and an end date on or after it.");
  }
  if (body && body.needsAppointmentEnd && !isoDateOk_(body.appointmentEnd)) errors.push("Enter the appointment end date.");
  if (!signerNameOk_(body && body.signedBy)) errors.push("Type your first and last name.");
  if (!body || String(body.drawing || "").indexOf("data:image/png") !== 0) errors.push("Draw your signature.");
  if (!body || body.attested !== true) errors.push("Confirm the attestation.");
  return errors;
}

function approvedForLetter_(lines, mdDecisions, gbDecisions) {
  return lines.filter(function (line) {
    if (!line.mustDecide && line.requested !== "Yes") return false;
    var gb = gbDecisions[line.name] || {};
    var md = mdDecisions[line.name] || {};
    return gb.decision === "approve" && md.decision !== "deny";
  }).map(function (line) {
    var md = mdDecisions[line.name] || {};
    return { name: line.name, status: "Approved", conditions: md.decision === "conditions" ? md.conditions : "" };
  });
}

function adminOk_(given) {
  try {
    var expected = "";
    try { expected = PropertiesService.getScriptProperties().getProperty("ADMIN_TOKEN") || ""; } catch (err) { console.error(err); return false; }
    return secretEqual_(given, expected);
  } catch (err) {
    console.error(err);
    return false;
  }
}

function secretEqual_(given, expected) {
  var left = given == null ? "" : String(given);
  var right = expected == null ? "" : String(expected);
  if (!left || !right || left.length !== right.length) return false;
  var diff = 0;
  for (var i = 0; i < left.length; i++) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

function reviewSheet_(cfg) {
  var ss = SpreadsheetApp.openById(cfg.sheetId);
  var sheet = ss.getSheetByName("Reviews");
  if (!sheet) {
    sheet = ss.insertSheet("Reviews");
    sheet.getRange(1, 1, 1, REVIEW_HEADERS.length).setValues([REVIEW_HEADERS]).setFontWeight("bold");
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function auditReview_(cfg, reference, stage, action, userAgent) {
  try {
    var ss = SpreadsheetApp.openById(cfg.sheetId);
    var sheet = ss.getSheetByName("Review Audit");
    if (!sheet) {
      sheet = ss.insertSheet("Review Audit");
      sheet.getRange(1, 1, 1, AUDIT_HEADERS.length).setValues([AUDIT_HEADERS]).setFontWeight("bold");
      sheet.setFrozenRows(1);
    }
    sheet.appendRow([reference, stage, action, new Date().toISOString(), clip_(userAgent, 300)]);
  } catch (err) { console.error(err); }
}

function setApplicationCells_(cfg, reference, record) {
  var sheet = SpreadsheetApp.openById(cfg.sheetId).getSheetByName("Applications");
  if (!sheet || sheet.getLastRow() < 2) return;
  var width = Math.max(sheet.getLastColumn(), 1);
  var headers = sheet.getRange(1, 1, 1, width).getValues()[0].map(function (header) { return String(header || ""); });
  Object.keys(record).forEach(function (key) {
    if (headers.indexOf(key) !== -1) return;
    headers.push(key);
    sheet.getRange(1, headers.length).setValue(key).setFontWeight("bold");
  });
  var refCol = headers.indexOf("Reference Number");
  if (refCol < 0) return;
  var refs = sheet.getRange(2, refCol + 1, sheet.getLastRow() - 1, 1).getValues();
  for (var i = refs.length - 1; i >= 0; i--) {
    if (String(refs[i][0]) !== reference) continue;
    Object.keys(record).forEach(function (key) {
      var col = headers.indexOf(key);
      if (col >= 0) sheet.getRange(i + 2, col + 1).setValue(record[key]);
    });
    return;
  }
}

function applicationRecord_(cfg, reference) {
  var sheet = SpreadsheetApp.openById(cfg.sheetId).getSheetByName("Applications");
  if (!sheet || sheet.getLastRow() < 2) return null;
  var values = sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getValues();
  var headers = values[0].map(function (header) { return String(header || ""); });
  var refCol = headers.indexOf("Reference Number");
  for (var i = values.length - 1; i >= 1; i--) {
    if (String(values[i][refCol]) !== reference) continue;
    var record = { _row: i + 1 };
    headers.forEach(function (header, index) { if (header) record[header] = values[i][index]; });
    return record;
  }
  return null;
}

function folderFromRecord_(record) {
  var id = String(record["Drive Folder Id"] || "");
  if (!id) {
    var match = String(record["Drive Folder URL"] || "").match(/folders\/([A-Za-z0-9_-]+)/);
    id = match ? match[1] : "";
  }
  if (!id) return null;
  try { return DriveApp.getFolderById(id); } catch (err) { console.error(err); return null; }
}

function readSnapshot_(folder) {
  if (!folder) return null;
  var files = folder.getFilesByName("review-snapshot.json");
  if (!files.hasNext()) return null;
  try { return JSON.parse(files.next().getBlob().getDataAsString()); } catch (err) { console.error(err); return null; }
}

function openReview_(cfg, reference, stage) {
  var sheet = reviewSheet_(cfg);
  if (sheet.getLastRow() < 2) return null;
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues();
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var col = {};
  headers.forEach(function (header, index) { col[String(header)] = index; });
  for (var i = values.length - 1; i >= 0; i--) {
    if (String(values[i][col["Reference Number"]]) === reference && String(values[i][col.Stage]) === stage && String(values[i][col.Status]) === "Open") {
      return { row: i + 2, hash: String(values[i][col["Token Hash"]] || "") };
    }
  }
  return null;
}

function writeReviewRow_(cfg, row) {
  var sheet = reviewSheet_(cfg);
  sheet.appendRow([row.hash, row.reference, row.stage, row.expires, "Open", row.created, "", "", ""]);
}

function reviewExpires_() {
  var date = new Date();
  date.setDate(date.getDate() + 30);
  return Utilities.formatDate(date, ZONE, "yyyy-MM-dd");
}

function sendRoleMail_(cfg, email, roleLabel, reference, token, record) {
  var link = String(PORTAL_URL || "").replace(/\/+$/, "") + "/?review=" + token;
  var who = ((record["Last Name"] || "") + ", " + (record["First Name"] || "")).replace(/^, /, "");
  var body = [
    "Summit Surgical Center",
    "",
    "You are asked to complete the " + roleLabel + " step for this credentialing file.",
    "",
    "Applicant: " + who,
    "Specialty: " + (record.Role || ""),
    "Reference: " + reference,
    "",
    link,
    "",
    "This link expires in 30 days. It belongs only to the " + roleLabel + " step. The next step is sent only after this step is signed.",
    "",
    "Summit Surgical Center"
  ].join("\n");
  MailApp.sendEmail({
    to: email,
    subject: reviewMailSubject_(roleLabel, reference),
    body: body,
    name: "Summit Surgical Center Credentialing",
    replyTo: cfg.notify || ADMIN_EMAIL
  });
}

function startReview_(cfg, params) {
  if (!adminOk_(params.adminToken)) return { status: "error", message: "The administrator token was not accepted." };
  var reference = String(params.reference || "").trim();
  if (!reference) return { status: "error", message: "Enter a reference number." };
  var record = null;
  try { record = applicationRecord_(cfg, reference); } catch (err) { console.error(err); record = null; }
  if (!record) return { status: "error", message: "That reference number was not found." };
  var facts = reviewFactsFromRecord_(record);
  var rows = loadVerificationRows_(cfg, reference);
  var peers = loadPeerRows_(cfg, reference);
  var gate = reviewGateFromRows_(rows, peers, {
    dea: facts.dea, board: facts.board,
    npdbRequired: facts.npdbRequired,
    peerCount: facts.peerCount, checklist: []
  });
  if (gate.missing.length) {
    if (params.override === "yes") {
      if (!clip_(params.overrideReason, 500)) return { status: "error", message: "Enter the reason for overriding the verification gate." };
      auditReview_(cfg, reference, "md", "override " + clip_(params.overrideReason, 300), "");
    } else return { status: "error", message: gate.message, errors: gate.missing };
  }
  if (peerInvitesEnabled_() && String(record["Peer Invites Sent"] || "") !== "Yes") {
    try { sendPeerInvites_(cfg, reference, false); } catch (err) { console.error(err); }
  }
  return beginStage_(cfg, reference, "md");
}

function beginStage_(cfg, reference, stage) {
  var record = applicationRecord_(cfg, reference);
  if (!record) return { status: "error", message: "That reference number was not found." };
  var props = reviewerProps_();
  if (!reviewersConfigured_(props)) {
    setApplicationCells_(cfg, reference, { "Privilege Review Status": "Reviewer not configured" });
    return { status: "ok", review: "Reviewer not configured" };
  }
  if (openReview_(cfg, reference, stage)) return { status: "ok", review: "Already waiting on " + stage };
  var token = newToken_();
  var hash = sha_(token);
  if (!hash) return { status: "error", message: "The review link could not be created." };
  writeReviewRow_(cfg, { hash: hash, reference: reference, stage: stage, expires: reviewExpires_(), created: Utilities.formatDate(new Date(), ZONE, "yyyy-MM-dd") });
  var roleLabel = stage === "gb" ? "Governing Body Chair" : (stage === "administrator" ? "Administrator temporary privileges" : (stage === "md_letter" ? "Medical Director appointment letter" : "Medical Director"));
  var email = stage === "gb" ? props.gbEmail : (stage === "administrator" ? (props.administratorEmail || cfg.notify) : props.mdEmail);
  sendRoleMail_(cfg, email, roleLabel, reference, token, record);
  var status = stage === "md" ? "Awaiting Medical Director" : (stage === "administrator" ? "Awaiting Administrator" : (stage === "gb" ? "Awaiting Governing Body" : "Awaiting Medical Director letter"));
  setApplicationCells_(cfg, reference, { "Privilege Review Status": status, Status: stage === "md" ? "Ready for Medical Director review" : record.Status });
  return { status: "ok", review: roleLabel + " email sent" };
}

function findTokenRow_(cfg, token) {
  var hash = sha_(token);
  if (!hash) return null;
  var sheet = reviewSheet_(cfg);
  if (sheet.getLastRow() < 2) return null;
  var values = sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getValues();
  var headers = values[0];
  var col = {};
  headers.forEach(function (header, index) { col[String(header)] = index; });
  for (var i = values.length - 1; i >= 1; i--) {
    if (String(values[i][col["Token Hash"]]) !== hash) continue;
    return {
      row: i + 1,
      hash: hash,
      reference: String(values[i][col["Reference Number"]] || ""),
      stage: String(values[i][col.Stage] || ""),
      expires: String(values[i][col.Expires] || ""),
      status: String(values[i][col.Status] || ""),
      decisions: String(values[i][col.Decisions] || ""),
      signer: String(values[i][col["Signer Name"]] || ""),
      signedAt: String(values[i][col["Signed At"]] || "")
    };
  }
  return null;
}

function reviewPayload_(cfg, token) {
  if (!/^[A-Za-z0-9]{32,128}$/.test(token)) return { status: "error", message: "This review link is not valid." };
  var row = findTokenRow_(cfg, token);
  if (!row) return { status: "error", message: "This review link is not valid." };
  var today = Utilities.formatDate(new Date(), ZONE, "yyyy-MM-dd");
  if (row.expires && row.expires < today) return { status: "error", message: "This review link has expired." };
  var record = applicationRecord_(cfg, row.reference);
  if (!record) return { status: "error", message: "This review link is not valid." };
  var snapshot = readSnapshot_(folderFromRecord_(record));
  if (!snapshot) return { status: "error", message: "The privilege list for this application could not be read." };
  auditReview_(cfg, row.reference, row.stage, "view", "");
  var lines = privilegeLines_(snapshot);
  var mdSaved = savedDecision_(cfg, row.reference, "md");
  var gbSaved = savedDecision_(cfg, row.reference, "gb");
  lines.forEach(function (line) {
    line.mdDecision = decisionLabel_((mdSaved.decisions || {})[line.name], "md");
    line.gbDecision = decisionLabel_((gbSaved.decisions || {})[line.name], "gb");
  });
  var dates = reviewDates_(snapshot.applicationType, today, {});
  var props = reviewerProps_();
  return {
    status: row.status === "Signed" ? "signed" : "open",
    stage: row.stage,
    roleLabel: row.stage === "gb" ? "Governing Body Chair" : "Medical Director",
    reference: row.reference,
    applicant: (snapshot.personal.lastName || "") + ", " + (snapshot.personal.firstName || ""),
    credentials: snapshot.personal.credentials || "",
    specialty: snapshot.roleLabel || record.Role || "",
    applicationType: snapshot.typeLabel || snapshot.applicationType,
    expires: row.expires,
    lines: lines,
    showTemporary: snapshot.applicationType === "initial" && (row.stage === "md" || row.stage === "gb"),
    showAppointmentEnd: (snapshot.applicationType === "initial" || snapshot.applicationType === "reappointment") && row.stage === "gb",
    effective: dates.effective,
    tempEnd: dates.tempEnd,
    appointmentStart: dates.appointmentStart,
    appointmentEnd: dates.appointmentEnd,
    files: listReviewFiles_(folderFromRecord_(record)),
    nameHint: row.stage === "gb" ? props.gbName : props.mdName,
    letter: row.stage === "md_letter" ? SUMMIT_CONFIG.letterTemplates[snapshot.applicationType === "reappointment" ? "reappointment" : "initial"] : null
  };
}

function listReviewFiles_(folder) {
  var out = [];
  if (!folder) return out;
  var files = folder.getFiles();
  while (files.hasNext()) {
    var file = files.next();
    var name = file.getName();
    if (name === "review-snapshot.json" || name.indexOf("combine-state") === 0) continue;
    out.push({ id: file.getId(), name: name });
  }
  return out;
}

function reviewFile_(cfg, token, fileId) {
  var row = findTokenRow_(cfg, token);
  if (!row || (row.expires && row.expires < Utilities.formatDate(new Date(), ZONE, "yyyy-MM-dd"))) return { status: "error", message: "This review link is not valid." };
  var record = applicationRecord_(cfg, row.reference);
  var folder = folderFromRecord_(record || {});
  if (!folder) return { status: "error", message: "The file could not be opened." };
  var file;
  try { file = DriveApp.getFileById(fileId); } catch (err) { console.error(err); return { status: "error", message: "The file could not be opened." }; }
  var parents = file.getParents();
  var allowed = false;
  while (parents.hasNext()) if (parents.next().getId() === folder.getId()) allowed = true;
  if (!allowed) return { status: "error", message: "The file could not be opened." };
  if (file.getSize() > 8 * 1024 * 1024) return { status: "error", message: "This file is too large to open from the review page." };
  return { status: "file", name: file.getName(), mime: file.getMimeType(), data: Utilities.base64Encode(file.getBlob().getBytes()) };
}

function signReview_(cfg, data) {
  data = data || {};
  var token = String(data.token || "");
  var row = findTokenRow_(cfg, token);
  if (!row) return { status: "error", message: "This review link is not valid." };
  if (row.status === "Signed") return { status: "signed", stage: row.stage, already: true };
  var record = applicationRecord_(cfg, row.reference);
  var folder = folderFromRecord_(record || {});
  var snapshot = readSnapshot_(folder);
  if (!snapshot) return { status: "error", message: "The privilege list for this application could not be read." };
  var lines = privilegeLines_(snapshot);
  data.needsTempDates = snapshot.applicationType === "initial" && (row.stage === "md" || row.stage === "gb");
  data.needsAppointmentEnd = (snapshot.applicationType === "initial" || snapshot.applicationType === "reappointment") && (row.stage === "gb" || row.stage === "md_letter");
  data.applicantEmail = (record && record.Email) || (snapshot.personal && snapshot.personal.email) || "";
  if (row.stage === "gb") data.mdDecisions = (savedDecision_(cfg, row.reference, "md").decisions) || {};
  var errors = validateReviewSubmission_(row.stage, lines, data);
  if (errors.length) return { status: "error", message: errors[0], errors: errors };
  var sheet = reviewSheet_(cfg);
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var col = {};
  headers.forEach(function (header, index) { col[String(header)] = index; });
  var signedAt = new Date().toISOString();
  var stored = JSON.stringify({ decisions: data.decisions || {}, mdRecommendation: data.mdRecommendation || "", mdRationale: data.mdRationale || "", gbAction: data.gbAction || "", gbReferReason: data.gbReferReason || "", effective: data.effective || "", tempEnd: data.tempEnd || "", appointmentEnd: data.appointmentEnd || "", tempGrants: data.tempGrants || {}, drawing: data.drawing, signedBy: data.signedBy, signedAt: signedAt });
  sheet.getRange(row.row, col.Status + 1).setValue("Signed");
  sheet.getRange(row.row, col["Signed At"] + 1).setValue(signedAt);
  sheet.getRange(row.row, col["Signer Name"] + 1).setValue(clip_(data.signedBy, 120));
  sheet.getRange(row.row, col.Decisions + 1).setValue(stored);
  auditReview_(cfg, row.reference, row.stage, "sign", data.userAgent);
  applyReviewMilestone_(cfg, record, folder, snapshot, row.stage, data, signedAt);
  return { status: "signed", stage: row.stage };
}

function savedDecision_(cfg, reference, stage) {
  var sheet = reviewSheet_(cfg);
  if (sheet.getLastRow() < 2) return {};
  var values = sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getValues();
  var headers = values[0];
  var col = {};
  headers.forEach(function (header, index) { col[String(header)] = index; });
  for (var i = values.length - 1; i >= 1; i--) {
    if (String(values[i][col["Reference Number"]]) !== reference || String(values[i][col.Stage]) !== stage || String(values[i][col.Status]) !== "Signed") continue;
    try { return JSON.parse(values[i][col.Decisions] || "{}"); } catch (err) { console.error(err); return {}; }
  }
  return {};
}

function signatureFromDecision_(saved) {
  if (!saved || !saved.signedBy) return null;
  return { signedBy: saved.signedBy, signedAt: saved.signedAt, drawing: saved.drawing };
}

function applyReviewMilestone_(cfg, record, folder, snapshot, stage, data, signedAt) {
  var md = savedDecision_(cfg, snapshot.reference, "md");
  var gb = stage === "gb" || stage === "md_letter" ? savedDecision_(cfg, snapshot.reference, "gb") : {};
  if (stage === "gb") gb = savedDecision_(cfg, snapshot.reference, "gb");
  var mdDecisions = (md.decisions || {});
  var gbDecisions = (gb.decisions || {});
  var when = Utilities.formatDate(new Date(signedAt), ZONE, "MMMM d, yyyy h:mm a z");
  var day = Utilities.formatDate(new Date(signedAt), ZONE, "yyyy-MM-dd");
  var value = {
    reference: snapshot.reference, applicationType: snapshot.applicationType, typeLabel: snapshot.typeLabel,
    role: snapshot.role, roleLabel: snapshot.roleLabel, personal: snapshot.personal,
    privileges: snapshot.privileges, privilegeActions: snapshot.privilegeActions,
    signatures: { privilege: snapshot.applicantSignature }
  };
  if (stage === "md" || stage === "gb") {
    var suffix = stage === "md" ? "Delineation of Privileges - Medical Director signed" : "Delineation of Privileges - Final approved";
    writeFormPdf_(folder, value, personFileName_(value, suffix), {
      date: day, generated: when, mdDecisions: mdDecisions, gbDecisions: gbDecisions,
      mdSignature: signatureFromDecision_(md), gbSignature: stage === "gb" ? signatureFromDecision_(gb) : null
    });
  }
  var approved = 0;
  var denied = 0;
  privilegeLines_(value).forEach(function (line) {
    if (!line.mustDecide) return;
    var decision = (stage === "md" ? mdDecisions : gbDecisions)[line.name] || {};
    if (decision.decision === "deny") denied++;
    else if (decision.decision) approved++;
  });
  var cells = {};
  if (stage === "md") {
    cells["Medical Director Decision Date"] = day;
    cells["Privilege Review Status"] = snapshot.applicationType === "initial" ? "Awaiting Administrator" : "Awaiting Governing Body";
    if (data.mdRecommendation === "Defer") cells["Deferral Due"] = deferralDue_(day);
    cells["Privileges Approved"] = approved;
    cells["Privileges Denied"] = denied;
  }
  if (stage === "administrator") {
    cells["Privilege Review Status"] = "Awaiting Governing Body";
    cells["Temporary Privileges Letter"] = "Administrator signed";
    try {
      appendGbMinutes_(cfg, { reference: snapshot.reference, applicant: (snapshot.personal.lastName || "") + ", " + (snapshot.personal.firstName || ""), action: "Temporary privileges granted", recordedAt: when, note: "Granted by the Administrator after conference with the Medical Director. Record at the next Governing Body meeting." });
    } catch (err) { console.error(err); }
  }
  if (stage === "gb") {
    cells["Governing Body Decision Date"] = day;
    cells["Privilege Review Status"] = "Final";
    cells.Status = "Governing Body signed";
    cells["Privileges Approved"] = approved;
    cells["Privileges Denied"] = denied;
    try {
      syncPrivilegeRoster_(cfg, {
        type: snapshot.applicationType === "reappointment" ? "reappointment" : (snapshot.applicationType === "change" ? "change" : "initial"),
        name: (snapshot.personal.lastName || "") + ", " + (snapshot.personal.firstName || ""),
        role: snapshot.roleLabel, roleId: snapshot.role, reference: snapshot.reference, granted: day, expires: data.appointmentEnd || "",
        staffCategory: staffCategoryFor_(snapshot.role),
        lines: privilegeLines_(value).filter(function (line) { return line.mustDecide; }).map(function (line) {
          var decision = (gbDecisions[line.name] || {});
          return { name: line.name, action: decision.decision === "deny" ? "remove" : "add", status: decision.decision === "deny" ? "Denied" : "Approved", conditions: (mdDecisions[line.name] || {}).conditions || "" };
        })
      });
    } catch (err) { console.error(err); }
  }
  if (snapshot.applicationType === "initial" && (stage === "md" || stage === "gb")) {
    var dates = reviewDates_("initial", day, { effective: data.effective, tempEnd: data.tempEnd });
    var grants = privilegeLines_(value).filter(function (line) { return line.mustDecide; }).map(function (line) {
      var grant = !data.tempGrants || data.tempGrants[line.name] !== false;
      return { name: line.name, status: grant ? "Granted" : "Not granted", conditions: "" };
    });
    var tempName = stage === "gb" ? "Temporary Privileges - Final" : "Temporary Privileges - Medical Director signed";
    writeLetterPdf_(folder, value, "temporary", dates, grants, personFileName_(value, tempName), signatureFromDecision_(md), stage === "gb" ? signatureFromDecision_(gb) : null, when);
    cells["Temporary Privileges Letter"] = stage === "gb" ? "Signed" : "Medical Director signed";
  }
  if (stage === "gb" && (snapshot.applicationType === "initial" || snapshot.applicationType === "reappointment")) {
    var kind = appointmentLetterKind_(snapshot.role, snapshot.applicationType);
    var end = data.appointmentEnd || reviewDates_(snapshot.applicationType, day, {}).appointmentEnd;
    var letterLines = approvedForLetter_(privilegeLines_(value), mdDecisions, gbDecisions);
    writeLetterPdf_(folder, value, kind, { appointmentStart: day, appointmentEnd: end, generated: when }, letterLines, personFileName_(value, (kind === "reappointment" ? "Reappointment" : "Initial Appointment") + " - Governing Body signed"), null, signatureFromDecision_(gb), when);
    cells["Appointment Letter"] = "Awaiting Medical Director";
  }
  if (stage === "md_letter") {
    var gbSaved = savedDecision_(cfg, snapshot.reference, "gb");
    var kind2 = appointmentLetterKind_(snapshot.role, snapshot.applicationType);
    var finalLines = approvedForLetter_(privilegeLines_(value), (savedDecision_(cfg, snapshot.reference, "md").decisions || {}), (gbSaved.decisions || {}));
    var finalEnd = data.appointmentEnd || gbSaved.appointmentEnd || reviewDates_(snapshot.applicationType, day, {}).appointmentEnd;
    var link = writeLetterPdf_(folder, value, kind2, { appointmentStart: (gbSaved.signedAt || signedAt).slice(0, 10), appointmentEnd: finalEnd, generated: when }, finalLines, personFileName_(value, (kind2 === "reappointment" ? "Reappointment" : "Initial Appointment") + " - Final"), signatureFromDecision_(savedDecision_(cfg, snapshot.reference, "md_letter").signedBy ? savedDecision_(cfg, snapshot.reference, "md_letter") : { signedBy: data.signedBy, signedAt: signedAt, drawing: data.drawing }), signatureFromDecision_(gbSaved), when);
    cells["Appointment Letter"] = "Signed";
    cells["Privilege Review Status"] = "Final";
    try { mailAdmin_(cfg, snapshot.reference, "The appointment letter is signed.", link); } catch (err) { console.error(err); }
  }
  if (Object.keys(cells).length) setApplicationCells_(cfg, snapshot.reference, cells);
  noticesAfter_(stage, snapshot.applicationType).forEach(function (notice) {
    if (notice.to === "administrator") beginStage_(cfg, snapshot.reference, "administrator");
    else if (notice.to === "governing") beginStage_(cfg, snapshot.reference, "gb");
    else if (notice.to === "medical") beginStage_(cfg, snapshot.reference, "md_letter");
    else if (notice.stage === "delineation") {
      try {
        var mdSavedNotice = savedDecision_(cfg, snapshot.reference, "md");
        var reminder = adverseActionNotice_(mdSavedNotice.mdRecommendation, mdSavedNotice.decisions) ? " " + adverseMailSentence_() : "";
        mailAdmin_(cfg, snapshot.reference, "The Governing Body Chair signed the delineation." + reminder, "");
      } catch (err) { console.error(err); }
    }
  });
  try { scheduleCombinedFile_(snapshot.reference); } catch (err) { console.error(err); }
}

function writeFormPdf_(folder, value, filename, options) {
  try {
    var model = privilegeFormModel_(value, options);
    model.date = options.date;
    model.generated = options.generated;
    var created = folder.createFile(htmlToPdfBlob_(privilegeFormHtml_(model), filename));
    lockDown_(created);
    setApplicationCellsSafe_(folder, value.reference, { "Delineation PDF": created.getUrl() });
    return created.getUrl();
  } catch (err) { console.error(err); return ""; }
}

function setApplicationCellsSafe_(folder, reference, record) {
  try {
    var props = PropertiesService.getScriptProperties();
    var sheetId = props.getProperty("TRACKER_SHEET_ID");
    if (sheetId) setApplicationCells_({ sheetId: sheetId }, reference, record);
  } catch (err) { console.error(err); }
}

function writeLetterPdf_(folder, value, kind, dates, lines, filename, mdSignature, gbSignature, generated) {
  try {
    dates.generated = generated;
    var model = letterModel_(value, kind, dates, lines, mdSignature, gbSignature);
    var created = folder.createFile(htmlToPdfBlob_(letterHtml_(model), filename));
    lockDown_(created);
    return created.getUrl();
  } catch (err) { console.error(err); return ""; }
}

function signedParagraphs_(id, value, extra) {
  if (id === "tb") return tbSignedParagraphs_(extra);
  if (id === "flu") {
    var base = (SUMMIT_CONFIG.signedDocs.flu && SUMMIT_CONFIG.signedDocs.flu.paragraphs) || [];
    var reason = extra && extra.fluDecline ? "Reason for declining: " + extra.fluDecline.reason + ". " + extra.fluDecline.reasonText : "";
    return base.concat(reason ? [reason] : []);
  }
  if (id === "provider") {
    var role = SUMMIT_CONFIG.roles[value.role] || {};
    var key = role.licensee ? "provider" : "provider_staff";
    return (SUMMIT_CONFIG.signedDocs[key] && SUMMIT_CONFIG.signedDocs[key].paragraphs) || [];
  }
  if (id.indexOf("imm-") === 0) return (SUMMIT_CONFIG.signedDocs.decline && SUMMIT_CONFIG.signedDocs.decline.paragraphs) || [];
  var doc = SUMMIT_CONFIG.signedDocs[id];
  var paragraphs = doc && doc.paragraphs ? doc.paragraphs.slice() : [];
  if (id === "fluoro") {
    paragraphs.push("Views: " + ((value.fluoroViews || []).join(", ") || "none checked"));
    paragraphs.push("Procedures: " + ((value.fluoroProcs || []).join(", ") || "none checked"));
  }
  if (id === "cme" && extra && extra.hours) paragraphs.push("Hours completed this cycle: " + extra.hours);
  return paragraphs;
}
function tbSignedParagraphs_(imm) {
  var form = SUMMIT_CONFIG.tbForm;
  var lines = [form.citation, form.instruction, form.acknowledgment];
  (form.topics || []).forEach(function (row) { lines.push(row.topic + ": " + row.points); });
  (imm && imm.questions || []).forEach(function (item) { lines.push((item.answer || "") + " — " + item.text); });
  (imm && imm.risks || []).forEach(function (item) { lines.push((item.answer || "") + " — " + item.text); });
  if (imm && imm.education) lines.push(form.educationLabel);
  if (imm && imm.choice !== "test") lines.push(form.waiver);
  return lines;
}
function signedTitle_(id, extra) {
  if (id === "tb") return "Annual TB Education and Acknowledgment";
  if (id === "flu") return SUMMIT_CONFIG.signedDocs.flu.title;
  if (id === "provider") return SUMMIT_CONFIG.signedDocs.provider.title;
  if (id.indexOf("imm-") === 0) return (extra && extra.label ? extra.label : "Immunization") + " declination";
  var doc = SUMMIT_CONFIG.signedDocs[id];
  return doc ? doc.title : id;
}
function signedRecordPlan_(value) {
  var plan = [];
  Object.keys(value.signatures || {}).forEach(function (id) {
    var signature = value.signatures[id];
    if (!signature || !signature.signedBy) return;
    plan.push({ id: id, title: signedTitle_(id, signature), paragraphs: signedParagraphs_(id, value, signature), signature: signature });
  });
  (value.immunizations || []).forEach(function (imm) {
    if (!imm || !imm.signature || !imm.signature.signedBy) return;
    var id = imm.id === "tb" ? "tb" : (imm.id === "flu" ? "flu" : "imm-" + imm.id);
    if (imm.id !== "tb" && imm.choice !== "decline") return;
    plan.push({ id: id, title: signedTitle_(id, imm), paragraphs: signedParagraphs_(id, value, imm), signature: imm.signature });
  });
  if (value.caqh && value.caqh.signedBy && value.caqh.drawing) {
    plan.push({ id: "caqh", title: signedTitle_("caqh"), paragraphs: signedParagraphs_("caqh", value, value.caqh), signature: value.caqh });
  }
  return plan;
}
function signedPdfHtml_(record, value) {
  var paragraphs = (record.paragraphs || []).map(function (line) { return "<p>" + htmlEscape_(line) + "</p>"; }).join("");
  var when = "";
  try { when = Utilities.formatDate(new Date(record.signature.signedAt), ZONE, "MMMM d, yyyy h:mm:ss a z"); }
  catch (err) { when = String(record.signature.signedAt || ""); }
  var hash = "";
  try { hash = sha_((record.paragraphs || []).join("\n")).slice(0, 12); } catch (err) { hash = ""; }
  var initials = record.signature.initials ? "<p>Initials</p>" + signatureImg_(record.signature.initials) : "";
  return "<!DOCTYPE html><html><head><meta charset=\"utf-8\"><style>@page{size:letter;margin:0.7in}body{font:12px/1.45 Georgia,serif;color:#242424}h1{font-size:18px}.meta{color:#5c5c5c}.sign{height:48px}</style></head><body>" +
    SUMMIT_MARK + "<p style=\"letter-spacing:.08em;font-weight:700\">SUMMIT SURGICAL CENTER</p><h1>" + htmlEscape_(record.title) + "</h1>" + paragraphs +
    "<p><strong>Typed name.</strong> " + htmlEscape_(record.signature.signedBy) + "</p>" + signatureImg_(record.signature) + initials +
    "<p><strong>Signed.</strong> " + htmlEscape_(when) + "</p>" +
    "<p class=\"meta\">Summit Surgical Center | " + htmlEscape_(value.reference || "") + " | " + htmlEscape_(when) + " | " + htmlEscape_(value.typeLabel || value.applicationType || "") + " | text " + htmlEscape_(SUMMIT_CONFIG.signedDocsVersion || "") + " " + htmlEscape_(hash) + "</p></body></html>";
}
function saveSignedDocuments_(folder, value) {
  var links = [];
  try {
    signedRecordPlan_(value).forEach(function (record) {
      var name = personFileName_(value, record.title + " (signed)");
      var created = folder.createFile(htmlToPdfBlob_(signedPdfHtml_(record, value), name));
      lockDown_(created);
      links.push(record.title + " | " + created.getUrl());
    });
    value.signedDocumentLinks = links.join("\n");
  } catch (err) { console.error(err); }
}
function mailAdmin_(cfg, reference, sentence, link) {
  var body = ["Summit Surgical Center", "", sentence, "", "Reference: " + reference, link || "", "", "The applicant is not emailed automatically.", "", "Summit Surgical Center"].join("\n");
  MailApp.sendEmail({
    to: cfg.notify || ADMIN_EMAIL,
    subject: "Summit Surgical Center - credentialing review update - " + reference,
    body: body,
    name: "Summit Surgical Center Credentialing"
  });
}
