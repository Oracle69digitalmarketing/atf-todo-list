'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { documentProjectSchema } from '@/lib/validations';
import {
  DOCUMENT_BUCKET,
  MAX_FILE_SIZE_BYTES,
  STALE_PROCESSING_MS,
  type DocumentStatus,
} from '@/lib/documents/constants';
import { validateDocumentFile } from '@/lib/documents/validation';
import { computeSha256Hex } from '@/lib/documents/checksum';
import { buildDocumentObjectPath } from '@/lib/documents/path';
import { processDocument, type ProcessDocumentRecord } from '@/lib/documents/processor';
import { createProcessorDependencies } from '@/lib/documents/runtime';
import {
  consumeRateLimit,
  rateLimitMessage,
  RateLimitError,
} from '@/lib/rate-limit';

export interface DocumentActionResult {
  success?: boolean;
  error?: string;
  warning?: string;
  duplicate?: boolean;
  documentId?: string;
  status?: DocumentStatus;
  chunkCount?: number;
}

export interface DocumentListItem {
  id: string;
  project_id: string;
  name: string;
  mime_type: string;
  file_size: number;
  status: DocumentStatus;
  error_message: string | null;
  sha256_hash: string;
  processing_started_at: string | null;
  created_at: string;
  updated_at: string;
}

function friendlyStorageError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('bucket not found') || lower.includes('not found')) {
    return 'Document storage is not configured yet. Please try again later.';
  }
  if (lower.includes('exceeded the maximum') || lower.includes('too large')) {
    return 'The file exceeds the maximum allowed storage size.';
  }
  if (lower.includes('mime')) {
    return 'That file type is not permitted by document storage.';
  }
  if (lower.includes('already exists') || lower.includes('duplicate')) {
    return 'A file with this name already exists. Please retry with a different name.';
  }
  return 'The file could not be uploaded. Please retry.';
}

async function getAuthenticatedClient() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) {
    return { supabase, user: null as null };
  }
  return { supabase, user };
}

async function verifyProjectOwnership(
  supabase: Awaited<ReturnType<typeof createClient>>,
  projectId: string,
  ownerId: string
): Promise<boolean> {
  const { data, error } = await supabase
    .from('projects')
    .select('id')
    .eq('id', projectId)
    .eq('owner_id', ownerId)
    .maybeSingle();

  return !error && Boolean(data);
}

export async function listDocuments(projectId: string): Promise<{
  documents?: DocumentListItem[];
  error?: string;
}> {
  const validation = documentProjectSchema.safeParse({ projectId });
  if (!validation.success) {
    return { error: validation.error.errors[0].message };
  }

  const { supabase, user } = await getAuthenticatedClient();
  if (!user) return { error: 'Unauthorized' };

  const ownsProject = await verifyProjectOwnership(supabase, projectId, user.id);
  if (!ownsProject) {
    return { error: 'Project not found or does not belong to you.' };
  }

  const { data, error } = await supabase
    .from('documents')
    .select(
      'id, project_id, name, mime_type, file_size, status, error_message, sha256_hash, processing_started_at, created_at, updated_at'
    )
    .eq('project_id', projectId)
    .eq('owner_id', user.id)
    .order('created_at', { ascending: false });

  if (error) {
    return { error: 'Documents could not be loaded.' };
  }

  return { documents: (data || []) as DocumentListItem[] };
}

