import fs from 'node:fs';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function createPngIco(png) {
  if (!Buffer.isBuffer(png) || png.length < 24 || !png.subarray(0, 8).equals(PNG_SIGNATURE) || png.toString('ascii', 12, 16) !== 'IHDR') {
    throw new Error('Icon renderer did not produce a valid PNG.');
  }
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  if (width !== 256 || height !== 256) throw new Error(`Expected a 256x256 icon, got ${width}x${height}.`);
  const header = Buffer.alloc(22);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  header.writeUInt8(0, 6);
  header.writeUInt8(0, 7);
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(png.length, 14);
  header.writeUInt32LE(22, 18);
  return Buffer.concat([header, png]);
}

export function inspectWindowsIco(file) {
  const data = Buffer.isBuffer(file) ? file : fs.readFileSync(file);
  if (data.length < 22 || data.readUInt16LE(0) !== 0 || data.readUInt16LE(2) !== 1) {
    throw new Error('Icon is not a valid Windows ICO file.');
  }
  const count = data.readUInt16LE(4);
  if (count < 1 || data.length < 6 + count * 16) throw new Error('Windows ICO directory is incomplete.');
  for (let index = 0; index < count; index++) {
    const entry = 6 + index * 16;
    const width = data.readUInt8(entry) || 256;
    const height = data.readUInt8(entry + 1) || 256;
    const size = data.readUInt32LE(entry + 8);
    const offset = data.readUInt32LE(entry + 12);
    if (width < 16 || height < 16 || size < 40 || offset < 6 + count * 16 || offset + size > data.length) {
      throw new Error('Windows ICO contains an invalid image entry.');
    }
    const image = data.subarray(offset, offset + size);
    if (image.subarray(0, 8).equals(PNG_SIGNATURE)) {
      if (image.readUInt32BE(16) !== width || image.readUInt32BE(20) !== height) throw new Error('PNG dimensions do not match the ICO entry.');
    } else if (image.readUInt32LE(0) < 40 || image.readInt32LE(4) !== width || Math.abs(image.readInt32LE(8)) < height) {
      throw new Error('Windows ICO bitmap dimensions are invalid.');
    }
  }
  return { entries: count, size: data.length };
}

export function inspectWindowsX64Executable(file) {
  const { data, machine } = inspectPe(file);
  if (machine !== 0x8664) throw new Error(`Expected an x64 Windows executable (machine 0x8664), got 0x${machine.toString(16)}.`);
  return { architecture: 'x64', size: data.length };
}

export function inspectWindowsNSISInstaller(file) {
  const { data, machine } = inspectPe(file);
  if (machine !== 0x14c) throw new Error(`Expected the NSIS x86 bootstrap (machine 0x14c) for its x64 payload, got 0x${machine.toString(16)}.`);
  return { bootstrap: 'x86 NSIS', payload: 'x64', size: data.length };
}

function inspectPe(file) {
  const data = Buffer.isBuffer(file) ? file : fs.readFileSync(file);
  if (data.length < 0x40 || data.toString('ascii', 0, 2) !== 'MZ') throw new Error('Installer is not a Windows PE executable (missing MZ header).');
  const offset = data.readUInt32LE(0x3c);
  if (offset < 0x40 || offset + 6 > data.length || data.toString('ascii', offset, offset + 4) !== 'PE\0\0') {
    throw new Error('Installer has an invalid Windows PE header.');
  }
  return { data, machine: data.readUInt16LE(offset + 4) };
}
