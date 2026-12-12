/**
 * Self-contained, 100% offline ISO/IEC 18004 QR Code matrix generator (Byte Mode, ECC Level M).
 * Supports Versions 1–10 (up to 213 UTF-8 bytes) with Reed-Solomon error correction over GF(256),
 * optimal 8-mask penalty evaluation, and horizontal run-length merging for crisp SVG <rect> rendering.
 */

export interface QrMatrixRun {
  row: number;
  col: number;
  length: number;
}

export interface QrMatrixResult {
  version: number;
  size: number;
  modules: boolean[][];
  runs: QrMatrixRun[];
}

interface VersionSpec {
  version: number;
  size: number;
  totalDataCodewords: number;
  ecPerBlock: number;
  groups: ReadonlyArray<{ count: number; dataCodewords: number }>;
  alignments: readonly number[];
}

// ISO/IEC 18004 Error Correction Level M specifications (Versions 1–10)
const VERSION_SPECS_M: readonly VersionSpec[] = [
  {
    version: 1,
    size: 21,
    totalDataCodewords: 16,
    ecPerBlock: 10,
    groups: [{ count: 1, dataCodewords: 16 }],
    alignments: [],
  },
  {
    version: 2,
    size: 25,
    totalDataCodewords: 28,
    ecPerBlock: 16,
    groups: [{ count: 1, dataCodewords: 28 }],
    alignments: [6, 18],
  },
  {
    version: 3,
    size: 29,
    totalDataCodewords: 44,
    ecPerBlock: 26,
    groups: [{ count: 1, dataCodewords: 44 }],
    alignments: [6, 22],
  },
  {
    version: 4,
    size: 33,
    totalDataCodewords: 64,
    ecPerBlock: 18,
    groups: [{ count: 2, dataCodewords: 32 }],
    alignments: [6, 26],
  },
  {
    version: 5,
    size: 37,
    totalDataCodewords: 86,
    ecPerBlock: 24,
    groups: [{ count: 2, dataCodewords: 43 }],
    alignments: [6, 30],
  },
  {
    version: 6,
    size: 41,
    totalDataCodewords: 108,
    ecPerBlock: 16,
    groups: [{ count: 4, dataCodewords: 27 }],
    alignments: [6, 34],
  },
  {
    version: 7,
    size: 45,
    totalDataCodewords: 124,
    ecPerBlock: 18,
    groups: [{ count: 4, dataCodewords: 31 }],
    alignments: [6, 22, 38],
  },
  {
    version: 8,
    size: 49,
    totalDataCodewords: 154,
    ecPerBlock: 22,
    groups: [
      { count: 2, dataCodewords: 38 },
      { count: 2, dataCodewords: 39 },
    ],
    alignments: [6, 24, 42],
  },
  {
    version: 9,
    size: 53,
    totalDataCodewords: 182,
    ecPerBlock: 22,
    groups: [
      { count: 3, dataCodewords: 36 },
      { count: 2, dataCodewords: 37 },
    ],
    alignments: [6, 26, 46],
  },
  {
    version: 10,
    size: 57,
    totalDataCodewords: 216,
    ecPerBlock: 26,
    groups: [
      { count: 4, dataCodewords: 43 },
      { count: 1, dataCodewords: 44 },
    ],
    alignments: [6, 28, 50],
  },
];

// GF(256) lookup tables with primitive polynomial 0x11D (x^8 + x^4 + x^3 + x^2 + 1)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(() => {
  let value = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = value;
    GF_LOG[value] = i;
    value <<= 1;
    if (value & 0x100) {
      value ^= 0x11d;
    }
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function buildReedSolomonGenerator(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function computeReedSolomonRemainder(data: Uint8Array, ecCount: number): Uint8Array {
  const generator = buildReedSolomonGenerator(ecCount);
  const remainder = new Uint8Array(ecCount);

  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ remainder[0];
    // Shift remainder left by 1
    for (let j = 0; j < ecCount - 1; j++) {
      remainder[j] = remainder[j + 1];
    }
    remainder[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) {
        remainder[j] ^= gfMul(generator[j + 1], factor);
      }
    }
  }

  return remainder;
}

class BitBuffer {
  private readonly bits: number[] = [];

  append(value: number, bitLength: number): void {
    for (let i = bitLength - 1; i >= 0; i--) {
      this.bits.push((value >>> i) & 1);
    }
  }

