import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExportPackage,
  extractGoogleDriveFileId,
  filterDiagrams,
  getGoogleDriveDownloadUrl,
  getNextDiagramId,
  matchesDiagramSearch,
  parseAndMergeImportPackage,
  parseQetXml,
  sanitizeExternalUrl,
  validateDiagramForm,
} from './diagrams';
import {generateTechnicalSchematicPdfBase64} from './pdfGenerator';
import {
  joinPdfChunks,
  sanitizeDiagramIdForFirestore,
  splitPdfBase64IntoChunks,
} from './pdfChunks';
import {
  extractBearerToken,
  issueStatelessSessionToken,
  verifyPasscode,
  verifyStatelessSessionToken,
} from '../../api/_lib/auth.ts';
import type {TechnicalDiagram} from '../types/diagram';

const SAMPLE_DIAGRAMS: TechnicalDiagram[] = [
  {
    id: 'EDS-001',
    empresa: 'Metalúrgica Silva',
    nomeProjeto: 'PAINEL QGBT-01',
    circuito: 'COMANDO E FORÇA 380V',
    data: '14/03/2025',
    folhas: '3',
    rev: '00',
    respTec: 'Edson',
  },
  {
    id: 'EDS-002',
    empresa: 'Frigorífico Alvorada',
    nomeProjeto: 'QUADRO COMPRESSORES QCM-04',
    circuito: 'PARTIDA SOFT-STARTER 440V',
    data: '22/04/2025',
    folhas: '5',
    rev: '01',
    respTec: 'Edson',
  },
  {
    id: 'EDS-010',
    empresa: 'Usina Bandeirantes',
    nomeProjeto: 'CCM CALDEIRA',
    circuito: 'INVERSORES 440V',
    data: '01/06/2025',
    folhas: '4',
    rev: '00',
    respTec: 'Edson',
  },
];

test('universal search matches numeric shorthand 1, 01, 001 to EDS-001', () => {
  assert.equal(matchesDiagramSearch(SAMPLE_DIAGRAMS[0], '1'), true);
  assert.equal(matchesDiagramSearch(SAMPLE_DIAGRAMS[0], '01'), true);
  assert.equal(matchesDiagramSearch(SAMPLE_DIAGRAMS[0], '001'), true);
  assert.equal(matchesDiagramSearch(SAMPLE_DIAGRAMS[0], 'EDS-001'), true);
  assert.equal(matchesDiagramSearch(SAMPLE_DIAGRAMS[0], 'eds-001'), true);
  assert.equal(matchesDiagramSearch(SAMPLE_DIAGRAMS[1], '1'), false);
});

test('universal search matches accents-insensitively by company, project, circuit, and date', () => {
  assert.equal(matchesDiagramSearch(SAMPLE_DIAGRAMS[0], 'metalurgica'), true);
  assert.equal(matchesDiagramSearch(SAMPLE_DIAGRAMS[0], 'forca 380v'), true);
  assert.equal(matchesDiagramSearch(SAMPLE_DIAGRAMS[1], 'soft-starter'), true);
  assert.equal(matchesDiagramSearch(SAMPLE_DIAGRAMS[1], '22/04/2025'), true);
});

test('filterDiagrams combines company, month/year date, and query filters', () => {
  const byCompany = filterDiagrams(SAMPLE_DIAGRAMS, {
    query: '',
    empresa: 'Frigorífico Alvorada',
    dateFilter: 'ALL',
  });
  assert.equal(byCompany.length, 1);
  assert.equal(byCompany[0].id, 'EDS-002');

  const byMonth = filterDiagrams(SAMPLE_DIAGRAMS, {
    query: '',
    empresa: 'ALL',
    dateFilter: '03/2025',
  });
  assert.equal(byMonth.length, 1);
  assert.equal(byMonth[0].id, 'EDS-001');
});

test('getNextDiagramId returns next sequential EDS code', () => {
  assert.equal(getNextDiagramId([]), 'EDS-001');
  assert.equal(getNextDiagramId(SAMPLE_DIAGRAMS.slice(0, 2)), 'EDS-003');
  assert.equal(getNextDiagramId(SAMPLE_DIAGRAMS), 'EDS-011');
});

test('Google Drive link conversion and URL safety validation', () => {
  const shareLink = 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view?usp=sharing';
  assert.equal(extractGoogleDriveFileId(shareLink), '1AbCdEfGhIjKlMnOpQrStUvWxYz');
  assert.equal(
    getGoogleDriveDownloadUrl(shareLink),
    'https://drive.google.com/uc?export=download&id=1AbCdEfGhIjKlMnOpQrStUvWxYz'
  );

  const openLink = 'https://drive.google.com/open?id=XYZ987654321';
  assert.equal(
    getGoogleDriveDownloadUrl(openLink),
    'https://drive.google.com/uc?export=download&id=XYZ987654321'
  );

  // Blocks unsafe schemes
  assert.equal(sanitizeExternalUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeExternalUrl('data:text/html,<script>alert(1)</script>'), '');
});

