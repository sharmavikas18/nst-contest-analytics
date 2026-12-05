import { initialize } from './store.ts';
if(process.env.DATABASE_URL)throw new Error('Use npm run db:deploy for PostgreSQL.');
await initialize();
console.log('Local analytics database initialized.');
