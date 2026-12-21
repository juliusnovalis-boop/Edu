/**
 * Utilitaires CSV / TSV natifs (sans dépendance externe — ANO-21).
 *
 * - Parsing conforme RFC 4180 : virgule (,), point-virgule (;), tabulation (\t),
 *   champs entre guillemets, guillemets échappés (""), sauts de ligne internes,
 *   UTF-8 avec suppression du BOM (\uFEFF), détection des guillemets non fermés.
 * - Export sécurisé contre l'injection de formules tableur (Excel / LibreOffice).
 */

export type Delimiter = "," | ";" | "\t";

export const ALLOWED_IMPORT_EXTENSIONS = [".csv", ".tsv"] as const;
export type AllowedImportExtension = (typeof ALLOWED_IMPORT_EXTENSIONS)[number];

export const UNSUPPORTED_IMPORT_FORMAT_MESSAGE =
  "Format non pris en charge. Veuillez convertir votre fichier Excel en CSV UTF-8 ou TSV.";

export interface DelimitedFileValidation {
  ok: true;
  extension: AllowedImportExtension;
  forcedSeparator?: Delimiter;
}

export interface DelimitedFileRejection {
  ok: false;
  error: string;
  reason: "empty_name" | "excel" | "unsupported_extension";
}

export function getImportFileExtension(fileName: string): string {
  const trimmed = fileName.trim().toLowerCase();
  const baseName = trimmed.split(/[\\/]/).pop() ?? trimmed;
  const lastDot = baseName.lastIndexOf(".");
  if (lastDot <= 0 || lastDot === baseName.length - 1) return "";
  return baseName.slice(lastDot);
}

/**
 * Validation stricte par liste blanche d'extension (.csv / .tsv uniquement),
 * exécutée AVANT toute lecture du contenu du fichier.
 */
export function validateDelimitedImportFile(file: {
  name: string;
}): DelimitedFileValidation | DelimitedFileRejection {
  const rawName = String(file?.name ?? "").trim();
  if (!rawName) {
    return {
      ok: false,
      reason: "empty_name",
      error: UNSUPPORTED_IMPORT_FORMAT_MESSAGE,
    };
  }
  const ext = getImportFileExtension(rawName);
  if (ext === ".xls" || ext === ".xlsx" || ext === ".xlsm" || ext === ".xlsb" || ext === ".ods") {
    return {
      ok: false,
      reason: "excel",
      error: UNSUPPORTED_IMPORT_FORMAT_MESSAGE,
    };
  }
  if (ext === ".csv") {
    return { ok: true, extension: ".csv" };
  }
  if (ext === ".tsv") {
    return { ok: true, extension: ".tsv", forcedSeparator: "\t" };
  }
  return {
    ok: false,
    reason: "unsupported_extension",
    error: UNSUPPORTED_IMPORT_FORMAT_MESSAGE,
  };
}

function isBinarySignature(bytes: Uint8Array): boolean {
  if (bytes.length === 0) return false;
  // ZIP / OOXML (.xlsx, .docx, .ods)
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) ||
      (bytes[2] === 0x05 && bytes[3] === 0x06) ||
      (bytes[2] === 0x07 && bytes[3] === 0x08))
  ) {
    return true;
  }
  // OLE2 / BIFF (.xls)
  if (
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0 &&
    bytes[4] === 0xa1 &&
    bytes[5] === 0xb1 &&
    bytes[6] === 0x1a &&
    bytes[7] === 0xe1
  ) {
    return true;
  }
  // PDF (%PDF-)
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return true;
  }
  // Octet NUL dans les 8 Ko initiaux (indice fort de fichier binaire renommé)
  const sampleLen = Math.min(bytes.length, 8192);
  for (let i = 0; i < sampleLen; i++) {
    if (bytes[i] === 0x00) return true;
  }
  return false;
}

/**
 * Décode strictement des octets UTF-8 après rejet des signatures binaires
 * (Excel .xls/.xlsx renommé, PDF, octets NUL), puis analyse en CSV/TSV.
 */
export function decodeAndValidateDelimitedBytes(
  bytes: Uint8Array,
  options?: { forcedSeparator?: Delimiter },
): ParsedDelimited {
  if (bytes.length === 0) {
    throw new Error("Le fichier est vide.");
  }
  if (isBinarySignature(bytes)) {
    throw new Error(UNSUPPORTED_IMPORT_FORMAT_MESSAGE);
  }
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error("Contenu invalide : le fichier doit être encodé en UTF-8 valide (CSV ou TSV).");
  }
  return parseDelimitedText(text, options);
}

export interface ParsedDelimited {
  matrix: string[][];
  separator: Delimiter;
  warnings: string[];
}

const FORMULA_LEAD_RE = /^[\s\x00-\x1F\x7F\u00A0]*[=+\-@]/;

export function stripUtf8Bom(text: string): string {
  return text.startsWith("\uFEFF") ? text.slice(1) : text;
}

