import fs from "fs";
import vm from "vm";
import crypto from "crypto";

function assert(cond, message) { if (!cond) throw new Error(message); }

const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n").toString("base64");

function loadServer(fetchImpl, cacheStore, props) {
  const context = {
    console,
    Utilities: {
      base64Decode(data) { return Array.from(Buffer.from(String(data).split(",").pop(), "base64")); },
      base64Encode(bytes) { return Buffer.from(bytes).toString("base64"); },
      formatDate() { return "2026-12-08"; },
      getUuid() { return crypto.randomUUID(); },
      computeDigest() { return [1, 2, 3, 4]; },
      Digest: { SHA_256: "sha256" }
    },
    CacheService: { getScriptCache() { return { get(key) { return cacheStore[key] || null; }, put(key, value) { cacheStore[key] = value; } }; } },
    PropertiesService: { getScriptProperties() { return { getProperty(key) { return props[key] || ""; }, setProperty(key, value) { props[key] = value; } }; } },
    UrlFetchApp: { fetch: fetchImpl }
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(new URL("../apps-script/Config.gs", import.meta.url), "utf8"), context, { filename: "Config.gs" });
  vm.runInContext(fs.readFileSync(new URL("../apps-script/Code.gs", import.meta.url), "utf8"), context, { filename: "Code.gs" });
  vm.runInContext(fs.readFileSync(new URL("../apps-script/Reviews.gs", import.meta.url), "utf8"), context, { filename: "Reviews.gs" });
  vm.runInContext(fs.readFileSync(new URL("../apps-script/Packet.gs", import.meta.url), "utf8"), context, { filename: "Packet.gs" });
  return context;
}

function registry(type, first, last, other) {
  return JSON.stringify({
    result_count: 1,
    results: [{ enumeration_type: type, basic: { first_name: first, last_name: last, status: "A", credential: "CRNA" }, other_names: other || [], taxonomies: [], addresses: [{ state: "NV" }] }]
  });
}
function response(body, code) { return { getResponseCode() { return code || 200; }, getContentText() { return body; } }; }

const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
let page = html.slice(html.indexOf('"use strict";'), html.lastIndexOf("</script>"));
page += "\nglobalThis.__export = { S, payload, SUMMIT_CONFIG };\n";
const noop = () => {};
const el = () => ({ innerHTML: "", hidden: false, querySelectorAll: () => [], addEventListener: noop, getContext: () => ({ clearRect: noop }), focus: noop, textContent: "" });
const front = {
  console, document: { getElementById: () => el(), querySelectorAll: () => [], querySelector: () => null, addEventListener: noop, createElement: () => el() },
  localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
  location: { search: "", pathname: "/" }, history: { replaceState: noop }, navigator: { userAgent: "test" },
  crypto: { randomUUID: () => "11111111-2222-4333-8444-555555555555" },
  fetch: async () => ({ text: async () => "{}", status: 200 }),
  URLSearchParams, Intl, Date, JSON, Object, Array, String, Number, Math, RegExp, Promise, setTimeout, atob, btoa, URL, Blob
};
front.window = front; front.globalThis = front;
vm.createContext(front);
vm.runInContext(fs.readFileSync(new URL("../config.js", import.meta.url), "utf8"), front);
vm.runInContext(page, front, { filename: "index.html" });
const api = front.__export;
const privilege = api.SUMMIT_CONFIG.roles.crna.privileges[0];
const stamp = new Date().toISOString();
api.S.applicationType = "change";
api.S.role = "crna";
api.S.personal = { firstName: "Casey", lastName: "Quinn", credentials: "CRNA", email: "casey@example.com", phone: "7025550100", dob: "1985-03-14", npi: "1234 567 893" };
api.S.reason = "Requesting a change in clinical privileges";
api.S.privacyAcceptedAt = stamp;
api.S.actions = { [privilege]: "add" };
api.S.hydrated = true;
const body = await api.payload();
assert(body.personal.npi === "1234 567 893", "front end keeps the typed NPI for the server to normalize");
assert(body.reason === "Requesting a change in clinical privileges", "reason field serializes as reason");
assert(body.privilegeActions[0].name === privilege && body.privilegeActions[0].action === "add", "privilege action name matches the form");
assert(body.documents.map((doc) => doc.id).join(",") === "case_log,training_cert", "added privileges ask for the case log and training certificate on the form");

