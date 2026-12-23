// Ruta Privacy Shield v0.9.3 — Zero-Dependency Browser & Node 20+ ZIP / XLSX / DOCX Masker
// Uses native Web Streams (DecompressionStream / CompressionStream 'deflate-raw') — 0 external libs, 0 bytes to servers.

import { mask, unmask } from './index.mjs';

// Standard IEEE 802.3 CRC32 table
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[i] = c >>> 0;
}

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function streamTransform(bytes, ctor) {
  const ds = new ctor('deflate-raw');
  const writer = ds.writable.getWriter();
  writer.write(bytes);
  writer.close();
  const chunks = [];
  const reader = ds.readable.getReader();
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const ch of chunks) {
    out.set(ch, offset);
    offset += ch.length;
  }
  return out;
}

export async function readZip(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dec = new TextDecoder('utf-8');

  // Locate End of Central Directory (EOCD: 0x06054b50)
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Invalid ZIP/XLSX/DOCX archive (EOCD not found)');

  const cdCount = view.getUint16(eocd + 10, true);
  let cdOffset = view.getUint32(eocd + 16, true);
  const entries = [];

  for (let i = 0; i < cdCount; i++) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const method = view.getUint16(cdOffset + 10, true);
    const compSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localOffset = view.getUint32(cdOffset + 42, true);
    const name = dec.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    // Read local header to find exact data start
    const lNameLen = view.getUint16(localOffset + 26, true);
    const lExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const rawData = bytes.subarray(dataStart, dataStart + compSize);

    let data;
    if (name.endsWith('/')) {
      data = new Uint8Array(0);
    } else if (method === 0) {
      data = new Uint8Array(rawData);
    } else if (method === 8) {
      data = await streamTransform(rawData, DecompressionStream);
    } else {
      // Unsupported compression method — keep raw entry untouched
      entries.push({ name, data: new Uint8Array(rawData), rawMethod: method });
      continue;
    }
    entries.push({ name, data });
  }
  return entries;
}

export async function writeZip(entries) {
  const enc = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.name);
    const data = entry.data instanceof Uint8Array ? entry.data : enc.encode(String(entry.data));
    const isDir = entry.name.endsWith('/');
    const crc = isDir ? 0 : crc32(data);
    let comp = data;
    let method = 0;

    if (!isDir && data.length > 64 && typeof CompressionStream === 'function') {
      const deflated = await streamTransform(data, CompressionStream);
      if (deflated.length < data.length) {
        comp = deflated;
        method = 8;
      }
    }

    const lh = new Uint8Array(30 + nameBytes.length);
    const lhv = new DataView(lh.buffer);
    lhv.setUint32(0, 0x04034b50, true);
    lhv.setUint16(4, 20, true);
    lhv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lhv.setUint16(8, method, true);
    lhv.setUint32(14, crc, true);
    lhv.setUint32(18, comp.length, true);
    lhv.setUint32(22, data.length, true);
    lhv.setUint16(26, nameBytes.length, true);
    lh.set(nameBytes, 30);

    localParts.push(lh, comp);

    const ch = new Uint8Array(46 + nameBytes.length);
    const chv = new DataView(ch.buffer);
    chv.setUint32(0, 0x02014b50, true);
    chv.setUint16(4, 20, true);
    chv.setUint16(6, 20, true);
    chv.setUint16(8, 0x0800, true);
    chv.setUint16(10, method, true);
    chv.setUint32(16, crc, true);
    chv.setUint32(20, comp.length, true);
    chv.setUint32(24, data.length, true);
    chv.setUint16(28, nameBytes.length, true);
    chv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);
    centralParts.push(ch);

    offset += lh.length + comp.length;
  }

  let cdSize = 0;
  for (const p of centralParts) cdSize += p.length;

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const totalLen = offset + cdSize + 22;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const p of localParts) { out.set(p, pos); pos += p.length; }
  for (const p of centralParts) { out.set(p, pos); pos += p.length; }
  out.set(eocd, pos);
  return out;
}

