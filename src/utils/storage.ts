import type {TechnicalDiagram} from '../types/diagram';
import {FIXED_RESP_TEC} from './diagrams';
import {generateTechnicalSchematicPdfBase64} from './pdfGenerator';

const DB_NAME = 'CentralTecnicaEdsonDB';
const DB_VERSION = 1;
const STORE_NAME = 'diagrams';
const LOCAL_META_KEY = 'central_tecnica_edson_meta_v1';
const SEED_FLAG_KEY = 'central_tecnica_edson_seeded_v1';

// Offline verification hash for draftsman local access when device has no internet
const OFFLINE_PASSCODE_SALT = 'central-tecnica-edson::';
const OFFLINE_PASSCODE_HASH = '9f752ad055d9d48acb6b9304b06ba29c52a6f5718e00c2b96153a17958e14bd1';

export function buildSeedDiagrams(): TechnicalDiagram[] {
  const baseSeeds: Omit<TechnicalDiagram, 'pdfBase64' | 'pdfFileName'>[] = [
    {
      id: 'EDS-001',
      empresa: 'Metalúrgica Silva',
      nomeProjeto: 'PAINEL QGBT-01',
      circuito: 'COMANDO E FORÇA 380V',
      data: '14/03/2025',
      folhas: '3',
      rev: '00',
      respTec: FIXED_RESP_TEC,
      updatedAt: 1741953600000,
    },
    {
      id: 'EDS-002',
      empresa: 'Frigorífico Alvorada',
      nomeProjeto: 'QUADRO COMPRESSORES QCM-04',
      circuito: 'PARTIDA SOFT-STARTER 440V',
      data: '22/04/2025',
      folhas: '5',
      rev: '01',
      respTec: FIXED_RESP_TEC,
      updatedAt: 1745323200000,
    },
    {
      id: 'EDS-003',
      empresa: 'Padaria & Moinho Central',
      nomeProjeto: 'PAINEL FORNO ROTATIVO PFR-02',
      circuito: 'CONTROLE PID E SEGURANÇA NR-12',
      data: '08/05/2025',
      folhas: '2',
      rev: '00',
      respTec: FIXED_RESP_TEC,
      updatedAt: 1746705600000,
    },
  ];

  return baseSeeds.map((seed) => ({
    ...seed,
    pdfFileName: `${seed.id}.pdf`,
    pdfBase64: generateTechnicalSchematicPdfBase64(seed),
  }));
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, {keyPath: 'id'});
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Erro ao abrir IndexedDB'));
  });
}

function writeMetadataToLocalStorage(diagrams: TechnicalDiagram[]): void {
  try {
    const compact = diagrams.map(({pdfBase64, ...rest}) => ({
      ...rest,
      hasOfflinePdf: Boolean(pdfBase64),
    }));
    localStorage.setItem(LOCAL_META_KEY, JSON.stringify(compact));
  } catch {
    // Ignore localStorage quota failures gracefully
  }
}

function readMetadataFromLocalStorage(): TechnicalDiagram[] {
  try {
    const raw = localStorage.getItem(LOCAL_META_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as TechnicalDiagram[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function readAllFromIndexedDB(): Promise<TechnicalDiagram[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const list = (req.result as TechnicalDiagram[]) || [];
      list.sort((a, b) => a.id.localeCompare(b.id, 'pt-BR', {numeric: true}));
      resolve(list);
    };
    req.onerror = () => reject(req.error ?? new Error('Erro ao ler diagramas offline'));
  });
}

async function replaceAllInIndexedDB(diagrams: TechnicalDiagram[]): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.clear();
    for (const item of diagrams) {
      store.put(item);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Erro ao salvar diagramas offline'));
  });
}

export async function loadDiagramsWithSeed(): Promise<TechnicalDiagram[]> {
  try {
    const existing = await readAllFromIndexedDB();
    if (existing.length > 0) {
      writeMetadataToLocalStorage(existing);
      return existing;
    }

    const alreadySeeded = localStorage.getItem(SEED_FLAG_KEY) === 'true';
    if (!alreadySeeded) {
      const seeds = buildSeedDiagrams();
      await replaceAllInIndexedDB(seeds);
      localStorage.setItem(SEED_FLAG_KEY, 'true');
      writeMetadataToLocalStorage(seeds);
      return seeds;
    }

    return [];
  } catch {
    // Fallback to localStorage or fresh seeds if IndexedDB is blocked
    const cached = readMetadataFromLocalStorage();
    if (cached.length > 0) return cached;
    const seeds = buildSeedDiagrams();
    writeMetadataToLocalStorage(seeds);
    return seeds;
  }
}

export async function saveDiagramOffline(diagram: TechnicalDiagram): Promise<TechnicalDiagram[]> {
  const normalized: TechnicalDiagram = {
    ...diagram,
    id: diagram.id.trim().toUpperCase(),
    respTec: FIXED_RESP_TEC,
    updatedAt: Date.now(),
  };

  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(normalized);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Erro ao gravar diagrama'));
    });
    const all = await readAllFromIndexedDB();
    writeMetadataToLocalStorage(all);
    return all;
  } catch {
    const cached = readMetadataFromLocalStorage().filter((d) => d.id !== normalized.id);
    const updated = [...cached, normalized].sort((a, b) =>
      a.id.localeCompare(b.id, 'pt-BR', {numeric: true})
    );
    writeMetadataToLocalStorage(updated);
    return updated;
  }
}

export async function deleteDiagramOffline(id: string): Promise<TechnicalDiagram[]> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Erro ao excluir diagrama'));
    });
    const all = await readAllFromIndexedDB();
    writeMetadataToLocalStorage(all);
    return all;
  } catch {
    const remaining = readMetadataFromLocalStorage().filter((d) => d.id !== id);
    writeMetadataToLocalStorage(remaining);
    return remaining;
  }
}

export async function replaceAllDiagramsOffline(
  diagrams: TechnicalDiagram[]
): Promise<TechnicalDiagram[]> {
  const sorted = [...diagrams].sort((a, b) => a.id.localeCompare(b.id, 'pt-BR', {numeric: true}));
  try {
    await replaceAllInIndexedDB(sorted);
  } catch {
    // fallback handled by localStorage mirror
  }
  localStorage.setItem(SEED_FLAG_KEY, 'true');
  writeMetadataToLocalStorage(sorted);
  return sorted;
}

export async function verifyOfflinePasscode(password: string): Promise<boolean> {
  if (!password) return false;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(`${OFFLINE_PASSCODE_SALT}${password}`);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return hex === OFFLINE_PASSCODE_HASH;
  }
  return false;
}
