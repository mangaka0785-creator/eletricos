import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type {TechnicalDiagram} from '../types/diagram';
import {extractGoogleDriveFileId, sanitizeExternalUrl} from '../utils/diagrams';
import {base64ToPdfBlob} from '../utils/pdfGenerator';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfViewerModalProps {
  diagram: TechnicalDiagram | null;
  onClose: () => void;
  onDownload: (diagram: TechnicalDiagram) => void;
}

export const PdfViewerModal: React.FC<PdfViewerModalProps> = ({diagram, onClose, onDownload}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [zoom, setZoom] = useState(1.15);
  const [isLoadingPdf, setIsLoadingPdf] = useState(false);
  const [renderError, setRenderError] = useState('');

  const viewerLinks = useMemo(() => {
    if (!diagram) return {blobUrl: '', embedExternalUrl: '', externalHref: ''};

    if (diagram.pdfBase64) {
      const blob = base64ToPdfBlob(diagram.pdfBase64);
      const blobUrl = URL.createObjectURL(blob);
      return {blobUrl, embedExternalUrl: '', externalHref: blobUrl};
    }

    const safeUrl = sanitizeExternalUrl(diagram.pdfUrl);
    if (safeUrl) {
      const driveId = extractGoogleDriveFileId(safeUrl);
      const embedExternalUrl = driveId
        ? `https://drive.google.com/file/d/${driveId}/preview`
        : safeUrl;
      return {blobUrl: '', embedExternalUrl, externalHref: safeUrl};
    }

    return {blobUrl: '', embedExternalUrl: '', externalHref: ''};
  }, [diagram]);

  useEffect(() => {
    return () => {
      if (viewerLinks.blobUrl) {
        URL.revokeObjectURL(viewerLinks.blobUrl);
      }
    };
  }, [viewerLinks]);

  useEffect(() => {
    let cancelled = false;
    let activeTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    let loadedDoc: pdfjsLib.PDFDocumentProxy | null = null;

    if (!diagram?.pdfBase64) {
      setPdfDoc(null);
      setTotalPages(1);
      setCurrentPage(1);
      setRenderError('');
      setIsLoadingPdf(false);
      return;
    }

    setIsLoadingPdf(true);
    setRenderError('');
    setCurrentPage(1);
    setZoom(1.15);

    try {
      const clean = diagram.pdfBase64.includes(',')
        ? diagram.pdfBase64.slice(diagram.pdfBase64.indexOf(',') + 1)
        : diagram.pdfBase64;
      const binary = atob(clean);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }

      activeTask = pdfjsLib.getDocument({data: bytes});
      activeTask.promise
        .then((doc) => {
          if (cancelled) {
            void doc.cleanup();
            return;
          }
          loadedDoc = doc;
          setPdfDoc(doc);
          setTotalPages(doc.numPages);
          setIsLoadingPdf(false);
        })
        .catch(() => {
          if (!cancelled) {
            setRenderError(
              'Não foi possível pré-visualizar este PDF internamente. Use "Baixar PDF" ou "Nova Aba".'
            );
            setIsLoadingPdf(false);
          }
        });
    } catch {
      setRenderError('Arquivo PDF inválido ou corrompido.');
      setIsLoadingPdf(false);
    }

    return () => {
      cancelled = true;
      if (activeTask) {
        void activeTask.destroy();
      }
      if (loadedDoc) {
        void loadedDoc.cleanup();
      }
    };
  }, [diagram]);

  useEffect(() => {
    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;

    if (!pdfDoc || !canvasRef.current) return;

    pdfDoc
      .getPage(currentPage)
      .then((page) => {
        if (cancelled || !canvasRef.current) return;
        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({scale: zoom});
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        renderTask = page.render({
          canvasContext: ctx,
          viewport,
          canvas,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
        });
        return renderTask.promise;
      })
      .catch((err) => {
        if (!cancelled && err?.name !== 'RenderingCancelledException') {
          setRenderError('Erro ao desenhar a folha do diagrama.');
        }
      });

    return () => {
      cancelled = true;
      if (renderTask) {
        renderTask.cancel();
      }
    };
  }, [pdfDoc, currentPage, zoom]);

  useEffect(() => {
    if (!diagram) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [diagram, onClose]);

  if (!diagram) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#050505]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-viewer-title"
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/15 bg-[#08080A] px-4 py-3 text-white sm:px-6">
        <div className="flex items-center gap-3 min-w-0">
          <FileText className="h-6 w-6 shrink-0 text-white" aria-hidden="true" />
          <div className="min-w-0">
            <h2
              id="pdf-viewer-title"
              className="font-display truncate text-lg font-bold text-white sm:text-xl"
            >
              <span className="font-mono-tabular electric-text-glow text-white">{diagram.id}</span>
              <span className="mx-2 text-neutral-600">·</span>
              <span>{diagram.nomeProjeto}</span>
            </h2>
            <p className="truncate text-sm text-neutral-400">
              {diagram.empresa} — {diagram.circuito} ({diagram.folhas}{' '}
              {Number(diagram.folhas) === 1 ? 'folha' : 'folhas'} · REV {diagram.rev})
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onDownload(diagram)}
            className="electric-btn-primary inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-bold sm:text-base whitespace-nowrap"
          >
            <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Baixar PDF</span>
          </button>

          {viewerLinks.externalHref && (
            <a
              href={viewerLinks.externalHref}
              target="_blank"
              rel="noopener noreferrer"
              className="electric-btn-secondary inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold sm:text-base whitespace-nowrap"
            >
              <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Nova Aba</span>
            </a>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar visualizador de PDF"
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/[0.06] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-white/15 sm:text-base whitespace-nowrap"
          >
            <X className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>Fechar</span>
          </button>
        </div>
      </div>

      {/* Offline PDF Page & Zoom Controls */}
      {diagram.pdfBase64 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#0B0B0D] px-4 py-2 text-white sm:px-6">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              aria-label="Folha anterior"
              className="electric-btn-secondary inline-flex min-h-[44px] items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-semibold disabled:opacity-35"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span>Anterior</span>
            </button>
            <span
              data-testid="pdf-page-indicator"
              className="font-mono-tabular px-2 text-sm font-semibold text-white sm:text-base"
            >
              Folha {currentPage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              aria-label="Próxima folha"
              className="electric-btn-secondary inline-flex min-h-[44px] items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-semibold disabled:opacity-35"
            >
              <span>Próxima</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.2).toFixed(2))))}
              aria-label="Diminuir zoom"
              className="electric-btn-secondary inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg"
            >
              <ZoomOut className="h-5 w-5" aria-hidden="true" />
            </button>
            <span className="font-mono-tabular min-w-[54px] text-center text-sm font-semibold text-neutral-200">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.2).toFixed(2))))}
              aria-label="Aumentar zoom"
              className="electric-btn-secondary inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg"
            >
              <ZoomIn className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Main Viewer Canvas / External Preview Surface */}
      <div className="relative flex-1 overflow-auto bg-[#0F0F12] p-3 sm:p-5">
        {diagram.pdfBase64 ? (
          <div className="flex min-h-full flex-col items-center justify-start">
            {isLoadingPdf ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 py-20 text-white">
                <Loader2 className="h-9 w-9 animate-spin text-white" aria-hidden="true" />
                <p className="text-base font-semibold text-neutral-200">
                  Carregando diagrama salvo offline...
                </p>
              </div>
            ) : renderError ? (
              <div className="electric-surface my-auto max-w-md rounded-xl p-6 text-center text-white">
                <p className="text-base font-semibold">{renderError}</p>
                <button
                  type="button"
                  onClick={() => onDownload(diagram)}
                  className="electric-btn-primary mt-4 min-h-[48px] rounded-lg px-6 py-2.5 text-base font-bold"
                >
                  Baixar PDF
                </button>
              </div>
            ) : (
              <div className="overflow-auto rounded-lg bg-white p-1 shadow-[0_0_40px_rgba(255,255,255,0.12)]">
                <canvas
                  ref={canvasRef}
                  data-testid="pdf-canvas"
                  aria-label={`Folha ${currentPage} do diagrama ${diagram.id}`}
                  className="block max-w-none"
                />
              </div>
            )}
          </div>
        ) : viewerLinks.embedExternalUrl ? (
          <div className="flex h-full w-full flex-col overflow-hidden rounded-lg border border-white/15 bg-white">
            <iframe
              src={viewerLinks.embedExternalUrl}
              title={`Diagrama elétrico ${diagram.id} - ${diagram.nomeProjeto}`}
              className="h-full w-full flex-1 border-0"
            />
          </div>
        ) : (
          <div className="flex h-full items-center justify-center p-6 text-center text-white">
            <div className="electric-surface max-w-md rounded-xl p-6">
              <p className="text-lg font-semibold">Nenhum arquivo PDF anexado a este diagrama.</p>
              <button
                type="button"
                onClick={onClose}
                className="electric-btn-primary mt-4 min-h-[48px] rounded-lg px-6 py-2.5 text-base font-bold"
              >
                Voltar
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Metadata Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/12 bg-[#08080A] px-4 py-2.5 text-sm text-neutral-300 sm:px-6">
        <span className="font-medium text-white">
          {diagram.pdfBase64
            ? 'Cópia local carregada · disponível sem rede'
            : 'Visualizando via link externo'}
        </span>
        <span className="font-mono-tabular font-medium text-neutral-400">
          Resp. Téc.: {diagram.respTec || 'Edson'} · {diagram.data}
        </span>
      </div>
    </div>
  );
};
