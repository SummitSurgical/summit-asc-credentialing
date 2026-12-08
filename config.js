/* Shared credentialing rules for the static page and Apps Script.
   Keep this file identical to apps-script/Config.gs. */
var APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbxbZ3tHnBDAQ-X_SyLIdYaeH57ntZK3nSavI56YV8AXzUVNKn4ExEVRF6mpl_Y-jP_8Sw/exec";
var PORTAL_URL = "https://summitsurgical.github.io/summit-asc-credentialing/";
var BYLAWS_FILE_ID = "1iZl-Yr71JedyQsOjRBDeLBHwNtsGC_nc";
var BYLAWS_LABEL = "View Medical Staff Bylaws (DRAFT for testing)";
var SUMMIT_CONFIG = {
  immunizations: [
    { id: "hbv", label: "Hepatitis B", declinable: true, needsDate: false, hint: "Vaccine series or a positive titer. A signed declination is accepted." },
    { id: "mmr", label: "MMR (measles, mumps, rubella)", declinable: false, needsDate: false, hint: "Two doses, a positive titer, or a physician note of contraindication." },
    { id: "varicella", label: "Varicella", declinable: false, needsDate: false, hint: "Two doses, a positive titer, or a physician note of contraindication." },
    { id: "tdap", label: "Tdap (tetanus, diphtheria, pertussis)", declinable: false, needsDate: false, hint: "A Tdap record, or a physician note of contraindication." },
    { id: "flu", label: "Influenza", declinable: true, needsDate: true, dateLabel: "Date given", hint: "The flu season runs October 1 through March 31. The current season's vaccine is due by October 31. Enter a date in the current season, or, before October 1, a date from the previous season." },
    { id: "covid", label: "COVID-19", declinable: true, needsDate: false, hint: "A vaccination record, or a signed declination." },
    { id: "tb", label: "Tuberculosis", declinable: false, needsDate: true, dateLabel: "Test date", hint: "Initial appointment: an IGRA or TST within 12 months, or a documented prior positive test with a chest X-ray and the screening questionnaire. Reappointment: the annual TB screening questionnaire. A repeat test is not required." }
  ],
  healthQuestions: [
    { id: "q1", text: "Have you had any malpractice claims or suits in the past 10 years?" },
    { id: "q2", text: "Have you ever been denied, suspended, limited, or terminated privileges, or been refused renewal of privileges, at any hospital or ambulatory surgery center, or have you resigned or reduced privileges to avoid such action?" },
    { id: "q3", text: "Have you been investigated by a licensing board, a narcotics board, the Drug Enforcement Administration, or another agency?" },
    { id: "q4", text: "Has any professional liability insurer ever refused to issue, cancelled, non-renewed, or limited your coverage?" },
    { id: "q5", text: "Have you had a DEA or state controlled-substance registration restricted, suspended, or revoked?" },
    { id: "q6", text: "Have you had a criminal conviction, including a plea of no contest, other than a minor traffic offense?" },
    { id: "q7", text: "Have you ever been excluded, suspended, or sanctioned by Medicare, Medicaid, or another federal health care program?" },
    { id: "q8", text: "Have you resigned, or withdrawn an application, while under investigation?" },
    { id: "q9", text: "Do you have a current physical or mental health condition, or substance use, that could affect your ability to practice safely?" },
    { id: "q10", text: "Have you had a lapse in, or loss of, board certification?" },
    { id: "q11", text: "Has any complaint or report of adverse action been filed against you with a professional society, certification body, or occupational board, or with any local, state or national professional society?" },
    { id: "q12", text: "Has a professional license of yours ever been denied or revoked?" },
    { id: "q_change", applies: ["change"], text: "Since your last appointment, has anything above changed?" }
  ],
  fluoroViews: ["AP", "Lateral", "Oblique", "Spot views"],
  fluoroProcedures: [
    "Cervical, thoracic, or lumbar epidural injections",
    "Transforaminal epidural injections",
    "Facet joint injections",
    "Medial branch blocks",
    "Radiofrequency ablation",
    "Sacroiliac joint injections",
    "Other pain procedures"
  ],
  firstAssistGroups: [
    { title: "Preoperative", tasks: ["Patient positioning", "Positioning equipment", "Skin prep and draping", "Participate in time-out"] },
    { title: "Exposure and hemostasis", tasks: ["Retraction", "Suction", "Hemostasis", "Tourniquet application"] },
    { title: "Tissue handling", tasks: ["Clamp / cut / ligate", "Graft harvesting", "Instrument passing and counts", "Drains / trocars / lines"] },
    { title: "Closure", tasks: ["Fascia", "Skin", "Drains", "Local anesthetic infiltration"] },
    { title: "Postoperative", tasks: ["Dressings", "Operative note", "PACU hand-off"] }
  ],
  docs: {
    cv: { label: "Curriculum vitae", hint: "Explain any gap longer than 6 months on your profile." },
    photo_id: { label: "Government photo ID" },
    badge_photo: { label: "Badge photo", image: true, hint: "A recent head-and-shoulders photo, JPEG or PNG." },
    degree: { label: "Degree or diploma" },
    degree_nursing: { label: "Nursing degree" },
    degree_anesthesia: { label: "Nurse anesthesia diploma" },
    residency: { label: "Residency certificate" },
    fellowship: { label: "Fellowship certificate", hint: "Upload this only if you completed a fellowship." },
    board_cert: { label: "Board certification or eligibility letter", number: true, numberLabel: "Certificate or letter reference" },
    nv_md: { label: "Nevada medical license", number: true, numberLabel: "Nevada medical license number", expires: true },
    nv_rn: { label: "Nevada RN license", number: true, numberLabel: "Nevada RN license number", expires: true },
    nv_aprn: { label: "Nevada APRN license with CRNA recognition", number: true, numberLabel: "Nevada APRN license number", expires: true },
    nv_pa_aprn: { label: "Nevada PA or APRN license", number: true, numberLabel: "Nevada PA or APRN license number", expires: true },
    nbcrna: { label: "NBCRNA certification", number: true, numberLabel: "NBCRNA certification number", expires: true },
    nccpa: { label: "NCCPA, ANCC, or AANP certification", number: true, numberLabel: "Certification number", expires: true },
    dea: { label: "DEA registration", number: true, numberLabel: "DEA number", expires: true, dea: true, schedules: true, hint: "The certificate must include schedules 2, 2N, 3, 3N, 4, and 5 when this registration is required." },
    nv_pharmacy: { label: "Nevada State Board of Pharmacy certificate", number: true, numberLabel: "Nevada Board of Pharmacy number", expires: true, hint: "Required for a physician. Choose that you do not hold it, and give the reason, if you do not prescribe or dispense." },
    hospital_privileges: { label: "Proof of current hospital privileges", hint: "Optional. List the hospitals on your profile. Attach proof if you have it." },
    npi_doc: { label: "NPI confirmation", hint: "NPPES letter or a screenshot of the NPI registry." },
    malpractice: { label: "Malpractice face sheet", hint: "Declarations page showing at least $1,000,000 per occurrence and $3,000,000 aggregate." },
    case_log: { label: "Case log for the past 12 months (24 months for neurosurgery) for physicians and CRNAs" },
    health_clearance: { label: "Health clearance", hint: "Upload a physical examination, or a health care provider's certification that you are in good health and free of active tuberculosis and any communicable disease that poses an immediate threat to patients." },
    bls: { label: "BLS certification", expires: true },
    acls: { label: "ACLS certification", expires: true },
    pals: { label: "PALS certification", expires: true },
    fluoro_train: { label: "Fluoroscopy Permit / Radiation Safety Training", hint: "Optional. You may attach a fluoroscopy permit or radiation safety training record." },
    sedation_training: { label: "Moderate sedation training or attestation", hint: "Optional. You may attach moderate sedation training or an attestation." },
    cme: { label: "CME or CEU record", hint: "Documentation for the current license cycle." },
    ref_letters: { label: "Reference letters", hint: "Optional. A letter may be attached to each reference instead of this combined file." },
    ahp_application: { label: "Allied health professional application" },
    supervising_agreement: { label: "Supervising physician agreement" },
    job_description: { label: "Signed job description" },
    training_cert: { label: "Training certificates for added privileges" },
    infection_training: { label: "Infection control training", expires: true, hint: "Enter the training date as the expiration field's matching date below, and name the evaluator in the file. Required within 10 days of starting and every 12 months." },
    st_ce_record: { label: "Surgical technologist continuing education record", hint: "15 hours for the year." },
    competency_eval: { label: "Competency evaluation and search documentation", hint: "Required when a surgical technologist is not certified." },
    annual_evaluation: { label: "Annual performance evaluation" },
    cst: { label: "CST certification", number: true, numberLabel: "CST number", expires: true },
    arrt: { label: "ARRT certification", number: true, numberLabel: "ARRT number", expires: true },
    nv_rad: { label: "Nevada radiologic technologist license", number: true, numberLabel: "Nevada radiologic technologist number", expires: true }
  },
  roles: {
    md_pain: role_("md_pain", "Pain Management physician", "Physician", "pain", true),
    anesthesiologist: role_("anesthesiologist", "Anesthesiologist", "Physician", "anesthesia", true),
    md_neuro: role_("md_neuro", "Neurosurgeon (spinal cord and peripheral nerve stimulation)", "Physician", "neuro", true),
    crna: role_("crna", "CRNA", "Anesthesia", "crna", true),
    first_assist: role_("first_assist", "Surgical First Assist (PA-C/NP)", "Allied health", "first_assist", true),
    md_rad: role_("md_rad", "Radiologist", "Physician", null, true),
    rn: role_("rn", "RN", "Nursing", null, false),
    don: role_("don", "Director of Nursing", "Nursing", null, false),
    surgical_tech: role_("surgical_tech", "Surgical Tech", "Allied health", null, false),
    rad_tech: role_("rad_tech", "Radiology Tech", "Allied health", null, false),
    ma: role_("ma", "Medical Assistant", "Allied health", null, false)
  }
};

