import { useState } from 'react';
import { Download, FileText, Trash2, Upload } from 'lucide-react';
import type { CrmFile } from '../../types/crm';
import { useCrmStore } from '../../stores/crmStore';
import { formatDate } from '../../lib/utils/formatters';
import { Button } from '../ui/Primitives';

export function FileAttachmentsPanel({
  entityType,
  entityId,
  files,
}: {
  entityType: CrmFile['entityType'];
  entityId: string;
  files: CrmFile[];
}) {
  const { activeOrgId, currentMember, workspace, getRepository, refreshWorkspace, addToast } =
    useCrmStore();
  const [uploading, setUploading] = useState(false);

  const entityFiles = files.filter(
    (f) => f.entityType === entityType && f.entityId === entityId
  );

  const handleUpload = async (file: File | undefined) => {
    if (!file || !activeOrgId || !currentMember) return;
    setUploading(true);
    try {
      await getRepository().uploadFile(activeOrgId, { entityType, entityId, file }, currentMember);
      await refreshWorkspace();
      addToast('success', `Uploaded "${file.name}".`);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (fileId: string) => {
    if (!activeOrgId || !currentMember) return;
    try {
      await getRepository().deleteFile(activeOrgId, fileId, currentMember);
      await refreshWorkspace();
      addToast('info', 'Attachment removed.');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Unable to delete file.');
    }
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
          Documents & Attachments ({entityFiles.length})
        </span>
        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
          <Upload className="w-3.5 h-3.5" />
          {uploading ? 'Uploading...' : 'Attach File'}
          <input
            type="file"
            className="hidden"
            accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv"
            onChange={(e) => void handleUpload(e.target.files?.[0])}
          />
        </label>
      </div>

      {entityFiles.length === 0 ? (
        <div className="p-4 border border-dashed border-slate-200 dark:border-slate-800 rounded-md text-xs text-slate-500 text-center">
          No files attached yet. Supported: PDF, PNG, JPG, TXT, CSV up to 10 MB.
        </div>
      ) : (
        <ul className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md">
          {entityFiles.map((file) => (
            <li
              key={file.id}
              className="px-3 py-2.5 flex items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                    {file.fileName}
                  </div>
                  <div className="text-slate-500 tabular-nums">
                    {formatBytes(file.sizeBytes)} ·{' '}
                    {formatDate(file.createdAt, workspace?.organization.timezone)}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {file.demoBlobDataUrl && (
                  <a
                    href={file.demoBlobDataUrl}
                    download={file.fileName}
                    className="p-1.5 rounded text-slate-500 hover:text-blue-600 dark:hover:text-blue-400"
                    title="Download"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </a>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void handleDelete(file.id)}
                  title="Delete attachment"
                >
                  <Trash2 className="w-3.5 h-3.5 text-red-500" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
