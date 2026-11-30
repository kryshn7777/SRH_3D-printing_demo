import type { CheckResult, MaintenanceKind, NewMaintenanceReport } from '../types/models';

// Form identity printed in the sheet header. Replace FORM_NO with the lab's controlled document number.
export const FORM_NO = 'SRH-ML-FDM-01';
export const FORM_REV = '1.0';

export const INTERVAL_DAYS: Record<MaintenanceKind, number> = { WEEKLY: 7, MONTHLY: 30 };

export const CHECKLIST: Record<MaintenanceKind, string[]> = {
  WEEKLY: [
    'Build plate clean, undamaged and firmly seated',
    'Bed levelling / first-layer test print',
    'Nozzle and hotend: no clog, leak or filament residue',
    'Extruder and filament path: gear clean, tension correct',
    'PTFE tube and couplers: no wear or gaps',
    'Belts: tension correct, no fraying',
    'Rods / rails / linear guides: clean, smooth movement',
    'Fans (part cooling, hotend, chamber): run freely and quietly',
    'Wiring and connectors: no damage, loose or heat-marked parts',
    'Enclosure, doors and air filter: clean and intact',
    'Safety: thermal-runaway protection, emergency stop / power-off, fire extinguisher in reach',
  ],
  MONTHLY: [
    'All weekly checks completed and recorded',
    'Lubrication of rods, lead screws and bearings',
    'Nozzle wear check (replace if worn or damaged)',
    'Heater cartridge and thermistor: temperature accuracy',
    'Frame and gantry: fasteners tight, frame square',
    'Pulleys and grub screws: tight, no play',
    'Filters and ventilation: cleaned or replaced',
    'Firmware and slicer profiles up to date',
    'Calibration: flow, pressure advance / input shaping, dimensional test',
    'Power supply, mains cable and plug: no damage or overheating',
  ],
};

const pad = (n: number) => String(n).padStart(2, '0');

/** YYYY-MM-DD plus n days, in local calendar terms (no DST or month-end surprises). */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(y, m - 1, d + n);
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
}

/** Next inspection of `kind` for a printer. A MONTHLY inspection also satisfies the WEEKLY one. */
export function dueStatus(
  reports: { printerId: string; kind: MaintenanceKind; performedOn: string }[],
  printerId: string,
  kind: MaintenanceKind,
  today: string
): { nextDue: string | null; overdue: boolean } {
  const dates = reports
    .filter((r) => r.printerId === printerId && (r.kind === kind || (kind === 'WEEKLY' && r.kind === 'MONTHLY')))
    .map((r) => r.performedOn)
    .sort();
  const latest = dates[dates.length - 1];
  if (!latest) return { nextDue: null, overdue: true };
  const nextDue = addDays(latest, INTERVAL_DAYS[kind]);
  return { nextDue, overdue: today > nextDue };
}

const RESULTS: CheckResult[] = ['PASS', 'ATTENTION', 'FAIL', 'NA'];

/** Returns an error message, or null when the report may be saved. */
export function validateReport(r: NewMaintenanceReport, today: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.performedOn)) return 'Please enter the date of the inspection.';
  if (r.performedOn > today) return 'Inspection date cannot be in the future.';
  const by = r.performedBy.trim();
  if (!by || by.length > 100) return 'Please enter who carried out the inspection (max 100 characters).';
  if (r.checks.length < 1 || r.checks.length > 60) return 'The checklist is empty.';
  if (r.checks.some((c) => !RESULTS.includes(c.result))) return 'Please mark every checklist item.';
  if ([r.printHours, r.downtimeHours].some((n) => n !== undefined && !(n >= 0))) {
    return 'Print hours and downtime must be 0 or more.';
  }
  if ([r.findings, r.correctiveAction, r.partsReplaced, r.serialNumber, r.firmware].some((t) => t.length > 2000)) {
    return 'Text fields are limited to 2000 characters.';
  }
  const worst = r.checks.some((c) => c.result === 'FAIL') ? 'FAIL' : r.checks.some((c) => c.result === 'ATTENTION') ? 'ATTENTION' : '';
  if (worst && !r.findings.trim()) return 'Describe the findings for every item marked Attention or Fail.';
  if (worst === 'FAIL' && !r.correctiveAction.trim()) return 'Record the corrective action for the failed items.';
  return null;
}
