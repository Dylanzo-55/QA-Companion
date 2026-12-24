// Small, dependency-free XLSX reader for browser extensions.
// It supports the workbook features needed by QA plans: the first worksheet,
// shared strings, inline strings, numeric values, and cached formula values.

const ZIP_EOCD = 0x06054b50;
const ZIP_CENTRAL = 0x02014b50;
const ZIP_LOCAL = 0x04034b50;

const u16 = (view, offset) => view.getUint16(offset, true);
const u32 = (view, offset) => view.getUint32(offset, true);

async function inflateRaw(bytes) {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("This browser does not support native XLSX decompression.");
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function readZipEntries(buffer) {
  const view = new DataView(buffer);
  let eocd = -1;
  for (let offset = view.byteLength - 22; offset >= 0; offset -= 1) {
    if (u32(view, offset) === ZIP_EOCD) { eocd = offset; break; }
  }
  if (eocd < 0) throw new Error("The selected file is not a valid XLSX workbook.");

  const decoder = new TextDecoder();
  const count = u16(view, eocd + 10);
  const centralOffset = u32(view, eocd + 16);
  const entries = new Map();
  let cursor = centralOffset;

  for (let i = 0; i < count; i += 1) {
    if (u32(view, cursor) !== ZIP_CENTRAL) throw new Error("The XLSX central directory is invalid.");
    const method = u16(view, cursor + 10);
    const compressedSize = u32(view, cursor + 20);
    const fileNameLength = u16(view, cursor + 28);
    const extraLength = u16(view, cursor + 30);
    const commentLength = u16(view, cursor + 32);
    const localOffset = u32(view, cursor + 42);
    const name = decoder.decode(new Uint8Array(buffer, cursor + 46, fileNameLength));
    const localNameLength = u16(view, localOffset + 26);
    const localExtraLength = u16(view, localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = new Uint8Array(buffer, dataStart, compressedSize);
    const data = method === 0 ? compressed : method === 8 ? await inflateRaw(compressed) : null;
    if (!data) throw new Error(`Unsupported XLSX compression for ${name}.`);
    entries.set(name, data);
    cursor += 46 + fileNameLength + extraLength + commentLength;
  }
  return entries;
}

function xmlText(element) {
  return [...element.getElementsByTagNameNS("*", "t")].map((node) => node.textContent || "").join("");
}

function columnIndex(reference) {
  const letters = reference.match(/[A-Z]+/i)?.[0] || "A";
  return [...letters.toUpperCase()].reduce((result, letter) => result * 26 + letter.charCodeAt(0) - 64, 0) - 1;
}

function worksheetToRows(xml, sharedStrings) {
  const document = new DOMParser().parseFromString(xml, "application/xml");
  if (document.querySelector("parsererror")) throw new Error("The first worksheet could not be read.");
  return [...document.getElementsByTagNameNS("*", "row")].map((row) => {
    const cells = [];
    [...row.getElementsByTagNameNS("*", "c")].forEach((cell) => {
      const index = columnIndex(cell.getAttribute("r") || "A1");
      const type = cell.getAttribute("t");
      const valueNode = cell.getElementsByTagNameNS("*", "v")[0];
      let value = valueNode?.textContent || "";
      if (type === "s") value = sharedStrings[Number(value)] || "";
      if (type === "inlineStr") value = xmlText(cell);
      cells[index] = value;
    });
    return cells.map((value) => value ?? "");
  });
}

async function parseXlsxFile(file) {
  const entries = await readZipEntries(await file.arrayBuffer());
  const decoder = new TextDecoder();
  const sharedDocument = entries.has("xl/sharedStrings.xml")
    ? new DOMParser().parseFromString(decoder.decode(entries.get("xl/sharedStrings.xml")), "application/xml")
    : null;
  const sharedStrings = sharedDocument
    ? [...sharedDocument.getElementsByTagNameNS("*", "si")].map(xmlText)
    : [];
  const sheet = entries.get("xl/worksheets/sheet1.xml");
  if (!sheet) throw new Error("The workbook does not contain a first worksheet.");
  return worksheetToRows(decoder.decode(sheet), sharedStrings);
}

window.parseXlsxFile = parseXlsxFile;
