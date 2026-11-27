import type {
  DiagramFilterState,
  DiagramFormValues,
  ExportPackage,
  ExtractedDiagramData,
  TechnicalDiagram,
} from '../types/diagram';

export const FIXED_RESP_TEC = 'Edson';

export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function getTodayBrDate(now: Date = new Date()): string {
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function getNextDiagramId(diagrams: TechnicalDiagram[]): string {
  let maxNumber = 0;
  for (const item of diagrams) {
    const match = item.id.match(/(\d+)/);
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxNumber) {
        maxNumber = parsed;
      }
    }
  }
  return `EDS-${String(maxNumber + 1).padStart(3, '0')}`;
}

/**
 * Matches diagram by:
 * - Full ID ("EDS-001")
 * - Numeric shorthand ("1", "01", "001" -> finds "EDS-001")
 * - Empresa, Nome do Projeto, Circuito, Data, REV, Resp. Téc.
 */
export function matchesDiagramSearch(diagram: TechnicalDiagram, rawQuery: string): boolean {
  const query = normalizeText(rawQuery);
  if (!query) return true;

  // Numeric shorthand handling: "1", "01", "001" -> matches numeric ID part equal to 1 (EDS-001)
  // Also matches explicit numeric tokens like "380" in "380V", "12" in "NR-12", or 4-digit year "2025" in date.
  if (/^\d+$/.test(query)) {
    const queryNum = Number.parseInt(query, 10);
    const idNumMatch = diagram.id.match(/(\d+)/);
    if (idNumMatch && Number.parseInt(idNumMatch[1], 10) === queryNum) {
      return true;
    }

    // 4-digit year search against date (e.g. "2025")
    if (query.length === 4 && diagram.data.includes(query)) {
      return true;
    }

    // Exact numeric token match in project/circuit/company (e.g. "380" in "380V", "440" in "440V")
    if (query.length >= 2) {
      const tokenRegex = new RegExp(`(^|[^0-9])0*${queryNum}([^0-9]|$)`);
      const textFields = [diagram.empresa, diagram.nomeProjeto, diagram.circuito];
      if (textFields.some((field) => tokenRegex.test(normalizeText(field || '')))) {
        return true;
      }
    }

    return false;
  }

  const searchableFields = [
    diagram.id,
    diagram.empresa,
    diagram.nomeProjeto,
    diagram.circuito,
    diagram.data,
  ];

  return searchableFields.some((field) => normalizeText(field || '').includes(query));
}

export function getMonthYearFromBrDate(brDate: string): string {
  const match = brDate.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return '';
  return `${match[2]}/${match[3]}`;
}

export function filterDiagrams(
  diagrams: TechnicalDiagram[],
  filters: DiagramFilterState
): TechnicalDiagram[] {
  return diagrams.filter((diagram) => {
    if (filters.empresa && filters.empresa !== 'ALL') {
      if (normalizeText(diagram.empresa) !== normalizeText(filters.empresa)) {
        return false;
      }
    }

    if (filters.dateFilter && filters.dateFilter !== 'ALL') {
      const exactMatch = diagram.data.trim() === filters.dateFilter;
      const monthMatch = getMonthYearFromBrDate(diagram.data) === filters.dateFilter;
      if (!exactMatch && !monthMatch) {
        return false;
      }
    }

    return matchesDiagramSearch(diagram, filters.query);
  });
}

