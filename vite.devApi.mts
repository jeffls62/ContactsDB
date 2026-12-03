import type { Plugin } from 'vite';

/**
 * Browser development/testing only: serves the same API the Electron app uses at
 * POST /__contacts_api/<method>, backed by the database file named in CONTACTS_DB. Not part of the built app.
 * CONTACTS_FAKE_CENSUS=1 answers address lookups from a made-up reply (no internet needed).
 */
export function devApi(): Plugin {
  return {
    name: 'contacts-dev-api',
    apply: 'serve',
    async configureServer(server) {
      const file = process.env.CONTACTS_DB;
      if (!file) {
        server.config.logger.warn('CONTACTS_DB is not set: the browser dev API is off (fine when running inside Electron).');
        return;
      }
      const { openDatabase } = await import('./src/core/db');
      const { createApi, callApi } = await import('./src/core/api');
      const { UserError } = await import('./src/core/errors');
      const fakeCensus: typeof fetch = async (url) => {
        const zip = new URL(String(url)).searchParams.get('zip') ?? '';
        const matches = zip === '46069'
          ? [{ matchedAddress: '15 EXAMPLE WAY, WESTFIELD, IN, 46069', addressComponents: { city: 'WESTFIELD', state: 'IN', zip }, geographies: { Counties: [{ BASENAME: 'Boone' }] } }]
          : [];
        return new Response(JSON.stringify({ result: { addressMatches: matches } }), { status: 200 });
      };
      const api = createApi(openDatabase(file), process.env.CONTACTS_FAKE_CENSUS ? fakeCensus : undefined);
      server.middlewares.use('/__contacts_api', (req, res, next) => {
        if (req.method !== 'POST') return next();
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', async () => {
          const method = (req.url ?? '').replace(/^\//, '');
          let out;
          try {
            out = { ok: true, value: await callApi(api, method, body ? JSON.parse(body) : []) };
          } catch (err) {
            if (!(err instanceof UserError)) console.error(err);
            out = { ok: false, error: err instanceof Error ? err.message : String(err), user: err instanceof UserError };
          }
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(out ?? { ok: true, value: null }));
        });
      });
    },
  };
}
