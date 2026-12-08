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
function buildPeerInvites_(value) {
  return (value.references || []).filter(function (ref) { return ref && ref.email; }).map(function (ref, index) {
    return { index: index + 1, to: ref.email, name: ref.name || "", subject: "Summit Surgical Center - peer evaluation - " + (value.reference || "") };
  });
}
function sendPeerInvites_(cfg, value) {
  var invites = buildPeerInvites_(value);
  if (!invites.length || typeof MailApp === "undefined") return invites;
  invites.forEach(function (invite) {
    var token = newToken_();
    var link = String(PORTAL_URL || "").replace(/\/+$/, "") + "/?peer=" + token;
    MailApp.sendEmail({
      to: invite.to,
      subject: invite.subject,
      body: "Summit Surgical Center\n\nPlease complete this peer evaluation. The link expires in 30 days.\n\n" + link + "\n\nSummit Surgical Center",
      name: "Summit Surgical Center Credentialing",
      replyTo: (cfg && cfg.notify) || ADMIN_EMAIL
    });
  });
  return invites;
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
