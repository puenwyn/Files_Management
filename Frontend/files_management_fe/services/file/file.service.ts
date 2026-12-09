import { ErrorCode } from "@/constants/error-code";
import axiosClient from "@/lib/axios/axios";
import { createApiResponseSchema } from "@/schemas/api-response.schema";
import { CommonResponse, commonResponseSchema } from "@/schemas/common/common-response.schema";
import { DownloadFileResponse, downloadFileResponseSchema } from "@/schemas/file/download-file-response.schema";
import { FileDetailResponse, fileDetailResponseSchema } from "@/schemas/file/file-detail-response.schema";
import { FilePreviewResponse, filePreviewResponseSchema } from "@/schemas/file/file-preview-response.schema";
import { FileListResponse, fileListResponseSchema, TrashFileListResponse, trashFileListResponseSchema } from "@/schemas/file/file-response.schema";
import { RenameFileResponse, renameFileResponseSchema } from "@/schemas/file/rename-file-response.schema";
import { RenameFileRequest } from "@/schemas/file/rename-file.schema";
import { completeFileUploadResponseSchema, multipartPartUrlsResponseSchema, uploadResponseSchema } from "@/schemas/file/upload-file.schema";
import { AbortMultipartUploadPayload, CompleteFileUploadResponse, CompleteMultipartUploadPayload, CreateFileUploadPayload, MultipartPartUrlsPayload, MultipartPartUrlsResponse, UploadResponse } from "@/types/file-upload.type";
import axios from "axios";

