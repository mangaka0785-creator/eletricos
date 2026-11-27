export interface TechnicalDiagram {
  id: string;
  empresa: string;
  nomeProjeto: string;
  circuito: string;
  data: string; // DD/MM/YYYY
  folhas: string;
  rev: string;
  respTec: string; // Fixo: "Edson"
  pdfBase64?: string;
  pdfFileName?: string;
  pdfUrl?: string;
  hasCloudPdf?: boolean;
  pdfChunkCount?: number;
  pdfVersion?: number;
  updatedAt?: number;
}

export interface DiagramFormValues {
  id: string;
  empresa: string;
  nomeProjeto: string;
  circuito: string;
  data: string;
  folhas: string;
  rev: string;
  pdfBase64?: string;
  pdfFileName?: string;
  pdfUrl?: string;
}

export interface ExtractedDiagramData {
  empresa: string;
  nomeProjeto: string;
  circuito: string;
  data: string;
  folhas: string;
  rev: string;
}

export interface DiagramFilterState {
  query: string;
  empresa: string;
  dateFilter: string;
}

export interface ExportPackage {
  app: 'central-tecnica-seu-edson';
  version: 1;
  exportedAt: string;
  total: number;
  diagrams: TechnicalDiagram[];
}
