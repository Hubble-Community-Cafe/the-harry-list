import { createViteConfig } from '../../vite.config.base.js'

describe('createViteConfig', () => {
  const app = { name: 'the-harry-list-public', version: '0.0.0' }

  it('uses APP_VERSION from the build as the app version', () => {
    const config = createViteConfig(app, { APP_VERSION: '1.16.0' })
    expect(config.define?.__APP_VERSION__).toBe(JSON.stringify('1.16.0'))
  })

  it('falls back to the package.json version without APP_VERSION', () => {
    expect(createViteConfig(app, {}).define?.__APP_VERSION__).toBe(JSON.stringify('0.0.0'))
    expect(createViteConfig(app, { APP_VERSION: '' }).define?.__APP_VERSION__).toBe(JSON.stringify('0.0.0'))
  })
})
