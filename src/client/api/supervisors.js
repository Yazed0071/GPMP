// API functions for supervisor requests and assignments (FR-5, UC11).
import { api } from './client.js';

// [{ id, userId, name, email, department, numberOfGroups, currentGroups,
//    isAvailable, hasCapacity, canBeChosen, isActive, isCurrent, isRequested }]
export const getSupervisors = () => api.get('/supervisors');

// Student: { groupId, groupName, supervisorId, canChange, message, request, allocation }
export const getMySupervisorChoice = () => api.get('/supervisors/my-choice');

export const requestSupervisor = (supervisorId) => api.post('/supervisors/requests', { supervisorId });

export const getSupervisorAllocation = () => api.get('/supervisors/allocation');
export const updateSupervisorAllocation = (data) => api.patch('/supervisors/allocation', data);
export const getSupervisorRequests = () => api.get('/supervisors/requests');
export const approveSupervisorRequest = (id) => api.post(`/supervisors/requests/${id}/approve`);
export const rejectSupervisorRequest = (id) => api.post(`/supervisors/requests/${id}/reject`);

// Administrator. data: { numberOfGroups?, isAvailable?, department? }
export const updateSupervisor = (id, data) => api.patch(`/supervisors/${id}`, data);
