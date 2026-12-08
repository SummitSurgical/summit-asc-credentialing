/**
 * Nevada ASC and Medicare Conditions for Coverage checks.
 * NPDB is never queried from this file.
 */
/* global SUMMIT_CONFIG, staffCategoryFor_, clip_, addDaysIso_, isoDateOk_ */

var ROSTER_HEADERS = ["Name", "Role", "Privilege", "Status", "Conditions", "Granted Date", "Expires", "Source Reference", "Staff category"];
var MINUTES_HEADERS = ["Reference Number", "Applicant", "Role", "Decision", "Authority", "Authority Date", "Minutes Reference", "Recorded At"];

function peerRoleOk_(applicantRole, evaluatorRole) {
  var physicians = { md_pain: 1, anesthesiologist: 1, md_neuro: 1, md_rad: 1 };
  if (physicians[applicantRole]) return !!physicians[evaluatorRole];
  if (applicantRole === "crna") return evaluatorRole === "crna" || evaluatorRole === "anesthesiologist";
  if (applicantRole === "first_assist") return !!physicians[evaluatorRole] || evaluatorRole === "first_assist";
  return !!evaluatorRole && evaluatorRole !== applicantRole ? true : !!evaluatorRole;
}

function peerEvaluatorOk_(applicant, evaluator) {
  applicant = applicant || {};
  evaluator = evaluator || {};
  var email = String(evaluator.email || "").toLowerCase();
  var own = String(applicant.email || "").toLowerCase();
  if (!email || email === own) return false;
  var surname = String(evaluator.lastName || evaluator.name || "").toLowerCase().split(/\s+/).pop();
  var applicantSurname = String(applicant.lastName || "").toLowerCase();
  var org = String(evaluator.organization || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  var applicantOrg = String(applicant.organization || applicant.practice || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (surname && applicantSurname && surname === applicantSurname && org && applicantOrg && org === applicantOrg) return false;
  return peerRoleOk_(applicant.role, evaluator.role || evaluator.evaluatorRole);
}

function peerResponseGaps_(body) {
  var gaps = [];
  var questions = (SUMMIT_CONFIG.peerEvaluation && SUMMIT_CONFIG.peerEvaluation.questions) || [];
  var scale = {};
  ((SUMMIT_CONFIG.peerEvaluation && SUMMIT_CONFIG.peerEvaluation.scale) || []).forEach(function (item) { scale[item] = true; });
  var answers = body && body.answers ? body.answers : {};
  questions.forEach(function (question) {
    if (!scale[answers[question]]) gaps.push(question);
  });
  if (!clip_(body && body.comments, 4000)) gaps.push("Comments");
  if (!clip_(body && body.name, 120)) gaps.push("Name");
  if (!clip_(body && body.title, 80)) gaps.push("Title");
  if (!clip_(body && body.relationship, 120)) gaps.push("Relationship");
  if (!clip_(body && body.yearsKnown, 40)) gaps.push("Years known");
  if (!clip_(body && body.signedBy, 120)) gaps.push("Signature");
  if (!isoDateOk_(body && body.signedOn)) gaps.push("Date");
  return gaps;
}

function npdbPdfOnFile_(rows) {
  var row = null;
  (rows || []).forEach(function (item) {
    if ((item.Check || item.check) === "NPDB") row = item;
  });
  if (!row) return false;
  var date = row["Date Checked"] || row.date;
  var by = row["Checked By"] || row.by;
  var result = row.Result || row.result;
  var report = row["Report Link"] || row.report;
  return !!(date && by && result && report);
}
function reviewGateFromRows_(rows, peers, options) {
  options = options || {};
  var missing = [];
  function done(name) {
    var row = null;
    (rows || []).forEach(function (item) {
      var label = item.Check || item.check;
      if (label === name) row = item;
    });
    if (!row) return false;
    var date = row["Date Checked"] || row.date;
    var by = row["Checked By"] || row.by;
    var result = row.Result || row.result;
    var source = row["Source URL"] || row.source || row["Report Link"] || row.report;
    return !!(date && by && result && source);
  }
  ["State licensing board", "OIG exclusion list", "SAM.gov exclusions", "NPI registry", "Malpractice and claims history", "Health clearance"].forEach(function (name) {
    if (!done(name)) missing.push(name);
  });
  if (options.dea && !done("DEA")) missing.push("DEA");
  if (options.board && !done("Board certification")) missing.push("Board certification");
  if (options.npdbRequired && !npdbPdfOnFile_(rows)) missing.push("NPDB response PDF");
  var need = Number(options.peerCount || 0);
  var got = (peers || []).filter(function (peer) { return peer && (peer.status === "Returned" || peer.Status === "Returned"); }).length;
  if (got < need) missing.push("Peer evaluations (" + got + " of " + need + ")");
  var checklist = options.checklist || [];
  checklist.forEach(function (item) { if (item && item.pass === false) missing.push("Reappointment: " + item.item); });
  return { missing: missing, message: missing.length ? "The file is not ready for the Medical Director. Still needed: " + missing.join("; ") + "." : "" };
}

function tempGrantAllowed_(rows) {
  var gate = reviewGateFromRows_(rows, [], { peerCount: 0, npdbRequired: false, dea: false, board: false });
  var needed = ["State licensing board", "OIG exclusion list", "SAM.gov exclusions"];
  var missing = gate.missing.filter(function (item) { return needed.indexOf(item) !== -1; });
  return { allowed: missing.length === 0, missing: missing };
}

function reappraisalDue_(end) {
  return addDaysIso_(end, -90);
}

function milestoneExpirationItems_(dates, staff) {
  dates = dates || {};
  var rows = [
    { item: "Appointment end", date: dates.appointmentEnd },
    { item: "Reappraisal due", date: dates.appointmentEnd ? reappraisalDue_(dates.appointmentEnd) : "" },
    { item: "Governing Body review due", date: dates.appointmentEnd ? addDaysIso_(dates.appointmentEnd, -60) : "" },
    { item: "Report to Medical Director due", date: dates.appointmentEnd ? addDaysIso_(dates.appointmentEnd, -30) : "" },
    { item: "Medical Director report due", date: dates.appointmentEnd ? addDaysIso_(dates.appointmentEnd, -15) : "" },
    { item: "Temporary privileges end", date: dates.tempEnd },
    { item: "Next peer evaluation due", date: dates.peerDue },
    { item: "Infection control training due", date: dates.infectionDue },
    { item: "TB risk assessment due", date: dates.tbDue }
  ];
  if (staff) rows.push({ item: "Annual evaluation due", date: dates.annualDue });
  return rows.filter(function (row) { return row.date; });
}

function rescreenStatusOk_(status) {
  return status === "Received" || status === "In review" || status === "Active" || status === "Governing Body signed";
}

function rescreenKey_(email, npi) {
  var id = String(npi || "").replace(/\D/g, "");
  if (id) return "npi:" + id;
  return "email:" + String(email || "").toLowerCase();
}

function applyRosterEvent_(rows, event) {
  event = event || {};
  var next = (rows || []).map(function (row) { return Object.assign({}, row); });
  if (event.type === "resignation") {
    return next.map(function (row) {
      if (row.Name === event.name && row.Status !== "Withdrawn") {
        row.Status = "Withdrawn";
        row.Expires = event.effective || row.Expires;
        row["Source Reference"] = event.reference || row["Source Reference"];
      }
      return row;
    });
  }
  if (event.type === "reappointment") next = next.filter(function (row) { return row.Name !== event.name; });
  (event.lines || []).forEach(function (line) {
    if (event.type === "change" && line.action === "remove") {
      next = next.map(function (row) {
        if (row.Name === event.name && row.Privilege === line.name && row.Status !== "Withdrawn") row.Status = "Withdrawn";
        return row;
      });
      return;
    }
    if (line.status === "Denied" || line.action === "remove") return;
    next.push({
      Name: event.name, Role: event.role, Privilege: line.name,
      Status: line.conditions ? "Approved with conditions" : "Approved",
      Conditions: line.conditions || "", "Granted Date": event.granted || "", Expires: event.expires || "",
      "Source Reference": event.reference || "", "Staff category": event.staffCategory || staffCategoryFor_(event.roleId)
    });
  });
  return next;
}

function activeRoster_(rows, today) {
  return (rows || []).filter(function (row) {
    if (!row || row.Status === "Withdrawn" || row.Status === "Expired") return false;
    if (row.Expires && today && row.Expires < today) return false;
    return row.Status === "Approved" || row.Status === "Approved with conditions";
  });
}

function reappointmentChecklist_(evidence) {
  evidence = evidence || {};
  var npdb = evidence.npdb === true || evidence.npdbPolicy === "not queried";
  var items = [
    { item: "Education", pass: !!evidence.education },
    { item: "Peer evaluations", pass: Number(evidence.peers || 0) >= 2 },
    { item: "Nevada license", pass: !!evidence.license },
    { item: "DEA", pass: evidence.dea !== false },
    { item: "Privilege list", pass: !!evidence.privileges },
    { item: "NPDB", pass: npdb }
  ];
  (evidence.answers || []).forEach(function (answer, index) {
    items.push({ item: "Questionnaire " + (index + 1), pass: answer === "Yes" || answer === "No" });
  });
  return items;
}

function grantsLetterLines_(event) {
  return {
    title: "Privileges Granted or Withdrawn",
    applicant: event.name,
    staffCategory: event.staffCategory || "",
    lines: event.lines || [],
    effective: event.effective || ""
  };
}

function requiredPeerCount_(cfg, reference) {
  try {
    var record = applicationRecord_(cfg, reference);
    if (!record) return 0;
    var role = SUMMIT_CONFIG.roles[String(record["Role Id"] || "")];
    if (!role || !role.privilegeForm) return 0;
    var type = String(record["Application Type"] || "");
    if (type.indexOf("Reappointment") !== -1 || type === "reappointment") return 2;
    return role.references || 0;
  } catch (err) {
    console.error(err);
    return 0;
  }
}
function loadVerificationRows_(cfg, reference) {
  try {
    var sheet = SpreadsheetApp.openById(cfg.sheetId).getSheetByName("Verification Log");
    if (!sheet || sheet.getLastRow() < 2) return [];
    var values = sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getValues();
    var headers = values[0];
    var refCol = headers.indexOf("Reference Number");
    return values.slice(1).filter(function (row) { return String(row[refCol] || "") === reference; }).map(function (row) {
      var item = {};
      headers.forEach(function (header, index) { if (header) item[String(header)] = row[index]; });
      return item;
    });
  } catch (err) {
    console.error(err);
    return [];
  }
}
var PEER_HEADERS = ["Token Hash", "Reference Number", "Evaluator Name", "Evaluator Email", "Status", "Sent At", "Signed At", "Recommendation", "Comments", "Answers", "PDF Link"];
var MINUTES_LOG_HEADERS = ["Reference Number", "Applicant", "Action", "Recorded At", "Note"];

function reviewFactsFromRecord_(record) {
  record = record || {};
  var typeLabel = String(record["Application Type"] || "");
  var roleId = String(record["Role Id"] || "");
  var role = SUMMIT_CONFIG.roles[roleId] || { requiredDocs: [], references: 0 };
  var applicationType = "other";
  if (typeLabel === "initial" || typeLabel.indexOf("Initial") === 0) applicationType = "initial";
  else if (typeLabel === "reappointment" || typeLabel.indexOf("Reappointment") === 0) applicationType = "reappointment";
  else if (typeLabel.indexOf("Change") === 0 || typeLabel === "change") applicationType = "change";
  var docs = role.requiredDocs || [];
  return {
    applicationType: applicationType,
    roleId: roleId,
    staff: role.group !== "Physician",
    dea: docs.indexOf("dea") !== -1,
    board: docs.indexOf("board_cert") !== -1 || docs.indexOf("nbcrna") !== -1,
    peerCount: applicationType === "reappointment" && role.privilegeForm ? 2 : (role.references || 0),
    npdbRequired: npdbRequiredForApplication_(applicationType)
  };
}
function peerInvitesEnabled_() {
  try {
    return String(PropertiesService.getScriptProperties().getProperty("PEER_INVITES_ENABLED") || "").trim().toLowerCase() === "true";
  } catch (err) {
    console.error(err);
    return false;
  }
}
function countReturnedPeers_(rows) {
  return (rows || []).filter(function (row) { return String((row && (row.Status || row.status)) || "") === "Returned"; }).length;
}
function peerFormModel_() {
  var form = SUMMIT_CONFIG.peerEvaluation || { questions: [], scale: [] };
  return {
    questions: form.questions || [],
    scale: form.scale || [],
    recommendation: ["Yes", "Yes with reservations", "No"],
    comments: true,
    signature: true,
    date: true
  };
}
function rosterCsv_(rows) {
  function cell(value) {
    var text = String(value == null ? "" : value).replace(/"/g, "\"\"");
    return /[",\n]/.test(text) ? "\"" + text + "\"" : text;
  }
  var lines = [ROSTER_HEADERS.join(",")];
  (rows || []).forEach(function (row) {
    lines.push(ROSTER_HEADERS.map(function (header) { return cell(row[header]); }).join(","));
  });
  return lines.join("\n");
}
function sheetObjects_(sheet) {
  if (!sheet || sheet.getLastRow() < 2) return [];
  var values = sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getValues();
  var headers = values[0];
  return values.slice(1).map(function (row) {
    var item = {};
    headers.forEach(function (header, index) { if (header) item[String(header)] = row[index]; });
    return item;
  });
}
function loadPeerRows_(cfg, reference) {
  try {
    var sheet = SpreadsheetApp.openById(cfg.sheetId).getSheetByName("Peer Evaluations");
    return sheetObjects_(sheet).filter(function (row) { return String(row["Reference Number"] || "") === reference; });
  } catch (err) {
    console.error(err);
    return [];
  }
}
function exportRoster_(cfg) {
  var rows = [];
  try {
    var sheet = SpreadsheetApp.openById(cfg.sheetId).getSheetByName("Privilege Roster");
    rows = sheetObjects_(sheet);
  } catch (err) {
    console.error(err);
  }
  return { status: "ok", title: "Operating Room Surgical Privilege Roster", csv: rosterCsv_(rows), rows: rows.length };
}
function syncPrivilegeRoster_(cfg, event) {
  var ss = SpreadsheetApp.openById(cfg.sheetId);
  var sheet = ensureSheet_(ss, "Privilege Roster", ROSTER_HEADERS);
  var next = applyRosterEvent_(sheetObjects_(sheet), event);
  if (sheet.getLastRow() > 1) sheet.getRange(2, 1, sheet.getLastRow() - 1, ROSTER_HEADERS.length).clearContent();
  if (!next.length) return;
  var values = next.map(function (row) { return ROSTER_HEADERS.map(function (header) { return row[header] || ""; }); });
  sheet.getRange(2, 1, values.length, ROSTER_HEADERS.length).setValues(values);
}
function appendGbMinutes_(cfg, entry) {
  var ss = SpreadsheetApp.openById(cfg.sheetId);
  var sheet = ensureSheet_(ss, "GB Minutes", MINUTES_LOG_HEADERS);
  sheet.appendRow([entry.reference || "", entry.applicant || "", entry.action || "", entry.recordedAt || "", entry.note || ""]);
}
function sendPeerInvites_(cfg, reference, fromAdmin) {
  if (!peerInvitesEnabled_()) return { status: "ok", sent: 0, message: "Peer invites are turned off." };
  var contacts = [];
  try {
    var sheet = SpreadsheetApp.openById(cfg.sheetId).getSheetByName("References");
    contacts = sheetObjects_(sheet).filter(function (row) { return String(row["Reference Number"] || "") === reference && row.Email; });
  } catch (err) {
    console.error(err);
    return { status: "error", message: "The peer invitations could not be sent." };
  }
  if (!contacts.length) return { status: "ok", sent: 0, message: "No references are on file for that application." };
  var peerSheet = ensureSheet_(SpreadsheetApp.openById(cfg.sheetId), "Peer Evaluations", PEER_HEADERS);
  var sent = 0;
  var hashFailed = false;
  contacts.forEach(function (contact) {
    if (hashFailed) return;
    var token = newToken_();
    var hash = sha_(token);
    if (!hash) { hashFailed = true; return; }
    var link = String(PORTAL_URL || "").replace(/\/+$/, "") + "/?peer=" + token;
    peerSheet.appendRow([hash, reference, contact["Full Name"] || "", contact.Email, "Sent", new Date().toISOString(), "", "", "", "", ""]);
    if (typeof MailApp !== "undefined") {
      MailApp.sendEmail({
        to: contact.Email,
        subject: "Summit Surgical Center - peer evaluation - " + reference,
        body: "Summit Surgical Center\n\nPlease complete this peer evaluation. The link expires in 30 days.\n\n" + link + "\n\nThis portal does not submit an NPDB query.\n\nSummit Surgical Center",
        name: "Summit Surgical Center Credentialing",
        replyTo: (cfg && cfg.notify) || ADMIN_EMAIL
      });
    }
    sent++;
  });
  if (hashFailed) return { status: "error", message: "The peer invitations could not be sent." };
  try { setApplicationCells_(cfg, reference, { "Peer Invites Sent": "Yes" }); } catch (err) { console.error(err); }
  return { status: "ok", sent: sent, message: "Peer invitations were sent." };
}
function peerPayload_(cfg, token) {
  if (!/^[A-Za-z0-9]{32,128}$/.test(token)) return { status: "error", message: "This peer evaluation link is not valid." };
  var rows = [];
  try { rows = sheetObjects_(SpreadsheetApp.openById(cfg.sheetId).getSheetByName("Peer Evaluations")); } catch (err) { console.error(err); }
  var hash = sha_(token);
  if (!hash) return { status: "error", message: "This peer evaluation link is not valid." };
  var found = null;
  rows.forEach(function (row) { if (String(row["Token Hash"] || "") === hash) found = row; });
  if (!found) return { status: "error", message: "This peer evaluation link is not valid." };
  var model = peerFormModel_();
  return { status: found.Status === "Returned" ? "signed" : "open", reference: found["Reference Number"], applicant: found["Evaluator Name"] ? "" : "", questions: model.questions, scale: model.scale, recommendation: model.recommendation };
}
function savePeerResponse_(cfg, body) {
  var gaps = peerAnswersOk_(body || {});
  if (gaps.length) return { status: "error", message: "Complete every peer evaluation question.", errors: gaps };
  var token = String((body && body.token) || "");
  if (!/^[A-Za-z0-9]{32,128}$/.test(token)) return { status: "error", message: "This peer evaluation link is not valid." };
  try {
    var ss = SpreadsheetApp.openById(cfg.sheetId);
    var sheet = ss.getSheetByName("Peer Evaluations");
    if (!sheet) return { status: "error", message: "This peer evaluation link is not valid." };
    var values = sheet.getDataRange().getValues();
    var headers = values[0];
    var hashCol = headers.indexOf("Token Hash");
    var hash = sha_(token);
    if (!hash) return { status: "error", message: "This peer evaluation link is not valid." };
    var found = -1;
    for (var i = 1; i < values.length; i++) if (String(values[i][hashCol]) === hash) found = i;
    if (found < 0) return { status: "error", message: "This peer evaluation link is not valid." };
    function set(name, value) {
      var col = headers.indexOf(name);
      if (col >= 0) sheet.getRange(found + 1, col + 1).setValue(value);
    }
    set("Status", "Returned");
    set("Signed At", body.signedOn);
    set("Recommendation", body.recommendation);
    set("Comments", clip_(body.comments, 4000));
    set("Answers", JSON.stringify(body.answers || {}));
    set("Evaluator Name", clip_(body.signedBy, 120));
    var reference = String(values[found][headers.indexOf("Reference Number")] || "");
    try {
      var record = applicationRecord_(cfg, reference);
      var folder = folderFromRecord_(record || {});
      if (folder) {
        var created = folder.createFile(htmlToPdfBlob_(peerPdfHtml_(body, reference), safeName_("Peer Evaluation - " + (body.signedBy || "Evaluator") + ".pdf")));
        lockDown_(created);
        set("PDF Link", created.getUrl());
      }
    } catch (err) { console.error(err); }
    return { status: "saved", message: "The peer evaluation was saved." };
  } catch (err) {
    console.error(err);
    return { status: "error", message: "The peer evaluation could not be saved." };
  }
}
function peerPdfHtml_(body, reference) {
  var lines = Object.keys((body && body.answers) || {}).map(function (question) {
    return "<p><strong>" + htmlEscape_(question) + ".</strong> " + htmlEscape_(body.answers[question]) + "</p>";
  }).join("");
  return "<!DOCTYPE html><html><body><h1>Peer Evaluation</h1><p>Reference " + htmlEscape_(reference || "") + "</p>" + lines + "<p>Recommendation: " + htmlEscape_(body.recommendation || "") + "</p><p>" + htmlEscape_(body.comments || "") + "</p><p>Signed by " + htmlEscape_(body.signedBy || "") + " on " + htmlEscape_(body.signedOn || "") + "</p><p>This portal does not submit an NPDB query.</p></body></html>";
}
function peerAnswersOk_(body) {
  var model = peerFormModel_();
  var gaps = [];
  var answers = body && body.answers ? body.answers : {};
  var scale = {};
  model.scale.forEach(function (item) { scale[item] = true; });
  model.questions.forEach(function (question) {
    if (!scale[answers[question]]) gaps.push(question);
  });
  if (model.recommendation.indexOf(body && body.recommendation) === -1) gaps.push("Recommendation");
  if (!clip_(body && body.comments, 4000)) gaps.push("Comments");
  if (!clip_(body && body.signedBy, 120)) gaps.push("Typed signature");
  if (!isoDateOk_(body && body.signedOn)) gaps.push("Date");
  return gaps;
}
function malpracticeLimitFlag_(per, aggregate) {
  if (Number(per) >= 1000000 && Number(aggregate) >= 3000000) return "";
  return "Below bylaws minimum of $1,000,000 per claim and $3,000,000 aggregate.";
}
function deferralDue_(decisionDate) {
  return addMonthsIso_(decisionDate, 3);
}
function adverseActionNotice_(recommendation, decisions) {
  if (recommendation === "Reject") return true;
  var limited = false;
  Object.keys(decisions || {}).forEach(function (name) {
    var decision = (decisions[name] || {}).decision;
    if (decision === "deny" || decision === "conditions") limited = true;
  });
  return limited;
}
function adverseMailSentence_() {
  return "The bylaws require notice of a denial, curtailment, or limitation by registered mail, and a hearing if the practitioner requests one within 30 days. Do not send this notice to the applicant from the portal.";
}
function reviewerBlocked_(reviewerEmail, applicantEmail) {
  var reviewer = String(reviewerEmail || "").toLowerCase();
  var applicant = String(applicantEmail || "").toLowerCase();
  return !!(reviewer && applicant && reviewer === applicant);
}
