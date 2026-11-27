import {useEffect, useMemo, useRef, useState} from 'react';
import {onAuthStateChanged, signInWithPopup, signOut, type User} from 'firebase/auth';
import {Calendar, Lock, RotateCcw, Search, X} from 'lucide-react';
import {AdminPasswordModal} from './components/AdminPasswordModal';
import {DiagramCard} from './components/DiagramCard';
import {DraftsmanPanel, type SaveOutcome} from './components/DraftsmanPanel';
import {Header} from './components/Header';
import {PdfViewerModal} from './components/PdfViewerModal';
import {auth, googleProvider} from './firebase';
import {useOnlineStatus} from './hooks/useOnlineStatus';
import type {TechnicalDiagram} from './types/diagram';
import {
  checkIsCloudAdmin,
  deleteDiagramFromCloud,
  fetchCloudPdfBase64,
  publishDiagramToCloud,
  subscribeCloudDiagrams,
} from './utils/cloudSync';
import {
  filterDiagrams,
  getGoogleDriveDownloadUrl,
  getUniqueCompanies,
  getUniqueMonthYears,
  sanitizeExternalUrl,
} from './utils/diagrams';
import {base64ToPdfBlob} from './utils/pdfGenerator';
import {
  deleteDiagramOffline,
  loadDiagramsWithSeed,
  replaceAllDiagramsOffline,
  saveDiagramOffline,
} from './utils/storage';

