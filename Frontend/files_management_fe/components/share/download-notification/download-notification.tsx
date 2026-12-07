"use client";
import { CheckCircle2, Download, X } from "lucide-react";
import { useDownloadNotificationStore } from "@/stores/download-notification.store";

export default function DownloadNotification() {
    const notification = useDownloadNotificationStore(
        (state) => state.notification
    );

    const closeNotification = useDownloadNotificationStore(
        (state) => state.closeNotification
    );

    if (!notification) return null;

    const { fileName, downloadUrl, expiresIn } = notification;

    return (
        <div className="fixed right-5 top-5 z-[100] w-[380px] rounded-xl border bg-background p-4 shadow-lg">
            <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-green-500" />

                <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">Download link is ready</p>
                    <p className="mt-1 truncate text-sm text-muted-foreground">{fileName}</p>
                    <a
                        href={downloadUrl}
                        className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
                    >
                        <Download className="size-4" />
                        Download now
                    </a>
                    <p className="mt-2 text-xs text-muted-foreground">Link expires in {expiresIn} seconds.</p>
                </div>

                <button
                    type="button"
                    onClick={closeNotification}
                    className="text-muted-foreground hover:text-foreground"
                    aria-label="Close notification"
                >
                    <X className="size-4" />
                </button>
            </div>
        </div>
    );
}