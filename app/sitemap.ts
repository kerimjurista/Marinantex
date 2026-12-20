import type { MetadataRoute } from 'next';
export default function sitemap(): MetadataRoute.Sitemap {
  return ['/', '/bilgi'].map(path=>({url:'https://lexlieu.vercel.app'+path}));
}
