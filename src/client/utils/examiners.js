export function getExaminers(record) {
  if (record?.examiners) return record.examiners;
  if (record?.examiner) return [record.examiner];
  return record?.examinerName ? [{ name: record.examinerName }] : [];
}

export function examinerNames(record) {
  return getExaminers(record).filter((examiner) => examiner.isAssigned !== false)
    .map((examiner) => examiner.name).join(', ');
}
