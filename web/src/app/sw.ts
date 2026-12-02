// Service Worker：预缓存应用骨架 + 运行时缓存策略（对应旧 vite-plugin-pwa 的 workbox 配置）
// 自动更新：新版本后台静默拉取，重开应用即生效，避免用户停留在旧缓存
/// <reference lib="webworker" />
import { defaultCache } from '@serwist/next/worker'
import type { PrecacheEntry } from 'serwist'
import { NetworkOnly, Serwist } from 'serwist'

declare const self: ServiceWorkerGlobalScope & {
  // Serwist 构建时注入的预缓存清单
  __SW_MANIFEST: (PrecacheEntry | string)[] | undefined
}

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  // 核对报价、收款必须读实时工单，其余浏览操作继续沿用原有离线缓存。
  runtimeCaching: [{
    matcher: ({ sameOrigin, url, request }) => sameOrigin && /^\/api\/orders\/\d+$/.test(url.pathname) && request.cache === 'no-store',
    method: 'GET',
    handler: new NetworkOnly()
  }, ...defaultCache],
  fallbacks: {
    entries: [
      {
        // 导航请求离线时回落到首页（SPA 形态的应用外壳）
        url: '/',
        matcher({ request }) {
          return request.destination === 'document'
        }
      }
    ]
  }
})

serwist.addEventListeners()