const TEXT_EXT_RE = /\.(?:txt|md|csv|tsv|json|yaml|yml|xml|env|log|ini|cfg|conf|sql|py|ts|tsx|js|jsx|mjs|cjs|php|java|go|rs|rb|cs|cpp|c|h|html|css|sh|ruta)$/i;
const OFFICE_XML_RE = /^(?:xl\/sharedStrings\.xml|xl\/worksheets\/sheet\d+\.xml|word\/document\.xml|word\/header\d*\.xml|word\/footer\d*\.xml|word\/_rels\/document\.xml\.rels|docProps\/core\.xml)$/i;

function isOfficeArchive(filename) {
  return /\.(?:xlsx|docx)$/i.test(filename || '');
}

function escapeXml(str) {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function unescapeXml(str) {
  return String(str).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}

function maskDocxParagraphs(xml, opts, state) {
  // Word splits single URLs / names across multiple <w:t> runs (proofErr, formatting).
  // Join all <w:t> text inside each <w:p> paragraph, mask the full text, and write back cleanly!
  return xml.replace(/<w:p\b[\s\S]*?<\/w:p>/g, (para) => {
    const tRegex = /(<w:t\b[^>]*>)([\s\S]*?)(<\/w:t>)/g;
    const runs = [];
    let m;
    while ((m = tRegex.exec(para)) !== null) {
      runs.push({ full: m[0], open: m[1], text: unescapeXml(m[2]), close: m[3], index: m.index });
    }
    if (!runs.length) return para;

    const joined = runs.map((r) => r.text).join('');
    if (!joined.trim()) return para;

    const res = mask(joined, { ...opts, vault: state.vault });
    state.vault = res.vault;
    if (res.stats.totalMasked === 0) return para;

    state.totalMasked += res.stats.totalMasked;
    for (const [k, v] of Object.entries(res.stats.byCategory || {})) {
      state.byCategory[k] = (state.byCategory[k] || 0) + v;
    }
    for (const it of res.items || []) state.itemsMap.set(it.original, it);

    // Put masked paragraph text into the first <w:t> (with xml:space="preserve") and empty subsequent runs
    let out = para;
    for (let i = runs.length - 1; i >= 0; i--) {
      const r = runs[i];
      let openTag = r.open;
      if (i === 0 && !openTag.includes('xml:space')) {
        openTag = openTag.replace('<w:t', '<w:t xml:space="preserve"');
      }
      const newBody = i === 0 ? escapeXml(res.maskedText) : '';
      out = out.slice(0, r.index) + openTag + newBody + r.close + out.slice(r.index + r.full.length);
    }
    return out;
  });
}

function maskRelsTargets(xml, opts, state) {
  return xml.replace(/(Target=")(https?:\/\/[^"]+)(")/gi, (all, pre, url, post) => {
    const res = mask(url, { ...opts, vault: state.vault });
    state.vault = res.vault;
    if (res.stats.totalMasked === 0) return all;
    state.totalMasked += res.stats.totalMasked;
    for (const [k, v] of Object.entries(res.stats.byCategory || {})) {
      state.byCategory[k] = (state.byCategory[k] || 0) + v;
    }
    for (const it of res.items || []) state.itemsMap.set(it.original, it);
    return pre + escapeXml(res.maskedText) + post;
  });
}

function maskXmlTextNodes(xml, opts, state, entryName = '') {
  if (/^word\/_rels\//i.test(entryName)) {
    return maskRelsTargets(xml, opts, state);
  }
  if (/^word\/(?:document|header\d*|footer\d*)\.xml$/i.test(entryName)) {
    return maskDocxParagraphs(xml, opts, state);
  }
  // Split strictly into XML tags vs text nodes so XML tags/attributes are NEVER corrupted
  const parts = xml.split(/(<[^>]+>)/g);
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!p || p.startsWith('<')) continue;
    const res = mask(p, { ...opts, vault: state.vault });
    state.vault = res.vault;
    if (res.stats.totalMasked > 0) {
      parts[i] = res.maskedText;
      state.totalMasked += res.stats.totalMasked;
      for (const [k, v] of Object.entries(res.stats.byCategory || {})) {
        state.byCategory[k] = (state.byCategory[k] || 0) + v;
      }
      for (const it of res.items || []) state.itemsMap.set(it.original, it);
    }
  }
  return parts.join('');
}

