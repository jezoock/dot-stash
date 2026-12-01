// Checks the package as a project installs it from the address of its archive (npm run check:package), as the archive
// attached to a GitHub release (.github/workflows/release.yml) is installed:
//
//   node scripts/check-package.mjs [<archive>]
//
//   <archive>  the archive of npm pack to check (dot-stash-<version>.tgz). Without it, the script packs the package
//              (npm pack, in a temporary folder): run npm run build:all first, the package is the build.
//
// The script serves the archive over HTTP on 127.0.0.1, installs it by its address in a new, empty project
// (`npm install http://127.0.0.1:<port>/dot-stash-<version>.tgz`), then checks in that project what the README promises
// (Using the components): the entry points `dot-stash` and `dot-stash/loader` as ES modules and CommonJS, the theme
// stylesheet and the licence texts of its icons, and the types, compiled by the TypeScript of the repository with the
// module resolution `bundler` (the typings of the elements included), and the SCSS engine (Creating a theme): two small
// stylesheets of the project, compiled by the Sass of the repository, load the engine and the `default` theme from the
// installed package, by a load path (`@use 'dot-stash/scss/engine'`) and by the Node package importer
// (`@use 'pkg:dot-stash/scss/engine'`), with a configuration, without any warning. The standalone custom elements
// (`dot-stash/components`, `dot-stash/components/<tag>.js`) are checked the same way (their entry points and types), and by
// a production build: a small Vite project, which defines `ds-trigger`, `ds-range`, `ds-panel-group` and `ds-panel` from
// them, is built with the Vite of the repository, served, and opened in the Chromium of Playwright (the one of the repository
// too), where the components must hydrate, with no request that fails (the lazy loader of `dot-stash/loader` fails that
// way with Vite: README, Using the components). The package has no dependency: nothing is fetched from a registry (the
// optional peer dependency `@stencil/core` is linked from the repository, as `tsc`, Sass, Vite and Playwright are used from it). The temporary folders are deleted at the end. Exits with code 1 when a check fails. CI runs it.

/* global document, customElements -- used by the functions that Playwright runs in the page (checkViteBuild) */

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import * as sass from 'sass';

const root = fileURLToPath(new URL('..', import.meta.url));
const run = promisify(execFile);
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

/** Runs npm in a folder; its output, or an error with it. */
const runNpm = async (args, cwd) => {
  try {
    // The address is local: no proxy of the machine between npm and the server.
    const env = { ...process.env, NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1' };
    return (await run(npm, args, { cwd, env, shell: process.platform === 'win32', maxBuffer: 16 * 1024 * 1024 })).stdout;
  } catch (error) {
    throw new Error(`npm ${args.join(' ')} failed:\n${error.stderr || error.stdout || error.message}`, { cause: error });
  }
};

/** Serves one file over HTTP on 127.0.0.1 (a free port); resolves with its address and a function that stops the server. */
const serve = file =>
  new Promise((resolve, reject) => {
    const name = `/${path.basename(file)}`;
    const server = http.createServer((request, response) => {
      if (request.url !== name) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, { 'content-type': 'application/gzip', 'content-length': fs.statSync(file).size });
      fs.createReadStream(file).pipe(response);
    });
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ url: `http://127.0.0.1:${port}${name}`, close: () => new Promise(done => server.close(done)) });
    });
  });

/** The checks of the installed package, run by Node in the project: the entry points, the stylesheets. */
const ENTRY_POINTS_CHECK = `
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const failures = [];
const check = (condition, message) => condition || failures.push(message);

const utilities = await import('dot-stash');
check(typeof utilities.ds === 'object' && typeof utilities.tokens?.getToken === 'function', 'import of dot-stash: no ds, tokens');
const loader = await import('dot-stash/loader');
check(typeof loader.defineCustomElements === 'function', 'import of dot-stash/loader: no defineCustomElements');
check(typeof require('dot-stash').tokens?.getToken === 'function', 'require of dot-stash: no tokens');
check(typeof require('dot-stash/loader').defineCustomElements === 'function', 'require of dot-stash/loader: no defineCustomElements');

// The standalone custom elements: the index, and one module and one declaration file per tag of the typings.
const components = fileURLToPath(import.meta.resolve('dot-stash/components'));
check(fs.existsSync(components) && fs.existsSync(components.replace(/\\.js$/, '.d.ts')), 'dot-stash/components: no index.js and index.d.ts');
const typings = fs.readFileSync(fileURLToPath(import.meta.resolve('dot-stash/dist/types/components.d.ts')), 'utf8');
const tags = [...typings.matchAll(/^\\s+"(ds-[a-z-]+)": HTML/gm)].map(match => match[1]);
check(tags.length >= 30, 'dot-stash/dist/types/components.d.ts: ' + tags.length + ' tags only');
for (const tag of tags) {
  const file = 'dot-stash/components/' + tag + '.js';
  let module;
  try {
    module = fileURLToPath(import.meta.resolve(file));
  } catch {
    failures.push(file + ': not exported by package.json');
    continue;
  }
  check(fs.existsSync(module) && /defineCustomElement/.test(fs.readFileSync(module, 'utf8')), file + ': missing, or no defineCustomElement');
  check(fs.existsSync(module.replace(/\\.js$/, '.d.ts')), file + ': no declaration file next to it');
}
for (const file of ['dot-stash/dist/css/default.css', 'dot-stash/dist/css/LICENSE-icons.txt', 'dot-stash/dist/dot-stash/dot-stash.esm.js']) {
  const resolved = fileURLToPath(import.meta.resolve(file));
  check(fs.existsSync(resolved) && fs.statSync(resolved).size > 0, file + ': missing or empty');
}
if (failures.length) {
  console.error(failures.join('\\n'));
  process.exit(1);
}
`;

