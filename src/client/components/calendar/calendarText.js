import { useLocale } from '../../context/LocaleContext.jsx';

const arabic = {
  'Calendar': 'التقويم', 'Everyone': 'الجميع', 'Selected groups': 'مجموعات محددة', 'Groups': 'المجموعات', 'Not set': 'غير محدد',
  'High priority': 'أولوية عالية',
  'Shared academic calendar': 'التقويم الأكاديمي العام', 'Academic calendar': 'التقويم الأكاديمي',
  'My group': 'مجموعتي', 'Title': 'العنوان', 'Type': 'النوع', 'Priority': 'الأولوية',
  'Starts': 'البداية', 'Ends': 'النهاية', 'Optional': 'اختياري', 'Location': 'المكان', 'Description': 'الوصف',
  'Deadline': 'موعد تسليم', 'Meeting': 'اجتماع', 'Presentation': 'عرض تقديمي', 'Academic': 'أكاديمي', 'Task': 'مهمة',
  'Low': 'منخفضة', 'Medium': 'متوسطة', 'High': 'عالية', 'Cancel': 'إلغاء', 'Close': 'إغلاق', 'Edit': 'تعديل', 'Delete': 'حذف',
  'Add event': 'إضافة حدث', 'Add Event': 'إضافة حدث', 'Edit event': 'تعديل الحدث', 'Delete event': 'حذف الحدث',
  'Saving...': 'جارٍ الحفظ...', 'Save anyway': 'حفظ على أي حال', 'Save changes': 'حفظ التغييرات',
  'Event updated': 'تم تحديث الحدث', 'Event deleted': 'تم حذف الحدث',
  'Event added to the calendar': 'تمت إضافة الحدث إلى التقويم',
  'Event added to {count} group calendars': 'تمت إضافة الحدث إلى تقاويم {count} مجموعات',
  'Please enter a title for the event.': 'أدخل عنوان الحدث.',
  'Please choose when the event starts.': 'حدد وقت بداية الحدث.',
  'The event date cannot be in the past.': 'لا يمكن تحديد موعد سابق للحدث.',
  'The end time must be after the start time.': 'يجب أن يكون وقت النهاية بعد البداية.',
  'Please select at least one group.': 'اختر مجموعة واحدة على الأقل.',
  'Students can schedule meetings only.': 'يمكن للطلاب جدولة الاجتماعات فقط.',
  'e.g. Weekly supervision meeting': 'مثال: اجتماع الإشراف الأسبوعي',
  'Room or online meeting link': 'القاعة أو رابط الاجتماع', 'Agenda, what to prepare...': 'جدول الاجتماع والتحضيرات...',
  'Each group gets its own event, which you can edit separately.': 'يُضاف حدث لكل مجموعة ويمكن تعديله بشكل مستقل.',
  'Emails active accounts about this shared event.': 'يرسل تفاصيل الحدث العام إلى الحسابات النشطة.',
  'Emails the selected groups and you.': 'يرسل البريد إلى المجموعات المحددة وإليك.',
  'Change the time or choose Save anyway.': 'غيّر الوقت أو اختر حفظ على أي حال.',
  'This time overlaps another event.': 'يتداخل هذا الوقت مع حدث آخر.',
  'Schedule Meeting': 'جدولة اجتماع', 'Show calendar of': 'عرض تقويم',
  'All groups + academic calendar': 'جميع المجموعات والتقويم الأكاديمي',
  'All my groups + academic calendar': 'مجموعاتي والتقويم الأكاديمي',
  'You are not in a group yet, so you see the shared academic calendar only.': 'لم تنضم إلى مجموعة بعد، لذا يظهر التقويم الأكاديمي العام فقط.',
  'Previous month': 'الشهر السابق', 'Next month': 'الشهر التالي', 'Today': 'اليوم', 'Tomorrow': 'غدًا',
  'Month': 'شهر', 'Agenda': 'جدول الأعمال', 'Calendar view': 'عرض التقويم', 'Colors': 'الألوان',
  'Could not load the calendar': 'تعذر تحميل التقويم', 'Loading upcoming items...': 'جارٍ تحميل الأحداث القادمة...',
  'Upcoming': 'القادم', 'Next {count} days': 'خلال {count} يومًا', 'Tip: click a day to add an event.': 'اضغط على يوم لإضافة حدث.',
  'Nothing planned this month': 'لا توجد أحداث هذا الشهر',
  'Meetings, deadlines and academic dates for this month will appear here.': 'ستظهر اجتماعات هذا الشهر ومواعيد التسليم والتواريخ الأكاديمية هنا.',
  'Nothing planned for this day': 'لا توجد أحداث في هذا اليوم', 'Nothing coming up': 'لا توجد أحداث قادمة',
  'New meetings and deadlines will show up here.': 'ستظهر الاجتماعات ومواعيد التسليم الجديدة هنا.',
  'Countdown': 'الوقت المتبقي', 'No upcoming deadlines.': 'لا توجد مواعيد تسليم قادمة.',
  'New deadlines and meetings will be counted down here.': 'سيظهر الوقت المتبقي للاجتماعات ومواعيد التسليم هنا.',
  'Next deadline': 'موعد التسليم القادم', 'Next event': 'الحدث القادم', 'day left': 'يوم متبقٍ', 'days left': 'أيام متبقية',
  'View details': 'عرض التفاصيل', 'Due {date}': 'التسليم {date}', 'Due': 'التسليم', 'Due date (all day)': 'موعد التسليم (طوال اليوم)',
  'Attendance': 'الحضور', 'Open task': 'فتح المهمة', 'Date': 'التاريخ', 'Time': 'الوقت', 'Added by': 'أضافه',
  '{priority} priority': 'أولوية {priority}',
  'Attendance can be recorded once the meeting has started.': 'يمكن تسجيل الحضور بعد بدء الاجتماع.',
  'Delete "{title}"? Attendance recorded for it will be deleted too, and the group will be notified.': 'حذف "{title}"؟ سيُحذف سجل الحضور أيضًا وسيتم إشعار المجموعة.',
  'Delete "{title}"? The people on this calendar will be notified.': 'حذف "{title}"؟ سيتم إشعار المشاركين في هذا التقويم.',
  'Sun': 'الأحد', 'Mon': 'الاثنين', 'Tue': 'الثلاثاء', 'Wed': 'الأربعاء', 'Thu': 'الخميس', 'Fri': 'الجمعة', 'Sat': 'السبت',
  '+{count} more': '+{count} أخرى', 'Ongoing': 'جارٍ الآن', '{count} days ago': 'قبل {count} يومًا', 'In {count} days': 'بعد {count} يومًا',
};

export function useCalendarText() {
  const { t, ...locale } = useLocale();
  return { ...locale, t: (text, values) => t(text, values, arabic[text]) };
}

export function calendarText(text, values = {}) {
  const translated = typeof document !== 'undefined' && document.documentElement.lang === 'ar' ? arabic[text] || text : text;
  return translated.replace(/\{(\w+)\}/g, (match, key) => values[key] ?? match);
}

export function calendarLocale() {
  return typeof document !== 'undefined' && document.documentElement.lang === 'ar' ? 'ar-SA-u-ca-gregory' : 'en-US';
}
