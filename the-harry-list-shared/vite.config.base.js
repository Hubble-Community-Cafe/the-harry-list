// Shared Vite config for the public form and the admin. Plain JavaScript on purpose: Vite loads it
// through Node when it reads an app's vite.config.ts, and Node does not strip TypeScript inside
// node_modules (where the workspace link lives).
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { sentryVitePlugin } from '@sentry/vite-plugin'

/**
 * The release version is the release PR title (`vX.Y.Z`), which CI passes to the Docker build as
 * APP_VERSION; package.json only holds the 0.0.0 placeholder, used for local builds.
 * @param {{ name: string, version: string }} app the app's package.json name (Sentry project) and version
 * @param {Record<string, string | undefined>} [env] defaults to process.env
 * @returns {import('vite').UserConfig}
 */
export function createViteConfig({ name, version: packageVersion }, env = process.env) {
  const version = env.APP_VERSION || packageVersion
  return {
    build: {
      sourcemap: true,
    },
    plugins: [
      react(),
      tailwindcss(),
      sentryVitePlugin({
        org: 'stichting-bar-potential',
        project: name,
        // Same <project>@<version> name as Sentry.init and the CI release, so they are one release.
        release: { name: `${name}@${version}` },
        sourcemaps: { filesToDeleteAfterUpload: ['./dist/**/*.map'] },
        disable: !env.SENTRY_AUTH_TOKEN,
      }),
    ],
    define: {
      __APP_VERSION__: JSON.stringify(version),
    },
  }
}
