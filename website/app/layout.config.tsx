import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared';
import { BookOpen, ChartLine, LayoutDashboard } from 'lucide-react';
import { Logo } from '~/components/Logo';
import { i18n } from '~/i18n';
import { siteAbsoluteUrl } from '~/lib/site-url';

export const siteConfig = {
  name: 'AlphaIO',
  slogan: {
    en: 'One Key, All AI Models',
    cn: '一个密钥，畅用多个 AI 模型',
  },
  description: {
    en: 'No need to manage multiple subscriptions. Access Claude, GPT, Gemini and more with a single API key.',
    cn: '无需管理多个订阅账号，一站式接入 Claude、GPT、Gemini 等主流 AI 服务。',
  },
  /**
   * Console shares the docs Nginx origin. Prefer `getSiteUrl()` / `useSiteUrl()`
   * for absolute links; same-origin paths like `/login` work without a host.
   */
  quantModelsUrl: 'https://quants.alphaio.vip/',
  /** Console `/legal/<id>` pages (see repo `docs/protocol/`). */
  legalLinks: [
    { id: 'privacy', en: 'Privacy Policy', cn: '隐私政策' },
    { id: 'terms', en: 'Terms of Service', cn: '服务条款' },
    { id: 'cookies', en: 'Cookie Policy', cn: 'Cookie 政策' },
    { id: 'data-security', en: 'Data Security', cn: '数据安全说明' },
    { id: 'security-incident', en: 'Security Incident', cn: '安全事件反馈' },
  ] as const,
};

/** Console (or legal) URL for the current deployment. */
export function consoleUrl(path = '', origin?: string) {
  return siteAbsoluteUrl(path, origin);
}

export function legalDocumentUrl(id: string, origin?: string) {
  return consoleUrl(`/legal/${id}`, origin);
}

/** Website marketing home (avoid `/` — that is the Go panel on the same host). */
export function toolsHomePath(locale: string = i18n.defaultLanguage): string {
  const localePrefix =
    i18n.hideLocale === 'default-locale' && locale === i18n.defaultLanguage
      ? ''
      : `/${locale}`;
  return `${localePrefix}/tools`;
}

export function baseOptions(
  locale: string = i18n.defaultLanguage,
  siteUrl?: string,
): BaseLayoutProps {
  const localePrefix =
    i18n.hideLocale === 'default-locale' && locale === i18n.defaultLanguage
      ? ''
      : `/${locale}`;
  const isCn = locale === 'cn';

  return {
    nav: {
      title: (
        <span className="inline-flex items-center gap-2">
          <Logo className="h-7 w-auto" title={siteConfig.name} />
        </span>
      ),
      url: toolsHomePath(locale),
    },
    links: [
      {
        text: isCn ? '文档' : 'Documentation',
        url: `${localePrefix}/docs`,
        icon: <BookOpen />,
        active: 'nested-url',
      },
      {
        text: isCn ? '控制台' : 'Console',
        // Same Nginx origin as docs; absolute when siteUrl is known.
        url: consoleUrl('/', siteUrl),
        icon: <LayoutDashboard />,
        external: true,
      },
      {
        text: isCn ? '量化主站' : 'Quant site',
        url: siteConfig.quantModelsUrl,
        icon: <ChartLine />,
        external: true,
      },
    ],
    i18n,
  };
}
