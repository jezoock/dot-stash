import { join } from 'path';
import { Config } from '@stencil/core';
import { sass } from '@stencil/sass';

export const config: Config = {
  namespace: 'dot-stash',
  srcDir: './components',
  // tsconfig.json without the tests (tsconfig.build.json): the build compiles every TypeScript file of the program it gets,
  // and would publish the test helpers (test/) that the test files import. tsconfig.json, which covers the tests too, is
  // the one of the editors and of `npm run typecheck`.
  tsconfig: 'tsconfig.build.json',
  minifyJs: true,
  extras: {
    appendChildSlotFix: true,
    cloneNodeFix: true,
  },
  plugins: [sass()],
  // npm start (scripts/dev.mjs): the theme stylesheets that the CSS watcher recompiles make a rebuild, which copies them
  // to www/css/ (below), and the dev server reloads the page (Stencil's hot replacement does not see copied stylesheets).
  watchExternalDirs: [join(__dirname, 'dist', 'css')],
  devServer: {
    excludeHmr: ['**/dist/css/**'],
  },
  outputTargets: [
    {
      type: 'www',
      // No generated service worker: Workbox would load its runtime from a third-party CDN.
      serviceWorker: null,
      // The stylesheets compiled by scripts/build-css.mjs (npm run build:css, run first): dist/css/ → www/css/
      // (<theme>.css, pages/<theme>/<page>.css), for the dev page of www/ (components/index.html), served by npm start.
      copy: [{ src: '../dist/css', dest: 'css' }],
    },
    {
      type: 'dist',
      dir: 'dist',
      // Matches the "loader/" entry of package.json "files".
      esmLoaderPath: '../loader',
      // scripts/build-css.mjs writes dist/css: do not let Stencil empty dist/ before each build.
      empty: false,
    },
    {
      // Standalone custom elements, imported one by one (`dot-stash/components/<tag>.js`, package.json "exports"): each
      // module exports its class and a `defineCustomElement()` that registers it and the components it renders. The
      // bundler of the project bundles them, so no chunk has to be copied (unlike the lazy build of `dist`, loaded by
      // `dot-stash/loader`, whose `ds-*.entry.js` files Vite does not copy to a production build).
      type: 'dist-custom-elements',
      // Inside dist/, which the "files" of package.json already publishes. Stencil empties this folder only (not dist/css).
      dir: 'dist/components',
      // `@stencil/core/*` stays an import (the default of Stencil 4, set here because the package relies on it): a project
      // that has its own Stencil runtime (another Stencil library, such as the one that wraps dot-stash) shares it
      // instead of bundling a second copy, and the files are not hashed. A project without Stencil installs
      // `@stencil/core` (an optional peer dependency of the package) for this entry point only.
      externalRuntime: true,
      // No registration as a side effect of an import, no re-export of every component: the project defines what it uses
      // (`customElementsExportBehavior: 'default'`), and the bundler leaves out the rest.
      customElementsExportBehavior: 'default',
      // dist/components/<tag>.d.ts, typed with dist/types/components.d.ts.
      generateTypeDeclarations: true,
    },
  ],
};
