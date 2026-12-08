/**
 * One print-ready surveyor PDF per applicant.
 * pdf-lib is bundled in PdfLib.gs. Large folders continue on a one-shot trigger.
 */
/* global PDFLib, DriveApp, DocumentApp, Utilities, PropertiesService, ScriptApp, SpreadsheetApp, ZONE, ADMIN_EMAIL, PSV_FOOTER, safeName_, lockDown_, simplePdf_, mailAdmin_, applicationRecord_, folderFromRecord_, setApplicationCells_, readSnapshot_, htmlToPdfBlob_, personFileName_, bylawsFileId_, bylawsLabel_ */

var PACKET_SEQUENCE = ["application", "bylaws", "attestations", "tb", "influenza", "delineation", "temporary", "appointment", "license", "dea", "board", "cv", "insurance", "caselog", "references", "lifesupport", "uploads", "psv", "npdb", "oig", "sam", "websites", "other"];
var PACKET_TITLES = {
  application: "Application", bylaws: "Medical Staff Bylaws", attestations: "Signed attestations and releases", tb: "Tuberculosis education and acknowledgment",
  influenza: "Influenza and mask acknowledgments", delineation: "Delineation of privileges", temporary: "Temporary privileges letter",
  appointment: "Appointment letter", license: "License and registrations", dea: "DEA and pharmacy", board: "Board certification",
  cv: "Curriculum vitae", insurance: "Insurance", caselog: "Case logs", references: "References", lifesupport: "Life support certification",
  uploads: "Other uploads", psv: "Primary source verification", npdb: "NPDB", oig: "OIG LEIE", sam: "SAM exclusions", websites: "Website printouts", other: "Other files"
};

function classifyCredentialFile_(name) {
  var text = String(name || "");
  if (!text || text === "review-snapshot.json" || text.indexOf("combine-state") === 0 || text.indexOf("Complete Credentialing File") !== -1) return "skip";
  if (/Delineation of Privileges/i.test(text)) return "delineation";
  if (/Temporary Privileges/i.test(text)) return "temporary";
  if (/Initial Appointment|Reappointment/i.test(text)) return "appointment";
  if (/TB Education|Tuberculosis|Annual TB/i.test(text)) return "tb";
  if (/Influenza|mask acknowledgment/i.test(text)) return "influenza";
  if (/Primary Source Verification|\bPSV\b/i.test(text)) return "psv";
  if (/NPDB/i.test(text)) return "npdb";
  if (/LEIE|\bOIG\b/i.test(text)) return "oig";
  if (/\bSAM\b/i.test(text)) return "sam";
  if (/website|printout/i.test(text)) return "websites";
  var id = text.split(" - ")[0];
  var groups = {
    nv_md: "license", nv_rn: "license", nv_aprn: "license", nv_pa_aprn: "license", nv_rad: "license", nv_pharmacy: "license",
    dea: "dea", board_cert: "board", nbcrna: "board", nccpa: "board", cst: "board", arrt: "board",
    cv: "cv", malpractice: "insurance", case_log: "caselog", reference: "references",
    acls: "lifesupport", bls: "lifesupport", pals: "lifesupport"
  };
  if (/\(signed\)\.pdf$/i.test(text)) {
    if (/TB Education|Tuberculosis/i.test(text)) return "tb";
    if (/Influenza|mask/i.test(text)) return "influenza";
    return "attestations";
  }
  if (/Peer Evaluation/i.test(text) || /Reappraisal Data Summary/i.test(text)) return "references";
  if (/Privileges Granted or Withdrawn/i.test(text)) return "appointment";
  if (/Verification summary/i.test(text)) return "psv";
  if (/^signature-|^initials-/.test(text)) return "attestations";
  return groups[id] || "uploads";
}

function orderedPacketFiles_(names) {
  var buckets = {};
  (names || []).forEach(function (name) {
    var kind = classifyCredentialFile_(name);
    if (kind === "skip") return;
    if (!buckets[kind]) buckets[kind] = [];
    buckets[kind].push(name);
  });
  var ordered = [];
  PACKET_SEQUENCE.forEach(function (kind) {
    (buckets[kind] || []).sort().forEach(function (name) { ordered.push({ kind: kind, name: name }); });
  });
  return ordered;
}

