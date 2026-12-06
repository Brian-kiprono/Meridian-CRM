import { useState } from 'react';
import { Upload, AlertCircle, CheckCircle2 } from 'lucide-react';
import { parseCsvString } from '../../lib/utils/csv';
import { Button, ModalDialog } from '../ui/Primitives';

interface FieldSpec {
  key: string;
  label: string;
  required?: boolean;
}

export function CsvImportModal({
  open,
  onClose,
  entityLabel,
  fields,
  existingEmails = [],
  onImportRows,
}: {
  open: boolean;
  onClose: () => void;
  entityLabel: string;
  fields: FieldSpec[];
  existingEmails?: string[];
  onImportRows: (rows: Record<string, string>[]) => Promise<{ imported: number; errors: string[] }>;
}) {
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvRows, setCsvRows] = useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [summary, setSummary] = useState<{ imported: number; errors: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  const handleFileChange = async (file: File | undefined) => {
    setFileError(null);
    setSummary(null);
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv') && file.type !== 'text/csv') {
      setFileError('Please select a valid .csv file.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFileError('CSV file exceeds 5 MB limit.');
      return;
    }
    const text = await file.text();
    const parsed = parseCsvString(text);
    if (parsed.headers.length === 0 || parsed.rows.length === 0) {
      setFileError('CSV file contains no data rows.');
      return;
    }
    setCsvHeaders(parsed.headers);
    setCsvRows(parsed.rows);

    const autoMap: Record<string, string> = {};
    fields.forEach((f) => {
      const match = parsed.headers.find(
        (h) =>
          h.toLowerCase().replace(/[^a-z0-9]/g, '') ===
          f.key.toLowerCase().replace(/[^a-z0-9]/g, '') ||
          h.toLowerCase() === f.label.toLowerCase()
      );
      if (match) autoMap[f.key] = match;
    });
    setMapping(autoMap);
  };

  const validationIssues = (() => {
    const issues: string[] = [];
    const seenEmails = new Set(existingEmails.map((e) => e.toLowerCase()));
    csvRows.forEach((row, idx) => {
      fields.forEach((f) => {
        if (f.required) {
          const header = mapping[f.key];
          if (!header || !row[header]?.trim()) {
            issues.push(`Row ${idx + 2}: Missing required field "${f.label}".`);
          }
        }
      });
      if (mapping.email && row[mapping.email]) {
        const em = row[mapping.email].trim().toLowerCase();
        if (seenEmails.has(em)) {
          issues.push(`Row ${idx + 2}: Duplicate email "${em}" detected.`);
        }
        seenEmails.add(em);
      }
    });
    return issues;
  })();

  const handleConfirmImport = async () => {
    setBusy(true);
    try {
      const mapped = csvRows.map((raw) => {
        const out: Record<string, string> = {};
        fields.forEach((f) => {
          const h = mapping[f.key];
          if (h) out[f.key] = raw[h] ?? '';
        });
        return out;
      });
      const res = await onImportRows(mapped);
      setSummary(res);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={`Import ${entityLabel} from CSV`}
      subtitle="Validate columns, review duplicate detections, and import clean records."
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4">
        <label className="flex flex-col items-center justify-center p-6 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40">
          <Upload className="w-5 h-5 text-slate-400 mb-2" />
          <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
            Select a UTF-8 CSV file (max 5 MB)
          </span>
          <input
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => void handleFileChange(e.target.files?.[0])}
          />
        </label>

        {fileError && (
          <div className="p-3 rounded bg-red-50 dark:bg-red-950/50 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {fileError}
          </div>
        )}

        {csvHeaders.length > 0 && (
          <>
            <div>
              <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2">
                Field Mapping ({csvRows.length} rows detected)
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {fields.map((f) => (
                  <div key={f.key} className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-700 dark:text-slate-300">
                      {f.label}
                      {f.required && <span className="text-red-500 ml-0.5">*</span>}
                    </span>
                    <select
                      value={mapping[f.key] || ''}
                      onChange={(e) => setMapping({ ...mapping, [f.key]: e.target.value })}
                      className="w-44 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="">-- Skip --</option>
                      {csvHeaders.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>

            {validationIssues.length > 0 && (
              <div className="p-3 rounded bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200 space-y-1 max-h-32 overflow-y-auto">
                <div className="font-semibold">
                  Validation & Duplicate Report ({validationIssues.length} notices):
                </div>
                {validationIssues.slice(0, 8).map((iss, i) => (
                  <div key={i}>• {iss}</div>
                ))}
              </div>
            )}

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    {fields.map((f) => (
                      <th key={f.key} className="px-2.5 py-1.5 text-left font-medium text-slate-600 dark:text-slate-300">
                        {f.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {csvRows.slice(0, 4).map((row, idx) => (
                    <tr key={idx}>
                      {fields.map((f) => (
                        <td key={f.key} className="px-2.5 py-1.5 truncate max-w-[140px]">
                          {mapping[f.key] ? row[mapping[f.key]] : '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {summary && (
          <div className="p-3 rounded bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200 space-y-1">
            <div className="flex items-center gap-1.5 font-semibold">
              <CheckCircle2 className="w-4 h-4" />
              Imported {summary.imported} {entityLabel.toLowerCase()}.
            </div>
            {summary.errors.map((err, i) => (
              <div key={i} className="text-red-600 dark:text-red-400">
                • {err}
              </div>
            ))}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button
            disabled={busy || csvRows.length === 0}
            onClick={() => void handleConfirmImport()}
          >
            {busy ? 'Importing...' : `Import Valid Rows`}
          </Button>
        </div>
      </div>
    </ModalDialog>
  );
}
