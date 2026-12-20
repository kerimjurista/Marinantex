import type { MetadataRoute } from 'next';
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {userAgent:'*', allow:['/$','/bilgi','/_next/static/','/tour/','/brand/','/fonts/','/icon.svg'], disallow:'/'},
    sitemap:'https://lexlieu.vercel.app/sitemap.xml',
  };
}
