// Belge bilgisi alanları. Arayüz de kullanır; bu yüzden pdf-lib'e bağlı değildir.
export const METADATA_FIELDS = ['title', 'author', 'subject', 'keywords', 'creator', 'producer'] as const;
export type MetadataField = (typeof METADATA_FIELDS)[number];
export type PdfMetadata = Partial<Record<MetadataField, string>>;
