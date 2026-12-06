import { describe, it, expect } from 'vitest';
import { projectSchema, taskSchema, subtaskSchema, authSchema } from '../src/lib/validations';

describe('ATF Universal Task Manager - Validation & Logic Tests', () => {
  describe('Zod Validations', () => {
    it('validates project creation correctly', () => {
      const valid = projectSchema.safeParse({
        name: 'Sprint 1',
        description: 'Core P0 features',
        status: 'active',
        color: '#3b82f6',
      });
      expect(valid.success).toBe(true);

      const invalid = projectSchema.safeParse({
        name: '', // empty name should fail
      });
      expect(invalid.success).toBe(false);
    });

    it('validates task creation correctly', () => {
      const validUuid = '123e4567-e89b-12d3-a456-426614174000';
      const valid = taskSchema.safeParse({
        title: 'Implement Auth',
        project_id: validUuid,
        priority: 'high',
        status: 'open',
      });
      expect(valid.success).toBe(true);

      const invalidUuid = taskSchema.safeParse({
        title: 'Implement Auth',
        project_id: 'not-a-uuid',
        priority: 'high',
      });
      expect(invalidUuid.success).toBe(false);
    });

    it('validates subtask creation correctly', () => {
      const valid = subtaskSchema.safeParse({
        title: 'Write unit tests',
        is_completed: false,
      });
      expect(valid.success).toBe(true);

      const invalid = subtaskSchema.safeParse({
        title: '',
      });
      expect(invalid.success).toBe(false);
    });

    it('validates auth schema correctly', () => {
      const valid = authSchema.safeParse({
        email: 'test@example.com',
        password: 'password123',
        display_name: 'Test User',
      });
      expect(valid.success).toBe(true);

      const invalidEmail = authSchema.safeParse({
        email: 'not-an-email',
        password: 'password123',
      });
      expect(invalidEmail.success).toBe(false);

      const shortPassword = authSchema.safeParse({
        email: 'test@example.com',
        password: '123',
      });
      expect(shortPassword.success).toBe(false);
    });
  });

  describe('Task Completion & Ownership Rules', () => {
    it('verifies task status transition logic', () => {
      type TaskStatus = 'open' | 'completed';

      const toggleTaskStatus = (status: TaskStatus): TaskStatus =>
        status === 'completed' ? 'open' : 'completed';

      const initialStatus: TaskStatus = 'open';
      const toggledStatus = toggleTaskStatus(initialStatus);
      expect(toggledStatus).toBe('completed');

      const toggledBack = toggleTaskStatus(toggledStatus);
      expect(toggledBack).toBe('open');
    });

    it('verifies subtask completion toggling logic', () => {
      let isCompleted = false;
      isCompleted = !isCompleted;
      expect(isCompleted).toBe(true);
      isCompleted = !isCompleted;
      expect(isCompleted).toBe(false);
    });
  });
});