export default function App() {
  const isOnline = useOnlineStatus();

  const [diagrams, setDiagrams] = useState<TechnicalDiagram[]>([]);
  const diagramsRef = useRef<TechnicalDiagram[]>([]);
  diagramsRef.current = diagrams;

  const [isLoading, setIsLoading] = useState(true);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCompany, setSelectedCompany] = useState<string>('ALL');
  const [selectedDate, setSelectedDate] = useState<string>('ALL');

  const [activePdfDiagram, setActivePdfDiagram] = useState<TechnicalDiagram | null>(null);
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string>('');

  // Firebase Auth state (only needed inside DraftsmanPanel to publish updates to the cloud)
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [isCloudAdmin, setIsCloudAdmin] = useState(false);
  const [isCloudAuthLoading, setIsCloudAuthLoading] = useState(true);
  const hasReceivedFirstCloudSnap = useRef(false);

  // 1. Instant offline startup from IndexedDB / localStorage
  useEffect(() => {
    let active = true;
    loadDiagramsWithSeed()
      .then((loaded) => {
        if (active) {
          setDiagrams(loaded);
          setIsLoading(false);
        }
      })
      .catch(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // 2. Monitor Firebase Auth state for Draftsman Cloud Admin privileges
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (!user) {
        setIsCloudAdmin(false);
        setIsCloudAuthLoading(false);
        return;
      }
      setIsCloudAuthLoading(true);
      checkIsCloudAdmin(user)
        .then((allowed) => {
          setIsCloudAdmin(allowed);
        })
        .catch(() => {
          setIsCloudAdmin(false);
        })
        .finally(() => {
          setIsCloudAuthLoading(false);
        });
    });
    return () => unsubscribe();
  }, []);

  // 3. Real-time Cloud Sync (Firestore -> Seu Edson's device + automatic offline IndexedDB caching)
  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeCloudDiagrams((cloudItems) => {
      if (!active) return;

      // If the cloud database hasn't been populated yet, keep local offline diagrams intact
      if (cloudItems.length === 0) {
        hasReceivedFirstCloudSnap.current = true;
        return;
      }

      const localMap = new Map(diagramsRef.current.map((d) => [d.id.toUpperCase(), d]));
      const needsPdfFetch: string[] = [];

      const mergedList: TechnicalDiagram[] = cloudItems.map((cloud) => {
        const local = localMap.get(cloud.id.toUpperCase());
        const canReuseLocalPdf =
          Boolean(local?.pdfBase64) &&
          cloud.hasCloudPdf &&
          (local?.pdfVersion === cloud.pdfVersion || cloud.pdfVersion === 0);

        if (cloud.hasCloudPdf && !canReuseLocalPdf) {
          needsPdfFetch.push(cloud.id);
        }

        return {
          id: cloud.id,
          empresa: cloud.empresa,
          nomeProjeto: cloud.nomeProjeto,
          circuito: cloud.circuito,
          data: cloud.data,
          folhas: cloud.folhas,
          rev: cloud.rev,
          respTec: cloud.respTec,
          pdfFileName: cloud.pdfFileName,
          pdfUrl: cloud.pdfUrl,
          hasCloudPdf: cloud.hasCloudPdf,
          pdfChunkCount: cloud.pdfChunkCount,
          pdfVersion: cloud.pdfVersion,
          updatedAt: cloud.updatedAt,
          pdfBase64: canReuseLocalPdf ? local?.pdfBase64 : undefined,
        };
      });

      setDiagrams(mergedList);
      setIsLoading(false);

      if (hasReceivedFirstCloudSnap.current) {
        setToastMessage('Diagramas atualizados automaticamente.');
      }
      hasReceivedFirstCloudSnap.current = true;

      // Persist metadata immediately, then download missing/updated PDFs into IndexedDB offline cache
      void (async () => {
        await replaceAllDiagramsOffline(mergedList);
        if (needsPdfFetch.length === 0 || !active) return;

        setIsSyncingCloud(true);
        const enrichedMap = new Map(mergedList.map((d) => [d.id, {...d}]));

        for (const diagramId of needsPdfFetch) {
          if (!active) break;
          try {
            const pdfBase64 = await fetchCloudPdfBase64(diagramId);
            if (pdfBase64 && enrichedMap.has(diagramId)) {
              const updatedItem = {...enrichedMap.get(diagramId)!, pdfBase64};
              enrichedMap.set(diagramId, updatedItem);
              await saveDiagramOffline(updatedItem);
              if (active) {
                setDiagrams(
                  Array.from(enrichedMap.values()).sort((a, b) =>
                    a.id.localeCompare(b.id, 'pt-BR', {numeric: true})
                  )
                );
              }
            }
          } catch {
            // Keep metadata available even if individual PDF chunk fetch fails offline
          }
        }
        if (active) setIsSyncingCloud(false);
      })();
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(''), 4000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    window.scrollTo({top: 0, behavior: 'instant'});
  }, [isAdminOpen]);

  const companies = useMemo(() => getUniqueCompanies(diagrams), [diagrams]);
  const monthYears = useMemo(() => getUniqueMonthYears(diagrams), [diagrams]);

  const filteredDiagrams = useMemo(
    () =>
      filterDiagrams(diagrams, {
        query: searchQuery,
        empresa: selectedCompany,
        dateFilter: selectedDate,
      }),
    [diagrams, searchQuery, selectedCompany, selectedDate]
  );

  const hasActiveFilters =
    Boolean(searchQuery.trim()) || selectedCompany !== 'ALL' || selectedDate !== 'ALL';

  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedCompany('ALL');
    setSelectedDate('ALL');
  };

  const ensurePdfLoaded = async (diagram: TechnicalDiagram): Promise<TechnicalDiagram> => {
    if (diagram.pdfBase64 || !diagram.hasCloudPdf) {
      return diagram;
    }
    setToastMessage(`Baixando PDF de ${diagram.id} para memória local...`);
    try {
      const pdfBase64 = await fetchCloudPdfBase64(diagram.id);
      if (pdfBase64) {
        const updated = {...diagram, pdfBase64};
        const nextList = await saveDiagramOffline(updated);
        setDiagrams(nextList);
        return updated;
      }
    } catch {
      // Handled gracefully by caller
    }
    return diagram;
  };

  const handleOpenPdf = (diagram: TechnicalDiagram) => {
    void (async () => {
      const ready = await ensurePdfLoaded(diagram);
      if (ready.pdfBase64) {
        setActivePdfDiagram(ready);
        return;
      }
      const safeUrl = sanitizeExternalUrl(ready.pdfUrl);
      if (safeUrl) {
        setActivePdfDiagram(ready);
        return;
      }
      setToastMessage(`O diagrama ${ready.id} ainda não possui PDF anexado.`);
    })();
  };

  const handleDownloadPdf = (diagram: TechnicalDiagram) => {
    void (async () => {
      const ready = await ensurePdfLoaded(diagram);
      const downloadFileName = `${ready.id.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;

      if (ready.pdfBase64) {
        const blob = base64ToPdfBlob(ready.pdfBase64);
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = downloadFileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        setToastMessage(`Download iniciado: ${downloadFileName}`);
        return;
      }

      const downloadUrl = ready.pdfUrl ? getGoogleDriveDownloadUrl(ready.pdfUrl) : '';
      if (downloadUrl) {
        const link = document.createElement('a');
        link.href = downloadUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.download = downloadFileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setToastMessage(`Baixando ${downloadFileName} do link externo...`);
        return;
      }

      setToastMessage(`O diagrama ${ready.id} não possui arquivo para baixar.`);
    })();
  };

  const handleSignInGoogle = async () => {
    await signInWithPopup(auth, googleProvider);
  };

  const handleSignOutGoogle = async () => {
    await signOut(auth);
  };

  const handlePushAllToCloud = async (): Promise<{count: number; error?: string}> => {
    if (!firebaseUser || !isCloudAdmin) {
      return {count: 0, error: 'Conecte-se com a conta Google autorizada primeiro.'};
    }
    if (!isOnline) {
      return {count: 0, error: 'Sem conexão com a internet no momento.'};
    }

    setIsSyncingCloud(true);
    try {
      let syncedCount = 0;
      const updatedList: TechnicalDiagram[] = [];
      for (const item of diagramsRef.current) {
        const synced = await publishDiagramToCloud(item, firebaseUser.uid);
        updatedList.push(synced);
        syncedCount += 1;
      }
      const persisted = await replaceAllDiagramsOffline(updatedList);
      setDiagrams(persisted);
      return {count: syncedCount};
    } catch (err) {
      return {
        count: 0,
        error:
          err instanceof Error
            ? 'Falha ao enviar para a nuvem. Verifique sua conexão e permissões.'
            : 'Erro ao sincronizar com a nuvem.',
      };
    } finally {
      setIsSyncingCloud(false);
    }
  };

  const handleSaveDiagram = async (diagram: TechnicalDiagram): Promise<SaveOutcome> => {
    const updatedLocal = await saveDiagramOffline(diagram);
    setDiagrams(updatedLocal);

    if (isOnline && firebaseUser && isCloudAdmin) {
      setIsSyncingCloud(true);
      try {
        const syncedDiagram = await publishDiagramToCloud(diagram, firebaseUser.uid);
        const refreshed = await saveDiagramOffline(syncedDiagram);
        setDiagrams(refreshed);
        return {syncedToCloud: true};
      } catch (err) {
        return {
          syncedToCloud: false,
          cloudError:
            err instanceof Error && err.message.includes('excede o limite')
              ? err.message
              : 'Verifique sua internet e tente clicar em "Sincronizar Tudo Agora".',
        };
      } finally {
        setIsSyncingCloud(false);
      }
    }

    return {syncedToCloud: false};
  };

  const handleDeleteDiagram = async (id: string): Promise<SaveOutcome> => {
    const updated = await deleteDiagramOffline(id);
    setDiagrams(updated);

    if (isOnline && firebaseUser && isCloudAdmin) {
      setIsSyncingCloud(true);
      try {
        await deleteDiagramFromCloud(id);
        return {syncedToCloud: true};
      } catch {
        return {syncedToCloud: false, cloudError: 'Não foi possível remover da nuvem agora.'};
      } finally {
        setIsSyncingCloud(false);
      }
    }

    return {syncedToCloud: false};
  };

  const handleReplaceAllDiagrams = async (nextList: TechnicalDiagram[]): Promise<SaveOutcome> => {
    const updated = await replaceAllDiagramsOffline(nextList);
    setDiagrams(updated);

    if (isOnline && firebaseUser && isCloudAdmin) {
      setIsSyncingCloud(true);
      try {
        for (const item of updated) {
          await publishDiagramToCloud(item, firebaseUser.uid);
        }
        return {syncedToCloud: true};
      } catch {
        return {syncedToCloud: false, cloudError: 'Falha parcial ao enviar backup para a nuvem.'};
      } finally {
        setIsSyncingCloud(false);
      }
    }

    return {syncedToCloud: false};
  };

  return (
    <div className="flex min-h-screen flex-col text-white">
      <Header
        isOnline={isOnline}
        isSyncingCloud={isSyncingCloud}
        isAdminOpen={isAdminOpen}
        onExitAdmin={() => setIsAdminOpen(false)}
      />

      <main className="flex-1">
        {isAdminOpen ? (
          <DraftsmanPanel
            diagrams={diagrams}
            isOnline={isOnline}
            adminToken={adminToken}
            cloudUserEmail={firebaseUser?.email ?? null}
            isCloudAdmin={isCloudAdmin}
            isCloudAuthLoading={isCloudAuthLoading}
            onSignInGoogle={handleSignInGoogle}
            onSignOutGoogle={handleSignOutGoogle}
            onPushAllToCloud={handlePushAllToCloud}
            onSaveDiagram={handleSaveDiagram}
            onDeleteDiagram={handleDeleteDiagram}
            onReplaceAllDiagrams={handleReplaceAllDiagrams}
            onClose={() => setIsAdminOpen(false)}
          />
        ) : (
          <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
            {/* Giant Universal Search & Filters Bar */}
            <section
              aria-label="Pesquisa e filtros de diagramas"
              className="electric-surface relative overflow-hidden rounded-xl p-5 sm:p-6"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent"
              />

              <label
                htmlFor="universal-search-input"
                className="block font-display text-xl font-bold tracking-tight text-white sm:text-2xl"
              >
                Buscar Diagrama Elétrico
              </label>
              <p className="mt-1 text-sm text-neutral-400 sm:text-base">
                Pesquise pelo código (<span className="font-mono-tabular text-neutral-200">1</span>{' '}
                ou <span className="font-mono-tabular text-neutral-200">EDS-001</span>), empresa,
                painel, circuito ou data.
              </p>

              <div className="relative mt-3.5">
                <Search
                  className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-neutral-400"
                  aria-hidden="true"
                />
                <input
                  id="universal-search-input"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar nº, empresa, painel ou circuito..."
                  className={`min-h-[56px] w-full rounded-lg border border-white/20 bg-black/75 pl-12 text-base font-medium text-white placeholder:text-neutral-500 transition-all focus:border-white focus:bg-black focus:shadow-[0_0_28px_-6px_rgba(255,255,255,0.34)] focus:outline-none sm:text-lg ${
                    searchQuery ? 'pr-14' : 'pr-4'
                  }`}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Limpar busca"
                    className="absolute right-2 top-1/2 inline-flex min-h-[44px] min-w-[44px] -translate-y-1/2 items-center justify-center rounded-lg text-neutral-400 hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-5 w-5" />
                  </button>
                )}
              </div>

              {/* Quick Filters: Empresa Buttons + Date Filter */}
              <div className="mt-5 flex flex-col gap-4 border-t border-white/10 pt-4 lg:flex-row lg:items-end lg:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-neutral-400">Empresa / Cliente</div>
                  <div
                    role="group"
                    aria-label="Filtro rápido por empresa"
                    className="mt-2 flex flex-wrap gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedCompany('ALL')}
                      aria-pressed={selectedCompany === 'ALL'}
                      className={`min-h-[46px] rounded-lg px-4 py-2 text-sm font-semibold transition-all whitespace-nowrap sm:text-base ${
                        selectedCompany === 'ALL'
                          ? 'electric-btn-primary font-bold'
                          : 'electric-btn-secondary text-neutral-200'
                      }`}
                    >
                      Todas ({diagrams.length})
                    </button>

                    {companies.map((company) => {
                      const isActive = selectedCompany === company;
                      return (
                        <button
                          key={company}
                          type="button"
                          onClick={() => setSelectedCompany(isActive ? 'ALL' : company)}
                          aria-pressed={isActive}
                          className={`min-h-[46px] rounded-lg px-4 py-2 text-sm font-semibold transition-all whitespace-nowrap sm:text-base ${
                            isActive
                              ? 'electric-btn-primary font-bold'
                              : 'electric-btn-secondary text-neutral-200'
                          }`}
                        >
                          {company}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Date / Month Filter */}
                <div className="w-full shrink-0 lg:w-64">
                  <label
                    htmlFor="date-filter-select"
                    className="flex items-center gap-1.5 text-xs font-semibold text-neutral-400"
                  >
                    <Calendar className="h-3.5 w-3.5 text-neutral-400" aria-hidden="true" />
                    <span>Data (Mês/Ano)</span>
                  </label>
                  <select
                    id="date-filter-select"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="font-mono-tabular mt-2 min-h-[46px] w-full rounded-lg border border-white/20 bg-black/80 px-4 text-sm font-semibold text-white transition-all focus:border-white focus:shadow-[0_0_20px_-6px_rgba(255,255,255,0.3)] focus:outline-none sm:text-base"
                  >
                    <option value="ALL" className="bg-[#0B0B0C] text-white">
                      Todas as datas
                    </option>
                    {monthYears.map((my) => (
                      <option key={my} value={my} className="bg-[#0B0B0C] text-white">
                        {my}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </section>

            {/* Results Counter Row */}
            <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
              <p
                className="font-mono-tabular text-sm font-medium text-neutral-300 sm:text-base"
                data-testid="results-count"
              >
                {isLoading
                  ? 'Carregando diagramas...'
                  : `${filteredDiagrams.length} ${
                      filteredDiagrams.length === 1
                        ? 'diagrama encontrado'
                        : 'diagramas encontrados'
                    }`}
              </p>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="electric-btn-secondary inline-flex min-h-[44px] items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Limpar Filtros</span>
                </button>
              )}
            </div>

            {/* Diagram Cards Grid */}
            {isLoading ? (
              <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-2">
                {[1, 2].map((n) => (
                  <div
                    key={n}
                    className="h-80 animate-pulse rounded-xl border border-white/10 bg-white/[0.03]"
                  />
                ))}
              </div>
            ) : filteredDiagrams.length === 0 ? (
              <div className="electric-surface mt-6 rounded-xl px-6 py-12 text-center">
                <p className="font-display text-2xl font-bold text-white">
                  Nenhum diagrama encontrado
                </p>
                <p className="mt-2 text-base text-neutral-400">
                  Nenhum projeto corresponde aos filtros atuais. Limpe a busca para visualizar todo
                  o acervo.
                </p>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="electric-btn-primary mt-6 inline-flex min-h-[50px] items-center justify-center gap-2 rounded-lg px-6 py-3 text-base font-bold"
                >
                  <RotateCcw className="h-5 w-5" aria-hidden="true" />
                  <span>Mostrar Todos</span>
                </button>
              </div>
            ) : (
              <div
                data-testid="diagrams-grid"
                className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-2"
              >
                {filteredDiagrams.map((diagram) => (
                  <DiagramCard
                    key={diagram.id}
                    diagram={diagram}
                    onOpenPdf={handleOpenPdf}
                    onDownloadPdf={handleDownloadPdf}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Toast feedback */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-40 max-w-sm rounded-lg border border-white/35 bg-[#0A0A0C]/95 px-5 py-3.5 text-sm font-semibold text-white shadow-[0_0_32px_-6px_rgba(255,255,255,0.3)] backdrop-blur-md sm:text-base"
        >
          {toastMessage}
        </div>
      )}

      {/* Quiet Footer with Discreet Draftsman Padlock Button */}
      <footer className="mt-12 border-t border-white/12 bg-[#050505]/90">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-6">
          <p className="text-sm font-medium text-neutral-500">
            Central Técnica · Acervo de Diagramas Elétricos
          </p>

          {!isAdminOpen && (
            <button
              type="button"
              onClick={() => setIsPasswordModalOpen(true)}
              aria-label="Abrir Painel do Desenhista"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-transparent px-3.5 py-2 text-sm font-medium text-neutral-400 transition-colors hover:border-white/15 hover:bg-white/[0.04] hover:text-white"
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
              <span>Painel do Desenhista</span>
            </button>
          )}
        </div>
      </footer>

      {/* In-App Offline PDF Viewer Modal */}
      <PdfViewerModal
        diagram={activePdfDiagram}
        onClose={() => setActivePdfDiagram(null)}
        onDownload={handleDownloadPdf}
      />

      {/* Draftsman Password Gate Modal */}
      <AdminPasswordModal
        isOpen={isPasswordModalOpen}
        isOnline={isOnline}
        onClose={() => setIsPasswordModalOpen(false)}
        onAuthenticated={(token) => {
          setAdminToken(token);
          setIsPasswordModalOpen(false);
          setIsAdminOpen(true);
        }}
      />
    </div>
  );
}
