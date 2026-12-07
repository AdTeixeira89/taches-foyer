'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {checkDeletion} = require('./foyer');

const CODE = 'ABCD2345EFGH', codes = {admin: 'a', codes: {a: 'K7P2QX', b: 'MM3344'}};
const ok = (extra, c, fam) => checkDeletion(Object.assign({code: CODE, confirm: 'SUPPRIMER'}, extra), c === undefined ? null : c, fam === undefined ? true : fam);

test('ancien foyer sans codes : suppression permise avec le code et la confirmation', () => {
  assert.equal(ok({}), null);
});
test('code du foyer invalide ou absent', () => {
  assert.equal(checkDeletion({code: 'abc', confirm: 'SUPPRIMER'}, null, true).code, 'invalid-argument');
  assert.equal(checkDeletion({confirm: 'SUPPRIMER'}, null, true).code, 'invalid-argument');
  assert.equal(checkDeletion(null, null, true).code, 'invalid-argument');
});
test('confirmation obligatoire (insensible à la casse)', () => {
  assert.equal(checkDeletion({code: CODE}, null, true).code, 'failed-precondition');
  assert.equal(checkDeletion({code: CODE, confirm: 'oui'}, null, true).code, 'failed-precondition');
  assert.equal(checkDeletion({code: CODE, confirm: ' supprimer '}, null, true), null);
});
test('foyer inconnu', () => {
  assert.equal(ok({}, null, false).code, 'not-found');
});
test('foyer avec codes : seul l\'organisateur, avec son code', () => {
  assert.equal(ok({adminCode: 'K7P2QX'}, codes), null);
  assert.equal(ok({adminCode: 'k7p-2qx'}, codes), null, 'format libre');
  assert.equal(ok({}, codes).code, 'permission-denied', 'sans code');
  assert.equal(ok({adminCode: 'MM3344'}, codes).code, 'permission-denied', 'code d\'un autre membre');
  assert.equal(ok({adminCode: 'ZZZZZZ'}, codes).code, 'permission-denied', 'mauvais code');
  assert.equal(ok({adminCode: 'K7P2QX'}, {admin: 'a'}).code, 'permission-denied', 'document de codes incomplet');
});
