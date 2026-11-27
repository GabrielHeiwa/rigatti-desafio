import ExcelJS from "exceljs";
import JSZip from "jszip";
import { extractText as extractPdfText, getDocumentProxy } from "unpdf";
import {
  DOCUMENT_MAX_CHARS,
  DOCUMENT_MAX_PDF_PAGES,
  DOCUMENT_MAX_UNZIPPED_BYTES,
} from "../../../shared/constants.js";
import { badRequest } from "../../../shared/errors.js";

export const DOCUMENT_KINDS = ["pdf", "docx", "xlsx", "pptx"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export const DOCUMENT_KIND_LABELS: Record<DocumentKind, string> = {
  pdf: "PDF",
  docx: "documento Word",
  xlsx: "planilha Excel",
  pptx: "apresentação PowerPoint",
};

export interface ExtractedDocument {
  name: string;
  kind: DocumentKind;
  text: string;
  /** Tamanho do texto original, antes do corte */
  totalChars: number;
  truncated: boolean;
}

const PDF_SIGNATURE = "%PDF-";
const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04]; // "PK\x03\x04": .docx, .xlsx e .pptx são zips
const OLE_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0]; // .doc/.xls/.ppt antigos (formato binário do Office 97)

const startsWith = (buf: Buffer, bytes: number[]) => bytes.every((b, i) => buf[i] === b);

/**
 * Extrai o texto de um documento do produto (briefing, estoque, apresentação).
 *
 * O tipo vem do CONTEÚDO (assinatura do arquivo e estrutura interna), nunca da extensão ou do
 * Content-Type que o navegador mandou: um .exe renomeado para .pdf é recusado.
 * Erros viram 400 com mensagem em português, citando o arquivo.
 */
export async function extractDocument(name: string, buffer: Buffer): Promise<ExtractedDocument> {
  const fail = (reason: string) => badRequest(`"${name}": ${reason}`);

  if (buffer.subarray(0, PDF_SIGNATURE.length).toString("latin1") === PDF_SIGNATURE) {
    return finish(name, "pdf", await pdfText(buffer).catch(() => Promise.reject(fail("não foi possível ler o PDF (arquivo corrompido ou protegido por senha)"))));
  }
  if (startsWith(buffer, OLE_SIGNATURE)) {
    throw fail("formato antigo do Office (.doc, .xls ou .ppt). Salve como .docx, .xlsx ou .pptx e envie de novo");
  }
  if (!startsWith(buffer, ZIP_SIGNATURE)) {
    throw fail("formato não suportado. Envie PDF, Word (.docx), Excel (.xlsx) ou PowerPoint (.pptx)");
  }

  const zip = await JSZip.loadAsync(buffer).catch(() => Promise.reject(fail("arquivo corrompido")));
  assertNotZipBomb(zip, fail);

  if (zip.file("word/document.xml")) return finish(name, "docx", await docxText(zip));
  if (zip.file("xl/workbook.xml")) return finish(name, "xlsx", await xlsxText(buffer).catch(() => Promise.reject(fail("não foi possível ler a planilha"))));
  if (zip.file("ppt/presentation.xml")) return finish(name, "pptx", await pptxText(zip));
  throw fail("formato não suportado. Envie PDF, Word (.docx), Excel (.xlsx) ou PowerPoint (.pptx)");
}

function finish(name: string, kind: DocumentKind, raw: string): ExtractedDocument {
  const text = raw.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!text) {
    throw badRequest(
      kind === "pdf"
        ? `"${name}": não encontrei texto no PDF (parece ser escaneado, só imagem). Envie a versão com texto selecionável`
        : `"${name}": o arquivo não tem texto para analisar`,
    );
  }
  const truncated = text.length > DOCUMENT_MAX_CHARS;
  return { name, kind, text: truncated ? text.slice(0, DOCUMENT_MAX_CHARS) : text, totalChars: text.length, truncated };
}

/**
 * Um zip de poucos KB pode descompactar para gigabytes e derrubar o servidor. Antes de ler qualquer
 * coisa, soma o tamanho descompactado declarado de cada entrada e recusa acima do teto.
 */
