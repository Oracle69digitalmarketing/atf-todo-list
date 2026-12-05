import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { getProjects } from '@/actions/projects';
import { getTasks } from '@/actions/tasks';
import DashboardClient from '@/components/dashboard-client';

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; search?: string; priority?: string; projectId?: string }>;
}) {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) {
    redirect('/login');
  }

  const params = await searchParams;
  const view = params.view || 'all';
  const search = params.search || '';
  const priority = params.priority || 'all';
  const projectId = params.projectId || 'all';

  const [projects, tasks] = await Promise.all([
    getProjects(),
    getTasks({ view, search, priority, projectId }),
  ]);

  return (
    <DashboardClient
      user={user}
      initialProjects={projects}
      initialTasks={tasks}
      currentView={view}
      currentSearch={search}
      currentPriority={priority}
      currentProjectId={projectId}
    />
  );
}
