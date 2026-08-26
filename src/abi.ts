import { createHash } from 'node:crypto';

export class AbiError extends Error {}

export type AbiInput = { name: string; type: string };
export type AbiEntry = { type: string; name?: string; inputs?: AbiInput[] };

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
