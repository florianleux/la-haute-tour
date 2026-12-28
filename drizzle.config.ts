import { defineConfig } from 'drizzle-kit'
import { resolveDatabaseUrl } from './server/db/client'

// `DATABASE_URL` vidée, c'est `db:migrate:prod` : sans Turso, le repli sur
// `local.db` annoncerait un succès sans avoir touché la prod.
if (process.env.DATABASE_URL === '' && !process.env.TURSO_DATABASE_URL) {
  throw new Error('TURSO_DATABASE_URL manquant : la prod ne peut pas être migrée')
}

const url = resolveDatabaseUrl() ?? 'file:./local.db'

export default defineConfig({
  schema: './server/db/schema.ts',
  out: './drizzle',
  dialect: 'turso',
  dbCredentials: {
    url,
    authToken: process.env.TURSO_AUTH_TOKEN,
  },
})
