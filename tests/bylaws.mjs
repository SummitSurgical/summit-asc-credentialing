import fs from "fs";
import vm from "vm";
import crypto from "crypto";

function assert(cond, message) { if (!cond) throw new Error(message); }
const context = {
  console,
  Utilities: {
    base64Decode() { return []; },
    base64Encode() { return ""; },
    formatDate() { return "2026-12-08"; },
    getUuid() { return crypto.randomUUID(); },
    computeDigest() { return [4, 5, 6]; },
    Digest: { SHA_256: "sha256" }
  }
};
vm.createContext(context);
["Config.gs", "Code.gs", "Compliance.gs", "Reviews.gs"].forEach((name) => {
  vm.runInContext(fs.readFileSync(new URL("../apps-script/" + name, import.meta.url), "utf8"), context, { filename: name });
});

assert(context.SUMMIT_CONFIG.policy.alliedHealthCategoryFinal === true, "allied health decision is final");
assert(context.staffCategoryFor_("crna") === "Allied health" && context.staffCategoryFor_("first_assist") === "Allied health", "CRNA and first assist stay allied health");
assert(context.medicalStaffRole_("md_pain") && !context.medicalStaffRole_("crna"), "only physicians are medical staff");
assert(context.appointmentLetterKind_("md_pain", "initial") === "initial", "physicians use the medical staff letter");
assert(context.appointmentLetterKind_("crna", "initial") === "allied_initial", "allied roles do not get a medical staff appointment");
assert(context.SUMMIT_CONFIG.letterTemplates.allied_initial.paragraphs[0].indexOf("clinical privileges as an allied health professional") !== -1, "allied grant wording");
assert(context.SUMMIT_CONFIG.letterTemplates.allied_initial.paragraphs[0].indexOf("not an appointment to the medical staff") !== -1, "allied grant is not medical staff");
assert(context.SUMMIT_CONFIG.signedDocs.bylaws.paragraphs[0].indexOf("rules and regulations") !== -1, "bylaws attestation");
assert(context.SUMMIT_CONFIG.healthQuestions[0].text.indexOf("10 years") !== -1, "malpractice lookback is 10 years");
assert(context.SUMMIT_CONFIG.healthQuestions.some((q) => q.id === "q3" && q.text.indexOf("Drug Enforcement Administration") !== -1), "agency investigations");
assert(context.SUMMIT_CONFIG.healthQuestions.some((q) => q.id === "q12"), "license denial or revocation");
assert(context.SUMMIT_CONFIG.roles.md_pain.references === 3, "initial physician references are three");
assert(context.requirementsFor("md_pain", "initial", {}).references === 3, "initial peer invites use the three references");
assert(context.requirementsFor("md_rad", "initial", {}).documents.some((doc) => doc.id === "dea" && doc.mode === "required"), "physicians include a DEA");
assert(context.requirementsFor("md_pain", "initial", {}).documents.some((doc) => doc.id === "nv_pharmacy" && doc.mode === "ifHeld"), "pharmacy certificate can be marked not held");
assert(context.requirementsFor("md_pain", "initial", {}).documents.some((doc) => doc.id === "hospital_privileges" && doc.mode === "optional"), "hospital proof is optional");
assert(context.requirementsFor("md_pain", "initial", {}).signatures.indexOf("bylaws") !== -1 && context.requirementsFor("md_pain", "initial", {}).signatures.indexOf("privilege") !== -1, "bylaws agreement and privilege checklist");
assert(context.SUMMIT_CONFIG.tbForm.physicianRequirement.indexOf("Single step TB skin test") !== -1, "physician TB wording");
assert(context.malpracticeLimitFlag_(500000, 1000000).indexOf("Below bylaws minimum") === 0, "low malpractice limits are flagged");
assert(context.malpracticeLimitFlag_(1000000, 3000000) === "", "bylaws minimum is not flagged");
const dates = context.bylawsTimeline_("2028-12-08");
assert(dates.reappraisalDue === "2028-09-09" && dates.governingBodyReviewDue === "2028-10-09" && dates.reportToMedicalDirectorDue === "2028-11-08" && dates.medicalDirectorReportDue === "2028-11-23", "reappointment timeline " + JSON.stringify(dates));
assert(context.deferralDue_("2026-12-08") === "2027-03-08", "a deferral is due in three months");
const deferred = context.validateReviewSubmission_("md", [{ name: "General anesthesia", mustDecide: true }], {
  decisions: { "General anesthesia": { decision: "approve" } }, mdRecommendation: "Defer", mdRationale: "",
  conflictCheck: true, reviewerEmail: "md@example.com", applicantEmail: "a@example.com", attested: true, signedBy: "Casey Quinn", drawing: "data:image/png;base64,AAAA"
});
assert(deferred.some((item) => item.indexOf("deferral") !== -1), "deferral needs a reason");
const referred = context.validateReviewSubmission_("gb", [{ name: "General anesthesia", mustDecide: true }], {
  decisions: { "General anesthesia": { decision: "approve" } }, gbAction: "refer", gbReferReason: "",
  conflictCheck: true, reviewerEmail: "chair@example.com", applicantEmail: "a@example.com",
  governingBodyAuthority: "delegation", authorityDate: "2026-12-01", attested: true, signedBy: "Jordan Blake", drawing: "data:image/png;base64,AAAA"
});
assert(referred.some((item) => item.indexOf("referring") !== -1), "refer back needs a reason");
const temp = context.letterHtml_(context.letterModel_({
  personal: { firstName: "Alex", lastName: "Rivera", credentials: "MD" }, role: "md_pain", roleLabel: "Pain Management physician",
  reference: "INI-1", typeLabel: "Initial appointment", applicationType: "initial"
}, "temporary", { effective: "2026-12-08", tempEnd: "2027-03-08" }, [], null, null));
assert(temp.indexOf("Administrator (grant, after conference with the Medical Director)") !== -1, "administrator signs the temporary grant");
assert(temp.indexOf("direct supervision of the Medical Director") !== -1 && temp.indexOf("next Governing Body meeting") !== -1, "temporary grant sentences");
assert(context.adverseActionNotice_("Reject", {}) === true, "a rejection is an adverse recommendation");
assert(context.adverseMailSentence_().indexOf("registered mail") !== -1 && context.adverseMailSentence_().indexOf("Do not send this notice to the applicant") !== -1, "adverse notice stays with the administrator");
assert(context.noticesAfter_("md", "initial")[0].to === "administrator", "temporary privileges go to the administrator after the Medical Director conference");

console.log("OK bylaws");
