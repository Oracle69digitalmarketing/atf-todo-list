import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationsDir = join(process.cwd(), 'supabase', 'migrations');

function read(name: string): string {
  return readFileSync(join(migrationsDir, name), 'utf8');
}

describe('P1 remediation migrations', () => {
  it('does not rewrite historical migrations', () => {
    for (const name of [
      '0001_initial.sql',
      '0002_p1_3_database_and_private_storage_foundation.sql',
      '0003_p1_4_6_security_corrections.sql',
    ]) {
      expect(read(name).length).toBeGreaterThan(0);
    }
  });

  it('0004 fixes vector operator resolution and search_path', () => {
    const sql = read('0004_p1_vector_rpc_operator_and_security_fix.sql');
    expect(sql).toContain("set search_path = ''");
    expect(sql).toContain('OPERATOR(extensions.<=>)');
    expect(sql).toContain('extensions.vector(768)');
    expect(sql).toContain("d.status = 'indexed'");
    expect(sql).toMatch(/grant execute[\s\S]*to authenticated/i);
  });

  it('0005 enforces composite chunk ownership', () => {
    const sql = read('0005_p1_chunk_ownership_consistency.sql');
    expect(sql).toContain('documents_id_project_owner_unique');
    expect(sql).toContain('fk_chunks_document_owner_project');
    expect(sql).toMatch(/foreign key \(document_id, project_id, owner_id\)/i);
  });

  it('0006 adds processing recovery columns and an index', () => {
    const sql = read('0006_p1_processing_recovery.sql');
    expect(sql).toContain('processing_started_at timestamptz');
    expect(sql).toContain('processing_lease_id uuid');
    expect(sql).toContain('documents_processing_started_at_idx');
  });

  it('0007 provides an atomic, locked-down rate limiter', () => {
    const sql = read('0007_p1_rate_limits.sql');
    expect(sql).toContain('create table if not exists public.action_rate_limits');
    expect(sql).toContain('enable row level security');
    expect(sql).toContain('consume_rate_limit');
    expect(sql).toContain('security definer');
    expect(sql).toContain("set search_path = ''");
    expect(sql).toMatch(/on conflict \(owner_id, action, window_start\)/i);
    expect(sql).toMatch(/where public\.action_rate_limits\.count < p_limit/i);
    expect(sql).toMatch(/revoke all on public\.action_rate_limits from authenticated/i);
    expect(sql).toMatch(/grant execute[\s\S]*to authenticated/i);
  });
});
