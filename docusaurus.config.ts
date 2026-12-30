import type { Config } from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';
import remarkMath from 'remark-math';
import rehypeMathjax from './src/rehype-mathjax-twopass.mjs';

const mathjaxConfig = {
  tex: {
    tags: 'ams',
    tagSide: 'right',
  },
};

const baseUrl = '/dive-into-embodied-ai/';

const config: Config = {
  title: 'Dive into Embodied AI',
  tagline: '动手学具身智能',
  favicon: 'img/favicon.svg',

  url: 'https://datawhalechina.github.io',
  baseUrl,
  trailingSlash: false,

  organizationName: 'datawhalechina',
  projectName: 'dive-into-embodied-ai',

  onBrokenLinks: 'throw',

  future: {
    // v4 enables the faster pipeline. Keep inline MathJax CSS identical on the
    // server and client: SWC HTML minification rewrites it and breaks hydration.
    faster: {swcHtmlMinimizer: false},
    v4: true,
  },

  i18n: {
    defaultLocale: 'zh-Hans',
    locales: ['zh-Hans', 'en', 'it'],
    localeConfigs: {
      // Keep single-locale builds at their own paths so they cannot overwrite
      // the Chinese homepage or collapse alternate-language links to it.
      'zh-Hans': {label: '中文', htmlLang: 'zh-Hans', baseUrl},
      en: {label: 'English', htmlLang: 'en', baseUrl: `${baseUrl}en/`},
      it: {label: 'Italiano', htmlLang: 'it', baseUrl: `${baseUrl}it/`},
    },
  },

  markdown: {
    mermaid: true,
    // `future.v4` disables MDX v1 compatibility by default. Keep the legacy
    // admonition/heading/comment syntax that existing docs and translations use.
    mdx1Compat: {
      comments: true,
      admonitions: true,
      headingIds: true,
    },
  },

  plugins: [
    './scripts/docusaurus-quaddle.cjs',
    './scripts/docusaurus-simulation.cjs',
    function nativeCssLayers() {
      return {
        name: 'native-css-layers',
        configurePostCss(options) {
          // Stylesheets are processed separately. Polyfilling layers adds ID-level
          // specificity to Infima but not to our overrides. Keep native layers so
          // the browser can resolve the cascade across the complete stylesheet.
          options.plugins = options.plugins.map((plugin) => {
            if (Array.isArray(plugin) && String(plugin[0]).includes('postcss-preset-env')) {
              return [plugin[0], {...plugin[1], features: {...plugin[1]?.features, 'cascade-layers': false}}];
            }
            return plugin;
          });
          return options;
        },
      };
    },
  ],

  presets: [
    [
      'classic',
      {
        docs: {
          sidebarPath: './sidebars.ts',
          remarkPlugins: [remarkMath],
          rehypePlugins: [[rehypeMathjax, mathjaxConfig]],
          showLastUpdateTime: true,
          showLastUpdateAuthor: true,
        },
        theme: {
          customCss: './src/css/custom.css',
        },
      } satisfies Preset.Options,
    ],
  ],

  themes: [
    '@docusaurus/theme-mermaid',
    [
      require.resolve('@easyops-cn/docusaurus-search-local'),
      {
        indexDocs: true,
        indexBlog: false,
        indexPages: true,
        language: ['zh', 'en', 'it'],
        hashed: true,
        highlightSearchTermsOnTargetPage: true,
        explicitSearchResultPath: true,
        searchResultLimits: 10,
        searchResultContextMaxLength: 80,
        searchBarShortcut: true,
        searchBarShortcutHint: true,
        searchBarShortcutKeymap: 'mod+k',
        searchBarPosition: 'right',
      },
    ],
  ],

  themeConfig: {
    colorMode: {
      defaultMode: 'light',
      respectPrefersColorScheme: true,
    },
    navbar: {
      title: 'Dive into Embodied AI',
      logo: {
        alt: 'Embodied AI',
        src: 'img/logo.svg',
      },
      items: [
        {
          to: '/',
          label: '首页',
          exact: true,
          position: 'left',
          className: 'navbar-center-start',
        },
        {
          to: '/docs/introduction/intro',
          label: '具身导论',
          position: 'left',
          activeBaseRegex: '/docs/introduction(/|$)',
          className: 'navbar-introduction',
        },
        {
          to: '/foundations',
          label: '理论基础',
          activeBaseRegex: '/(foundations|docs/foundations)(/|$)',
          position: 'left',
        },
        {
          to: '/practices',
          label: '项目实战',
          activeBaseRegex: '/(practices|docs/practices|cs123)(/|$)',
          position: 'left',
        },
        {
          to: '/simulation',
          label: '在线仿真',
          position: 'left',
          className: 'navbar-simulation',
        },
        {
          to: '/labs',
          label: '交互实验室',
          position: 'left',
          className: 'navbar-labs',
        },
        {
          type: 'localeDropdown',
          position: 'right',
        },
        {
          type: 'search',
          position: 'right',
        },
        {
          href: 'https://github.com/datawhalechina/dive-into-embodied-ai',
          position: 'right',
          className: 'header-github-link',
          'aria-label': 'GitHub repository',
        },
      ],
    },
    footer: {
      style: 'dark',
      links: [
        {
          title: '内容',
          items: [
            { label: '具身导论', to: '/docs/introduction/intro' },
            { label: '理论基础', to: '/foundations' },
            { label: '项目实战', to: '/practices' },
            { label: '交互实验室', to: '/labs' },
          ],
        },
        {
          title: '社区',
          items: [
            {
              label: 'GitHub Discussions',
              href: 'https://github.com/datawhalechina/dive-into-embodied-ai/discussions',
            },
            {
              label: 'Datawhale',
              href: 'https://datawhale.club',
            },
          ],
        },
        {
          title: '更多',
          items: [
            {
              label: 'GitHub',
              href: 'https://github.com/datawhalechina/dive-into-embodied-ai',
            },
          ],
        },
      ],
      copyright: `Copyright © ${new Date().getFullYear()} Datawhale. Built with Docusaurus.`,
    },
    prism: {
      theme: require('prism-react-renderer').themes.github,
      darkTheme: require('prism-react-renderer').themes.dracula,
      additionalLanguages: ['python', 'bash', 'yaml', 'json'],
    },
    docs: {
      sidebar: {
        hideable: true,
        autoCollapseCategories: true,
      },
    },
  } satisfies Preset.ThemeConfig,
};

export default config;
