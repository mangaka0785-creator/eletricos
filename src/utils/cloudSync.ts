import type {User} from 'firebase/auth';
import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {OperationType, SUPER_ADMIN_EMAIL, db, handleFirestoreError} from '../firebase';
import type {TechnicalDiagram} from '../types/diagram';
import {FIXED_RESP_TEC, sanitizeExternalUrl} from './diagrams';
import {
  BLUEPRINT_LIMITS,
  joinPdfChunks,
  sanitizeDiagramIdForFirestore,
  splitPdfBase64IntoChunks,
} from './pdfChunks';

export {
  BLUEPRINT_LIMITS,
  joinPdfChunks,
  sanitizeDiagramIdForFirestore,
  splitPdfBase64IntoChunks,
};

export async function checkIsCloudAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (user.email === SUPER_ADMIN_EMAIL) return true;
  const adminPath = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch (error) {
    // Non-admins querying non-existent admin doc may get permission-denied; treat cleanly as false
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      return false;
    }
    handleFirestoreError(error, OperationType.GET, adminPath);
  }
}

export interface CloudDiagramMeta {
  id: string;
  empresa: string;
  nomeProjeto: string;
  circuito: string;
  data: string;
  folhas: string;
  rev: string;
  respTec: string;
  pdfFileName?: string;
  pdfUrl?: string;
  hasCloudPdf: boolean;
  pdfChunkCount: number;
  pdfVersion: number;
  updatedAt: number;
}

function toMillis(ts: unknown): number {
  if (ts instanceof Timestamp) return ts.toMillis();
  if (typeof ts === 'number') return ts;
  return Date.now();
}

export function subscribeCloudDiagrams(
  onData: (items: CloudDiagramMeta[]) => void,
  onSyncError?: (message: string) => void
): () => void {
  const path = 'diagrams';
  const q = query(collection(db, path), where('isPublic', '==', true));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: CloudDiagramMeta[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: typeof d.id === 'string' ? d.id : docSnap.id,
          empresa: typeof d.empresa === 'string' ? d.empresa : '',
          nomeProjeto: typeof d.nomeProjeto === 'string' ? d.nomeProjeto : '',
          circuito: typeof d.circuito === 'string' ? d.circuito : '',
          data: typeof d.data === 'string' ? d.data : '',
          folhas: typeof d.folhas === 'string' ? d.folhas : '1',
          rev: typeof d.rev === 'string' ? d.rev : '00',
          respTec: typeof d.respTec === 'string' ? d.respTec : FIXED_RESP_TEC,
          pdfFileName: typeof d.pdfFileName === 'string' && d.pdfFileName ? d.pdfFileName : undefined,
          pdfUrl: typeof d.pdfUrl === 'string' && d.pdfUrl ? d.pdfUrl : undefined,
          hasCloudPdf: Boolean(d.hasCloudPdf),
          pdfChunkCount: typeof d.pdfChunkCount === 'number' ? d.pdfChunkCount : 0,
          pdfVersion: typeof d.pdfVersion === 'number' ? d.pdfVersion : 0,
          updatedAt: toMillis(d.updatedAt),
        };
      });
      items.sort((a, b) => a.id.localeCompare(b.id, 'pt-BR', {numeric: true}));
      onData(items);
    },
    (error) => {
      if (onSyncError) {
        onSyncError(error.message);
      }
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Error already logged with full FirestoreErrorInfo context; keep app usable offline
      }
    }
  );
}

