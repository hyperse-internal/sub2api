import {
  createContext,
  useContext,
  type ReactNode,
} from 'react';
import { getSiteUrl, siteAbsoluteUrl } from '~/lib/site-url';

const SiteUrlContext = createContext<string>('');

export function SiteUrlProvider({
  siteUrl,
  children,
}: {
  siteUrl: string;
  children: ReactNode;
}) {
  return (
    <SiteUrlContext.Provider value={siteUrl}>{children}</SiteUrlContext.Provider>
  );
}

/** Origin from root loader, or browser / env fallback. */
export function useSiteUrl(): string {
  const fromContext = useContext(SiteUrlContext);
  if (fromContext) return fromContext;
  return getSiteUrl();
}

export function useSiteAbsoluteUrl(path = ''): string {
  return siteAbsoluteUrl(path, useSiteUrl());
}

/** MDX helper: render the live deployment origin (optional path). */
export function SiteUrl({ path = '' }: { path?: string }) {
  return <>{useSiteAbsoluteUrl(path)}</>;
}
