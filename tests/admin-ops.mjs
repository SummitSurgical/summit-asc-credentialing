import fs from "fs";
import vm from "vm";
import crypto from "crypto";

function assert(cond, message) { if (!cond) throw new Error(message); }
const props = { ADMIN_TOKEN: "correct-token", PEER_INVITES_ENABLED: "" };
const context = {
  console,
  Utilities: {
    base64Decode() { return []; },
    base64Encode() { return ""; },
    formatDate() { return "2026-12-08"; },
    getUuid() { return crypto.randomUUID(); },
    computeDigest(algorithm, text) {
      if (text === "THROW") throw new Error("digest failed");
      const bytes = [];
      String(text).split("").forEach((ch) => bytes.push(ch.charCodeAt(0)));
      const javaLike = { length: bytes.length };
      bytes.forEach((value, index) => { javaLike[index] = value > 127 ? value - 256 : value; });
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

console.log("OK admin operations");
