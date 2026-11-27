import React, {useEffect, useRef, useState} from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Cloud,
  CloudOff,
  CloudUpload,
  Download,
  FileUp,
  Link2,
  Loader2,
  LogOut,
  Pencil,
  PlusCircle,
  Save,
  Share2,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import {SUPER_ADMIN_EMAIL} from '../firebase';
import type {DiagramFormValues, ExtractedDiagramData, TechnicalDiagram} from '../types/diagram';
import {
  FIXED_RESP_TEC,
  buildExportPackage,
  extractGoogleDriveFileId,
  formatBase64SizeKb,
  getNextDiagramId,
  getTodayBrDate,
  getUniqueCompanies,
  parseAndMergeImportPackage,
  parseQetXml,
  sanitizeExternalUrl,
  validateDiagramForm,
} from '../utils/diagrams';

export interface SaveOutcome {
  syncedToCloud: boolean;
  cloudError?: string;
}

interface DraftsmanPanelProps {
  diagrams: TechnicalDiagram[];
  isOnline: boolean;
  adminToken: string | null;
  cloudUserEmail: string | null;
  isCloudAdmin: boolean;
  isCloudAuthLoading: boolean;
  onSignInGoogle: () => Promise<void>;
  onSignOutGoogle: () => Promise<void>;
  onPushAllToCloud: () => Promise<{count: number; error?: string}>;
  onSaveDiagram: (diagram: TechnicalDiagram) => Promise<SaveOutcome>;
  onDeleteDiagram: (id: string) => Promise<SaveOutcome>;
  onReplaceAllDiagrams: (diagrams: TechnicalDiagram[]) => Promise<SaveOutcome>;
  onClose: () => void;
}

function createEmptyForm(diagrams: TechnicalDiagram[]): DiagramFormValues {
  return {
    id: getNextDiagramId(diagrams),
    empresa: '',
    nomeProjeto: '',
    circuito: '',
    data: getTodayBrDate(),
    folhas: '1',
    rev: '00',
    pdfBase64: undefined,
    pdfFileName: undefined,
    pdfUrl: '',
  };
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const clean = result.includes(',') ? result.slice(result.indexOf(',') + 1) : result;
      resolve(clean);
    };
    reader.onerror = () => reject(new Error('Falha ao ler arquivo selecionado.'));
    reader.readAsDataURL(file);
  });
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Falha ao ler arquivo de texto.'));
    reader.readAsText(file);
  });
}

const INPUT_CLASS =
  'mt-1.5 min-h-[50px] w-full rounded-lg border border-white/20 bg-black/75 px-4 text-base font-medium text-white placeholder:text-neutral-500 transition-all focus:border-white focus:bg-black focus:shadow-[0_0_22px_-6px_rgba(255,255,255,0.32)] focus:outline-none';

