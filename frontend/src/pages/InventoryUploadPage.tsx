import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Sparkles,
  Upload,
  XCircle,
} from "lucide-react";
import { api } from "../api/client";
import type { UploadBatch } from "../types";

export const InventoryUploadPage: React.FC = () => {
  const [stagedBatch, setStagedBatch] = useState<UploadBatch | null>(null);
  const [history, setHistory] = useState<UploadBatch[]>([]);
  const [uploading, setUploading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadHistory = async () => {
    try {
      const list = await api.listUploads();
      setHistory(list);
    } catch {
      // ignore initial load error
    }
  };

  useEffect(() => {
    void loadHistory();
  }, []);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const batch = await api.stageUpload(file);
      setStagedBatch(batch);
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handleCommit = async () => {
    if (!stagedBatch) return;
    setCommitting(true);
    setError(null);
    try {
      const committed = await api.commitUpload(stagedBatch.id, true);
      setStagedBatch(committed);
      setSuccessMsg(
        `Committed ${committed.valid_rows} cleaned spare-part rows into plant inventory (${committed.error_rows} error rows quarantined).`
      );
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Commit failed");
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Excel / CSV Upload & Pandas Cleaning Workbench
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Upload raw plant spreadsheets. Pandas normalizes units (cm → mm, HP → kW), cleans headers,
            and quarantines invalid rows before committing.
          </p>
        </div>
        <a
          href="/api/v1/uploads/template/sample"
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-navy-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-slate-600 hover:text-white transition"
        >
          <Download className="h-4 w-4 text-electric-400" />
          Download Sample Template CSV
        </a>
      </div>

      {/* Upload Dropzone */}
      <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-700 bg-navy-900/70 p-8 cursor-pointer hover:border-electric-500/60 hover:bg-navy-900 transition">
        <Upload className="h-8 w-8 text-electric-400" />
        <div className="mt-3 text-sm font-semibold text-white">
          {uploading ? "Running Pandas validation & unit normalization..." : "Select .csv or .xlsx inventory spreadsheet"}
        </div>
        <div className="mt-1 text-xs text-slate-400">
          Max 10 MB · Up to 5,000 rows · Supports mixed units & inline spec strings
        </div>
        <input
          type="file"
          accept=".csv,.xlsx,.xls"
          onChange={handleFileSelect}
          disabled={uploading}
          className="hidden"
        />
      </label>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
          {error}
        </div>
      )}
      {successMsg && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-xs text-emerald-200">
          <span>{successMsg}</span>
          <Link to="/inventory" className="font-semibold underline hover:text-white">
            View Inventory →
          </Link>
        </div>
      )}

      {/* Staged Cleaning Preview */}
      {stagedBatch && (
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-navy-900 p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
            <div>
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-5 w-5 text-electric-400" />
                <h2 className="text-base font-bold text-white">{stagedBatch.filename}</h2>
                <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                  {stagedBatch.status}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap gap-4 font-mono text-xs text-slate-400">
                <span>Total: {stagedBatch.total_rows}</span>
                <span className="text-emerald-400">Valid/Importable: {stagedBatch.valid_rows}</span>
                <span className="text-electric-400">Auto-Cleaned: {stagedBatch.cleaned_rows}</span>
                <span className="text-rose-400">Quarantined Errors: {stagedBatch.error_rows}</span>
              </div>
            </div>

            {stagedBatch.status !== "COMMITTED" && (
              <button
                onClick={() => void handleCommit()}
                disabled={committing || stagedBatch.valid_rows === 0}
                className="rounded-lg bg-electric-600 px-4 py-2 text-xs font-semibold text-white hover:bg-electric-500 disabled:opacity-50 transition"
              >
                {committing
                  ? "Committing..."
                  : `Commit ${stagedBatch.valid_rows} Valid Rows (Skip ${stagedBatch.error_rows} Errors)`}
              </button>
            )}
          </div>

          {/* Detected Column Mapping */}
          <div>
            <div className="text-xs font-semibold text-slate-300 mb-2">Detected Column Mapping</div>
            <div className="flex flex-wrap gap-2">
              {Object.entries(stagedBatch.column_mapping).map(([raw, canon]) => (
                <span
                  key={raw}
                  className="rounded-md border border-slate-700 bg-navy-950 px-2 py-1 font-mono text-[11px] text-slate-300"
                >
                  {raw} <span className="text-electric-400">→</span> {canon}
                </span>
              ))}
            </div>
          </div>

          {/* Row Preview Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-navy-950 text-slate-400 font-mono uppercase">
                <tr>
                  <th className="px-3 py-2.5">Row</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">SKU & Part Name</th>
                  <th className="px-3 py-2.5">Category & Qty</th>
                  <th className="px-3 py-2.5">Normalized Specs</th>
                  <th className="px-3 py-2.5">Cleaning & Validation Log</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {stagedBatch.preview_rows.map((row) => (
                  <tr
                    key={row.row_number}
                    className={row.status === "ERROR" ? "bg-rose-500/5" : "hover:bg-navy-800/30"}
                  >
                    <td className="px-3 py-2.5 font-mono text-slate-400">#{row.row_number}</td>
                    <td className="px-3 py-2.5">
                      {row.status === "VALID" && (
                        <span className="inline-flex items-center gap-1 text-emerald-400 font-mono">
                          <CheckCircle2 className="h-3.5 w-3.5" /> VALID
                        </span>
                      )}
                      {row.status === "CLEANED" && (
                        <span className="inline-flex items-center gap-1 text-electric-400 font-mono">
                          <Sparkles className="h-3.5 w-3.5" /> CLEANED
                        </span>
                      )}
                      {row.status === "ERROR" && (
                        <span className="inline-flex items-center gap-1 text-rose-400 font-mono">
                          <XCircle className="h-3.5 w-3.5" /> ERROR
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-mono text-slate-200">
                        {String(row.cleaned_data.sku || "—")}
                      </div>
                      <div className="text-slate-300">
                        {String(row.cleaned_data.part_name || "(Missing)")}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono">
                      <div>{String(row.cleaned_data.category_code)}</div>
                      <div className="text-slate-400">
                        Qty: {String(row.cleaned_data.quantity_on_hand)} {String(row.cleaned_data.unit_of_measure)}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-1 max-w-xs">
                        {row.specs.map((sp) => (
                          <span
                            key={sp.spec_key}
                            className="rounded border border-slate-700 bg-navy-950 px-1.5 py-0.5 font-mono text-[10px] text-slate-300"
                          >
                            {sp.spec_key}={sp.spec_value_num ?? sp.spec_value_text}{" "}
                            {sp.unit_canonical || ""}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 space-y-1">
                      {row.issues.length === 0 ? (
                        <span className="text-slate-500">Clean</span>
                      ) : (
                        row.issues.map((iss, idx) => (
                          <div
                            key={idx}
                            className={`text-[11px] flex items-start gap-1 ${
                              iss.severity === "ERROR"
                                ? "text-rose-300"
                                : iss.severity === "WARNING"
                                ? "text-amber-300"
                                : "text-electric-300"
                            }`}
                          >
                            <AlertTriangle className="h-3 w-3 mt-0.5 shrink-0" />
                            <span>{iss.message}</span>
                          </div>
                        ))
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Batch History */}
      {history.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-navy-900 p-5">
          <h3 className="text-sm font-semibold text-white mb-3">Recent Ingestion Batches</h3>
          <div className="space-y-2">
            {history.map((b) => (
              <div
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-navy-950/60 px-4 py-2.5 text-xs"
              >
                <div>
                  <span className="font-medium text-slate-200">{b.filename}</span>
                  <span className="ml-2 font-mono text-[11px] text-slate-400">
                    ({b.file_type} · {b.valid_rows}/{b.total_rows} valid)
                  </span>
                </div>
                <span className="font-mono text-[11px] text-electric-400">{b.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
