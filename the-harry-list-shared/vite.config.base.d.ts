import type { UserConfig } from 'vite'

export function createViteConfig(
  app: { name: string; version: string },
  env?: Record<string, string | undefined>,
): UserConfig
