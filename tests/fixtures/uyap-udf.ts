import { crc32, deflateRawSync } from "node:zlib";

/**
 * UYAP Editör dosyalarıyla aynı yapıda, uydurma içerikli örnek: sıkıştırılmış ZIP,
 * boyutları yerel başlıkta olmayan girdiler, antet, altbilgi, sekme durağı, liste
 * ve iç içe tablo. Gerçek dosya metni içermez.
 */
export function zipLikeUyap(entries: Record<string, string>): Uint8Array {
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, value] of Object.entries(entries)) {
    const data = Buffer.from(value, "utf8");
    const packed = deflateRawSync(data);
    const nameBytes = Buffer.from(name, "utf8");
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0x808, 6);
    header.writeUInt16LE(8, 8);
    header.writeUInt16LE(nameBytes.length, 26);
    const descriptor = Buffer.alloc(16);
    descriptor.writeUInt32LE(0x08074b50, 0);
    descriptor.writeUInt32LE(crc32(data), 4);
    descriptor.writeUInt32LE(packed.length, 8);
    descriptor.writeUInt32LE(data.length, 12);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(0x808, 8);
    entry.writeUInt16LE(8, 10);
    descriptor.copy(entry, 16, 4);
    entry.writeUInt16LE(nameBytes.length, 28);
    entry.writeUInt32LE(offset, 42);
    const parts = [header, nameBytes, packed, descriptor];
    local.push(...parts);
    central.push(entry, nameBytes);
    offset += parts.reduce((sum, part) => sum + part.length, 0);
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(entries).length, 8);
  end.writeUInt16LE(Object.keys(entries).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...local, directory, end]));
}

/** Metin parçalarını sırayla ortak alana yazar, her parçaya konumunu verir. */
export function uyapContentXml(): { xml: string; text: string } {
  let text = "";
  const run = (value: string, attrs = "", tag = "content") => {
    const startOffset = text.length;
    text += value;
    return `<${tag} ${attrs} startOffset="${startOffset}" length="${value.length}" />`;
  };
  const paragraph = (attrs: string, ...runs: string[]) => `<paragraph ${attrs}>${runs.join("")}</paragraph>`;

  const header = `<header background="-1" foreground="-16777216" startPage="1">${paragraph(
    'Alignment="1"',
    run("ÖRNEK HUKUK BÜROSU\n", 'size="24" bold="true"'),
  )}</header>`;
  const body = [
    paragraph('Alignment="1" SpaceBelow="6.0"', run("ÖRNEK MAHKEMESİ’NE\n", 'bold="true"')),
    paragraph(
      'Alignment="3" LeftIndent="85.0" Hanging="85.0" TabSet="85.0:0:0"',
      run("DAVACI", 'bold="true"'),
      run("\t", "", "tab"),
      run(": Deneme <Kişi> & Ortağı\n", 'foreground="-65536"'),
    ),
    paragraph(
      'Numbered="true" ListId="1" ListLevel="1" NumberType="NUMBER_TYPE_NUMBER_PARANTHESE" LeftIndent="25.0"',
      run("Birinci talep\n"),
    ),
    paragraph(
      'Numbered="true" ListId="1" ListLevel="1" NumberType="NUMBER_TYPE_NUMBER_PARANTHESE" LeftIndent="25.0"',
      run("İkinci talep\n"),
    ),
    `<table tableName="Sabit" columnCount="1" columnSpans="200" border="borderCell"><row rowName="row1" rowType="dataRow"><cell><table tableName="Sabit" columnCount="2" columnSpans="120,80" border="borderCell"><row rowName="row1" rowType="dataRow"><cell>${paragraph("", run("Kalem\n"))}</cell><cell>${paragraph("", run("Tutar\n"))}</cell></row></table></cell></row></table>`,
    paragraph('Alignment="2" LineSpacing="0.5"', run("Saygılarımla\n", 'italic="true"')),
  ];
  const footer = `<footer background="-1" foreground="-16777216" pageNumber-spec="BSP32_40" pageNumber-color="-16777216" pageNumber-fontFace="Arial" pageNumber-fontSize="11" pageNumber-foreStr="" pageNumber-pageStartNumStr="1" pageNumber-seperator="/">${paragraph("", run("Örnek altbilgi\n"))}</footer>`;
  text += "\n";
  const xml = `<?xml version="1.0" encoding="UTF-8" ?><template format_id="1.8"><content><![CDATA[${text}]]></content><properties><pageFormat mediaSizeName="1" leftMargin="50.5" rightMargin="42.5" topMargin="42.5" bottomMargin="42.5" paperOrientation="1" headerFOffset="20.0" footerFOffset="20.0" /></properties><elements resolver="hvl-default">${header}${body.join("")}${footer}</elements><styles><style name="default" description="Geçerli" family="Dialog" size="12" bold="false" italic="false" foreground="-13421773" /><style name="hvl-default" family="Times New Roman" size="12" description="Gövde" /></styles></template>`;
  return { xml, text };
}