export async function uploadDocument(formData: FormData): Promise<DocumentActionResult> {
  const { supabase, user } = await getAuthenticatedClient();
  if (!user) return { error: 'Unauthorized' };

  const projectId = String(formData.get('projectId') || '');
  const validation = documentProjectSchema.safeParse({ projectId });
  if (!validation.success) {
    return { error: validation.error.errors[0].message };
  }

  const fileEntry = formData.get('file');
  const file = fileEntry as unknown as {
    name?: string;
    type?: string;
    size?: number;
    arrayBuffer?: () => Promise<ArrayBuffer>;
  } | null;

  if (!file || typeof file.arrayBuffer !== 'function' || !file.name) {
    return { error: 'No file was provided.' };
  }

  const fileValidation = validateDocumentFile({
    name: file.name,
    type: file.type || '',
    size: typeof file.size === 'number' ? file.size : -1,
  });

  if (!fileValidation.valid) {
    return { error: fileValidation.error };
  }

  const ownsProject = await verifyProjectOwnership(supabase, projectId, user.id);
  if (!ownsProject) {
    return { error: 'Project not found or does not belong to you.' };
  }

  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return { error: 'The file could not be read. Please try again.' };
  }

  if (bytes.byteLength === 0) {
    return { error: 'The selected file is empty.' };
  }

  if (bytes.byteLength > MAX_FILE_SIZE_BYTES) {
    return { error: 'File is too large. Maximum size is 10 MB.' };
  }

  const sha256Hash = computeSha256Hex(bytes);

  const { data: existing, error: existingError } = await supabase
    .from('documents')
    .select('id, name')
    .eq('project_id', projectId)
    .eq('owner_id', user.id)
    .eq('sha256_hash', sha256Hash)
    .maybeSingle();

  if (existingError) {
    return { error: 'Could not check for duplicate documents.' };
  }

  if (existing) {
    return {
      duplicate: true,
      error: `This file has already been uploaded as "${existing.name}".`,
    };
  }

  try {
    const limit = await consumeRateLimit(supabase, 'upload');
    if (!limit.allowed) {
      return { error: rateLimitMessage('upload', limit) };
    }
  } catch (error) {
    if (error instanceof RateLimitError) {
      return { error: error.message };
    }
    return { error: 'The upload could not be started. Please retry shortly.' };
  }

  const documentId = randomUUID();
  const objectPath = buildDocumentObjectPath(projectId, documentId, file.name);
  const mimeType = fileValidation.mimeType!;

  const { error: uploadError } = await supabase.storage
    .from(DOCUMENT_BUCKET)
    .upload(objectPath, bytes, {
      contentType: mimeType,
      upsert: false,
    });

  if (uploadError) {
    return { error: friendlyStorageError(uploadError.message) };
  }

  const { error: insertError } = await supabase.from('documents').insert({
    id: documentId,
    owner_id: user.id,
    project_id: projectId,
    name: file.name.slice(0, 255),
    file_path: objectPath,
    mime_type: mimeType,
    file_size: bytes.byteLength,
    status: 'pending',
    sha256_hash: sha256Hash,
  });

  if (insertError) {
    // Clean up the orphaned storage object; the database has no record of it.
    await supabase.storage.from(DOCUMENT_BUCKET).remove([objectPath]);

    if (insertError.code === '23505') {
      return {
        duplicate: true,
        error: 'This file has already been uploaded to this project.',
      };
    }
    return { error: 'The document record could not be created. Please retry.' };
  }

  const record: ProcessDocumentRecord = {
    id: documentId,
    ownerId: user.id,
    projectId,
    name: file.name,
    filePath: objectPath,
    mimeType,
    fileSize: bytes.byteLength,
    status: 'pending',
  };

  const dependencies = createProcessorDependencies(supabase, user.id);
  const result = await processDocument(record, dependencies);

  revalidatePath('/dashboard');

  if (result.status === 'failed') {
    return {
      success: false,
      documentId,
      status: 'failed',
      error: result.error || 'Document processing failed.',
    };
  }

  return {
    success: true,
    documentId,
    status: result.status,
    chunkCount: result.chunkCount,
  };
}

function isStaleProcessing(document: {
  status: string;
  processing_started_at: string | null;
}): boolean {
  if (document.status !== 'processing') return false;
  if (!document.processing_started_at) return true;
  const started = new Date(document.processing_started_at).getTime();
  if (!Number.isFinite(started)) return true;
  return Date.now() - started > STALE_PROCESSING_MS;
}