test('parseQetXml extracts title block metadata and counts diagram sheets', () => {
  const sampleQet = `
    <project title="PAINEL BOMBAS PBP-05" version="0.90">
      <properties>
        <property name="empresa">Usina Santa Rita</property>
        <property name="rev">02</property>
      </properties>
      <diagram title="FORCA E PARTIDA DIRETA 380V" date="2025-05-19" indexrev="02" />
      <diagram title="COMANDO 24VCC" date="2025-05-19" indexrev="02" />
      <diagram title="LISTA DE BORNES" date="2025-05-19" indexrev="02" />
    </project>
  `;
  const parsed = parseQetXml(sampleQet, 'pbp05.qet');
  assert.equal(parsed.empresa, 'Usina Santa Rita');
  assert.equal(parsed.nomeProjeto, 'PAINEL BOMBAS PBP-05');
  assert.equal(parsed.circuito, 'FORCA E PARTIDA DIRETA 380V');
  assert.equal(parsed.data, '19/05/2025');
  assert.equal(parsed.folhas, '3');
  assert.equal(parsed.rev, '02');
});

test('export and import package roundtrip merges new and updated diagrams cleanly', () => {
  const pkg = buildExportPackage([
    SAMPLE_DIAGRAMS[0],
    {
      id: 'EDS-004',
      empresa: 'Siderúrgica Norte',
      nomeProjeto: 'QDF-09',
      circuito: 'ILUMINAÇÃO INDUSTRIAL',
      data: '10/06/2025',
      folhas: '2',
      rev: '00',
      respTec: 'Edson',
    },
  ]);

  const {merged, importedCount, updatedCount} = parseAndMergeImportPackage(
    JSON.stringify(pkg),
    SAMPLE_DIAGRAMS.slice(0, 2)
  );
  assert.equal(updatedCount, 1);
  assert.equal(importedCount, 1);
  assert.equal(merged.length, 3);
  assert.ok(merged.some((d) => d.id === 'EDS-004'));
});

test('validateDiagramForm catches missing required fields and unsafe URLs', () => {
  assert.ok(
    validateDiagramForm({
      id: '',
      empresa: 'Teste',
      nomeProjeto: 'Painel',
      circuito: '380V',
      data: '01/01/2025',
      folhas: '1',
      rev: '00',
    })
  );

  assert.ok(
    validateDiagramForm({
      id: 'EDS-005',
      empresa: 'Teste',
      nomeProjeto: 'Painel',
      circuito: '380V',
      data: '01/01/2025',
      folhas: '1',
      rev: '00',
      pdfUrl: 'javascript:alert(1)',
    })
  );

  assert.equal(
    validateDiagramForm({
      id: 'EDS-005',
      empresa: 'Teste',
      nomeProjeto: 'Painel',
      circuito: '380V',
      data: '01/01/2025',
      folhas: '1',
      rev: '00',
      pdfUrl: 'https://drive.google.com/file/d/abc123/view',
    }),
    null
  );
});

test('generateTechnicalSchematicPdfBase64 produces valid multi-page PDF-1.4 binary', () => {
  const b64 = generateTechnicalSchematicPdfBase64(SAMPLE_DIAGRAMS[0]);
  const decoded = Buffer.from(b64, 'base64').toString('latin1');
  assert.ok(decoded.startsWith('%PDF-1.4'));
  assert.ok(decoded.includes('/Count 3'));
  assert.ok(decoded.includes('EDS-001'));
  assert.ok(decoded.includes('Metalurgica Silva'));
  assert.ok(decoded.endsWith('%%EOF'));
});

test('splitPdfBase64IntoChunks and joinPdfChunks roundtrip cleanly and enforce chunk limit', () => {
  const sample = 'A'.repeat(1200) + 'B'.repeat(1200) + 'C'.repeat(500);
  const withPrefix = `data:application/pdf;base64,${sample}`;
  const chunks = splitPdfBase64IntoChunks(withPrefix, 1000);
  assert.equal(chunks.length, 3);

  // Test out-of-order reassembly by chunkIndex
  const unordered = [
    {chunkIndex: 2, data: chunks[2]},
    {chunkIndex: 0, data: chunks[0]},
    {chunkIndex: 1, data: chunks[1]},
  ];
  assert.equal(joinPdfChunks(unordered), sample);

  // Exceeding max chunks throws a friendly Portuguese error
  assert.throws(() => splitPdfBase64IntoChunks('X'.repeat(350), 10), /limite/i);
});

test('sanitizeDiagramIdForFirestore normalizes IDs safely for Firestore document keys', () => {
  assert.equal(sanitizeDiagramIdForFirestore(' eds-001 '), 'EDS-001');
  assert.equal(sanitizeDiagramIdForFirestore('EDS/002..#test'), 'EDS-002-TEST');
  assert.ok(sanitizeDiagramIdForFirestore('A'.repeat(64)).length <= 32);
  assert.match(sanitizeDiagramIdForFirestore(''), /^EDS-\d{4}$/);
});

test('stateless serverless auth verifies passcode and rejects tampered or expired tokens', () => {
  assert.equal(verifyPasscode('edson123'), true);
  assert.equal(verifyPasscode('wrong-pass'), false);

  const now = 1_700_000_000_000;
  const token = issueStatelessSessionToken(now);
  assert.equal(verifyStatelessSessionToken(token, now + 1_000), true);
  assert.equal(verifyStatelessSessionToken(token, now + 13 * 60 * 60 * 1000), false);
  assert.equal(verifyStatelessSessionToken(`${token.slice(0, -1)}x`, now + 1_000), false);
  assert.equal(extractBearerToken(`Bearer ${token}`), token);
  assert.equal(extractBearerToken('Basic abc'), null);
});

