import type { Attachment, CrewRecord, Member } from "./record";

export const sampleDocumentsPath = "/app/documents?sample=training";

export const samplePilot: Member = {
  id: "3",
  name: "Casey Brooks",
  organization: "Blue Horizon Aviation",
  kinds: ["training", "medical", "license", "passport"],
  canManage: false,
};

export const sampleTraining: CrewRecord = {
  id: "sample-training",
  member: samplePilot.id,
  revision: "sample",
  kind: "training",
  issued: "2026-12-15",
  notice: "2027-11-15",
  expires: "2027-12-15",
  details: {
    title: "C172 recurrent training",
    company: "Example Flight Academy",
    aircraft: "Cessna 172 (C172)",
    grounding: "No",
  },
  files: [
    { id: "sample-pdf", name: "c172-recurrent-training.pdf", size: 2585 },
    { id: "sample-notes", name: "c172-review-notes.pdf", size: 4157 },
  ],
};

export const sampleDocuments: CrewRecord[] = [
  sampleTraining,
  {
    id: "sample-medical", member: samplePilot.id, revision: "sample", kind: "medical",
    issued: "2026-07-15", notice: "2026-12-16", expires: "2027-01-15",
    details: { medicalClass: "1st", authority: "Example Aviation Clinic" }, files: [],
  },
  {
    id: "sample-passport", member: samplePilot.id, revision: "sample", kind: "passport",
    issued: "2021-04-01", notice: "2031-03-01", expires: "2031-03-31",
    details: { number: "DEMO-002", nationality: "United States", birth: "1990-06-10" }, files: [],
  },
  {
    id: "sample-license", member: samplePilot.id, revision: "sample", kind: "license",
    issued: "2024-09-20", notice: null, expires: null,
    details: { licenseType: "ATP", number: "DEMO-003", authority: "Example Aviation Authority" }, files: [],
  },
];

export function attachmentUrl(file: Attachment) {
  if (file.source === "maintenance") return "/app/logbooks/maintenance/attachments/" + file.id;
  if (file.source === "fuel") return "/app/logbooks/aircraft/receipts/" + file.id;
  const sample = sampleTraining.files.find(item => item.id === file.id);
  return sample ? `/samples/${sample.name}` : `/app/documents/files/${file.id}`;
}
