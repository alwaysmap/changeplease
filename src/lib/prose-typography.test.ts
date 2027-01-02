import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = process.cwd();
const INLINE_TAG = '(?:strong|em|a|code|span|b|i|u|mark|small|abbr|sub|sup)';

function readRepoFile(relPath: string): string {
  return readFileSync(join(REPO_ROOT, relPath), 'utf8');
}

function collectAstroFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectAstroFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.astro')) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

function maskPreservingNewlines(input: string): string {
  return input.replace(/[^\n]/g, ' ');
}

function maskNonTemplateSections(source: string): string {
  let masked = source;
  if (masked.startsWith('---')) {
    masked = masked.replace(/^---[\s\S]*?---/, maskPreservingNewlines);
  }
  masked = masked.replace(/<style\b[^>]*>[\s\S]*?<\/style>/g, maskPreservingNewlines);
  masked = masked.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, maskPreservingNewlines);
  return masked;
}

describe('prose typography, spacing, and copy consistency', () => {
  it('prevents Astro inline-tag newline whitespace stripping across all templates', () => {
    const astroFiles = collectAstroFiles(join(REPO_ROOT, 'src'));
    const beforeOpenRe = new RegExp(`([A-Za-z0-9.!?,;:])\\n[ \\t]*<${INLINE_TAG}\\b`, 'g');
    const afterCloseRe = new RegExp(`</${INLINE_TAG}>\\n[ \\t]*[A-Za-z0-9(]`, 'g');
    const violations: string[] = [];

    for (const filePath of astroFiles) {
      const rel = relative(REPO_ROOT, filePath);
      const masked = maskNonTemplateSections(readFileSync(filePath, 'utf8'));
      for (const re of [beforeOpenRe, afterCloseRe]) {
        re.lastIndex = 0;
        let match: RegExpExecArray | null;
        while ((match = re.exec(masked)) !== null) {
          const line = masked.slice(0, match.index).split('\n').length;
          violations.push(`${rel}:${line} -> ${JSON.stringify(match[0])}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('keeps accessible and copy-paste whitespace on location detail pages and map cards', () => {
    for (const rel of [
      'src/pages/[tenant]/location/[slug].astro',
      'src/pages/location/[slug].astro',
    ]) {
      const src = readRepoFile(rel);
      expect(src, `${rel} .meta separator spacing`).toContain(
        `</span>{' '}\n      <span class="meta__sep" aria-hidden="true">·</span>{' '}\n      <span>{location.city}, {location.state}</span>`,
      );
      expect(src, `${rel} population pill separator`).toContain(
        `<span class="visually-hidden">, </span>`,
      );
    }

    const locator = readRepoFile('src/components/Locator.astro');
    expect(locator).toContain(`<span class="visually-hidden"> (Featured)</span>`);
    expect(locator).toContain(
      `{' '}\n                        <span class="cafe-card__meta-sep">·</span>{' '}\n                        <span class="cafe-card__tag">{p}</span>`,
    );
  });

  it('enforces hyphen, dash, and spelling invariants across fixtures, templates, and strategy docs', () => {
    for (const fixturePath of [
      'public/fixtures/locations.json',
      'public/fixtures/locations.dense.json',
    ]) {
      const items = JSON.parse(readRepoFile(fixturePath)) as Array<{
        name?: string;
        mission?: string;
      }>;
      for (const item of items) {
        expect(item.name ?? '', fixturePath).not.toContain(' - ');
        expect(item.mission ?? '', fixturePath).not.toContain(' - ');
      }
    }

    const about = readRepoFile('src/pages/about.astro');
    expect(about).toContain('underserved communities');
    expect(about).not.toContain('under-served');

    const forbiddenSocialImpactPhrases = [
      'social impact business',
      'social impact mission',
      'social impact organizations',
      'Social impact map',
      'Social impact business map',
      'Social impact directory map',
    ];
    for (const rel of [
      'src/pages/suggest.astro',
      'src/pages/enroll.astro',
      'src/pages/[tenant]/about.astro',
      'src/pages/[tenant]/admin/index.astro',
      'src/lib/qr.ts',
    ]) {
      const content = readRepoFile(rel);
      for (const phrase of forbiddenSocialImpactPhrases) {
        expect(content, `${rel} should hyphenate "${phrase}"`).not.toContain(phrase);
      }
    }

    const admin = readRepoFile('src/pages/[tenant]/admin/index.astro');
    expect(admin).toContain('single-business map');
    expect(admin).not.toContain('single business map');

    const strategy = readRepoFile('STRATEGY.md');
    expect(strategy).toContain('nonprofits');
    expect(strategy).not.toContain('non-profits');
  });

  it('keeps UI terminology aligned and removes stale repository/route references', () => {
    const help = readRepoFile('src/pages/help.astro');
    expect(help).toContain('Embed Map on Your Website');
    expect(help).toContain('Print QR Flyer');
    expect(help).toContain('Organization Admin');
    expect(help).not.toContain('Website Map Builder');
    expect(help).not.toContain('<strong>Print Flyer</strong>');
    expect(help).not.toContain('Directory Admin');
    expect(help).not.toContain('hours,');
    expect(help).not.toMatch(/iframe/i);

    const admin = readRepoFile('src/pages/[tenant]/admin/index.astro');
    const portal = readRepoFile('src/pages/[tenant]/portal/index.astro');
    expect(admin).toContain('Organization Admin');
    expect(admin).not.toContain('Regional Admin');
    expect(portal).toContain('Organization Admin');
    expect(portal).not.toContain('Regional Admin');

    const readme = readRepoFile('README.md');
    expect(readme).toContain('https://esemaps.org');
    expect(readme).not.toContain('ese-web-e3uh7g42jq-uc.a.run.app');

    const security = readRepoFile('SECURITY.md');
    expect(security).toContain('alwaysmap/ese-web');
    expect(security).not.toContain('alwaysmap/changeplease');

    const infraReadme = readRepoFile('infra/README.md');
    expect(infraReadme).toContain('--service ese-web');
    expect(infraReadme).not.toContain('--service changeplease');

    const handoff = readRepoFile('docs/HANDOFF.md');
    expect(handoff).not.toContain('/platform');

    const siteOwner = readRepoFile('src/pages/site-owner/index.astro');
    expect(siteOwner).not.toContain('/platform');

    const suggest = readRepoFile('src/pages/suggest.astro');
    expect(suggest).toContain('docs/OPERATIONS.md');
    expect(suggest).not.toContain('<code>SETUP.md</code>');
  });

  it('bans LLM filler phrasing in user-facing templates and requires human-writing guardrail in AGENTS.md', () => {
    const agentsMd = readRepoFile('AGENTS.md');
    expect(agentsMd).toContain('## 5. Plain, Human-Sounding Copy (No LLM Filler)');
    expect(agentsMd).toContain('simple, honest numbers');

    const astroFiles = collectAstroFiles(join(REPO_ROOT, 'src'));
    const llmFillerRe =
      /\b(honest(?:ly|y)?|convenience metrics|meaningful work|choice that compounds|delve|tapestry|testament|underscore[sd]?|seamless(?:ly)?|frictionless|game-chang\w*|transformative|supercharg\w*|synerg\w*|holistic|bespoke)\b/gi;
    const violations: string[] = [];

    for (const filePath of astroFiles) {
      const rel = relative(REPO_ROOT, filePath);
      const masked = maskNonTemplateSections(readFileSync(filePath, 'utf8'));
      llmFillerRe.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = llmFillerRe.exec(masked)) !== null) {
        const line = masked.slice(0, match.index).split('\n').length;
        violations.push(`${rel}:${line} -> "${match[0]}"`);
      }
    }

    expect(violations).toEqual([]);
  });

  it('places the sample map right after the hero heading and moves the pronunciation eyebrow lower on the landing page', () => {
    const landing = readRepoFile('src/pages/index.astro');
    const h1Idx = landing.indexOf('<h1>');
    const mapIdx = landing.indexOf('<figure class="sample-map"');
    const leadIdx = landing.indexOf('<p class="hero__lead">');
    const eyebrowIdx = landing.indexOf(
      'ESE Maps (pronounced "easy maps") · Employment Social Enterprises',
    );
    const howItWorksIdx = landing.indexOf('class="how-it-works"');

    expect(h1Idx).toBeGreaterThan(-1);
    expect(mapIdx).toBeGreaterThan(h1Idx);
    expect(leadIdx).toBeGreaterThan(mapIdx);
    expect(eyebrowIdx).toBeGreaterThan(howItWorksIdx);
  });
});

