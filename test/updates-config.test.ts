import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// Installed copies update from the releases repository named in package.json (build.publish); the install
// scripts must publish to that same repository, and Settings must link to it. A mismatch means copies
// never see new versions, which no other test would notice.
const root = path.join(__dirname, '..');
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');

describe('automatic updates configuration', () => {
  it('uses one releases repository everywhere', () => {
    const pkg = JSON.parse(read('package.json'));
    const pub = pkg.build.publish[0];
    expect(pub).toMatchObject({ provider: 'github', owner: 'jeffls62' });
    const repo = `${pub.owner}/${pub.repo}`;
    expect(read('src/main/updates.ts')).toContain(`https://github.com/${repo}/releases/latest`);
    expect(read('scripts/install/install-windows.ps1')).toContain(`$releases = '${repo}'`);
    expect(read('scripts/install/install-linux.sh')).toContain(`RELEASES=${repo}`);
    expect(read('scripts/ci/release.sh')).toContain(`RELEASES=${repo}`);
    expect(read('.github/workflows/build.yml')).toContain('secrets.GITHUB_TOKEN');
    expect(pkg.dependencies['electron-updater']).toBeTruthy();
  });

  it('the Windows installer name matches what the script uploads', () => {
    const pkg = JSON.parse(read('package.json'));
    expect(pkg.build.win.artifactName).toBe('Contacts-Setup-${version}.exe');
    expect(read('scripts/install/install-windows.ps1')).toContain('release\\latest.yml');
  });
});
