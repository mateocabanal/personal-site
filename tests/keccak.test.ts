import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import {
  keccakF1600,
  sha3_224,
  sha3_256,
  sha3_384,
  sha3_512,
  shake128,
  shake256,
  cshake128,
  cshake256,
  kmac128,
  kmac256,
  kmacxof128,
  kmacxof256,
} from "../shell/commands/mcrypt/keccak.ts";

test("Keccak-f[1600] zero-state known answer", () => {
  const state = new BigUint64Array(25);
  keccakF1600(state);
  const expected = [
    0xf1258f7940e1dde7n, 0x84d5ccf933c0478an, 0xd598261ea65aa9een,
    0xbd1547306f80494dn, 0x8b284e056253d057n, 0xff97a42d7f8e6fd4n,
    0x90fee5a0a44647c4n, 0x8c5bda0cd6192e76n, 0xad30a6f71b19059cn,
    0x30935ab7d08ffc64n, 0xeb5aa93f2317d635n, 0xa9a6e6260d712103n,
    0x81a57c16dbcf555fn, 0x43b831cd0347c826n, 0x01f22f1a11a5569fn,
    0x05e5635a21d9ae61n, 0x64befef28cc970f2n, 0x613670957bc46611n,
    0xb87c5a554fd00ecbn, 0x8c3ee88a1ccf32c8n, 0x940c7922ae3a2614n,
    0x1841f924a2c509e4n, 0x16f53526e70465c2n, 0x75f644e97f30a13bn,
    0xeaf1ff7b5ceca249n,
  ];
  assert.deepEqual([...state], expected);
  assert.throws(() => keccakF1600(new BigUint64Array(24)), RangeError);
});

test("SHA3-512 known answers for empty input and abc", () => {
  assert.equal(Buffer.from(sha3_512(new Uint8Array())).toString("hex"),
    "a69f73cca23a9ac5c8b567dc185a756e97c982164fe25859e0d1dcc1475c80a615b2123af1f5f94c11e3e9402c3ac558f500199d95b6d3e301758586281dcd26");
  assert.equal(Buffer.from(sha3_512(new TextEncoder().encode("abc"))).toString("hex"),
    "b751850b1a57168a5693cd924b6b096e08f621827444f70d884f5d0240d2712e10e116e9192af3c91a7ec57647e3934057340b4cf408d5a56592f8274eec53f0");
});

function inputCases(rate: number): Uint8Array[] {
  const lengths = [0, 1, 7, 8, rate - 2, rate - 1, rate, rate + 1,
    2 * rate - 1, 2 * rate, 2 * rate + 1, 1024,
    ...Array.from({ length: 32 }, (_, i) => i * 17 + 3)];
  return [
    ...lengths.map(n => Uint8Array.from({ length: n }, (_, i) => (i * 113 + n * 7) & 255)),
    new TextEncoder().encode("Keccak — こんにちは 🌌"),
    Uint8Array.of(0, 0, 0),
    Uint8Array.of(0xff, 0xff, 0xff),
  ];
}

const hashes = [
  ["sha3-224", 144, sha3_224],
  ["sha3-256", 136, sha3_256],
  ["sha3-384", 104, sha3_384],
  ["sha3-512", 72, sha3_512],
] as const;

for (const [name, rate, hash] of hashes) {
  test(name + " matches Node crypto at padding boundaries and multi-block inputs", () => {
    for (const input of inputCases(rate)) {
      const before = input.slice();
      const expected = createHash(name).update(input).digest();
      assert.deepEqual(Buffer.from(hash(input)), expected);
      assert.deepEqual(input, before);
    }
  });
}

for (const [name, rate, hash] of [
  ["shake128", 168, shake128],
  ["shake256", 136, shake256],
] as const) {
  test(name + " matches Node crypto for partial and multiple output blocks", () => {
    for (const input of inputCases(rate)) {
      const before = input.slice();
      for (const length of [0, 1, 7, 8, 32, rate - 1, rate, rate + 1, 2 * rate + 3]) {
        const expected = createHash(name, { outputLength: length }).update(input).digest();
        assert.deepEqual(Buffer.from(hash(input, length)), expected);
      }
      assert.deepEqual(input, before);
    }
  });

  test(name + " validates output length", () => {
    for (const length of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      assert.throws(() => hash(new Uint8Array(), length), RangeError);
    }
  });
}

// NIST SP 800-185 example values, independently published in reference
// test suites: https://csrc.nist.gov/projects/cryptographic-standards-and-guidelines/example-values
const sample = Uint8Array.of(0, 1, 2, 3);
const sampleKey = Uint8Array.from({ length: 32 }, (_, i) => 0x40 + i);
const longSample = Uint8Array.from({ length: 200 }, (_, i) => i);
const tagged = "My Tagged Application";
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

test("cSHAKE128 and cSHAKE256 NIST examples", () => {
  assert.equal(hex(cshake128(sample, 32, "", "Email Signature")),
    "c1c36925b6409a04f1b504fcbca9d82b4017277cb5ed2b2065fc1d3814d5aaf5");
  assert.equal(hex(cshake256(sample, 64, "", "Email Signature")),
    "d008828e2b80ac9d2218ffee1d070c48b8e4c87bff32c9699d5b6896eee0edd164020e2be0560858d9c00c037e34a96937c561a74c412bb4c746469527281c8c");
});

