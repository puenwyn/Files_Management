import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/components/ui/toast";
import { fileService } from "@/services/file/file.service";
import { UploadFile, UploadItemResponse } from "@/types/file-upload.type";

interface UseUploadFilesProps {
    driveId: string | null;
    parentFolderId: string | null;
    onSuccess?: () => void;
}

const CONCURRENT_PARTS = 5;

const getFileInfo = (file: File) => {
    const index = file.name.lastIndexOf(".");

    return {
        name: index === -1 ? file.name : file.name.slice(0, index),
        extension: index === -1 ? "" : file.name.slice(index + 1).toLowerCase(),
    };
};

const generateSHA256 = async (file: File) => {
    const buffer = await file.arrayBuffer();
    const hash = await crypto.subtle.digest("SHA-256", buffer);

    return Array.from(new Uint8Array(hash))
        .map(byte => byte.toString(16).padStart(2, "0"))
        .join("");
};

export function useUploadFiles({
    driveId,
    parentFolderId,
    onSuccess,
}: UseUploadFilesProps) {
    const queryClient = useQueryClient();

    const [files, setFiles] = useState<UploadFile[]>([]);
    const [isPreparing, setIsPreparing] = useState(false);

    const setFileStatus = (
        label: string,
        status: UploadFile["status"],
        error?: string
    ) => {
        setFiles(prev =>
            prev.map(item =>
                item.metadata.label === label
                    ? { ...item, status, error }
                    : item
            )
        );
    };

    const setFileProgress = (label: string, progress: number) => {
        setFiles(prev =>
            prev.map(item =>
                item.metadata.label === label
                    ? { ...item, progress }
                    : item
            )
        );
    };

    const addFiles = async (selectedFiles: File[]) => {
        if (!selectedFiles.length) return;

        setIsPreparing(true);

        try {
            const preparedFiles = await Promise.all(
                selectedFiles.map(async file => {
                    const { name, extension } = getFileInfo(file);
                    const label = crypto.randomUUID();
                    const sha256 = await generateSHA256(file);

                    const metadata = {
                        label,
                        name,
                        extension,
                        size: file.size,
                        mimeType: file.type || "application/octet-stream",
                        sha256,
                    };

                    console.log("===== FILE INFO =====");
                    console.log({
                        originalName: file.name,
                        fileType: file.type,
                        extension,
                        mimeType: metadata.mimeType,
                        size: file.size,
                        sha256,
                    });

                    return {
                        file,
                        metadata,
                        status: "pending" as const,
                        progress: 0,
                    };
                })
            );

            setFiles(prev => [...prev, ...preparedFiles]);
        } catch (error) {
            toast.add({
                type: "error",
                description: error instanceof Error
                    ? error.message
                    : "Failed to prepare files",
            });
        } finally {
            setIsPreparing(false);
        }
    };

    const removeFile = (label: string) => {
        setFiles(prev =>
            prev.filter(item => item.metadata.label !== label)
        );
    };

    const clearFiles = () => setFiles([]);

    // Upload file nhỏ bằng Single PUT
    const uploadSingle = async (
        upload: Extract<UploadItemResponse, { uploadType: "SINGLE" }>,
        file: File
    ) => {
        await fileService.uploadToStorage(
            upload.url,
            file,
            progress => setFileProgress(upload.label, progress)
        );

        await fileService.completeUpload(upload.fileVersionId);
    };

    // Upload file lớn bằng Multipart Upload
    const uploadMultipart = async (
        upload: Extract<UploadItemResponse, { uploadType: "MULTIPART" }>,
        file: File
    ) => {

        const partNumbers = Array.from(
            { length: upload.totalParts },
            (_, index) => index + 1
        );

        const response = await fileService.getMultipartPartUrls({
            fileVersionId: upload.fileVersionId,
            partNumbers,
        });

        const uploadedParts: {
            PartNumber: number;
            ETag: string;
        }[] = [];

        const partProgress = new Map<number, number>();

        const updateProgress = (partNumber: number, progress: number) => {
            partProgress.set(partNumber, progress);

            const totalProgress = Math.round(
                [...partProgress.values()].reduce(
                    (total, value) => total + value,
                    0
                ) / upload.totalParts
            );

            setFileProgress(upload.label, totalProgress);
        };

        try {

            const startTime = performance.now();
            for (
                let index = 0;
                index < response.parts.length;
                index += CONCURRENT_PARTS
            ) {
                const currentParts = response.parts.slice(
                    index,
                    index + CONCURRENT_PARTS
                );

                const results = await Promise.all(
                    currentParts.map(async part => {
                        const start = (part.partNumber - 1) * upload.partSize;
                        const end = Math.min(
                            start + upload.partSize,
                            file.size
                        );

                        const chunk = file.slice(start, end);

                        return fileService.uploadMultipartPart(
                            part.url,
                            chunk,
                            part.partNumber,
                            progress => updateProgress(
                                part.partNumber,
                                progress
                            )
                        );
                    })
                );

                uploadedParts.push(...results);
            }

            uploadedParts.sort(
                (a, b) => a.PartNumber - b.PartNumber
            );

            await fileService.completeMultipartUpload({
                fileVersionId: upload.fileVersionId,
                parts: uploadedParts,
            });



            const endTime = performance.now();
            console.log(
                `Upload duration: ${((endTime - startTime) / 1000).toFixed(2)} seconds`
            );
        } catch (error) {
            try {
                await fileService.abortMultipartUpload({
                    fileVersionId: upload.fileVersionId,
                });
            } catch (abortError) {
                console.error("Failed to abort multipart upload:", abortError);
            }

            throw error;
        }
    };

    const uploadFile = async (
        upload: UploadItemResponse,
        file: File
    ) => {
        if (upload.uploadType === "SINGLE") {
            await uploadSingle(upload, file);
            return;
        }

        await uploadMultipart(upload, file);
    };

    const uploadMutation = useMutation({
        mutationFn: async () => {
            if (!files.length) {
                throw new Error("No files selected");
            }

            if (!driveId && !parentFolderId) {
                throw new Error("Drive or parent folder is required");
            }

            const response = await fileService.createUpload({
                ...(parentFolderId
                    ? { parentFolderId }
                    : { driveId: driveId! }),
                files: files.map(item => item.metadata),
            });

            const results = await Promise.all(
                response.uploads.map(async upload => {
                    const item = files.find(
                        file => file.metadata.label === upload.label
                    );

                    if (!item) return false;

                    try {
                        setFileStatus(upload.label, "uploading");

                        await uploadFile(upload, item.file);

                        setFileProgress(upload.label, 100);
                        setFileStatus(upload.label, "success");

                        return true;
                    } catch (error) {
                        setFileStatus(
                            upload.label,
                            "error",
                            error instanceof Error
                                ? error.message
                                : "Upload failed"
                        );

                        return false;
                    }
                })
            );

            return results;
        },

        onSuccess: results => {
            const successCount = results.filter(Boolean).length;
            const failedCount = results.length - successCount;

            queryClient.invalidateQueries({
                queryKey: parentFolderId
                    ? ["folder-children", parentFolderId]
                    : ["drive-folders", driveId],
            });

            if (failedCount === 0) {
                toast.add({
                    type: "success",
                    description: "Files uploaded successfully!",
                });

                onSuccess?.();
            } else {
                toast.add({
                    type: "error",
                    description: `${successCount} files uploaded, ${failedCount} failed.`,
                });
            }
        },
    });

    return {
        files,
        addFiles,
        removeFile,
        clearFiles,
        upload: uploadMutation.mutate,
        isPreparing,
        isLoading: uploadMutation.isPending,
        isError: uploadMutation.isError,
        error: uploadMutation.error,
        isSuccess: uploadMutation.isSuccess,
    };
}