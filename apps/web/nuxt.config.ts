export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  devtools: { enabled: false },
  runtimeConfig: {
    adminToken: '',
    freeScansPerDay: 5,
    cacheHours: 24,
    public: { siteUrl: 'http://localhost:3000', siteName: 'Agent Ready', repoUrl: '', hostedByName: '', hostedByUrl: '' },
  },
  nitro: { externals: { external: ['pg', 'node-appwrite', '@aws-sdk/client-s3', 'playwright'] } },
  app: { head: { htmlAttrs: { lang: 'en' }, link: [{ rel: 'icon', href: '/favicon.svg' }] } },
});