function tocEntries_(sections) {
  var cursor = 1;
  return sections.map(function (section) {
    var entry = { title: section.title, page: cursor };
    cursor += section.pages;
    return entry;
  });
}

function scheduleCombinedFile_(reference, notify) {
  if (!reference) return;
  var props = PropertiesService.getScriptProperties();
  var queue = [];
  try { queue = JSON.parse(props.getProperty("COMBINE_QUEUE") || "[]"); } catch (err) { queue = []; }
  var exists = queue.some(function (item) { return (item.reference || item) === reference; });
  if (!exists) queue.push({ reference: reference, notify: !!notify });
  else if (notify) queue = queue.map(function (item) { return (item.reference || item) === reference ? { reference: reference, notify: true } : item; });
  props.setProperty("COMBINE_QUEUE", JSON.stringify(queue));
  var pending = false;
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    if (trigger.getHandlerFunction() === "buildCombinedFile") pending = true;
  });
  if (!pending) ScriptApp.newTrigger("buildCombinedFile").timeBased().after(60 * 1000).create();
}

function adminRebuildCombined_(cfg, params) {
  if (!adminOk_(params.adminToken)) return { status: "error", message: "The administrator token was not accepted." };
  var reference = String(params.reference || "").trim();
  if (!reference) return { status: "error", message: "Enter a reference number." };
  scheduleCombinedFile_(reference, true);
  return { status: "ok", message: "The combined credentialing file will be rebuilt." };
}

var BYLAWS_PACKET_MAX_BYTES = 750 * 1024;
function bylawsPacketBytes_() {
  var id = "";
  var label = "Medical Staff Bylaws";
  try { id = bylawsFileId_(); } catch (err) { console.error(err); }
  try { label = bylawsLabel_(); } catch (err) { console.error(err); }
  function reference() {
    return placeholderPdf_("Medical Staff Bylaws", "Version: " + label + "\nDrive file id: " + (id || "not configured") + "\nThe full bylaws PDF stays in the credentialing folder and is not copied into this file.");
  }
  if (id && typeof DriveApp !== "undefined") {
    try {
      var file = DriveApp.getFileById(id);
      var mime = "";
      try { mime = file.getMimeType() || ""; } catch (err) { mime = ""; }
      var size = file.getSize();
      if (size > 0 && size <= BYLAWS_PACKET_MAX_BYTES && (mime === "application/pdf" || /\.pdf$/i.test(file.getName()))) {
        return { title: "Medical Staff Bylaws", bytes: file.getBlob().getBytes() };
      }
    } catch (err) { console.error(err); }
  }
  return { title: "Medical Staff Bylaws", bytes: reference() };
}
function placeholderPdf_(title, detail) {
  var lines = [title, "", detail || "This file could not be converted. It is still stored in the applicant folder."];
  return Utilities.newBlob(simplePdf_(lines, PSV_FOOTER), "application/pdf").getBytes();
}

function coverPdf_(applicant, entries, meta) {
  var rows = entries.map(function (entry) { return "<tr><td>" + htmlEscape_(entry.title) + "</td><td>" + entry.page + "</td></tr>"; }).join("");
  var html = "<!DOCTYPE html><html><head><meta charset=\"utf-8\"><style>@page{size:letter;margin:0.7in}body{font:12px/1.45 Georgia,serif;color:#242424}h1{font-size:22px}table{width:100%;border-collapse:collapse}td{border-bottom:1px solid #c8bfb6;padding:6px}</style></head><body>" +
    SUMMIT_MARK + "<p style=\"letter-spacing:.08em;font-weight:700\">SUMMIT SURGICAL CENTER</p><h1>Complete Credentialing File</h1><p>" +
    htmlEscape_(applicant.name) + "<br>" + htmlEscape_(applicant.specialty) + "<br>" + htmlEscape_(applicant.applicationType) + "<br>Reference " + htmlEscape_(applicant.reference) +
    "<br>Submitted " + htmlEscape_(applicant.submitted) + "<br>Status " + htmlEscape_(meta.status) + "</p><h2>Contents</h2><table>" + rows + "</table></body></html>";
  return htmlToPdfBlob_(html, "cover.pdf").getBytes();
}

async function pdfPageCount_(bytes) {
  var doc = await PDFLib.PDFDocument.load(toUint8_(bytes), { ignoreEncryption: true });
  return doc.getPageCount();
}

