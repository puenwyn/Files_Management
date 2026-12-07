import { create } from "zustand";

interface DownloadNotification {
    fileName: string;
    downloadUrl: string;
    expiresIn: number;
}

interface DownloadNotificationStore {
    notification: DownloadNotification | null;
    showNotification: (notification: DownloadNotification) => void;
    closeNotification: () => void;
}

export const useDownloadNotificationStore =
    create<DownloadNotificationStore>((set) => ({
        notification: null,

        showNotification: (notification) =>
            set({ notification }),

        closeNotification: () =>
            set({ notification: null }),
    }));