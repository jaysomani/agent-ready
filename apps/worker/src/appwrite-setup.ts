// Creates the Appwrite database, tables and bucket. `--cleanup <host>` removes test scans for that host.
import { Client, Query, TablesDB } from 'node-appwrite';
import { appwriteConfigFromEnv, setupAppwrite } from '@agentready/store';

const config = appwriteConfigFromEnv();
if (!config) throw new Error('Set APPWRITE_PROJECT_ID, APPWRITE_API_KEY and APPWRITE_ENDPOINT first');

const i = process.argv.indexOf('--cleanup');
if (i === -1) {
  await setupAppwrite(config);
  console.log('Appwrite is ready');
} else {
  const host = process.argv[i + 1];
  if (!host) throw new Error('Usage: --cleanup <host>');
  const db = new TablesDB(new Client().setEndpoint(config.endpoint).setProject(config.projectId).setKey(config.apiKey));
  let n = 0;
  for (const tableId of ['scans', 'sites']) {
    for (;;) {
      const { rows } = await db.listRows({ databaseId: config.databaseId, tableId, queries: [Query.equal('host', host), Query.select(['$id']), Query.limit(100)] });
      for (const r of rows) await db.deleteRow({ databaseId: config.databaseId, tableId, rowId: r.$id });
      n += rows.length;
      if (rows.length < 100) break;
    }
  }
  console.log(`removed ${n} rows for ${host}`);
}
