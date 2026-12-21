import { useRef, useState } from "react";
import { Download, Upload, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "./ui";
import { TABLE_WRITE_PERMISSION } from "./CrudPage";
import { useAuth } from "../lib/auth";
import {
  UNSUPPORTED_IMPORT_FORMAT_MESSAGE,
  buildSafeCsv,
  decodeAndValidateDelimitedBytes,
  parseDelimitedText,
  validateDelimitedImportFile,
} from "../lib/csv";
import { downloadCsv } from "../lib/grades";
import type { TableName } from "../lib/data";
import { apiFetch } from "../lib/api";

/**
 * Composant réutilisable d'import/export CSV pour n'importe quelle table.
 * - Export : télécharge toutes les lignes au format CSV
 * - Import : parse un fichier CSV → insertion en masse via l'API (visible uniquement si autorisé)
 */
export function ImportExport({
  table,
  columns,
  filename,
  label = "données",
  disableImport = false,
}: {
  table: TableName;
  columns: { key: string; label: string }[];
  filename: string;
  label?: string;
  disableImport?: boolean;
}) {
  const { can } = useAuth();
  const writePerm = TABLE_WRITE_PERMISSION[table];
  const canImport = !disableImport && typeof writePerm === "string" && can(writePerm);
  const fileRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const queryClient = useQueryClient();

  async function handleExport() {
    try {
      const res = await apiFetch(`/api/data/${table}?limit=500`);
      if (!res.ok) throw new Error("Échec de l'export");
      const rows = (await res.json()) as Record<string, unknown>[];
      if (!rows.length) return toast.error("Aucune donnée à exporter");
      const headers = columns.map((c) => c.label);
      const data = rows.map((r) => columns.map((c) => r[c.key] ?? ""));
      downloadCsv(filename, buildSafeCsv(headers, data));
      if (rows.length >= 500) {
        toast.warning(`Export limité à ${rows.length} ${label} (plafond serveur de 500 lignes).`);
      } else {
        toast.success(`${rows.length} ${label} exporté(s)`);
      }
    } catch (e) {
      toast.error("Export échoué", { description: (e as Error).message });
    }
  }

  async function handleImport(file: File) {
    // Contrôle obligatoire par liste blanche AVANT toute lecture du fichier (ANO-24)
    const validation = validateDelimitedImportFile(file);
    if (!validation.ok) {
      toast.error(UNSUPPORTED_IMPORT_FORMAT_MESSAGE, {
        description:
          validation.reason === "excel"
            ? "Ouvrez le fichier dans Excel ou LibreOffice, puis enregistrez-le au format CSV UTF-8 (.csv) ou TSV (.tsv)."
            : "Extensions autorisées uniquement : .csv et .tsv (UTF-8).",
      });
      if (fileRef.current) fileRef.current.value = "";
      return;
    }

    setImporting(true);
    try {
      const buf = await file.arrayBuffer();
      const { matrix } = decodeAndValidateDelimitedBytes(new Uint8Array(buf), {
        forcedSeparator: validation.forcedSeparator,
      });
      const records = matrixToRecords(matrix, columns.map((c) => c.key));
      if (!records.length) return toast.error("Aucune donnée valide dans le fichier");

      const res = await apiFetch(`/api/data/${table}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(records),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error ?? "Échec de l'import");
      }
      const result = await res.json();
      toast.success(`${result.inserted ?? records.length} ${label} importé(s)`);
      void queryClient.invalidateQueries({ queryKey: [table] });
    } catch (e) {
      toast.error("Import échoué", { description: (e as Error).message });
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <div className="flex items-center gap-2">
      <Button variant="outline" size="sm" onClick={handleExport}>
        <Download className="mr-1.5 size-3.5" /> Exporter CSV
      </Button>
      {canImport && (
        <>
          <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={importing}>
            {importing ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : <Upload className="mr-1.5 size-3.5" />} Importer CSV
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.tsv,text/csv,text/tab-separated-values"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) handleImport(f);
            }}
          />
        </>
      )}
    </div>
  );
}

/** Transforme une matrice CSV/TSV déjà validée → objets avec les clés spécifiées. */
function matrixToRecords(matrix: string[][], keys: string[]): Record<string, unknown>[] {
  if (matrix.length < 2) return [];

  const records: Record<string, unknown>[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const values = matrix[i];
    if (!values.some((v) => v.trim().length > 0)) continue;
    const record: Record<string, unknown> = {};
    for (let j = 0; j < keys.length && j < values.length; j++) {
      const val = values[j]?.trim() ?? "";
      if (val !== "" && !isNaN(Number(val)) && keys[j].match(/(value|amount|coefficient|max_value|capacity|max_score|day_of_week)/)) {
        record[keys[j]] = Number(val);
      } else {
        record[keys[j]] = val === "" ? null : val;
      }
    }
    records.push(record);
  }
  return records;
}

/** Conservé pour compatibilité interne — parse et convertit via parseDelimitedText. */
export function parseCsvRecords(text: string, keys: string[]): Record<string, unknown>[] {
  return matrixToRecords(parseDelimitedText(text).matrix, keys);
}
