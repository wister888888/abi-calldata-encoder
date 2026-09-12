#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import {
  AbiError,
  encodeCalldata,
  findFunction,
  parseAbi,
  selectorFor,
  signatureOf,
} from './abi.ts';

const USAGE = `usage: abienc <abi.json> <function> [options]

options:
  --args <list>      comma separated values, one per abi input
  --selector <hex>   override the 4 byte selector
  --list             print every function signature in the abi
  --json             print signature, selector and calldata as json
  -h, --help         show this message`;

type Options = {
  args: string[];
  selector?: string;
  list: boolean;
  json: boolean;
  help: boolean;
};

function parseArgv(argv: string[]): { positional: string[]; options: Options } {
  const positional: string[] = [];
  const options: Options = { args: [], list: false, json: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--args' || token === '--selector') {
      const value = argv[i + 1];
      if (value === undefined) throw new AbiError(`${token} needs a value`);
      i += 1;
      if (token === '--args') {
        options.args = value === '' ? [] : value.split(',').map((part) => part.trim());
      } else {
        options.selector = value;
      }
    } else if (token === '--list') {
      options.list = true;
    } else if (token === '--json') {
      options.json = true;
    } else if (token === '-h' || token === '--help') {
      options.help = true;
    } else if (token.startsWith('--')) {
      throw new AbiError(`unknown flag: ${token}`);
    } else {
      positional.push(token);
    }
  }
  return { positional, options };
}

export function run(
  argv: string[],
  read: (path: string) => string,
  write: (line: string) => void,
): number {
  try {
    const { positional, options } = parseArgv(argv);
    if (options.help) {
      write(USAGE);
      return 0;
    }
    if (positional.length === 0) throw new AbiError('missing abi path');
    const abi = parseAbi(read(positional[0]));
    if (options.list) {
      for (const entry of abi) {
        if (entry.type === 'function') write(signatureOf(entry));
      }
      return 0;
    }
    if (positional.length < 2) throw new AbiError('missing function name');
    const entry = findFunction(abi, positional[1]);
    const signature = signatureOf(entry);
    const selector = (options.selector ?? selectorFor(signature)).replace(/^0x/i, '').toLowerCase();
    const calldata = encodeCalldata(entry, options.args, selector);
    if (options.json) {
      write(JSON.stringify({ signature, selector: `0x${selector}`, calldata }, null, 2));
    } else {
      write(calldata);
    }
    return 0;
  } catch (err) {
    if (err instanceof AbiError) {
      write(`error: ${err.message}`);
      return 2;
    }
    throw err;
  }
}

function main(): void {
  const code = run(
    process.argv.slice(2),
    (path) => readFileSync(path, 'utf8'),
    (line) => {
      process.stdout.write(`${line}\n`);
    },
  );
  process.exitCode = code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