test("KMAC128 and KMAC256 NIST examples", () => {
  assert.equal(hex(kmac128(sampleKey, sample, 32)),
    "e5780b0d3ea6f7d3a429c5706aa43a00fadbd7d49628839e3187243f456ee14e");
  assert.equal(hex(kmac128(sampleKey, sample, 32, tagged)),
    "3b1fba963cd8b0b59e8c1a6d71888b7143651af8ba0a7070c0979e2811324aa5");
  assert.equal(hex(kmac256(sampleKey, sample, 64, tagged)),
    "20c570c31346f703c9ac36c61c03cb64c3970d0cfc787e9b79599d273a68d2f7f69d4cc3de9d104a351689f27cf6f5951f0103f33f4f24871024d9c27773a8dd");
  assert.equal(hex(kmac256(sampleKey, longSample, 64, "")),
    "75358cf39e41494e949707927cee0af20a3ff553904c86b08f21cc414bcfd691589d27cf5e15369cbbff8b9a4c2eb17800855d0235ff635da82533ec6b759b69");
});

test("KMACXOF128 and KMACXOF256 NIST examples", () => {
  assert.equal(hex(kmacxof128(sampleKey, sample, 32)),
    "cd83740bbd92ccc8cf032b1481a0f4460e7ca9dd12b08a0c4031178bacd6ec35");
  assert.equal(hex(kmacxof128(sampleKey, sample, 32, tagged)),
    "31a44527b4ed9f5c6101d11de6d26f0620aa5c341def41299657fe9df1a3b16c");
  assert.equal(hex(kmacxof256(sampleKey, sample, 64, tagged)),
    "1755133f1534752aad0748f2c706fb5c784512cab835cd15676b16c0c6647fa96faa7af634a0bf8ff6df39374fa00fad9a39e322a7c92065a64eb1fb0801eb2b");
  assert.equal(hex(kmacxof256(sampleKey, longSample, 64, tagged)),
    "d5be731c954ed7732846bb59dbe3a8e30f83e77a4bff4459f2f1c2b4ecebb8ce67ba01c62e8ab8578d2d499bd1bb276768781190020a306a97de281dcc30305d");
});

for (const [name, rate, shake, cshake, kmac, kmacxof] of [
  ["128", 168, shake128, cshake128, kmac128, kmacxof128],
  ["256", 136, shake256, cshake256, kmac256, kmacxof256],
] as const) {
  test("cSHAKE" + name + " empty labels reduce exactly to SHAKE", () => {
    for (const input of inputCases(rate)) {
      for (const length of [0, 32, rate - 1, rate, rate + 1]) {
        assert.deepEqual(cshake(input, length), shake(input, length));
      }
    }
  });

  test("SP 800-185 " + name + " domain separation and output-length semantics", () => {
    const label = "mcrypt:日本語";
    const encoded = new TextEncoder().encode(label);
    const n = new TextEncoder().encode("function");
    const size = rate * 2 + 5;
    assert.deepEqual(cshake(sample, 32, "", label), cshake(sample, 32, "", encoded));
    assert.deepEqual(cshake(sample, 32, "function", label), cshake(sample, 32, n, encoded));
    assert.notDeepEqual(cshake(sample, 32, "ab", "c"), cshake(sample, 32, "a", "bc"));
    assert.notDeepEqual(cshake(sample, 32, "", label), shake(sample, 32));
    assert.deepEqual(cshake(sample, 32, "", label), cshake(sample, size, "", label).subarray(0, 32));

    const keyBefore = sampleKey.slice();
    const messageBefore = sample.slice();
    const labelBefore = encoded.slice();
    assert.deepEqual(kmac(sampleKey, sample, 32, label), kmac(sampleKey, sample, 32, encoded));
    assert.notDeepEqual(kmac(sampleKey, sample, 32, label), kmac(sampleKey, sample, size, label).subarray(0, 32));
    assert.notDeepEqual(kmac(sampleKey, sample, 32, label), kmac(sampleKey, sample, 32, "other"));
    assert.notDeepEqual(kmac(sampleKey, sample, 32, label), kmac(new Uint8Array(32), sample, 32, label));
    assert.notDeepEqual(kmac(sampleKey, sample, 32, label), kmac(sampleKey, Uint8Array.of(0, 1, 2, 4), 32, label));
    assert.deepEqual(kmacxof(sampleKey, sample, 32, label), kmacxof(sampleKey, sample, size, label).subarray(0, 32));
    assert.notDeepEqual(kmac(sampleKey, sample, 32, label), kmacxof(sampleKey, sample, 32, label));
    assert.deepEqual(sampleKey, keyBefore);
    assert.deepEqual(sample, messageBefore);
    assert.deepEqual(encoded, labelBefore);
  });

  test("SP 800-185 " + name + " output length validation", () => {
    for (const length of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      assert.throws(() => cshake(sample, length, "", "test"), RangeError);
      assert.throws(() => kmac(sampleKey, sample, length), RangeError);
      assert.throws(() => kmacxof(sampleKey, sample, length), RangeError);
    }
  });
}