async function claimProcessing(
  supabase: Awaited<ReturnType<typeof createClient>>,
  document: { id: string; status: string; processing_started_at: string | null },
  ownerId: string
): Promise<{ claimed: boolean; error?: string }> {
  const patch = {
    status: 'processing',
    processing_started_at: new Date().toISOString(),
    processing_lease_id: randomUUID(),
    error_message: null,
  };

  // Single conditional UPDATE is the atomic claim. Only one concurrent request
  // can move the row out of the expected state (or past the stale cutoff).
  let query = supabase
    .from('documents')
    .update(patch)
    .eq('id', document.id)
    .eq('owner_id', ownerId);

  if (document.status === 'processing') {
    if (document.processing_started_at) {
      const cutoff = new Date(Date.now() - STALE_PROCESSING_MS).toISOString();
      query = query.eq('status', 'processing').lt('processing_started_at', cutoff);
    } else {
      query = query.eq('status', 'processing').is('processing_started_at', null);
    }
  } else {
    query = query.eq('status', document.status);
  }

  const { data, error } = await query.select('id');

  if (error) {
    return { claimed: false, error: 'The document could not be claimed for processing.' };
  }
  if (!data || data.length === 0) {
    return {
      claimed: false,
      error: 'This document is already being processed. Please wait and retry.',
    };
  }
  return { claimed: true };
}

export async function retryDocumentProcessing(
  documentId: string
): Promise<DocumentActionResult> {
  const { supabase, user } = await getAuthenticatedClient();
  if (!user) return { error: 'Unauthorized' };

  const { data: document, error } = await supabase
    .from('documents')
    .select(
      'id, project_id, name, file_path, mime_type, file_size, status, processing_started_at'
    )
    .eq('id', documentId)
    .eq('owner_id', user.id)
    .maybeSingle();

  if (error || !document) {
    return { error: 'Document not found or does not belong to you.' };
  }

  const recoverable =
    document.status === 'failed' ||
    document.status === 'pending' ||
    isStaleProcessing(document);

  if (!recoverable) {
    return {
      error:
        'Only failed documents, pending documents, or processing documents whose claim is stale can be retried.',
    };
  }

  const claim = await claimProcessing(supabase, document, user.id);
  if (!claim.claimed) {
    return { error: claim.error || 'The document could not be claimed for processing.' };
  }

  const record: ProcessDocumentRecord = {
    id: document.id,
    ownerId: user.id,
    projectId: document.project_id,
    name: document.name,
    filePath: document.file_path,
    mimeType: document.mime_type,
    fileSize: document.file_size,
    status: 'processing',
  };

  const dependencies = createProcessorDependencies(supabase, user.id);
  const result = await processDocument(record, dependencies);

  revalidatePath('/dashboard');

  if (result.status === 'failed') {
    return { success: false, documentId, status: 'failed', error: result.error };
  }

  return {
    success: true,
    documentId,
    status: result.status,
    chunkCount: result.chunkCount,
  };
}

export async function deleteDocument(documentId: string): Promise<DocumentActionResult> {
  const { supabase, user } = await getAuthenticatedClient();
  if (!user) return { error: 'Unauthorized' };

  const { data: document, error } = await supabase
    .from('documents')
    .select('id, file_path')
    .eq('id', documentId)
    .eq('owner_id', user.id)
    .maybeSingle();

  if (error || !document) {
    return { error: 'Document not found or does not belong to you.' };
  }

  const { error: storageError } = await supabase.storage
    .from(DOCUMENT_BUCKET)
    .remove([document.file_path]);

  if (storageError) {
    return {
      error:
        'The stored file could not be removed, so the document was not deleted. Please retry.',
    };
  }

  const { error: deleteError } = await supabase
    .from('documents')
    .delete()
    .eq('id', documentId)
    .eq('owner_id', user.id);

  if (deleteError) {
    return { error: 'The document record could not be deleted. Please retry.' };
  }

  revalidatePath('/dashboard');
  return { success: true };
}
