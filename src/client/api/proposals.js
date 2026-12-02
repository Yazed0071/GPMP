import { api } from './client.js';

// params: { status?, groupId? }. Each proposal says if the user can review it now (canReview)
// and edit their earlier feedback (canEditFeedback + feedbackStage 'supervisor' | 'examiner').
export const getProposals = (params) => api.get('/proposals', params);

// Student. data: { projectId, comments?, deadline? ('YYYY-MM-DD') }
export const submitProposal = (data) => api.post('/proposals', data);

// decision: 'approve' | 'reject'. Feedback is required when rejecting.
export const reviewProposal = (id, decision, feedback, email) =>
  api.patch(`/proposals/${id}/review`, { decision, feedback, ...email });

// Edits feedback given earlier
export const updateExaminerFeedback = (id, feedback, email) =>
  api.put(`/proposals/${id}/examiner-feedback`, { feedback, ...email });

export const updateSupervisorFeedback = (id, feedback, email) =>
  api.put(`/proposals/${id}/supervisor-feedback`, { feedback, ...email });
