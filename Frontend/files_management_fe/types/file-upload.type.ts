import {
    completeFileUploadResponseSchema,
    completeFileUploadSchema,
    createFileUploadSchema,
    uploadFileMetadataSchema,
    uploadItemResponseSchema,
    uploadResponseSchema,
    multipartPartUrlsSchema,
    multipartPartUrlsResponseSchema,
    completeMultipartUploadSchema,
    abortMultipartUploadSchema,
} from "@/schemas/file/upload-file.schema";
import { z } from "zod";

export type UploadFileMetadata = z.infer<typeof uploadFileMetadataSchema>;
export type CreateFileUploadPayload = z.infer<typeof createFileUploadSchema>;
export type UploadItemResponse = z.infer<typeof uploadItemResponseSchema>;
export type UploadResponse = z.infer<typeof uploadResponseSchema>;

export type CompleteFileUploadPayload = z.infer<typeof completeFileUploadSchema>;
export type CompleteFileUploadResponse = z.infer<typeof completeFileUploadResponseSchema>;

export type MultipartPartUrlsPayload = z.infer<typeof multipartPartUrlsSchema>;
export type MultipartPartUrlsResponse = z.infer<typeof multipartPartUrlsResponseSchema>;
export type CompleteMultipartUploadPayload = z.infer<typeof completeMultipartUploadSchema>;
export type AbortMultipartUploadPayload = z.infer<typeof abortMultipartUploadSchema>;

export type UploadFile = {
    file: File;
    metadata: UploadFileMetadata;
    status: "pending" | "uploading" | "success" | "error";
    progress: number;
    error?: string;
};