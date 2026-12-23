import { Document, Page, Text, Link, Font, pdf } from '@react-pdf/renderer';
import { sourceLink } from '@/lib/hukuk-ai/export';

export async function createPetitionPdf(title: string, content: string, formatted = false) {
  Font.register({
    family: 'PetitionSans',
    src: window.location.origin + '/fonts/LiberationSans-Regular.ttf',
  });
  // Liberation Sans'ta ₺ gibi işaretler yoktur.
  Font.register({
    family: 'LexlieuSymbols',
    src: window.location.origin + '/fonts/LexlieuSymbols-Regular.ttf',
  });
  return pdf(
    <Document title={title}>
      <Page size="A4" style={{ padding: 56, fontFamily: ['PetitionSans', 'LexlieuSymbols'], fontSize: 11, lineHeight: 1.55 }}>
        {formatted && <Text style={{ fontSize: 18, marginBottom: 18, color: '#154b4b' }}>{title}</Text>}
        {formatted && (
          <Text
            fixed
            style={{
              position: 'absolute',
              bottom: 26,
              left: 56,
              right: 56,
              color: '#536375',
              fontSize: 9,
              textAlign: 'right',
            }}
            render={({ pageNumber, totalPages }) => 'Lexlieu   /   ' + pageNumber + '   /   ' + totalPages}
          />
        )}
        {content.split(/\r?\n/).map((line, index) => {
          const link = formatted ? sourceLink(line) : null;
          return (
            <Text key={index} orphans={2} widows={2}>
              {link ? <Link src={link.url}>{link.label}</Link> : line || ' '}
            </Text>
          );
        })}
      </Page>
    </Document>,
  ).toBlob();
}
