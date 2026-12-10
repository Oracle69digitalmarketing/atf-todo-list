import { z } from 'zod';

export const projectSchema = z.object({
  name: z.string().min(1, 'Project name is required').max(255),
  description: z.string().optional(),
  status: z.enum(['active', 'completed', 'archived']).default('active'),
  color: z.string().default('#3b82f6'),
});

export const taskSchema = z.object({
  title: z.string().min(1, 'Task title is required').max(255),
  description: z.string().optional(),
  project_id: z.string().uuid('Invalid project ID'),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  due_date: z.string().optional().nullable(),
  status: z.enum(['open', 'in_progress', 'completed']).default('open'),
});

export const subtaskSchema = z.object({
  title: z.string().min(1, 'Subtask title is required').max(255),
  is_completed: z.boolean().default(false),
});

export const authSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  display_name: z.string().optional(),
});

export const documentProjectSchema = z.object({
  projectId: z.string().uuid('Invalid project ID'),
});

export const ragQuerySchema = z.object({
  projectId: z.string().uuid('Invalid project ID'),
  mode: z.enum(['documents_only', 'project_workspace']),
  question: z
    .string()
    .min(1, 'Please enter a question')
    .max(2000, 'Question must be 2000 characters or fewer'),
  documentIds: z.array(z.string().uuid('Invalid document ID')).max(25).optional(),
});