function role_(id, label, group, form, licensee) {
  var common = {
    id: id, label: label, group: group, privilegeForm: form, licensee: licensee,
    caqh: false, cmeFile: false, cmeAttestation: false, references: 2, referenceLetters: false, referenceSpecialty: false,
    npiRequired: false, malpractice: false, caseLog: false, acls: "no",
    requiredDocs: [], ifHeldDocs: [], optionalDocs: [], privileges: [], fluoroPrivileges: [],
    schools: [{ id: "school", label: "School or program" }]
  };
  if (id === "md_pain" || id === "anesthesiologist" || id === "md_neuro" || id === "md_rad") {
    common.caqh = true; common.cmeFile = true; common.cmeAttestation = true;
    common.references = 3; common.referenceSpecialty = true; common.npiRequired = true;
    common.malpractice = true; common.caseLog = true;
    common.requiredDocs = ["cv", "photo_id", "badge_photo", "degree", "residency", "board_cert", "nv_md", "npi_doc", "malpractice", "case_log", "bls", "cme"];
    common.optionalDocs = ["fellowship"];
    common.schools = [{ id: "medical_school", label: "Medical school (MD or DO)" }, { id: "residency", label: "Residency program" }];
    common.requiredDocs.push("dea");
    common.ifHeldDocs.push("nv_pharmacy");
    if (id !== "md_rad") {
      common.acls = "required";
    } else {
      common.requiredDocs.push("job_description");
      common.caseLog = false;
      common.requiredDocs = common.requiredDocs.filter(function (docId) { return docId !== "case_log"; });
    }
  }
  if (id === "md_pain") {
    common.privileges = painPrivileges_();
    common.fluoroPrivileges = painFluoro_();
  }
  if (id === "anesthesiologist") common.privileges = anesthesiaPrivileges_();
  if (id === "md_neuro") {
    common.privileges = neuroPrivileges_();
    common.fluoroPrivileges = neuroFluoro_();
  }
  if (id === "crna") {
    common.caqh = true; common.cmeFile = true; common.cmeAttestation = true;
    common.references = 2; common.referenceSpecialty = true; common.npiRequired = true;
    common.malpractice = true; common.caseLog = true; common.acls = "required";
    common.requiredDocs = ["cv", "nv_rn", "nv_aprn", "nbcrna", "npi_doc", "degree_nursing", "degree_anesthesia", "malpractice", "case_log", "bls", "acls", "photo_id", "badge_photo", "cme"];
    common.ifHeldDocs = ["pals", "dea", "nv_pharmacy"];
    common.privileges = crnaPrivileges_();
    common.schools = [{ id: "nursing_school", label: "Nursing school" }, { id: "anesthesia_program", label: "Nurse anesthesia program" }];
  }
  if (id === "first_assist") {
    common.caqh = true; common.cmeAttestation = true; common.references = 3;
    common.npiRequired = true; common.malpractice = true; common.acls = "ifHeld";
    common.requiredDocs = ["ahp_application", "cv", "nv_pa_aprn", "nccpa", "npi_doc", "malpractice", "supervising_agreement", "bls", "photo_id", "badge_photo"];
    common.ifHeldDocs = ["dea", "acls"];
    common.schools = [{ id: "professional_school", label: "PA or NP program" }];
  }
  if (id === "rn" || id === "don") {
    common.cmeAttestation = true; common.acls = "required"; common.references = id === "don" ? 3 : 2;
    common.requiredDocs = ["cv", "photo_id", "badge_photo", "degree", "nv_rn", "bls", "acls", "job_description"];
    common.schools = [{ id: "nursing_school", label: "Nursing school" }];
  }
  if (id === "surgical_tech") {
    common.requiredDocs = ["cv", "photo_id", "badge_photo", "degree", "cst", "bls", "job_description"];
  }
  if (id === "rad_tech") {
    common.cmeAttestation = true;
    common.requiredDocs = ["cv", "photo_id", "badge_photo", "degree", "nv_rad", "arrt", "bls", "job_description"];
  }
  if (id === "ma") {
    common.requiredDocs = ["cv", "photo_id", "badge_photo", "degree", "bls", "job_description"];
  }
  if (common.group === "Physician" && common.privilegeForm) {
    physicianSupervisionPrivileges_().forEach(function (item) {
      if (common.privileges.indexOf(item) === -1) common.privileges.push(item);
    });
    if (id === "md_pain" || id === "anesthesiologist" || id === "md_neuro") {
      var mac = "Supervision of monitored anesthesia care (MAC)";
      if (common.privileges.indexOf(mac) === -1) common.privileges.push(mac);
    }
  }
  common.requiredDocs.push("health_clearance");
  return common;
}

