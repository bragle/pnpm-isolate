import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { load } from 'js-yaml';


const cli = fileURLToPath(new URL('../dist/pnpm-isolate.js', import.meta.url));

test('isolates a workspace that declares a pnpm engine without using npm metadata', () => {

	const workspace = mkdtempSync(join(tmpdir(), 'pnpm-isolate-'));

	try {

		const packages = {
			'.': { name: 'root', private: true, engines: { pnpm: '>=12' } },
			app: { name: 'app', dependencies: { shared: 'workspace:*' } },
			shared: { name: 'shared' },
			unrelated: { name: 'unrelated' }
		};

		for (const [ directory, manifest ] of Object.entries(packages)) {

			mkdirSync(join(workspace, directory), { recursive: true });
			writeFileSync(join(workspace, directory, 'package.json'), JSON.stringify(manifest));

		}

		writeFileSync(join(workspace, 'pnpm-workspace.yaml'), 'packages: [app, shared, unrelated]\n');
		writeFileSync(join(workspace, 'pnpm-lock.yaml'), `
lockfileVersion: '9.0'
importers:
  .: {}
  app:
    dependencies:
      shared:
        specifier: workspace:*
        version: link:../shared
  shared: {}
  unrelated: {}
`);

		const env = { ...process.env };
		delete env.npm_package_name;
		delete env.npm_package_version;

		execFileSync(process.execPath, [ cli, './app' ], { cwd: workspace, env });

		const manifest = load(readFileSync(join(workspace, 'pnpm-workspace.yaml'), 'utf8'));
		const lockfile = load(readFileSync(join(workspace, 'pnpm-lock.yaml'), 'utf8'));

		assert.deepEqual(manifest.packages, [ 'app', 'shared' ]);
		assert.deepEqual(Object.keys(lockfile.importers), [ '.', 'app', 'shared' ]);
		assert.equal(lockfile.importers.app.dependencies.shared.version, 'link:../shared');
		assert.deepEqual(JSON.parse(readFileSync(join(workspace, 'package.json'), 'utf8')), packages['.']);

	} finally {

		rmSync(workspace, { recursive: true, force: true });

	}

});
