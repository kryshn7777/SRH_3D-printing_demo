export type Role = 'STUDENT' | 'PROFESSOR' | 'LAB_INCHARGE';

// Landing page per role (single source for login, logo click and role switch)
export const HOME_ROUTE: Record<Role, string> = {
  STUDENT: '/student/dashboard',
  PROFESSOR: '/professor/dashboard',
  LAB_INCHARGE: '/lab/inventory',
};

export type RequestStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'PENDING_PROFESSOR_APPROVAL'
  | 'CHANGES_REQUESTED'
  | 'REJECTED_BY_PROFESSOR'
  | 'APPROVED_ACCESS_GRANTED'
  | 'ACCESS_REVOKED';

export type PrinterAvailability = 'Available' | 'In Use' | 'Maintenance';

export type SupportedMaterial = 'PLA' | 'PETG' | 'ABS' | 'ASA' | 'PA6 CF' | 'TPU';

export const ALL_MATERIALS: SupportedMaterial[] = ['PLA', 'PETG', 'ABS', 'ASA', 'PA6 CF', 'TPU'];

export type ApprovalContact = 'Ajinkya Keskar';

export const APPROVAL_CONTACTS: ApprovalContact[] = ['Ajinkya Keskar'];

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  department: string;
  active: boolean;
  matriculationNumber?: string; // students only
  avatarRoleColor: string;
  assignedDepartments?: string[]; // Scope for PROFESSOR role
  title?: string;
}

export interface Printer {
  id: string; // e.g. 'PR-01'
  name: string; // e.g. 'Bambu P1P - 528'
  model: string;
  technology: 'FDM' | 'SLA';
  buildVolume: string; // e.g. '250 × 210 × 220 mm'
  supportedMaterials: SupportedMaterial[];
  availabilityStatus: PrinterAvailability;
  backendUrl: string; // Demo placeholder URL e.g. 'http://192.168.1.21'
  usageRestrictions: string[];
  maintenanceNotes?: string;
  lastMaintainedOn?: string; // YYYY-MM-DD
  lastMaintainedBy?: string;
  nozzleDiameter: string;
  layerResolution: string;
  location: string;
  illustrationKey: 'prusa-mk4' | 'ultimaker-s5' | 'creality-k1' | 'bambu-x1e';
}

export interface AttachmentMetadata {
  fileName: string;
  fileSizeBytes: number;
  fileSizeFormatted: string;
  fileType: 'STL' | '3MF' | 'OBJ';
  uploadedAt: string;
  dimensionsMm?: string;
  previewKey?: 'bracket-joint' | 'drone-mount' | 'enclosure-case' | 'sensor-housing' | 'generic-stl';
  storageKey?: string;
  triangleCount?: number;
  volumeCm3?: number;
}

export interface EstimateRow { label: string; value: string; source: 'IMAGE' | 'FILE'; plate?: number }
export interface PrintEstimate { rows: EstimateRow[]; imageKey?: string; imageName?: string; slicedFileName?: string }

export interface PrintRequest {
  id: string; // e.g. 'PR-003'
  studentId: string;
  studentName: string;
  studentEmail: string;
  matriculationNumber: string;
  projectTitle: string; // Print item
  courseOrDepartment: string;
  intendedUse: string; // Rover part, prototype, test print, etc.
  contactedApprover: ApprovalContact;
  printerId: string;
  printerName: string;
  material: SupportedMaterial;
  quantity: number;
  attachment: AttachmentMetadata;
  submissionTimestamp: string; // ISO string
  submissionDateFormatted: string; // e.g. '10 Oct 2024'
  submissionDateTimeFormatted: string; // e.g. '10 Oct 2024, 14:30'
  currentStatus: RequestStatus;
  assignedProfessorName?: string;
  assignedProfessorId?: string;
  estimate?: PrintEstimate;
}

export type ApprovalDecision =
  | 'APPROVED'
  | 'REJECTED'
  | 'CHANGES_REQUESTED'
  | 'REVOKED';

export interface Approval {
  id: string;
  requestId: string;
  reviewerId: string;
  reviewerName: string;
  reviewerRole: Role;
  decision: ApprovalDecision;
  comments: string;
  timestamp: string;
  timestampFormatted: string;
}

export type PCLogAction =
  | 'REQUEST_SUBMITTED'
  | 'PROFESSOR_APPROVED'
  | 'PROFESSOR_REJECTED'
  | 'PROFESSOR_REQUESTED_CHANGES'
  | 'PRINTER_REASSIGNED'
  | 'ACCESS_REVOKED';

export interface PCLogEntry {
  id: string;
  requestId: string;
  studentName: string;
  projectTitle: string;
  printerName: string;
  printerId: string;
  material: SupportedMaterial;
  professorApprovalSummary: string;
  accessSummary: string;
  action: PCLogAction;
  actorId: string;
  actorName: string;
  actorRole: Role;
  timestamp: string;
  timestampFormatted: string;
  currentStatus: RequestStatus;
  notes: string;
}

export interface AccessGrant {
  id: string;
  requestId: string;
  printerId: string;
  printerName: string;
  backendUrl: string;
  demoUsername: string;
  demoTokenMasked: string;
  demoTokenPlain: string;
  grantedBy: string;
  grantedByName: string;
  grantTimestamp: string;
  grantTimestampFormatted: string;
  expiryTimestamp: string;
  expiryTimestampFormatted: string; // e.g. '18 Oct 2024, 23:59'
  revokedTimestamp?: string;
  revokedReason?: string;
}

export type MaintenanceKind = 'WEEKLY' | 'MONTHLY';
export type CheckResult = 'PASS' | 'ATTENTION' | 'FAIL' | 'NA';
export type MaintenanceOutcome = 'IN_SERVICE' | 'RESTRICTED' | 'OUT_OF_SERVICE';

export interface MaintenanceCheck {
  item: string; // label snapshot, so old reports survive checklist changes
  result: CheckResult;
  note?: string;
}

// One signed-off inspection of one FDM printer. Append-only: reports are never edited or deleted.
export interface MaintenanceReport {
  id: string; // e.g. 'MR-0001'
  printerId: string;
  printerName: string;
  kind: MaintenanceKind;
  performedOn: string; // YYYY-MM-DD
  performedBy: string;
  serialNumber: string;
  firmware: string;
  printHours?: number;
  downtimeHours?: number;
  checks: MaintenanceCheck[];
  findings: string;
  correctiveAction: string;
  partsReplaced: string;
  outcome: MaintenanceOutcome;
  recordedBy: string;
  createdAt: string; // ISO
}

export type NewMaintenanceReport = Omit<MaintenanceReport, 'id' | 'printerName' | 'recordedBy' | 'createdAt'>;

export type InventoryCategory = 'FILAMENT' | 'SPARE_PART';

export interface InventoryItem {
  id: string;
  category: InventoryCategory;
  name: string;
  material?: SupportedMaterial; // filament only
  quantity: number;
  unit: string; // 'spools' | 'pcs'
  lowStockThreshold: number;
  updatedAt: string;
  updatedBy: string;
}