function physicianSupervisionPrivileges_() {
  return [
    "Ordering and monitoring of nurse-administered moderate (conscious) sedation",
    "Supervision of Certified Registered Nurse Anesthetist (CRNA)-administered anesthesia",
    "Fluoroscopy use and supervision (C-arm)"
  ];
}
SUMMIT_CONFIG.physicianSupervision = {
  section: "Sedation, Anesthesia Supervision and Fluoroscopy",
  sedation: physicianSupervisionPrivileges_()[0],
  crna: physicianSupervisionPrivileges_()[1],
  fluoro: physicianSupervisionPrivileges_()[2],
  mac: "Supervision of monitored anesthesia care (MAC)"
};
SUMMIT_CONFIG.roles.first_assist.privileges = SUMMIT_CONFIG.firstAssistGroups.reduce(function (list, group) {
  group.tasks.forEach(function (task) { if (list.indexOf(task) === -1) list.push(task); });
  return list;
}, []);

SUMMIT_CONFIG.tempPrivilegesDays = 90;
SUMMIT_CONFIG.appointmentTermMonths = 24;
SUMMIT_CONFIG.reappointmentTermMonths = 24;
SUMMIT_CONFIG.privilegeAttestation = "I certify that I have the training and current competence for each privilege I requested, and that I will practice only within the privileges Summit Surgical Center grants.";
SUMMIT_CONFIG.signedDocsVersion = "2026-12-08";
SUMMIT_CONFIG.signedDocs = {
  esign: { title: "Electronic signature consent", paragraphs: ["I agree to sign electronically under the ESIGN Act, 15 U.S.C. § 7001 and following, and Nevada's Uniform Electronic Transactions Act, NRS Chapter 719. Typing my name and drawing my signature is my signature. The time is recorded when I sign. I can ask for a paper application at admin@summitsurgicalnv.com before I submit. I can print the confirmation page."] },
  bylaws: { title: "Bylaws agreement", paragraphs: ["I agree to abide by the Medical Staff Bylaws and the rules and regulations of Summit Surgical Center."] },
  release: { title: "Authorization, acknowledgement, and release", paragraphs: ["I authorize Summit Surgical Center, its governing body, medical director, credentialing staff and their agents to obtain and review information about my education, training, licensure, certification, competence, ethics, professional liability coverage, claims, privileges at other facilities, disciplinary history, health condition and criminal history, from any source, including the National Practitioner Data Bank, state licensing boards, the Drug Enforcement Administration, and federal exclusion lists, and to interview anyone who may know my qualifications. I release Summit Surgical Center and everyone who acts on its behalf from liability for actions taken in good faith to verify this information, and I release those who give information in good faith. I certify that all information in this application, including every uploaded file, is accurate and complete, and I understand that a false statement or omission is grounds for denial or for revocation of privileges. I will notify Summit in writing within 10 business days of any change. A copy of this authorization is as valid as the original. I agree to follow Summit's Medical Staff Bylaws, rules and policies. My rights to notice, hearing and appeal are those stated in the bylaws."] },
  medicare: { title: "Medicare acknowledgment", paragraphs: ["I acknowledge that Medicare payment to providers is conditioned on claims and the documentation supporting them being accurate, and that falsifying information related to Medicare can result in federal fines and imprisonment."] },
  provider: { title: "Provider attestation", paragraphs: ["I hold an unrestricted Nevada license for this role. I have not been convicted of a felony. I am not excluded from a federal health care program. I do not have a health condition that impairs my ability to practice safely. I will notify Summit in writing within 10 business days of any change to these statements."] },
  provider_staff: { title: "Provider attestation", paragraphs: ["I have not been convicted of a felony. I am not excluded from a federal health care program. I do not have a health condition that impairs my ability to do this work safely. I will notify Summit in writing within 10 business days of any change to these statements."] },
  questionnaire: { title: "Health questionnaire", paragraphs: ["My answers on this questionnaire are true and complete."] },
  peer_review: { title: "Peer review", paragraphs: ["Proceedings and records of a review committee, and testimony given to it, are privileged under NRS 49.117 through 49.123. NRS 49.117 includes an organized committee of an ambulatory surgical center. I will not redisclose that information except as those sections allow. NRS 49.123 lists exceptions."] },
  hipaa: { title: "Patient privacy", paragraphs: ["I will protect patient information as HIPAA and Summit's policies require, and I will report a suspected breach."] },
  background: { title: "Background and exclusion checks", paragraphs: ["I consent to checks credentialing requires, including the OIG List of Excluded Individuals/Entities and the SAM exclusion list."] },
  attachments: { title: "Attachments certification", paragraphs: ["I certify that the files I uploaded are true copies of the original documents."] },
  health_status: { title: "Health status attestation", paragraphs: ["I am in sufficient health to perform the duties of this role, and I will report a change that affects safe practice."] },
  privilege: { title: "Privilege certification", paragraphs: [SUMMIT_CONFIG.privilegeAttestation] },
  job: { title: "Job description acknowledgment", paragraphs: ["I have reviewed the job description for this role and I agree to work within it.", "My signature acknowledges the scope of this role."] },
  cme: { title: "CME / CEU attestation", paragraphs: ["I attest that I completed the CME or CEU hours my licensing board requires for the current cycle."] },
  specimen: { title: "Signature and initials specimen", paragraphs: ["I certify that these specimens are genuine."] },
  fluoro: { title: "Fluoroscopy acknowledgment", paragraphs: ["I acknowledge that I will not operate the C-arm, change its settings, or perform diagnostic imaging.", "I request only the views and procedures checked above."] },
  caqh: { title: "CAQH attestation", paragraphs: ["I authorize Summit to use my CAQH profile for credentialing. It was re-attested within the past 120 days."] },
  resignation: { title: "Resignation", paragraphs: ["I agree to sign electronically under the ESIGN Act, 15 U.S.C. § 7001 and following, and Nevada's Uniform Electronic Transactions Act, NRS Chapter 719. Typing my name and drawing my signature is my signature. The time is recorded when I sign. I can ask for a paper application at admin@summitsurgicalnv.com before I submit. I can print the confirmation page.", "I resign the privileges or duties described above as of the effective date."] },
  document_update: { title: "Document update certification", paragraphs: ["I agree to sign electronically under the ESIGN Act, 15 U.S.C. § 7001 and following, and Nevada's Uniform Electronic Transactions Act, NRS Chapter 719. Typing my name and drawing my signature is my signature. The time is recorded when I sign. I can ask for a paper application at admin@summitsurgicalnv.com before I submit. I can print the confirmation page.", "I certify that these files are true copies and that the expiration dates are the current ones."] },
  flu: { title: "Influenza declination and mask acknowledgment", paragraphs: ["Influenza vaccination protects patients and staff and reduces transmission in the surgery center. Common side effects are mild, such as soreness, a low fever, or fatigue. Serious reactions are uncommon.", "I received education on the benefits and risks of the influenza vaccine.", "I had the opportunity to ask questions and have them answered.", "I understand a mask may be required during influenza season while I am unvaccinated.", "This declination is only for the current flu season."] },
  decline: { title: "Immunization declination", paragraphs: ["I decline this immunization. I understand the risk of declining it and that I may later accept vaccination."] },
  nac_read: { title: "Nevada ASC regulations", paragraphs: ["I have read and understand the provisions of Nevada Administrative Code 449.971 to 449.997, inclusive, that apply to my work at Summit Surgical Center."] },
  crna_supervision: { title: "CRNA supervision", paragraphs: ["I understand that Summit Surgical Center, located in Nevada, which has not opted out of the Medicare physician supervision requirement, requires every anesthetic I administer to be given under the supervision of the operating physician, as 42 CFR 416.42(b)(2) and Nevada Administrative Code 449.9945(1) require. I will practice within the written guidelines Summit has approved (Nevada Administrative Code 632.510)."] },
  crna_guidelines: { title: "CRNA practice guidelines", paragraphs: ["I have read the written guidelines Summit Surgical Center has approved for CRNA practice, and I will practice within them."] }
};
SUMMIT_CONFIG.policy = {
  npdbQueriesRequired: true,
  npdbRequiredFor: ["initial", "reappointment"],
  crnaStaffCategory: "Allied health",
  firstAssistStaffCategory: "Allied health",
  alliedHealthCategoryFinal: true,
  radiologistRole: "Radiologist",
  accreditorName: "AAAHC (Medicare deemed status)",
  bylawsUrl: "",
  bylawsNotice: "Medical Staff Bylaws available from the administrator",
  tbBaselineWording: SUMMIT_CONFIG.tbForm ? "" : ""
};
SUMMIT_CONFIG.limitNotice = "The practitioner may perform only the procedures and treatments marked Granted or Approved and must not perform a surgical procedure or provide a treatment for which privileges have not been granted. Privileges are granted for the limited time shown, are subject to periodic review and reappraisal, and may be restricted, suspended or withdrawn as the Medical Staff Bylaws provide.";
SUMMIT_CONFIG.crnaSupervisionLine = "Anesthesia is administered under the supervision of the operating physician.";
SUMMIT_CONFIG.medicalStaffDegrees = ["MD", "DO"];
SUMMIT_CONFIG.medicalStaffMembership = "Medical staff membership is limited to a physician with an MD or DO degree who is licensed in Nevada.";
SUMMIT_CONFIG.peerEvaluation = {
  scale: ["Exceeds", "Meets", "Below", "Cannot assess"],
  questions: [
    "Clinical judgment",
    "Technical skill",
    "Quality of care",
    "Patient safety record",
    "Communication with patients and staff",
    "Professional ethics and conduct",
    "Reliability and compliance with policies",
    "Health or impairment concerns",
    "Would you refer a family member to this practitioner?",
    "Are you aware of any complaint, disciplinary action, restriction or investigation?",
    "Do you recommend this practitioner for the privileges requested?"
  ]
};
/* DRAFT WORDING FOR ADMIN REVIEW. Written to align with NAC 449.9865, NAC 449.9801(6), and 42 CFR 416.45. */
SUMMIT_CONFIG.letterTemplates = {
  reviewNote: "DRAFT WORDING FOR ADMIN REVIEW",
  medicalDirectorLabel: "Medical Director (recommendation)",
  governingBodyLabel: "Chair, Governing Body (approval; principal of the licensee, acting under written delegation of the Governing Body)",
  administratorLabel: "Administrator (grant, after conference with the Medical Director)",
  temporary: {
    title: "Temporary Privileges",
    paragraphs: [
      "Summit Surgical Center grants temporary clinical privileges to the practitioner named above, limited to the procedures marked Granted below.",
      "Temporary privileges begin on the effective date and end on the end date unless Summit withdraws them sooner. They are granted only after Summit reviewed the practitioner's Nevada license, federal exclusion screening, and a written recommendation from the Medical Director.",
      "Temporary privileges are not an appointment to the medical staff. The practitioner practices under the Medical Staff Bylaws.",
      "A physician granted temporary privileges remains under the direct supervision of the Medical Director or the Medical Director's designate.",
      "This grant is considered at the next Governing Body meeting and recorded in the minutes."
    ]
  },
  allied_initial: {
    title: "Allied Health Clinical Privileges",
    paragraphs: [
      "The Governing Body of Summit Surgical Center grants the practitioner named above clinical privileges as an allied health professional. This grant is not an appointment to the medical staff.",
      "Clinical privileges are granted only for the procedures marked Approved, including any listed conditions. The practitioner will practice within those privileges and within the written guidelines for this role.",
      "The grant begins on the start date and ends on the end date unless it is resigned or revoked earlier."
    ]
  },
  allied_reappointment: {
    title: "Allied Health Clinical Privileges",
    paragraphs: [
      "The Governing Body of Summit Surgical Center grants the practitioner named above renewed clinical privileges as an allied health professional, following reappraisal of current competence. This grant is not an appointment to the medical staff.",
      "Clinical privileges are granted only for the procedures marked Approved, including any listed conditions.",
      "The grant begins on the start date and ends on the end date unless it is resigned or revoked earlier."
    ]
  },
  initial: {
    title: "Initial Appointment",
    paragraphs: [
      "Upon the recommendation of the Medical Director and after review of the verified credentials, the Governing Body of Summit Surgical Center appoints the practitioner named above as {staffCategory}, in accordance with the Medical Staff Bylaws. Clinical privileges are granted only for the procedures marked Approved, including any listed conditions, and are consistent with the practitioner's verified licensure, training, experience, and authorized scope of practice. This appointment and these privileges are effective from the start date through the end date (24 months) and will be reappraised before they expire, at least every 24 months, unless resigned, restricted, or revoked sooner. A roster of these privileges will be maintained in the operating room files.",
      "Governing body authority: {authority}."
    ]
  },
  reappointment: {
    title: "Reappointment",
    paragraphs: [
      "Upon the recommendation of the Medical Director and following reappraisal of current competence, peer evaluation, and updated verification, the Governing Body of Summit Surgical Center reappoints the practitioner named above as {staffCategory}, in accordance with the Medical Staff Bylaws. Clinical privileges are granted only for the procedures marked Approved, including any listed conditions, and are consistent with the practitioner's verified licensure, training, experience, and authorized scope of practice. This reappointment and these privileges are effective from the start date through the end date (24 months) and will be reappraised before they expire, at least every 24 months, unless resigned, restricted, or revoked sooner. A roster of these privileges will be maintained in the operating room files.",
      "Governing body authority: {authority}."
    ]
  }
};