export const fileService = {
    createUpload: async (payload: CreateFileUploadPayload): Promise<UploadResponse> => {
        try {
            const response = await axiosClient.post(
                "/file/upload",
                payload,
            );

            const result = createApiResponseSchema(uploadResponseSchema).parse(response.data);
            return result.data!;
        } catch (error: unknown) {
            console.log("This is error", error);

            if (axios.isAxiosError(error)) {
                const responseData = error.response?.data;

                if (responseData?.error?.code === ErrorCode.BAD_REQUEST) {
                    throw new Error(
                        responseData.error.message ?? "Invalid upload request",
                    );
                }

                if (responseData?.error?.code === ErrorCode.NOT_FOUND) {
                    throw new Error("Drive or folder not found");
                }

                if (responseData?.error?.code === ErrorCode.FORBIDDEN) {
                    throw new Error("You don't have permission to upload here");
                }
            }

            throw new Error("Can't connect to server");
        }
    },

    completeUpload: async (fileVersionId: string): Promise<CompleteFileUploadResponse> => {
        try {
            const response = await axiosClient.post(
                "/file/complete-upload",
                { fileVersionId },
            );

            const result = createApiResponseSchema(
                completeFileUploadResponseSchema
            ).parse(response.data);

            return result.data!;
        } catch (error: unknown) {
            console.log("This is error", error);

            if (axios.isAxiosError(error)) {
                const responseData = error.response?.data;

                if (responseData?.error?.code === ErrorCode.NOT_FOUND) {
                    throw new Error("Uploaded file was not found");
                }

                if (responseData?.error?.code === ErrorCode.BAD_REQUEST) {
                    throw new Error(
                        responseData.error.message ?? "Uploaded file is invalid",
                    );
                }

                if (responseData?.error?.code === ErrorCode.FORBIDDEN) {
                    throw new Error("You don't have permission to complete this upload");
                }
            }

            throw new Error("Can't connect to server");
        }
    },

    getMultipartPartUrls: async (
        payload: MultipartPartUrlsPayload
    ): Promise<MultipartPartUrlsResponse> => {
        try {
            const response = await axiosClient.post(
                "/file/multipart/part-urls",
                payload,
            );

            const result = createApiResponseSchema(
                multipartPartUrlsResponseSchema
            ).parse(response.data);

            return result.data!;
        } catch (error: unknown) {
            console.log("This is error", error);

            if (axios.isAxiosError(error)) {
                const responseData = error.response?.data;

                if (responseData?.error?.code === ErrorCode.NOT_FOUND) {
                    throw new Error("Upload session was not found");
                }

                if (responseData?.error?.code === ErrorCode.BAD_REQUEST) {
                    throw new Error(
                        responseData.error.message ?? "Invalid multipart upload request",
                    );
                }

                if (responseData?.error?.code === ErrorCode.FORBIDDEN) {
                    throw new Error("You don't have permission to upload this file");
                }
            }

            throw new Error("Can't connect to server");
        }
    },

    completeMultipartUpload: async (
        payload: CompleteMultipartUploadPayload
    ): Promise<CompleteFileUploadResponse> => {
        try {
            const response = await axiosClient.post(
                "/file/multipart/complete",
                payload,
            );

            const result = createApiResponseSchema(
                completeFileUploadResponseSchema
            ).parse(response.data);

            return result.data!;
        } catch (error: unknown) {
            console.log("This is error", error);

            if (axios.isAxiosError(error)) {
                const responseData = error.response?.data;

                if (responseData?.error?.code === ErrorCode.NOT_FOUND) {
                    throw new Error("Upload session was not found");
                }

                if (responseData?.error?.code === ErrorCode.BAD_REQUEST) {
                    throw new Error(
                        responseData.error.message ?? "Cannot complete multipart upload",
                    );
                }

                if (responseData?.error?.code === ErrorCode.FORBIDDEN) {
                    throw new Error("You don't have permission to complete this upload");
                }
            }

            throw new Error("Can't connect to server");
        }
    },

    abortMultipartUpload: async (
        payload: AbortMultipartUploadPayload
    ): Promise<void> => {
        try {
            await axiosClient.post(
                "/file/multipart/abort",
                payload,
            );
        } catch (error: unknown) {
            console.log("This is error", error);

            if (axios.isAxiosError(error)) {
                const responseData = error.response?.data;

                if (responseData?.error?.code === ErrorCode.NOT_FOUND) {
                    throw new Error("Upload session was not found");
                }

                if (responseData?.error?.code === ErrorCode.FORBIDDEN) {
                    throw new Error("You don't have permission to abort this upload");
                }
            }

            throw new Error("Can't connect to server");
        }
    },

    uploadToStorage: async (
        url: string,
        file: File,
        onProgress?: (progress: number) => void
    ): Promise<void> => {
        return new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();

            xhr.open("PUT", url);
            xhr.setRequestHeader(
                "Content-Type",
                file.type || "application/octet-stream",
            );

            xhr.upload.onprogress = event => {
                if (event.lengthComputable) {
                    onProgress?.(Math.round((event.loaded / event.total) * 100));
                }
            };

            xhr.onload = () => {
                if (xhr.status >= 200 && xhr.status < 300) {
                    onProgress?.(100);
                    resolve();
                } else {
                    reject(new Error(`Upload failed with status ${xhr.status}`));
                }
            };

            xhr.onerror = () => reject(new Error("Network error while uploading"));
            xhr.onabort = () => reject(new Error("Upload was aborted"));

            xhr.send(file);
        });
    },

    uploadMultipartPart: async (
        url: string,
        chunk: Blob,
        partNumber: number,
        onProgress?: (progress: number) => void
    ): Promise<{ PartNumber: number; ETag: string }> => {
        return new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();

            xhr.open("PUT", url);

            xhr.upload.onprogress = event => {
                if (event.lengthComputable) {
                    onProgress?.(Math.round((event.loaded / event.total) * 100));
                }
            };

            xhr.onload = () => {
                if (xhr.status < 200 || xhr.status >= 300) {
                    reject(new Error(`Part ${partNumber} upload failed with status ${xhr.status}`));
                    return;
                }

                const etag = xhr.getResponseHeader("ETag");

                if (!etag) {
                    reject(new Error(
                        "Cannot read ETag. Please check MinIO CORS configuration."
                    ));
                    return;
                }

                onProgress?.(100);

                resolve({
                    PartNumber: partNumber,
                    ETag: etag,
                });
            };

            xhr.onerror = () => reject(new Error(`Network error on part ${partNumber}`));
            xhr.onabort = () => reject(new Error(`Part ${partNumber} was aborted`));

            xhr.send(chunk);
        });
    },

    getDriveFiles: async (driveId: string): Promise<FileListResponse> => {
        try {
            const response = await axiosClient.get(`/file/drive/${driveId}`);
            const result = createApiResponseSchema(fileListResponseSchema).parse(response.data);
            return result.data!;
        } catch (error: unknown) {
            console.log("This is error", error);
            if (axios.isAxiosError(error)) {
                const responseData = error.response?.data;
                if (responseData.error?.code === ErrorCode.NOT_FOUND) {
                    throw new Error("Drive not found");
                }
                if (responseData.error?.code === ErrorCode.FORBIDDEN) {
                    throw new Error("You don't have permission to access this drive");
                }
            }
            throw new Error("Can't connect to server");
        }
    },

    getFolderFiles: async (folderId: string): Promise<FileListResponse> => {
        try {
            const response = await axiosClient.get(`/file/folder/${folderId}`);
            const result = createApiResponseSchema(
                fileListResponseSchema
            ).parse(response.data);
            return result.data!;
        } catch (error: unknown) {
            console.log("This is error", error);
            if (axios.isAxiosError(error)) {
                const responseData = error.response?.data;
                if (responseData.error?.code === ErrorCode.NOT_FOUND) {
                    throw new Error("Folder not found");
                }
                if (responseData.error?.code === ErrorCode.FORBIDDEN) {
                    throw new Error("You don't have permission to access this folder");
                }
            }
            throw new Error("Can't connect to server");
        }
    },

    getFileDetail: async (fileId: string): Promise<FileDetailResponse> => {
        try {
            const response = await axiosClient.get(`/file/${fileId}`);
            const result = createApiResponseSchema(fileDetailResponseSchema).parse(response.data);
            return result.data!;
        } catch (error) {
            if (axios.isAxiosError(error)) {
                const responseData = error.response?.data;
                if (responseData?.error?.code === ErrorCode.NOT_FOUND) {
                    throw new Error("File not found");
                }
                if (responseData?.error?.code === ErrorCode.FORBIDDEN) {
                    throw new Error(
                        "You don't have permission to access this file"
                    );
                }
            }
            throw new Error("Can't connect to server");
        }
    },

    getFilePreview: async (
        fileId: string,
    ): Promise<FilePreviewResponse> => {
        try {
            const response = await axiosClient.get(
                `/file/${fileId}/preview`,
            );
            const result = createApiResponseSchema(filePreviewResponseSchema,).parse(response.data);
            return result.data!;
        } catch (error) {
            if (axios.isAxiosError(error)) {
                const responseData = error.response?.data;
                if (responseData?.error?.code === ErrorCode.NOT_FOUND) {
                    throw new Error("File not found");
                }
                if (responseData?.error?.code === ErrorCode.FORBIDDEN) {
                    throw new Error(
                        "You don't have permission to preview this file",
                    );
                }
            }
            throw new Error("Can't connect to server");
        }
    },

    renameFile: async (fileId: string, data: RenameFileRequest): Promise<RenameFileResponse> => {
        try {
            const response = await axiosClient.patch(
                `/file/${fileId}/rename`,
                data
            );
            const result = createApiResponseSchema(renameFileResponseSchema).parse(response.data);
            return result.data!;
        } catch (error) {
            if (axios.isAxiosError(error)) {
                const responseData = error.response?.data;

                if (responseData.error?.code === ErrorCode.NOT_FOUND) {
                    throw new Error("File not found");
                }
            }

            throw new Error("Can't connect to server");
        }
    },

    deleteFile: async (fileId: string): Promise<RenameFileResponse> => {
        try {
            const response = await axiosClient.delete(
                `/file/${fileId}/delete`
            );
            const result = createApiResponseSchema(renameFileResponseSchema).parse(response.data);
            return result.data!;
        } catch (error) {
            if (axios.isAxiosError(error)) {
                const responseData = error.response?.data;
                if (responseData?.error?.code === ErrorCode.NOT_FOUND) {
                    throw new Error("File not found");
                }
                if (responseData?.error?.code === ErrorCode.FORBIDDEN) {
                    throw new Error("You don't have permission to delete this file");
                }
            }
            throw new Error("Can't connect to server");
        }
    },

    restoreFile: async (fileId: string): Promise<RenameFileResponse> => {
        try {
            const response = await axiosClient.patch(
                `/file/${fileId}/restore`
            );
            const result = createApiResponseSchema(renameFileResponseSchema).parse(response.data);
            return result.data!;
        } catch (error) {
            if (axios.isAxiosError(error)) {
                const responseData = error.response?.data;
                if (responseData?.error?.code === ErrorCode.NOT_FOUND) {
                    throw new Error("File not found");
                }
                if (responseData?.error?.code === ErrorCode.FORBIDDEN) {
                    throw new Error("You don't have permission to restore this file");
                }
                if (responseData?.error?.code === ErrorCode.BAD_REQUEST) {
                    throw new Error(
                        responseData?.error?.message ?? "Cannot restore this file"
                    );
                }
            }
            throw new Error("Can't connect to server");
        }
    },

    getTrashFiles: async (): Promise<TrashFileListResponse> => {
        try {
            const response = await axiosClient.get("/file/trash");

            const result = createApiResponseSchema(
                trashFileListResponseSchema
            ).parse(response.data);

            return result.data!;
        } catch (error: unknown) {
            console.log("This is error", error);

            if (axios.isAxiosError(error)) {
                const responseData = error.response?.data;

                if (responseData?.error?.code === ErrorCode.FORBIDDEN) {
                    throw new Error("You don't have permission to access trash");
                }
            }

            throw new Error("Failed to get trash files");
        }
    },

    getDownloadUrl: async (fileId: string): Promise<DownloadFileResponse> => {
        try {
            const response = await axiosClient.get(
                `/file/${fileId}/signature-url`
            );

            const result = createApiResponseSchema(
                downloadFileResponseSchema
            ).parse(response.data);

            return result.data!;
        } catch (error) {
            if (axios.isAxiosError(error)) {
                const responseData = error.response?.data;

                if (responseData?.error?.code === ErrorCode.NOT_FOUND) {
                    throw new Error("File not found");
                }

                if (responseData?.error?.code === ErrorCode.FORBIDDEN) {
                    throw new Error("You don't have permission to download this file");
                }

                if (responseData?.error?.code === ErrorCode.BAD_REQUEST) {
                    throw new Error(
                        responseData?.error?.message ?? "Cannot download this file"
                    );
                }
            }

            throw new Error("Can't connect to server");
        }
    },


}