function toUint8_(bytes) {
  if (bytes instanceof Uint8Array) return bytes;
  var out = new Uint8Array(bytes.length);
  for (var i = 0; i < bytes.length; i++) out[i] = bytes[i] & 255;
  return out;
}

async function mergePdfParts_(parts) {
  var merged = await PDFLib.PDFDocument.create();
  for (var i = 0; i < parts.length; i++) {
    try {
      var src = await PDFLib.PDFDocument.load(toUint8_(parts[i].bytes), { ignoreEncryption: true });
      var copied = await merged.copyPages(src, src.getPageIndices());
      copied.forEach(function (page) { merged.addPage(page); });
    } catch (err) {
      console.error(err);
      var placeholder = await PDFLib.PDFDocument.load(toUint8_(placeholderPdf_(parts[i].title, "This section could not be merged.")));
      var fallback = await merged.copyPages(placeholder, placeholder.getPageIndices());
      fallback.forEach(function (page) { merged.addPage(page); });
    }
  }
  var font = await merged.embedFont(PDFLib.StandardFonts.Helvetica);
  var pages = merged.getPages();
  pages.forEach(function (page, index) {
    page.drawText("Summit Surgical Center  |  Confidential  |  Page " + (index + 1) + " of " + pages.length, { x: 36, y: 16, size: 8, font: font });
  });
  return merged.save();
}

function fileBytesAsPdf_(file) {
  var name = file.getName();
  var mime = "";
  try { mime = file.getMimeType() || ""; } catch (err) { mime = ""; }
  try {
    if (mime === "application/pdf" || /\.pdf$/i.test(name)) return file.getBlob().getBytes();
    if (mime === "image/jpeg" || mime === "image/png" || /\.jpe?g$/i.test(name) || /\.png$/i.test(name)) {
      if (file.getSize() > 1500000) return placeholderPdf_(name, "The image is too large to place on one surveyor page. It remains in the applicant folder.");
      var html = "<!DOCTYPE html><html><head><style>@page{size:letter;margin:0.5in}img{max-width:100%;max-height:9in}</style></head><body><p>" + htmlEscape_(name) + "</p><img alt=\"\" src=\"data:" + (mime || "image/jpeg") + ";base64," + Utilities.base64Encode(file.getBlob().getBytes()) + "\"></body></html>";
      return htmlToPdfBlob_(html, "image.pdf").getBytes();
    }
    if (/heic|heif/i.test(mime) || /\.heic$/i.test(name) || /\.heif$/i.test(name)) return placeholderPdf_(name, "HEIC could not be converted. Save a JPEG or PDF copy in the applicant folder.");
    if (/application\/vnd|google-apps|officedocument|msword|excel|powerpoint/i.test(mime)) return file.getAs("application/pdf").getBytes();
  } catch (err) {
    console.error(err);
    return placeholderPdf_(name, "This file could not be converted (" + (err.message || "conversion failed") + ").");
  }
  return placeholderPdf_(name, "This file type could not be converted. It remains in the applicant folder.");
}

async function buildCombinedFile() {
  var props = PropertiesService.getScriptProperties();
  var queue = [];
  try { queue = JSON.parse(props.getProperty("COMBINE_QUEUE") || "[]"); } catch (err) { queue = []; }
  if (!queue.length) return;
  var job = queue[0];
  var reference = job.reference || job;
  var notify = !!(job && job.notify);
  var outcome = "";
  try { outcome = await buildOneCombined_(reference, notify); } catch (err) { console.error(err && err.stack ? err.stack : err); outcome = "drop"; }
  if (outcome !== "continue") queue.shift();
  props.setProperty("COMBINE_QUEUE", JSON.stringify(queue));
  if (queue.length) ScriptApp.newTrigger("buildCombinedFile").timeBased().after(60 * 1000).create();
}