function painPrivileges_() {
  return [
    "History and Physical Procedural",
    "Fluoroscopy and Interpretation of Image",
    "Epidural injection (cervical, lumbar, thoracic, sacral)",
    "Facet injections, cervical or lumbar",
    "Trigger point injections",
    "Kyphoplasty / Vertebroplasty",
    "Endoscopic disc / spine procedures",
    "Subarachnoid neurolysis (cervical, thoracic, lumbar)",
    "Radiofrequency neurolytics",
    "Trial / implantation of spinal cord stimulator",
    "Insertion of intraspinal pain pump",
    "Interspinous process device implantation",
    "Intradiscal procedures",
    "Minimally invasive SI joint fusion",
    "MILD procedure",
    "Celiac plexus block",
    "IV regional nerve block",
    "Stellate ganglion block",
    "Lumbar sympathetic block",
    "Other peripheral nerve blocks",
    "Sacroiliac injection",
    "Piriformis muscle injections",
    "Discography",
    "Sacroiliac joint fusion",
    "Peripheral nerve stimulation",
    "Other sympathetic blocks",
    "Occipital nerve stimulator (trial / implantation)",
    "Supervision and direction of RNs in minimal sedation/anxiolysis and of CRNAs in moderate (conscious) sedation",
    "Other procedures, please list below"
  ];
}
function painFluoro_() {
  return [
    "Fluoroscopy and Interpretation of Image",
    "Epidural injection (cervical, lumbar, thoracic, sacral)",
    "Facet injections, cervical or lumbar",
    "Kyphoplasty / Vertebroplasty",
    "Endoscopic disc / spine procedures",
    "Subarachnoid neurolysis (cervical, thoracic, lumbar)",
    "Radiofrequency neurolytics",
    "Trial / implantation of spinal cord stimulator",
    "Insertion of intraspinal pain pump",
    "Interspinous process device implantation",
    "Intradiscal procedures",
    "Minimally invasive SI joint fusion",
    "MILD procedure",
    "Celiac plexus block",
    "Stellate ganglion block",
    "Lumbar sympathetic block",
    "Sacroiliac injection",
    "Discography",
    "Sacroiliac joint fusion",
    "Peripheral nerve stimulation",
    "Other sympathetic blocks",
    "Occipital nerve stimulator (trial / implantation)"
  ];
}
function anesthesiaPrivileges_() {
  return [
    "General anesthesia",
    "Pre-anesthesia evaluation of anesthesia risk",
    "Post-anesthesia evaluation before discharge",
    "Monitored anesthesia care (MAC)",
    "IV sedation",
    "Regional anesthesia",
    "Spinal / intrathecal anesthesia",
    "Epidural (caudal / lumbar / thoracic)",
    "Brachial plexus (axillary / interscalene / supraclavicular)",
    "Intravenous regional (Bier)",
    "Peripheral nerve injections",
    "Local / topical",
    "Emergency management",
    "Other procedures"
  ];
}
function crnaPrivileges_() {
  return [
    "General anesthesia",
    "Pre-anesthesia evaluation of anesthesia risk",
    "Post-anesthesia evaluation before discharge",
    "Monitored anesthesia care (MAC)",
    "IV sedation",
    "Intravenous regional (Bier)",
    "Local / topical",
    "Emergency management",
    "Other procedures"
  ];
}
function neuroPrivileges_() {
  return [
    "Percutaneous lead placement, epidural",
    "Paddle / plate lead placement via laminectomy",
    "Percutaneous lead implantation, epidural",
    "Paddle / plate lead implantation via laminectomy",
    "Pulse generator / receiver implantation, subcutaneous",
    "Revision or removal of lead(s), percutaneous",
    "Revision or removal of lead(s), laminectomy",
    "Revision or replacement of pulse generator or receiver",
    "Electronic analysis and programming of implanted system",
    "Dorsal root ganglion (DRG) stimulation, lead placement",
    "Sacral neuromodulation for bladder dysfunction (trial / permanent)",
    "Lead implantation, peripheral nerve (open or percutaneous)",
    "Lead implantation, cranial or occipital nerve",
    "Pulse generator implantation",
    "Revision or removal of electrode array",
    "Revision or removal of pulse generator",
    "Temporary percutaneous PNS (60-day trial)",
    "Electronic analysis and programming",
    "Intraoperative guidance for lead / catheter placement",
    "Supervision of CRNA",
    "History and physical procedural",
    "Fluoroscopy and interpretation of image",
    "Emergency management"
  ];
}
function neuroFluoro_() {
  return [
    "Percutaneous lead placement, epidural",
    "Percutaneous lead implantation, epidural",
    "Revision or removal of lead(s), percutaneous",
    "Dorsal root ganglion (DRG) stimulation, lead placement",
    "Sacral neuromodulation for bladder dysfunction (trial / permanent)",
    "Temporary percutaneous PNS (60-day trial)",
    "Intraoperative guidance for lead / catheter placement",
    "Fluoroscopy and interpretation of image"
  ];
}

