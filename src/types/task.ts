/**
 * SITEPOINT — Construction Task Management Types
 * Phase: 4B (Task Management API)
 */

export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'BLOCKED' | 'DONE';
export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH';

export interface Task {
  id: string;
  companyId: string;
  siteId: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  assignedTo: string | null;
  dueDate: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  completionEvidencePath?: string | null;
  // Enriched presentation fields
  assigneeName?: string;
  assigneeLoginIdentifier?: string;
  assigneeRole?: 'project_manager' | 'site_engineer';
  creatorName?: string;
  creatorLoginIdentifier?: string;
  siteName?: string;
  siteCode?: string;
}

export interface TaskEvidenceMetadata {
  originalName?: string;
  sizeBytes?: number;
  mimeType?: string;
  uploadedAt?: string;
}

export interface TaskStatusHistory {
  id: string;
  companyId: string;
  siteId: string;
  taskId: string;
  oldStatus: TaskStatus | null;
  newStatus: TaskStatus;
  changedBy: string;
  changedAt: string;
  changeNote: string | null;
  evidencePath?: string | null;
  evidenceMetadata?: TaskEvidenceMetadata | null;
  // Enriched presentation fields
  changerName?: string;
  changerLoginIdentifier?: string;
}

export interface AssignableCrewMember {
  userId: string;
  fullName: string;
  loginIdentifier: string;
  role: 'project_manager' | 'site_engineer';
  assignedAt?: string;
}

export interface CreateTaskRequest {
  title: string;
  description?: string | null;
  priority?: TaskPriority;
  status?: TaskStatus;
  assignedTo?: string | null;
  dueDate?: string | null;
}

export interface UpdateTaskRequest {
  title?: string;
  description?: string | null;
  priority?: TaskPriority;
  assignedTo?: string | null;
  dueDate?: string | null;
}

export interface UpdateTaskStatusRequest {
  status: TaskStatus;
  changeNote?: string | null;
  expectedStatus?: TaskStatus | null;
}
