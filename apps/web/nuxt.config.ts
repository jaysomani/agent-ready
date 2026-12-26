export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  devtools: { enabled: false },
  runtimeConfig: {
    adminToken: '',
    freeScansPerDay: 5,
    cacheHours: 24,
    leaderboardHidden: '',
    public: { siteUrl: 'http://localhost:3000', siteName: 'Agent Ready', repoUrl: '', hostedByName: '', hostedByUrl: '' },
  },
  // Appwrite Sites ships the root node_modules instead of the one Nuxt puts in .output/server,
  // so bundle Vue and the packages npm nests below other packages.
  experimental: { externalVue: false },
  nitro: {
    externals: {
      external: ['pg', 'node-appwrite', '@aws-sdk/client-s3', 'playwright'],
      inline: ['unhead', '@unhead', 'vue-router'],
    },
  },
  app: { head: { htmlAttrs: { lang: 'en' }, link: [{ rel: 'icon', href: '/favicon.svg' }] } },
});