/** A module of the project that uses the types of the package (tsc --noEmit fails on a missing or wrong type). */
const TYPES_CHECK = `
import { defineCustomElements } from 'dot-stash/loader';
import { tokens, type JSX } from 'dot-stash';
import { defineCustomElement as defineTrigger, DsTrigger } from 'dot-stash/components/ds-trigger.js';
import { defineCustomElement as defineRange } from 'dot-stash/components/ds-range.js';

defineCustomElements();
defineTrigger();
defineRange();
const trigger: HTMLElement = new DsTrigger();
const color: string | undefined = tokens.getToken('color-primary-base');
const alert: HTMLDsAlertElement | null = document.querySelector('ds-alert');
const props: JSX.DsAlert = {};
export { alert, color, props, trigger };
`;

const TSCONFIG = {
  compilerOptions: {
    target: 'es2022',
    module: 'esnext',
    moduleResolution: 'bundler',
    lib: ['es2022', 'dom', 'dom.iterable'],
    strict: true,
    noEmit: true,
    types: [],
  },
  files: ['index.ts'],
};

/** The stylesheets of the project that use the SCSS engine of the package (README: Creating a theme), with what their CSS holds. */
const SCSS_CHECKS = [
  {
    // A load path: the folder node_modules of the project.
    file: 'engine.scss',
    source: `@use 'dot-stash/scss/engine' as ds with ($grid-md: 1024);

.check {
  color: ds.ds-color(primary, base);

  @include ds.break-p(md) {
    margin: ds.ds-spacing(2);
  }
}
`,
    expected: ['color: var(--ds-color-primary-base)', '(min-width: 1024px)', 'margin: var(--ds-space-2)'],
  },
  {
    // The Node package importer (pkg:, the exports of package.json): the engine configured, then the default theme on it.
    file: 'theme.scss',
    source: `@use 'pkg:dot-stash/scss/engine' with ($grid-md: 1100);
@use 'pkg:dot-stash/scss/themes/default';
`,
    expected: ['--ds-bp-md: 1100px', '--ds-bp-labels:', '--ds-color-primary-base:'],
  },
];

/** Compiles the stylesheets of SCSS_CHECKS in the project with the Sass of the repository; throws with what failed. */
const checkScss = project => {
  const modules = fs.realpathSync(path.join(project, 'node_modules', 'dot-stash'));
  for (const { file, source, expected } of SCSS_CHECKS) {
    fs.writeFileSync(path.join(project, file), source);
    const warnings = [];
    let result;
    try {
      result = sass.compile(path.join(project, file), {
        loadPaths: [path.join(project, 'node_modules')],
        importers: [new sass.NodePackageImporter(project)],
        logger: { warn: message => warnings.push(message), debug: message => warnings.push(message) },
      });
    } catch (error) {
      throw new Error(`the SCSS engine of the installed package (${file}):\n${error.message}`, { cause: error });
    }
    const failures = [
      ...warnings.map(warning => `warning: ${warning}`),
      ...expected.filter(text => !result.css.includes(text)).map(text => `no ${text} in the CSS`),
      ...result.loadedUrls
        .filter(url => url.protocol === 'file:' && path.basename(fileURLToPath(url)) !== file)
        .map(url => fs.realpathSync(fileURLToPath(url)))
        .filter(loaded => !loaded.startsWith(modules + path.sep))
        .map(loaded => `${loaded}: loaded from outside of the installed package`),
    ];
    if (failures.length) {
      throw new Error(`the SCSS engine of the installed package (${file}):\n${failures.join('\n')}`);
    }
  }
};

