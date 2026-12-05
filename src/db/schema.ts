import { pgTable, uuid, varchar, text, timestamp, boolean, integer, index, unique, foreignKey } from 'drizzle-orm/pg-core';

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

export const schemas = { profiles, projects, tasks, subtasks };
