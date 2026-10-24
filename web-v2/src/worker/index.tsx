import { renderToString } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StaticRouter } from 'react-router';
import { AuthProvider } from '@/auth';
import { HomePage } from '@/features/site/HomePage';
import { I18nProvider, translate } from '@/i18n';

interface Env {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
}

const SSR_PATHS = new Set(['/', '/index.html']);

function escapeAttr(s: string) {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

/** SEO tags for the public homepage (#37). */
function headTags(origin: string) {
  const title = 'ArcadIA · Más simple para enseñar. Más claro para aprender.';
  const description = translate('es', 'v2.heroBody');
  const image = `${origin}/og.jpg`;
  return [
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="ArcadIA">`,
    `<meta property="og:title" content="${escapeAttr(title)}">`,
    `<meta property="og:description" content="${escapeAttr(description)}">`,
    `<meta property="og:url" content="${escapeAttr(origin)}/">`,
    `<meta property="og:image" content="${escapeAttr(image)}">`,
    `<meta property="og:locale" content="es_MX">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<link rel="canonical" href="${escapeAttr(origin)}/">`,
  ].join('');
}

/**
 * Cloudflare Worker: renders the public homepage on the server (real HTML before
 * JavaScript runs) and serves everything else from static assets, with SPA fallback
 * for app routes. The homepage never touches private data, so it is safe to cache.
 */
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (request.method !== 'GET' || !SSR_PATHS.has(url.pathname)) return env.ASSETS.fetch(request);

    const shell = await env.ASSETS.fetch(new Request(new URL('/index.html', url), request));
    if (!shell.ok) return shell;
    const template = await shell.text();
    // The homepage links into the app and reads the session for the logo link, so it
    // renders inside a router and a signed-out auth context. No queries run on the server.
    const markup = renderToString(
      <I18nProvider locale="es">
        <QueryClientProvider client={new QueryClient()}>
          <AuthProvider>
            <StaticRouter location="/">
              <HomePage />
            </StaticRouter>
          </AuthProvider>
        </QueryClientProvider>
      </I18nProvider>,
    );
    const html = template
      .replace('<title>ArcadIA</title>', `<title>ArcadIA · ${escapeAttr(translate('es', 'public.tagline'))}</title>${headTags(url.origin)}`)
      .replace('<div id="root"></div>', `<div id="root" data-ssr="home">${markup}</div>`);

    return new Response(html, {
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'public, max-age=300, s-maxage=600',
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'strict-origin-when-cross-origin',
      },
    });
  },
};
