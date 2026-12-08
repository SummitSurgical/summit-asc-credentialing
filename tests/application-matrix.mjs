import fs from "fs";
import vm from "vm";
import crypto from "crypto";

const context = {
  console,
  Utilities: {
    base64Decode(data) { return Array.from(Buffer.from(data, "base64")); },
    formatDate() { return "2026-12-08"; },
    getUuid() { return crypto.randomUUID(); },
    computeDigest() { return [1, 2, 3]; },
    Digest: { SHA_256: "sha256" }
  }
};
vm.createContext(context);
vm.runInContext(fs.readFileSync(new URL("../apps-script/Config.gs", import.meta.url), "utf8"), context);
vm.runInContext(fs.readFileSync(new URL("../apps-script/Code.gs", import.meta.url), "utf8"), context);

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64").toString("base64");
const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n").toString("base64");
const stamp = new Date().toISOString();
const cfg = { today: "2026-12-08", now: Date.now(), maxFile: 4 * 1024 * 1024, maxTotal: 80 * 1024 * 1024, folderId: "", sheetId: "", clientSubmissionId: "" };
const supervision = context.SUMMIT_CONFIG.physicianSupervision;

function sig(name) {
  return { signedBy: name, signedAt: stamp, drawing: png, credentials: "CRNA", licenseNumber: "NV100", hours: "40", initials: png };
}
function file(name) {
  return { name, data: /\.(png|jpe?g)$/i.test(name) ? png : pdf };
}
function pickPrivilege(role) {
  const fluoro = role.fluoroPrivileges || [];
  const skip = new Set([supervision.sedation, supervision.fluoro, supervision.crna, supervision.mac]);
  return role.privileges.find((name) => !skip.has(name) && fluoro.indexOf(name) < 0 && !/other procedures/i.test(name)) || role.privileges[0] || "";
}
function flagsFor(role, type, privileges, actions) {
  const added = actions.filter((item) => item.action === "add").map((item) => item.name);
  const chosen = type === "change" ? added : privileges;
  const fluoroNames = role.fluoroPrivileges || [];
  const fluoro = chosen.some((name) => fluoroNames.indexOf(name) !== -1);
  return {
    fluoro: type !== "change" && fluoro,
    addedPrivileges: added,
    addedFluoro: type === "change" && fluoro,
    sedation: type !== "change" && chosen.indexOf(supervision.sedation) !== -1,
    addedSedation: type === "change" && chosen.indexOf(supervision.sedation) !== -1,
    fluoroPermit: type !== "change" && chosen.indexOf(supervision.fluoro) !== -1,
    addedFluoroPermit: type === "change" && chosen.indexOf(supervision.fluoro) !== -1,
    specimenChanged: false
  };
}
function tb(name, type) {
  const form = context.SUMMIT_CONFIG.tbForm;
  const questions = form.questions.map((text) => ({ text, answer: "No" }));
  const signed = { printName: name, formDate: "2026-12-08", education: true, signature: sig(name), questions, risks: [] };
  if (type !== "initial") return Object.assign({ id: "tb", choice: "education", files: [], reviewFiles: [] }, signed);
  return Object.assign({
    id: "tb", choice: "test", testType: "igra", date: "2026-06-01", result: "Negative", induration: "",
    files: [file("tb.pdf")], reviewFiles: [], positiveDate: "", cxrDate: "", cxrClear: false, treatment: "", treatmentText: ""
  }, signed);
}
function payload(roleId, type) {
  const role = context.SUMMIT_CONFIG.roles[roleId];
  const full = role.label.indexOf(" ") > 0 ? role.label : "Casey " + role.label;
  const parts = full.split(" ");
  const first = "Casey";
  const last = "Quinn";
  const name = first + " " + last;
  const privilege = pickPrivilege(role);
  const privileges = type === "change" || !privilege || role.privilegeForm === "first_assist" ? [] : [privilege];
  const actions = type === "change" && role.privilegeForm ? [{ name: privilege, action: "add" }] : [];
  const flags = flagsFor(role, type, privileges, actions);
  const req = context.requirementsFor(roleId, type, flags);
  if (!req || req.error) return { blocked: req && req.error };
  const documents = (req.documents || []).filter((doc) => doc.mode !== "optional").map((doc) => {
    const spec = context.SUMMIT_CONFIG.docs[doc.id];
    return {
      id: doc.id,
      held: doc.mode === "ifHeld" ? "no" : "",
      notHeldReason: doc.id === "nv_pharmacy" ? "Does not prescribe or dispense" : "",
      selected: doc.mode === "update",
      number: spec.number ? (doc.id === "dea" ? "AB1234563" : "NV100") : "",
      expires: spec.expires || doc.mode === "update" ? "2027-06-01" : "",
      schedulesConfirmed: !!spec.schedules,
      files: doc.mode === "ifHeld" ? [] : [file((doc.id === "badge_photo" ? doc.id + ".png" : doc.id + ".pdf"))]
    };
  });
  if (type === "document_update") {
    const first = req.documents[0];
    const spec = context.SUMMIT_CONFIG.docs[first.id];
    documents.length = 0;
    documents.push({
      id: first.id, held: "", selected: true,
      number: spec.number ? "NV100" : "",
      expires: "2027-06-01",
      schedulesConfirmed: false,
      files: [file(first.id + ".pdf")]
    });
  }
  const data = {
    honeypot: "", clientSubmissionId: "11111111-2222-4333-8444-555555555555",
    applicationType: type, role: roleId,
    personal: {
      firstName: first, middleName: "", lastName: last, otherNames: "", credentials: parts[0] === "Casey" ? "RN" : "MD",
      email: type + "." + roleId + "@example.com", phone: "7025550100", dob: "1985-03-14", gender: "",
      address: "100 Example Avenue", city: "Las Vegas", state: "NV", zip: "89101",
      npi: role.npiRequired ? "1245319599" : "", gaps: "None",
      emergencyName: "Pat Example", emergencyRelationship: "Spouse", emergencyPhone: "7025550199",
      schools: (role.schools || []).map((school) => ({ id: school.id, name: "Example School", year: "2008" })),
      malpracticeCarrier: "Example Mutual", malpracticePolicy: "EX-100", malpracticeExp: "2027-12-31",
      malpracticePerOccurrence: "1000000", malpracticeAggregate: "3000000",
      engagement: "independent contractor", contractReference: "None",
      crnaRestrictions: roleId === "crna" ? "None" : "",
      crnaProgramAccreditor: roleId === "crna" ? "Example Council" : "",
      crnaGraduationDate: roleId === "crna" ? "2010-06-01" : "",
      stCeHours: roleId === "surgical_tech" ? "15" : "",
      cstCertified: "yes",
      otherLicenses: "None",
      practiceExperience: "Practice at Example Hospital since 2010",
      hospitalPrivileges: "Example Hospital"
    },
    currentProviderName: name, currentProviderEmail: type + "." + roleId + "@example.com",
    changesSince: "None", reason: "Requesting a change in clinical privileges",
    specimenChanged: false, bylawsRead: true, privacyAcceptedAt: stamp,
    privileges, privilegeActions: actions, otherProcedures: "",
    firstAssist: { appointmentType: type === "reappointment" ? "Reappointment" : "Initial", supervisingPhysician: "Alex Rivera MD", tasks: ["Patient positioning"], surgeons: [{ name: "Alex Rivera", procedures: "SI fusion" }] },
    resignation: { effectiveDate: "2027-01-15", scope: "all", privileges: [], reason: "", acknowledged: true, underInvestigation: "No" },
    documents, immunizations: [], references: [], questions: [], signatures: {}, caqh: null
  };
  data.credentialsFix = roleId;
  if (roleId === "crna") data.personal.credentials = "CRNA";
  else if (role.group === "Physician") data.personal.credentials = "MD";
  else if (roleId === "first_assist") data.personal.credentials = "PA-C";
  else if (roleId === "surgical_tech") data.personal.credentials = "CST";
  else if (roleId === "rad_tech") data.personal.credentials = "RT";
  else data.personal.credentials = "RN";
  data.immunizations = (req.immunizations || []).map((id) => id === "tb" ? tb(name, type) : ({
    id, choice: "upload", date: id === "flu" ? "2026-10-15" : "", files: [file(id + ".pdf")]
  }));
  data.references = Array.from({ length: req.references || 0 }, (_, i) => ({
    name: "Riley Chen", credentials: "MD", specialty: "Anesthesiology", organization: "Example Hospital",
    phone: "7025550188", email: "riley" + i + "@example.com", relationship: "Colleague", yearsKnown: "2022 to 2024", bestTime: ""
  }));
  data.questions = context.SUMMIT_CONFIG.healthQuestions.map((q) => ({ id: q.id, answer: "No", explanation: "" }));
  (req.signatures || []).forEach((id) => { data.signatures[id] = sig(name); });
  if (req.caqh) data.caqh = { number: "12345678", attestDate: "2026-11-01", signedBy: name, signedAt: stamp, drawing: png, file: file("caqh.pdf") };
  return data;
}