export async function maskZipArchive(buffer, filename = 'archive.zip', options = {}) {
  const entries = await readZip(buffer);
  const office = isOfficeArchive(filename);
  const dec = new TextDecoder('utf-8');
  const enc = new TextEncoder();

  const state = {
    vault: options.vault || { version: 1, style: options.style || 'brackets', entries: {} },
    totalMasked: 0,
    byCategory: {},
    itemsMap: new Map(),
  };

  let filesProcessed = 0;
  let filesMasked = 0;
  const previewLines = [];
  const outEntries = [];

  for (const entry of entries) {
    if (entry.name.endsWith('/') || entry.rawMethod) {
      outEntries.push(entry);
      continue;
    }
    const baseName = entry.name.split('/').pop() || '';
    const isTarget = office
      ? OFFICE_XML_RE.test(entry.name)
      : (TEXT_EXT_RE.test(entry.name) || baseName === '.env' || baseName.startsWith('.env.'));

    if (!isTarget) {
      outEntries.push(entry);
      continue;
    }

    filesProcessed++;
    const text = dec.decode(entry.data);
    let maskedText;
    const before = state.totalMasked;

    if (office) {
      maskedText = maskXmlTextNodes(text, options, state, entry.name);
    } else {
      const res = mask(text, { ...options, vault: state.vault });
      state.vault = res.vault;
      maskedText = res.maskedText;
      state.totalMasked += res.stats.totalMasked;
      for (const [k, v] of Object.entries(res.stats.byCategory || {})) {
        state.byCategory[k] = (state.byCategory[k] || 0) + v;
      }
      for (const it of res.items || []) state.itemsMap.set(it.original, it);
    }

    const delta = state.totalMasked - before;
    if (delta > 0) {
      filesMasked++;
      previewLines.push(`✔ ${entry.name} — ${delta} masked`);
    } else {
      previewLines.push(`· ${entry.name} — clean`);
    }

    outEntries.push({ name: entry.name, data: enc.encode(maskedText) });
  }

  const zipBytes = await writeZip(outEntries);
  return {
    bytes: zipBytes,
    filename: `masked-${filename}`,
    vault: state.vault,
    items: [...state.itemsMap.values()],
    preview: `# ${filename} (${filesProcessed} text/XML files scanned, ${filesMasked} masked)\n` + previewLines.slice(0, 40).join('\n'),
    stats: {
      filesTotal: entries.length,
      filesProcessed,
      filesMasked,
      totalMasked: state.totalMasked,
      uniqueEntities: Object.keys(state.vault.entries || {}).length,
      byCategory: state.byCategory,
    },
  };
}

export async function unmaskZipArchive(buffer, vault, filename = 'masked.zip') {
  const entries = await readZip(buffer);
  const office = isOfficeArchive(filename);
  const dec = new TextDecoder('utf-8');
  const enc = new TextEncoder();
  let restoredCount = 0;
  const outEntries = [];

  for (const entry of entries) {
    if (entry.name.endsWith('/') || entry.rawMethod) {
      outEntries.push(entry);
      continue;
    }
    const baseName = entry.name.split('/').pop() || '';
    const isTarget = office
      ? OFFICE_XML_RE.test(entry.name)
      : (TEXT_EXT_RE.test(entry.name) || baseName === '.env' || baseName.startsWith('.env.'));

    if (!isTarget) {
      outEntries.push(entry);
      continue;
    }

    const text = dec.decode(entry.data);
    const res = unmask(text, vault);
    restoredCount += res.restoredCount;
    outEntries.push({ name: entry.name, data: enc.encode(res.restoredText) });
  }

  const zipBytes = await writeZip(outEntries);
  return {
    bytes: zipBytes,
    filename: filename.replace(/^masked-/, 'restored-'),
    restoredCount,
  };
}
