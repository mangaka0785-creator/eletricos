import type {TechnicalDiagram} from '../types/diagram';

function toPdfAscii(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function buildSchematicPageStream(
  diagram: TechnicalDiagram,
  pageIndex: number,
  totalPages: number
): string {
  const id = toPdfAscii(diagram.id);
  const empresa = toPdfAscii(diagram.empresa);
  const projeto = toPdfAscii(diagram.nomeProjeto);
  const circuito = toPdfAscii(diagram.circuito);
  const data = toPdfAscii(diagram.data);
  const rev = toPdfAscii(diagram.rev);
  const resp = toPdfAscii(diagram.respTec || 'Edson');
  const folhaLabel = `${pageIndex + 1} / ${totalPages}`;

  // Landscape A4: 842 x 595 pt
  const cmds: string[] = [];

  // Outer drawing border & frame
  cmds.push('0.06 0.09 0.16 RG 1.8 w 24 24 794 547 re S');
  cmds.push('0.06 0.09 0.16 RG 0.8 w 32 32 778 531 re S');

  // Column reference markers along top edge (QElectroTech style 1..8)
  cmds.push('0.35 0.42 0.52 RG 0.5 w');
  for (let i = 1; i < 8; i++) {
    const x = 32 + (778 / 8) * i;
    cmds.push(`${x.toFixed(1)} 563 m ${x.toFixed(1)} 571 l S`);
    cmds.push(`${x.toFixed(1)} 24 m ${x.toFixed(1)} 32 l S`);
  }

  // Header technical reference strip
  cmds.push('BT /F2 10 Tf 0.06 0.09 0.16 rg 42 544 Td (CENTRAL TECNICA - SEU EDSON | DIAGRAMA ELETRICO INDUSTRIAL) Tj ET');
  cmds.push(`BT /F1 9 Tf 0.25 0.32 0.42 rg 610 544 Td (CODIGO: ${id}   FOLHA: ${folhaLabel}) Tj ET`);
  cmds.push('0.80 0.84 0.89 RG 0.6 w 32 536 m 810 536 l S');

  // Three-phase power busbars L1, L2, L3, PE
  cmds.push('0.80 0.15 0.15 RG 1.4 w 70 495 m 760 495 l S'); // L1
  cmds.push('0.15 0.15 0.15 RG 1.4 w 70 480 m 760 480 l S'); // L2
  cmds.push('0.10 0.35 0.75 RG 1.4 w 70 465 m 760 465 l S'); // L3
  cmds.push('0.10 0.55 0.25 RG 1.2 w [6 3] 0 d 70 450 m 760 450 l S [] 0 d'); // PE

  cmds.push('BT /F2 8 Tf 0.06 0.09 0.16 rg 44 492 Td (L1) Tj ET');
  cmds.push('BT /F2 8 Tf 0.06 0.09 0.16 rg 44 477 Td (L2) Tj ET');
  cmds.push('BT /F2 8 Tf 0.06 0.09 0.16 rg 44 462 Td (L3) Tj ET');
  cmds.push('BT /F2 8 Tf 0.10 0.55 0.25 rg 44 447 Td (PE) Tj ET');

  // Three vertical feeder branches (Q1/K1/M1, Q2/K2/M2, Command Transformer T1)
  const columns = [
    {x: 160, breaker: `Q${pageIndex * 2 + 1}`, contactor: `K${pageIndex * 2 + 1}`, motor: `M${pageIndex * 2 + 1} 3~`},
    {x: 380, breaker: `Q${pageIndex * 2 + 2}`, contactor: `K${pageIndex * 2 + 2}`, motor: `M${pageIndex * 2 + 2} 3~`},
    {x: 600, breaker: `F${pageIndex + 1}`, contactor: `KM${pageIndex + 1}`, motor: 'COMANDO 24V'},
  ];

  for (const col of columns) {
    // 3 vertical phase conductors
    cmds.push('0.06 0.09 0.16 RG 1.0 w');
    cmds.push(`${col.x - 18} 495 m ${col.x - 18} 255 l S`);
    cmds.push(`${col.x} 480 m ${col.x} 255 l S`);
    cmds.push(`${col.x + 18} 465 m ${col.x + 18} 255 l S`);

    // Breaker symbol box
    cmds.push('1 1 1 rg 0.06 0.09 0.16 RG 1.2 w');
    cmds.push(`${col.x - 30} 395 60 36 re B`);
    cmds.push(`BT /F2 9 Tf 0.06 0.09 0.16 rg ${col.x - 10} 410 Td (${col.breaker}) Tj ET`);
    cmds.push(`BT /F1 7 Tf 0.30 0.35 0.45 rg ${col.x + 36} 410 Td (DISJUNTOR) Tj ET`);

    // Contactor / relay symbol box
    cmds.push('1 1 1 rg 0.06 0.09 0.16 RG 1.2 w');
    cmds.push(`${col.x - 30} 320 60 36 re B`);
    cmds.push(`BT /F2 9 Tf 0.06 0.09 0.16 rg ${col.x - 12} 335 Td (${col.contactor}) Tj ET`);
    cmds.push(`BT /F1 7 Tf 0.30 0.35 0.45 rg ${col.x + 36} 335 Td (CONTATOR) Tj ET`);

    // Load / Motor terminal box
    cmds.push('0.96 0.97 0.99 rg 0.06 0.09 0.16 RG 1.2 w');
    cmds.push(`${col.x - 42} 215 84 40 re B`);
    cmds.push(`BT /F2 9 Tf 0.06 0.09 0.16 rg ${col.x - 32} 232 Td (${col.motor}) Tj ET`);
  }

  // QElectroTech-style Technical Title Block (Carimbo Técnico) at bottom-right
  // Box: x=420..810 (width 390), y=32..144 (height 112)
  cmds.push('1 1 1 rg 0.06 0.09 0.16 RG 1.5 w 420 32 390 112 re B');
  // Navy top bar inside carimbo
  cmds.push('0.06 0.09 0.16 rg 420 118 390 26 re f');
  // Yellow lightning accent bar on left of carimbo header
  cmds.push('0.92 0.70 0.03 rg 420 118 10 26 re f');
  cmds.push(`BT /F2 11 Tf 1 1 1 rg 438 127 Td (ID: ${id}  |  CARIMBO TECNICO) Tj ET`);
  cmds.push(`BT /F2 10 Tf 0.92 0.70 0.03 rg 720 127 Td (REV: ${rev}) Tj ET`);

  // Horizontal & vertical internal dividers
  cmds.push('0.06 0.09 0.16 RG 0.8 w');
  cmds.push('420 92 m 810 92 l S');
  cmds.push('420 62 m 810 62 l S');
  cmds.push('620 32 m 620 92 l S');
  cmds.push('720 32 m 720 62 l S');

  // Carimbo fields
  cmds.push('BT /F1 7 Tf 0.35 0.42 0.52 rg 428 109 Td (EMPRESA / CLIENTE) Tj ET');
  cmds.push(`BT /F2 10 Tf 0.06 0.09 0.16 rg 428 97 Td (${empresa.slice(0, 48)}) Tj ET`);

  cmds.push('BT /F1 7 Tf 0.35 0.42 0.52 rg 428 83 Td (NOME DO PROJETO) Tj ET');
  cmds.push(`BT /F2 9 Tf 0.06 0.09 0.16 rg 428 70 Td (${projeto.slice(0, 28)}) Tj ET`);

  cmds.push('BT /F1 7 Tf 0.35 0.42 0.52 rg 628 83 Td (CIRCUITO) Tj ET');
  cmds.push(`BT /F2 8 Tf 0.06 0.09 0.16 rg 628 70 Td (${circuito.slice(0, 26)}) Tj ET`);

  cmds.push('BT /F1 7 Tf 0.35 0.42 0.52 rg 428 53 Td (RESP. TECNICO) Tj ET');
  cmds.push(`BT /F2 9 Tf 0.06 0.09 0.16 rg 428 40 Td (${resp}) Tj ET`);

  cmds.push('BT /F1 7 Tf 0.35 0.42 0.52 rg 628 53 Td (DATA) Tj ET');
  cmds.push(`BT /F2 9 Tf 0.06 0.09 0.16 rg 628 40 Td (${data}) Tj ET`);

  cmds.push('BT /F1 7 Tf 0.35 0.42 0.52 rg 728 53 Td (FOLHA) Tj ET');
  cmds.push(`BT /F2 9 Tf 0.06 0.09 0.16 rg 728 40 Td (${folhaLabel}) Tj ET`);

  // Technical legend note on bottom-left
  cmds.push('BT /F1 8 Tf 0.30 0.37 0.47 rg 42 52 Td (DOCUMENTO ARMAZENADO OFFLINE - CENTRAL TECNICA SEU EDSON) Tj ET');
  cmds.push(`BT /F1 8 Tf 0.30 0.37 0.47 rg 42 40 Td (PROJETO: ${projeto.slice(0, 42)} | CIRCUITO: ${circuito.slice(0, 34)}) Tj ET`);

  return cmds.join('\n');
}

function encodeBase64(binaryString: string): string {
  if (typeof btoa === 'function') {
    return btoa(binaryString);
  }
  return Buffer.from(binaryString, 'latin1').toString('base64');
}

/**
 * Generates a real, standards-compliant multi-page PDF-1.4 document with vector electrical
 * schematics and QElectroTech-style technical title blocks, returned as a Base64 string.
 */
export function generateTechnicalSchematicPdfBase64(diagram: TechnicalDiagram): string {
  const parsedCount = Number.parseInt(diagram.folhas, 10);
  const pageCount = Number.isFinite(parsedCount) && parsedCount > 0 ? Math.min(parsedCount, 10) : 1;

  const objects: string[] = [];
  // Obj 1: Catalog
  // Obj 2: Pages
  // Obj 3: Font Helvetica (/F1)
  // Obj 4: Font Helvetica-Bold (/F2)
  // Pages start at Obj 5 (pair: pageObj, contentObj)
  const pageObjectIds: number[] = [];
  for (let i = 0; i < pageCount; i++) {
    pageObjectIds.push(5 + i * 2);
  }

  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageCount} >>\nendobj\n`
  );
  objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');
  objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n');

  for (let i = 0; i < pageCount; i++) {
    const pageId = 5 + i * 2;
    const contentId = pageId + 1;
    const stream = buildSchematicPageStream(diagram, i, pageCount);

    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentId} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`
    );
  }

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return encodeBase64(pdf);
}

export function base64ToPdfBlob(pdfBase64: string): Blob {
  const clean = pdfBase64.includes(',')
    ? pdfBase64.slice(pdfBase64.indexOf(',') + 1)
    : pdfBase64;
  const binary = atob(clean);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], {type: 'application/pdf'});
}
