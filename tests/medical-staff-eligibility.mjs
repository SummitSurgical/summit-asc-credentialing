import fs from "fs";
import vm from "vm";
import crypto from "crypto";

function assert(cond, message) { if (!cond) throw new Error(message); }
const files = ["config.js", "index.html", "apps-script/Config.gs", "apps-script/Code.gs", "apps-script/Reviews.gs", "SETUP.md"];
files.forEach((name) => {
  const text = fs.readFileSync(new URL("../" + name, import.meta.url), "utf8");
  assert(!/chiro|podiatr|\bDPM\b/i.test(text), name + " still mentions chiropractic or podiatry");
});
const context = {
  console,
  Utilities: {
    base64Decode() { return []; },
    base64Encode() { return ""; },
    formatDate() { return "2026-12-08"; },
    getUuid() { return crypto.randomUUID(); },
    computeDigest() { return [1, 2, 3]; },
    Digest: { SHA_256: "sha256" }
  }
};
vm.createContext(context);
["Config.gs", "Code.gs", "Compliance.gs", "Reviews.gs"].forEach((name) => {
  vm.runInContext(fs.readFileSync(new URL("../apps-script/" + name, import.meta.url), "utf8"), context, { filename: name });
});
assert(context.SUMMIT_CONFIG.medicalStaffDegrees.join(",") === "MD,DO", "degrees are MD and DO");
assert(context.SUMMIT_CONFIG.medicalStaffMembership.indexOf("MD") !== -1 && context.SUMMIT_CONFIG.medicalStaffMembership.indexOf("DO") !== -1, "membership names MD and DO");
assert(!/chiro|podiatr|\bDPM\b/i.test(context.SUMMIT_CONFIG.medicalStaffMembership), "membership text does not name chiropractic or podiatry");
Object.keys(context.SUMMIT_CONFIG.roles).forEach((id) => {
  assert(!/chiro|podiatr|\bDPM\b/i.test(context.SUMMIT_CONFIG.roles[id].label), "role option " + id);
});
const letter = context.letterHtml_(context.letterModel_({
  personal: { firstName: "Alex", lastName: "Rivera", credentials: "DO" },
  role: "md_pain", roleLabel: "Pain Management physician", reference: "INI-1", typeLabel: "Initial appointment", applicationType: "initial"
}, "initial", { appointmentStart: "2026-12-08", appointmentEnd: "2028-12-08" }, [], null, null));
assert(letter.indexOf("MD or DO degree") !== -1, "the medical staff letter states MD and DO eligibility");
assert(!/chiro|podiatr|\bDPM\b/i.test(letter), "the letter does not mention chiropractic or podiatry");
const allied = context.letterHtml_(context.letterModel_({
  personal: { firstName: "Casey", lastName: "Quinn", credentials: "CRNA" },
  role: "crna", roleLabel: "CRNA", reference: "INI-2", typeLabel: "Initial appointment", applicationType: "initial"
}, "allied_initial", { appointmentStart: "2026-12-08", appointmentEnd: "2028-12-08" }, [], null, null));
assert(allied.indexOf("not an appointment to the medical staff") !== -1, "allied health is not a medical staff appointment");
console.log("OK medical staff eligibility");
