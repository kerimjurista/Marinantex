export type OfficeNotification = {
  id: string;
  category: 'messages' | 'tasks' | 'documents';
  title: string;
  detail: string;
  actionUrl: string;
  createdAt: string;
};
