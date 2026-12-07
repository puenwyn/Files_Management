import { fileService } from "@/services/file/file.service";
import { useMutation } from "@tanstack/react-query";

export const useDownloadFile = () => {
    return useMutation({
        mutationFn: (fileId: string) =>
            fileService.getDownloadUrl(fileId),
    });
};