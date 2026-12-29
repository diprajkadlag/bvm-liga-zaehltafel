import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { HtmlTagDescriptor, Plugin } from 'vite';
import { describe, expect, it, vi } from 'vitest';
import viteConfig from '../../vite.config';

// Vite itself does not start in the test browser, and only our own plugin counts here
vi.mock('vite', () => ({ defineConfig: (config: unknown) => config }));
vi.mock('@vitejs/plugin-react', () => ({ default: () => null }));
vi.mock('@tailwindcss/vite', () => ({ default: () => null }));

/** The rules that the build writes into a page. */
function policyOf(html: string): string {
  const plugin = (viteConfig.plugins as Array<Plugin | null>).find(
    (p) => p?.name === 'bvm-content-security-policy',
  );
  const { handler } = plugin!.transformIndexHtml as {
    handler: (html: string) => HtmlTagDescriptor[];
  };
  return String(handler(html)[0]!.attrs!.content);
}

describe('Content security policy of the built page', () => {
  it('allows the own script of the page, the database, and no other server', () => {
    const page = fs
      .readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8')
      .replaceAll('\r\n', '\n');
    const script = /<script>([\s\S]*?)<\/script>/.exec(page)![1]!;
    const hash = createHash('sha256').update(script).digest('base64');
    const policy = policyOf(page);
    expect(policy).toContain(`script-src 'self' 'sha256-${hash}';`);
    expect(policy).toContain(
      "connect-src 'self' https://firestore.googleapis.com;",
    );
    expect(policy.match(/https?:[^ ;]+/g)).toEqual([
      'https://firestore.googleapis.com',
    ]);
  });

  it('is the same for a page with the line ends of Windows', () => {
    const page = '<script>\n  start();\n</script>';
    expect(policyOf(page.replaceAll('\n', '\r\n'))).toBe(policyOf(page));
  });
});
