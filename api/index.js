/**
 * Vercel serverless entry point.
 *
 * `expo export` splits the build in two: `dist/client` holds the static assets
 * and `dist/server` holds both the rendered HTML *and* the API routes. Vercel
 * serves anything it finds in the output directory directly, and everything
 * else — pages included, not just `/api/*` — falls through to this handler,
 * which is why the rewrite in vercel.json is a catch-all.
 *
 * The result is one server implementation shared by the web build and the
 * phone, and one place the YouCam key lives.
 */
const path = require('node:path');
const { createRequestHandler } = require('@expo/server/adapter/vercel');

module.exports = createRequestHandler({
  build: path.join(__dirname, '../dist/server'),
});
