import { Download } from 'lucide-react';
import { openExternalUrl, type ReleaseInfo } from '../utils/updateChecker';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';

interface UpdateDialogProps {
  open: boolean;
  release: ReleaseInfo | null;
  installedVersion: string;
  onLater: () => void;
}

export function UpdateDialog({
  open,
  release,
  installedVersion,
  onLater,
}: UpdateDialogProps) {
  if (!release) return null;

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && onLater()}>
      <DialogContent className="max-w-sm space-y-3 p-5">
        <DialogHeader className="pr-8">
          <DialogTitle className="flex items-center gap-2 text-[16px] font-semibold text-[var(--text-main)]">
            <Download className="h-4 w-4 text-[var(--accent)]" strokeWidth={2} />
            <span>Update Available — {release.tagName}</span>
          </DialogTitle>
          <p className="text-[12px] text-[var(--text-muted)]">
            Installed version: v{installedVersion.replace(/^[vV]/, '')}
          </p>
        </DialogHeader>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-input)]/70 p-3 text-[13px] leading-relaxed whitespace-pre-line text-[var(--text-main)] max-h-[38dvh] overflow-y-auto astro-scroll">
          {release.notes}
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={onLater}>
            Later
          </Button>
          <Button
            type="button"
            variant="default"
            onClick={() => openExternalUrl(release.htmlUrl)}
          >
            Update
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
