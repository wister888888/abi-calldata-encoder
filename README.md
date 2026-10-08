# abi-calldata-encoder

Encode EVM calldata from a JSON ABI and a comma separated argument list.
TypeScript on node built-ins, no npm packages, no build step.

## Quick start

```sh
git clone https://github.com/wister888888/abi-calldata-encoder
cd abi-calldata-encoder
node --experimental-strip-types src/cli.ts examples/erc20.json transfer \
  --args 0x1111111111111111111111111111111111111111,100 \
  --selector 0xa9059cbb
```

```text
0xa9059cbb00000000000000000000000011111111111111111111111111111111111111110000000000000000000000000000000000000000000000000000000000000064
```

`--selector` is optional; the caveat below explains why you want it here.

## Flags

| flag | value | description |
| --- | --- | --- |
| `--args` | `a,b,c` | one value per ABI input, in order |
| `--selector` | `0x12345678` | override the 4 byte selector |
| `--list` | none | print every function signature in the ABI |
| `--json` | none | print signature, selector and calldata as JSON |
| `-h`, `--help` | none | usage text |

The two positional arguments are the ABI path and the function name.

## Exit codes

| code | meaning |
| --- | --- |
| 0 | calldata printed, or listing or help finished |
| 2 | bad ABI, unknown function, wrong argument count, range error |

Errors print as `error: ...` on stdout, so one redirect captures everything.

## Supported types

`uintN`, `intN`, `address`, `bool`, `bytesN`, `bytes`, `string`.
Dynamic values sit in the tail and are referenced by a 32 byte head offset.
Arrays and tuples are not implemented and fail with `unsupported type`.

## Tests

```sh
npm test
node --experimental-strip-types --test tests/
```

## Selector caveat

Node ships `sha3-256`, not `keccak-256`, and this repo takes no dependencies.
Without `--selector` the signature is hashed with sha3-256: stable across runs,
but not what a chain expects. Pass the real selector for anything you broadcast.
