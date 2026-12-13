import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLoaderData,
  useParams,
} from 'react-router';

import type { Route } from './+types/root';
import './app.css';
import { RootProvider } from 'fumadocs-ui/provider/react-router';
import { SiteUrlProvider } from '~/components/SiteUrlContext';
import { i18n } from '~/i18n';
import { getSiteUrlFromRequest } from '~/lib/site-url';

export const links: Route.LinksFunction = () => [
  { rel: 'icon', href: '/favicon.svg', type: 'image/x-icon' },
  { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
  {
    rel: 'preconnect',
    href: 'https://fonts.gstatic.com',
    crossOrigin: 'anonymous',
  },
  {
    rel: 'stylesheet',
    href: 'https://fonts.googleapis.com/css2?family=Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900&display=swap',
  },
];

export async function loader({ request }: Route.LoaderArgs) {
  return {
    siteUrl: getSiteUrlFromRequest(request),
  };
}

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body className="flex min-h-screen flex-col">
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  const { siteUrl } = useLoaderData<typeof loader>();
  const { lang = i18n.defaultLanguage } = useParams();

  return (
    <SiteUrlProvider siteUrl={siteUrl}>
      <RootProvider
        // Same-origin path; Nginx proxies `/docs-api/` to the website SSR process.
        search={{
          options: {
            api: '/docs-api/search',
          },
        }}
        i18n={{
          locale: lang,
          defaultLanguage: i18n.defaultLanguage,
          hideLocale: i18n.hideLocale,
          locales: [
            {
              name: 'Chinese',
              locale: 'cn',
            },
            {
              name: 'English',
              locale: 'en',
            },
          ],
        }}
      >
        <Outlet />
      </RootProvider>
    </SiteUrlProvider>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let message = 'Oops!';
  let details = 'An unexpected error occurred.';
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? '404' : 'Error';
    details =
      error.status === 404
        ? 'The requested page could not be found.'
        : error.statusText || details;
  } else if (import.meta.env.DEV && error && error instanceof Error) {
    details = error.message;
    stack = error.stack;
  }

  return (
    <main className="container mx-auto p-4 pt-16">
      <h1>{message}</h1>
      <p>{details}</p>
      {stack && (
        <pre className="w-full overflow-x-auto p-4">
          <code>{stack}</code>
        </pre>
      )}
    </main>
  );
}