SUMMIT_CONFIG.applicationTypes = [
  { id: "initial", label: "Initial appointment", prefix: "INI" },
  { id: "reappointment", label: "Reappointment / revalidation", prefix: "REAP" },
  { id: "change", label: "Change of privileges", prefix: "CHG" },
  { id: "resignation", label: "Voluntary resignation / termination of privileges", prefix: "RES" },
  { id: "document_update", label: "Document update", prefix: "DOC" }
];

var RENEWABLE_DOCS = ["nv_md", "nv_rn", "nv_aprn", "nv_pa_aprn", "nv_rad", "dea", "nv_pharmacy", "board_cert", "nbcrna", "nccpa", "cst", "arrt", "malpractice", "bls", "acls", "pals"];

function requirementsFor(roleId, applicationType, flags) {
  var role = SUMMIT_CONFIG.roles[roleId];
  flags = flags || {};
  if (!role || !applicationType) return null;
  var documents = [];
  function add(id, mode) {
    if (!SUMMIT_CONFIG.docs[id]) return;
    for (var i = 0; i < documents.length; i++) if (documents[i].id === id) return;
    documents.push({ id: id, mode: mode });
  }
  var privilegeMode = "none";
  var showJob = false;
  var signatures = [];
  var immunizations = [];
  var schools = false;
  var specimen = false;
  var caqh = false;
  var questionnaire = false;
  var healthStatus = false;
  var changesSince = false;
  var reason = "no";
  var references = 0;
  var referenceLetters = false;
  var referenceSpecialty = false;
  var emergency = false;
  var providerOnFile = false;

  if (applicationType === "initial") {
    role.requiredDocs.forEach(function (id) { add(id, "required"); });
    role.ifHeldDocs.forEach(function (id) { add(id, "ifHeld"); });
    role.optionalDocs.forEach(function (id) { add(id, "optional"); });
    if (flags.fluoro || flags.fluoroPermit) add("fluoro_train", "optional");
    if (flags.sedation) {
      add("sedation_training", "optional");
      if (role.acls !== "required") add("acls", "required");
    }
    immunizations = SUMMIT_CONFIG.immunizations.map(function (item) { return item.id; });
    privilegeMode = role.privilegeForm ? "request" : "none";
    showJob = !role.privilegeForm;
    schools = true;
    specimen = true;
    caqh = role.caqh;
    questionnaire = true;
    healthStatus = true;
    emergency = true;
    references = role.references;
    referenceLetters = false;
    referenceSpecialty = !!role.referenceSpecialty;
    signatures = ["esign", "bylaws", "release", "medicare", "provider", "questionnaire", "peer_review", "hipaa", "background", "attachments", "health_status"];
    if (role.privilegeForm) signatures.push("privilege");
    if (showJob) signatures.push("job");
    if (role.cmeAttestation) signatures.push("cme");
    if (caqh) signatures.push("caqh");
    if (flags.fluoro) signatures.push("fluoro");
    signatures.push("specimen");
    add("infection_training", "required");
  } else if (applicationType === "reappointment") {
    licenseDocs_(roleId).forEach(function (id) { add(id, "required"); });
    if (role.requiredDocs.indexOf("dea") !== -1) add("dea", "required");
    else if (role.ifHeldDocs.indexOf("dea") !== -1) add("dea", "ifHeld");
    if (role.requiredDocs.indexOf("nv_pharmacy") !== -1) add("nv_pharmacy", "required");
    else if (role.ifHeldDocs.indexOf("nv_pharmacy") !== -1) add("nv_pharmacy", "ifHeld");
    ["board_cert", "nbcrna", "nccpa", "arrt", "cst"].forEach(function (id) {
      if (role.requiredDocs.indexOf(id) !== -1) add(id, "required");
    });
    if (role.malpractice) add("malpractice", "required");
    if (role.requiredDocs.indexOf("bls") !== -1) add("bls", "required");
    if (role.acls === "required") add("acls", "required");
    else if (role.acls === "ifHeld" || role.ifHeldDocs.indexOf("acls") !== -1) add("acls", "ifHeld");
    if (role.caseLog) add("case_log", "required");
    if (role.cmeFile) add("cme", "required");
    if (flags.fluoro || flags.fluoroPermit) add("fluoro_train", "optional");
    if (flags.sedation) {
      add("sedation_training", "optional");
      if (role.acls !== "required") add("acls", "required");
    }
    immunizations = ["flu", "tb"];
    privilegeMode = role.privilegeForm ? "request" : "none";
    showJob = !role.privilegeForm;
    specimen = !!flags.specimenChanged;
    caqh = role.caqh;
    questionnaire = true;
    healthStatus = true;
    changesSince = true;
    providerOnFile = true;
    emergency = true;
    signatures = ["esign", "bylaws", "release", "medicare", "provider", "questionnaire", "peer_review", "hipaa", "background", "attachments", "health_status"];
    if (role.privilegeForm) signatures.push("privilege");
    if (showJob) signatures.push("job");
    if (role.cmeAttestation) signatures.push("cme");
    if (caqh) signatures.push("caqh");
    if (flags.fluoro) signatures.push("fluoro");
    if (specimen) signatures.push("specimen");
    references = role.privilegeForm ? 2 : role.references;
    add("infection_training", "required");
    if (role.group !== "Physician" && roleId !== "crna") add("annual_evaluation", "required");
    if (roleId === "surgical_tech") add("st_ce_record", "required");
  } else if (applicationType === "change") {
    if (!role.privilegeForm) return { error: "Change of privileges applies to a role with a privilege form." };
    privilegeMode = "add-remove";
    if ((flags.addedPrivileges || []).length) {
      add("case_log", "required");
      add("training_cert", "required");
    }
    if (flags.addedFluoro || flags.addedFluoroPermit) add("fluoro_train", "optional");
    if (flags.addedFluoro) signatures.push("fluoro");
    if (flags.addedSedation) {
      add("sedation_training", "optional");
      if (role.acls !== "required") add("acls", "required");
    }
    reason = "required";
    questionnaire = true;
    signatures = ["esign", "privilege", "provider", "release"].concat(flags.addedFluoro ? ["fluoro"] : []);
  } else if (applicationType === "resignation") {
    privilegeMode = role.privilegeForm ? "resign" : "none";
    reason = "optional";
    signatures = ["resignation"];
  } else if (applicationType === "document_update") {
    renewableDocs_(role).forEach(function (id) { add(id, "update"); });
    signatures = ["document_update"];
  } else return null;

  if (applicationType === "initial" || applicationType === "reappointment") {
    if (["rn", "don", "surgical_tech", "rad_tech", "ma"].indexOf(roleId) !== -1) signatures.push("nac_read");
    if (roleId === "crna") signatures.push("crna_supervision", "crna_guidelines");
    if (roleId === "surgical_tech" && applicationType === "initial") add("st_ce_record", "required");
    if (roleId === "surgical_tech" && flags.uncertified) add("competency_eval", "required");
    if (applicationType === "initial" && role.group === "Physician") add("hospital_privileges", "optional");
  }
  if (applicationType === "change" && roleId === "crna") signatures.push("crna_supervision", "crna_guidelines");
  return {
    documents: documents,
    immunizations: immunizations,
    privilegeMode: privilegeMode,
    showJob: showJob,
    signatures: unique_(signatures),
    schools: schools,
    specimen: specimen,
    caqh: caqh,
    questionnaire: questionnaire,
    healthStatus: healthStatus,
    changesSince: changesSince,
    reason: reason,
    references: references,
    referenceLetters: referenceLetters,
    referenceSpecialty: referenceSpecialty,
    emergency: emergency,
    providerOnFile: providerOnFile,
    fluoro: !!flags.fluoro || !!flags.addedFluoro,
    questionSet: applicationType === "change" ? "change" : "full"
  };
}