  get length(): number {
    return this.bits.length;
  }

  toBytes(): Uint8Array {
    const byteCount = Math.ceil(this.bits.length / 8);
    const result = new Uint8Array(byteCount);
    for (let i = 0; i < this.bits.length; i++) {
      if (this.bits[i]) {
        result[i >>> 3] |= 1 << (7 - (i & 7));
      }
    }
    return result;
  }
}

function selectVersionSpec(byteLength: number): VersionSpec | null {
  for (const spec of VERSION_SPECS_M) {
    const countBits = spec.version <= 9 ? 8 : 16;
    const requiredBits = 4 + countBits + byteLength * 8;
    if (requiredBits <= spec.totalDataCodewords * 8) {
      return spec;
    }
  }
  return null;
}

function encodeDataCodewords(bytes: Uint8Array, spec: VersionSpec): Uint8Array {
  const buffer = new BitBuffer();
  const countBits = spec.version <= 9 ? 8 : 16;

  // Mode indicator: Byte mode (0100)
  buffer.append(0b0100, 4);
  // Character count indicator
  buffer.append(bytes.length, countBits);
  // Payload bytes
  for (let i = 0; i < bytes.length; i++) {
    buffer.append(bytes[i], 8);
  }

  const capacityBits = spec.totalDataCodewords * 8;
  // Terminator (up to 4 zero bits)
  const terminatorLen = Math.min(4, capacityBits - buffer.length);
  if (terminatorLen > 0) {
    buffer.append(0, terminatorLen);
  }

  // Pad to next byte boundary
  const padToByte = (8 - (buffer.length % 8)) % 8;
  if (padToByte > 0) {
    buffer.append(0, padToByte);
  }

  // Pad with alternating 0xEC and 0x11 codewords
  const padBytes = [0xec, 0x11];
  let padIndex = 0;
  while (buffer.length < capacityBits) {
    buffer.append(padBytes[padIndex & 1], 8);
    padIndex++;
  }

  return buffer.toBytes();
}

function buildFinalCodewords(dataCodewords: Uint8Array, spec: VersionSpec): Uint8Array {
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];

  let offset = 0;
  for (const group of spec.groups) {
    for (let b = 0; b < group.count; b++) {
      const block = dataCodewords.subarray(offset, offset + group.dataCodewords);
      offset += group.dataCodewords;
      dataBlocks.push(block);
      ecBlocks.push(computeReedSolomonRemainder(block, spec.ecPerBlock));
    }
  }

  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  const totalLen =
    spec.totalDataCodewords + ecBlocks.length * spec.ecPerBlock;
  const interleaved = new Uint8Array(totalLen);

  let writeIdx = 0;
  for (let i = 0; i < maxDataLen; i++) {
    for (let b = 0; b < dataBlocks.length; b++) {
      if (i < dataBlocks[b].length) {
        interleaved[writeIdx++] = dataBlocks[b][i];
      }
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (let b = 0; b < ecBlocks.length; b++) {
      interleaved[writeIdx++] = ecBlocks[b][i];
    }
  }

  return interleaved;
}

function placeFinderPattern(
  modules: boolean[][],
  isFunction: boolean[][],
  centerRow: number,
  centerCol: number,
  size: number
): void {
  for (let dr = -4; dr <= 4; dr++) {
    for (let dc = -4; dc <= 4; dc++) {
      const r = centerRow + dr;
      const c = centerCol + dc;
      if (r < 0 || r >= size || c < 0 || c >= size) continue;
      const dist = Math.max(Math.abs(dr), Math.abs(dc));
      modules[r][c] = dist !== 2 && dist !== 4;
      isFunction[r][c] = true;
    }
  }
}

function placeAlignmentPattern(
  modules: boolean[][],
  isFunction: boolean[][],
  centerRow: number,
  centerCol: number
): void {
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const dist = Math.max(Math.abs(dr), Math.abs(dc));
      modules[centerRow + dr][centerCol + dc] = dist !== 1;
      isFunction[centerRow + dr][centerCol + dc] = true;
    }
  }
}

