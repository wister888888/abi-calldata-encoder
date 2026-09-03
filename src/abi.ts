import { createHash } from 'node:crypto';

export class AbiError extends Error {}

export type AbiInput = { name: string; type: string };
export type AbiEntry = { type: string; name?: string; inputs?: AbiInput[] };

const WORD = 64;

export function parseAbi(text: string): AbiEntry[] {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch (err) {
    throw new AbiError(`abi is not valid json: ${(err as Error).message}`);
  }
  if (!Array.isArray(doc)) {
    throw new AbiError('abi must be a json array');
  }
  const entries: AbiEntry[] = [];
  for (const item of doc) {
    if (typeof item !== 'object' || item === null) {
      throw new AbiError('abi entry must be an object');
    }
    const entry = item as AbiEntry;
    if (typeof entry.type !== 'string') {
      throw new AbiError('abi entry is missing a type');
    }
    if (entry.inputs !== undefined && !Array.isArray(entry.inputs)) {
      throw new AbiError(`inputs of ${entry.type} must be an array`);
    }
    entries.push(entry);
  }
  return entries;
}

export function findFunction(abi: AbiEntry[], name: string): AbiEntry {
  const matches = abi.filter((entry) => entry.type === 'function' && entry.name === name);
  if (matches.length === 0) {
    throw new AbiError(`function not found: ${name}`);
  }
  if (matches.length > 1) {
    throw new AbiError(`overloaded function not supported: ${name}`);
  }
  return matches[0];
}

export function signatureOf(entry: AbiEntry): string {
  const types = (entry.inputs ?? []).map((input) => input.type);
  return `${entry.name}(${types.join(',')})`;
}

// node ships sha3-256 but not keccak-256, so callers that broadcast the
// calldata pass --selector; this default only has to be stable locally.
export function selectorFor(signature: string): string {
  return createHash('sha3-256').update(signature, 'utf8').digest('hex').slice(0, 8);
}

function strip0x(value: string): string {
  return value.startsWith('0x') || value.startsWith('0X') ? value.slice(2) : value;
}

function word(value: bigint): string {
  return value.toString(16).padStart(WORD, '0');
}

function isDynamic(type: string): boolean {
  return type === 'bytes' || type === 'string';
}

function encodeUint(type: string, raw: string): string {
  const bits = type === 'uint' ? 256 : Number(type.slice(4));
  let value: bigint;
  try {
    value = BigInt(raw);
  } catch {
    throw new AbiError(`not an integer for ${type}: ${raw}`);
  }
  if (value < 0n || value >= 1n << BigInt(bits)) {
    throw new AbiError(`out of range for ${type}: ${raw}`);
  }
  return word(value);
}

function encodeInt(type: string, raw: string): string {
  const bits = type === 'int' ? 256 : Number(type.slice(3));
  const limit = 1n << BigInt(bits - 1);
  let value: bigint;
  try {
    value = BigInt(raw);
  } catch {
    throw new AbiError(`not an integer for ${type}: ${raw}`);
  }
  if (value < -limit || value >= limit) {
    throw new AbiError(`out of range for ${type}: ${raw}`);
  }
  const mod = 1n << 256n;
  return word(((value % mod) + mod) % mod);
}

function encodeAddress(raw: string): string {
  const hex = strip0x(raw);
  if (!/^[0-9a-fA-F]{40}$/.test(hex)) {
    throw new AbiError(`address must be 20 bytes: ${raw}`);
  }
  return hex.toLowerCase().padStart(WORD, '0');
}

function encodeBool(raw: string): string {
  if (raw === 'true' || raw === '1') return word(1n);
  if (raw === 'false' || raw === '0') return word(0n);
  throw new AbiError(`bool must be true or false: ${raw}`);
}

function encodeFixedBytes(type: string, raw: string): string {
  const size = Number(type.slice(5));
  const hex = strip0x(raw);
  if (!/^[0-9a-fA-F]*$/.test(hex) || hex.length !== size * 2) {
    throw new AbiError(`${type} needs ${size} bytes: ${raw}`);
  }
  return hex.toLowerCase().padEnd(WORD, '0');
}

function encodeBytesBody(raw: string): string {
  const hex = strip0x(raw);
  if (!/^[0-9a-fA-F]*$/.test(hex) || hex.length % 2 !== 0) {
    throw new AbiError(`bytes value must be even length hex: ${raw}`);
  }
  return hex.toLowerCase();
}

function encodeDynamic(type: string, raw: string): string {
  const body = type === 'bytes' ? encodeBytesBody(raw) : Buffer.from(raw, 'utf8').toString('hex');
  const padded = body.padEnd(Math.ceil(body.length / WORD) * WORD, '0');
  return word(BigInt(body.length / 2)) + padded;
}

function encodeStatic(type: string, raw: string): string {
  if (/^uint\d*$/.test(type)) return encodeUint(type, raw);
  if (/^int\d*$/.test(type)) return encodeInt(type, raw);
  if (type === 'address') return encodeAddress(raw);
  if (type === 'bool') return encodeBool(raw);
  if (/^bytes\d+$/.test(type)) return encodeFixedBytes(type, raw);
  throw new AbiError(`unsupported type: ${type}`);
}

export function encodeArgs(inputs: AbiInput[], values: string[]): string {
  if (inputs.length !== values.length) {
    throw new AbiError(`expected ${inputs.length} arguments, got ${values.length}`);
  }
  const heads: string[] = [];
  const tails: string[] = [];
  let offset = inputs.length * 32;
  inputs.forEach((input, index) => {
    if (isDynamic(input.type)) {
      heads.push(word(BigInt(offset)));
      const tail = encodeDynamic(input.type, values[index]);
      tails.push(tail);
      offset += tail.length / 2;
    } else {
      heads.push(encodeStatic(input.type, values[index]));
    }
  });
  return heads.join('') + tails.join('');
}

export function encodeCalldata(entry: AbiEntry, values: string[], selector: string): string {
  const clean = strip0x(selector).toLowerCase();
  if (!/^[0-9a-f]{8}$/.test(clean)) {
    throw new AbiError(`selector must be 4 bytes: ${selector}`);
  }
  return `0x${clean}${encodeArgs(entry.inputs ?? [], values)}`;
}
