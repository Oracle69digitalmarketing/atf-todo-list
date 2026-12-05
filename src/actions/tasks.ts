'use server';

import { createClient } from '@/lib/supabase/server';
import { taskSchema, subtaskSchema } from '@/lib/validations';
import { revalidatePath } from 'next/cache';

export async function getTasks(filters?: {
  view?: string;
  search?: string;
  priority?: string;
  projectId?: string;
}) {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    throw new Error('Unauthorized');
  }

  let query = supabase
    .from('tasks')
    .select('*, projects(id, name, color), subtasks(*)')
    .eq('owner_id', user.id)
    .order('created_at', { ascending: false });

  if (filters?.projectId && filters.projectId !== 'all') {
    query = query.eq('project_id', filters.projectId);
  }

  if (filters?.priority && filters.priority !== 'all') {
    query = query.eq('priority', filters.priority);
  }

  if (filters?.search) {
    query = query.ilike('title', `%${filters.search}%`);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(error.message);
  }

  let tasks = data || [];

  // Apply view filters on server if requested
  const now = new Date();
  const todayStr = now.toISOString().split('T')[0];

  if (filters?.view === 'today') {
    tasks = tasks.filter((t: any) => {
      if (!t.due_date) return false;
      return t.due_date.startsWith(todayStr);
    });
  } else if (filters?.view === 'upcoming') {
    tasks = tasks.filter((t: any) => {
      if (!t.due_date) return false;
      return t.due_date > now.toISOString() && t.status !== 'completed';
    });
  } else if (filters?.view === 'overdue') {
    tasks = tasks.filter((t: any) => {
      if (!t.due_date || t.status === 'completed') return false;
      return t.due_date < now.toISOString() && !t.due_date.startsWith(todayStr);
    });
  } else if (filters?.view === 'completed') {
    tasks = tasks.filter((t: any) => t.status === 'completed');
  }

  return tasks;
}

export async function createTask(formData: FormData) {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { error: 'Unauthorized' };
  }

  const rawData = {
    title: formData.get('title') as string,
    description: (formData.get('description') as string) || null,
    project_id: formData.get('project_id') as string,
    priority: (formData.get('priority') as string) || 'medium',
    due_date: (formData.get('due_date') as string) || null,
    status: (formData.get('status') as string) || 'open',
  };

  const validation = taskSchema.safeParse(rawData);
  if (!validation.success) {
    return { error: validation.error.errors[0].message };
  }

  // Verify project belongs to user
  const { data: proj, error: projError } = await supabase
    .from('projects')
    .select('id')
    .eq('id', validation.data.project_id)
    .eq('owner_id', user.id)
    .single();

  if (projError || !proj) {
    return { error: 'Selected project does not exist or does not belong to you' };
  }

  const { error } = await supabase.from('tasks').insert({
    ...validation.data,
    due_date: validation.data.due_date ? new Date(validation.data.due_date).toISOString() : null,
    owner_id: user.id,
  });

  if (error) {
    return { error: error.message };
  }

  revalidatePath('/dashboard');
  return { success: true };
}

export async function updateTask(id: string, formData: FormData) {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { error: 'Unauthorized' };
  }

  const rawData = {
    title: formData.get('title') as string,
    description: (formData.get('description') as string) || null,
    project_id: formData.get('project_id') as string,
    priority: (formData.get('priority') as string) || 'medium',
    due_date: (formData.get('due_date') as string) || null,
    status: (formData.get('status') as string) || 'open',
  };

  const validation = taskSchema.safeParse(rawData);
  if (!validation.success) {
    return { error: validation.error.errors[0].message };
  }

  // Verify project belongs to user
  const { data: proj, error: projError } = await supabase
    .from('projects')
    .select('id')
    .eq('id', validation.data.project_id)
    .eq('owner_id', user.id)
    .single();

  if (projError || !proj) {
    return { error: 'Selected project does not exist or does not belong to you' };
  }

  const isCompleted = validation.data.status === 'completed';

  const { error } = await supabase
    .from('tasks')
    .update({
      ...validation.data,
      due_date: validation.data.due_date ? new Date(validation.data.due_date).toISOString() : null,
      completed_at: isCompleted ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('owner_id', user.id);

  if (error) {
    return { error: error.message };
  }

  revalidatePath('/dashboard');
  return { success: true };
}

export async function deleteTask(id: string) {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { error: 'Unauthorized' };
  }

  const { error } = await supabase
    .from('tasks')
    .delete()
    .eq('id', id)
    .eq('owner_id', user.id);

  if (error) {
    return { error: error.message };
  }

  revalidatePath('/dashboard');
  return { success: true };
}

export async function toggleTaskComplete(id: string, status: string) {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { error: 'Unauthorized' };
  }

  const isCompleted = status === 'completed';

  const { error } = await supabase
    .from('tasks')
    .update({
      status,
      completed_at: isCompleted ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('owner_id', user.id);

  if (error) {
    return { error: error.message };
  }

  revalidatePath('/dashboard');
  return { success: true };
}

export async function createSubtask(taskId: string, title: string) {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { error: 'Unauthorized' };
  }

  // Verify task belongs to user
  const { data: task, error: taskError } = await supabase
    .from('tasks')
    .select('id')
    .eq('id', taskId)
    .eq('owner_id', user.id)
    .single();

  if (taskError || !task) {
    return { error: 'Task not found or unauthorized' };
  }

  const validation = subtaskSchema.safeParse({ title, is_completed: false });
  if (!validation.success) {
    return { error: validation.error.errors[0].message };
  }

  const { error } = await supabase.from('subtasks').insert({
    task_id: taskId,
    title: validation.data.title,
    is_completed: false,
  });

  if (error) {
    return { error: error.message };
  }

  revalidatePath('/dashboard');
  return { success: true };
}

export async function toggleSubtask(id: string, is_completed: boolean) {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { error: 'Unauthorized' };
  }

  // Verify parent task belongs to the authenticated user
  const { data: task, error: taskError } = await supabase
    .from('subtasks')
    .select('task_id')
    .eq('id', id)
    .single();

  if (taskError || !task) {
    return { error: 'Subtask not found or unauthorized' };
  }

  const { data: ownerTask, error: ownerError } = await supabase
    .from('tasks')
    .select('id')
    .eq('id', task.task_id)
    .eq('owner_id', user.id)
    .single();

  if (ownerError || !ownerTask) {
    return { error: 'Subtask not found or unauthorized' };
  }

  const { error } = await supabase
    .from('subtasks')
    .update({
      is_completed,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id);

  if (error) {
    return { error: error.message };
  }

  revalidatePath('/dashboard');
  return { success: true };
}

export async function deleteSubtask(id: string) {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    return { error: 'Unauthorized' };
  }

  // Verify parent task belongs to the authenticated user
  const { data: task, error: taskError } = await supabase
    .from('subtasks')
    .select('task_id')
    .eq('id', id)
    .single();

  if (taskError || !task) {
    return { error: 'Subtask not found or unauthorized' };
  }

  const { data: ownerTask, error: ownerError } = await supabase
    .from('tasks')
    .select('id')
    .eq('id', task.task_id)
    .eq('owner_id', user.id)
    .single();

  if (ownerError || !ownerTask) {
    return { error: 'Subtask not found or unauthorized' };
  }

  const { error } = await supabase
    .from('subtasks')
    .delete()
    .eq('id', id);

  if (error) {
    return { error: error.message };
  }

  revalidatePath('/dashboard');
  return { success: true };
}
