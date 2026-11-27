import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const blueprintPath = path.resolve('firebase-blueprint.json');
const rulesPath = path.resolve('firestore.rules');
const draftRulesPath = path.resolve('DRAFT_firestore.rules');

function readActiveRules(): string {
  if (fs.existsSync(rulesPath)) return fs.readFileSync(rulesPath, 'utf8');
  return fs.readFileSync(draftRulesPath, 'utf8');
}

test('firebase-blueprint.json declares all active collections and required bounds', () => {
  const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8')) as {
    entities: Record<string, {properties: Record<string, {maxLength?: number; pattern?: string}>}>;
    firestore: Record<string, unknown>;
  };

  assert.ok(blueprint.entities.TechnicalDiagram);
  assert.ok(blueprint.entities.PdfChunk);
  assert.ok(blueprint.entities.AdminRecord);
  assert.ok(blueprint.firestore['/diagrams/{diagramId}']);
  assert.ok(blueprint.firestore['/diagrams/{diagramId}/pdfChunks/{chunkId}']);
  assert.ok(blueprint.firestore['/admins/{adminUid}']);

  // Verify max lengths match rules synchronicity
  assert.equal(blueprint.entities.TechnicalDiagram.properties.id.maxLength, 32);
  assert.equal(blueprint.entities.TechnicalDiagram.properties.empresa.maxLength, 120);
  assert.equal(blueprint.entities.TechnicalDiagram.properties.nomeProjeto.maxLength, 160);
  assert.equal(blueprint.entities.TechnicalDiagram.properties.circuito.maxLength, 200);
  assert.equal(blueprint.entities.TechnicalDiagram.properties.pdfUrl.maxLength, 500);
  assert.equal(blueprint.entities.PdfChunk.properties.data.maxLength, 650000);
});

test('Dirty Dozen security invariants are explicitly enforced in Firestore rules', () => {
  const rules = readActiveRules();

  // 1. Default-deny safety net
  assert.ok(rules.includes('match /{document=**}'));
  assert.ok(rules.includes('allow read, write: if false;'));

  // 2. Email spoofing guard (email_verified == true)
  assert.ok(rules.includes('request.auth.token.email_verified == true'));

  // 3. Bootstrapped super admin email
  assert.ok(rules.includes("request.auth.token.email == 'mangaka0785@gmail.com'"));

  // 4. ID poisoning guard
  assert.ok(rules.includes("id.matches('^[a-zA-Z0-9_\\\\-]+$')"));
  assert.ok(rules.includes('isValidId(diagramId)'));
  assert.ok(rules.includes('isValidId(chunkId)'));

  // 5. Shadow field blocking (hasAll + hasOnly + affectedKeys().hasOnly)
  assert.ok(rules.includes('data.keys().hasAll('));
  assert.ok(rules.includes('data.keys().hasOnly('));
  assert.ok(rules.includes('incoming().diff(existing()).affectedKeys().hasOnly('));

  // 6. Malicious URL scheme blocking
  assert.ok(rules.includes("data.pdfUrl.matches('^https?://.+')"));

  // 7. Immutability + server timestamp enforcement
  assert.ok(rules.includes('incoming().createdBy == existing().createdBy'));
  assert.ok(rules.includes('incoming().createdAt == existing().createdAt'));
  assert.ok(rules.includes('incoming().createdAt == request.time'));
  assert.ok(rules.includes('incoming().updatedAt == request.time'));

  // 8. Atomicity guarantee (existsAfter) for subcollection pdfChunks
  assert.ok(rules.includes('existsAfter(/databases/$(database)/documents/diagrams/$(diagramId))'));

  // 9. Secure list queries (no blanket reads, no get()/exists() inside allow list)
  assert.ok(rules.includes('allow list: if resource.data.isPublic == true;'));
  assert.ok(rules.includes('allow list: if false;'));

  // 10. Validation helper wraps update blocks
  assert.ok(rules.includes('isValidDiagram(incoming(), diagramId)'));
  assert.ok(rules.includes('isValidPdfChunk(incoming(), diagramId)'));
});
