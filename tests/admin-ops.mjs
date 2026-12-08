import fs from "fs";
import vm from "vm";
import crypto from "crypto";

function assert(cond, message) { if (!cond) throw new Error(message); }
const props = { ADMIN_TOKEN: "correct-token", PEER_INVITES_ENABLED: "" };
let digestThrows = false;
const context = {
  console,
  ContentService: {
    MimeType: { TEXT: "text/plain", CSV: "text/csv" },
    createTextOutput(text) {
      const output = { body: String(text), mime: "" };
      output.setMimeType = function (mime) { this.mime = mime; return this; };
      return output;
    }
  },
  Utilities: {
    base64Decode() { return []; },
    base64Encode() { return ""; },
    formatDate() { return "2026-12-08"; },
    getUuid() { return crypto.randomUUID(); },
    computeDigest(algorithm, text) {
      if (text === "THROW" || digestThrows) throw new Error("digest failed");
      const signed = [];
      crypto.createHash("sha256").update(String(text), "utf8").digest().forEach((value) => {
        signed.push(value > 127 ? value - 256 : value);
      });
      const javaLike = { length: signed.length };
      signed.forEach((value, index) => { javaLike[index] = value; });
      return javaLike;
    },
    Charset: { UTF_8: "UTF-8" },
    Digest: { SHA_256: "sha256" }
  },
  PropertiesService: { getScriptProperties() { return { getProperty(key) { return props[key] || ""; }, setProperty(key, value) { props[key] = value; } }; } }
};
vm.createContext(context);
["Config.gs", "Code.gs", "Compliance.gs", "Reviews.gs"].forEach((name) => {
  vm.runInContext(fs.readFileSync(new URL("../apps-script/" + name, import.meta.url), "utf8"), context, { filename: name });
});

assert(context.adminOk_("correct-token") === true, "the right administrator token is accepted");
assert(context.adminOk_("wrong-token") === false, "a wrong administrator token is not accepted");
let threw = false;
try { context.adminOk_("THROW"); } catch (err) { threw = true; }
assert(!threw && context.adminOk_("THROW") === false, "a token check that cannot hash does not throw");
const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
assert(html.indexOf("peer-form") !== -1 && html.indexOf("Clinical judgment") === -1, "the peer form is built from the shared questions");
assert(html.indexOf("function peerFormHtml") !== -1 && html.indexOf("peer-comments") !== -1 && html.indexOf("peer-name") !== -1 && html.indexOf("peer-date") !== -1, "the peer page collects comments, a typed signature, and a date");
const model = context.peerFormModel_();
assert(model.questions.some((item) => item.indexOf("Clinical judgment") !== -1), "judgment is on the peer form");
assert(model.questions.some((item) => item.indexOf("Technical skill") !== -1), "technical skill is on the peer form");
assert(model.questions.some((item) => item.toLowerCase().indexOf("ethics") !== -1), "ethics is on the peer form");
assert(model.recommendation.indexOf("Yes") !== -1, "a recommendation is required");
const gaps = context.peerAnswersOk_({ answers: {}, recommendation: "", comments: "", signedBy: "", signedOn: "" });
assert(gaps.indexOf("Recommendation") !== -1 && gaps.indexOf("Comments") !== -1 && gaps.indexOf("Typed signature") !== -1 && gaps.indexOf("Date") !== -1, "an empty peer form is rejected");
assert(context.countReturnedPeers_([{ Status: "Sent" }, { Status: "Returned" }, { status: "Returned" }]) === 2, "returned peer evaluations are counted from the sheet rows");
assert(context.peerInvitesEnabled_() === false, "peer invites stay off until PEER_INVITES_ENABLED is true");
props.PEER_INVITES_ENABLED = "true";
assert(context.peerInvitesEnabled_() === true, "the script property turns invites on");
const csv = context.rosterCsv_([{ Name: "Quinn, Casey", Role: "CRNA", Privilege: "General anesthesia", Status: "Approved", Conditions: "", "Granted Date": "2026-12-08", Expires: "2028-12-08", "Source Reference": "INI-1", "Staff category": "Allied health" }]);
assert(csv.indexOf("Name,Role,Privilege") === 0 && csv.indexOf("Quinn, Casey") !== -1 && csv.indexOf("General anesthesia") !== -1, "roster export is a real CSV");
assert(context.APPLICATION_HEADERS.indexOf("Last exclusion screen") !== -1, "the exclusion screen date is a tracker column");

const rawToken = "ANan0BObo1CPcp2DQdq3ERer4FSfs5GTgt6HUhu7IVi";
assert(rawToken.length === 43, "the sample administrator token is 43 characters");
const signedDigest = [];
crypto.createHash("sha256").update(rawToken, "utf8").digest().forEach((value) => signedDigest.push(value > 127 ? value - 256 : value));
assert(signedDigest.some((byte) => byte < 0) && signedDigest.some((byte) => byte >= 0 && byte < 16), "the Apps Script digest has a negative byte and a byte that needs a leading zero");
assert(context.sha_(rawToken) === crypto.createHash("sha256").update(rawToken, "utf8").digest("hex"), "signed Apps Script bytes hash to SHA-256");
const asciiHex = crypto.createHash("sha256").update(rawToken, "ascii").digest("hex");
assert(context.sha_(rawToken) === asciiHex, "UTF-8 and the default charset match for a URL-safe token");
props.ADMIN_TOKEN = rawToken;
assert(context.adminOk_(rawToken) === true, "the raw 43-character token is accepted");
assert(context.adminOk_("wrong-token") === false, "a wrong token is still rejected");
digestThrows = true;
let hashThrew = false;
try { assert(context.adminOk_(rawToken) === true, "a correct raw token is accepted when the digest throws"); }
catch (err) { hashThrew = true; }
assert(!hashThrew, "a digest failure does not throw out of the token check");
assert(context.adminOk_("wrong-token") === false, "a wrong token is rejected when the digest throws");
digestThrows = false;
props.ADMIN_TOKEN = "correct-token";

context.readConfig_ = function () { return { folderId: "folder", sheetId: "sheet", notify: "admin@summitsurgicalnv.com" }; };
let exports = 0;
context.exportRoster_ = function () {
  exports += 1;
  return { status: "ok", title: "Operating Room Surgical Privilege Roster", csv: "Name,Role\n\"Quinn, Casey\",CRNA\n", rows: 1 };
};
const denied = context.doGet({ parameter: { action: "roster-export", format: "csv", adminToken: "wrong-token" } });
assert(exports === 0 && JSON.parse(denied.body).message === "The administrator token was not accepted.", "roster-export rejects the wrong adminToken parameter");
const misnamed = context.doGet({ parameter: { action: "roster-export", format: "csv", token: "correct-token" } });
assert(JSON.parse(misnamed.body).message === "The administrator token was not accepted.", "the administrator check reads adminToken");
const csvResponse = context.doGet({ parameter: { action: "roster-export", format: "csv", adminToken: "correct-token" } });
assert(csvResponse.mime === "text/csv" && csvResponse.body.indexOf("Name,Role\n") === 0 && csvResponse.body.indexOf("{") !== 0, "format=csv is a raw text/csv body");
const wrapped = context.doGet({ parameter: { action: "roster-export", adminToken: "correct-token" } });
assert(wrapped.mime === "text/plain" && JSON.parse(wrapped.body).csv.indexOf("Name,Role") === 0, "roster-export without format stays JSON");

console.log("OK admin operations");
