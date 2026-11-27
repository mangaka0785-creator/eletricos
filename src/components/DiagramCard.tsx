import React from 'react';
import {Check, Cloud, Download, ExternalLink, FileText, HardDrive} from 'lucide-react';
import type {TechnicalDiagram} from '../types/diagram';
import {formatBase64SizeKb, sanitizeExternalUrl} from '../utils/diagrams';

interface DiagramCardProps {
  diagram: TechnicalDiagram;
  onOpenPdf: (diagram: TechnicalDiagram) => void;
  onDownloadPdf: (diagram: TechnicalDiagram) => void;
}

export const DiagramCard: React.FC<DiagramCardProps> = ({
  diagram,
  onOpenPdf,
  onDownloadPdf,
}) => {
  const hasOfflinePdf = Boolean(diagram.pdfBase64);
  const hasCloudPdf = Boolean(diagram.hasCloudPdf);
  const safeExternalUrl = sanitizeExternalUrl(diagram.pdfUrl);
  const hasAnyFile = hasOfflinePdf || hasCloudPdf || Boolean(safeExternalUrl);
  const offlineSize = formatBase64SizeKb(diagram.pdfBase64);

  return (
    <article
      data-testid={`diagram-card-${diagram.id}`}
      className="electric-card group flex flex-col overflow-hidden rounded-xl"
    >
      {/* Top luminous hairline highlight */}
      <div
        aria-hidden="true"
        className="h-px w-full bg-gradient-to-r from-transparent via-white/35 to-transparent transition-opacity group-hover:via-white/75"
      />

      {/* Technical Stamp Header Strip (Carimbo Técnico) */}
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/12 bg-white/[0.03] px-5 py-3.5">
        <span className="font-mono-tabular electric-text-glow text-2xl font-bold tracking-tight text-white sm:text-3xl">
          {diagram.id}
        </span>

        <div className="flex flex-wrap items-center gap-2.5 text-sm text-neutral-300">
          <span className="font-mono-tabular font-medium text-neutral-200">{diagram.data}</span>
          <span aria-hidden="true" className="text-neutral-600">
            ·
          </span>
          {hasOfflinePdf ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-white">
              <Check className="h-4 w-4 shrink-0 text-white" aria-hidden="true" />
              <span>Offline</span>
              {offlineSize && (
                <span className="font-mono-tabular text-xs text-neutral-400">({offlineSize})</span>
              )}
            </span>
          ) : hasCloudPdf ? (
            <span className="inline-flex items-center gap-1.5 text-neutral-300">
              <Cloud className="h-4 w-4 shrink-0 text-neutral-300" aria-hidden="true" />
              <span>Baixando...</span>
            </span>
          ) : safeExternalUrl ? (
            <span className="inline-flex items-center gap-1.5 text-neutral-400">
              <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Link externo</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-neutral-500">
              <HardDrive className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Sem PDF</span>
            </span>
          )}
        </div>
      </div>

      {/* Architectural CAD Title Block Grid */}
      <div className="flex flex-1 flex-col divide-y divide-white/10">
        {/* Empresa / Cliente */}
        <div className="px-5 py-3">
          <div className="text-xs font-medium text-neutral-400">Empresa / Cliente</div>
          <div className="mt-0.5 text-xl font-semibold leading-snug text-white sm:text-2xl">
            {diagram.empresa}
          </div>
        </div>

        {/* Nome do Projeto */}
        <div className="px-5 py-3">
          <div className="text-xs font-medium text-neutral-400">Projeto</div>
          <div className="mt-0.5 font-display text-lg font-semibold leading-snug text-neutral-100 sm:text-xl">
            {diagram.nomeProjeto}
          </div>
        </div>

        {/* Circuito */}
        <div className="px-5 py-3">
          <div className="text-xs font-medium text-neutral-400">Circuito</div>
          <div className="mt-0.5 font-mono-tabular text-sm font-medium leading-relaxed text-neutral-200 sm:text-base">
            {diagram.circuito}
          </div>
        </div>

        {/* Stamp Metadata Row: Resp. Téc | Folhas | REV */}
        <div className="grid grid-cols-3 divide-x divide-white/10 bg-white/[0.02]">
          <div className="px-4 py-2.5">
            <div className="text-xs font-medium text-neutral-400">Resp. Téc.</div>
            <div className="mt-0.5 text-base font-semibold text-white sm:text-lg">
              {diagram.respTec || 'Edson'}
            </div>
          </div>
          <div className="px-4 py-2.5">
            <div className="text-xs font-medium text-neutral-400">Folhas</div>
            <div className="font-mono-tabular mt-0.5 text-base font-semibold text-white sm:text-lg">
              {diagram.folhas}
            </div>
          </div>
          <div className="px-4 py-2.5">
            <div className="text-xs font-medium text-neutral-400">REV</div>
            <div className="font-mono-tabular mt-0.5 text-base font-semibold text-white sm:text-lg">
              {diagram.rev}
            </div>
          </div>
        </div>
      </div>

      {/* High-Contrast Tactile Action Row */}
      <div className="grid grid-cols-1 gap-3 border-t border-white/12 bg-black/40 p-4 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => onOpenPdf(diagram)}
          disabled={!hasAnyFile}
          aria-label={`Abrir Diagrama (PDF) ${diagram.id}`}
          className="electric-btn-primary inline-flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-lg px-4 py-3 text-base font-bold active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-neutral-500 disabled:shadow-none"
        >
          <FileText className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">Abrir Diagrama</span>
        </button>

        <button
          type="button"
          onClick={() => onDownloadPdf(diagram)}
          disabled={!hasAnyFile}
          aria-label={`Baixar PDF no Celular ${diagram.id}`}
          className="electric-btn-secondary inline-flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-lg px-4 py-3 text-base font-semibold active:scale-[0.99] disabled:cursor-not-allowed disabled:border-white/10 disabled:text-neutral-600 disabled:shadow-none"
        >
          <Download className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">Baixar PDF</span>
        </button>
      </div>
    </article>
  );
};
