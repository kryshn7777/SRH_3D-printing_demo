import React, { useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Printer as PrinterIcon, Plus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SrhLogo } from '../components/SrhLogo';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { formatMaintenanceDate as fmt } from '../components/MaintenanceInfo';
import {
  CheckResult,
  HOME_ROUTE,
  MaintenanceKind,
  MaintenanceOutcome,
  MaintenanceReport,
} from '../types/models';
import {
  CHECKLIST,
  FORM_NO,
  FORM_REV,
  INTERVAL_DAYS,
  addDays,
  dueStatus,
} from '../utils/maintenance';

const RESULT_LABEL: Record<CheckResult, string> = {
  PASS: '✓ Pass',
  ATTENTION: '! Attention',
  FAIL: '✗ Fail',
  NA: '– N/A',
};
const RESULT_STYLE: Record<CheckResult, string> = {
  PASS: 'text-emerald-700',
  ATTENTION: 'text-amber-700 font-bold',
  FAIL: 'text-red-700 font-bold',
  NA: 'text-slate-500',
};
const OUTCOME_LABEL: Record<MaintenanceOutcome, string> = {
  IN_SERVICE: 'In service',
  RESTRICTED: 'Restricted use',
  OUT_OF_SERVICE: 'Out of service',
};
const KIND_LABEL: Record<MaintenanceKind, string> = { WEEKLY: 'Weekly inspection', MONTHLY: 'Monthly servicing' };

const inputCls = 'mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white';
const cell = 'border border-slate-400 px-2 py-1.5 align-top';
const head = `${cell} bg-slate-100 font-bold text-left`;

const Field: React.FC<{ label: string; children: React.ReactNode; className?: string }> = ({ label, children, className }) => (
  <label className={`block text-xs font-semibold text-slate-700 ${className ?? ''}`}>
    {label}
    {children}
  </label>
);