const types = context.SUMMIT_CONFIG.applicationTypes.map((item) => item.id);
const roles = Object.keys(context.SUMMIT_CONFIG.roles);
let failed = 0;
types.forEach((type) => {
  roles.forEach((roleId) => {
    const role = context.SUMMIT_CONFIG.roles[roleId];
    const data = payload(roleId, type);
    if (data.blocked) {
      const probed = context.validateSubmission_(JSON.stringify({
        honeypot: "", applicationType: type, role: roleId, privacyAcceptedAt: stamp,
        personal: { firstName: "Casey", lastName: "Quinn", credentials: "RN", email: "casey@example.com", phone: "7025550100", dob: "1985-03-14" },
        privileges: [], privilegeActions: [], documents: [], signatures: {}
      }), cfg);
      const message = probed.error && probed.error.message;
      if (type === "change" && !role.privilegeForm && message === "Change of privileges applies to a role with a privilege form.") {
        console.log("OK", type, roleId, "no privilege form");
        return;
      }
      console.log("FAIL", type, roleId, message || data.blocked);
      failed += 1;
      return;
    }
    const result = context.validateSubmission_(JSON.stringify(data), cfg);
    if (type === "change" && !role.privilegeForm) {
      const message = result.error && result.error.message;
      if (message === "Change of privileges applies to a role with a privilege form.") console.log("OK", type, roleId, "no privilege form");
      else { console.log("FAIL", type, roleId, message || "was accepted"); failed += 1; }
      return;
    }
    if (result.error) {
      console.log("FAIL", type, roleId, (result.error.errors || [result.error.message]).slice(0, 8).join(" | "));
      failed += 1;
    } else console.log("OK", type, roleId, result.value.prefix);
  });
});
if (failed) {
  console.log("FAILED", failed);
  process.exit(1);
}
console.log("OK", types.length * roles.length, "application and role combinations");