function licenseDocs_(roleId) {
  var map = {
    md_pain: ["nv_md"], anesthesiologist: ["nv_md"], md_neuro: ["nv_md"], md_rad: ["nv_md"],
    crna: ["nv_rn", "nv_aprn"], first_assist: ["nv_pa_aprn"], rn: ["nv_rn"], don: ["nv_rn"],
    rad_tech: ["nv_rad"], surgical_tech: ["cst"], ma: []
  };
  return map[roleId] || [];
}

function renewableDocs_(role) {
  var known = {};
  role.requiredDocs.concat(role.ifHeldDocs, role.optionalDocs).forEach(function (id) { known[id] = true; });
  if (role.malpractice) known.malpractice = true;
  if (role.requiredDocs.indexOf("bls") !== -1) known.bls = true;
  return RENEWABLE_DOCS.filter(function (id) { return known[id]; });
}

function fluSeasonInfo_(today) {
  var parts = String(today || "").split("-");
  var year = Number(parts[0]);
  var month = Number(parts[1]);
  var inSeason = month >= 10 || month <= 3;
  var seasonStartYear = month >= 10 ? year : year - 1;
  if (inSeason) {
    return {
      inSeason: true,
      seasonStartYear: seasonStartYear,
      minDate: seasonStartYear + "-10-01",
      maxDate: today,
      vaccineDue: (seasonStartYear + 1) + "-10-31",
      declinationDue: (seasonStartYear + 1) + "-10-31"
    };
  }
  return {
    inSeason: false,
    seasonStartYear: seasonStartYear,
    minDate: (year - 1) + "-10-01",
    maxDate: year + "-03-31",
    vaccineDue: year + "-10-31",
    declinationDue: (year + 1) + "-10-31"
  };
}