/** The page of the Vite project: three components of the package, hydrated from the custom elements built in the page. */
const VITE_PAGE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>dot-stash custom elements</title>
    <link rel="icon" href="data:," />
  </head>
  <body>
    <ds-trigger id="trigger" type="button" mods="sm">Open</ds-trigger>
    <ds-range id="range"><input type="range" aria-label="Volume" min="0" max="10" value="4" /></ds-range>
    <ds-panel-group id="panels" label="Product">
      <ds-panel><span slot="title">One</span><p>One content</p></ds-panel>
      <ds-panel><span slot="title">Two</span><p>Two content</p></ds-panel>
    </ds-panel-group>
    <script type="module" src="./main.js"></script>
  </body>
</html>
`;

/** The module of the Vite project: the components it uses are imported one by one, and defined explicitly. */
const VITE_MAIN = `import 'dot-stash/dist/css/default.css';
import { defineCustomElement as defineTrigger } from 'dot-stash/components/ds-trigger.js';
import { defineCustomElement as defineRange } from 'dot-stash/components/ds-range.js';
import { defineCustomElement as definePanelGroup } from 'dot-stash/components/ds-panel-group.js';
import { defineCustomElement as definePanel } from 'dot-stash/components/ds-panel.js';

defineTrigger();
defineRange();
definePanelGroup();
definePanel();
`;

const MIME_TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

/** Serves a folder of static files over HTTP on 127.0.0.1 (a free port); resolves with its address and a function that stops the server. */
const serveFolder = folder =>
  new Promise((resolve, reject) => {
    const server = http.createServer((request, response) => {
      const name = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
      const file = path.join(folder, name.endsWith('/') ? `${name}index.html` : name);
      if (!file.startsWith(folder + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, { 'content-type': MIME_TYPES[path.extname(file)] ?? 'application/octet-stream' });
      fs.createReadStream(file).pipe(response);
    });
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      resolve({ url: `http://127.0.0.1:${server.address().port}/`, close: () => new Promise(done => server.close(done)) });
    });
  });

/**
 * Builds a small Vite project that imports the components of the installed package one by one (the production build), then
 * opens it in Chromium: `ds-trigger`, `ds-range` and `ds-panel` must hydrate, every request must succeed and the page must
 * log no error. Vite and Playwright are those of the repository, as is `@stencil/core`, which the custom elements import
 * (the optional peer dependency of the package): it is linked into the project, as a project that installs it has it.
 */
const checkViteBuild = async project => {
  const { build } = await import('vite');
  const { chromium } = await import('playwright');

  const modules = path.join(project, 'node_modules');
  fs.mkdirSync(path.join(modules, '@stencil'), { recursive: true });
  fs.symlinkSync(path.join(root, 'node_modules', '@stencil', 'core'), path.join(modules, '@stencil', 'core'), 'junction');

  const app = path.join(project, 'vite-app');
  fs.mkdirSync(app);
  fs.writeFileSync(path.join(app, 'index.html'), VITE_PAGE);
  fs.writeFileSync(path.join(app, 'main.js'), VITE_MAIN);
  const warnings = [];
  const logger = {
    hasWarned: false,
    info() {},
    warn: message => warnings.push(message),
    warnOnce: message => warnings.push(message),
    error: message => warnings.push(message),
    clearScreen() {},
    hasErrorLogged: () => false,
  };
  try {
    await build({ root: app, configFile: false, logLevel: 'warn', customLogger: logger, build: { outDir: 'build', emptyOutDir: true } });
  } catch (error) {
    throw new Error(`the Vite build of the custom elements of the installed package:\n${error.message}`, { cause: error });
  }
  if (warnings.length) {
    throw new Error(`the Vite build of the custom elements of the installed package:\n${warnings.join('\n')}`);
  }

  const server = await serveFolder(path.join(app, 'build'));
  let browser;
  try {
    // CHROMIUM_PATH: a Chromium of the machine, as for the browser tests (vitest.config.mts).
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
    const page = await browser.newPage();
    const problems = [];
    page.on('response', response => response.status() >= 400 && problems.push(`${response.status()} ${response.url()}`));
    page.on('requestfailed', request => problems.push(`failed ${request.url()}`));
    page.on('pageerror', error => problems.push(`error: ${error.message}`));
    page.on('console', message => message.type() === 'error' && problems.push(`console: ${message.text()}`));
    await page.goto(server.url, { waitUntil: 'networkidle' });
    try {
      await page.waitForFunction(() => ['ds-trigger', 'ds-range', 'ds-panel'].every(tag => document.querySelector(tag)?.classList.contains('hydrated')), null, { timeout: 10000 });
    } catch {
      // The report below says which one.
    }
    const state = await page.evaluate(() => ({
      hydrated: Object.fromEntries(['ds-trigger', 'ds-range', 'ds-panel-group', 'ds-panel'].map(tag => [tag, !!document.querySelector(tag)?.classList.contains('hydrated')])),
      trigger: document.querySelector('ds-trigger')?.classList.contains('ds-button'),
      fill: document.querySelector('ds-range')?.style.getPropertyValue('--ds-range-fill'),
      tabs: [...document.querySelectorAll('ds-panel .ds-panel__control')].map(control => control.getAttribute('role')),
      // Only what the page imports is defined: the components are imported one by one.
      modal: customElements.get('ds-modal') !== undefined,
    }));
    const failures = [
      ...Object.entries(state.hydrated)
        .filter(([, hydrated]) => !hydrated)
        .map(([tag]) => `${tag} did not hydrate`),
      ...(state.trigger ? [] : ['ds-trigger renders no .ds-button']),
      ...(state.fill === '40%' ? [] : [`ds-range: --ds-range-fill is "${state.fill}", not "40%"`]),
      ...(state.tabs.length === 2 && state.tabs.every(role => role === 'tab') ? [] : [`ds-panel: the tabs are ${JSON.stringify(state.tabs)}`]),
      ...(state.modal ? ['ds-modal is defined, which the page does not import'] : []),
      ...problems,
    ];
    if (failures.length) {
      throw new Error(`the production build of a Vite project that imports the custom elements of the installed package:\n${failures.join('\n')}`);
    }
  } finally {
    await browser?.close();
    await server.close();
  }
};