function computeFormatBitsM(mask: number): number {
  // ECC Level M indicator is 0b00
  const data = (0b00 << 3) | mask;
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) {
      rem ^= 0x537 << (i - 10);
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function writeFormatInfo(
  modules: boolean[][],
  isFunction: boolean[][],
  size: number,
  mask: number
): void {
  const formatBits = computeFormatBitsM(mask);

  // Top-left copy (MSB = bit 14 down to LSB = bit 0)
  const topLeftCoords: Array<[number, number]> = [
    [8, 0],
    [8, 1],
    [8, 2],
    [8, 3],
    [8, 4],
    [8, 5],
    [8, 7],
    [8, 8],
    [7, 8],
    [5, 8],
    [4, 8],
    [3, 8],
    [2, 8],
    [1, 8],
    [0, 8],
  ];

  for (let i = 0; i < 15; i++) {
    const bit = ((formatBits >>> (14 - i)) & 1) === 1;
    const [r, c] = topLeftCoords[i];
    modules[r][c] = bit;
    isFunction[r][c] = true;
  }

  // Split bottom-left (bits 14..8) and top-right (bits 7..0)
  for (let i = 0; i < 7; i++) {
    const bit = ((formatBits >>> (14 - i)) & 1) === 1;
    modules[size - 1 - i][8] = bit;
    isFunction[size - 1 - i][8] = true;
  }
  for (let i = 0; i < 8; i++) {
    const bit = ((formatBits >>> (7 - i)) & 1) === 1;
    modules[8][size - 8 + i] = bit;
    isFunction[8][size - 8 + i] = true;
  }

  // Fixed dark module
  modules[size - 8][8] = true;
  isFunction[size - 8][8] = true;
}

function writeVersionInfo(
  modules: boolean[][],
  isFunction: boolean[][],
  size: number,
  version: number
): void {
  if (version < 7) return;
  let rem = version << 12;
  for (let i = 17; i >= 12; i--) {
    if ((rem >>> i) & 1) {
      rem ^= 0x1f25 << (i - 12);
    }
  }
  const bits = (version << 12) | rem;

  for (let i = 0; i < 18; i++) {
    const isDark = ((bits >>> i) & 1) === 1;
    const a = size - 11 + (i % 3);
    const b = Math.floor(i / 3);
    // Bottom-left block
    modules[a][b] = isDark;
    isFunction[a][b] = true;
    // Top-right block
    modules[b][a] = isDark;
    isFunction[b][a] = true;
  }
}

function shouldFlipMask(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0:
      return (r + c) % 2 === 0;
    case 1:
      return r % 2 === 0;
    case 2:
      return c % 3 === 0;
    case 3:
      return (r + c) % 3 === 0;
    case 4:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5:
      return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6:
      return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default:
      return false;
  }
}

function evaluatePenalty(modules: boolean[][], size: number): number {
  let penalty = 0;

  // Rule 1: 5+ consecutive same-colored modules in rows and columns
  for (let r = 0; r < size; r++) {
    let runColor = modules[r][0];
    let runLen = 1;
    for (let c = 1; c < size; c++) {
      if (modules[r][c] === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = modules[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }

  for (let c = 0; c < size; c++) {
    let runColor = modules[0][c];
    let runLen = 1;
    for (let r = 1; r < size; r++) {
      if (modules[r][c] === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = modules[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }

  // Rule 2: 2x2 blocks of the same color
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const color = modules[r][c];
      if (
        color === modules[r][c + 1] &&
        color === modules[r + 1][c] &&
        color === modules[r + 1][c + 1]
      ) {
        penalty += 3;
      }
    }
  }

  // Rule 3: Finder-like 1:1:3:1:1 patterns with 4 light modules on either side
  const patternA = [true, false, true, true, true, false, true, false, false, false, false];
  const patternB = [false, false, false, false, true, false, true, true, true, false, true];

  for (let r = 0; r < size; r++) {
    for (let c = 0; c <= size - 11; c++) {
      let matchA = true;
      let matchB = true;
      for (let k = 0; k < 11; k++) {
        const val = modules[r][c + k];
        if (val !== patternA[k]) matchA = false;
        if (val !== patternB[k]) matchB = false;
      }
      if (matchA || matchB) penalty += 40;
    }
  }

  for (let c = 0; c < size; c++) {
    for (let r = 0; r <= size - 11; r++) {
      let matchA = true;
      let matchB = true;
      for (let k = 0; k < 11; k++) {
        const val = modules[r + k][c];
        if (val !== patternA[k]) matchA = false;
        if (val !== patternB[k]) matchB = false;
      }
      if (matchA || matchB) penalty += 40;
    }
  }

  // Rule 4: Dark/light balance
  let darkCount = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r][c]) darkCount++;
    }
  }
  const total = size * size;
  const deviation = Math.abs((darkCount * 100) / total - 50);
  penalty += Math.floor(deviation / 5) * 10;

  return penalty;
}

