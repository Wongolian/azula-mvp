export interface CsvExportPayload {
  dataset: "outlets" | "pdus" | "audit";
  columns: string[];
  filters?: Record<string, string | undefined>;
}

export interface CsvExportOutcome {
  truncated: boolean;
  rowCount: string | null;
  limit: string;
}

export async function downloadCsvExport(
  payload: CsvExportPayload,
  fallbackFilename: string
): Promise<CsvExportOutcome> {
  const res = await fetch("/api/admin/export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? "Failed to generate CSV export");
  }

  const truncated = res.headers.get("X-Azula-Export-Truncated") === "true";
  const rowCount = res.headers.get("X-Azula-Export-Row-Count");
  const limit = res.headers.get("X-Azula-Export-Limit") ?? "5000";

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fallbackFilename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);

  return { truncated, rowCount, limit };
}
