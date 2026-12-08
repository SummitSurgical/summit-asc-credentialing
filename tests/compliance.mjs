import fs from "fs";
import vm from "vm";
import crypto from "crypto";

function assert(cond, message) { if (!cond) throw new Error(message); }
const context = {
  console,
  Utilities: {
    base64Decode(data) { return Array.from(Buffer.from(String(data), "base64")); },
    base64Encode(bytes) { return Buffer.from(bytes).toString("base64"); },
    formatDate() { return "2026-12-08"; },
    getUuid() { return crypto.randomUUID(); },
    computeDigest() { return [9, 8, 7]; },
    Digest: { SHA_256: "sha256" }
  },
  PropertiesService: { getScriptProperties() { return { getProperty(key) { return key === "ADMIN_TOKEN" ? "test-token" : ""; }, setProperty() {} }; } }
};
vm.createContext(context);
["Config.gs", "Code.gs", "Compliance.gs", "Reviews.gs", "Packet.gs"].forEach((name) => {
  vm.runInContext(fs.readFileSync(new URL("../apps-script/" + name, import.meta.url), "utf8"), context, { filename: name });
});

assert(context.SUMMIT_CONFIG.policy.npdbQueriesRequired === true, "NPDB evidence is required");
assert(context.SUMMIT_CONFIG.policy.accreditorName === "AAAHC (Medicare deemed status)", "accreditor");
assert(context.npdbRequiredForApplication_("initial") && context.npdbRequiredForApplication_("Reappointment / revalidation"), "NPDB at initial and reappointment");
assert(!context.npdbRequiredForApplication_("change") && !context.npdbRequiredForApplication_(""), "NPDB is not required for a privilege change");
assert(context.staffCategoryFor_("crna") === "Allied health", "CRNA defaults to allied health");
assert(context.staffCategoryFor_("first_assist") === "Allied health", "first assist defaults to allied health");
assert(context.SUMMIT_CONFIG.policy.bylawsUrl === "" && context.SUMMIT_CONFIG.policy.bylawsNotice === "Medical Staff Bylaws available from the administrator", "bylaws stay with the administrator");
assert(context.SUMMIT_CONFIG.letterTemplates.governingBodyLabel.indexOf("principal of the licensee") !== -1, "chair signs as principal under written delegation");
assert(context.SUMMIT_CONFIG.signedDocs.release.paragraphs[0].indexOf("no right to a hearing") === -1, "release no longer denies a hearing");
assert(context.SUMMIT_CONFIG.signedDocs.nac_read.paragraphs[0].indexOf("449.971") !== -1, "nac_read text");
const crnaInitial = context.requirementsFor("crna", "initial", {});
assert(crnaInitial.signatures.indexOf("crna_supervision") !== -1 && crnaInitial.signatures.indexOf("crna_guidelines") !== -1, "CRNA attestations");
const rn = context.requirementsFor("rn", "initial", {});
assert(rn.signatures.indexOf("nac_read") !== -1, "staff nac_read");
const reap = context.requirementsFor("md_pain", "reappointment", {});
assert(reap.references === 2, "reappointment asks for two references");
assert(context.questionsFor_({ questionSet: "change" }).length === 1, "change asks only the update question");
assert(context.questionsFor_({ questionSet: "full" }).some((q) => q.id === "q11"), "q11 is on the full questionnaire");
assert(context.crnaPrivileges_().indexOf("General anesthesia") !== -1 && context.crnaPrivileges_().indexOf("Pre-anesthesia evaluation of anesthesia risk") !== -1, "CRNA privilege lines");

assert(!context.peerEvaluatorOk_({ email: "a@example.com", lastName: "Quinn", role: "md_pain" }, { email: "a@example.com", role: "md_pain", name: "Other Person" }), "same email is blocked");
assert(context.peerEvaluatorOk_({ email: "a@example.com", lastName: "Quinn", role: "crna", practice: "Summit" }, { email: "peer@example.com", role: "anesthesiologist", name: "Alex Rivera", organization: "Other" }), "CRNA peer can be an anesthesiologist");
assert(!context.peerEvaluatorOk_({ email: "a@example.com", lastName: "Quinn", role: "crna", practice: "Summit" }, { email: "peer@example.com", role: "md_pain", name: "Alex Rivera" }), "a pain physician is not a CRNA peer");