export const DraftsmanPanel: React.FC<DraftsmanPanelProps> = ({
  diagrams,
  isOnline,
  adminToken,
  cloudUserEmail,
  isCloudAdmin,
  isCloudAuthLoading,
  onSignInGoogle,
  onSignOutGoogle,
  onPushAllToCloud,
  onSaveDiagram,
  onDeleteDiagram,
  onReplaceAllDiagrams,
  onClose,
}) => {
  const [form, setForm] = useState<DiagramFormValues>(() => createEmptyForm(diagrams));
  const [editingOriginalId, setEditingOriginalId] = useState<string | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [extractMessage, setExtractMessage] = useState<{
    type: 'success' | 'warning' | 'info';
    text: string;
  } | null>(null);
  const [formError, setFormError] = useState('');
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isPushingAll, setIsPushingAll] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const autoFileInputRef = useRef<HTMLInputElement | null>(null);
  const manualPdfInputRef = useRef<HTMLInputElement | null>(null);
  const importJsonInputRef = useRef<HTMLInputElement | null>(null);
  const formSectionRef = useRef<HTMLFormElement | null>(null);

  const companies = getUniqueCompanies(diagrams);
  const driveIdDetected = form.pdfUrl ? extractGoogleDriveFileId(form.pdfUrl) : null;

  useEffect(() => {
    if (!editingOriginalId) {
      setForm((prev) => {
        const alreadyExists = diagrams.some(
          (d) => d.id.toUpperCase() === prev.id.trim().toUpperCase()
        );
        if (alreadyExists || !prev.id.trim()) {
          return {...prev, id: getNextDiagramId(diagrams)};
        }
        return prev;
      });
    }
  }, [diagrams, editingOriginalId]);

  const applyExtractedData = (extracted: Partial<ExtractedDiagramData>) => {
    setForm((prev) => ({
      ...prev,
      empresa: extracted.empresa || prev.empresa,
      nomeProjeto: extracted.nomeProjeto || prev.nomeProjeto,
      circuito: extracted.circuito || prev.circuito,
      data: extracted.data || prev.data || getTodayBrDate(),
      folhas: extracted.folhas || prev.folhas || '1',
      rev: extracted.rev || prev.rev || '00',
    }));
  };

  const handleGoogleConnect = async () => {
    setStatusBanner(null);
    setIsSigningIn(true);
    try {
      await onSignInGoogle();
    } catch {
      setStatusBanner({
        type: 'error',
        text: 'Não foi possível concluir o login Google. Verifique se o navegador permitiu a janela de autenticação.',
      });
    } finally {
      setIsSigningIn(false);
    }
  };

  const handlePushAllClick = async () => {
    setStatusBanner(null);
    setIsPushingAll(true);
    try {
      const result = await onPushAllToCloud();
      if (result.error) {
        setStatusBanner({type: 'error', text: result.error});
      } else {
        setStatusBanner({
          type: 'success',
          text: `${result.count} diagrama(s) sincronizados na nuvem. Todos os aparelhos conectados receberão a atualização automaticamente.`,
        });
      }
    } finally {
      setIsPushingAll(false);
    }
  };

  const handleAutoFileProcess = async (file: File) => {
    setExtractMessage(null);
    setFormError('');

    const lowerName = file.name.toLowerCase();
    const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');
    const isQet = lowerName.endsWith('.qet') || lowerName.endsWith('.xml');

    if (!isPdf && !isQet) {
      setExtractMessage({
        type: 'warning',
        text: 'Selecione um arquivo .PDF ou projeto QElectroTech (.QET).',
      });
      return;
    }

    if (file.size > 12 * 1024 * 1024) {
      setExtractMessage({
        type: 'warning',
        text: 'Para envio direto pela nuvem, use PDFs de até 12 MB (ou informe um link do Google Drive abaixo).',
      });
      return;
    }

    try {
      if (isPdf) {
        const base64 = await readFileAsBase64(file);
        setForm((prev) => ({
          ...prev,
          pdfBase64: base64,
          pdfFileName: file.name,
        }));

        if (!isOnline || !adminToken) {
          setExtractMessage({
            type: 'warning',
            text: 'PDF anexado para uso offline. Sem conexão no momento para leitura automática — preencha os campos do carimbo abaixo.',
          });
          return;
        }

        setIsExtracting(true);
        try {
          const res = await fetch('/api/extract-diagram', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${adminToken}`,
            },
            body: JSON.stringify({
              fileBase64: base64,
              mimeType: 'application/pdf',
              fileName: file.name,
            }),
          });

          if (res.status === 413) {
            setExtractMessage({
              type: 'warning',
              text: 'PDF anexado com sucesso para envio na nuvem e uso offline. Por ser grande (>3 MB), preencha os campos do carimbo manualmente abaixo.',
            });
            return;
          }

          const data = (await res.json().catch(() => ({}))) as Partial<ExtractedDiagramData> & {
            error?: string;
          };

          if (!res.ok) {
            setExtractMessage({
              type: 'warning',
              text:
                data.error ||
                'Não foi possível ler o carimbo automaticamente agora. O PDF continua anexado para preenchimento manual.',
            });
            return;
          }

          applyExtractedData(data);
          setExtractMessage({
            type: 'success',
            text: `Carimbo extraído e "${file.name}" anexado. Revise os campos abaixo antes de salvar.`,
          });
        } catch {
          setExtractMessage({
            type: 'warning',
            text: 'Sem resposta do leitor de carimbo, mas o PDF continua anexado. Preencha os campos abaixo.',
          });
        } finally {
          setIsExtracting(false);
        }
      } else if (isQet) {
        const xmlText = await readFileAsText(file);
        const localExtracted = parseQetXml(xmlText, file.name);
        applyExtractedData(localExtracted);

        if (isOnline && adminToken && (!localExtracted.empresa || !localExtracted.circuito)) {
          setIsExtracting(true);
          try {
            const res = await fetch('/api/extract-diagram', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${adminToken}`,
              },
              body: JSON.stringify({
                qetXml: xmlText,
                fileName: file.name,
              }),
            });
            if (res.ok) {
              const extracted = (await res.json()) as Partial<ExtractedDiagramData>;
              applyExtractedData(extracted);
            }
          } catch {
            // Keep local QET extraction silently
          } finally {
            setIsExtracting(false);
          }
        }

        setExtractMessage({
          type: 'success',
          text: `Projeto QElectroTech "${file.name}" lido (${localExtracted.folhas} ${
            Number(localExtracted.folhas) === 1 ? 'folha' : 'folhas'
          }). Anexe também o PDF exportado abaixo para abertura offline.`,
        });
      }
    } catch {
      setExtractMessage({
        type: 'warning',
        text: 'Não foi possível ler o arquivo selecionado. Tente novamente ou preencha manualmente.',
      });
    }
  };

  const handleManualPdfAttach = async (file: File) => {
    setFormError('');
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setFormError('Anexe um arquivo no formato .PDF.');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setFormError('Arquivo PDF maior que 12 MB. Use um arquivo menor ou informe o link do Google Drive.');
      return;
    }
    try {
      const base64 = await readFileAsBase64(file);
      setForm((prev) => ({
        ...prev,
        pdfBase64: base64,
        pdfFileName: file.name,
      }));
    } catch {
      setFormError('Erro ao carregar o arquivo PDF.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setStatusBanner(null);

    const validationError = validateDiagramForm(form);
    if (validationError) {
      setFormError(validationError);
      return;
    }

    const cleanId = form.id.trim().toUpperCase();
    const cleanUrl = form.pdfUrl?.trim() ? sanitizeExternalUrl(form.pdfUrl) : undefined;

    setIsSaving(true);
    try {
      if (editingOriginalId && editingOriginalId !== cleanId) {
        await onDeleteDiagram(editingOriginalId);
      }

      const diagramToSave: TechnicalDiagram = {
        id: cleanId,
        empresa: form.empresa.trim(),
        nomeProjeto: form.nomeProjeto.trim(),
        circuito: form.circuito.trim(),
        data: form.data.trim(),
        folhas: form.folhas.trim(),
        rev: form.rev.trim() || '00',
        respTec: FIXED_RESP_TEC,
        pdfBase64: form.pdfBase64,
        pdfFileName: form.pdfFileName,
        pdfUrl: cleanUrl || undefined,
        updatedAt: Date.now(),
      };

      const outcome = await onSaveDiagram(diagramToSave);

      const wasEditing = Boolean(editingOriginalId);
      setEditingOriginalId(null);
      setExtractMessage(null);
      setForm({
        ...createEmptyForm([...diagrams.filter((d) => d.id !== cleanId), diagramToSave]),
      });

      if (outcome.syncedToCloud) {
        setStatusBanner({
          type: 'success',
          text: wasEditing
            ? `Diagrama ${cleanId} atualizado e sincronizado na nuvem.`
            : `Diagrama ${cleanId} salvo e sincronizado na nuvem.`,
        });
      } else if (outcome.cloudError) {
        setStatusBanner({
          type: 'error',
          text: `Salvo localmente, mas houve falha na nuvem: ${outcome.cloudError}`,
        });
      } else {
        setStatusBanner({
          type: 'success',
          text: wasEditing
            ? `Diagrama ${cleanId} atualizado localmente. Conecte sua conta Google acima para sincronizar.`
            : `Diagrama ${cleanId} salvo localmente. Conecte sua conta Google acima para sincronizar.`,
        });
      }
    } catch {
      setFormError('Erro ao salvar o diagrama na memória do aparelho.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleStartEdit = (diagram: TechnicalDiagram) => {
    setEditingOriginalId(diagram.id);
    setFormError('');
    setExtractMessage(null);
    setStatusBanner(null);
    setForm({
      id: diagram.id,
      empresa: diagram.empresa,
      nomeProjeto: diagram.nomeProjeto,
      circuito: diagram.circuito,
      data: diagram.data,
      folhas: diagram.folhas,
      rev: diagram.rev,
      pdfBase64: diagram.pdfBase64,
      pdfFileName: diagram.pdfFileName,
      pdfUrl: diagram.pdfUrl ?? '',
    });
    formSectionRef.current?.scrollIntoView({behavior: 'smooth', block: 'start'});
  };

  const handleCancelEdit = () => {
    setEditingOriginalId(null);
    setFormError('');
    setExtractMessage(null);
    setForm(createEmptyForm(diagrams));
  };

  const handleConfirmDelete = async (id: string) => {
    const outcome = await onDeleteDiagram(id);
    setConfirmDeleteId(null);
    if (editingOriginalId === id) {
      setEditingOriginalId(null);
      setForm(createEmptyForm(diagrams.filter((d) => d.id !== id)));
    }
    setStatusBanner({
      type: 'success',
      text: outcome.syncedToCloud
        ? `Diagrama ${id} removido deste aparelho e da nuvem.`
        : `Diagrama ${id} removido da memória local.`,
    });
  };

  const handleExportPackage = async () => {
    setStatusBanner(null);
    const pkg = buildExportPackage(diagrams);
    const jsonString = JSON.stringify(pkg, null, 2);
    const todayIso = new Date().toISOString().slice(0, 10);
    const fileName = `central-tecnica-backup-${todayIso}.json`;
    const blob = new Blob([jsonString], {type: 'application/json'});

    const file = new File([blob], fileName, {type: 'application/json'});
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({files: [file]})
    ) {
      try {
        await navigator.share({
          title: 'Backup · Central Técnica',
          text: `Pacote com ${diagrams.length} diagramas elétricos e PDFs.`,
          files: [file],
        });
        setStatusBanner({
          type: 'success',
          text: `Pacote com ${diagrams.length} diagramas compartilhado.`,
        });
        return;
      } catch {
        // User canceled share sheet; fall through to download
      }
    }

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    setStatusBanner({
      type: 'success',
      text: `Backup "${fileName}" exportado com ${diagrams.length} diagramas.`,
    });
  };

  const handleImportPackage = async (file: File) => {
    setStatusBanner(null);
    try {
      const content = await readFileAsText(file);
      const {merged, importedCount, updatedCount} = parseAndMergeImportPackage(content, diagrams);
      const outcome = await onReplaceAllDiagrams(merged);
      setStatusBanner({
        type: 'success',
        text: outcome.syncedToCloud
          ? `Importação concluída e enviada para a nuvem: ${importedCount} novo(s) e ${updatedCount} atualizado(s).`
          : `Importação local concluída: ${importedCount} novo(s) e ${updatedCount} atualizado(s). Total: ${merged.length} diagramas.`,
      });
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao importar arquivo de backup.',
      });
    }
  };

  return (
    <section className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      {/* Top Panel Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/12 pb-5">
        <div>
          <h2 className="font-display electric-text-glow text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Painel do Desenhista
          </h2>
          <p className="mt-1 text-base text-neutral-400">
            Cadastre, edite e sincronize diagramas elétricos para consulta em campo.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="electric-btn-secondary inline-flex min-h-[48px] items-center justify-center rounded-lg px-5 py-2.5 text-sm font-semibold whitespace-nowrap sm:text-base"
        >
          Voltar aos Diagramas
        </button>
      </div>

      {/* CLOUD SYNC CARD */}
      <div
        data-testid="cloud-sync-card"
        className={`relative overflow-hidden rounded-xl border p-5 sm:p-6 ${
          isCloudAdmin
            ? 'border-white/35 bg-white/[0.06] shadow-[0_0_32px_-10px_rgba(255,255,255,0.22)]'
            : 'electric-surface border-white/20'
        }`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/50 to-transparent"
        />

        {isCloudAuthLoading ? (
          <div className="flex items-center gap-3 text-base font-medium text-neutral-200">
            <Loader2 className="h-5 w-5 animate-spin text-white" aria-hidden="true" />
            <span>Verificando conexão com a nuvem...</span>
          </div>
        ) : isCloudAdmin ? (
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5 font-display text-xl font-bold text-white">
                <Cloud className="h-5 w-5 shrink-0 text-white" aria-hidden="true" />
                <span>Sincronização em Nuvem Ativa</span>
              </div>
              <p className="text-sm leading-relaxed text-neutral-300 sm:text-base">
                Conectado como <strong className="text-white">{cloudUserEmail}</strong>. Alterações
                salvas aqui são distribuídas automaticamente para todos os aparelhos.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                disabled={!isOnline || isPushingAll || diagrams.length === 0}
                onClick={() => {
                  void handlePushAllClick();
                }}
                className="electric-btn-primary inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-bold disabled:opacity-45 whitespace-nowrap"
              >
                {isPushingAll ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <CloudUpload className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{isPushingAll ? 'Sincronizando...' : 'Sincronizar Tudo Agora'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  void onSignOutGoogle();
                }}
                className="electric-btn-secondary inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold whitespace-nowrap"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Desconectar</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2.5 font-display text-xl font-bold text-white">
                <CloudOff className="h-5 w-5 shrink-0 text-neutral-300" aria-hidden="true" />
                <span>Sincronização Automática em Nuvem</span>
              </div>
              {cloudUserEmail ? (
                <p className="text-sm text-neutral-300 sm:text-base">
                  A conta <strong className="text-white">{cloudUserEmail}</strong> não possui
                  permissão de publicação. Entre com a conta autorizada (
                  <strong className="text-white">{SUPER_ADMIN_EMAIL}</strong>).
                </p>
              ) : (
                <p className="text-sm leading-relaxed text-neutral-300 sm:text-base">
                  Conecte sua conta Google uma única vez para que cada diagrama salvo chegue
                  automaticamente aos celulares em campo (sem exigir login na consulta).
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                disabled={!isOnline || isSigningIn}
                onClick={() => {
                  void handleGoogleConnect();
                }}
                className="electric-btn-primary inline-flex min-h-[50px] items-center justify-center gap-2 rounded-lg px-5 py-3 text-sm font-bold disabled:opacity-45 sm:text-base whitespace-nowrap"
              >
                {isSigningIn ? (
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                ) : (
                  <Cloud className="h-5 w-5" aria-hidden="true" />
                )}
                <span>
                  {isSigningIn
                    ? 'Conectando...'
                    : cloudUserEmail
                      ? 'Trocar Conta Google'
                      : 'Conectar Conta Google'}
                </span>
              </button>

              {cloudUserEmail && (
                <button
                  type="button"
                  onClick={() => {
                    void onSignOutGoogle();
                  }}
                  className="electric-btn-secondary inline-flex min-h-[50px] items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold whitespace-nowrap"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>Sair</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {statusBanner && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-xl border px-5 py-4 text-sm font-semibold sm:text-base ${
            statusBanner.type === 'success'
              ? 'border-white/35 bg-white/[0.08] text-white'
              : 'border-white/50 bg-white/[0.12] text-white'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {statusBanner.type === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-white" />
            ) : (
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-white" />
            )}
            <span>{statusBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            aria-label="Fechar aviso"
            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-neutral-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      )}

      {/* LEITURA AUTOMÁTICA DE CARIMBO */}
      <div className="electric-surface rounded-xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2.5 font-display text-xl font-bold text-white">
            <Zap className="h-5 w-5 text-white" aria-hidden="true" />
            <span>Leitura Automática de Carimbo (.PDF / .QET)</span>
          </h3>
          <span className="text-xs font-medium text-neutral-400">Importação rápida · Opcional</span>
        </div>

        <p className="mt-2 text-sm leading-relaxed text-neutral-400 sm:text-base">
          Arraste ou selecione um arquivo <strong className="text-neutral-200">.PDF</strong> ou{' '}
          <strong className="text-neutral-200">.QET</strong>. O PDF é anexado para uso offline e os
          campos do carimbo técnico são preenchidos automaticamente abaixo.
        </p>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) void handleAutoFileProcess(dropped);
          }}
          className={`mt-4 flex flex-col items-center justify-center rounded-lg border border-dashed px-6 py-8 text-center transition-all ${
            isDragging
              ? 'border-white bg-white/[0.08] shadow-[0_0_30px_-8px_rgba(255,255,255,0.3)]'
              : 'border-white/25 bg-black/50 hover:border-white/45'
          }`}
        >
          <input
            ref={autoFileInputRef}
            type="file"
            accept=".pdf,.qet,application/pdf"
            className="hidden"
            onChange={(e) => {
              const selected = e.target.files?.[0];
              if (selected) void handleAutoFileProcess(selected);
              e.target.value = '';
            }}
          />

          {isExtracting ? (
            <div className="flex flex-col items-center gap-3 py-2">
              <Loader2 className="h-8 w-8 animate-spin text-white" aria-hidden="true" />
              <p className="text-base font-semibold text-white">
                Lendo carimbo técnico e contagem de folhas...
              </p>
              <p className="text-sm text-neutral-400">
                O arquivo PDF já está anexado com segurança.
              </p>
            </div>
          ) : (
            <>
              <FileUp className="h-9 w-9 text-neutral-300" aria-hidden="true" />
              <p className="mt-3 text-base font-semibold text-white">
                Arraste o arquivo .PDF ou .QET aqui
              </p>
              <button
                type="button"
                onClick={() => autoFileInputRef.current?.click()}
                className="electric-btn-primary mt-4 inline-flex min-h-[50px] items-center justify-center gap-2 rounded-lg px-6 py-3 text-sm font-bold sm:text-base"
              >
                <Upload className="h-5 w-5" aria-hidden="true" />
                <span>Selecionar PDF ou .QET</span>
              </button>
            </>
          )}
        </div>

        {extractMessage && (
          <div
            role="status"
            className="mt-4 rounded-lg border border-white/25 bg-white/[0.06] px-4 py-3 text-sm font-medium text-neutral-100 sm:text-base"
          >
            {extractMessage.text}
          </div>
        )}
      </div>

      {/* CADASTRO MANUAL DO CARIMBO TÉCNICO */}
      <form
        ref={formSectionRef}
        onSubmit={handleSubmit}
        className="electric-surface rounded-xl p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-4">
          <h3 className="flex items-center gap-2.5 font-display text-xl font-bold text-white">
            <PlusCircle className="h-5 w-5 text-white" aria-hidden="true" />
            <span>
              {editingOriginalId
                ? `Editando Diagrama ${editingOriginalId}`
                : 'Dados do Carimbo Técnico'}
            </span>
          </h3>
          <span className="text-xs font-medium text-neutral-400">Preenchimento manual</span>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {/* ID */}
          <div>
            <label htmlFor="field-id" className="block text-sm font-semibold text-neutral-200">
              ID do Diagrama *
            </label>
            <input
              id="field-id"
              type="text"
              maxLength={32}
              value={form.id}
              onChange={(e) => setForm((prev) => ({...prev, id: e.target.value}))}
              placeholder="EDS-004"
              className={`${INPUT_CLASS} font-mono-tabular text-lg font-bold uppercase`}
            />
          </div>

          {/* Empresa */}
          <div className="sm:col-span-2">
            <label htmlFor="field-empresa" className="block text-sm font-semibold text-neutral-200">
              Empresa / Cliente *
            </label>
            <input
              id="field-empresa"
              type="text"
              maxLength={120}
              list="existing-companies-list"
              value={form.empresa}
              onChange={(e) => setForm((prev) => ({...prev, empresa: e.target.value}))}
              placeholder="Ex: Metalúrgica Silva"
              className={INPUT_CLASS}
            />
            <datalist id="existing-companies-list">
              {companies.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>

          {/* Nome do Projeto */}
          <div className="sm:col-span-2 lg:col-span-2">
            <label htmlFor="field-projeto" className="block text-sm font-semibold text-neutral-200">
              Nome do Projeto *
            </label>
            <input
              id="field-projeto"
              type="text"
              maxLength={160}
              value={form.nomeProjeto}
              onChange={(e) => setForm((prev) => ({...prev, nomeProjeto: e.target.value}))}
              placeholder="Ex: PAINEL QGBT-01"
              className={INPUT_CLASS}
            />
          </div>

          {/* Data */}
          <div>
            <label htmlFor="field-data" className="block text-sm font-semibold text-neutral-200">
              Data (DD/MM/AAAA) *
            </label>
            <input
              id="field-data"
              type="text"
              maxLength={20}
              value={form.data}
              onChange={(e) => setForm((prev) => ({...prev, data: e.target.value}))}
              placeholder="DD/MM/AAAA"
              className={`${INPUT_CLASS} font-mono-tabular`}
            />
          </div>

          {/* Circuito */}
          <div className="sm:col-span-2 lg:col-span-3">
            <label htmlFor="field-circuito" className="block text-sm font-semibold text-neutral-200">
              Circuito *
            </label>
            <input
              id="field-circuito"
              type="text"
              maxLength={200}
              value={form.circuito}
              onChange={(e) => setForm((prev) => ({...prev, circuito: e.target.value}))}
              placeholder="Ex: COMANDO E FORÇA 380V"
              className={INPUT_CLASS}
            />
          </div>

          {/* Folhas */}
          <div>
            <label htmlFor="field-folhas" className="block text-sm font-semibold text-neutral-200">
              Nº de Folhas *
            </label>
            <input
              id="field-folhas"
              type="text"
              inputMode="numeric"
              maxLength={10}
              value={form.folhas}
              onChange={(e) => setForm((prev) => ({...prev, folhas: e.target.value}))}
              placeholder="3"
              className={`${INPUT_CLASS} font-mono-tabular font-bold`}
            />
          </div>

          {/* REV */}
          <div>
            <label htmlFor="field-rev" className="block text-sm font-semibold text-neutral-200">
              REV (Revisão) *
            </label>
            <input
              id="field-rev"
              type="text"
              maxLength={10}
              value={form.rev}
              onChange={(e) => setForm((prev) => ({...prev, rev: e.target.value}))}
              placeholder="00"
              className={`${INPUT_CLASS} font-mono-tabular font-bold`}
            />
          </div>

          {/* Resp. Téc. */}
          <div>
            <label htmlFor="field-resp" className="block text-sm font-semibold text-neutral-200">
              Resp. Téc.
            </label>
            <input
              id="field-resp"
              type="text"
              value={FIXED_RESP_TEC}
              readOnly
              className="mt-1.5 min-h-[50px] w-full rounded-lg border border-white/10 bg-white/[0.04] px-4 text-base font-semibold text-neutral-300"
            />
          </div>
        </div>

        {/* Anexo PDF Offline OU Link do Google Drive */}
        <div className="mt-6 grid grid-cols-1 gap-5 border-t border-white/10 pt-6 lg:grid-cols-2">
          <div className="rounded-lg border border-white/12 bg-black/45 p-4">
            <div className="text-sm font-semibold text-white">
              Anexo PDF (Sincronizado e Salvo Offline)
            </div>
            <p className="mt-1 text-sm text-neutral-400">
              Enviado pela nuvem e mantido na memória do celular para abrir sem sinal.
            </p>
            <input
              ref={manualPdfInputRef}
              type="file"
              accept=".pdf,application/pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleManualPdfAttach(file);
                e.target.value = '';
              }}
            />

            {form.pdfBase64 ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/30 bg-white/[0.07] px-3.5 py-2.5 text-sm font-medium text-white">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Check className="h-4 w-4 shrink-0 text-white" aria-hidden="true" />
                  <span className="truncate">
                    {form.pdfFileName || `${form.id || 'diagrama'}.pdf`} (
                    {formatBase64SizeKb(form.pdfBase64)})
                  </span>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => manualPdfInputRef.current?.click()}
                    className="electric-btn-secondary min-h-[36px] rounded-md px-3 py-1 text-xs font-semibold"
                  >
                    Trocar
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({...prev, pdfBase64: undefined, pdfFileName: undefined}))
                    }
                    className="min-h-[36px] rounded-md border border-white/20 bg-transparent px-3 py-1 text-xs font-semibold text-neutral-300 hover:border-white/50 hover:text-white"
                  >
                    Remover
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => manualPdfInputRef.current?.click()}
                className="electric-btn-secondary mt-3 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold"
              >
                <FileUp className="h-5 w-5" aria-hidden="true" />
                <span>Anexar PDF do Dispositivo</span>
              </button>
            )}
          </div>

          <div className="rounded-lg border border-white/12 bg-black/45 p-4">
            <label
              htmlFor="field-pdf-url"
              className="flex items-center gap-1.5 text-sm font-semibold text-white"
            >
              <Link2 className="h-4 w-4 text-neutral-300" aria-hidden="true" />
              <span>Link Externo / Google Drive (Opcional)</span>
            </label>
            <p className="mt-1 text-sm text-neutral-400">
              Opcional para arquivos acima de 12 MB. Links do Drive geram download direto.
            </p>
            <input
              id="field-pdf-url"
              type="url"
              maxLength={500}
              value={form.pdfUrl ?? ''}
              onChange={(e) => setForm((prev) => ({...prev, pdfUrl: e.target.value}))}
              placeholder="https://drive.google.com/file/d/..."
              className="mt-3 min-h-[48px] w-full rounded-lg border border-white/20 bg-black/75 px-3.5 text-sm font-medium text-white placeholder:text-neutral-500 focus:border-white focus:outline-none"
            />
            {driveIdDetected && (
              <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-neutral-200">
                <Check className="h-3.5 w-3.5 text-white" aria-hidden="true" />
                <span>Link do Google Drive reconhecido ({driveIdDetected.slice(0, 14)}...)</span>
              </p>
            )}
          </div>
        </div>

        {formError && (
          <div
            role="alert"
            className="mt-5 rounded-lg border border-white/45 bg-white/[0.1] px-4 py-3 text-sm font-semibold text-white sm:text-base"
          >
            {formError}
          </div>
        )}

        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <button
            type="submit"
            disabled={isSaving}
            className="electric-btn-primary inline-flex min-h-[54px] flex-1 items-center justify-center gap-2 rounded-lg px-6 py-3 text-base font-bold disabled:opacity-50 sm:text-lg"
          >
            <Save className="h-5 w-5" aria-hidden="true" />
            <span>
              {isSaving
                ? isCloudAdmin
                  ? 'Salvando e sincronizando...'
                  : 'Salvando...'
                : editingOriginalId
                  ? 'Atualizar Diagrama'
                  : 'Salvar Diagrama'}
            </span>
          </button>

          {editingOriginalId && (
            <button
              type="button"
              onClick={handleCancelEdit}
              className="electric-btn-secondary min-h-[54px] rounded-lg px-6 py-3 text-base font-semibold"
            >
              Cancelar Edição
            </button>
          )}
        </div>
      </form>

      {/* BACKUP MANUAL OPCIONAL (JSON COM PDFs) */}
      <div className="electric-surface rounded-xl p-5 sm:p-6">
        <h3 className="font-display text-xl font-bold text-white">
          Backup em Arquivo (Opcional · JSON)
        </h3>
        <p className="mt-1 text-sm text-neutral-400 sm:text-base">
          Exporte ou importe uma cópia completa dos diagramas e PDFs em arquivo único.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => {
              void handleExportPackage();
            }}
            className="electric-btn-secondary inline-flex min-h-[52px] items-center justify-center gap-2.5 rounded-lg px-5 py-3 text-center text-sm font-semibold sm:text-base"
          >
            <Share2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>Exportar / Compartilhar Backup</span>
          </button>

          <input
            ref={importJsonInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleImportPackage(file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => importJsonInputRef.current?.click()}
            className="electric-btn-secondary inline-flex min-h-[52px] items-center justify-center gap-2.5 rounded-lg px-5 py-3 text-sm font-semibold sm:text-base"
          >
            <Download className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>Importar Backup</span>
          </button>
        </div>
      </div>

      {/* LISTA DE DIAGRAMAS CADASTRADOS (EDITAR / EXCLUIR) */}
      <div className="electric-surface rounded-xl p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-4">
          <h3 className="font-display text-xl font-bold text-white">
            Diagramas Cadastrados ({diagrams.length})
          </h3>
        </div>

        {diagrams.length === 0 ? (
          <p className="py-8 text-center text-base text-neutral-400">
            Nenhum diagrama cadastrado ainda. Use o formulário acima para adicionar o primeiro.
          </p>
        ) : (
          <ul className="divide-y divide-white/10">
            {diagrams.map((diagram) => (
              <li
                key={diagram.id}
                className="flex flex-col justify-between gap-4 py-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-baseline gap-2.5">
                    <span className="font-mono-tabular electric-text-glow text-lg font-bold text-white">
                      {diagram.id}
                    </span>
                    <span className="text-base font-semibold text-neutral-100">
                      {diagram.empresa}
                    </span>
                    <span className="font-mono-tabular text-sm text-neutral-400">
                      · {diagram.data}
                    </span>
                  </div>
                  <div className="text-sm font-medium text-neutral-300 sm:text-base">
                    {diagram.nomeProjeto} — {diagram.circuito}
                  </div>
                  <div className="text-xs text-neutral-400 sm:text-sm">
                    Folhas:{' '}
                    <span className="font-mono-tabular font-semibold text-neutral-200">
                      {diagram.folhas}
                    </span>{' '}
                    · REV{' '}
                    <span className="font-mono-tabular font-semibold text-neutral-200">
                      {diagram.rev}
                    </span>{' '}
                    ·{' '}
                    {diagram.pdfBase64 ? (
                      <span className="font-medium text-white">PDF offline salvo</span>
                    ) : diagram.hasCloudPdf ? (
                      <span className="text-neutral-300">PDF na nuvem</span>
                    ) : diagram.pdfUrl ? (
                      <span>Link externo</span>
                    ) : (
                      <span>Sem PDF</span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleStartEdit(diagram)}
                    aria-label={`Editar diagrama ${diagram.id}`}
                    className="electric-btn-secondary inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold"
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                    <span>Editar</span>
                  </button>

                  {confirmDeleteId === diagram.id ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          void handleConfirmDelete(diagram.id);
                        }}
                        aria-label={`Confirmar exclusão de ${diagram.id}`}
                        className="electric-btn-primary inline-flex min-h-[46px] items-center justify-center rounded-lg px-4 py-2 text-sm font-bold"
                      >
                        Confirmar Exclusão
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="electric-btn-secondary inline-flex min-h-[46px] items-center justify-center rounded-lg px-3 py-2 text-sm font-semibold"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(diagram.id)}
                      aria-label={`Excluir diagrama ${diagram.id}`}
                      className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg border border-white/15 bg-transparent px-4 py-2 text-sm font-semibold text-neutral-300 transition-colors hover:border-white/50 hover:bg-white/[0.06] hover:text-white"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      <span>Excluir</span>
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
};
