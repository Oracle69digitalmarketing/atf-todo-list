'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createProject, updateProject, deleteProject } from '@/actions/projects';
import { createTask, updateTask, deleteTask, toggleTaskComplete, createSubtask, toggleSubtask, deleteSubtask } from '@/actions/tasks';
import { signOut } from '@/actions/auth';
import ProjectIntelligence from '@/components/project-intelligence';

export default function DashboardClient({
  user,
  initialProjects,
  initialTasks,
  currentView,
  currentSearch,
  currentPriority,
  currentProjectId,
}: {
  user: any;
  initialProjects: any[];
  initialTasks: any[];
  currentView: string;
  currentSearch: string;
  currentPriority: string;
  currentProjectId: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Modal states
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<any | null>(null);

  const [isProjectModalOpen, setIsProjectModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<any | null>(null);

  const [subtaskInput, setSubtaskInput] = useState<{ [taskId: string]: string }>({});
  const [searchQuery, setSearchQuery] = useState(currentSearch);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'tasks' | 'intelligence'>('tasks');

  // Filter handlers
  const updateQueryParam = (key: string, value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (value && value !== 'all') {
      params.set(key, value);
    } else {
      params.delete(key);
    }
    router.push(`/dashboard?${params.toString()}`);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateQueryParam('search', searchQuery);
  };

  // Project Actions
  const handleProjectSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    let res;
    if (editingProject) {
      res = await updateProject(editingProject.id, formData);
    } else {
      res = await createProject(formData);
    }
    if (res?.error) {
      setErrorMsg(res.error);
    } else {
      setIsProjectModalOpen(false);
      setEditingProject(null);
      setErrorMsg(null);
      router.refresh();
    }
  };

  const handleDeleteProject = async (id: string, name: string) => {
    if (confirm(`Are you sure you want to delete project "${name}" and all its tasks?`)) {
      const res = await deleteProject(id);
      if (res?.error) setErrorMsg(res.error);
      else router.refresh();
    }
  };

  // Task Actions
  const handleTaskSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    let res;
    if (editingTask) {
      res = await updateTask(editingTask.id, formData);
    } else {
      res = await createTask(formData);
    }
    if (res?.error) {
      setErrorMsg(res.error);
    } else {
      setIsTaskModalOpen(false);
      setEditingTask(null);
      setErrorMsg(null);
      router.refresh();
    }
  };

  const handleDeleteTask = async (id: string) => {
    if (confirm('Are you sure you want to delete this task?')) {
      const res = await deleteTask(id);
      if (res?.error) setErrorMsg(res.error);
      else router.refresh();
    }
  };

  const handleToggleComplete = async (id: string, currentStatus: string) => {
    const newStatus = currentStatus === 'completed' ? 'open' : 'completed';
    await toggleTaskComplete(id, newStatus);
    router.refresh();
  };

  const handleAddSubtask = async (taskId: string) => {
    const title = subtaskInput[taskId];
    if (!title?.trim()) return;
    await createSubtask(taskId, title.trim());
    setSubtaskInput({ ...subtaskInput, [taskId]: '' });
    router.refresh();
  };

  const priorityColors: any = {
    low: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300',
    medium: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
    high: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
    urgent: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300',
  };

  return (
    <div className="flex min-h-screen flex-col md:flex-row bg-zinc-50 dark:bg-zinc-950">
      {/* Sidebar */}
      <aside className="w-full md:w-64 md:shrink-0 border-b md:border-b-0 md:border-r border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex flex-col">
        <div className="p-6 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <h1 className="font-bold text-lg text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <span>✨</span> ATF Tasks
          </h1>
        </div>

        {/* Primary navigation */}
        <div className="p-3 border-b border-zinc-200 dark:border-zinc-800">
          <div className="grid grid-cols-2 gap-2 rounded-lg bg-zinc-100 dark:bg-zinc-800 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('tasks')}
              aria-pressed={activeTab === 'tasks'}
              className={`rounded-md px-2 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === 'tasks'
                  ? 'bg-white text-indigo-600 shadow dark:bg-zinc-900 dark:text-indigo-400'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              Tasks
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('intelligence')}
              aria-pressed={activeTab === 'intelligence'}
              className={`rounded-md px-2 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === 'intelligence'
                  ? 'bg-white text-indigo-600 shadow dark:bg-zinc-900 dark:text-indigo-400'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              Documents &amp; AI
            </button>
          </div>
        </div>

        {/* Views */}
        <div className="p-4 space-y-1">
          <p className="px-3 text-xs font-semibold uppercase tracking-wider text-zinc-400">Navigation</p>
          {[
            { id: 'all', label: 'All Tasks', icon: '📋' },
            { id: 'today', label: 'Today', icon: '☀️' },
            { id: 'upcoming', label: 'Upcoming', icon: '📅' },
            { id: 'overdue', label: 'Overdue', icon: '⚠️' },
            { id: 'completed', label: 'Completed', icon: '✅' },
          ].map((v) => (
            <button
              key={v.id}
              onClick={() => updateQueryParam('view', v.id)}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                currentView === v.id
                  ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              <span>{v.icon}</span>
              {v.label}
            </button>
          ))}
        </div>

        {/* Projects */}
        <div className="flex-1 overflow-y-auto p-4 space-y-1">
          <div className="flex items-center justify-between px-3 mb-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Projects</p>
            <button
              onClick={() => {
                setEditingProject(null);
                setIsProjectModalOpen(true);
              }}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              + New
            </button>
          </div>

          <button
            onClick={() => updateQueryParam('projectId', 'all')}
            className={`w-full flex items-center justify-between px-3 py-1.5 rounded-lg text-sm ${
              currentProjectId === 'all'
                ? 'bg-zinc-100 dark:bg-zinc-800 font-semibold text-zinc-900 dark:text-zinc-100'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
            }`}
          >
            <span>All Projects</span>
          </button>

          {initialProjects.map((p) => {
            const openCount =
              typeof p.openTasks === 'number'
                ? p.openTasks
                : Array.isArray(p.tasks)
                  ? p.tasks.filter((t: { status: string }) => t.status !== 'completed').length
                  : 0;
            return (
              <div key={p.id} className="group flex items-center justify-between px-3 py-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800/50">
                <button
                  onClick={() => updateQueryParam('projectId', p.id)}
                  className={`flex items-center gap-2 text-sm truncate flex-1 text-left ${
                    currentProjectId === p.id
                      ? 'font-semibold text-zinc-900 dark:text-zinc-100'
                      : 'text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.color || '#3b82f6' }} />
                  <span className="truncate">{p.name}</span>
                </button>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400" title="Open items">
                    {openCount} open
                  </span>
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={() => {
                        setEditingProject(p);
                        setIsProjectModalOpen(true);
                      }}
                      className="text-xs text-zinc-400 hover:text-indigo-600"
                      title="Edit Project"
                    >
                      ✎
                    </button>
                    <button
                      onClick={() => handleDeleteProject(p.id, p.name)}
                      className="text-xs text-zinc-400 hover:text-red-600"
                      title="Delete Project"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* User Footer */}
        <div className="p-4 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <div className="truncate text-sm font-medium text-zinc-700 dark:text-zinc-300">
            {user.user_metadata?.display_name || user.email}
          </div>
          <form action={signOut}>
            <button
              type="submit"
              className="text-xs text-zinc-500 hover:text-red-600 dark:hover:text-red-400 font-medium"
            >
              Sign out
            </button>
          </form>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        {activeTab === 'tasks' ? (
          <>
        {/* Top bar */}
        <header className="border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-4">
          <form onSubmit={handleSearchSubmit} className="flex-1 max-w-md w-full">
            <input
              type="text"
              placeholder="Search tasks..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-4 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </form>

          <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
            <select
              value={currentPriority}
              onChange={(e) => updateQueryParam('priority', e.target.value)}
              className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-700 dark:text-zinc-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">All Priorities</option>
              <option value="low">Low Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="high">High Priority</option>
              <option value="urgent">Urgent Priority</option>
            </select>

            <button
              onClick={() => {
                setEditingTask(null);
                setIsTaskModalOpen(true);
              }}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 transition-colors"
            >
              + New Task
            </button>
          </div>
        </header>

        {/* Error Banner */}
        {errorMsg && (
          <div className="m-6 rounded-lg bg-red-50 dark:bg-red-950/50 p-4 text-sm text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900 flex justify-between items-center">
            <span>{errorMsg}</span>
            <button onClick={() => setErrorMsg(null)} className="font-bold">×</button>
          </div>
        )}

        {/* Task Feed */}
        <div className="p-8 max-w-4xl w-full mx-auto space-y-4">
          {(() => {
            const visibleOpen = initialTasks.filter(
              (t: { status: string }) => t.status !== 'completed'
            ).length;
            const visibleCompleted = initialTasks.length - visibleOpen;
            return (
              <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 mb-6">
                <div>
                  <h2 className="text-xl font-bold capitalize text-zinc-900 dark:text-zinc-100">
                    {currentView} Tasks ({initialTasks.length})
                  </h2>
                  <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                    <span className="font-medium text-zinc-800 dark:text-zinc-200">{visibleOpen} open</span>
                    {' · '}
                    {visibleCompleted} completed in this view
                  </p>
                </div>
              </div>
            );
          })()}

          {initialTasks.length === 0 ? (
            <div className="text-center py-16 rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-8">
              <p className="text-zinc-500 dark:text-zinc-400 text-lg mb-2">No tasks found</p>
              <p className="text-zinc-400 dark:text-zinc-500 text-sm mb-6">Get started by creating a new task or project.</p>
              <button
                onClick={() => {
                  setEditingTask(null);
                  setIsTaskModalOpen(true);
                }}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500"
              >
                Create Task
              </button>
            </div>
          ) : (
            initialTasks.map((task) => (
              <div
                key={task.id}
                className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-sm space-y-4 hover:border-zinc-300 dark:hover:border-zinc-700 transition-all"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={task.status === 'completed'}
                      onChange={() => handleToggleComplete(task.id, task.status)}
                      className="mt-1.5 h-4 w-4 rounded border-zinc-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <div>
                      <h3 className={`font-semibold text-zinc-900 dark:text-zinc-100 ${task.status === 'completed' ? 'line-through text-zinc-400 dark:text-zinc-500' : ''}`}>
                        {task.title}
                      </h3>
                      {task.description && (
                        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{task.description}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-medium uppercase ${priorityColors[task.priority] || ''}`}>
                      {task.priority}
                    </span>
                    <button
                      onClick={() => {
                        setEditingTask(task);
                        setIsTaskModalOpen(true);
                      }}
                      className="text-zinc-400 hover:text-indigo-600 p-1"
                      title="Edit Task"
                    >
                      ✎
                    </button>
                    <button
                      onClick={() => handleDeleteTask(task.id)}
                      className="text-zinc-400 hover:text-red-600 p-1"
                      title="Delete Task"
                    >
                      ✕
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-500 dark:text-zinc-400 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                  {task.projects && (
                    <span className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: task.projects.color || '#3b82f6' }} />
                      {task.projects.name}
                    </span>
                  )}
                  {task.due_date && (
                    <span>Due: {new Date(task.due_date).toLocaleDateString()}</span>
                  )}
                </div>

                {/* Subtasks Section */}
                <div className="pl-7 pt-2 space-y-2">
                  {(task.subtasks || []).map((sub: any) => (
                    <div key={sub.id} className="flex items-center justify-between text-sm group">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sub.is_completed}
                          onChange={(e) => toggleSubtask(sub.id, e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-zinc-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        <span className={sub.is_completed ? 'line-through text-zinc-400 dark:text-zinc-500' : 'text-zinc-700 dark:text-zinc-300'}>
                          {sub.title}
                        </span>
                      </label>
                      <button
                        onClick={() => deleteSubtask(sub.id)}
                        className="opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-red-600 text-xs"
                      >
                        ✕
                      </button>
                    </div>
                  ))}

                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      placeholder="Add subtask..."
                      value={subtaskInput[task.id] || ''}
                      onChange={(e) => setSubtaskInput({ ...subtaskInput, [task.id]: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleAddSubtask(task.id);
                      }}
                      className="flex-1 rounded border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-2.5 py-1 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    />
                    <button
                      onClick={() => handleAddSubtask(task.id)}
                      className="rounded bg-zinc-100 dark:bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700"
                    >
                      Add
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
          </>
        ) : (
          <ProjectIntelligence
            projects={initialProjects.map((p) => ({
              id: p.id,
              name: p.name,
              color: p.color,
            }))}
            initialProjectId={currentProjectId !== 'all' ? currentProjectId : undefined}
          />
        )}
      </main>

      {/* Task Modal */}
      {isTaskModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-zinc-900 p-6 shadow-2xl border border-zinc-200 dark:border-zinc-800 space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
                {editingTask ? 'Edit Task' : 'Create New Task'}
              </h3>
              <button onClick={() => setIsTaskModalOpen(false)} className="text-zinc-400 hover:text-zinc-600 font-bold">×</button>
            </div>

            <form onSubmit={handleTaskSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">Title</label>
                <input
                  name="title"
                  defaultValue={editingTask?.title || ''}
                  required
                  className="mt-1 block w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="Task title"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">Description</label>
                <textarea
                  name="description"
                  defaultValue={editingTask?.description || ''}
                  rows={3}
                  className="mt-1 block w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="Optional description"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">Project</label>
                  <select
                    name="project_id"
                    defaultValue={editingTask?.project_id || initialProjects[0]?.id}
                    required
                    className="mt-1 block w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {initialProjects.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">Priority</label>
                  <select
                    name="priority"
                    defaultValue={editingTask?.priority || 'medium'}
                    className="mt-1 block w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">Due Date</label>
                <input
                  name="due_date"
                  type="date"
                  defaultValue={editingTask?.due_date ? editingTask.due_date.split('T')[0] : ''}
                  className="mt-1 block w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex justify-end gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setIsTaskModalOpen(false)}
                  className="rounded-lg px-4 py-2 text-sm font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500"
                >
                  {editingTask ? 'Save Changes' : 'Create Task'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Project Modal */}
      {isProjectModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-zinc-900 p-6 shadow-2xl border border-zinc-200 dark:border-zinc-800 space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
                {editingProject ? 'Edit Project' : 'Create New Project'}
              </h3>
              <button onClick={() => setIsProjectModalOpen(false)} className="text-zinc-400 hover:text-zinc-600 font-bold">×</button>
            </div>

            <form onSubmit={handleProjectSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">Project Name</label>
                <input
                  name="name"
                  defaultValue={editingProject?.name || ''}
                  required
                  className="mt-1 block w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="e.g. Work, Personal"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">Description</label>
                <textarea
                  name="description"
                  defaultValue={editingProject?.description || ''}
                  rows={2}
                  className="mt-1 block w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="Optional description"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">Color</label>
                <input
                  name="color"
                  type="color"
                  defaultValue={editingProject?.color || '#3b82f6'}
                  className="mt-1 block w-20 h-10 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 p-1 cursor-pointer"
                />
              </div>

              <div className="flex justify-end gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setIsProjectModalOpen(false)}
                  className="rounded-lg px-4 py-2 text-sm font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500"
                >
                  {editingProject ? 'Save Changes' : 'Create Project'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