SUMMIT_CONFIG.tbForm = {
  title: "ANNUAL TB EDUCATION & ACKNOWLEDGMENT",
  citation: "Per CDC 2019 MMWR 68:439–443 & Nevada NAC 441A.375 — Annual education required in lieu of repeat TB testing",
  topics: [
    { topic: "What Is TB?", points: "Airborne bacterial infection (M. tuberculosis) spread by coughing, speaking, or sneezing from an active case." },
    { topic: "Latent vs. Active", points: "Latent (LTBI): inactive, not contagious. Active: symptomatic and contagious — requires immediate evaluation." },
    { topic: "Risk Factors", points: "TB exposure; travel to high-prevalence countries; immunocompromised status (HIV, diabetes, steroids)." },
    { topic: "Signs & Symptoms", points: "Cough 3+ weeks, hemoptysis, chest pain, night sweats, unexplained weight loss, fever, or fatigue." },
    { topic: "Exposure & Reporting", points: "Report any known TB exposure or symptoms to your supervisor immediately. Post-exposure testing will be arranged." },
    { topic: "Infection Control", points: "Summit ASC maintains airborne precautions and ventilation controls. Do not report to work with TB symptoms." }
  ],
  instruction: "If YES to any item, notify your supervisor before signing.",
  acknowledgment: "I confirm I have received the TB education above, completed the questionnaire truthfully, and understand my obligation to report TB symptoms or known exposure to my supervisor immediately.",
  yesNotice: "A Yes answer requires a TB test or chest X-ray and clinical evaluation before clearance",
  educationLabel: "I received annual TB education",
  waiver: "Summit performs baseline tuberculosis screening at hire. The Medical Director has determined, and documents at least annually, that Summit's risk of exposure is low and warrants a lesser frequency of testing. Annual symptom screening and this education continue each year.",
  physicianRequirement: "Single step TB skin test is deemed acceptable by the Medical Director due to low likelihood of exposure. An IGRA result is also accepted.",
  cxrNote: "Must be provided within 6 months of starting work.",
  questions: [
    "Cough over 3 weeks",
    "Coughing up blood",
    "Unexplained fever",
    "Night sweats",
    "Unexplained weight loss",
    "Fatigue",
    "Any known TB exposure since the last screen",
    "Any new immunosuppression"
  ],
  risks: [
    "Born or lived over 1 month in a country with high TB rates",
    "Close contact with someone with infectious TB",
    "Immunosuppression, current or planned"
  ],
  footer: "Summit Surgical Center | Confidential — File in Personnel/Credentialing Record | NAC 441A.375 / CDC MMWR 2019"
};

