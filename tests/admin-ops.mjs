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
    base64Encode(bytes) { return Buffer.from(bytes).toString("base64"); },
    newBlob(data) { return { getBytes() { return data; } }; },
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
["Config.gs", "Code.gs", "Compliance.gs", "Reviews.gs", "Packet.gs"].forEach((name) => {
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

let openedBylaws = "";
context.DriveApp = {
  getFileById(id) {
    openedBylaws = id;
    const large = id === "TooLargeForTheSurveyorPacket1";
    return {
      getName() { return "Medical Staff Bylaws.pdf"; },
      getMimeType() { return "application/pdf"; },
      getSize() { return large ? 2 * 1024 * 1024 : 4; },
      getBlob() { return { getBytes() { return [37, 80, 68, 70]; } }; }
    };
  }
};
const bylawsResponse = context.doGet({ parameter: { action: "bylaws", file: "not-this-file", fileId: "also-not-this" } });
const bylaws = JSON.parse(bylawsResponse.body);
assert(bylawsResponse.mime === "text/plain" && bylaws.status === "file", "bylaws is JSON the page can turn into a Blob");
assert(openedBylaws === "1iZl-Yr71JedyQsOjRBDeLBHwNtsGC_nc", "the request file id is ignored");
assert(bylaws.fileId === openedBylaws && bylaws.label === "View Medical Staff Bylaws (DRAFT for testing)", "the draft label and configured file are returned");
assert(bylaws.data === Buffer.from([37, 80, 68, 70]).toString("base64") && bylaws.mime === "application/pdf", "the PDF bytes are base64");
props.BYLAWS_FILE_ID = "SignedBylawsFileId123456";
props.BYLAWS_LABEL = "View Medical Staff Bylaws";
const swapped = JSON.parse(context.doGet({ parameter: { action: "bylaws", file: "1iZl-Yr71JedyQsOjRBDeLBHwNtsGC_nc" } }).body);
assert(openedBylaws === "SignedBylawsFileId123456" && swapped.label === "View Medical Staff Bylaws", "script properties swap the file and the label");
const smallPacket = context.bylawsPacketBytes_();
assert(Array.from(smallPacket.bytes).join(",") === "37,80,68,70", "a small bylaws PDF is included in the combined file");
props.BYLAWS_FILE_ID = "TooLargeForTheSurveyorPacket1";
const referencePacket = context.bylawsPacketBytes_();
assert(String(referencePacket.bytes).indexOf("TooLargeForTheSurveyorPacket1") !== -1 && String(referencePacket.bytes).indexOf("View Medical Staff Bylaws") !== -1, "a large bylaws PDF is a version and file-id page");
delete props.BYLAWS_FILE_ID;
delete props.BYLAWS_LABEL;

const reviewToken = "AbcdEFghij0123456789KLMNOPQRSTuvwxyz12";
const peerToken = "peerToken0123456789abcdefghijklmnopqrstuv";
const reviewHash = context.sha_(reviewToken);
const peerHash = context.sha_(peerToken);
assert(/^[0-9a-f]{64}$/.test(reviewHash) && reviewHash === context.sha_(reviewToken) && peerHash !== reviewHash, "review and peer tokens still hash to a stable SHA-256");
const reviewValues = [
  ["Token Hash", "Reference Number", "Stage", "Expires", "Status", "Created", "Signed At", "Signer Name", "Decisions"],
  [reviewHash, "INI-1", "md", "2027-01-01", "Open", "2026-12-08", "", "", ""]
];
context.SpreadsheetApp = {
  openById() {
    return {
      getSheetByName(name) {
        if (name === "Reviews") {
          return {
            getLastRow() { return reviewValues.length; },
            getLastColumn() { return reviewValues[0].length; },
            getRange() { return { getValues() { return reviewValues; } }; }
          };
        }
        if (name === "Peer Evaluations") {
          return {
            getLastRow() { return 2; },
            getLastColumn() { return 2; },
            getRange() { return { getValues() { return [["Token Hash", "Reference Number", "Status"], [peerHash, "INI-1", "Sent"]]; } }; }
          };
        }
        return null;
      }
    };
  }
};
const reviewRow = context.findTokenRow_({ sheetId: "sheet" }, reviewToken);
assert(reviewRow && reviewRow.reference === "INI-1" && reviewRow.stage === "md", "a stored review token still opens after the raw admin-token change");
assert(context.findTokenRow_({ sheetId: "sheet" }, peerToken) === null, "another token does not open that review");
const peerOpen = context.peerPayload_({ sheetId: "sheet" }, peerToken);
assert(peerOpen.status === "open" && peerOpen.reference === "INI-1", "a stored peer token still opens");
digestThrows = true;
assert(context.sha_(reviewToken) === "" && context.findTokenRow_({ sheetId: "sheet" }, reviewToken) === null, "an empty review hash does not match a stored link");
assert(context.peerPayload_({ sheetId: "sheet" }, peerToken).status === "error", "an empty peer hash does not match a stored link");
digestThrows = false;
console.log("smoke: review and peer token hashes still match the stored SHA-256 after raw admin-token comparison");

const portal = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
assert(portal.indexOf("View Medical Staff Bylaws (DRAFT for testing)") !== -1 && portal.indexOf('id="bylaws-read"') !== -1 && portal.indexOf("action=bylaws") !== -1, "the attestation step links the draft bylaws and keeps the checkbox");

console.log("OK admin operations");