const cache = {};
const props = {};
let fetchCalls = 0;
const server = loadServer((url) => {
  fetchCalls += 1;
  const npi = String(url).split("number=")[1];
  if (npi === "1234567893") return response(registry("NPI-1", "Casey", "Quinn"));
  if (npi === "1245319599") return response(registry("NPI-1", "Someone", "Else"));
  if (npi === "1679576722") return response(registry("NPI-1", "Michael", "Smith"));
  if (npi === "1497758544") return response(registry("NPI-1", "Alex", "Smith"));
  if (npi === "1588667638") return response(registry("NPI-2", "", ""));
  if (npi === "1790085601") return response(JSON.stringify({ result_count: 0, results: [] }));
  if (npi === "1000000004") throw new Error("timeout");
  if (npi === "1316936732") return response(registry("NPI-1", "Pat", "Jones", [{ first_name: "Pat", last_name: "Garcia" }]));
  return response("no", 503);
}, cache, props);
const cfg = { today: "2026-12-08", now: Date.now(), maxFile: 4 * 1024 * 1024, maxTotal: 80 * 1024 * 1024 };
function file(name) { return { name, data: pdf }; }
function sig(name) { return { signedBy: name, signedAt: stamp, drawing: png }; }
body.personal.engagement = "independent contractor";
body.personal.contractReference = "None";
body.personal.crnaRestrictions = "None";
body.personal.crnaProgramAccreditor = "Example Council";
body.personal.crnaGraduationDate = "2010-06-01";
body.questions = [{ id: "q_change", answer: "No", explanation: "" }];
body.documents.forEach((doc) => { doc.files = [file(doc.id + ".pdf")]; });
["esign", "privilege", "provider", "release", "crna_supervision", "crna_guidelines"].forEach((id) => { body.signatures[id] = sig("Casey Quinn"); });
const accepted = server.validateSubmission_(JSON.stringify(body), cfg);
assert(!accepted.error, "CHG CRNA with NPI 1234567893 and a reason: " + JSON.stringify(accepted.error && accepted.error.errors));
assert(accepted.value.personal.npi === "1234567893", "server strips spaces before the Luhn check");
assert(accepted.value.reason.indexOf("change in clinical privileges") !== -1, "server keeps the reason");
assert(accepted.value.npiNameCheck === "NPI name check verified", "matching registry name is verified");
const missingUploads = JSON.parse(JSON.stringify(body));
missingUploads.documents = [];
const missingResult = server.validateSubmission_(JSON.stringify(missingUploads), cfg);
assert(missingResult.error && missingResult.error.message.indexOf("Upload") === 0, "a filled NPI and reason still names the missing upload");
assert(missingResult.error.message !== "The application could not be accepted.", "the review step is not left with only the generic sentence");
assert(fetchCalls === 1, "registry was queried");
const again = server.validateSubmission_(JSON.stringify(body), cfg);
assert(!again.error && fetchCalls === 1, "the registry response is cached");

const mismatch = JSON.parse(JSON.stringify(body));
mismatch.personal.npi = "1245319599";
mismatch.personal.firstName = "Casey";
mismatch.personal.lastName = "Quinn";
const mismatchResult = server.validateSubmission_(JSON.stringify(mismatch), cfg);
assert(mismatchResult.error && mismatchResult.error.message === "This NPI is registered to a different provider name.", "mismatch message is specific");
assert(JSON.stringify(mismatchResult.error).indexOf("Someone") === -1 && JSON.stringify(mismatchResult.error).indexOf("Else") === -1, "the other name is not returned");

assert(server.judgeNpiRecord_(JSON.parse(registry("NPI-1", "Michael", "Smith")), "Mike", "Smith").ok, "Mike matches Michael");
assert(server.judgeNpiRecord_(JSON.parse(registry("NPI-1", "Alex", "Smith")), "Alex", "Smith-Jones").ok, "hyphenated last name partial match");
assert(server.judgeNpiRecord_(JSON.parse(registry("NPI-2", "Org", "Name")), "Casey", "Quinn").error === "This NPI is registered to an organization, not an individual provider.", "organization NPI is rejected");
assert(server.judgeNpiRecord_({ result_count: 0, results: [] }, "Casey", "Quinn").error === "This NPI was not found in the national NPI registry.", "missing NPI");
assert(server.judgeNpiRecord_(JSON.parse(registry("NPI-1", "Pat", "Jones", [{ first_name: "Pat", last_name: "Garcia" }])), "Pat", "Garcia").ok, "other_names match");
const outageBody = JSON.parse(JSON.stringify(body));
outageBody.personal.npi = "1000000004";
const outage = server.validateSubmission_(JSON.stringify(outageBody), cfg);
assert(!outage.error && outage.value.npiNameCheck === "NPI name check pending - registry unavailable", "outage does not block submission");
const logged = server.interpretNpi_({ npi: "1245319599", firstName: "Casey", lastName: "Quinn" }, JSON.parse(registry("NPI-1", "Someone", "Else")), "https://example.test");
assert(logged.details === "This NPI is registered to a different provider name.", "verification log omits the other name");
assert(logged.details.indexOf("Someone") === -1, "log details have no foreign name");