export const MaintenanceSheetPage: React.FC = () => {
  const { printerId } = useParams();
  const { currentUser, printers, maintenanceReports, addMaintenanceReport } = useApp();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const today = new Date().toLocaleDateString('en-CA');

  const printer = printers.find((p) => p.id === printerId);
  const reports = maintenanceReports
    .filter((r) => r.printerId === printerId)
    .sort((a, b) => b.performedOn.localeCompare(a.performedOn) || b.id.localeCompare(a.id));
  const latest = reports[0];
  const shown = reports.find((r) => r.id === searchParams.get('report')) ?? latest;
  const canRecord = currentUser?.role === 'LAB_INCHARGE';

  const [formOpen, setFormOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState<MaintenanceKind>('WEEKLY');
  const [performedOn, setPerformedOn] = useState(today);
  const [performedBy, setPerformedBy] = useState(currentUser?.name ?? '');
  const [serialNumber, setSerialNumber] = useState(latest?.serialNumber ?? '');
  const [firmware, setFirmware] = useState(latest?.firmware ?? '');
  const [printHours, setPrintHours] = useState('');
  const [downtimeHours, setDowntimeHours] = useState('');
  const [results, setResults] = useState<Record<number, CheckResult>>({});
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [findings, setFindings] = useState('');
  const [correctiveAction, setCorrectiveAction] = useState('');
  const [partsReplaced, setPartsReplaced] = useState('');
  const [outcome, setOutcome] = useState<MaintenanceOutcome>('IN_SERVICE');

  if (!currentUser || currentUser.role === 'STUDENT') {
    return <Navigate to={currentUser ? HOME_ROUTE[currentUser.role] : '/login'} replace />;
  }
  if (!printer || printer.technology !== 'FDM') return <Navigate to="/manage?section=printers" replace />;

  const openForm = () => {
    setFormOpen(true);
    setError(null);
  };

  const save = async () => {
    setConfirmOpen(false);
    const res = await addMaintenanceReport({
      printerId: printer.id,
      kind,
      performedOn,
      performedBy,
      serialNumber: serialNumber.trim(),
      firmware: firmware.trim(),
      printHours: printHours === '' ? undefined : Number(printHours),
      downtimeHours: downtimeHours === '' ? undefined : Number(downtimeHours),
      checks: CHECKLIST[kind].map((item, i) => ({
        item,
        result: results[i] as CheckResult, // unset -> validateReport asks for it
        note: notes[i]?.trim() || undefined,
      })),
      findings: findings.trim(),
      correctiveAction: correctiveAction.trim(),
      partsReplaced: partsReplaced.trim(),
      outcome,
    });
    if (!res.ok || !res.data) {
      setError(res.error || 'Could not save the inspection.');
      return;
    }
    setFormOpen(false);
    setResults({});
    setNotes({});
    setFindings('');
    setCorrectiveAction('');
    setPartsReplaced('');
    setPrintHours('');
    setDowntimeHours('');
    setOutcome('IN_SERVICE');
    setSearchParams({ report: res.data.id });
  };

  const dueChip = (k: MaintenanceKind) => {
    const d = dueStatus(maintenanceReports, printer.id, k, today);
    return (
      <span
        key={k}
        className={`px-2.5 py-1 rounded text-xs font-semibold ${
          d.overdue ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'
        }`}
      >
        {k === 'WEEKLY' ? 'Weekly' : 'Monthly'}:{' '}
        {d.nextDue ? `${d.overdue ? 'overdue since' : 'next due'} ${fmt(d.nextDue)}` : 'never recorded'}
      </span>
    );
  };

  const count = (r: MaintenanceReport, res: CheckResult) => r.checks.filter((c) => c.result === res).length;

  return (
    <div className="space-y-5">
      {/* ---- screen-only controls ---- */}
      <div className="print:hidden space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <button
              type="button"
              onClick={() => navigate('/manage?section=printers')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Lab Management
            </button>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight mt-1">
              Maintenance Sheet — {printer.name}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {shown && (
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3.5 py-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <PrinterIcon className="w-3.5 h-3.5" /> Print / Save as PDF
              </button>
            )}
            {canRecord && !formOpen && (
              <button
                type="button"
                onClick={openForm}
                className="px-3.5 py-2 rounded-lg bg-[#1662F3] hover:bg-[#1251D1] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> New inspection
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">{(['WEEKLY', 'MONTHLY'] as const).map(dueChip)}</div>

        {/* history */}
        <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-bold text-slate-700">
                <th className="py-2.5 pl-4 pr-3">Record</th>
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3">Performed by</th>
                <th className="py-2.5 px-3">Findings</th>
                <th className="py-2.5 px-3">Outcome</th>
                <th className="py-2.5 pl-3 pr-4 text-right" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/60">
              {reports.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-500">
                    No inspections recorded for this printer yet.
                  </td>
                </tr>
              )}
              {reports.map((r) => (
                <tr key={r.id} className={r.id === shown?.id ? 'bg-blue-50/50' : 'hover:bg-slate-50'}>
                  <td className="py-2.5 pl-4 pr-3 font-mono font-bold">{r.id}</td>
                  <td className="py-2.5 px-3">{fmt(r.performedOn)}</td>
                  <td className="py-2.5 px-3">{KIND_LABEL[r.kind]}</td>
                  <td className="py-2.5 px-3">{r.performedBy}</td>
                  <td className="py-2.5 px-3">
                    {count(r, 'FAIL') > 0 && <span className="text-red-700 font-semibold">{count(r, 'FAIL')} fail </span>}
                    {count(r, 'ATTENTION') > 0 && (
                      <span className="text-amber-700 font-semibold">{count(r, 'ATTENTION')} attention </span>
                    )}
                    {count(r, 'FAIL') + count(r, 'ATTENTION') === 0 && <span className="text-emerald-700">All clear</span>}
                  </td>
                  <td className="py-2.5 px-3">{OUTCOME_LABEL[r.outcome]}</td>
                  <td className="py-2.5 pl-3 pr-4 text-right">
                    <button
                      type="button"
                      onClick={() => setSearchParams({ report: r.id })}
                      className="px-3 py-1 rounded border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer"
                    >
                      View
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* new inspection form */}
        {canRecord && formOpen && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setError(null);
              setConfirmOpen(true);
            }}
            className="bg-white rounded-xl border border-slate-200/90 p-5 shadow-2xs space-y-4"
          >
            <h2 className="text-base font-bold text-slate-900">New inspection — {printer.name}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label="Inspection type">
                <select
                  value={kind}
                  onChange={(e) => {
                    setKind(e.target.value as MaintenanceKind);
                    setResults({});
                    setNotes({});
                  }}
                  className={inputCls}
                >
                  <option value="WEEKLY">Weekly inspection</option>
                  <option value="MONTHLY">Monthly servicing</option>
                </select>
              </Field>
              <Field label="Date performed">
                <input type="date" required max={today} value={performedOn} onChange={(e) => setPerformedOn(e.target.value)} className={inputCls} />
              </Field>
              <Field label="Performed by">
                <input type="text" required maxLength={100} value={performedBy} onChange={(e) => setPerformedBy(e.target.value)} className={inputCls} />
              </Field>
              <Field label="Serial number">
                <input type="text" maxLength={100} value={serialNumber} onChange={(e) => setSerialNumber(e.target.value)} className={inputCls} />
              </Field>
              <Field label="Firmware version">
                <input type="text" maxLength={100} value={firmware} onChange={(e) => setFirmware(e.target.value)} className={inputCls} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Print hours">
                  <input type="number" min={0} step="any" value={printHours} onChange={(e) => setPrintHours(e.target.value)} className={inputCls} />
                </Field>
                <Field label="Downtime (h)">
                  <input type="number" min={0} step="any" value={downtimeHours} onChange={(e) => setDowntimeHours(e.target.value)} className={inputCls} />
                </Field>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 divide-y divide-slate-100">
              {CHECKLIST[kind].map((item, i) => (
                <div key={`${kind}-${i}`} className="p-3 grid grid-cols-1 lg:grid-cols-[1fr_auto_16rem] gap-2 lg:items-center text-xs">
                  <span className="text-slate-800">
                    <span className="font-mono text-slate-400 mr-1.5">{i + 1}.</span>
                    {item}
                  </span>
                  <div role="radiogroup" aria-label={item} className="flex flex-wrap gap-3">
                    {(['PASS', 'ATTENTION', 'FAIL', 'NA'] as const).map((res) => (
                      <label key={res} className={`inline-flex items-center gap-1 cursor-pointer ${RESULT_STYLE[res]}`}>
                        <input
                          type="radio"
                          name={`${kind}-${i}`}
                          checked={results[i] === res}
                          onChange={() => setResults((prev) => ({ ...prev, [i]: res }))}
                        />
                        {RESULT_LABEL[res]}
                      </label>
                    ))}
                  </div>
                  <input
                    type="text"
                    maxLength={200}
                    placeholder="Remarks (optional)"
                    value={notes[i] ?? ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [i]: e.target.value }))}
                    className="px-2.5 py-1.5 rounded border border-slate-300 text-xs"
                  />
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Findings (required for Attention / Fail)">
                <textarea rows={3} maxLength={2000} value={findings} onChange={(e) => setFindings(e.target.value)} className={inputCls} />
              </Field>
              <Field label="Corrective action (required for Fail)">
                <textarea rows={3} maxLength={2000} value={correctiveAction} onChange={(e) => setCorrectiveAction(e.target.value)} className={inputCls} />
              </Field>
              <Field label="Parts replaced">
                <input type="text" maxLength={2000} value={partsReplaced} onChange={(e) => setPartsReplaced(e.target.value)} className={inputCls} />
              </Field>
              <Field label="Printer status after inspection">
                <select value={outcome} onChange={(e) => setOutcome(e.target.value as MaintenanceOutcome)} className={inputCls}>
                  {(Object.keys(OUTCOME_LABEL) as MaintenanceOutcome[]).map((o) => (
                    <option key={o} value={o}>{OUTCOME_LABEL[o]}</option>
                  ))}
                </select>
              </Field>
            </div>

            {error && (
              <p role="alert" className="text-xs font-medium text-red-700">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#1662F3] text-white text-xs font-semibold cursor-pointer">
                Save inspection
              </button>
            </div>
          </form>
        )}
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Save inspection record?"
        description="Saved records cannot be edited or deleted. Check the results, findings and corrective action first."
        confirmLabel="Save record"
        onConfirm={save}
        onCancel={() => setConfirmOpen(false)}
      />

      {/* ---- the printable sheet ---- */}
      {shown ? (
        <article className="print-sheet bg-white border border-slate-300 shadow-sm mx-auto max-w-[210mm] p-6 sm:p-8 text-[11px] leading-snug text-slate-900">
          <table className="w-full border-collapse mb-3">
            <tbody>
              <tr>
                <td className={`${cell} w-1/4`}>
                  <SrhLogo subtitle="university" />
                </td>
                <td className={`${cell} text-center`}>
                  <div className="text-sm font-bold uppercase tracking-wide">3D Printer Maintenance &amp; Inspection Record</div>
                  <div className="text-slate-600">{KIND_LABEL[shown.kind]} · SRH Berlin MakerLab</div>
                </td>
                <td className={`${cell} w-1/4`}>
                  <div>Form No: <strong>{FORM_NO}</strong></div>
                  <div>Revision: <strong>{FORM_REV}</strong></div>
                  <div>Record No: <strong>{shown.id}</strong></div>
                </td>
              </tr>
            </tbody>
          </table>

          <h2 className="font-bold uppercase mb-1">1. Equipment &amp; inspection details</h2>
          <table className="w-full border-collapse mb-3">
            <tbody>
              {(
                [
                  ['Printer ID', printer.id, 'Inspection date', fmt(shown.performedOn)],
                  ['Printer', shown.printerName, 'Inspection type', KIND_LABEL[shown.kind]],
                  ['Model', printer.model, 'Performed by', shown.performedBy],
                  ['Serial number', shown.serialNumber || '—', 'Next due', fmt(addDays(shown.performedOn, INTERVAL_DAYS[shown.kind]))],
                  ['Firmware', shown.firmware || '—', 'Print hours', shown.printHours !== undefined ? `${shown.printHours} h` : '—'],
                  ['Nozzle', printer.nozzleDiameter, 'Downtime', shown.downtimeHours !== undefined ? `${shown.downtimeHours} h` : '—'],
                  ['Location', printer.location, 'Build volume', printer.buildVolume],
                ] as const
              ).map(([a, b, c, d]) => (
                <tr key={a}>
                  <th className={`${head} w-[18%]`}>{a}</th>
                  <td className={`${cell} w-[32%]`}>{b}</td>
                  <th className={`${head} w-[18%]`}>{c}</th>
                  <td className={`${cell} w-[32%]`}>{d}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h2 className="font-bold uppercase mb-1">2. Inspection checklist</h2>
          <table className="w-full border-collapse mb-1">
            <thead>
              <tr>
                <th className={`${head} w-8`}>#</th>
                <th className={head}>Inspection item</th>
                <th className={`${head} w-24`}>Result</th>
                <th className={`${head} w-1/4`}>Remarks</th>
              </tr>
            </thead>
            <tbody>
              {shown.checks.map((c, i) => (
                <tr key={i}>
                  <td className={cell}>{i + 1}</td>
                  <td className={cell}>{c.item}</td>
                  <td className={`${cell} ${RESULT_STYLE[c.result]}`}>{RESULT_LABEL[c.result]}</td>
                  <td className={cell}>{c.note ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mb-3 text-slate-700">
            Summary: {count(shown, 'PASS')} pass · {count(shown, 'ATTENTION')} attention · {count(shown, 'FAIL')} fail · {count(shown, 'NA')} N/A
          </p>

          <h2 className="font-bold uppercase mb-1">3. Findings, corrective action &amp; outcome</h2>
          <table className="w-full border-collapse mb-3">
            <tbody>
              <tr>
                <th className={`${head} w-[22%]`}>Findings</th>
                <td className={`${cell} whitespace-pre-line min-h-10`}>{shown.findings || '—'}</td>
              </tr>
              <tr>
                <th className={head}>Corrective action</th>
                <td className={`${cell} whitespace-pre-line`}>{shown.correctiveAction || '—'}</td>
              </tr>
              <tr>
                <th className={head}>Parts replaced</th>
                <td className={cell}>{shown.partsReplaced || '—'}</td>
              </tr>
              <tr>
                <th className={head}>Printer status after inspection</th>
                <td className={`${cell} font-bold`}>{OUTCOME_LABEL[shown.outcome]}</td>
              </tr>
            </tbody>
          </table>

          <h2 className="font-bold uppercase mb-1">4. Sign-off</h2>
          <table className="w-full border-collapse mb-3">
            <thead>
              <tr>
                <th className={head}>Role</th>
                <th className={head}>Name</th>
                <th className={head}>Signature</th>
                <th className={head}>Date</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className={cell}>Performed by</td>
                <td className={cell}>{shown.performedBy}</td>
                <td className={`${cell} h-10 w-1/3`} />
                <td className={cell}>{fmt(shown.performedOn)}</td>
              </tr>
              <tr>
                <td className={cell}>Verified by (Lab In-Charge / Approver)</td>
                <td className={cell} />
                <td className={`${cell} h-10`} />
                <td className={cell} />
              </tr>
            </tbody>
          </table>

          <div className="text-[10px] text-slate-500">
            Recorded in the SRH 3D Printing System by {shown.recordedBy} on{' '}
            {new Date(shown.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}. Uncontrolled when printed.
          </div>
        </article>
      ) : (
        <p className="print:hidden text-center text-sm text-slate-500 py-6">
          {canRecord ? 'Record the first inspection to create the sheet.' : 'No inspection has been recorded for this printer yet.'}
        </p>
      )}
    </div>
  );
};
