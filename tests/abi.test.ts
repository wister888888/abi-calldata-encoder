import test from 'node:test';
import assert from 'node:assert/strict';

import {
  AbiError,
  encodeArgs,
  encodeCalldata,
  findFunction,
  parseAbi,
  selectorFor,
  signatureOf,
} from '../src/abi.ts';
import type { AbiEntry, AbiInput } from '../src/abi.ts';

const transferInputs: AbiInput[] = [
  { name: 'to', type: 'address' },
  { name: 'amount', type: 'uint256' },
];

const erc20: AbiEntry[] = [
  { type: 'function', name: 'transfer', inputs: transferInputs },
  { type: 'function', name: 'symbol', inputs: [] },
];

const addr = '0x1111111111111111111111111111111111111111';

test('parseAbi reads a json array', () => {
  assert.equal(parseAbi(JSON.stringify(erc20)).length, 2);
});

test('parseAbi rejects non arrays', () => {
  assert.throws(() => parseAbi('{}'), AbiError);
  assert.throws(() => parseAbi('not json'), AbiError);
});

test('signatureOf keeps input order', () => {
  assert.equal(signatureOf(erc20[0]), 'transfer(address,uint256)');
  assert.equal(signatureOf(erc20[1]), 'symbol()');
});

test('selectorFor is stable and short', () => {
  assert.equal(selectorFor('symbol()').length, 8);
  assert.equal(selectorFor('symbol()'), selectorFor('symbol()'));
});

test('findFunction rejects unknown names', () => {
  assert.throws(() => findFunction(erc20, 'mint'), AbiError);
});

test('static arguments fill one word each', () => {
  const hex = encodeArgs(transferInputs, [addr, '100']);
  assert.equal(hex, '0'.repeat(24) + '1'.repeat(40) + '0'.repeat(62) + '64');
});

test('dynamic arguments get a head offset and a tail', () => {
  const inputs: AbiInput[] = [
    { name: 'note', type: 'string' },
    { name: 'n', type: 'uint256' },
  ];
  const hex = encodeArgs(inputs, ['hi', '7']);
  assert.equal(hex.slice(0, 64), '0'.repeat(62) + '40');
  assert.equal(hex.slice(64, 128), '0'.repeat(63) + '7');
  assert.equal(hex.slice(128, 192), '0'.repeat(62) + '02');
  assert.equal(hex.slice(192, 256), '6869'.padEnd(64, '0'));
});

test('bytes keep their exact length', () => {
  const inputs: AbiInput[] = [{ name: 'blob', type: 'bytes' }];
  const hex = encodeArgs(inputs, ['0xdead']);
  assert.equal(hex.slice(0, 64), '0'.repeat(62) + '20');
  assert.equal(hex.slice(64, 128), '0'.repeat(62) + '02');
  assert.equal(hex.slice(128, 192), 'dead'.padEnd(64, '0'));
});

test('fixed bytes are right padded', () => {
  const inputs: AbiInput[] = [{ name: 'root', type: 'bytes4' }];
  assert.equal(encodeArgs(inputs, ['0xdeadbeef']), 'deadbeef'.padEnd(64, '0'));
});

test('bool accepts true and false', () => {
  const inputs: AbiInput[] = [{ name: 'ok', type: 'bool' }];
  assert.equal(encodeArgs(inputs, ['true']), '0'.repeat(63) + '1');
  assert.equal(encodeArgs(inputs, ['false']), '0'.repeat(64));
});

test('negative ints use two complement', () => {
  const inputs: AbiInput[] = [{ name: 'delta', type: 'int8' }];
  assert.equal(encodeArgs(inputs, ['-1']), 'f'.repeat(64));
});

test('bounds and counts are checked', () => {
  assert.throws(() => encodeArgs(transferInputs, [addr]), AbiError);
  assert.throws(() => encodeArgs([{ name: 'small', type: 'uint8' }], ['256']), AbiError);
  assert.throws(() => encodeArgs([{ name: 'list', type: 'uint256[]' }], ['1']), AbiError);
});

test('calldata joins selector and arguments', () => {
  const calldata = encodeCalldata(erc20[0], [addr, '0'], '0xa9059cbb');
  assert.equal(calldata.slice(0, 10), '0xa9059cbb');
  assert.equal(calldata.length, 10 + 128);
  assert.throws(() => encodeCalldata(erc20[0], [addr, '0'], '0x12'), AbiError);
});