async function buildOneCombined_(reference, notify) {
  var cfg = { sheetId: PropertiesService.getScriptProperties().getProperty("TRACKER_SHEET_ID"), notify: PropertiesService.getScriptProperties().getProperty("NOTIFY_EMAIL") || ADMIN_EMAIL };
  var record = applicationRecord_(cfg, reference);
  if (!record) return;
  var folder = folderFromRecord_(record);
  if (!folder) return;
  var started = Date.now();
  var names = [];
  var listing = folder.getFiles();
  while (listing.hasNext()) names.push(listing.next().getName());
  var ordered = orderedPacketFiles_(names);
  var snapshot = readSnapshot_(folder) || { reference: reference, personal: { firstName: record["First Name"], lastName: record["Last Name"], credentials: record.Credentials }, roleLabel: record.Role, typeLabel: record["Application Type"], applicationType: record["Application Type"] };
  var sections = [];
  var summary = placeholderPdf_("Application summary", [snapshot.personal.lastName + ", " + snapshot.personal.firstName, snapshot.roleLabel, snapshot.typeLabel, "Reference " + reference, "Status " + (record.Status || "")].join("\n"));
  sections.push({ title: PACKET_TITLES.application, bytes: summary });
  var bylawsPart = bylawsPacketBytes_();
  if (bylawsPart && bylawsPart.bytes) sections.push({ title: bylawsPart.title, bytes: bylawsPart.bytes, kind: "bylaws" });
  for (var i = 0; i < ordered.length; i++) {
    if (Date.now() - started > 240000) return "continue";
    var match = null;
    var files = folder.getFilesByName(ordered[i].name);
    if (files.hasNext()) match = files.next();
    var bytes = match ? fileBytesAsPdf_(match) : placeholderPdf_(ordered[i].name, "The file was named in the folder listing but could not be opened.");
    sections.push({ title: PACKET_TITLES[ordered[i].kind] || ordered[i].name, bytes: bytes, kind: ordered[i].kind });
  }
  var grouped = [];
  sections.forEach(function (section) {
    var last = grouped[grouped.length - 1];
    if (last && last.title === section.title) last.parts.push(section.bytes);
    else grouped.push({ title: section.title, parts: [section.bytes] });
  });
  var counted = [];
  for (var g = 0; g < grouped.length; g++) {
    var pages = 0;
    for (var p = 0; p < grouped[g].parts.length; p++) pages += await pdfPageCount_(grouped[g].parts[p]);
    counted.push({ title: grouped[g].title, pages: pages, parts: grouped[g].parts });
  }
  var coverPages = 1;
  var entries = [];
  var cursor = coverPages + 1;
  counted.forEach(function (section) { entries.push({ title: section.title, page: cursor }); cursor += section.pages; });
  var cover = coverPdf_({ name: (snapshot.personal.lastName || "") + ", " + (snapshot.personal.firstName || ""), specialty: snapshot.roleLabel || "", applicationType: snapshot.typeLabel || "", reference: reference, submitted: record["Submitted At"] || "" }, entries, { status: record.Status || "" });
  var actualCover = await pdfPageCount_(cover);
  if (actualCover !== coverPages) {
    entries = [];
    cursor = actualCover + 1;
    counted.forEach(function (section) { entries.push({ title: section.title, page: cursor }); cursor += section.pages; });
    cover = coverPdf_({ name: (snapshot.personal.lastName || "") + ", " + (snapshot.personal.firstName || ""), specialty: snapshot.roleLabel || "", applicationType: snapshot.typeLabel || "", reference: reference, submitted: record["Submitted At"] || "" }, entries, { status: record.Status || "" });
  }
  var parts = [{ title: "Cover", bytes: cover }];
  counted.forEach(function (section) { section.parts.forEach(function (bytes) { parts.push({ title: section.title, bytes: bytes }); }); });
  var saved = await mergePdfParts_(parts);
  var filename = personFileName_(snapshot, "Complete Credentialing File");
  var blob = Utilities.newBlob(Array.from(saved), "application/pdf", filename);
  var created = folder.createFile(blob);
  lockDown_(created);
  var existing = folder.getFilesByName(filename);
  while (existing.hasNext()) {
    var old = existing.next();
    if (old.getId() !== created.getId()) old.setTrashed(true);
  }
  setApplicationCells_(cfg, reference, { "Combined Credentialing File": created.getUrl() });
  if (notify || record["Privilege Review Status"] === "Final") {
    var flag = "COMBINE_MAILED_" + reference;
    var props = PropertiesService.getScriptProperties();
    if (props.getProperty(flag) !== created.getId()) {
      mailAdmin_(cfg, reference, "The complete credentialing file is ready for the surveyor binder.", created.getUrl());
      props.setProperty(flag, created.getId());
    }
  }
}