export function detectDelimiter(text: string): Delimiter {
  const clean = stripUtf8Bom(text);
  // Examine uniquement la première ligne logique non vide hors guillemets.
  let inQuotes = false;
  let sample = "";
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '"') {
      if (inQuotes && clean[i + 1] === '"') {
        i++;
        continue;
      }
      inQuotes = !inQuotes;
      continue;
    }
    if (!inQuotes && (ch === "\n" || ch === "\r")) {
      if (sample.trim().length > 0) break;
      continue;
    }
    sample += ch;
  }

  let commas = 0;
  let semis = 0;
  let tabs = 0;
  inQuotes = false;
  for (let i = 0; i < sample.length; i++) {
    const ch = sample[i];
    if (ch === '"') {
      if (inQuotes && sample[i + 1] === '"') {
        i++;
        continue;
      }
      inQuotes = !inQuotes;
      continue;
    }
    if (inQuotes) continue;
    if (ch === ",") commas++;
    else if (ch === ";") semis++;
    else if (ch === "\t") tabs++;
  }

  if (tabs >= semis && tabs >= commas && tabs > 0) return "\t";
  if (semis >= commas && semis > 0) return ";";
  return ",";
}

export function parseDelimitedText(
  raw: string,
  options?: { forcedSeparator?: Delimiter },
): ParsedDelimited {
  const text = stripUtf8Bom(raw);
  if (text.trim().length === 0) {
    throw new Error("Le fichier est vide.");
  }

  const separator = options?.forcedSeparator ?? detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let fieldStartedQuoted = false;
  let lineNumber = 1;
  let quoteOpenLine = 1;

  const pushRow = () => {
    row.push(field);
    field = "";
    fieldStartedQuoted = false;
    const hasContent = row.some((c) => c.trim().length > 0);
    if (hasContent) rows.push(row);
    row = [];
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
          // Vérifie qu'aucun caractère parasite ne suit la fermeture du guillemet.
          const next = text[i + 1];
          if (next !== undefined && next !== separator && next !== "\n" && next !== "\r") {
            throw new Error(`Format CSV invalide ligne ${lineNumber} : caractère inattendu après un guillemet fermant.`);
          }
        }
      } else {
        if (ch === "\n") lineNumber++;
        else if (ch === "\r") {
          if (text[i + 1] === "\n") {
            field += "\n";
            i++;
            lineNumber++;
            continue;
          }
          field += "\n";
          lineNumber++;
          continue;
        }
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      if (field.length > 0) {
        throw new Error(`Format CSV invalide ligne ${lineNumber} : guillemet inattendu au milieu d'un champ non protégé.`);
      }
      inQuotes = true;
      fieldStartedQuoted = true;
      quoteOpenLine = lineNumber;
      continue;
    }

    if (ch === separator) {
      row.push(field);
      field = "";
      fieldStartedQuoted = false;
      continue;
    }

    if (ch === "\r") {
      if (text[i + 1] === "\n") i++;
      pushRow();
      lineNumber++;
      continue;
    }

    if (ch === "\n") {
      pushRow();
      lineNumber++;
      continue;
    }

    if (fieldStartedQuoted) {
      throw new Error(`Format CSV invalide ligne ${lineNumber} : caractère inattendu après guillemet fermant.`);
    }

    field += ch;
  }

  if (inQuotes) {
    throw new Error(`Format CSV invalide : guillemet non fermé ouvert à la ligne ${quoteOpenLine}.`);
  }

  pushRow();

  if (rows.length === 0) {
    throw new Error("Le fichier ne contient aucune ligne exploitable.");
  }

  const warnings: string[] = [];
  const expectedCols = rows[0].length;
  for (let i = 1; i < rows.length; i++) {
    if (rows[i].length !== expectedCols) {
      warnings.push(`Ligne ${i + 1} : ${rows[i].length} colonne(s) au lieu de ${expectedCols}.`);
    }
  }

  return { matrix: rows, separator, warnings };
}

/**
 * Neutralise l'injection de formules tableur (CWE-1236) uniquement lors de l'export.
 * Les valeurs commençant par =, +, -, @ (y compris après espaces ou caractères de contrôle)
 * sont préfixées par une apostrophe afin d'être interprétées comme du texte brut.
 */
export function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  if (str.length === 0) return "";
  if (FORMULA_LEAD_RE.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function buildSafeCsv(
  headers: string[],
  rows: unknown[][],
  separator: ";" | "," = ";",
): string {
  const escapeCell = (raw: unknown): string => {
    const safe = sanitizeCsvCell(raw);
    const needsQuotes =
      safe.includes('"') ||
      safe.includes(separator) ||
      safe.includes("\n") ||
      safe.includes("\r") ||
      safe.includes("\t");
    return needsQuotes ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return [headers, ...rows].map((r) => r.map(escapeCell).join(separator)).join("\n");
}