function fluDateOk_(date, today) {
  var season = fluSeasonInfo_(today);
  return !!date && date >= season.minDate && date <= season.maxDate && date <= today;
}

SUMMIT_CONFIG.policy.tbBaselineWording = SUMMIT_CONFIG.tbForm.waiver;
function questionsFor_(req) {
  var change = req && req.questionSet === "change";
  return SUMMIT_CONFIG.healthQuestions.filter(function (question) {
    var onlyChange = question.applies && question.applies.length === 1 && question.applies[0] === "change";
    return change ? onlyChange : !onlyChange;
  });
}
function medicalStaffRole_(roleId) {
  var role = SUMMIT_CONFIG.roles[roleId];
  return !!(role && role.group === "Physician");
}
function appointmentLetterKind_(roleId, applicationType) {
  var allied = !medicalStaffRole_(roleId);
  if (applicationType === "reappointment") return allied ? "allied_reappointment" : "reappointment";
  return allied ? "allied_initial" : "initial";
}
function bylawsTimeline_(end) {
  return {
    reappraisalDue: addDaysIso_(end, -90),
    governingBodyReviewDue: addDaysIso_(end, -60),
    reportToMedicalDirectorDue: addDaysIso_(end, -30),
    medicalDirectorReportDue: addDaysIso_(end, -15)
  };
}
function npdbRequiredForApplication_(applicationType) {
  var policy = SUMMIT_CONFIG.policy || {};
  if (policy.npdbQueriesRequired !== true) return false;
  var text = String(applicationType || "");
  if (text === "initial" || text.indexOf("Initial") === 0) return true;
  if (text === "reappointment" || text.indexOf("Reappointment") === 0) return true;
  return false;
}
function staffCategoryFor_(roleId) {
  var policy = SUMMIT_CONFIG.policy || {};
  if (roleId === "crna") return policy.crnaStaffCategory || "Allied health";
  if (roleId === "first_assist") return policy.firstAssistStaffCategory || "Allied health";
  if (roleId === "md_rad" && policy.radiologistRole) return "Medical staff";
  var role = SUMMIT_CONFIG.roles[roleId];
  if (role && role.group === "Physician") return "Medical staff";
  return "Allied health";
}
function unique_(list) {
  var seen = {};
  return list.filter(function (item) {
    if (seen[item]) return false;
    seen[item] = true;
    return true;
  });
}