export function getUniqueCompanies(diagrams: TechnicalDiagram[]): string[] {
  const map = new Map<string, string>();
  for (const item of diagrams) {
    const clean = item.empresa.trim();
    if (!clean) continue;
    const key = normalizeText(clean);
    if (!map.has(key)) {
      map.set(key, clean);
    }
  }
  return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

export function getUniqueMonthYears(diagrams: TechnicalDiagram[]): string[] {
  const set = new Set<string>();
  for (const item of diagrams) {
    const my = getMonthYearFromBrDate(item.data);
    if (my) set.add(my);
  }
  return Array.from(set).sort((a, b) => {
    const [ma, ya] = a.split('/').map(Number);
    const [mb, yb] = b.split('/').map(Number);
    return yb !== ya ? yb - ya : mb - ma;
  });
}

export function sanitizeExternalUrl(rawUrl?: string): string {
  if (!rawUrl) return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function extractGoogleDriveFileId(rawUrl: string): string | null {
  const safeUrl = sanitizeExternalUrl(rawUrl);
  if (!safeUrl) return null;

  try {
    const url = new URL(safeUrl);
    if (!url.hostname.includes('drive.google.com') && !url.hostname.includes('docs.google.com')) {
      return null;
    }

    const filePathMatch = url.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (filePathMatch?.[1]) return filePathMatch[1];

    const docPathMatch = url.pathname.match(/\/d\/([a-zA-Z0-9_-]+)/);
    if (docPathMatch?.[1]) return docPathMatch[1];

    const idParam = url.searchParams.get('id');
    if (idParam && /^[a-zA-Z0-9_-]+$/.test(idParam)) {
      return idParam;
    }

    return null;
  } catch {
    return null;
  }
}

export function getGoogleDriveDownloadUrl(rawUrl: string): string {
  const safeUrl = sanitizeExternalUrl(rawUrl);
  if (!safeUrl) return '';
  const fileId = extractGoogleDriveFileId(safeUrl);
  if (fileId) {
    return `https://drive.google.com/uc?export=download&id=${fileId}`;
  }
  return safeUrl;
}

export function validateDiagramForm(values: DiagramFormValues): string | null {
  if (!values.id.trim()) return 'Informe o código ID do diagrama (ex: EDS-004).';
  if (!values.empresa.trim()) return 'Informe o nome da Empresa / Cliente.';
  if (!values.nomeProjeto.trim()) return 'Informe o Nome do Projeto.';
  if (!values.circuito.trim()) return 'Informe a descrição do Circuito.';
  if (!values.data.trim()) return 'Informe a Data no formato DD/MM/AAAA.';
  if (!values.folhas.trim()) return 'Informe o número de Folhas.';
  if (!values.rev.trim()) return 'Informe a Revisão (ex: 00).';

  if (values.pdfUrl && values.pdfUrl.trim()) {
    const safe = sanitizeExternalUrl(values.pdfUrl);
    if (!safe) {
      return 'O link externo deve começar com https:// ou http://.';
    }
  }
  return null;
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function readXmlAttr(tag: string, attrName: string): string {
  const regex = new RegExp(`\\b${attrName}\\s*=\\s*["']([^"']*)["']`, 'i');
  const match = tag.match(regex);
  return match ? decodeXmlEntities(match[1]) : '';
}

function normalizeDateToBr(raw: string): string {
  const clean = raw.trim();
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(clean)) return clean;
  const isoMatch = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  const ymdSlash = clean.match(/^(\d{4})\/(\d{2})\/(\d{2})/);
  if (ymdSlash) return `${ymdSlash[3]}/${ymdSlash[2]}/${ymdSlash[1]}`;
  return '';
}

/**
 * Pure offline parser for QElectroTech (.qet) XML project files.
 */
export function parseQetXml(xmlContent: string, fileName?: string): ExtractedDiagramData {
  const projectTagMatch = xmlContent.match(/<project\b[^>]*>/i);
  const projectTitle = projectTagMatch ? readXmlAttr(projectTagMatch[0], 'title') : '';

  const diagramTags = xmlContent.match(/<diagram\b[^>]*>/gi) ?? [];
  const folhas = String(Math.max(1, diagramTags.length));

  const firstDiagramTag = diagramTags[0] ?? '';
  const diagramTitle = readXmlAttr(firstDiagramTag, 'title');
  const diagramDate = readXmlAttr(firstDiagramTag, 'date');
  const diagramFolio = readXmlAttr(firstDiagramTag, 'folio');
  const diagramIndexRev = readXmlAttr(firstDiagramTag, 'indexrev');
  const diagramPlant = readXmlAttr(firstDiagramTag, 'plant');
  const diagramLocmach = readXmlAttr(firstDiagramTag, 'locmach');

  // Extract QElectroTech <property name="...">value</property> entries
  const props: Record<string, string> = {};
  const propRegex = /<property\b[^>]*name\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/property>/gi;
  let propMatch: RegExpExecArray | null = propRegex.exec(xmlContent);
  while (propMatch !== null) {
    const key = normalizeText(propMatch[1]);
    const val = decodeXmlEntities(propMatch[2]);
    if (key && val && !props[key]) {
      props[key] = val;
    }
    propMatch = propRegex.exec(xmlContent);
  }

  const empresa =
    props['empresa'] ||
    props['cliente'] ||
    props['client'] ||
    props['company'] ||
    diagramPlant ||
    '';

  const fallbackName = fileName ? fileName.replace(/\.qet$/i, '').replace(/[_-]+/g, ' ').trim() : '';

  const nomeProjeto =
    props['projeto'] ||
    props['nome do projeto'] ||
    props['project'] ||
    projectTitle ||
    diagramLocmach ||
    fallbackName;

  const circuito =
    props['circuito'] ||
    props['circuit'] ||
    diagramTitle ||
    diagramFolio ||
    '';

  const rawDate = props['data'] || props['date'] || diagramDate || '';
  const data = normalizeDateToBr(rawDate) || getTodayBrDate();

  const rev = (props['rev'] || props['revisao'] || diagramIndexRev || '00').trim() || '00';

  return {
    empresa,
    nomeProjeto,
    circuito,
    data,
    folhas,
    rev,
  };
}

export function buildExportPackage(diagrams: TechnicalDiagram[]): ExportPackage {
  return {
    app: 'central-tecnica-seu-edson',
    version: 1,
    exportedAt: new Date().toISOString(),
    total: diagrams.length,
    diagrams,
  };
}

export function parseAndMergeImportPackage(
  rawJson: string,
  existingDiagrams: TechnicalDiagram[]
): {merged: TechnicalDiagram[]; importedCount: number; updatedCount: number} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Arquivo JSON inválido ou corrompido.');
  }

  let incomingList: unknown[] = [];
  if (Array.isArray(parsed)) {
    incomingList = parsed;
  } else if (
    parsed &&
    typeof parsed === 'object' &&
    Array.isArray((parsed as {diagrams?: unknown[]}).diagrams)
  ) {
    incomingList = (parsed as {diagrams: unknown[]}).diagrams;
  } else {
    throw new Error('Formato de pacote de atualização não reconhecido.');
  }

  if (incomingList.length === 0) {
    throw new Error('O pacote de atualização não contém nenhum diagrama.');
  }

  const map = new Map<string, TechnicalDiagram>();
  for (const item of existingDiagrams) {
    map.set(item.id.toUpperCase(), item);
  }

  let importedCount = 0;
  let updatedCount = 0;

  for (const entry of incomingList) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim().toUpperCase() : '';
    const empresa = typeof obj.empresa === 'string' ? obj.empresa.trim() : '';
    const nomeProjeto = typeof obj.nomeProjeto === 'string' ? obj.nomeProjeto.trim() : '';
    const circuito = typeof obj.circuito === 'string' ? obj.circuito.trim() : '';
    if (!id || !empresa || !nomeProjeto) continue;

    const cleanDiagram: TechnicalDiagram = {
      id,
      empresa,
      nomeProjeto,
      circuito: circuito || 'DIAGRAMA ELÉTRICO',
      data: typeof obj.data === 'string' && obj.data.trim() ? obj.data.trim() : getTodayBrDate(),
      folhas: typeof obj.folhas === 'string' && obj.folhas.trim() ? obj.folhas.trim() : '1',
      rev: typeof obj.rev === 'string' && obj.rev.trim() ? obj.rev.trim() : '00',
      respTec: FIXED_RESP_TEC,
      pdfBase64:
        typeof obj.pdfBase64 === 'string' && obj.pdfBase64.length > 0 ? obj.pdfBase64 : undefined,
      pdfFileName:
        typeof obj.pdfFileName === 'string' && obj.pdfFileName.trim()
          ? obj.pdfFileName.trim()
          : undefined,
      pdfUrl:
        typeof obj.pdfUrl === 'string' && obj.pdfUrl.trim()
          ? sanitizeExternalUrl(obj.pdfUrl) || undefined
          : undefined,
      updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : Date.now(),
    };

    if (map.has(id)) {
      updatedCount += 1;
    } else {
      importedCount += 1;
    }
    map.set(id, cleanDiagram);
  }

  if (importedCount === 0 && updatedCount === 0) {
    throw new Error('Nenhum diagrama válido foi encontrado no arquivo.');
  }

  const merged = Array.from(map.values()).sort((a, b) => a.id.localeCompare(b.id, 'pt-BR', {numeric: true}));
  return {merged, importedCount, updatedCount};
}

export function formatBase64SizeKb(base64?: string): string {
  if (!base64) return '';
  const clean = base64.includes(',') ? base64.slice(base64.indexOf(',') + 1) : base64;
  const bytes = Math.floor((clean.length * 3) / 4);
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