const open = context.reviewGateFromRows_([], [], { peerCount: 2, npdbRequired: false });
assert(open.missing.length > 0, "open checks block review");
const facts = context.reviewFactsFromRecord_({ "Application Type": "Initial appointment", "Role Id": "md_pain" });
assert(facts.npdbRequired === true && facts.dea === true && facts.board === true && facts.staff === false && facts.peerCount === 3, "review facts come from the stored application");
const ignored = context.startReview_({}, { adminToken: "test-token", reference: "INI-1", applicationType: "initial", dea: "true", board: "true" });
assert(ignored.status === "error" && ignored.message === "That reference number was not found.", "startReview_ does not trust the URL for the application type");
const closed = [{ Check: "State licensing board", "Date Checked": "2026-12-01", "Checked By": "Admin", Result: "Clear", "Source URL": "https://example.test" }, { Check: "OIG exclusion list", "Date Checked": "2026-12-01", "Checked By": "Admin", Result: "Clear", "Report Link": "https://example.test/r" }, { Check: "SAM.gov exclusions", "Date Checked": "2026-12-01", "Checked By": "Admin", Result: "Clear", "Source URL": "https://example.test" }];
const npdbOnlyUrl = context.reviewGateFromRows_([{ Check: "NPDB", "Date Checked": "2026-12-01", "Checked By": "Admin", Result: "Reviewed", "Source URL": "https://www.npdb.hrsa.gov/" }], [], { npdbRequired: true, peerCount: 0 });
assert(npdbOnlyUrl.missing.indexOf("NPDB response PDF") !== -1, "a website address is not the NPDB response PDF");
const npdbPdf = context.reviewGateFromRows_([{ Check: "NPDB", "Date Checked": "2026-12-01", "Checked By": "Admin", Result: "Reviewed", "Report Link": "https://drive.example/npdb-response.pdf" }], [], { npdbRequired: true, peerCount: 0 });
assert(npdbPdf.missing.indexOf("NPDB response PDF") === -1, "the response PDF satisfies the NPDB gate");
const initialFacts = context.reviewFactsFromRecord_({ "Application Type": "Initial appointment", "Role Id": "md_pain" });
const initialBlocked = context.reviewGateFromRows_(closed, [], { dea: initialFacts.dea, board: initialFacts.board, npdbRequired: initialFacts.npdbRequired, peerCount: 0 });
assert(initialBlocked.missing.indexOf("NPDB response PDF") !== -1, "initial review waits for the NPDB PDF");
assert(context.tempGrantAllowed_(closed).allowed, "temporary grant waits for license and exclusion screening");
assert(!context.tempGrantAllowed_([]).allowed, "temporary grant is held when screening is open");

const lines = [{ name: "General anesthesia", mustDecide: true }];
const differ = context.validateReviewSubmission_("gb", lines, {
  decisions: { "General anesthesia": { decision: "deny" } }, mdDecisions: { "General anesthesia": { decision: "approve" } },
  conflictCheck: true, reviewerEmail: "md@example.com", applicantEmail: "applicant@example.com",
  governingBodyAuthority: "meeting", authorityDate: "2026-12-08", attested: true, signedBy: "Jordan Blake", drawing: "data:image/png;base64,AAAA"
});
assert(differ.some((item) => item.indexOf("differs") !== -1), "chair needs a rationale when the decision differs");

assert(context.rescreenStatusOk_("Governing Body signed") && context.rescreenStatusOk_("Active"), "final signed files are rescreened");
assert(context.rescreenKey_("A@Example.com", "") === context.rescreenKey_("a@example.com", ""), "rescreen deduplicates email");
const roster = context.applyRosterEvent_([], { type: "initial", name: "Quinn, Casey", role: "CRNA", roleId: "crna", reference: "INI-1", granted: "2026-12-08", expires: "2028-12-08", lines: [{ name: "General anesthesia", status: "Approved" }] });
const changed = context.applyRosterEvent_(roster, { type: "change", name: "Quinn, Casey", role: "CRNA", roleId: "crna", reference: "CHG-1", lines: [{ name: "IV sedation", action: "add", status: "Approved" }, { name: "General anesthesia", action: "remove" }] });
const resigned = context.applyRosterEvent_(changed, { type: "resignation", name: "Quinn, Casey", reference: "RES-1", effective: "2027-01-01" });
assert(roster.length === 1 && changed.some((row) => row.Privilege === "IV sedation" && row.Status === "Approved"), "roster adds a change");
assert(changed.some((row) => row.Privilege === "General anesthesia" && row.Status === "Withdrawn"), "roster removes a privilege");
assert(resigned.every((row) => row.Status === "Withdrawn"), "resignation withdraws the roster");
assert(context.activeRoster_(changed, "2026-12-08").every((row) => row.Status !== "Withdrawn"), "active roster hides withdrawn rows");
const due = context.milestoneExpirationItems_({ appointmentEnd: "2028-12-08", tempEnd: "2027-03-08", peerDue: "2027-12-08", infectionDue: "2027-12-18", tbDue: "2027-12-08", annualDue: "2027-12-08" }, true);
assert(due.some((row) => row.item === "Appointment end" && row.date === "2028-12-08"), "appointment end is written");
assert(due.some((row) => row.item === "Reappraisal due" && row.date === "2028-09-09"), "reappraisal is 90 days before the end");
const checklist = context.reappointmentChecklist_({ education: true, peers: 1, license: true, dea: true, privileges: true, npdbPolicy: "not queried", answers: ["No"] });
assert(checklist.some((item) => item.item === "Peer evaluations" && item.pass === false), "two peer evaluations are required");
assert(context.reviewerBlocked_("Casey@Example.com", "casey@example.com"), "reviewer email cannot match the applicant");

console.log("OK compliance checks");