/** Packs the package into a folder; the path of the archive. */
const pack = async destination => {
  const [{ filename }] = JSON.parse(await runNpm(['pack', '--json', '--pack-destination', destination], root));
  return path.join(destination, filename);
};

/** Checks an archive of npm pack, installed by its address in a new project; throws with what failed. */
export const checkPackage = async archive => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'dot-stash-package-'));
  let server;
  try {
    const file = archive ? path.resolve(archive) : await pack(temp);
    if (!fs.existsSync(file)) {
      throw new Error(`${file}: no such archive`);
    }
    const project = path.join(temp, 'project');
    fs.mkdirSync(project);
    fs.writeFileSync(path.join(project, 'package.json'), `${JSON.stringify({ name: 'dot-stash-package-check', private: true, type: 'module' }, null, 2)}\n`);

    server = await serve(file);
    console.log(`npm install ${server.url}`);
    await runNpm(['install', '--no-audit', '--no-fund', '--ignore-scripts', server.url], project);
    const dependency = JSON.parse(fs.readFileSync(path.join(project, 'package.json'), 'utf8')).dependencies?.['dot-stash'];
    if (dependency !== server.url) {
      throw new Error(`the project does not depend on dot-stash by the address of the archive (dependencies: ${dependency})`);
    }

    fs.writeFileSync(path.join(project, 'check.mjs'), ENTRY_POINTS_CHECK);
    try {
      await run(process.execPath, ['check.mjs'], { cwd: project });
    } catch (error) {
      throw new Error(`the entry points of the installed package:\n${error.stderr || error.message}`, { cause: error });
    }
    console.log('Entry points (import, require) and stylesheets: ok');

    fs.writeFileSync(path.join(project, 'index.ts'), TYPES_CHECK);
    fs.writeFileSync(path.join(project, 'tsconfig.json'), JSON.stringify(TSCONFIG));
    try {
      await run(process.execPath, [path.join(root, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', project], { cwd: project });
    } catch (error) {
      throw new Error(`the types of the installed package:\n${error.stdout || error.stderr || error.message}`, { cause: error });
    }
    console.log('Types (moduleResolution bundler): ok');

    checkScss(project);
    console.log('SCSS engine and default theme (load path, pkg:): ok');

    await checkViteBuild(project);
    console.log('Custom elements (Vite production build, Chromium): ok');
    return file;
  } finally {
    await server?.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
};

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const args = process.argv.slice(2);
  if (args.length > 1 || args.some(arg => arg.startsWith('-'))) {
    console.error('Usage: node scripts/check-package.mjs [<archive>]');
    process.exit(2);
  }
  try {
    const file = await checkPackage(args[0]);
    console.log(`${path.basename(file)} installs by its address.`);
  } catch (error) {
    console.error(`Error: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  }
}
