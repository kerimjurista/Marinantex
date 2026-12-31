import type { NextConfig } from 'next';
import path from 'path';
import { SITE_POLICY } from './lib/site/policy';

const mailWorkspaceProxyTarget =
  process.env.MAIL_WORKSPACE_PROXY_TARGET?.trim() ||
  process.env.MAIL_WORKSPACE_URL?.trim() ||
  'http://localhost:3001';
const normalizedMailWorkspaceProxyTarget = mailWorkspaceProxyTarget.replace(/\/$/, '');
const nextDistDir = process.env.NEXT_DIST_DIR?.trim();

const nextConfig: NextConfig = {
  typedRoutes: true,
  // Araç Sihirbazı bayrağı her derlemede sabit olarak gömülür. Tanımsızsa "false" olur; böylece
  // kapalıyken menü öğesi ve ikonu ölü kod olarak atılır, diğer sayfaların JS'i büyümez.
  env: {
    NEXT_PUBLIC_FEATURE_ARAC_SIHIRBAZI: process.env.NEXT_PUBLIC_FEATURE_ARAC_SIHIRBAZI === 'true' ? 'true' : 'false',
  },
  poweredByHeader: false,
  compress: true,
  async redirects() {
    return [
      ...['noblerai', 'senecea', 'senecea1', 'hukuk-ai-gecici'].map((slug) => ({
        source: '/tools/' + slug,
        destination: '/tools/hukuk-ai',
        permanent: true,
      })),
      // Eski belge editörü kaldırıldı; belgeleri UDF Editörü'nün giriş ekranında durur.
      ...['/editor', '/editor-copy', '/editor%20copy'].map((source) => ({ source, destination: '/tools/udf', permanent: false })),
      // Dilekçe Sihirbazı UDF Editörü'ne taşındı.
      { source: '/tools/dilekce-sihirbazi', destination: '/tools/udf?dilekce=1', permanent: false },
      ...['otp', 'documents', 'search'].map((slug) => ({ source: '/portal/' + slug, destination: '/portal', permanent: false })),
      { source: '/editor/:id', destination: '/tools/udf?eski=:id', permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), geolocation=(), payment=()' },
          {
            key: 'Content-Security-Policy',
            value: "object-src 'none'; base-uri 'self'; frame-ancestors 'none'; worker-src 'self' blob:",
          },
        ],
      },
      // Avukat siteleri betiksizdir; uygulamanın genel kuralı yerine en dar kural geçerlidir.
      {
        source: '/:path*',
        has: [{ type: 'host' as const, value: '(?:.*\\.)?(?:lexlieu\\.com|av\\.tr)' }],
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Content-Security-Policy', value: SITE_POLICY },
        ],
      },
      ...['tour', 'brand', 'fonts', 'hukuk-ai', 'yazim'].map((prefix) => ({
        source: '/' + prefix + '/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400',
          },
        ],
      })),
      ...['api/hukuk-ai', 'api/visitor', 'dashboard', 'tools', 'office'].map((prefix) => ({
        source: '/' + prefix + '/:path*',
        headers: [{ key: 'Cache-Control', value: 'private, no-store' }],
      })),
    ];
  },
  distDir: nextDistDir && nextDistDir.length > 0 ? nextDistDir : '.next',
  // NOTE: Temporary for production rollout until strict type/lint cleanup is completed.
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  outputFileTracingRoot: path.join(__dirname),
  // Avukat siteleri stil dosyalarını sunucuda okur.
  outputFileTracingIncludes: { '/avukat-sitesi/[address]/[[...path]]': ['./components/site/*.css', './app/typefaces.css', './public/fonts/LiberationSerif-*.ttf', './public/fonts/LexlieuSymbols-*.ttf', './public/fonts/LiberationSans-Regular.ttf'] },
  async rewrites() {
    return [
      {
        source: '/mail-workspace/:path*',
        destination: `${normalizedMailWorkspaceProxyTarget}/mail-workspace/:path*`,
      },
      {
        source: '/api/v1/:path*',
        destination: `${normalizedMailWorkspaceProxyTarget}/mail-workspace/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
