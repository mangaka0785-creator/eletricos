// Pure blueprint-aligned volumetric bounds (synchronized with firebase-blueprint.json & firestore.rules)
export const BLUEPRINT_LIMITS = {
  idMax: 32,
  empresaMax: 120,
  nomeProjetoMax: 160,
  circuitoMax: 200,
  dataMax: 20,
  folhasMax: 10,
  revMax: 10,
  respTecMax: 60,
  pdfFileNameMax: 180,
  pdfUrlMax: 500,
  pdfChunkSize: 550_000, // Safely below 650,000 rule limit & 1MB Firestore document cap
  maxPdfChunks: 30,
} as const;

export function sanitizeDiagramIdForFirestore(rawId: string): string {
  const cleaned = rawId
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, BLUEPRINT_LIMITS.idMax);
  return cleaned || `EDS-${Date.now().toString().slice(-4)}`;
}

export function splitPdfBase64IntoChunks(
  pdfBase64?: string,
  chunkSize: number = BLUEPRINT_LIMITS.pdfChunkSize
): string[] {
  if (!pdfBase64) return [];
  const clean = pdfBase64.includes(',')
    ? pdfBase64.slice(pdfBase64.indexOf(',') + 1)
    : pdfBase64;
  if (!clean) return [];

  const chunks: string[] = [];
  for (let i = 0; i < clean.length; i += chunkSize) {
    chunks.push(clean.slice(i, i + chunkSize));
  }
  if (chunks.length > BLUEPRINT_LIMITS.maxPdfChunks) {
    throw new Error(
      'Este arquivo PDF excede o limite de sincronização em nuvem (~12 MB). Use um arquivo menor ou cole o link do Google Drive.'
    );
  }
  return chunks;
}

export function joinPdfChunks(chunks: Array<{chunkIndex: number; data: string}>): string {
  return [...chunks]
    .sort((a, b) => a.chunkIndex - b.chunkIndex)
    .map((c) => c.data)
    .join('');
}
