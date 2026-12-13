import { Popup, PopupContent, PopupTrigger } from 'fumadocs-twoslash/ui';
import { Card, Cards } from 'fumadocs-ui/components/card';
import { Step, Steps } from 'fumadocs-ui/components/steps';
import { Tab, Tabs } from 'fumadocs-ui/components/tabs';
import defaultMdxComponents from 'fumadocs-ui/mdx';
import type { MDXComponents } from 'mdx/types';
import {
  Children,
  cloneElement,
  isValidElement,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Icon } from '~/components/Icon';
import { Mermaid } from '~/components/Mermaid';
import { SiteUrl, useSiteUrl } from '~/components/SiteUrlContext';
import { i18n, localizeDocsHref } from '~/i18n';
import {
  replaceSiteUrlPlaceholder,
  SITE_URL_PLACEHOLDER,
  siteAbsoluteUrl,
} from '~/lib/site-url';

type CardProps = ComponentProps<typeof Card>;
type AnchorProps = ComponentProps<typeof defaultMdxComponents.a>;
type PreProps = ComponentProps<'pre'>;
type CodeProps = ComponentProps<'code'>;

function rewriteSiteUrlNodes(node: ReactNode, siteUrl: string): ReactNode {
  if (!siteUrl || node == null || typeof node === 'boolean') {
    return node;
  }
  if (typeof node === 'string') {
    return replaceSiteUrlPlaceholder(node, siteUrl);
  }
  if (typeof node === 'number') {
    return node;
  }
  if (Array.isArray(node)) {
    return Children.map(node, (child) => rewriteSiteUrlNodes(child, siteUrl));
  }
  if (!isValidElement(node)) {
    return node;
  }
  const element = node as ReactElement<{ children?: ReactNode }>;
  if (element.props.children == null) {
    return element;
  }
  return cloneElement(element, {
    children: rewriteSiteUrlNodes(element.props.children, siteUrl),
  });
}

/** Paths owned by this React Router app (must stay SPA / fumadocs Link). */
function isWebsiteAppPath(href: string): boolean {
  const path = href.split(/[?#]/, 1)[0] || '/';
  if (
    path === '/tools' ||
    path.startsWith('/tools/') ||
    path === '/docs' ||
    path.startsWith('/docs/') ||
    path.startsWith('/docs-assets') ||
    path.startsWith('/docs-api')
  ) {
    return true;
  }
  for (const lang of i18n.languages) {
    const prefix = `/${lang}`;
    if (
      path === `${prefix}/tools` ||
      path.startsWith(`${prefix}/tools/`) ||
      path === `${prefix}/docs` ||
      path.startsWith(`${prefix}/docs/`)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Go panel paths on the same host (`/login`, `/`, `/image-studio`, …).
 * fumadocs Link treats bare `/…` as in-app SPA links; those must full-navigate.
 */
function isGoPanelPath(href: string): boolean {
  if (!href.startsWith('/')) return false;
  return !isWebsiteAppPath(href);
}

function SiteAwarePre(props: PreProps) {
  const siteUrl = useSiteUrl();
  const DefaultPre =
    'pre' in defaultMdxComponents && defaultMdxComponents.pre
      ? defaultMdxComponents.pre
      : 'pre';
  return (
    <DefaultPre {...props}>
      {rewriteSiteUrlNodes(props.children, siteUrl)}
    </DefaultPre>
  );
}

function SiteAwareCode(props: CodeProps) {
  const siteUrl = useSiteUrl();
  // fumadocs-ui default MDX map may omit `code`; fall back to the HTML element.
  return <code {...props}>{rewriteSiteUrlNodes(props.children, siteUrl)}</code>;
}

function createSiteAwareAnchor(lang: string) {
  return function SiteAwareAnchor({ href, children, ...props }: AnchorProps) {
    const siteUrl = useSiteUrl();
    const DefaultA = defaultMdxComponents.a;
    let resolvedHref = href;
    if (typeof href === 'string' && href.includes(SITE_URL_PLACEHOLDER)) {
      resolvedHref = replaceSiteUrlPlaceholder(href, siteUrl);
    }

    // Panel paths: plain <a> so the browser leaves the docs SPA (Nginx → Go).
    // Do not use fumadocs Link / React Router — `/login` would match `:lang?`.
    if (typeof resolvedHref === 'string' && isGoPanelPath(resolvedHref)) {
      const panelHref = siteAbsoluteUrl(resolvedHref, siteUrl);
      return (
        <a href={panelHref} {...props}>
          {rewriteSiteUrlNodes(children, siteUrl)}
        </a>
      );
    }

    return (
      <DefaultA href={localizeDocsHref(resolvedHref, lang)} {...props}>
        {rewriteSiteUrlNodes(children, siteUrl)}
      </DefaultA>
    );
  };
}

/**
 * Client-safe MDX components for React Router.
 *
 * Do NOT import `fumadocs-typescript` / `createGenerator` here — those pull the
 * TypeScript compiler (Node built-ins) into the route module and break SPA
 * navigations with: `Module "node:buffer" has been externalized`.
 *
 * Docs may use `__SITE_URL__` for the live deployment origin (see `getSiteUrl`).
 */
export function getMDXComponents(
  lang: string = i18n.defaultLanguage,
  components?: MDXComponents,
) {
  return {
    ...defaultMdxComponents,
    Steps,
    Step,
    Tabs,
    Tab,
    Popup,
    PopupContent,
    PopupTrigger,
    Cards,
    // Keep MDX hrefs as `/docs/...`; rewrite for non-default locales at render.
    Card: ({ href, ...props }: CardProps) => (
      <Card href={localizeDocsHref(href, lang)} {...props} />
    ),
    a: createSiteAwareAnchor(lang),
    pre: SiteAwarePre,
    code: SiteAwareCode,
    // Injected by `remarkMdxMermaid` for ```mermaid code fences.
    Mermaid,
    // `<Icon name="Gauge" />` — resolves a Lucide icon by name in MDX.
    Icon,
    // `<SiteUrl />` / `<SiteUrl path="/v1" />` — live deployment origin.
    SiteUrl,
    ...components,
  } satisfies MDXComponents;
}

export const useMDXComponents = getMDXComponents;

declare global {
  type MDXProvidedComponents = ReturnType<typeof getMDXComponents>;
}
