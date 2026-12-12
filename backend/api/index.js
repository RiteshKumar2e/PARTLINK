// Vercel serverless entry point. `npm run build` compiles src/ to dist/; this exports that Express app
// as the request handler. Local development and `npm start` keep using src/server.ts.
import { createApp } from '../dist/app.js';

export default createApp();
