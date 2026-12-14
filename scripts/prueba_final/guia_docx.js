// Arma la guía en Word a partir de _guia.json (lo escribe guia.py).
//   node scripts/prueba_final/guia_docx.js <carpeta>
const fs = require('fs');
const path = require('path');
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ShadingType, AlignmentType,
  HeadingLevel, LevelFormat, BorderStyle, Footer, PageNumber, TableLayoutType,
} = require('docx');

const carpeta = process.argv[2];
const { bloques } = JSON.parse(fs.readFileSync(path.join(carpeta, '_guia.json'), 'utf8'));

const VERDE = '2E7D4F', FUENTE = 'Arial';
const ANCHO = 11906 - 2 * 1000; // A4 vertical, márgenes de 1000 DXA
const TONOS = { azul: ['EAF2FB', '2F6DB5'], verde: ['E7F5EC', VERDE], amarillo: ['FFF4D6', 'C98A00'] };
const borde = { style: BorderStyle.SINGLE, size: 4, color: 'C9CFCB' };
const bordes = { top: borde, bottom: borde, left: borde, right: borde };

function colorResultado(t) {
  if (/^INDECISO|EN ESPERA/.test(t)) return 'FFF0C2';
  if (/^NO /.test(t)) return 'F8D7DA';
  if (/^AVANZA|BECARIA/.test(t)) return 'D9F2E1';
  return null;
}

function celda(texto, ancho, { enc = false, fondo = null, negrita = false } = {}) {
  return new TableCell({
    width: { size: ancho, type: WidthType.DXA },
    borders: bordes,
    shading: enc ? { fill: VERDE, type: ShadingType.CLEAR, color: 'auto' } : fondo ? { fill: fondo, type: ShadingType.CLEAR, color: 'auto' } : undefined,
    margins: { top: 50, bottom: 50, left: 80, right: 80 },
    children: [new Paragraph({ children: [new TextRun({ text: String(texto ?? ''), font: FUENTE, size: 17, bold: enc || negrita, color: enc ? 'FFFFFF' : '1F2A24' })] })],
  });
}

function tabla(b) {
  const total = b.anchos.reduce((a, x) => a + x, 0);
  const anchos = b.anchos.map((x) => Math.floor((x / total) * ANCHO));
  anchos[anchos.length - 1] += ANCHO - anchos.reduce((a, x) => a + x, 0);
  const filas = [new TableRow({ tableHeader: true, cantSplit: true, children: b.enc.map((t, i) => celda(t, anchos[i], { enc: true })) })];
  for (const f of b.filas) {
    const res = b.marcar != null ? String(f[b.marcar] ?? '') : '';
    const fondoFila = /^INDECISO/.test(res) ? 'FFFAEB' : null;
    filas.push(new TableRow({
      cantSplit: true,
      children: f.map((t, i) => {
        const esRes = i === b.marcar;
        return celda(t, anchos[i], { fondo: esRes ? colorResultado(String(t)) : fondoFila, negrita: esRes });
      }),
    }));
  }
  return [new Table({ width: { size: ANCHO, type: WidthType.DXA }, columnWidths: anchos, layout: TableLayoutType.FIXED, rows: filas }), new Paragraph({ spacing: { after: 80 }, children: [] })];
}

function caja(b) {
  const [fondo, linea] = TONOS[b.tono] || TONOS.azul;
  const hijos = [];
  if (b.titulo) hijos.push(new Paragraph({ spacing: { after: 40 }, children: [new TextRun({ text: b.titulo, bold: true, font: FUENTE, size: 21, color: linea })] }));
  hijos.push(new Paragraph({ children: [new TextRun({ text: b.x, font: FUENTE, size: 21 })] }));
  const lado = { style: BorderStyle.SINGLE, size: 24, color: linea };
  const nada = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  return [new Table({
    width: { size: ANCHO, type: WidthType.DXA }, columnWidths: [ANCHO],
    rows: [new TableRow({ children: [new TableCell({
      width: { size: ANCHO, type: WidthType.DXA }, borders: { left: lado, top: nada, bottom: nada, right: nada },
      shading: { fill: fondo, type: ShadingType.CLEAR, color: 'auto' }, margins: { top: 100, bottom: 100, left: 160, right: 160 }, children: hijos,
    })] })],
  }), new Paragraph({ spacing: { after: 120 }, children: [] })];
}

const hijos = [];
let nuevaPagina = false;
bloques.forEach((b, i) => { const sigueSalto = bloques[i + 1]?.t === 'salto';
  if (b.t === 'titulo') {
    hijos.push(new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun(b.x)] }));
    hijos.push(new Paragraph({ spacing: { after: 240 }, border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: VERDE, space: 6 } },
      children: [new TextRun({ text: b.sub, font: FUENTE, size: 24, color: '5B6B61' })] }));
  } else if (b.t === 'h1') { hijos.push(new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: nuevaPagina, children: [new TextRun(b.x)] })); nuevaPagina = false; }
  else if (b.t === 'h2') hijos.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(b.x)] }));
  else if (b.t === 'p') hijos.push(new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: b.x, font: FUENTE, size: b.chico ? 18 : 22, color: b.chico ? '5B6B61' : undefined })] }));
  else if (b.t === 'ul') for (const x of b.x) hijos.push(new Paragraph({ numbering: { reference: 'vinetas', level: 0 }, spacing: { after: 60 }, children: [new TextRun({ text: x, font: FUENTE, size: 22 })] }));
  else if (b.t === 'caja') hijos.push(...caja(b).slice(0, sigueSalto ? 1 : 2));
  else if (b.t === 'tabla') hijos.push(...tabla(b).slice(0, sigueSalto ? 1 : 2));
  else if (b.t === 'salto') nuevaPagina = true;
});

const doc = new Document({
  creator: 'Plataforma de becas FCG',
  title: 'Guía de la prueba completa',
  styles: {
    default: { document: { run: { font: FUENTE, size: 22 } } },
    paragraphStyles: [
      { id: 'Title', name: 'Title', basedOn: 'Normal', next: 'Normal', run: { font: FUENTE, size: 44, bold: true, color: VERDE }, paragraph: { spacing: { before: 0, after: 80 }, keepNext: true } },
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FUENTE, size: 32, bold: true, color: VERDE }, paragraph: { spacing: { before: 120, after: 160 }, keepNext: true, outlineLevel: 0 } },
      { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FUENTE, size: 25, bold: true, color: '1F2A24' }, paragraph: { spacing: { before: 240, after: 100 }, keepNext: true, outlineLevel: 1 } },
    ],
  },
  numbering: { config: [{ reference: 'vinetas', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 500, hanging: 260 } } } }] }] },
  sections: [{
    properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1000, bottom: 1000, left: 1000, right: 1000 } } },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [
      new TextRun({ text: 'Prueba completa · Plataforma de becas FCG · página ', font: FUENTE, size: 16, color: '8A968F' }),
      new TextRun({ children: [PageNumber.CURRENT], font: FUENTE, size: 16, color: '8A968F' }),
    ] })] }) },
    children: hijos,
  }],
});

Packer.toBuffer(doc).then((buf) => {
  const ruta = path.join(carpeta, '00_GUIA_de_la_prueba.docx');
  fs.writeFileSync(ruta, buf);
  fs.unlinkSync(path.join(carpeta, '_guia.json'));
  console.log('escrito', ruta);
});
