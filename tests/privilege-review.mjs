import fs from "fs";
import vm from "vm";
import crypto from "crypto";

const context = {
  console,
  Utilities: {
    base64Decode(data) { return Array.from(Buffer.from(data, "base64")); },
    base64Encode(bytes) { return Buffer.from(bytes).toString("base64"); },
    formatDate() { return "2026-12-08"; },
    getUuid() { return crypto.randomUUID(); },
    computeDigest() { return [1, 2, 3]; },
    Digest: { SHA_256: "sha256" }
  }
};
vm.createContext(context);
["Config.gs", "Code.gs", "Compliance.gs", "Reviews.gs", "Packet.gs"].forEach((name) => {
  vm.runInContext(fs.readFileSync(new URL("../apps-script/" + name, import.meta.url), "utf8"), context, { filename: name });
});

function assert(cond, message) { if (!cond) throw new Error(message); }

assert(context.SUMMIT_CONFIG.tempPrivilegesDays === 90, "temp days");
assert(context.SUMMIT_CONFIG.appointmentTermMonths === 24, "appointment months");
assert(context.SUMMIT_CONFIG.reappointmentTermMonths === 24, "reappointment months");
assert(context.SUMMIT_CONFIG.letterTemplates.reviewNote === "DRAFT WORDING FOR ADMIN REVIEW", "draft marker");

const dates = context.reviewDates_("initial", "2026-12-08", {});
assert(dates.tempEnd === "2027-03-08", "90 days from Dec 8 is " + dates.tempEnd);
assert(dates.appointmentEnd === "2028-12-08", "24 months is " + dates.appointmentEnd);
const reap = context.reviewDates_("reappointment", "2026-12-08", {});
assert(reap.appointmentEnd === "2028-12-08", "reappointment term");
const custom = context.reviewDates_("initial", "2026-12-08", { effective: "2027-01-01", tempEnd: "2027-02-01", appointmentEnd: "2027-06-01" });
assert(custom.tempEnd === "2027-02-01" && custom.appointmentEnd === "2027-06-01", "reviewer dates override defaults");

const value = {
  reference: "INI-20261208-TEST0001",
  applicationType: "initial",
  typeLabel: "Initial appointment",
  role: "md_pain",
  roleLabel: "Pain Management physician",
  personal: { firstName: "Alex", lastName: "Rivera", credentials: "MD" },
  privileges: ["History and Physical Procedural", context.SUMMIT_CONFIG.physicianSupervision.sedation],
  privilegeActions: [],
  signatures: { privilege: { signedBy: "Alex Rivera", signedAt: "2026-12-08T18:00:00Z", drawing: "" } }
};
const lines = context.privilegeLines_(value);
assert(lines.some((line) => line.section === "Clinical privileges" && line.name === "History and Physical Procedural" && line.requested === "Yes" && line.mustDecide), "requested clinical line");
assert(lines.some((line) => line.section === context.SUMMIT_CONFIG.physicianSupervision.section && line.requested === "No" && !line.mustDecide), "unrequested sedation line stays visible");
const html = context.privilegeFormHtml_(context.privilegeFormModel_(value, { date: "December 8, 2026", generated: "December 8, 2026" }));
["Delineation of Clinical Privileges", "Alex", "Rivera", "Pain Management physician", "Requested", "Medical Director", "Governing Body", "Approved with conditions", context.SUMMIT_CONFIG.privilegeAttestation, "SUMMIT SURGICAL CENTER"].forEach((needle) => {
  assert(html.indexOf(needle) !== -1, "missing " + needle);
});
assert(html.indexOf("size:letter landscape") !== -1, "landscape page");
assert(html.indexOf("table-header-group") !== -1, "repeating header");

