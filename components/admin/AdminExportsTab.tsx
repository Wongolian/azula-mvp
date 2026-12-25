"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { downloadCsvExport } from "@/lib/download-export";
import {
  FormField,
  FormSection,
  SegmentedControl,
  SelectInput,
  TextInput,
} from "../ui/FormFields";
import { useToast } from "../ui/ToastProvider";
import { Button } from "../ui/primitives";
import { EXPORT_COLUMNS, type ExportDataset } from "./types";

export function AdminExportsTab() {
  const toast = useToast();
  const [exportDataset, setExportDataset] = useState<ExportDataset>("outlets");
  const [exportColumns, setExportColumns] = useState<string[]>(() =>
    EXPORT_COLUMNS.outlets.map((c) => c.id)
  );
  const [exportTag, setExportTag] = useState("");
  const [exportStatus, setExportStatus] = useState<"" | "ON" | "OFF" | "UNKNOWN">(
    ""
  );
  const [exportFrom, setExportFrom] = useState("");
  const [exportTo, setExportTo] = useState("");
  const [exportingCsv, setExportingCsv] = useState(false);

  function handleDatasetChange(next: ExportDataset) {
    setExportDataset(next);
    setExportColumns(EXPORT_COLUMNS[next].map((c) => c.id));
  }

  function toggleExportColumn(colId: string) {
    setExportColumns((prev) =>
      prev.includes(colId) ? prev.filter((c) => c !== colId) : [...prev, colId]
    );
  }

  async function handleDownloadExport(e: React.FormEvent) {
    e.preventDefault();
    if (exportColumns.length === 0) {
      toast.error(
        "Select at Least One Column",
        "Choose one or more fields to include in the CSV."
      );
      return;
    }
    setExportingCsv(true);
    try {
      const { truncated, rowCount, limit } = await downloadCsvExport(
        {
          dataset: exportDataset,
          columns: exportColumns,
          filters: {
            ...(exportTag.trim() ? { tag: exportTag.trim() } : {}),
            ...(exportDataset === "outlets" && exportStatus
              ? { status: exportStatus }
              : {}),
            ...(exportDataset === "audit" && exportFrom
              ? { from: exportFrom }
              : {}),
            ...(exportDataset === "audit" && exportTo ? { to: exportTo } : {}),
          },
        },
        `azula-${exportDataset}-${new Date().toISOString().slice(0, 10)}.csv`
      );
      if (truncated) {
        toast.warning(
          "CSV Export Downloaded (Truncated)",
          `Reached the ${limit}-row export limit (${rowCount ?? limit} rows). Narrow your filters to export all records.`
        );
      } else {
        toast.success(
          "CSV Export Downloaded",
          `Exported ${rowCount ?? ""} ${exportDataset} rows (${exportColumns.length} columns).`
        );
      }
    } catch (err) {
      toast.error(
        "CSV Export Failed",
        err instanceof Error ? err.message : "Unable to download CSV."
      );
    } finally {
      setExportingCsv(false);
    }
  }

  return (
    <form onSubmit={handleDownloadExport} className="grid gap-5 lg:grid-cols-3">
      <div className="flex flex-col gap-5 rounded-xl border border-zinc-200 bg-white p-6 shadow-2xs lg:col-span-2 dark:border-zinc-800/90 dark:bg-zinc-900/90">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
            Custom CSV Export Builder
          </h2>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            Choose a dataset, toggle the exact columns you want, and apply
            optional filters.
          </p>
        </div>

        <FormField id="export-dataset" label="Dataset">
          <SegmentedControl
            label="Export dataset"
            value={exportDataset}
            onChange={handleDatasetChange}
            options={[
              { value: "outlets", label: "Outlets Inventory" },
              { value: "pdus", label: "PDU Fleet" },
              { value: "audit", label: "Audit Log" },
            ]}
          />
        </FormField>

        <FormSection
          title="Columns to Include"
          badge={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setExportColumns(EXPORT_COLUMNS[exportDataset].map((c) => c.id))
                }
                className="text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                Select All
              </button>
              <span className="text-zinc-300 dark:text-zinc-700">|</span>
              <button
                type="button"
                onClick={() => setExportColumns([])}
                className="text-[11px] font-medium text-zinc-500 hover:underline dark:text-zinc-400"
              >
                Clear
              </button>
            </div>
          }
        >
          <div className="flex flex-wrap gap-2">
            {EXPORT_COLUMNS[exportDataset].map((col) => {
              const active = exportColumns.includes(col.id);
              return (
                <button
                  key={col.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleExportColumn(col.id)}
                  className={`rubber-press rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? "border-blue-500/40 bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300"
                      : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400 dark:hover:border-zinc-700"
                  }`}
                >
                  {col.label}
                </button>
              );
            })}
          </div>
        </FormSection>
      </div>

      <div className="flex h-fit flex-col gap-5 rounded-xl border border-zinc-200 bg-white p-6 shadow-2xs dark:border-zinc-800/90 dark:bg-zinc-900/90">
        <FormSection title="Optional Filters">
          <div className="flex flex-col gap-3">
            {exportDataset !== "audit" && (
              <FormField id="export-tag" label="Tag Filter">
                <TextInput
                  id="export-tag"
                  placeholder="e.g. Test, ea-vancouver"
                  value={exportTag}
                  onChange={(e) => setExportTag(e.target.value)}
                />
              </FormField>
            )}

            {exportDataset === "outlets" && (
              <FormField id="export-status" label="Outlet Status">
                <SelectInput
                  id="export-status"
                  value={exportStatus}
                  onChange={(e) =>
                    setExportStatus(
                      e.target.value as "" | "ON" | "OFF" | "UNKNOWN"
                    )
                  }
                >
                  <option value="">All Statuses</option>
                  <option value="ON">ON</option>
                  <option value="OFF">OFF</option>
                  <option value="UNKNOWN">UNKNOWN</option>
                </SelectInput>
              </FormField>
            )}

            {exportDataset === "audit" && (
              <>
                <FormField id="export-from" label="From Date">
                  <TextInput
                    id="export-from"
                    type="date"
                    value={exportFrom}
                    onChange={(e) => setExportFrom(e.target.value)}
                  />
                </FormField>
                <FormField id="export-to" label="To Date">
                  <TextInput
                    id="export-to"
                    type="date"
                    value={exportTo}
                    onChange={(e) => setExportTo(e.target.value)}
                  />
                </FormField>
              </>
            )}
          </div>
        </FormSection>

        <div className="flex flex-col gap-3 border-t border-zinc-200 pt-4 dark:border-zinc-800">
          <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
            <span>Selected columns</span>
            <span className="font-mono font-medium text-zinc-900 dark:text-zinc-200">
              {exportColumns.length} / {EXPORT_COLUMNS[exportDataset].length}
            </span>
          </div>
          <Button
            type="submit"
            className="w-full"
            disabled={exportingCsv || exportColumns.length === 0}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {exportingCsv ? "Generating CSV…" : "Download CSV"}
          </Button>
        </div>
      </div>
    </form>
  );
}
