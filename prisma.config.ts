import { defineConfig } from 'prisma/config';

// `prisma generate` bağlantı adresi gerektirmez. DATABASE_URL yalnız tanımlıysa eklenir;
// böylece değişkenin olmadığı yerel ortamda da build geçer. Vercel'de değişken tanımlı olduğundan
// davranış aynı kalır. migrate/seed gibi veritabanı komutları değişken yoksa Prisma'nın kendi hatasını verir.
const url = process.env.DATABASE_URL?.trim();

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  ...(url ? { datasource: { url } } : {}),
});