export async function fetchCloudPdfBase64(diagramId: string): Promise<string | undefined> {
  const safeId = sanitizeDiagramIdForFirestore(diagramId);
  const path = `diagrams/${safeId}/pdfChunks`;
  try {
    const q = query(collection(db, 'diagrams', safeId, 'pdfChunks'), where('isPublic', '==', true));
    const snap = await getDocs(q);
    if (snap.empty) return undefined;
    const chunks = snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          chunkIndex: typeof d.chunkIndex === 'number' ? d.chunkIndex : Number(docSnap.id) || 0,
          data: typeof d.data === 'string' ? d.data : '',
        };
      })
      .filter((c) => c.data.length > 0);
    if (chunks.length === 0) return undefined;
    return joinPdfChunks(chunks);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function publishDiagramToCloud(
  diagram: TechnicalDiagram,
  userUid: string
): Promise<TechnicalDiagram> {
  const safeId = sanitizeDiagramIdForFirestore(diagram.id);
  const docPath = `diagrams/${safeId}`;
  const docRef = doc(db, 'diagrams', safeId);

  try {
    const existingSnap = await getDoc(docRef);
    const exists = existingSnap.exists();
    const existingData = exists ? existingSnap.data() : null;

    const chunks = splitPdfBase64IntoChunks(diagram.pdfBase64);
    const hasCloudPdf = chunks.length > 0;
    const prevVersion =
      existingData && typeof existingData.pdfVersion === 'number' ? existingData.pdfVersion : 0;
    const nextPdfVersion = hasCloudPdf ? prevVersion + 1 : 0;
    const prevChunkCount =
      existingData && typeof existingData.pdfChunkCount === 'number'
        ? existingData.pdfChunkCount
        : 0;

    const safeUrl = diagram.pdfUrl ? sanitizeExternalUrl(diagram.pdfUrl).slice(0, BLUEPRINT_LIMITS.pdfUrlMax) : '';
    const safeFileName = diagram.pdfFileName
      ? diagram.pdfFileName.trim().slice(0, BLUEPRINT_LIMITS.pdfFileNameMax)
      : '';

    const payload: Record<string, unknown> = {
      id: safeId,
      empresa: diagram.empresa.trim().slice(0, BLUEPRINT_LIMITS.empresaMax),
      nomeProjeto: diagram.nomeProjeto.trim().slice(0, BLUEPRINT_LIMITS.nomeProjetoMax),
      circuito: diagram.circuito.trim().slice(0, BLUEPRINT_LIMITS.circuitoMax),
      data: diagram.data.trim().slice(0, BLUEPRINT_LIMITS.dataMax),
      folhas: diagram.folhas.trim().slice(0, BLUEPRINT_LIMITS.folhasMax),
      rev: (diagram.rev.trim() || '00').slice(0, BLUEPRINT_LIMITS.revMax),
      respTec: FIXED_RESP_TEC.slice(0, BLUEPRINT_LIMITS.respTecMax),
      hasCloudPdf,
      pdfChunkCount: chunks.length,
      pdfVersion: nextPdfVersion,
      isPublic: true,
      createdBy:
        exists && typeof existingData?.createdBy === 'string' ? existingData.createdBy : userUid,
      createdAt: exists && existingData?.createdAt ? existingData.createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (safeFileName) {
      payload.pdfFileName = safeFileName;
    }
    if (safeUrl) {
      payload.pdfUrl = safeUrl;
    }

    const batch = writeBatch(db);
    if (exists) {
      batch.set(docRef, payload);
    } else {
      batch.set(docRef, payload);
    }

    // Write each PDF chunk atomically in the same batch (rules enforce existsAfter on parent)
    for (let i = 0; i < chunks.length; i++) {
      const chunkRef = doc(db, 'diagrams', safeId, 'pdfChunks', `chunk-${i}`);
      const existingChunkSnap = exists ? await getDoc(chunkRef) : null;
      const chunkExists = Boolean(existingChunkSnap?.exists());
      const existingChunkData = chunkExists ? existingChunkSnap?.data() : null;

      batch.set(chunkRef, {
        diagramId: safeId,
        chunkIndex: i,
        data: chunks[i],
        isPublic: true,
        createdBy:
          chunkExists && typeof existingChunkData?.createdBy === 'string'
            ? existingChunkData.createdBy
            : userUid,
        createdAt:
          chunkExists && existingChunkData?.createdAt
            ? existingChunkData.createdAt
            : serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // Delete any leftover old chunks if the updated PDF is smaller or removed
    for (let i = chunks.length; i < prevChunkCount; i++) {
      const staleChunkRef = doc(db, 'diagrams', safeId, 'pdfChunks', `chunk-${i}`);
      batch.delete(staleChunkRef);
    }

    await batch.commit();

    return {
      ...diagram,
      id: safeId,
      hasCloudPdf,
      pdfChunkCount: chunks.length,
      pdfVersion: nextPdfVersion,
      updatedAt: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deleteDiagramFromCloud(diagramId: string): Promise<void> {
  const safeId = sanitizeDiagramIdForFirestore(diagramId);
  const docPath = `diagrams/${safeId}`;
  try {
    const chunksQuery = query(
      collection(db, 'diagrams', safeId, 'pdfChunks'),
      where('isPublic', '==', true)
    );
    const chunksSnap = await getDocs(chunksQuery);

    const batch = writeBatch(db);
    for (const chunkDoc of chunksSnap.docs) {
      batch.delete(chunkDoc.ref);
    }
    batch.delete(doc(db, 'diagrams', safeId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