function buildMatrixRuns(modules: boolean[][], size: number): QrMatrixRun[] {
  const runs: QrMatrixRun[] = [];
  for (let row = 0; row < size; row++) {
    let col = 0;
    while (col < size) {
      if (!modules[row][col]) {
        col++;
        continue;
      }
      const startCol = col;
      while (col < size && modules[row][col]) {
        col++;
      }
      runs.push({ row, col: startCol, length: col - startCol });
    }
  }
  return runs;
}

/**
 * Generate a scannable QR code matrix for any non-empty UTF-8 string (up to ~213 bytes).
 * Returns null if the input is empty or exceeds Version 10 capacity.
 */
export function generateQrMatrix(rawText: string): QrMatrixResult | null {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return null;
  }

  const utf8Bytes = new TextEncoder().encode(trimmed);
  const spec = selectVersionSpec(utf8Bytes.length);
  if (!spec) {
    return null;
  }

  const size = spec.size;
  const dataCodewords = encodeDataCodewords(utf8Bytes, spec);
  const finalCodewords = buildFinalCodewords(dataCodewords, spec);

  const baseModules: boolean[][] = Array.from({ length: size }, () =>
    Array<boolean>(size).fill(false)
  );
  const isFunction: boolean[][] = Array.from({ length: size }, () =>
    Array<boolean>(size).fill(false)
  );

  // 1. Timing patterns
  for (let i = 0; i < size; i++) {
    const isDark = i % 2 === 0;
    baseModules[6][i] = isDark;
    isFunction[6][i] = true;
    baseModules[i][6] = isDark;
    isFunction[i][6] = true;
  }

  // 2. Three Finder Patterns + Separators
  placeFinderPattern(baseModules, isFunction, 3, 3, size);
  placeFinderPattern(baseModules, isFunction, 3, size - 4, size);
  placeFinderPattern(baseModules, isFunction, size - 4, 3, size);

  // 3. Alignment Patterns
  for (const r of spec.alignments) {
    for (const c of spec.alignments) {
      if (isFunction[r][c]) continue;
      placeAlignmentPattern(baseModules, isFunction, r, c);
    }
  }

  // 4. Reserve Format Info & Write Version Info (Versions 7–10)
  writeFormatInfo(baseModules, isFunction, size, 0);
  writeVersionInfo(baseModules, isFunction, size, spec.version);

  // 5. Place data + EC bits in standard zig-zag order
  let bitIndex = 0;
  const totalBits = finalCodewords.length * 8;
  let upward = true;

  for (let rightCol = size - 1; rightCol >= 1; rightCol -= 2) {
    if (rightCol === 6) {
      rightCol = 5;
    }
    for (let step = 0; step < size; step++) {
      const row = upward ? size - 1 - step : step;
      for (let colOffset = 0; colOffset < 2; colOffset++) {
        const col = rightCol - colOffset;
        if (isFunction[row][col]) continue;
        let isDark = false;
        if (bitIndex < totalBits) {
          const byte = finalCodewords[bitIndex >>> 3];
          isDark = ((byte >>> (7 - (bitIndex & 7))) & 1) === 1;
          bitIndex++;
        }
        baseModules[row][col] = isDark;
      }
    }
    upward = !upward;
  }

  // 6. Evaluate all 8 mask patterns and select the lowest-penalty matrix
  let bestMask = 0;
  let bestPenalty = Number.POSITIVE_INFINITY;
  let bestModules = baseModules;

  for (let mask = 0; mask < 8; mask++) {
    const candidate = baseModules.map((row, r) =>
      row.map((val, c) =>
        isFunction[r][c] ? val : shouldFlipMask(mask, r, c) ? !val : val
      )
    );
    writeFormatInfo(candidate, isFunction, size, mask);
    const penalty = evaluatePenalty(candidate, size);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMask = mask;
      bestModules = candidate;
    }
  }

  // Ensure format info matches winning mask cleanly
  writeFormatInfo(bestModules, isFunction, size, bestMask);

  return {
    version: spec.version,
    size,
    modules: bestModules,
    runs: buildMatrixRuns(bestModules, size),
  };
}
