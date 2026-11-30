import assert from 'node:assert/strict';
import { addDays, dueStatus, validateReport, CHECKLIST } from '../src/utils/maintenance.ts';

assert.equal(addDays('2026-01-31', 1), '2026-02-01');
assert.equal(addDays('2028-02-28', 1), '2028-02-29'); // leap year
assert.equal(addDays('2026-12-31', 7), '2027-01-07');
assert.equal(addDays('2026-03-25', 7), '2026-04-01'); // across DST change

const R = (printerId: string, kind: 'WEEKLY' | 'MONTHLY', performedOn: string) => ({ printerId, kind, performedOn });
assert.deepEqual(dueStatus([], 'P', 'WEEKLY', '2026-11-30'), { nextDue: null, overdue: true });
assert.deepEqual(dueStatus([R('P', 'WEEKLY', '2026-11-23')], 'P', 'WEEKLY', '2026-11-30'), { nextDue: '2026-11-30', overdue: false }); // due today
assert.equal(dueStatus([R('P', 'WEEKLY', '2026-11-23')], 'P', 'WEEKLY', '2026-12-01').overdue, true);
assert.equal(dueStatus([R('P', 'MONTHLY', '2026-11-28')], 'P', 'WEEKLY', '2026-12-01').overdue, false); // monthly covers weekly
assert.equal(dueStatus([R('P', 'WEEKLY', '2026-11-28')], 'P', 'MONTHLY', '2026-12-01').nextDue, null); // weekly does not cover monthly
assert.equal(dueStatus([R('Q', 'WEEKLY', '2026-11-28')], 'P', 'WEEKLY', '2026-12-01').nextDue, null); // other printer

const ok = {
  printerId: 'P', kind: 'WEEKLY' as const, performedOn: '2026-11-30', performedBy: 'X', serialNumber: '', firmware: '',
  checks: CHECKLIST.WEEKLY.map((item) => ({ item, result: 'PASS' as const })),
  findings: '', correctiveAction: '', partsReplaced: '', outcome: 'IN_SERVICE' as const,
};
const bad = (patch: object) => validateReport({ ...ok, ...patch }, '2026-11-30');
assert.equal(bad({}), null);
assert.ok(bad({ performedOn: '2026-12-01' })); // future date
assert.ok(bad({ checks: [{ item: 'a', result: '' }] })); // unmarked item
assert.ok(bad({ checks: [{ item: 'a', result: 'ATTENTION' }] })); // attention, no findings
assert.ok(bad({ checks: [{ item: 'a', result: 'FAIL' }], findings: 'broken' })); // fail, no corrective action
assert.equal(bad({ checks: [{ item: 'a', result: 'FAIL' }], findings: 'broken', correctiveAction: 'fixed' }), null);
assert.ok(bad({ printHours: -1 }));
console.log('maintenance tests ok');
