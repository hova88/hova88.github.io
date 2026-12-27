// Self-contained fixtures. These files never need a network, commercial book
// or a recording from someone's device.
export function makeMobi({
  markup = '<img recindex="2"><img recindex="1">',
  images = [],
  locked = false,
  compression = 1,
  extra = []
} = {}) {
  const first = Buffer.alloc(256)
  const text = Buffer.from(markup)
  first.writeUInt16BE(compression, 0)
  first.writeUInt32BE(text.length, 4)
  first.writeUInt16BE(1, 8)
  first.writeUInt16BE(4096, 10)
  first.writeUInt16BE(locked ? 1 : 0, 12)
  first.write('MOBI', 16)
  first.writeUInt32BE(232, 20)
  first.writeUInt32BE(65001, 28)
  first.writeUInt32BE(6, 36)
  first.writeUInt32BE(images.length ? 2 + extra.length : 0xffffffff, 108)
  first.writeUInt32BE(2, 112)
  first.writeUInt32BE(extra.length, 116)
  const records = [first, text, ...extra, ...images]
  const db = Buffer.alloc(80 + 8 * records.length)
  db.write('BOOKMOBI', 60)
  db.writeUInt16BE(records.length, 76)
  let off = db.length
  for (const [i, part] of records.entries()) {
    db.writeUInt32BE(off, 78 + i * 8)
    off += part.length
  }
  return Buffer.concat([db, ...records])
}
export function makePdf(colors = ['1 0 0', '0 1 0', '0 0 1'], draw) {
  const kids = colors.map((_, i) => 3 + i * 2 + ' 0 R')
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + kids.length + ' >>'
  ]
  for (const color of colors) {
    objects.push(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 900] /Resources << >> /Contents ' +
        (objects.length + 2) +
        ' 0 R >>'
    )
    const content = draw
      ? draw(color)
      : color +
        ' rg 0 0 600 900 re f\n1 1 1 rg 60 450 480 300 re f\n0 0 0 rg 95 490 410 220 re f\n' +
        color +
        ' rg 150 540 300 120 re f\n'
    objects.push('<< /Length ' + content.length + ' >>\nstream\n' + content + 'endstream')
  }
  let out = '%PDF-1.4\n'
  const entries = ['0000000000 65535 f \n']
  for (const [i, obj] of objects.entries()) {
    entries.push(String(out.length).padStart(10, '0') + ' 00000 n \n')
    out += i + 1 + ' 0 obj\n' + obj + '\nendobj\n'
  }
  const xref = out.length
  out +=
    'xref\n0 ' +
    entries.length +
    '\n' +
    entries.join('') +
    'trailer\n<< /Size ' +
    entries.length +
    ' /Root 1 0 R >>\nstartxref\n' +
    xref +
    '\n%%EOF\n'
  return Buffer.from(out)
}