function assertNotZipBomb(zip: JSZip, fail: (reason: string) => Error) {
  let total = 0;
  for (const entry of Object.values(zip.files)) {
    // Tamanho descompactado declarado no diretório central do zip (o JSZip não expõe na API pública)
    total += (entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0;
    if (total > DOCUMENT_MAX_UNZIPPED_BYTES) throw fail("conteúdo descompactado grande demais");
  }
}

async function pdfText(buffer: Buffer): Promise<string> {
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const { text } = await extractPdfText(pdf, { mergePages: false });
  if (text.every((page) => !page.trim())) return ""; // nenhuma página com texto (PDF escaneado)
  const pages = text.slice(0, DOCUMENT_MAX_PDF_PAGES).map((page, i) => `[Página ${i + 1}]\n${page}`);
  if (text.length > DOCUMENT_MAX_PDF_PAGES) pages.push(`[... PDF com ${text.length} páginas: lidas as ${DOCUMENT_MAX_PDF_PAGES} primeiras]`);
  return pages.join("\n\n");
}

const XML_ENTITIES: Record<string, string> = { "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'", "&amp;": "&" };
const decodeXml = (value: string) => value.replace(/&(lt|gt|quot|apos|amp);/g, (m) => XML_ENTITIES[m]!);

/** Texto de um XML do Office: parágrafos viram linhas, células de tabela viram colunas separadas por " | " */
function officeXmlText(xml: string, textTag: string, paragraphTag: string): string {
  return decodeXml(
    xml
      .replace(new RegExp(`</${paragraphTag}>`, "g"), "\n")
      .replace(/<\/w:tc>/g, " | ")
      .replace(/<w:tab\/>/g, "\t")
      .replace(/<w:br\/>/g, "\n")
      .replace(new RegExp(`<(?!/?${textTag}[ >])[^>]+>`, "g"), "")
      .replace(new RegExp(`</?${textTag}[^>]*>`, "g"), ""),
  );
}

async function docxText(zip: JSZip): Promise<string> {
  const xml = await zip.file("word/document.xml")!.async("string");
  return officeXmlText(xml, "w:t", "w:p");
}

async function pptxText(zip: JSZip): Promise<string> {
  const slideNumber = (path: string) => Number(/slide(\d+)\.xml$/.exec(path)?.[1] ?? 0);
  const slides = Object.keys(zip.files)
    .filter((path) => /^ppt\/slides\/slide\d+\.xml$/.test(path))
    .sort((a, b) => slideNumber(a) - slideNumber(b));
  const parts: string[] = [];
  for (const path of slides) {
    const text = officeXmlText(await zip.file(path)!.async("string"), "a:t", "a:p").trim();
    if (text) parts.push(`[Slide ${slideNumber(path)}]\n${text}`);
  }
  return parts.join("\n\n");
}

/** Cada aba vira um bloco; cada linha, as células separadas por " | " (o modelo lê bem esse formato) */
async function xlsxText(buffer: Buffer): Promise<string> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  const sheets: string[] = [];
  workbook.eachSheet((sheet) => {
    const rows: string[] = [];
    sheet.eachRow({ includeEmpty: false }, (row) => {
      const cells = (row.values as unknown[]).slice(1).map(cellText);
      while (cells.length && !cells.at(-1)) cells.pop();
      if (cells.some(Boolean)) rows.push(cells.join(" | "));
    });
    if (rows.length) sheets.push(`[Aba "${sheet.name}"]\n${rows.join("\n")}`);
  });
  return sheets.join("\n\n");
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") {
    const v = value as { result?: unknown; text?: unknown; richText?: { text: string }[]; hyperlink?: string };
    if (v.richText) return v.richText.map((r) => r.text).join("");
    if (v.result !== undefined) return cellText(v.result); // fórmula: usa o valor calculado
    if (v.text !== undefined) return String(v.text);
  }
  return String(value).replace(/\s+/g, " ").trim();
}