const mdBody = { attested: true, signedBy: "Casey Quinn", drawing: "data:image/png;base64,AAAA", decisions: {}, conflictCheck: true, reviewerEmail: "director@example.com", applicantEmail: "alex@example.com", mdRecommendation: "Accept", mdRationale: "" };
lines.filter((line) => line.mustDecide).forEach((line) => { mdBody.decisions[line.name] = { decision: "approve" }; });
mdBody.needsTempDates = true;
mdBody.effective = "2026-12-08";
mdBody.tempEnd = "2027-03-08";
assert(context.validateReviewSubmission_("md", lines, mdBody).length === 0, "complete MD decisions");
delete mdBody.decisions[lines.find((line) => line.mustDecide).name];
assert(context.validateReviewSubmission_("md", lines, mdBody).length > 0, "MD must decide every requested line");
const gbBody = { attested: true, signedBy: "Jordan Blake", drawing: "data:image/png;base64,AAAA", decisions: {}, needsAppointmentEnd: true, appointmentEnd: "2028-12-08", conflictCheck: true, reviewerEmail: "chair@example.com", applicantEmail: "alex@example.com", governingBodyAuthority: "delegation", authorityDate: "2026-12-01", gbAction: "accept" };
lines.filter((line) => line.mustDecide).forEach((line) => { gbBody.decisions[line.name] = { decision: "deny" }; });
assert(context.validateReviewSubmission_("gb", lines, gbBody).length === 0, "GB deny is a decision");
const approved = context.approvedForLetter_(lines, { "History and Physical Procedural": { decision: "conditions", conditions: "Proctor first five cases" } }, { "History and Physical Procedural": { decision: "approve" } });
assert(approved.length === 1 && approved[0].conditions === "Proctor first five cases", "letter keeps conditions");
assert(context.approvedForLetter_(lines, { "History and Physical Procedural": { decision: "deny" } }, { "History and Physical Procedural": { decision: "approve" } }).length === 0, "MD denial stays off the letter");

assert(context.noticesAfter_("md", "initial")[0].stage === "administrator" && context.noticesAfter_("administrator", "initial")[0].stage === "gb", "initial temporary grant goes to the Administrator before the chair");
assert(!context.noticesAfter_("start", "initial").length, "start does not notify GB");
const mdSubject = context.reviewMailSubject_("Medical Director", "INI-20261208-TEST0001");
const gbSubject = context.reviewMailSubject_("Governing Body Chair", "INI-20261208-TEST0001");
assert(mdSubject.indexOf("Medical Director") !== -1 && gbSubject.indexOf("Governing Body Chair") !== -1 && mdSubject !== gbSubject, "role is in the subject");
assert(context.signerNameOk_("Casey Quinn") && !context.signerNameOk_("Casey"), "typed name stands on its own");

const names = [
  "review-snapshot.json",
  "Rivera, Alex - Complete Credentialing File.pdf",
  "Rivera, Alex - Delineation of Privileges.pdf",
  "Rivera, Alex - Temporary Privileges (draft).pdf",
  "Rivera, Alex - Initial Appointment - Final.pdf",
  "nv_md - license.pdf",
  "dea - certificate.pdf",
  "cv - vita.pdf",
  "case_log - log.pdf",
  "INI-20261208-TEST0001 - Primary Source Verification - 2026-12-08.pdf",
  "photo.HEIC"
];
const ordered = context.orderedPacketFiles_(names);
assert(ordered[0].kind === "delineation" || ordered.some((item, index) => item.kind === "delineation" && ordered.findIndex((other) => other.kind === "license") > index), "delineation before license");
assert(ordered.some((item) => item.kind === "license") && ordered.some((item) => item.kind === "psv"), "license and PSV classified");
assert(!ordered.some((item) => item.name.indexOf("Complete Credentialing File") !== -1), "old combined file is omitted");
const toc = context.tocEntries_([{ title: "Application", pages: 2 }, { title: "Delineation of privileges", pages: 3 }]);
assert(toc[0].page === 1 && toc[1].page === 3, "TOC pages " + JSON.stringify(toc));
assert(context.classifyCredentialFile_("photo.HEIC") !== "skip", "unconverted files stay in the plan");

const temp = context.letterHtml_(context.letterModel_(value, "temporary", dates, [{ name: "History and Physical Procedural", status: "Granted", conditions: "" }], null, null));
assert(temp.indexOf("Temporary Privileges") !== -1 && temp.indexOf("2027-03-08") !== -1 && temp.indexOf("not an appointment to the medical staff") !== -1, "temporary letter dates");
assert(temp.indexOf("Medical Director (recommendation)") !== -1 && temp.indexOf("principal of the licensee, acting under written delegation") !== -1, "letter signature labels");
assert(context.SUMMIT_CONFIG.letterTemplates.initial.paragraphs[0].indexOf("at least every 24 months") !== -1, "initial letter wording");
assert(context.SUMMIT_CONFIG.letterTemplates.reappointment.paragraphs[0].indexOf("reappoints") !== -1 && context.SUMMIT_CONFIG.letterTemplates.reappointment.paragraphs[0].indexOf("following reappraisal of current competence, peer evaluation, and updated verification") !== -1, "reappointment letter wording");

fs.writeFileSync("/tmp/delineation-sample.html", html);
console.log("OK privilege review and packet plan");
