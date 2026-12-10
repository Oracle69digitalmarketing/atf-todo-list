import { pgTable, uuid, varchar, text, timestamp, boolean, integer, index, unique, foreignKey, customType } from 'drizzle-orm/pg-core';

const vector = customType<{ data: number[]; driverData: string }>({
  dataType(config) {
    return 'vector(768)';
  },
  toDriver(value: number[]): string {
    return JSON.stringify(value);
  },
  fromDriver(value: string | number[]): number[] {
    if (typeof value === 'string') {
      try {
        return JSON.parse(value);
      } catch {
        return [];
      }
    }
    return value;
  },
});

export const profiles = pgTable('profiles', {
  id: uuid('id').primaryKey(),
  display_name: varchar('display_name', { length: 255 }).notNull(),
  created_at: timestamp('created_at').defaultNow().notNull(),
  updated_at: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [
  index('profiles_id_idx').on(table.id),
]);

export const projects = pgTable('projects', {
  id: uuid('id').primaryKey().defaultRandom(),
  owner_id: uuid('owner_id').references(() => profiles.id, { onDelete: 'cascade' }).notNull(),
  name: varchar('name', { length: 255 }).notNull(),
  description: text('description'),
  status: varchar('status', { length: 32 }).default('active').notNull(),
  color: varchar('color', { length: 32 }).default('#3b82f6'),
  created_at: timestamp('created_at').defaultNow().notNull(),
  updated_at: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [
  index('projects_owner_id_idx').on(table.owner_id),
  unique('projects_id_owner_id_unique').on(table.id, table.owner_id),
]);

export const tasks = pgTable('tasks', {
  id: uuid('id').primaryKey().defaultRandom(),
  owner_id: uuid('owner_id').references(() => profiles.id, { onDelete: 'cascade' }).notNull(),
  project_id: uuid('project_id').notNull(),
  title: varchar('title', { length: 255 }).notNull(),
  description: text('description'),
  status: varchar('status', { length: 32 }).default('open').notNull(),
  priority: varchar('priority', { length: 32 }).default('medium').notNull(),
  due_date: timestamp('due_date'),
  position: integer('position').default(0).notNull(),
  created_at: timestamp('created_at').defaultNow().notNull(),
  updated_at: timestamp('updated_at').defaultNow().notNull(),
  completed_at: timestamp('completed_at'),
}, (table) => [
  index('tasks_owner_id_idx').on(table.owner_id),
  index('tasks_project_id_idx').on(table.project_id),
  index('tasks_status_idx').on(table.status),
  index('tasks_due_date_idx').on(table.due_date),
  foreignKey({
    columns: [table.project_id, table.owner_id],
    foreignColumns: [projects.id, projects.owner_id],
  }).onDelete('cascade'),
]);

export const subtasks = pgTable('subtasks', {
  id: uuid('id').primaryKey().defaultRandom(),
  task_id: uuid('task_id').references(() => tasks.id, { onDelete: 'cascade' }).notNull(),
  title: varchar('title', { length: 255 }).notNull(),
  is_completed: boolean('is_completed').default(false).notNull(),
  position: integer('position').default(0).notNull(),
  created_at: timestamp('created_at').defaultNow().notNull(),
  updated_at: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [
  index('subtasks_task_id_idx').on(table.task_id),
]);

export const documents = pgTable('documents', {
  id: uuid('id').primaryKey().defaultRandom(),
  owner_id: uuid('owner_id').references(() => profiles.id, { onDelete: 'cascade' }).notNull(),
  project_id: uuid('project_id').notNull(),
  name: varchar('name', { length: 255 }).notNull(),
  file_path: varchar('file_path', { length: 512 }).notNull(),
  mime_type: varchar('mime_type', { length: 128 }).notNull(),
  file_size: integer('file_size').notNull(),
  status: varchar('status', { length: 32 }).default('pending').notNull(),
  error_message: text('error_message'),
  sha256_hash: varchar('sha256_hash', { length: 64 }).notNull(),
  processing_started_at: timestamp('processing_started_at'),
  processing_lease_id: uuid('processing_lease_id'),
  created_at: timestamp('created_at').defaultNow().notNull(),
  updated_at: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [
  index('documents_owner_id_idx').on(table.owner_id),
  index('documents_project_id_idx').on(table.project_id),
  index('documents_status_idx').on(table.status),
  unique('documents_project_sha256_unique').on(table.project_id, table.sha256_hash),
  unique('documents_id_project_owner_unique').on(table.id, table.project_id, table.owner_id),
  foreignKey({
    columns: [table.project_id, table.owner_id],
    foreignColumns: [projects.id, projects.owner_id],
  }).onDelete('cascade'),
]);

export const document_chunks = pgTable('document_chunks', {
  id: uuid('id').primaryKey().defaultRandom(),
  document_id: uuid('document_id').references(() => documents.id, { onDelete: 'cascade' }).notNull(),
  project_id: uuid('project_id').notNull(),
  owner_id: uuid('owner_id').references(() => profiles.id, { onDelete: 'cascade' }).notNull(),
  chunk_index: integer('chunk_index').notNull(),
  content: text('content').notNull(),
  embedding: vector('embedding').notNull(),
  page_number: integer('page_number'),
  token_count: integer('token_count').default(0).notNull(),
  created_at: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  index('document_chunks_document_id_idx').on(table.document_id),
  index('document_chunks_project_id_idx').on(table.project_id),
  index('document_chunks_owner_id_idx').on(table.owner_id),
  unique('document_chunks_doc_id_chunk_index_unique').on(table.document_id, table.chunk_index),
  foreignKey({
    columns: [table.project_id, table.owner_id],
    foreignColumns: [projects.id, projects.owner_id],
  }).onDelete('cascade'),
  foreignKey({
    columns: [table.document_id, table.project_id, table.owner_id],
    foreignColumns: [documents.id, documents.project_id, documents.owner_id],
  }).onDelete('cascade'),
]);

export const schemas = { profiles, projects, tasks, subtasks, documents, document_chunks };