const value = accepted.value;
value.reference = "CHG-20261208-TEST0001";
value.immunizations = [{
  id: "flu", label: "Influenza", choice: "decline", signature: sig("Casey Quinn"),
  fluDecline: { reason: "personal", reasonText: "Personal reasons", questionsForSummit: "", educated: true, questionsAnswered: true, maskAcknowledged: true }
}, {
  id: "tb", label: "Tuberculosis", choice: "education", signature: sig("Casey Quinn"), questions: [], risks: [], education: true
}];
const plan = server.signedRecordPlan_(value);
const titles = plan.map((item) => item.title);
["Electronic signature consent", "Authorization, acknowledgement, and release", "Privilege certification", "Provider attestation", "Influenza declination and mask acknowledgment", "Annual TB Education and Acknowledgment"].forEach((title) => {
  assert(titles.indexOf(title) !== -1, "missing signed record " + title);
});
assert(plan.length === Object.keys(value.signatures).length + 2, "one record per signature step");
const release = plan.filter((item) => item.id === "release")[0];
const htmlOut = server.signedPdfHtml_(release, value);
assert(htmlOut.indexOf(server.SUMMIT_CONFIG.signedDocs.release.paragraphs[0].slice(0, 40)) !== -1, "PDF contains the shared release text");
assert(htmlOut.indexOf("Casey Quinn") !== -1 && htmlOut.indexOf("CHG-20261208-TEST0001") !== -1, "PDF has the typed name and reference");
assert(htmlOut.indexOf("data:image/png") !== -1, "PDF embeds the signature image");
const names = plan.map((item) => server.personFileName_(value, item.title + " (signed)"));
assert(names.every((name) => /Quinn, Casey - .+ \(signed\)\.pdf/.test(name)), "signed file names");
assert(names.length === new Set(names).size, "one file per signature step");
assert(server.classifyCredentialFile_(names[0]) === "attestations", "signed PDFs go in the packet");
assert(server.classifyCredentialFile_("Quinn, Casey - Annual TB Education and Acknowledgment (signed).pdf") === "tb", "TB signed PDF is grouped");
assert(!/signature-/.test(names.join(" ")), "the record is the signed PDF, not a bare signature image");

assert(server.draftMayEmail_("casey@example.com", { personal: { firstName: "Casey", lastName: "Quinn", email: "casey@example.com" } }), "resume email when name and own email match");
assert(!server.draftMayEmail_("other@example.com", { personal: { firstName: "Casey", lastName: "Quinn", email: "casey@example.com" } }), "resume email must be the draft email");
assert(!server.draftMayEmail_("casey@example.com", { personal: { firstName: "", lastName: "Quinn", email: "casey@example.com" } }), "resume email needs a name");
assert(server.pageWaitOk_(Date.now() - 6000), "five seconds on the page is enough");
assert(!server.pageWaitOk_(Date.now() - 1000), "a faster request is rejected");
assert(!server.draftShouldPurge_("2026-12-08", true), "submitted drafts are kept");
assert(!server.draftShouldPurge_("", false), "missing last-saved time is not treated as a creation date");
assert(server.draftShouldPurge_("2026-01-01", false), "an old last-saved draft can be purged");
for (let i = 0; i < 8; i++) assert(server.draftRateOk_("one@example.com"), "hourly slot " + i);
assert(!server.draftRateOk_("one@example.com"), "eighth email in the hour stops the next one");
props.DRAFT_EMAILS_DAY = "2026-12-08:50";
assert(!server.draftRateOk_("two@example.com"), "50 resume emails in a day stops everyone");

console.log("OK crna payload, npi match, signed records, draft limits");
