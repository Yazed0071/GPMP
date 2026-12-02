export function eventVisibilityFilter(user) {
  return user.role === 'Administrator' ? 'AND d.IsGroupPrivate = 0' : '';
}
