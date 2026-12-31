import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(process.cwd());
const readRepoFile = (relPath: string): string => readFileSync(resolve(ROOT, relPath), 'utf8');

describe('Cloud Run billing & old-revision safeguards', () => {
  it('enforces scale-to-zero, request-based CPU throttling, latest-only traffic, and image cleanup in Terraform', () => {
    const tf = readRepoFile('infra/main.tf');

    // Never allocate idle instances on revisions (prevents old tagged/serving revisions from billing 24/7)
    expect(tf).toMatch(/min_instance_count\s*=\s*0/);
    expect(tf).not.toMatch(/min_instance_count\s*=\s*[1-9]/);

    // Explicit request-based billing (CPU throttled when idle, never instance-based)
    expect(tf).toMatch(/cpu_idle\s*=\s*true/);
    expect(tf).not.toMatch(/cpu_idle\s*=\s*false/);

    // Route 100% traffic to the latest revision so old revisions don't stay pinned in a traffic split
    expect(tf).toContain('TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST');

    // Automatically prune old container images in Artifact Registry to prevent unbounded storage costs
    expect(tf).toContain('cleanup_policies');
  });

  it('enforces scale-to-zero flags, traffic cutover, and automatic old-revision pruning in release workflow', () => {
    const workflow = readRepoFile('.github/workflows/release.yml');

    // Every deploy explicitly enforces scale-to-zero and request-based billing
    expect(workflow).toContain('--min-instances=0');
    expect(workflow).toContain('--cpu-throttling');

    // Stable releases route 100% default traffic to the latest revision
    expect(workflow).toContain('--to-latest');

    // Post-deploy step automatically deletes old unreferenced Cloud Run revisions
    expect(workflow).toContain('gcloud run revisions list');
    expect(workflow).toContain('gcloud run revisions delete');
  });
});
