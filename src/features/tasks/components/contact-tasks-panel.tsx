import { BellRing, Plus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { InlineAlert } from '@/components/feedback/inline-alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useUserLookup } from '@/features/auth';
import { formatDateTime } from '@/lib/format';
import { errorMessage } from '@/services';

import { taskStatus } from '../api/tasks';
import { TASK_TYPES, taskTypeByValue } from '../constants';
import { useCreateTask, useSetTaskStatus, useTasks } from '../hooks/use-tasks';
import type { Task, TaskType } from '../types';

import { TaskStatusBadge } from './task-status-badge';

/** Reminders are follow-up tasks; everything else is a task. */
const REMINDER_TYPE: TaskType = 'follow_up';
const TASK_TYPE_OPTIONS = TASK_TYPES.filter((type) => type.value !== REMINDER_TYPE);

/** A datetime-local value ("2026-12-17T15:30") for a date, in local time. */
function localInput(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const inAnHour = () => {
  const date = new Date(Date.now() + 60 * 60_000);
  date.setMinutes(0, 0, 0);
  return localInput(date);
};

/** Open first (soonest due first), then done and cancelled, newest first. */
function byDue(a: Task, b: Task): number {
  const open = (task: Task) => (task.status === 'open' ? 0 : 1);
  return (
    open(a) - open(b) ||
    (a.status === 'open'
      ? (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999')
      : b.updatedAt.localeCompare(a.updatedAt))
  );
}

/**
 * A contact's tasks (`mode="tasks"`) or reminders (`mode="reminders"`, follow-ups with a time),
 * with a quick form to add one and a tick to complete it.
 */
export function ContactTasksPanel({
  contactId,
  canEdit,
  mode,
}: {
  contactId: string;
  canEdit: boolean;
  mode: 'tasks' | 'reminders';
}) {
  const reminders = mode === 'reminders';
  const { data, isPending, error } = useTasks();
  const createTask = useCreateTask();
  const setStatus = useSetTaskStatus();
  const users = useUserLookup();
  const [title, setTitle] = useState('');
  const [type, setType] = useState<TaskType>('call');
  const [due, setDue] = useState(() => (reminders ? inAnHour() : ''));
  const [problem, setProblem] = useState('');
  // Fixed while the tab is open, for overdue/upcoming labels.
  const [now] = useState(() => Date.now());

  const tasks = (data ?? [])
    .filter((task) => task.contactId === contactId && (task.type === REMINDER_TYPE) === reminders)
    .sort(byDue);

  const add = () => {
    const text = title.trim();
    if (!text) {
      setProblem(reminders ? 'Say what to be reminded about.' : 'Give the task a title.');
      return;
    }
    const dueDate = due ? new Date(due) : null;
    if (reminders && (!dueDate || Number.isNaN(dueDate.getTime()))) {
      setProblem('Pick when to be reminded.');
      return;
    }
    if (reminders && dueDate && dueDate.getTime() < Date.now()) {
      setProblem('A reminder has to be in the future.');
      return;
    }
    setProblem('');
    createTask.mutate(
      {
        title: text,
        contact_id: Number(contactId),
        type: reminders ? REMINDER_TYPE : type,
        ...(dueDate && { due_at: dueDate.toISOString() }),
      },
      {
        onSuccess: () => {
          toast.success(reminders ? 'Reminder set.' : 'Task added.');
          setTitle('');
          setDue(reminders ? inAnHour() : '');
        },
        onError: (mutationError) => {
          setProblem(errorMessage(mutationError, 'Couldn’t save it.'));
        },
      },
    );
  };

  const idPrefix = `contact-${mode}`;

  return (
    <div className="space-y-4">
      {canEdit && (
        <form
          noValidate
          aria-label={reminders ? 'Set a reminder' : 'Add a task'}
          className="space-y-3 rounded-lg border p-3"
          onSubmit={(event) => {
            event.preventDefault();
            add();
          }}
        >
          <div
            className={
              reminders
                ? 'grid gap-3 sm:grid-cols-[1fr_13rem]'
                : 'grid gap-3 sm:grid-cols-[1fr_9rem_13rem]'
            }
          >
            <div className="space-y-2">
              <Label htmlFor={`${idPrefix}-title`}>{reminders ? 'Remind me to' : 'Task'}</Label>
              <Input
                id={`${idPrefix}-title`}
                value={title}
                placeholder={reminders ? 'Call back about the Goa dates' : 'Send the hotel options'}
                onChange={(event) => {
                  setTitle(event.target.value);
                }}
              />
            </div>
            {!reminders && (
              <div className="space-y-2">
                <Label htmlFor={`${idPrefix}-type`}>Type</Label>
                <Select
                  value={type}
                  onValueChange={(value) => {
                    setType(value as TaskType);
                  }}
                >
                  <SelectTrigger id={`${idPrefix}-type`} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TASK_TYPE_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor={`${idPrefix}-due`}>{reminders ? 'When' : 'Due (optional)'}</Label>
              <Input
                id={`${idPrefix}-due`}
                type="datetime-local"
                value={due}
                onChange={(event) => {
                  setDue(event.target.value);
                }}
              />
            </div>
          </div>
          {problem && (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          )}
          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={createTask.isPending}>
              {reminders ? <BellRing aria-hidden /> : <Plus aria-hidden />}
              {createTask.isPending ? 'Saving…' : reminders ? 'Set reminder' : 'Add task'}
            </Button>
          </div>
        </form>
      )}

      {error ? (
        <InlineAlert>{errorMessage(error, 'Couldn’t load tasks.')}</InlineAlert>
      ) : isPending ? (
        <Skeleton className="h-20 w-full" />
      ) : tasks.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {reminders ? 'No reminders for this person.' : 'No tasks for this person.'}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {tasks.map((task) => {
            const status = taskStatus(task, now);
            const TypeIcon = taskTypeByValue(task.type)?.icon;
            const assignee = users.get(task.assigneeId)?.name;
            return (
              <li key={task.id} className="flex items-start gap-3 px-3 py-2.5 text-sm">
                <Checkbox
                  className="mt-0.5"
                  checked={task.status === 'done'}
                  disabled={!canEdit || task.status === 'cancelled' || setStatus.isPending}
                  aria-label={`${task.status === 'done' ? 'Reopen' : 'Complete'} ${task.title}`}
                  onCheckedChange={(checked) => {
                    setStatus.mutate(
                      { id: task.id, status: checked === true ? 'done' : 'open' },
                      {
                        onError: (mutationError) => {
                          toast.error(errorMessage(mutationError, 'Couldn’t update it.'));
                        },
                      },
                    );
                  }}
                />
                <div className="min-w-0 flex-1">
                  <p
                    className={
                      task.status === 'open'
                        ? 'font-medium'
                        : 'font-medium text-muted-foreground line-through'
                    }
                  >
                    {TypeIcon && (
                      <TypeIcon aria-hidden className="mr-1.5 inline size-3.5 align-[-2px]" />
                    )}
                    {task.title}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {[task.dueAt ? formatDateTime(task.dueAt) : 'No due date', assignee]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <TaskStatusBadge status={status} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
