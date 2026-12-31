import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { KernelManager } from './kernels.js'
import { registerRoutes } from './routes.js'

export const name = 'ipynb-preview'

export function apply(ctx) {
  const runnerPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../kernel/runner.py')
  const manager = new KernelManager({ runnerPath, logger: ctx.logger })
  ctx.effect(() => () => manager.dispose(), 'ipynb-preview: kernels')
  const setup = (child) => {
    try {
      registerRoutes(child, manager)
    } catch (error) {
      if (ctx.logger && typeof ctx.logger.warn === 'function') ctx.logger.warn('ipynb-preview: 无法注册执行路由')
    }
  }
  if (typeof ctx.inject === 'function') {
    ctx.inject(['connection'], setup)
  } else if (ctx.connection) {
    setup(ctx)
  }
}
