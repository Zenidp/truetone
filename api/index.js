/**
 * Vercel serverless entry point.
 *
 * Expo Router exports two things: static HTML in `dist/client` and a server
 * bundle in `dist/server` that holds the API routes. Vercel serves the static
 * side itself; everything else is rewritten here so the same handler that runs
 * in `expo start` also runs in production.
 *
 * This is why the app works identically on the phone and on the web — one set
 * of API routes, one place the YouCam key lives.
 */
const path = require('node:path');
const { createRequestHandler } = require('@expo/server/adapter/vercel');

module.exports = createRequestHandler({
  build: path.join(__dirname, '../dist/server'),
});
