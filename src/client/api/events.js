import { api } from './client.js';

// Allowed values (they match the database CHECK constraints)
export const EVENT_TYPES = ['Deadline', 'Meeting', 'Presentation', 'Academic'];
export const EVENT_PRIORITIES = ['Low', 'Medium', 'High'];

// params: { from, to, groupId } - from/to are ISO date-times; without groupId all your calendars are used
export const getEvents = (params) => api.get('/events', params);

// other events on the same calendar at that time -> { conflicts, warning }
// params: { eventDate, endDate, groupId or groupIds, excludeId }
export const checkEventConflicts = (params) => api.get('/events/conflicts', params);

// Use groupIds for selected groups, or groupId: null for the shared calendar.
export const createEvent = (data) => api.post('/events', data);

export const updateEvent = (id, data) => api.put(`/events/${id}`, data);

export const deleteEvent = (id) => api.del(`/events/${id}`);
