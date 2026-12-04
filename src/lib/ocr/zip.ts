// Minimal store-only ZIP writer (no compression; JPEGs are already compressed).
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let index = 0; index < data.length; index += 1) {
    crc = CRC_TABLE[(crc ^ data[index]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date: Date): { time: number; date: number } {
  const time =
    (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const day =
    ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { time, date: day };
}

export interface ZipSource {
  name: string;
  data: Uint8Array;
  date?: Date;
}

export function zipStream(
  sources: AsyncIterable<ZipSource> | Iterable<ZipSource>,
): ReadableStream<Uint8Array> {
  // The central directory metadata is small; only file bytes are streamed.
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const central: Uint8Array[] = [];
      let offset = 0;
      try {
        for await (const source of sources as AsyncIterable<ZipSource>) {
          const name = new TextEncoder().encode(source.name);
          const { time, date } = dosDateTime(source.date ?? new Date());
          const crc = crc32(source.data);
          const size = source.data.length;
          const local = new Uint8Array(30 + name.length);
          const localView = new DataView(local.buffer);
          localView.setUint32(0, 0x04034b50, true);
          localView.setUint16(4, 20, true);
          localView.setUint16(6, 0, true);
          localView.setUint16(8, 0, true);
          localView.setUint16(10, time, true);
          localView.setUint16(12, date, true);
          localView.setUint32(14, crc, true);
          localView.setUint32(18, size, true);
          localView.setUint32(22, size, true);
          localView.setUint16(26, name.length, true);
          localView.setUint16(28, 0, true);
          local.set(name, 30);
          controller.enqueue(local);
          controller.enqueue(source.data);

          const record = new Uint8Array(46 + name.length);
          const recordView = new DataView(record.buffer);
          recordView.setUint32(0, 0x02014b50, true);
          recordView.setUint16(4, 20, true);
          recordView.setUint16(6, 20, true);
          recordView.setUint16(8, 0, true);
          recordView.setUint16(10, 0, true);
          recordView.setUint16(12, time, true);
          recordView.setUint16(14, date, true);
          recordView.setUint32(16, crc, true);
          recordView.setUint32(20, size, true);
          recordView.setUint32(24, size, true);
          recordView.setUint16(28, name.length, true);
          recordView.setUint16(30, 0, true);
          recordView.setUint16(32, 0, true);
          recordView.setUint16(34, 0, true);
          recordView.setUint16(36, 0, true);
          recordView.setUint32(38, 0, true);
          recordView.setUint32(42, offset, true);
          record.set(name, 46);
          central.push(record);
          offset += local.length + size;
        }
        const centralOffset = offset;
        let centralSize = 0;
        for (const record of central) {
          controller.enqueue(record);
          centralSize += record.length;
        }
        const end = new Uint8Array(22);
        const endView = new DataView(end.buffer);
        endView.setUint32(0, 0x06054b50, true);
        endView.setUint16(8, central.length, true);
        endView.setUint16(10, central.length, true);
        endView.setUint32(12, centralSize, true);
        endView.setUint32(16, centralOffset, true);
        controller.enqueue(end);
        controller.close();
      } catch (error) {
        controller.error(error);
      }
    },
  });
}
